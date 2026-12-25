package importer

import (
	"context"
	"fmt"
	"io"
	"log"
	"sync"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"github.com/Gjones747/clueless/internal/clues"
)

// Stats counts what an import kept and skipped.
type Stats struct {
	Rows     int
	Kept     int
	Inserted int64
	Updated  int64
	Deleted  int64
	Skipped  map[string]int
}

func (s Stats) String() string {
	return fmt.Sprintf("rows=%d kept=%d inserted=%d updated=%d deleted=%d skipped=%v", s.Rows, s.Kept, s.Inserted, s.Updated, s.Deleted, s.Skipped)
}

// Parse reads the dataset and calls fn for each kept, deduplicated clue, and drop
// (if non-nil) with the ID of each clue removed by a content filter.
func Parse(r io.Reader, source string, fn func(clues.Clue) error, drop func(id string)) (Stats, error) {
	stats := Stats{Skipped: map[string]int{}}
	seen := map[string]bool{}
	var fnErr error
	err := ReadTSV(r, func(row Row) {
		if fnErr != nil {
			return
		}
		stats.Rows++
		c, reason := Transform(row, source)
		if reason == "" && seen[c.ID] {
			reason = SkipDuplicate
		}
		if reason != "" {
			stats.Skipped[reason]++
			if drop != nil && reason != SkipDuplicate && c.ID != "" {
				drop(c.ID)
			}
			return
		}
		seen[c.ID] = true
		stats.Kept++
		fnErr = fn(c)
	}, func(reason string) {
		stats.Rows++
		stats.Skipped[reason]++
	})
	if fnErr != nil {
		return stats, fnErr
	}
	return stats, err
}

const batchSize = 1000

// Load upserts every clue from the dataset and deletes stored clues that a filter now
// drops. Re-running is safe: clue fields are refreshed, alternates are merged (keeping
// ones added by appeals) and Wikipedia data is left alone.
func Load(ctx context.Context, db *mongo.Database, r io.Reader, source string) (Stats, error) {
	coll := db.Collection(clues.Collection)
	now := time.Now().UTC()
	var batch []mongo.WriteModel
	var dropped []string
	var inserted, updated int64
	written := 0

	flush := func() error {
		if len(batch) == 0 {
			return nil
		}
		res, err := coll.BulkWrite(ctx, batch, options.BulkWrite().SetOrdered(false))
		if err != nil {
			return fmt.Errorf("bulk upsert: %w", err)
		}
		inserted += res.UpsertedCount
		updated += res.ModifiedCount
		batch = batch[:0]
		return nil
	}

	stats, err := Parse(r, source, func(c clues.Clue) error {
		batch = append(batch, mongo.NewUpdateOneModel().
			SetFilter(bson.M{"_id": c.ID}).
			SetUpdate(upsertUpdate(c, now)).
			SetUpsert(true))
		if len(batch) == batchSize {
			if err := flush(); err != nil {
				return err
			}
			if written += batchSize; written%50000 == 0 {
				log.Printf("written %d clues so far", written)
			}
		}
		return nil
	}, func(id string) { dropped = append(dropped, id) })
	if err == nil {
		err = flush()
	}
	stats.Inserted, stats.Updated = inserted, updated
	if err == nil && len(dropped) > 0 {
		res, delErr := coll.DeleteMany(ctx, bson.M{"_id": bson.M{"$in": dropped}})
		if delErr != nil {
			return stats, fmt.Errorf("delete dropped clues: %w", delErr)
		}
		stats.Deleted = res.DeletedCount
	}
	return stats, err
}

func upsertUpdate(c clues.Clue, now time.Time) bson.M {
	set := bson.M{
		"category":               c.Category,
		"text":                   c.Text,
		"value":                  c.Value,
		"round":                  c.Round,
		"isDailyDouble":          c.IsDailyDouble,
		"airDate":                c.AirDate,
		"source":                 c.Source,
		"answer.correctResponse": c.Answer.CorrectResponse,
	}
	unset := bson.M{}
	for field, v := range map[string]string{"categoryComment": c.CategoryComment, "notes": c.Notes} {
		if v != "" {
			set[field] = v
		} else {
			unset[field] = ""
		}
	}
	update := bson.M{
		"$set":         set,
		"$addToSet":    bson.M{"answer.alternates": bson.M{"$each": c.Answer.Alternates}},
		"$setOnInsert": bson.M{"wikiStatus": clues.WikiPending, "importedAt": now},
	}
	if len(unset) > 0 {
		update["$unset"] = unset
	}
	return update
}

