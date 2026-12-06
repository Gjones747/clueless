package api

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Gjones747/clueless/internal/auth"
	"github.com/Gjones747/clueless/internal/sessions"
	"github.com/Gjones747/clueless/internal/testdb"
	"github.com/Gjones747/clueless/internal/users"
)

// fakeVerifier accepts tokens of the form "ok:<subject>[:<name>]".
type fakeVerifier struct{ provider string }

func (f fakeVerifier) Verify(_ context.Context, raw string) (auth.Identity, error) {
	parts := strings.Split(raw, ":")
	if parts[0] != "ok" || len(parts) < 2 {
		return auth.Identity{}, fmt.Errorf("%w: fake", auth.ErrInvalidToken)
	}
	id := auth.Identity{Provider: f.provider, Subject: parts[1]}
	if len(parts) > 2 {
		id.Name = parts[2]
	}
	return id, nil
}

type errorBody struct {
	Error   string `json:"error"`
	Message string `json:"message"`
}

func newTestServer(t *testing.T) *httptest.Server {
	database := testdb.New(t)
	ctx := context.Background()
	if err := users.Ensure(ctx, database); err != nil {
		t.Fatal(err)
	}
	if err := sessions.Ensure(ctx, database); err != nil {
		t.Fatal(err)
	}
	s := NewServer(&fakeClues{}, &Auth{
		Users:    users.NewStore(database),
		Sessions: sessions.NewStore(database),
		Apple:    fakeVerifier{auth.Apple},
		Google:   fakeVerifier{auth.Google},
	})
	srv := httptest.NewServer(s.Handler())
	t.Cleanup(srv.Close)
	return srv
}

func call(t *testing.T, srv *httptest.Server, method, path, token string, body any, out any) int {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		json.NewEncoder(&buf).Encode(body)
	}
	req, _ := http.NewRequest(method, srv.URL+path, &buf)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp, err := srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if out != nil {
		json.NewDecoder(resp.Body).Decode(out)
	}
	return resp.StatusCode
}

func TestSignInFlow(t *testing.T) {
	srv := newTestServer(t)

	var in signInResponse
	if code := call(t, srv, "POST", "/auth/apple", "", signInRequest{IDToken: "ok:sub1", DisplayName: "Gavin"}, &in); code != 200 {
		t.Fatalf("sign in: %d", code)
	}
	if in.Token == "" || !in.NeedsUsername || in.User.Bank != 0 || in.User.DisplayName != "Gavin" {
		t.Fatalf("sign in response = %+v", in)
	}

	var me users.User
	if code := call(t, srv, "GET", "/me", in.Token, nil, &me); code != 200 || me.ID != in.User.ID {
		t.Fatalf("me: %d %+v", code, me)
	}

	var e errorBody
	if code := call(t, srv, "POST", "/auth/username", in.Token, usernameRequest{"bad name"}, &e); code != 400 || e.Error != "invalid_username" {
		t.Errorf("invalid username: %d %+v", code, e)
	}
	if code := call(t, srv, "POST", "/auth/username", in.Token, usernameRequest{"Gavin"}, &me); code != 200 || *me.Username != "Gavin" {
		t.Fatalf("set username: %d %+v", code, me)
	}

	// Signing in again on another device returns the same account, now with a username.
	var again signInResponse
	call(t, srv, "POST", "/auth/apple", "", signInRequest{IDToken: "ok:sub1"}, &again)
	if again.User.ID != in.User.ID || again.NeedsUsername || again.Token == in.Token {
		t.Errorf("second sign in = %+v", again)
	}

	var other signInResponse
	call(t, srv, "POST", "/auth/google", "", signInRequest{IDToken: "ok:sub2:Friend"}, &other)
	if other.User.DisplayName != "Friend" {
		t.Errorf("google name not used: %+v", other.User)
	}
	if code := call(t, srv, "POST", "/auth/username", other.Token, usernameRequest{"GAVIN"}, &e); code != 409 || e.Error != "username_taken" {
		t.Errorf("taken username: %d %+v", code, e)
	}

	if code := call(t, srv, "POST", "/auth/logout", in.Token, nil, nil); code != 204 {
		t.Errorf("logout: %d", code)
	}
	if code := call(t, srv, "GET", "/me", in.Token, nil, nil); code != 401 {
		t.Errorf("me after logout: %d, want 401", code)
	}
	if code := call(t, srv, "GET", "/me", again.Token, nil, nil); code != 200 {
		t.Errorf("other device after logout: %d, want 200", code)
	}
}

func TestAuthErrors(t *testing.T) {
	srv := newTestServer(t)
	tests := []struct {
		name, method, path, token string
		body                      any
		want                      int
	}{
		{"rejected id token", "POST", "/auth/apple", "", signInRequest{IDToken: "forged"}, 401},
		{"missing id token", "POST", "/auth/google", "", signInRequest{}, 400},
		{"no bearer", "GET", "/me", "", nil, 401},
		{"unknown bearer", "GET", "/me", "nope", nil, 401},
		{"username without session", "POST", "/auth/username", "", usernameRequest{"gavin"}, 401},
		{"logout without session", "POST", "/auth/logout", "", nil, 401},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if code := call(t, srv, tt.method, tt.path, tt.token, tt.body, nil); code != tt.want {
				t.Errorf("status %d, want %d", code, tt.want)
			}
		})
	}

	resp, err := srv.Client().Post(srv.URL+"/auth/apple", "application/json", strings.NewReader("{"))
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != 400 {
		t.Errorf("malformed JSON: %d, want 400", resp.StatusCode)
	}
}

func TestDisabledProvider(t *testing.T) {
	s := NewServer(&fakeClues{}, &Auth{})
	rec := httptest.NewRecorder()
	s.Handler().ServeHTTP(rec, httptest.NewRequest("POST", "/auth/google", strings.NewReader(`{"idToken":"ok:x"}`)))
	if rec.Code != 404 {
		t.Errorf("status %d, want 404", rec.Code)
	}
}
