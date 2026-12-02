// Package clues defines the clues collection: document shape, validator and indexes.
package clues

import (
	"context"
	"errors"
	"fmt"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

const Collection = "clues"

type Round string

const (
	RoundJeopardy Round = "jeopardy"
	RoundDouble   Round = "double"
	RoundFinal    Round = "final"
)

// FinalValue is the flat worth of a Final Jeopardy clue.
const FinalValue = 2000

type WikiStatus string

const (
	WikiPending WikiStatus = "pending"
	WikiFound   WikiStatus = "found"
	WikiNone    WikiStatus = "none"
)

// Clue is one document in the clues collection. ID is a hash of the clue text and
// response, so re-imports upsert in place and duplicates collapse to one clue.
type Clue struct {
	ID              string     `bson:"_id" json:"id"`
	Category        string     `bson:"category" json:"category"`
	CategoryComment string     `bson:"categoryComment,omitempty" json:"categoryComment,omitempty"`
	Text            string     `bson:"text" json:"text"`
	Value           int        `bson:"value" json:"value"`
	Round           Round      `bson:"round" json:"round"`
	IsDailyDouble   bool       `bson:"isDailyDouble" json:"isDailyDouble"`
	AirDate         string     `bson:"airDate" json:"airDate"`
	Notes           string     `bson:"notes,omitempty" json:"notes,omitempty"`
	Answer          Answer     `bson:"answer" json:"answer"`
	Wiki            *Wiki      `bson:"wiki,omitempty" json:"wiki,omitempty"`
	WikiStatus      WikiStatus `bson:"wikiStatus" json:"-"`
	WikiCheckedAt   *time.Time `bson:"wikiCheckedAt,omitempty" json:"-"`
	Source          string     `bson:"source" json:"-"`
	ImportedAt      time.Time  `bson:"importedAt" json:"-"`
}

type Answer struct {
	CorrectResponse string   `bson:"correctResponse" json:"correctResponse"`
	Alternates      []string `bson:"alternates" json:"alternates"`
}

type Wiki struct {
	Title   string `bson:"title" json:"title"`
	URL     string `bson:"url" json:"url"`
	Summary string `bson:"summary" json:"summary"`
}

var nonEmptyString = bson.M{"bsonType": "string", "minLength": 1}

// Schema is the $jsonSchema validator applied to the clues collection.
var Schema = bson.M{
	"bsonType": "object",
	"required": bson.A{"_id", "category", "text", "value", "round", "isDailyDouble", "airDate", "answer", "wikiStatus", "source", "importedAt"},
	"properties": bson.M{
		"_id":             nonEmptyString,
		"category":        nonEmptyString,
		"categoryComment": bson.M{"bsonType": "string"},
		"text":            nonEmptyString,
		"value":           bson.M{"bsonType": bson.A{"int", "long"}, "minimum": 1},
		"round":           bson.M{"enum": bson.A{string(RoundJeopardy), string(RoundDouble), string(RoundFinal)}},
		"isDailyDouble":   bson.M{"bsonType": "bool"},
		"airDate":         bson.M{"bsonType": "string", "pattern": `^\d{4}-\d{2}-\d{2}$`},
		"notes":           bson.M{"bsonType": "string"},
		"answer": bson.M{
			"bsonType":             "object",
			"required":             bson.A{"correctResponse", "alternates"},
			"additionalProperties": false,
			"properties": bson.M{
				"correctResponse": nonEmptyString,
				"alternates":      bson.M{"bsonType": "array", "items": nonEmptyString},
			},
		},
		"wiki": bson.M{
			"bsonType":             "object",
			"required":             bson.A{"title", "url", "summary"},
			"additionalProperties": false,
			"properties": bson.M{
				"title":   nonEmptyString,
				"url":     nonEmptyString,
				"summary": nonEmptyString,
			},
		},
		"wikiStatus":    bson.M{"enum": bson.A{string(WikiPending), string(WikiFound), string(WikiNone)}},
		"wikiCheckedAt": bson.M{"bsonType": "date"},
		"source":        nonEmptyString,
		"importedAt":    bson.M{"bsonType": "date"},
	},
}

var indexes = []mongo.IndexModel{
	// Wikipedia resolver: pending clues, then stale ones by check time.
	{Keys: bson.D{{Key: "wikiStatus", Value: 1}, {Key: "wikiCheckedAt", Value: 1}}},
	// Resolver fans one lookup out to every clue with the same response; appeals find clues by response too.
	{Keys: bson.D{{Key: "answer.correctResponse", Value: 1}}},
}

// Ensure creates the clues collection with its validator and indexes, or updates
// the validator on an existing one.
func Ensure(ctx context.Context, db *mongo.Database) error {
	names, err := db.ListCollectionNames(ctx, bson.M{"name": Collection})
	if err != nil {
		return fmt.Errorf("list collections: %w", err)
	}
	if len(names) == 0 {
		opts := options.CreateCollection().
			SetValidator(bson.M{"$jsonSchema": Schema}).
			SetValidationLevel("strict").
			SetValidationAction("error")
		if err := db.CreateCollection(ctx, Collection, opts); err != nil {
			return fmt.Errorf("create %s: %w", Collection, err)
		}
	} else {
		cmd := bson.D{
			{Key: "collMod", Value: Collection},
			{Key: "validator", Value: bson.M{"$jsonSchema": Schema}},
			{Key: "validationLevel", Value: "strict"},
			{Key: "validationAction", Value: "error"},
		}
		if err := db.RunCommand(ctx, cmd).Err(); err != nil {
			if !isUnauthorized(err) {
				return fmt.Errorf("update %s validator: %w", Collection, err)
			}
			fmt.Println("warning: not allowed to update the clues validator (needs dbAdmin); keeping the existing one")
		}
	}
	if _, err := db.Collection(Collection).Indexes().CreateMany(ctx, indexes); err != nil {
		return fmt.Errorf("create %s indexes: %w", Collection, err)
	}
	return nil
}

func isUnauthorized(err error) bool {
	var ce mongo.CommandError
	return errors.As(err, &ce) && ce.Code == 13
}
