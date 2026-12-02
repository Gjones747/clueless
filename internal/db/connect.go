// Package db connects to MongoDB and sets up validated collections.
package db

import (
	"context"
	"errors"
	"fmt"
	"os"
	"time"

	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

// DefaultName is the database used when MONGO_DB is unset.
const DefaultName = "clueless"

// Connect opens a client for uri, checks the server is reachable and returns the
// named database. Close it with database.Client().Disconnect.
func Connect(ctx context.Context, uri, name string) (*mongo.Database, error) {
	client, err := mongo.Connect(options.Client().ApplyURI(uri))
	if err != nil {
		return nil, fmt.Errorf("connect: %w", err)
	}
	pingCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := client.Ping(pingCtx, nil); err != nil {
		client.Disconnect(context.Background())
		return nil, fmt.Errorf("ping mongo: %w", err)
	}
	return client.Database(name), nil
}

// ConnectFromEnv connects using MONGO_URI (required) and MONGO_DB (default "clueless").
func ConnectFromEnv(ctx context.Context) (*mongo.Database, error) {
	uri := os.Getenv("MONGO_URI")
	if uri == "" {
		return nil, errors.New("MONGO_URI is not set")
	}
	name := os.Getenv("MONGO_DB")
	if name == "" {
		name = DefaultName
	}
	return Connect(ctx, uri, name)
}
