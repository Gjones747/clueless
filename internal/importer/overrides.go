package importer

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"slices"
	"sync"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"github.com/Gjones747/clueless/internal/clues"
)

// Override is one line of an overrides file: alternates to add to every clue with
// a correct response, or a hand-picked Wikipedia title for specific clues.
type Override struct {
	Response   string   `json:"response,omitempty"`
	Alternates []string `json:"alternates,omitempty"`
	Title      string   `json:"title,omitempty"`
	IDs        []string `json:"ids,omitempty"`
}

// Overrides is a parsed overrides file, merged by response and by title.
type Overrides struct {
	Alternates map[string][]string // correct response -> alternates to add
	Titles     map[string][]string // Wikipedia title -> clue IDs
}

// ReadOverrides parses a JSON Lines overrides file.
func ReadOverrides(r io.Reader) (Overrides, error) {
	o := Overrides{Alternates: map[string][]string{}, Titles: map[string][]string{}}
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 1<<20), 1<<20)
	for n := 1; sc.Scan(); n++ {
		if len(sc.Bytes()) == 0 {
			continue
		}
		var v Override
		if err := json.Unmarshal(sc.Bytes(), &v); err != nil {
			return o, fmt.Errorf("line %d: %w", n, err)
		}
		switch {
		case v.Response != "" && len(v.Alternates) > 0 && v.Title == "" && len(v.IDs) == 0:
			for _, a := range v.Alternates {
				if a != "" && !slices.Contains(o.Alternates[v.Response], a) {
					o.Alternates[v.Response] = append(o.Alternates[v.Response], a)
				}
			}
		case v.Title != "" && len(v.IDs) > 0 && v.Response == "" && len(v.Alternates) == 0:
			o.Titles[v.Title] = append(o.Titles[v.Title], v.IDs...)
		default:
			return o, fmt.Errorf("line %d: want either response+alternates or title+ids", n)
		}
	}
	return o, sc.Err()
}

// OverrideStats counts what ApplyOverrides changed.
type OverrideStats struct {
	AlternateClues int64 // clues that gained an alternate
	Titles         int   // titles applied
	BadTitles      int   // titles with no usable article (missing, disambiguation, empty)
	WikiClues      int64 // clues that got a Wikipedia summary
}

// ApplyOverrides adds the alternates, then fetches a summary for each title and
// stores it on its clues with wikiSource "manual". It never replaces an article the
// resolver found, and re-running skips clues already filled, so it is resumable.
func ApplyOverrides(ctx context.Context, db *mongo.Database, wc *WikiClient, o Overrides, workers int) (OverrideStats, error) {
	coll := db.Collection(clues.Collection)
	var stats OverrideStats

	var batch []mongo.WriteModel
	flush := func() error {
		if len(batch) == 0 {
			return nil
		}
		res, err := coll.BulkWrite(ctx, batch, options.BulkWrite().SetOrdered(false))
		if err != nil {
			return fmt.Errorf("add alternates: %w", err)
		}
		stats.AlternateClues += res.ModifiedCount
		batch = batch[:0]
		return nil
	}
	for r, alts := range o.Alternates {
		batch = append(batch, mongo.NewUpdateManyModel().
			SetFilter(bson.M{"answer.correctResponse": r}).
			SetUpdate(bson.M{"$addToSet": bson.M{"answer.alternates": bson.M{"$each": alts}}}))
		if len(batch) == batchSize {
			if err := flush(); err != nil {
				return stats, err
			}
		}
	}
	if err := flush(); err != nil {
		return stats, err
	}
	log.Printf("overrides: %d clues gained alternates", stats.AlternateClues)

	titles := make([]string, 0, len(o.Titles))
	for t := range o.Titles {
		titles = append(titles, t)
	}
	slices.Sort(titles)

	var mu sync.Mutex
	jobs := make(chan string)
	errs := make(chan error, workers)
	var wg sync.WaitGroup
	for range workers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for t := range jobs {
				n, ok, err := applyTitle(ctx, coll, wc, t, o.Titles[t])
				if err != nil {
					errs <- err
					return
				}
				mu.Lock()
				if ok {
					stats.Titles++
				} else {
					stats.BadTitles++
				}
				stats.WikiClues += n
				if done := stats.Titles + stats.BadTitles; done%1000 == 0 {
					log.Printf("overrides: %d/%d titles, %d clues updated", done, len(titles), stats.WikiClues)
				}
				mu.Unlock()
			}
		}()
	}
	var sendErr error
send:
	for _, t := range titles {
		select {
		case jobs <- t:
		case sendErr = <-errs:
			break send
		}
	}
	close(jobs)
	wg.Wait()
	close(errs)
	return stats, errors.Join(sendErr, <-errs)
}

func manualFilter(ids []string) bson.M {
	return bson.M{"_id": bson.M{"$in": ids}, "wikiStatus": bson.M{"$ne": clues.WikiFound}}
}

func applyTitle(ctx context.Context, coll *mongo.Collection, wc *WikiClient, title string, ids []string) (int64, bool, error) {
	filter := manualFilter(ids)
	if n, err := coll.CountDocuments(ctx, filter); err != nil {
		return 0, false, fmt.Errorf("count clues for %q: %w", title, err)
	} else if n == 0 {
		return 0, true, nil
	}
	wiki, err := wc.summary(ctx, title)
	if err != nil || wiki == nil {
		if wiki == nil && err == nil {
			log.Printf("overrides: no usable article for %q", title)
		}
		return 0, false, err
	}
	res, err := coll.UpdateMany(ctx, filter, bson.M{"$set": bson.M{
		"wiki": wiki, "wikiStatus": clues.WikiFound, "wikiSource": clues.WikiManual, "wikiCheckedAt": time.Now().UTC(),
	}})
	if err != nil {
		return 0, false, fmt.Errorf("save wiki for %q: %w", title, err)
	}
	return res.ModifiedCount, true, nil
}
