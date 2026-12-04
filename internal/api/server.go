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

type Server struct {
	clues      ClueSource
	guestLimit *rateLimiter
}

func NewServer(source ClueSource) *Server {
	return &Server{
		clues: source,
		// A fresh install fetches 5 batches to fill its cache; after that, about one batch per 100 clues played.
		guestLimit: newRateLimiter(10, 6*time.Second),
	}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) })
	mux.Handle("GET /guest/clues", s.guestLimit.middleware(http.HandlerFunc(s.guestClues)))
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
