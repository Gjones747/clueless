// Package db connects to MongoDB and sets up validated collections.
package db

import (
	"context"
	"errors"
	"fmt"
	"log"
	"os"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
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

// EnsureCollection creates a collection with a strict $jsonSchema validator, or
// updates the validator if it exists, then creates its indexes.
func EnsureCollection(ctx context.Context, database *mongo.Database, name string, schema bson.M, indexes []mongo.IndexModel) error {
	names, err := database.ListCollectionNames(ctx, bson.M{"name": name})
	if err != nil {
		return fmt.Errorf("list collections: %w", err)
	}
	validator := bson.M{"$jsonSchema": schema}
	if len(names) == 0 {
		opts := options.CreateCollection().
			SetValidator(validator).
			SetValidationLevel("strict").
			SetValidationAction("error")
		if err := database.CreateCollection(ctx, name, opts); err != nil {
			return fmt.Errorf("create %s: %w", name, err)
		}
	} else {
		cmd := bson.D{
			{Key: "collMod", Value: name},
			{Key: "validator", Value: validator},
			{Key: "validationLevel", Value: "strict"},
			{Key: "validationAction", Value: "error"},
		}
		if err := database.RunCommand(ctx, cmd).Err(); err != nil {
			if !IsUnauthorized(err) {
				return fmt.Errorf("update %s validator: %w", name, err)
			}
			log.Printf("warning: not allowed to update the %s validator (needs dbAdmin); keeping the existing one", name)
		}
	}
	if len(indexes) > 0 {
		if _, err := database.Collection(name).Indexes().CreateMany(ctx, indexes); err != nil {
			return fmt.Errorf("create %s indexes: %w", name, err)
		}
	}
	return nil
}

// IsUnauthorized reports whether err is MongoDB's "not authorized" error.
func IsUnauthorized(err error) bool {
	var ce mongo.CommandError
	return errors.As(err, &ce) && ce.Code == 13
}
