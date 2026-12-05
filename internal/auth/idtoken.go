package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// Provider names, as stored on users.
const (
	Apple  = "apple"
	Google = "google"
)

const (
	appleIssuer  = "https://appleid.apple.com"
	appleKeysURL = "https://appleid.apple.com/auth/keys"
	googleKeys   = "https://www.googleapis.com/oauth2/v3/certs"
)

var googleIssuers = []string{"https://accounts.google.com", "accounts.google.com"}

// ErrInvalidToken wraps every reason an ID token is rejected.
var ErrInvalidToken = errors.New("invalid ID token")

// Identity is who an ID token says the user is. Subject is the provider's
// permanent user ID; the other fields may be empty.
type Identity struct {
	Provider string
	Subject  string
	Email    string
	Name     string
}

// Verifier checks an ID token's signature, issuer, audience and expiry.
type Verifier struct {
	provider  string
	issuers   []string
	audiences []string
	keys      *keySet
}

// NewApple verifies Sign in with Apple tokens issued for any of clientIDs (the
// app's bundle ID, plus any services IDs).
func NewApple(clientIDs []string, client *http.Client) *Verifier {
	return NewVerifier(Apple, []string{appleIssuer}, clientIDs, appleKeysURL, client)
}

// NewGoogle verifies Google tokens issued for any of clientIDs (the OAuth client
// IDs of the iOS, Android and web apps).
func NewGoogle(clientIDs []string, client *http.Client) *Verifier {
	return NewVerifier(Google, googleIssuers, clientIDs, googleKeys, client)
}

// NewVerifier builds a verifier for any OpenID provider that signs with RS256.
func NewVerifier(provider string, issuers, audiences []string, keysURL string, client *http.Client) *Verifier {
	if client == nil {
		client = http.DefaultClient
	}
	return &Verifier{provider: provider, issuers: issuers, audiences: audiences, keys: newKeySet(keysURL, client)}
}

type claims struct {
	jwt.RegisteredClaims
	Email         string          `json:"email"`
	EmailVerified json.RawMessage `json:"email_verified"`
	Name          string          `json:"name"`
}

// Apple sends email_verified as a string, Google as a bool.
func (c claims) emailVerified() bool {
	s := string(c.EmailVerified)
	return s == "true" || s == `"true"`
}

// Verify returns the identity in raw, or an error wrapping ErrInvalidToken.
func (v *Verifier) Verify(ctx context.Context, raw string) (Identity, error) {
	if len(v.audiences) == 0 {
		return Identity{}, fmt.Errorf("%w: no client IDs configured for %s", ErrInvalidToken, v.provider)
	}
	var c claims
	_, err := jwt.ParseWithClaims(raw, &c, func(t *jwt.Token) (any, error) {
		kid, _ := t.Header["kid"].(string)
		return v.keys.key(ctx, kid)
	},
		jwt.WithValidMethods([]string{"RS256"}),
		jwt.WithExpirationRequired(),
		jwt.WithLeeway(time.Minute),
	)
	if err != nil {
		return Identity{}, fmt.Errorf("%w: %w", ErrInvalidToken, err)
	}
	if !slices.Contains(v.issuers, c.Issuer) {
		return Identity{}, fmt.Errorf("%w: issuer %q", ErrInvalidToken, c.Issuer)
	}
	if !slices.ContainsFunc(c.Audience, func(a string) bool { return slices.Contains(v.audiences, a) }) {
		return Identity{}, fmt.Errorf("%w: audience %q", ErrInvalidToken, c.Audience)
	}
	if c.Subject == "" {
		return Identity{}, fmt.Errorf("%w: no subject", ErrInvalidToken)
	}
	id := Identity{Provider: v.provider, Subject: c.Subject, Name: c.Name}
	if c.emailVerified() {
		id.Email = c.Email
	}
	return id, nil
}
