// Package api is the Clueless HTTP API.
package api

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"time"

	"go.mongodb.org/mongo-driver/v2/mongo"

	"github.com/Gjones747/clueless/internal/clues"
	"github.com/Gjones747/clueless/internal/sessions"
	"github.com/Gjones747/clueless/internal/users"
)

// ClueSource picks random clues.
type ClueSource interface {
	Sample(ctx context.Context, n int) ([]clues.Clue, error)
}

type mongoClues struct{ db *mongo.Database }

func (m mongoClues) Sample(ctx context.Context, n int) ([]clues.Clue, error) {
	return clues.Sample(ctx, m.db, n)
}

// MongoClues serves clues from the clues collection.
func MongoClues(db *mongo.Database) ClueSource { return mongoClues{db} }

// Auth holds sign-in dependencies. A nil verifier turns that provider's
// sign-in endpoint off.
type Auth struct {
	Users    *users.Store
	Sessions *sessions.Store
	Apple    TokenVerifier
	Google   TokenVerifier
}

type Server struct {
	clues      ClueSource
	auth       *Auth
	guestLimit *rateLimiter
}

// NewServer builds the API. A nil auth leaves out the sign-in and account routes.
func NewServer(source ClueSource, auth *Auth) *Server {
	return &Server{
		clues: source,
		auth:  auth,
		// A fresh install fetches 5 batches to fill its cache; after that, about one batch per 100 clues played.
		guestLimit: newRateLimiter(10, 6*time.Second),
	}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) })
	mux.Handle("GET /guest/clues", s.guestLimit.middleware(http.HandlerFunc(s.guestClues)))
	if s.auth != nil {
		if s.auth.Apple != nil {
			mux.HandleFunc("POST /auth/apple", s.signIn(s.auth.Apple))
		}
		if s.auth.Google != nil {
			mux.HandleFunc("POST /auth/google", s.signIn(s.auth.Google))
		}
		mux.Handle("POST /auth/username", s.requireAuth(s.setUsername))
		mux.Handle("POST /auth/logout", s.requireAuth(s.logout))
		mux.Handle("GET /me", s.requireAuth(s.me))
	}
	return mux
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("write response: %v", err)
	}
}

// writeError sends the {error, message} body the app's client reads.
func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]string{"error": code, "message": message})
}
