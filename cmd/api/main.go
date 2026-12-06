// Command api serves the Clueless HTTP API.
//
// Environment: MONGO_URI and PORT (required), MONGO_DB, and APPLE_CLIENT_IDS /
// GOOGLE_CLIENT_IDS (comma-separated; empty turns that sign-in off).
package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/Gjones747/clueless/internal/api"
	"github.com/Gjones747/clueless/internal/auth"
	"github.com/Gjones747/clueless/internal/db"
	"github.com/Gjones747/clueless/internal/sessions"
	"github.com/Gjones747/clueless/internal/users"
)

func main() {
	log.SetFlags(log.LstdFlags)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	database, err := db.ConnectFromEnv(ctx)
	if err != nil {
		log.Fatal(err)
	}
	defer database.Client().Disconnect(context.Background())
	if err := users.Ensure(ctx, database); err != nil {
		log.Fatal(err)
	}
	if err := sessions.Ensure(ctx, database); err != nil {
		log.Fatal(err)
	}

	httpClient := &http.Client{Timeout: 15 * time.Second}
	authDeps := &api.Auth{Users: users.NewStore(database), Sessions: sessions.NewStore(database)}
	if ids := splitList(os.Getenv("APPLE_CLIENT_IDS")); len(ids) > 0 {
		authDeps.Apple = auth.NewApple(ids, httpClient)
	} else {
		log.Print("APPLE_CLIENT_IDS is empty: Apple sign-in disabled")
	}
	if ids := splitList(os.Getenv("GOOGLE_CLIENT_IDS")); len(ids) > 0 {
		authDeps.Google = auth.NewGoogle(ids, httpClient)
	} else {
		log.Print("GOOGLE_CLIENT_IDS is empty: Google sign-in disabled")
	}

	port := os.Getenv("PORT")
	if port == "" {
		log.Fatal("PORT is not set")
	}
	addr := ":" + port
	srv := &http.Server{
		Addr:              addr,
		Handler:           api.NewServer(api.MongoClues(database), authDeps).Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}

	shutdown := make(chan struct{})
	go func() {
		defer close(shutdown)
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		srv.Shutdown(shutdownCtx)
	}()

	log.Printf("listening on %s", addr)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
	<-shutdown
}

func splitList(s string) []string {
	var out []string
	for _, part := range strings.Split(s, ",") {
		if part = strings.TrimSpace(part); part != "" {
			out = append(out, part)
		}
	}
	return out
}
