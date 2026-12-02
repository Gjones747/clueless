package db

import (
	"context"
	"errors"
	"fmt"
	"log"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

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
