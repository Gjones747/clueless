package sessions

import (
	"context"
	"errors"
	"testing"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"

	"github.com/Gjones747/clueless/internal/testdb"
)

func newStore(t *testing.T) (*Store, *mongo.Collection) {
	database := testdb.New(t)
	if err := Ensure(context.Background(), database); err != nil {
		t.Fatal(err)
	}
	return NewStore(database), database.Collection(Collection)
}

func TestCreateLookupDelete(t *testing.T) {
	s, coll := newStore(t)
	ctx := context.Background()
	user := bson.NewObjectID()

	token, err := s.Create(ctx, user)
	if err != nil {
		t.Fatal(err)
	}
	sess, err := s.Lookup(ctx, token)
	if err != nil {
		t.Fatal(err)
	}
	if sess.UserID != user {
		t.Errorf("user = %v, want %v", sess.UserID, user)
	}
	if n, _ := coll.CountDocuments(ctx, bson.M{"_id": token}); n != 0 {
		t.Error("raw token stored in the database")
	}

	if err := s.Delete(ctx, token); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Lookup(ctx, token); !errors.Is(err, ErrInvalid) {
		t.Errorf("after delete: err = %v, want ErrInvalid", err)
	}
	if _, err := s.Lookup(ctx, ""); !errors.Is(err, ErrInvalid) {
		t.Errorf("empty token: err = %v, want ErrInvalid", err)
	}
}

func TestLookupIdle(t *testing.T) {
	s, coll := newStore(t)
	ctx := context.Background()
	token, _ := s.Create(ctx, bson.NewObjectID())
	setLastUsed := func(at time.Time) {
		if _, err := coll.UpdateByID(ctx, hash(token), bson.M{"$set": bson.M{"lastUsedAt": at}}); err != nil {
			t.Fatal(err)
		}
	}

	setLastUsed(time.Now().Add(-48 * time.Hour))
	sess, err := s.Lookup(ctx, token)
	if err != nil {
		t.Fatal(err)
	}
	if time.Since(sess.LastUsedAt) > time.Minute {
		t.Errorf("lastUsedAt not refreshed: %v", sess.LastUsedAt)
	}

	setLastUsed(time.Now().Add(-IdleTimeout - time.Hour))
	if _, err := s.Lookup(ctx, token); !errors.Is(err, ErrInvalid) {
		t.Errorf("idle session: err = %v, want ErrInvalid", err)
	}
}

func TestValidatorRejectsBadDocuments(t *testing.T) {
	_, coll := newStore(t)
	ctx := context.Background()
	now := time.Now()
	for name, doc := range map[string]bson.M{
		"raw token as id": {"_id": "abc", "userId": bson.NewObjectID(), "createdAt": now, "lastUsedAt": now},
		"string user id":  {"_id": hash("x"), "userId": "u_gavin", "createdAt": now, "lastUsedAt": now},
		"missing dates":   {"_id": hash("y"), "userId": bson.NewObjectID()},
		"extra field":     {"_id": hash("z"), "userId": bson.NewObjectID(), "createdAt": now, "lastUsedAt": now, "token": "z"},
	} {
		if _, err := coll.InsertOne(ctx, doc); err == nil {
			t.Errorf("%s: insert succeeded, want validation error", name)
		}
	}
}
