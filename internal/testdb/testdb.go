// Package testdb gives tests a throwaway MongoDB database. Tests that use it are
// skipped unless MONGO_TEST_URI is set, e.g. mongodb://localhost:27017.
package testdb

import (
	"context"
	"os"
	"testing"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"

	"github.com/Gjones747/clueless/internal/db"
)

// New returns an empty, uniquely named database that is dropped when the test ends.
func New(t *testing.T) *mongo.Database {
	t.Helper()
	uri := os.Getenv("MONGO_TEST_URI")
	if uri == "" {
		t.Skip("MONGO_TEST_URI not set")
	}
	database, err := db.Connect(context.Background(), uri, "test_"+bson.NewObjectID().Hex())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		database.Drop(context.Background())
		database.Client().Disconnect(context.Background())
	})
	return database
}
