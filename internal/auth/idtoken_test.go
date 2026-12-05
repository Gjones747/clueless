package auth

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const (
	testIssuer = "https://issuer.example"
	testAud    = "sh.gavn.clueless"
)

type provider struct {
	key     *rsa.PrivateKey
	kid     string
	fetches atomic.Int32
	srv     *httptest.Server
}

func newProvider(t *testing.T) *provider {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	p := &provider{key: key, kid: "k1"}
	p.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p.fetches.Add(1)
		json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{
			"kty": "RSA",
			"kid": p.kid,
			"alg": "RS256",
			"n":   base64.RawURLEncoding.EncodeToString(p.key.N.Bytes()),
			"e":   base64.RawURLEncoding.EncodeToString(big.NewInt(int64(p.key.E)).Bytes()),
		}}})
	}))
	t.Cleanup(p.srv.Close)
	return p
}

func (p *provider) verifier() *Verifier {
	return NewVerifier("test", []string{testIssuer}, []string{testAud}, p.srv.URL, p.srv.Client())
}

func (p *provider) sign(t *testing.T, claims jwt.MapClaims, edit func(*jwt.Token)) string {
	t.Helper()
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	tok.Header["kid"] = p.kid
	if edit != nil {
		edit(tok)
	}
	s, err := tok.SignedString(p.key)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func validClaims() jwt.MapClaims {
	return jwt.MapClaims{
		"iss":            testIssuer,
		"aud":            testAud,
		"sub":            "001234.abcd",
		"exp":            time.Now().Add(10 * time.Minute).Unix(),
		"iat":            time.Now().Unix(),
		"email":          "gavin@privaterelay.appleid.com",
		"email_verified": "true",
		"name":           "Gavin",
	}
}

func TestVerifyValid(t *testing.T) {
	p := newProvider(t)
	id, err := p.verifier().Verify(context.Background(), p.sign(t, validClaims(), nil))
	if err != nil {
		t.Fatal(err)
	}
	want := Identity{Provider: "test", Subject: "001234.abcd", Email: "gavin@privaterelay.appleid.com", Name: "Gavin"}
	if id != want {
		t.Errorf("got %+v, want %+v", id, want)
	}
}

func TestVerifyEmailVerified(t *testing.T) {
	p := newProvider(t)
	v := p.verifier()
	for _, tt := range []struct {
		verified any
		want     string
	}{
		{true, "gavin@privaterelay.appleid.com"},
		{"true", "gavin@privaterelay.appleid.com"},
		{false, ""},
		{"false", ""},
		{nil, ""},
	} {
		c := validClaims()
		c["email_verified"] = tt.verified
		id, err := v.Verify(context.Background(), p.sign(t, c, nil))
		if err != nil {
			t.Fatal(err)
		}
		if id.Email != tt.want {
			t.Errorf("email_verified=%v: email %q, want %q", tt.verified, id.Email, tt.want)
		}
	}
}

func TestVerifyRejects(t *testing.T) {
	p := newProvider(t)
	other, _ := rsa.GenerateKey(rand.Reader, 2048)
	tests := []struct {
		name  string
		token func() string
	}{
		{"wrong issuer", func() string { c := validClaims(); c["iss"] = "https://evil.example"; return p.sign(t, c, nil) }},
		{"wrong audience", func() string { c := validClaims(); c["aud"] = "com.other.app"; return p.sign(t, c, nil) }},
		{"expired", func() string {
			c := validClaims()
			c["exp"] = time.Now().Add(-time.Hour).Unix()
			return p.sign(t, c, nil)
		}},
		{"no expiry", func() string { c := validClaims(); delete(c, "exp"); return p.sign(t, c, nil) }},
		{"no subject", func() string { c := validClaims(); delete(c, "sub"); return p.sign(t, c, nil) }},
		{"unknown kid", func() string { return p.sign(t, validClaims(), func(tk *jwt.Token) { tk.Header["kid"] = "k9" }) }},
		{"wrong key", func() string {
			tok := jwt.NewWithClaims(jwt.SigningMethodRS256, validClaims())
			tok.Header["kid"] = p.kid
			s, _ := tok.SignedString(other)
			return s
		}},
		{"alg none", func() string {
			tok := jwt.NewWithClaims(jwt.SigningMethodNone, validClaims())
			tok.Header["kid"] = p.kid
			s, _ := tok.SignedString(jwt.UnsafeAllowNoneSignatureType)
			return s
		}},
		{"HS256 with public key", func() string {
			tok := jwt.NewWithClaims(jwt.SigningMethodHS256, validClaims())
			tok.Header["kid"] = p.kid
			s, _ := tok.SignedString(p.key.N.Bytes())
			return s
		}},
		{"garbage", func() string { return "not.a.jwt" }},
	}
	v := p.verifier()
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := v.Verify(context.Background(), tt.token())
			if !errors.Is(err, ErrInvalidToken) {
				t.Errorf("err = %v, want ErrInvalidToken", err)
			}
		})
	}
}

func TestVerifyMultipleAudiences(t *testing.T) {
	p := newProvider(t)
	v := NewVerifier("test", []string{testIssuer}, []string{"web-client", testAud}, p.srv.URL, p.srv.Client())
	c := validClaims()
	c["aud"] = []string{"something-else", testAud}
	if _, err := v.Verify(context.Background(), p.sign(t, c, nil)); err != nil {
		t.Fatal(err)
	}
}

func TestVerifyNoAudiencesConfigured(t *testing.T) {
	p := newProvider(t)
	v := NewVerifier("test", []string{testIssuer}, nil, p.srv.URL, p.srv.Client())
	if _, err := v.Verify(context.Background(), p.sign(t, validClaims(), nil)); !errors.Is(err, ErrInvalidToken) {
		t.Errorf("err = %v, want ErrInvalidToken", err)
	}
}

func TestKeysCachedAndRotated(t *testing.T) {
	p := newProvider(t)
	v := p.verifier()
	for range 3 {
		if _, err := v.Verify(context.Background(), p.sign(t, validClaims(), nil)); err != nil {
			t.Fatal(err)
		}
	}
	if n := p.fetches.Load(); n != 1 {
		t.Errorf("fetched keys %d times, want 1", n)
	}

	// Rotation: an unknown kid refetches, but not more than once a minute.
	p.key, _ = rsa.GenerateKey(rand.Reader, 2048)
	p.kid = "k2"
	if _, err := v.Verify(context.Background(), p.sign(t, validClaims(), nil)); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("err = %v, want rejection inside the refetch interval", err)
	}
	v.keys.fetchedAt = time.Now().Add(-2 * jwksMinInterval)
	if _, err := v.Verify(context.Background(), p.sign(t, validClaims(), nil)); err != nil {
		t.Fatalf("after rotation: %v", err)
	}
	if n := p.fetches.Load(); n != 2 {
		t.Errorf("fetched keys %d times, want 2", n)
	}
}
