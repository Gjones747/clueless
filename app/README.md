# app

The Clueless iOS app: Expo (SDK 58) + React Native + Expo Router. Screens follow the [design canvas](https://claude.ai/artifact/FnNh9JhsAkP6boH74L6PGy) and the [design doc](../docs/design-doc.md).

## Run it

```
cp .env.example .env.local      # points at https://clueless-api.gavn.sh; EXPO_PUBLIC_MOCK_API=1 runs without a backend
npm install
npx expo run:ios                # dev build in the simulator (first build takes a few minutes)
```

A dev build is needed rather than Expo Go because Google Sign-In ships native code. With `EXPO_PUBLIC_MOCK_API=1` the app talks to an in-memory fake backend (`src/api/mock.ts`) with 20 sample clues, and both sign-in buttons skip the real Apple and Google sheets.

```
npm test             # grader against ../testdata/grader-cases.json
npm run typecheck
```

## Layout

| Path | What |
| --- | --- |
| `src/app/` | Screens: `index` (home), `play` (clue, right, wrong), `sign-in`, `username`, `profile` |
| `src/game/db.ts` | SQLite: `tickets`, `outbox`, `state` |
| `src/game/store.ts` | Play engine: local grading, outbox, sync, refill, guest mode, bank and streak |
| `src/grader/` | TypeScript grader; the Go one must pass the same `testdata/grader-cases.json` |
| `src/auth/` | Session (token in the keychain), Apple and Google sign-in |
| `src/api/` | HTTP client, response types, mock backend |

## What the app expects from the backend

The backend serves only `GET /guest/clues` so far, so guest play works against it but sign-in, refill and sync need `EXPO_PUBLIC_MOCK_API=1` until those endpoints exist. The app is written against the design doc's API, plus these details the doc leaves open:

- **Device ID:** game endpoints get an `X-Device-Id` header (a UUID kept in the keychain, so it survives reinstalls).
- **`GET /game/tickets`** returns `{"tickets": [...]}`. The app calls it once after sign-in to recover open tickets.
- **`POST /game/sync`** returns one entry in `results` per sent item, in the same order. The app drops every item it sent once it gets a 200, so an item the server can't apply should still get an entry (e.g. `"status": "not_found"`), not fail the whole request. Answers go oldest ticket first (by `seq`).
- **`GET /leaderboard?period=all`** returns `{"period": "all", "entries": [{"userId", "username", "displayName", "streak", "bank", "isMe"}]}`, sorted by bank.
- **Final Jeopardy:** a clue with `round: "final"` or no `value` is worth $2,000.

## Config

| Variable | Meaning |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Backend base URL (default `https://clueless-api.gavn.sh`) |
| `EXPO_PUBLIC_MOCK_API` | `1` uses the in-app fake backend |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Google iOS OAuth client. Also turns on the Google Sign-In config plugin |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` | Optional. If set, Google ID tokens are issued for this client ID instead of the iOS one, so the server's `GOOGLE_CLIENT_IDS` must include whichever one is used |

The bundle ID is `sh.gavn.clueless`; the server's `APPLE_CLIENT_IDS` must include it.
