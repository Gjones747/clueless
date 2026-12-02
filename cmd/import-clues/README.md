# import-clues

Loads past Jeopardy clues into the `clues` collection and adds a Wikipedia summary to each one. This is step 1 of the build order in the [design doc](../../docs/design-doc.md).

```
import-clues load      # download the dataset, clean it, upsert into Mongo
import-clues wiki      # resolve Wikipedia articles for clues that don't have one yet
import-clues preview   # parse the dataset and print sample clues (no database)
```

`MONGO_URI` is required for `load` and `wiki`. `MONGO_DB` defaults to `clueless`.

## Source

The importer does not crawl J! Archive. That site's robots.txt asks for 20 seconds between requests, so a full crawl would take about two days. Instead it uses [jwolle1/jeopardy_clue_dataset](https://github.com/jwolle1/jeopardy_clue_dataset), a cleaned export of J! Archive (seasons 1–42, about 544k clues) that already has most media clues removed. The release zip is downloaded once into `data/`, which is gitignored.

## Pipeline

1. **Clean:** undo the dataset's `\"` and HTML escapes and collapse whitespace.
2. **Drop:** clues presented on video or with audio (a stage direction like "(Sarah of the Clue Crew reports…)", or "[music plays]"), and "(1 of) …" responses that accept any item from a list.
3. **Answers:** split the J! Archive response into a correct response plus alternates:
   - `(Andrew) Jackson` → `Andrew Jackson`, alternate `Jackson`
   - `a marionette (or a puppet)` → `a marionette`, alternate `a puppet`
   - `Eggo (Eggos accepted)` → `Eggo`, alternate `Eggos`
   - `Marlon Brando or Dustin Hoffman` → alternates for each name
   - `an ant/aunt` → alternates `an ant`, `an aunt`
   - Any other trailing note in parentheses is dropped. Articles and "what is" phrasing are left in, because the grader strips them.
4. **Dedupe:** `_id` is a hash of the normalized clue text and response, so a clue that aired twice is stored once (the earliest airing wins) and re-running `load` updates clues in place.
5. **Score:** the value is the board value; Daily Doubles keep their board value, and Final Jeopardy is a flat $2,000.
6. **Wikipedia:** `wiki` tries up to 3 titles built from the answer against Wikipedia's REST summary API, following redirects. A missing article or a disambiguation page means no confident match: the clue gets `wikiStatus: "none"` and the app hides the box. All clues with the same correct response are filled from a single lookup.

Re-running `load` is safe. It refreshes clue fields and merges alternates, so alternates added by upheld appeals are kept, and it never touches Wikipedia data. `wiki` is resumable: stop it at any time and the next run picks up the clues that are still pending.

## Schema

`clues.Ensure` creates the collection with a strict `$jsonSchema` validator and indexes, using the shared helpers in [`internal/db`](../../internal/db/db.go) (connect, ensure collection). The Go source of truth is [`internal/clues/clues.go`](../../internal/clues/clues.go).

```jsonc
{
  "_id": "465291e9c4d69a657b9a95c2",        // hash of text + response
  "category": "\"V\"OCABULARY",
  "categoryComment": "(Alex: Each correct response ... will begin with the letter V.)", // optional
  "text": "It's a short drapery that can hang from the edge of a bed or table...",
  "value": 500,                              // board value; Final Jeopardy = 2000
  "round": "jeopardy",                       // jeopardy | double | final
  "isDailyDouble": false,
  "airDate": "1994-10-31",                   // YYYY-MM-DD
  "notes": "2004 Teen Tournament final game 1.", // optional
  "answer": {
    "correctResponse": "valance",
    "alternates": []
  },
  "wiki": {                                  // only when wikiStatus is "found"
    "title": "Valance (window treatment)",
    "url": "https://en.wikipedia.org/wiki/...",
    "summary": "..."
  },
  "wikiStatus": "found",                     // pending | found | none
  "wikiCheckedAt": ISODate("..."),
  "source": "jwolle1/jeopardy_dataset_seasons_1-42.zip",
  "importedAt": ISODate("...")
}
```

`answer` and `wiki` have the same shape as the `answer` and `wiki` objects in the refill and guest API responses, so the server can return them as stored.

Indexes: `{wikiStatus, wikiCheckedAt}` for the resolver, and `{answer.correctResponse}` so one lookup can update every clue with that response (appeals will use it too).

The `clueless` app user has `readWrite`, which can create the collection with its validator but cannot change the validator later (`collMod` needs `dbAdmin`). If the schema changes, `load` prints a warning; apply the new validator as root.

## Running on scarif

Mongo is only reachable on the `clueless` Docker network, so run the importer in a throwaway Go container on that network. No Go install is needed on scarif.

```sh
git clone https://github.com/Gjones747/clueless.git ~/clueless-src && cd ~/clueless-src
set -a; . ~/docker/clueless/.env; set +a   # loads MONGO_APP_PASSWORD

run() {
  docker run --rm --network clueless -v "$PWD":/src -w /src -v clueless-gocache:/go \
    -e MONGO_URI="mongodb://clueless:${MONGO_APP_PASSWORD}@mongo:27017/clueless?replicaSet=rs0" \
    golang:1.26 go run ./cmd/import-clues "$@"
}

run load        # about a minute; about 530k clues
```

`wiki` takes hours (about 10 requests per second, roughly 250k distinct answers), so run it detached:

```sh
docker run -d --name clueless-wiki --network clueless -v "$PWD":/src -w /src -v clueless-gocache:/go \
  -e MONGO_URI="mongodb://clueless:${MONGO_APP_PASSWORD}@mongo:27017/clueless?replicaSet=rs0" \
  golang:1.26 go run ./cmd/import-clues wiki
docker logs -f clueless-wiki     # progress every 1,000 clues
docker rm clueless-wiki          # when it has finished
```

To refresh summaries every few months, run `wiki -refresh 2160h`. This re-checks clues last checked more than 90 days ago, plus any that are still pending.
