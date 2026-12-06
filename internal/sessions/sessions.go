// Package sessions issues and checks Clueless session tokens. A token is 32
// random bytes; only its SHA-256 hash is stored, so a database leak can't be
// replayed as a login.
package sessions

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"github.com/Gjones747/clueless/internal/db"
)

const Collection = "sessions"

const (
	// IdleTimeout is how long an unused session lives before Mongo's TTL monitor deletes it.
	IdleTimeout = 180 * 24 * time.Hour
	// touchEvery limits lastUsedAt writes to one per session per day.
	touchEvery = 24 * time.Hour
)

var ErrInvalid = errors.New("invalid or expired session")

// Session is one signed-in device. ID is the hex SHA-256 of the token.
type Session struct {
	ID         string        `bson:"_id"`
	UserID     bson.ObjectID `bson:"userId"`
	CreatedAt  time.Time     `bson:"createdAt"`
	LastUsedAt time.Time     `bson:"lastUsedAt"`
}

// Schema is the $jsonSchema validator applied to the sessions collection.
var Schema = bson.M{
	"bsonType":             "object",
	"required":             bson.A{"_id", "userId", "createdAt", "lastUsedAt"},
	"additionalProperties": false,
	"properties": bson.M{
		"_id":        bson.M{"bsonType": "string", "pattern": "^[0-9a-f]{64}$"},
		"userId":     bson.M{"bsonType": "objectId"},
		"createdAt":  bson.M{"bsonType": "date"},
		"lastUsedAt": bson.M{"bsonType": "date"},
	},
}

var indexes = []mongo.IndexModel{
	{
		Keys:    bson.D{{Key: "lastUsedAt", Value: 1}},
		Options: options.Index().SetName("idle_ttl").SetExpireAfterSeconds(int32(IdleTimeout.Seconds())),
	},
	// Signing a user out everywhere, e.g. on account deletion.
	{Keys: bson.D{{Key: "userId", Value: 1}}},
}

// Ensure creates the sessions collection with its validator and indexes, or
// updates the validator on an existing one.
func Ensure(ctx context.Context, database *mongo.Database) error {
	return db.EnsureCollection(ctx, database, Collection, Schema, indexes)
}

// Store runs session queries against one database.
type Store struct {
	coll *mongo.Collection
}

func NewStore(database *mongo.Database) *Store {
	return &Store{coll: database.Collection(Collection)}
}

// Create starts a session for userID and returns its token.
func (s *Store) Create(ctx context.Context, userID bson.ObjectID) (string, error) {
	b := make([]byte, 32)
	rand.Read(b)
	token := base64.RawURLEncoding.EncodeToString(b)
	now := time.Now().UTC()
	_, err := s.coll.InsertOne(ctx, Session{ID: hash(token), UserID: userID, CreatedAt: now, LastUsedAt: now})
	if err != nil {
		return "", fmt.Errorf("create session: %w", err)
	}
	return token, nil
}

// Lookup returns the session for token and refreshes its idle timer.
func (s *Store) Lookup(ctx context.Context, token string) (Session, error) {
	if token == "" {
		return Session{}, ErrInvalid
	}
	var sess Session
	err := s.coll.FindOne(ctx, bson.M{"_id": hash(token)}).Decode(&sess)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return Session{}, ErrInvalid
	}
	if err != nil {
		return Session{}, fmt.Errorf("lookup session: %w", err)
	}
	now := time.Now().UTC()
	// The TTL monitor runs about once a minute, so expired sessions can linger briefly.
	if now.Sub(sess.LastUsedAt) > IdleTimeout {
		return Session{}, ErrInvalid
	}
	if now.Sub(sess.LastUsedAt) > touchEvery {
		if _, err := s.coll.UpdateByID(ctx, sess.ID, bson.M{"$set": bson.M{"lastUsedAt": now}}); err != nil {
			return Session{}, fmt.Errorf("touch session: %w", err)
		}
		sess.LastUsedAt = now
	}
	return sess, nil
}

// Delete ends the session for token. Deleting an unknown token is not an error.
func (s *Store) Delete(ctx context.Context, token string) error {
	if _, err := s.coll.DeleteOne(ctx, bson.M{"_id": hash(token)}); err != nil {
		return fmt.Errorf("delete session: %w", err)
	}
	return nil
}

func hash(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
