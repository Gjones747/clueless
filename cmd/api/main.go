// Command api serves the Clueless HTTP API.
package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/Gjones747/clueless/internal/api"
	"github.com/Gjones747/clueless/internal/db"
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

	port := os.Getenv("PORT")
	if port == "" {
		log.Fatal("PORT is not set")
	}
	addr := ":" + port
	srv := &http.Server{
		Addr:              addr,
		Handler:           api.NewServer(api.MongoClues(database)).Handler(),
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
