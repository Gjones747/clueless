package api

import (
	"errors"
	"log"
	"net/http"
	"strings"

	"github.com/Gjones747/clueless/internal/auth"
	"github.com/Gjones747/clueless/internal/users"
)

type signInRequest struct {
	IDToken string `json:"idToken"`
	// Apple puts the name in the app's credential, not the ID token, and only on
	// the first sign-in, so the app forwards it here.
	DisplayName string `json:"displayName"`
}

type signInResponse struct {
	Token         string     `json:"token"`
	User          users.User `json:"user"`
	NeedsUsername bool       `json:"needsUsername"`
}

func (s *Server) signIn(v TokenVerifier) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req signInRequest
		if !readJSON(w, r, &req) {
			return
		}
		if req.IDToken == "" {
			writeError(w, http.StatusBadRequest, "bad_request", "idToken is required")
			return
		}
		id, err := v.Verify(r.Context(), req.IDToken)
		if errors.Is(err, auth.ErrInvalidToken) {
			log.Printf("%s: %v", r.URL.Path, err)
			writeError(w, http.StatusUnauthorized, "invalid_token", "the sign-in token was rejected")
			return
		}
		if err != nil {
			internalError(w, r, err)
			return
		}
		name := strings.TrimSpace(req.DisplayName)
		if name == "" {
			name = id.Name
		}
		u, err := s.auth.Users.SignIn(r.Context(), id, name)
		if err != nil {
			internalError(w, r, err)
			return
		}
		token, err := s.auth.Sessions.Create(r.Context(), u.ID)
		if err != nil {
			internalError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, signInResponse{Token: token, User: u, NeedsUsername: u.Username == nil})
	}
}

type usernameRequest struct {
	Username string `json:"username"`
}

func (s *Server) setUsername(w http.ResponseWriter, r *http.Request) {
	var req usernameRequest
	if !readJSON(w, r, &req) {
		return
	}
	u, err := s.auth.Users.SetUsername(r.Context(), currentSession(r).userID, strings.TrimSpace(req.Username))
	switch {
	case errors.Is(err, users.ErrInvalidUsername):
		writeError(w, http.StatusBadRequest, "invalid_username", err.Error())
	case errors.Is(err, users.ErrUsernameTaken):
		writeError(w, http.StatusConflict, "username_taken", "that username is taken")
	case errors.Is(err, users.ErrNotFound):
		writeError(w, http.StatusUnauthorized, "unauthorized", "account no longer exists")
	case err != nil:
		internalError(w, r, err)
	default:
		writeJSON(w, http.StatusOK, u)
	}
}

func (s *Server) logout(w http.ResponseWriter, r *http.Request) {
	if err := s.auth.Sessions.Delete(r.Context(), currentSession(r).token); err != nil {
		internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) me(w http.ResponseWriter, r *http.Request) {
	u, err := s.auth.Users.Get(r.Context(), currentSession(r).userID)
	if errors.Is(err, users.ErrNotFound) {
		writeError(w, http.StatusUnauthorized, "unauthorized", "account no longer exists")
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, u)
}