// WikiStats counts Wikipedia resolver outcomes.
type WikiStats struct {
	Lookups int
	Found   int
	None    int
	Clues   int64
}

// ResolveWiki looks up a Wikipedia article for every pending clue, plus clues
// last checked before refreshBefore when it is non-zero (except hand-picked ones).
// Clues sharing a correct response are resolved with one lookup.
func ResolveWiki(ctx context.Context, db *mongo.Database, wc *WikiClient, workers int, refreshBefore time.Time, limit int) (WikiStats, error) {
	coll := db.Collection(clues.Collection)
	todo := bson.M{"wikiStatus": clues.WikiPending}
	if !refreshBefore.IsZero() {
		// Hand-picked articles keep their pick; the resolver would replace it with its own guess.
		todo = bson.M{"$or": bson.A{todo, bson.M{"wikiCheckedAt": bson.M{"$lt": refreshBefore}, "wikiSource": bson.M{"$ne": clues.WikiManual}}}}
	}

	var (
		mu    sync.Mutex
		stats WikiStats
	)
	for limit <= 0 || stats.Lookups < limit {
		cur, err := coll.Find(ctx, todo, options.Find().
			SetProjection(bson.M{"answer": 1}).
			SetLimit(int64(batchSize)))
		if err != nil {
			return stats, fmt.Errorf("find pending clues: %w", err)
		}
		var batch []clues.Clue
		if err := cur.All(ctx, &batch); err != nil {
			return stats, fmt.Errorf("read pending clues: %w", err)
		}
		if len(batch) == 0 {
			return stats, nil
		}

		// One lookup per distinct response in the batch.
		seen := map[string]bool{}
		var unique []clues.Answer
		for _, c := range batch {
			if !seen[c.Answer.CorrectResponse] && (limit <= 0 || stats.Lookups+len(unique) < limit) {
				seen[c.Answer.CorrectResponse] = true
				unique = append(unique, c.Answer)
			}
		}
		jobs := make(chan clues.Answer)
		errs := make(chan error, workers)
		var wg sync.WaitGroup
		for range workers {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for a := range jobs {
					n, found, err := resolveOne(ctx, coll, wc, a, todo)
					if err != nil {
						errs <- err
						return
					}
					mu.Lock()
					stats.Lookups++
					stats.Clues += n
					if found {
						stats.Found++
					} else {
						stats.None++
					}
					mu.Unlock()
				}
			}()
		}
		var sendErr error
	send:
		for _, a := range unique {
			select {
			case jobs <- a:
			case sendErr = <-errs:
				break send
			}
		}
		close(jobs)
		wg.Wait()
		close(errs)
		if sendErr == nil {
			sendErr = <-errs
		}
		if sendErr != nil {
			return stats, sendErr
		}
		log.Printf("wiki: %d lookups, %d found, %d none, %d clues updated", stats.Lookups, stats.Found, stats.None, stats.Clues)
	}
	return stats, nil
}

func resolveOne(ctx context.Context, coll *mongo.Collection, wc *WikiClient, a clues.Answer, todo bson.M) (int64, bool, error) {
	wiki, err := wc.Resolve(ctx, WikiCandidates(a))
	if err != nil {
		return 0, false, err
	}
	now := time.Now().UTC()
	update := bson.M{"$set": bson.M{"wikiStatus": clues.WikiNone, "wikiCheckedAt": now}, "$unset": bson.M{"wiki": ""}}
	if wiki != nil {
		update = bson.M{"$set": bson.M{"wikiStatus": clues.WikiFound, "wikiCheckedAt": now, "wiki": wiki}}
	}
	filter := bson.M{"$and": bson.A{todo, bson.M{"answer.correctResponse": a.CorrectResponse}}}
	res, err := coll.UpdateMany(ctx, filter, update)
	if err != nil {
		return 0, false, fmt.Errorf("save wiki for %q: %w", a.CorrectResponse, err)
	}
	return res.ModifiedCount, wiki != nil, nil
}
