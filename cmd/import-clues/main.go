// Command import-clues loads past Jeopardy clues into MongoDB and attaches
// Wikipedia summaries. See README.md in this directory.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"os"
	"os/signal"
	"path"
	"syscall"
	"time"

	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"github.com/Gjones747/clueless/internal/clues"
	"github.com/Gjones747/clueless/internal/importer"
)

const usage = `usage: import-clues <command> [flags]

commands:
  load     download the clue dataset and upsert it into the clues collection
  wiki     resolve Wikipedia articles and summaries for clues
  preview  parse the dataset and print sample clues as JSON (no database)

MONGO_URI (required for load and wiki) is the MongoDB connection string.
Run "import-clues <command> -h" for a command's flags.
`

func main() {
	log.SetFlags(log.Ltime)
	if len(os.Args) < 2 {
		fmt.Fprint(os.Stderr, usage)
		os.Exit(2)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	var err error
	switch cmd, args := os.Args[1], os.Args[2:]; cmd {
	case "load":
		err = runLoad(ctx, args)
	case "wiki":
		err = runWiki(ctx, args)
	case "preview":
		err = runPreview(args)
	default:
		fmt.Fprint(os.Stderr, usage)
		os.Exit(2)
	}
	if err != nil {
		log.Fatal(err)
	}
}

func datasetFlags(fs *flag.FlagSet) (src, cache *string) {
	src = fs.String("src", importer.DefaultDatasetURL, "dataset URL, .zip or .tsv")
	cache = fs.String("cache", "data", "directory for the downloaded dataset")
	return
}

func runLoad(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("load", flag.ExitOnError)
	src, cache := datasetFlags(fs)
	fs.Parse(args)

	db, closeDB, err := connect(ctx)
	if err != nil {
		return err
	}
	defer closeDB()
	if err := clues.Ensure(ctx, db); err != nil {
		return err
	}
	r, err := importer.OpenDataset(*src, *cache)
	if err != nil {
		return err
	}
	defer r.Close()

	start := time.Now()
	stats, err := importer.Load(ctx, db, r, sourceName(*src))
	log.Printf("load: %s in %s", stats, time.Since(start).Round(time.Second))
	return err
}

func runWiki(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("wiki", flag.ExitOnError)
	rate := fs.Float64("rate", 10, "max Wikipedia requests per second")
	workers := fs.Int("workers", 4, "concurrent lookups")
	refresh := fs.Duration("refresh", 0, "also re-check clues last checked longer ago than this, e.g. 2160h (90 days)")
	limit := fs.Int("limit", 0, "stop after about this many lookups (0 = all)")
	fs.Parse(args)

	db, closeDB, err := connect(ctx)
	if err != nil {
		return err
	}
	defer closeDB()
	if err := clues.Ensure(ctx, db); err != nil {
		return err
	}
	var before time.Time
	if *refresh > 0 {
		before = time.Now().Add(-*refresh)
	}
	start := time.Now()
	stats, err := importer.ResolveWiki(ctx, db, importer.NewWikiClient(*rate), *workers, before, *limit)
	log.Printf("wiki: %d lookups, %d found, %d none, %d clues updated in %s",
		stats.Lookups, stats.Found, stats.None, stats.Clues, time.Since(start).Round(time.Second))
	return err
}

func runPreview(args []string) error {
	fs := flag.NewFlagSet("preview", flag.ExitOnError)
	src, cache := datasetFlags(fs)
	every := fs.Int("every", 50000, "print every Nth kept clue")
	fs.Parse(args)

	r, err := importer.OpenDataset(*src, *cache)
	if err != nil {
		return err
	}
	defer r.Close()
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	n := 0
	stats, err := importer.Parse(r, sourceName(*src), func(c clues.Clue) error {
		if n++; n%*every == 0 {
			return enc.Encode(c)
		}
		return nil
	})
	log.Printf("preview: %s", stats)
	return err
}

func connect(ctx context.Context) (*mongo.Database, func(), error) {
	uri := os.Getenv("MONGO_URI")
	if uri == "" {
		return nil, nil, fmt.Errorf("MONGO_URI is not set")
	}
	client, err := mongo.Connect(options.Client().ApplyURI(uri))
	if err != nil {
		return nil, nil, fmt.Errorf("connect: %w", err)
	}
	pingCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	if err := client.Ping(pingCtx, nil); err != nil {
		client.Disconnect(context.Background())
		return nil, nil, fmt.Errorf("ping mongo: %w", err)
	}
	dbName := os.Getenv("MONGO_DB")
	if dbName == "" {
		dbName = "clueless"
	}
	return client.Database(dbName), func() { client.Disconnect(context.Background()) }, nil
}

func sourceName(src string) string {
	return "jwolle1/" + path.Base(src)
}
