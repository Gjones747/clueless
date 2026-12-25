// Package clues defines the clues collection: document shape, validator and indexes.
package clues

import (
	"context"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"

	"github.com/Gjones747/clueless/internal/db"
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

// WikiManual marks a Wikipedia article picked by hand rather than by the resolver.
const WikiManual = "manual"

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
	WikiSource      string     `bson:"wikiSource,omitempty" json:"-"`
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
		"wikiSource":    bson.M{"enum": bson.A{WikiManual}},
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
func Ensure(ctx context.Context, database *mongo.Database) error {
	return db.EnsureCollection(ctx, database, Collection, Schema, indexes)
}
