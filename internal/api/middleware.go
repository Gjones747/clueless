package api

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"

	"go.mongodb.org/mongo-driver/v2/bson"

	"github.com/Gjones747/clueless/internal/auth"
	"github.com/Gjones747/clueless/internal/sessions"
)

const maxBodyBytes = 64 << 10

// TokenVerifier checks a provider's ID token.
type TokenVerifier interface {
	Verify(ctx context.Context, raw string) (auth.Identity, error)
}

type ctxKey struct{}

type session struct {
	token  string
	userID bson.ObjectID
}

// requireAuth rejects requests without a valid bearer session token and passes
// the session to next through the request context.
func (s *Server) requireAuth(next http.HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !ok || token == "" {
			writeError(w, http.StatusUnauthorized, "unauthorized", "missing bearer token")
			return
		}
		sess, err := s.auth.Sessions.Lookup(r.Context(), token)
		if errors.Is(err, sessions.ErrInvalid) {
			writeError(w, http.StatusUnauthorized, "unauthorized", "invalid or expired session")
			return
		}
		if err != nil {
			internalError(w, r, err)
			return
		}
		ctx := context.WithValue(r.Context(), ctxKey{}, session{token: token, userID: sess.UserID})
		next(w, r.WithContext(ctx))
	})
}

func currentSession(r *http.Request) session {
	return r.Context().Value(ctxKey{}).(session)
}

func readJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", "invalid JSON body")
		return false
	}
	return true
}

func internalError(w http.ResponseWriter, r *http.Request, err error) {
	log.Printf("%s %s: %v", r.Method, r.URL.Path, err)
	writeError(w, http.StatusInternalServerError, "internal", "something went wrong")
}
