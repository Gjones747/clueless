// Package users defines the users collection: document shape, validator,
// indexes and the queries sign-in needs.
package users

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"github.com/Gjones747/clueless/internal/auth"
	"github.com/Gjones747/clueless/internal/db"
)

const Collection = "users"

const (
	UsernameMinLen    = 3
	UsernameMaxLen    = 20
	DisplayNameMaxLen = 50
	EmailMaxLen       = 254
)

// User is one account. Username is nil until the player picks one; it is unique
// ignoring case and keeps the casing the player typed.
type User struct {
	ID             bson.ObjectID `bson:"_id" json:"id"`
	AuthProvider   string        `bson:"authProvider" json:"-"`
	ProviderUserID string        `bson:"providerUserId" json:"-"`
	Email          string        `bson:"email,omitempty" json:"-"`
	Username       *string       `bson:"username,omitempty" json:"username"`
	DisplayName    string        `bson:"displayName,omitempty" json:"displayName"`
	Avatar         string        `bson:"avatar,omitempty" json:"avatar,omitempty"`
	Bank           int64         `bson:"bank" json:"bank"`
	Streak         int64         `bson:"streak" json:"streak"`
	Stats          Stats         `bson:"stats" json:"stats"`
	CreatedAt      time.Time     `bson:"createdAt" json:"createdAt"`
	LastSignInAt   time.Time     `bson:"lastSignInAt" json:"-"`
}

// Stats are lifetime counters; accuracy is Correct / Seen.
type Stats struct {
	Seen       int64 `bson:"seen" json:"seen"`
	Correct    int64 `bson:"correct" json:"correct"`
	BestStreak int64 `bson:"bestStreak" json:"bestStreak"`
}

var (
	nonEmptyString = bson.M{"bsonType": "string", "minLength": 1}
	integer        = bson.M{"bsonType": bson.A{"int", "long"}}
	counter        = bson.M{"bsonType": bson.A{"int", "long"}, "minimum": 0}
	usernameRe     = regexp.MustCompile(fmt.Sprintf(`^[A-Za-z0-9_]{%d,%d}$`, UsernameMinLen, UsernameMaxLen))
)

// Schema is the $jsonSchema validator applied to the users collection.
var Schema = bson.M{
	"bsonType": "object",
	"required": bson.A{"_id", "authProvider", "providerUserId", "bank", "streak", "stats", "createdAt", "lastSignInAt"},
	"properties": bson.M{
		"_id":            bson.M{"bsonType": "objectId"},
		"authProvider":   bson.M{"enum": bson.A{auth.Apple, auth.Google}},
		"providerUserId": nonEmptyString,
		"email":          bson.M{"bsonType": "string", "minLength": 3, "maxLength": EmailMaxLen},
		"username":       bson.M{"bsonType": "string", "pattern": usernameRe.String()},
		"displayName":    bson.M{"bsonType": "string", "minLength": 1, "maxLength": DisplayNameMaxLen},
		"avatar":         nonEmptyString,
		"bank":           integer,
		"streak":         counter,
		"stats": bson.M{
			"bsonType":             "object",
			"required":             bson.A{"seen", "correct", "bestStreak"},
			"additionalProperties": false,
			"properties": bson.M{
				"seen":       counter,
				"correct":    counter,
				"bestStreak": counter,
			},
		},
		"createdAt":    bson.M{"bsonType": "date"},
		"lastSignInAt": bson.M{"bsonType": "date"},
	},
}

// usernameCollation makes the username index compare case-insensitively.
var usernameCollation = &options.Collation{Locale: "en", Strength: 2}

var indexes = []mongo.IndexModel{
	{
		Keys:    bson.D{{Key: "authProvider", Value: 1}, {Key: "providerUserId", Value: 1}},
		Options: options.Index().SetName("provider_user").SetUnique(true),
	},
	{
		// Partial so the many accounts without a username yet don't collide.
		Keys: bson.D{{Key: "username", Value: 1}},
		Options: options.Index().SetName("username_ci").SetUnique(true).
			SetCollation(usernameCollation).
			SetPartialFilterExpression(bson.M{"username": bson.M{"$type": "string"}}),
	},
}

