package api

import (
	"log"
	"net/http"
	"strconv"

	"github.com/Gjones747/clueless/internal/clues"
)

const (
	defaultGuestCount = 100
	maxGuestCount     = 100
)

type guestCluesResponse struct {
	Clues []clues.Card `json:"clues"`
}

// guestClues serves random clues to players without an account. Nothing is stored.
func (s *Server) guestClues(w http.ResponseWriter, r *http.Request) {
	count := defaultGuestCount
	if raw := r.URL.Query().Get("count"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 {
			writeError(w, http.StatusBadRequest, "bad_count", "count must be a positive integer")
			return
		}
		count = min(n, maxGuestCount)
	}

	sampled, err := s.clues.Sample(r.Context(), count)
	if err != nil {
		log.Printf("guest clues: %v", err)
		writeError(w, http.StatusInternalServerError, "internal", "could not load clues")
		return
	}
	cards := make([]clues.Card, len(sampled))
	for i, c := range sampled {
		cards[i] = c.Card()
	}
	writeJSON(w, http.StatusOK, guestCluesResponse{Clues: cards})
}
