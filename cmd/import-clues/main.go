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

	"github.com/Gjones747/clueless/internal/clues"
	"github.com/Gjones747/clueless/internal/db"
	"github.com/Gjones747/clueless/internal/importer"
)

const usage = `usage: import-clues <command> [flags]

commands:
  load             download the clue dataset and upsert it into the clues collection
  wiki             resolve Wikipedia articles and summaries for clues
  apply-overrides  add hand-reviewed alternates and Wikipedia picks from a file
  preview          parse the dataset and print sample clues as JSON (no database)

MONGO_URI (required for load, wiki and apply-overrides) is the MongoDB connection string.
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
	case "apply-overrides":
		err = runApplyOverrides(ctx, args)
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

	database, err := db.ConnectFromEnv(ctx)
	if err != nil {
		return err
	}
	defer database.Client().Disconnect(context.Background())
	if err := clues.Ensure(ctx, database); err != nil {
		return err
	}
	r, err := importer.OpenDataset(*src, *cache)
	if err != nil {
		return err
	}
	defer r.Close()

	start := time.Now()
	stats, err := importer.Load(ctx, database, r, sourceName(*src))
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

	database, err := db.ConnectFromEnv(ctx)
	if err != nil {
		return err
	}
	defer database.Client().Disconnect(context.Background())
	if err := clues.Ensure(ctx, database); err != nil {
		return err
	}
	var before time.Time
	if *refresh > 0 {
		before = time.Now().Add(-*refresh)
	}
	start := time.Now()
	stats, err := importer.ResolveWiki(ctx, database, importer.NewWikiClient(*rate), *workers, before, *limit)
	log.Printf("wiki: %d lookups, %d found, %d none, %d clues updated in %s",
		stats.Lookups, stats.Found, stats.None, stats.Clues, time.Since(start).Round(time.Second))
	return err
}

func runApplyOverrides(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("apply-overrides", flag.ExitOnError)
	rate := fs.Float64("rate", 10, "max Wikipedia requests per second")
	workers := fs.Int("workers", 4, "concurrent lookups")
	fs.Usage = func() {
		fmt.Fprintln(fs.Output(), "usage: import-clues apply-overrides [flags] overrides.jsonl")
		fs.PrintDefaults()
	}
	fs.Parse(args)
	if fs.NArg() != 1 {
		fs.Usage()
		os.Exit(2)
	}

	f, err := os.Open(fs.Arg(0))
	if err != nil {
		return err
	}
	defer f.Close()
	o, err := importer.ReadOverrides(f)
	if err != nil {
		return fmt.Errorf("%s: %w", fs.Arg(0), err)
	}
	log.Printf("overrides: %d responses with alternates, %d Wikipedia titles", len(o.Alternates), len(o.Titles))

	database, err := db.ConnectFromEnv(ctx)
	if err != nil {
		return err
	}
	defer database.Client().Disconnect(context.Background())
	if err := clues.Ensure(ctx, database); err != nil {
		return err
	}
	start := time.Now()
	stats, err := importer.ApplyOverrides(ctx, database, importer.NewWikiClient(*rate), o, *workers)
	log.Printf("overrides: %d clues gained alternates; %d titles applied, %d unusable; %d clues got a summary in %s",
		stats.AlternateClues, stats.Titles, stats.BadTitles, stats.WikiClues, time.Since(start).Round(time.Second))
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
	}, nil)
	log.Printf("preview: %s", stats)
	return err
}

func sourceName(src string) string {
	return "jwolle1/" + path.Base(src)
}