// Ensure creates the users collection with its validator and indexes, or updates
// the validator on an existing one.
func Ensure(ctx context.Context, database *mongo.Database) error {
	return db.EnsureCollection(ctx, database, Collection, Schema, indexes)
}

var (
	ErrNotFound        = errors.New("user not found")
	ErrUsernameTaken   = errors.New("username taken")
	ErrInvalidUsername = fmt.Errorf("usernames are %d-%d letters, digits or underscores", UsernameMinLen, UsernameMaxLen)
)

// ValidUsername reports whether name meets the username rules.
func ValidUsername(name string) bool {
	return usernameRe.MatchString(name)
}

// CleanDisplayName trims name and cuts it to the maximum length.
func CleanDisplayName(name string) string {
	name = strings.Join(strings.Fields(name), " ")
	if utf8.RuneCountInString(name) > DisplayNameMaxLen {
		name = strings.TrimSpace(string([]rune(name)[:DisplayNameMaxLen]))
	}
	return name
}

// Store runs user queries against one database.
type Store struct {
	coll *mongo.Collection
}

func NewStore(database *mongo.Database) *Store {
	return &Store{coll: database.Collection(Collection)}
}

// SignIn returns the account for id, creating it with a $0 bank on first sign-in.
// Email and display name are saved only when the account is created (Apple sends
// the name just once).
func (s *Store) SignIn(ctx context.Context, id auth.Identity, displayName string) (User, error) {
	now := time.Now().UTC().Truncate(time.Millisecond)
	onInsert := bson.M{
		"bank":      int64(0),
		"streak":    int64(0),
		"stats":     Stats{},
		"createdAt": now,
	}
	if email := strings.TrimSpace(id.Email); len(email) >= 3 && len(email) <= EmailMaxLen {
		onInsert["email"] = email
	}
	if name := CleanDisplayName(displayName); name != "" {
		onInsert["displayName"] = name
	}
	filter := bson.M{"authProvider": id.Provider, "providerUserId": id.Subject}
	update := bson.M{"$set": bson.M{"lastSignInAt": now}, "$setOnInsert": onInsert}
	opts := options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After)
	var u User
	err := s.coll.FindOneAndUpdate(ctx, filter, update, opts).Decode(&u)
	if mongo.IsDuplicateKeyError(err) {
		// A concurrent first sign-in created the account between our match and insert.
		err = s.coll.FindOneAndUpdate(ctx, filter, update, opts).Decode(&u)
	}
	if err != nil {
		return User{}, fmt.Errorf("sign in: %w", err)
	}
	return u, nil
}

// Get returns the user with id.
func (s *Store) Get(ctx context.Context, id bson.ObjectID) (User, error) {
	var u User
	err := s.coll.FindOne(ctx, bson.M{"_id": id}).Decode(&u)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return User{}, ErrNotFound
	}
	if err != nil {
		return User{}, fmt.Errorf("get user: %w", err)
	}
	return u, nil
}

// SetUsername gives the user a username, or changes it. Setting the same name
// with different casing is allowed.
func (s *Store) SetUsername(ctx context.Context, id bson.ObjectID, username string) (User, error) {
	if !ValidUsername(username) {
		return User{}, ErrInvalidUsername
	}
	var u User
	err := s.coll.FindOneAndUpdate(ctx,
		bson.M{"_id": id},
		bson.M{"$set": bson.M{"username": username}},
		options.FindOneAndUpdate().SetReturnDocument(options.After),
	).Decode(&u)
	switch {
	case mongo.IsDuplicateKeyError(err):
		return User{}, ErrUsernameTaken
	case errors.Is(err, mongo.ErrNoDocuments):
		return User{}, ErrNotFound
	case err != nil:
		return User{}, fmt.Errorf("set username: %w", err)
	}
	return u, nil
}
