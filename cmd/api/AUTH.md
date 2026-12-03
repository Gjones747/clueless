# Sign-in

How the API handles sign-in (step 3 of the build order in the design doc): Sign in with Apple and Google, picking a username, and logout.

| Variable | Meaning |
| --- | --- |
| `MONGO_URI` | MongoDB connection string (required) |
| `MONGO_DB` | Database name, default `clueless` |
| `PORT` | Listen port (required) |
| `APPLE_CLIENT_IDS` | Comma-separated app bundle ID and any services IDs. Empty turns off `POST /auth/apple` |
| `GOOGLE_CLIENT_IDS` | Comma-separated Google OAuth client IDs (iOS, Android, web). Empty turns off `POST /auth/google` |

On startup the server creates the `users` and `sessions` collections, or updates them, with their validators and indexes.

## Endpoints

| Endpoint | Auth | Request | Response |
| --- | --- | --- | --- |
| `POST /auth/apple`, `POST /auth/google` | none | `{"idToken": "...", "displayName": "Gavin"}` | `200 {"token", "user", "needsUsername"}`, `401 invalid_token` |
| `POST /auth/username` | bearer | `{"username": "gavin"}` | `200` user, `400 invalid_username`, `409 username_taken` |
| `POST /auth/logout` | bearer | none | `204` |
| `GET /me` | bearer | none | `200` user |
| `GET /healthz` | none | none | `204` |

The `displayName` field is optional. Apple gives the user's name to the app only on the first sign-in, and puts it in the credential, not the ID token, so the app passes it along here. For Google the server reads the name from the token. A name is saved only when the account is created.

Errors look like `{"error": "username_taken", "message": "that username is taken"}`. A missing, unknown or expired bearer token returns `401 unauthorized`.

## How sign-in works

1. **ID token check** (`internal/auth`): the server checks the RS256 signature against the provider's published keys (cached, and fetched again when an unknown key ID appears, at most once a minute). It also checks the issuer, that the audience is one of the configured client IDs, and the expiry, allowing 1 minute of clock skew. Email is kept only if the provider marks it verified.
2. **Account** (`internal/users`): an upsert on (provider, provider user ID) returns the existing account or creates one with a $0 bank. A unique index means two sign-ins at the same moment still make only one account.
3. **Session** (`internal/sessions`): the server returns 32 random bytes as the token and stores only the token's SHA-256 hash. If a session goes unused for 180 days, a TTL index deletes it. Logout deletes only the current device's session.

## Usernames

Usernames are 3–20 letters, digits or underscores. They are unique ignoring case (`Gavin` blocks `gavin`) but keep the casing the user typed. Uniqueness comes from a case-insensitive collation on a partial unique index, so the many accounts that don't have a username yet don't collide. Players can change their username later.

## Validators

`users` and `sessions` both use strict `$jsonSchema` validators, set the same way as on `clues`. Mongo rejects any write that doesn't match: an unknown provider, a bank that isn't an integer, a negative streak or stat, a malformed username, or a session keyed by anything other than a token hash. Nested objects (`stats`) and session documents allow no extra fields. Top-level user fields are open, so later features can add fields without a schema migration.

## Tests

```
go test ./...                                              # unit tests; database tests skip
MONGO_TEST_URI=mongodb://localhost:27017 go test ./...     # also runs validator, store and HTTP tests
```

Database tests create a throwaway `test_<id>` database and drop it afterwards.
