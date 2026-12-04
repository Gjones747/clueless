package clues

import (
	"context"
	"fmt"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
)

// Card is a clue as the app receives it: the clue, its answer and its Wikipedia summary.
type Card struct {
	Clue   CardClue `json:"clue"`
	Answer Answer   `json:"answer"`
	Wiki   *Wiki    `json:"wiki"`
}

type CardClue struct {
	Category        string `json:"category"`
	CategoryComment string `json:"categoryComment"`
	Value           int    `json:"value"`
	Text            string `json:"text"`
	Round           Round  `json:"round"`
	IsDailyDouble   bool   `json:"isDailyDouble"`
	AirDate         string `json:"airDate"`
}

func (c Clue) Card() Card {
	alternates := c.Answer.Alternates
	if alternates == nil {
		alternates = []string{}
	}
	return Card{
		Clue: CardClue{
			Category:        c.Category,
			CategoryComment: c.CategoryComment,
			Value:           c.Value,
			Text:            c.Text,
			Round:           c.Round,
			IsDailyDouble:   c.IsDailyDouble,
			AirDate:         c.AirDate,
		},
		Answer: Answer{CorrectResponse: c.Answer.CorrectResponse, Alternates: alternates},
		Wiki:   c.Wiki,
	}
}

// cardFields is the projection for the fields a Card needs.
var cardFields = bson.M{
	"category": 1, "categoryComment": 1, "value": 1, "text": 1, "round": 1,
	"isDailyDouble": 1, "airDate": 1, "answer": 1, "wiki": 1,
}

// Sample returns up to n distinct clues picked uniformly at random.
func Sample(ctx context.Context, database *mongo.Database, n int) ([]Clue, error) {
	pipeline := mongo.Pipeline{
		{{Key: "$sample", Value: bson.M{"size": n}}},
		{{Key: "$project", Value: cardFields}},
	}
	cur, err := database.Collection(Collection).Aggregate(ctx, pipeline)
	if err != nil {
		return nil, fmt.Errorf("sample clues: %w", err)
	}
	var sampled []Clue
	if err := cur.All(ctx, &sampled); err != nil {
		return nil, fmt.Errorf("read sampled clues: %w", err)
	}
	// $sample can repeat a document on large collections.
	seen := make(map[string]bool, len(sampled))
	out := sampled[:0]
	for _, c := range sampled {
		if !seen[c.ID] {
			seen[c.ID] = true
			out = append(out, c)
		}
	}
	return out, nil
}
