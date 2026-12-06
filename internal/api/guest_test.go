package api

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Gjones747/clueless/internal/clues"
)

type fakeClues struct {
	asked int
	err   error
}

func (f *fakeClues) Sample(_ context.Context, n int) ([]clues.Clue, error) {
	f.asked = n
	if f.err != nil {
		return nil, f.err
	}
	out := make([]clues.Clue, n)
	for i := range out {
		out[i] = clues.Clue{
			ID: "id", Category: "RIVERS", Text: "Flowing north", Value: 800, Round: clues.RoundJeopardy,
			AirDate: "2009-03-12", Answer: clues.Answer{CorrectResponse: "the Nile"},
			Source: "secret", WikiStatus: clues.WikiNone,
		}
	}
	return out, nil
}

func get(t *testing.T, h http.Handler, target, ip string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, target, nil)
	if ip != "" {
		req.Header.Set("CF-Connecting-IP", ip)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestGuestCluesCount(t *testing.T) {
	for _, tc := range []struct {
		query  string
		status int
		asked  int
	}{
		{"", 200, 100},
		{"?count=5", 200, 5},
		{"?count=5000", 200, 100},
		{"?count=0", 400, 0},
		{"?count=abc", 400, 0},
	} {
		src := &fakeClues{}
		rec := get(t, NewServer(src, nil).Handler(), "/guest/clues"+tc.query, "")
		if rec.Code != tc.status || src.asked != tc.asked {
			t.Errorf("%q: status %d asked %d, want %d asked %d", tc.query, rec.Code, src.asked, tc.status, tc.asked)
		}
	}
}

func TestGuestCluesShape(t *testing.T) {
	rec := get(t, NewServer(&fakeClues{}, nil).Handler(), "/guest/clues?count=1", "")
	var body map[string][]map[string]map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	card := body["clues"][0]
	if _, ok := card["clue"]["id"]; ok {
		t.Error("guest card should not carry an ID")
	}
	if _, ok := card["clue"]["categoryComment"]; !ok {
		t.Error("categoryComment should always be present")
	}
	if alts, ok := card["answer"]["alternates"].([]any); !ok || len(alts) != 0 {
		t.Errorf("alternates = %v, want []", card["answer"]["alternates"])
	}
	if w, ok := card["wiki"]; !ok || w != nil {
		t.Errorf("wiki = %v, want null", w)
	}
}

func TestGuestCluesError(t *testing.T) {
	rec := get(t, NewServer(&fakeClues{err: errors.New("down")}, nil).Handler(), "/guest/clues", "")
	if rec.Code != http.StatusInternalServerError {
		t.Errorf("status %d, want 500", rec.Code)
	}
}

func TestGuestCluesRateLimit(t *testing.T) {
	s := NewServer(&fakeClues{}, nil)
	now := time.Unix(0, 0)
	s.guestLimit.now = func() time.Time { return now }
	h := s.Handler()

	for i := range 10 {
		if rec := get(t, h, "/guest/clues?count=1", "1.2.3.4"); rec.Code != 200 {
			t.Fatalf("request %d: status %d", i, rec.Code)
		}
	}
	rec := get(t, h, "/guest/clues?count=1", "1.2.3.4")
	if rec.Code != http.StatusTooManyRequests || rec.Header().Get("Retry-After") == "" {
		t.Fatalf("status %d retry-after %q, want 429 with Retry-After", rec.Code, rec.Header().Get("Retry-After"))
	}
	if rec := get(t, h, "/guest/clues?count=1", "5.6.7.8"); rec.Code != 200 {
		t.Errorf("other IP: status %d, want 200", rec.Code)
	}
	now = now.Add(6 * time.Second)
	if rec := get(t, h, "/guest/clues?count=1", "1.2.3.4"); rec.Code != 200 {
		t.Errorf("after refill: status %d, want 200", rec.Code)
	}
}
