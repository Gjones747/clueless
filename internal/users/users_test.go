package users

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"

	"github.com/Gjones747/clueless/internal/auth"
	"github.com/Gjones747/clueless/internal/testdb"
)

func TestValidUsername(t *testing.T) {
	for name, want := range map[string]bool{
		"gavin":                 true,
		"Gavin_J":               true,
		"abc":                   true,
		"a2345678901234567890":  true,
		"ab":                    false,
		"a23456789012345678901": false,
		"gavin j":               false,
		"gavin-j":               false,
		"gávin":                 false,
		"":                      false,
	} {
		if got := ValidUsername(name); got != want {
			t.Errorf("ValidUsername(%q) = %v, want %v", name, got, want)
		}
	}
}

func TestCleanDisplayName(t *testing.T) {
	for in, want := range map[string]string{
		"  Gavin   Jones ":      "Gavin Jones",
		"":                      "",
		strings.Repeat("é", 60): strings.Repeat("é", DisplayNameMaxLen),
	} {
		if got := CleanDisplayName(in); got != want {
			t.Errorf("CleanDisplayName(%q) = %q, want %q", in, got, want)
		}
	}
}

func newStore(t *testing.T) (*Store, *mongo.Database) {
	database := testdb.New(t)
	if err := Ensure(context.Background(), database); err != nil {
		t.Fatal(err)
	}
	return NewStore(database), database
}

func TestSignInCreatesThenReturnsSameUser(t *testing.T) {
	s, _ := newStore(t)
	ctx := context.Background()
	id := auth.Identity{Provider: auth.Apple, Subject: "001.abc", Email: "g@privaterelay.appleid.com"}

	first, err := s.SignIn(ctx, id, "Gavin")
	if err != nil {
		t.Fatal(err)
	}
	if first.Bank != 0 || first.Streak != 0 || first.Username != nil || first.DisplayName != "Gavin" || first.Email != id.Email {
		t.Errorf("new user = %+v", first)
	}

	// Apple omits the name after the first sign-in; the saved one must stay.
	second, err := s.SignIn(ctx, auth.Identity{Provider: auth.Apple, Subject: "001.abc"}, "")
	if err != nil {
		t.Fatal(err)
	}
	if second.ID != first.ID || second.DisplayName != "Gavin" || second.Email != id.Email {
		t.Errorf("second sign-in = %+v, want same user as %+v", second, first)
	}

	// Same subject from another provider is a different account.
	other, err := s.SignIn(ctx, auth.Identity{Provider: auth.Google, Subject: "001.abc"}, "")
	if err != nil {
		t.Fatal(err)
	}
	if other.ID == first.ID {
		t.Error("google account reused the apple account")
	}
}

func TestSignInConcurrentFirstSignIn(t *testing.T) {
	s, database := newStore(t)
	ctx := context.Background()
	id := auth.Identity{Provider: auth.Google, Subject: "race"}
	errs := make(chan error, 8)
	for range 8 {
		go func() {
			_, err := s.SignIn(ctx, id, "")
			errs <- err
		}()
	}
	for range 8 {
		if err := <-errs; err != nil {
			t.Fatal(err)
		}
	}
	n, err := database.Collection(Collection).CountDocuments(ctx, bson.M{})
	if err != nil {
		t.Fatal(err)
	}
	if n != 1 {
		t.Errorf("%d users, want 1", n)
	}
}

func TestSetUsername(t *testing.T) {
	s, _ := newStore(t)
	ctx := context.Background()
	a, _ := s.SignIn(ctx, auth.Identity{Provider: auth.Apple, Subject: "a"}, "")
	b, _ := s.SignIn(ctx, auth.Identity{Provider: auth.Apple, Subject: "b"}, "")

	u, err := s.SetUsername(ctx, a.ID, "Gavin")
	if err != nil {
		t.Fatal(err)
	}
	if u.Username == nil || *u.Username != "Gavin" {
		t.Errorf("username = %v", u.Username)
	}
	if _, err := s.SetUsername(ctx, b.ID, "gAVIN"); !errors.Is(err, ErrUsernameTaken) {
		t.Errorf("case-insensitive duplicate: err = %v, want ErrUsernameTaken", err)
	}
	if _, err := s.SetUsername(ctx, a.ID, "gavin"); err != nil {
		t.Errorf("re-casing own username: %v", err)
	}
	if _, err := s.SetUsername(ctx, b.ID, "no spaces"); !errors.Is(err, ErrInvalidUsername) {
		t.Errorf("err = %v, want ErrInvalidUsername", err)
	}
	if _, err := s.SetUsername(ctx, bson.NewObjectID(), "nobody"); !errors.Is(err, ErrNotFound) {
		t.Errorf("err = %v, want ErrNotFound", err)
	}
}

// The validator is the last line of defence against bad writes from any code path.
func TestValidatorRejectsBadDocuments(t *testing.T) {
	_, database := newStore(t)
	coll := database.Collection(Collection)
	ctx := context.Background()
	valid := func() bson.M {
		now := time.Now()
		return bson.M{
			"_id":            bson.NewObjectID(),
			"authProvider":   auth.Apple,
			"providerUserId": "sub-" + bson.NewObjectID().Hex(),
			"bank":           int64(-400),
			"streak":         int64(0),
			"stats":          bson.M{"seen": 0, "correct": 0, "bestStreak": 0},
			"createdAt":      now,
			"lastSignInAt":   now,
		}
	}
	if _, err := coll.InsertOne(ctx, valid()); err != nil {
		t.Fatalf("valid document rejected: %v", err)
	}

	tests := map[string]func(bson.M){
		"unknown provider":     func(d bson.M) { d["authProvider"] = "facebook" },
		"missing provider id":  func(d bson.M) { delete(d, "providerUserId") },
		"empty provider id":    func(d bson.M) { d["providerUserId"] = "" },
		"bank as string":       func(d bson.M) { d["bank"] = "1000" },
		"bank as double":       func(d bson.M) { d["bank"] = 10.5 },
		"missing bank":         func(d bson.M) { delete(d, "bank") },
		"negative streak":      func(d bson.M) { d["streak"] = int64(-1) },
		"bad username":         func(d bson.M) { d["username"] = "has space" },
		"null username":        func(d bson.M) { d["username"] = nil },
		"long display name":    func(d bson.M) { d["displayName"] = strings.Repeat("x", DisplayNameMaxLen+1) },
		"empty display name":   func(d bson.M) { d["displayName"] = "" },
		"stats missing field":  func(d bson.M) { d["stats"] = bson.M{"seen": 0, "correct": 0} },
		"stats extra field":    func(d bson.M) { d["stats"] = bson.M{"seen": 0, "correct": 0, "bestStreak": 0, "x": 1} },
		"negative stat":        func(d bson.M) { d["stats"] = bson.M{"seen": -1, "correct": 0, "bestStreak": 0} },
		"createdAt as string":  func(d bson.M) { d["createdAt"] = "2026-12-03" },
		"string _id":           func(d bson.M) { d["_id"] = "u_gavin" },
		"missing lastSignInAt": func(d bson.M) { delete(d, "lastSignInAt") },
	}
	for name, edit := range tests {
		t.Run(name, func(t *testing.T) {
			d := valid()
			edit(d)
			_, err := coll.InsertOne(ctx, d)
			var we mongo.WriteException
			if !errors.As(err, &we) || len(we.WriteErrors) == 0 || we.WriteErrors[0].Code != 121 {
				t.Errorf("err = %v, want document validation failure (121)", err)
			}
		})
	}
}
