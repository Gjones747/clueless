# Clueless

Mobile Jeopardy trainer: answer past clues one at a time, earn/lose the clue's value, see a Wikipedia summary after each answer, and review missed clues on a spaced delay until each is answered correctly three times. Friends compete on a bank leaderboard.

- Repo: https://github.com/Gjones747/clueless
- Design doc (source of truth for screens, visual style, data model, repetition logic, grading, API, build order, open questions): [docs/design-doc.md](docs/design-doc.md)
- Live design mockups: https://claude.ai/artifact/FnNh9JhsAkP6boH74L6PGy

Read the design doc before implementing anything. All of its open questions are resolved; see its "Decisions" section.

## Key decisions

- Hosting: public backend on scarif behind a Cloudflare Tunnel (same setup as https://jeopardy.gavn.sh/). MongoDB on scarif, reachable only by the backend over the internal Docker network.
- Scoring: bank can go negative; Daily Doubles at board value; Final Jeopardy a flat $2,000.
- Repetition: 3 correct in a row retires a clue; wrong or pass resets the count to 0. Passes are scheduled like wrong answers. Clues are random; ~2.5% are due reviews.
- Play: each phone caches ~500 one-time "tickets" (clue + answer + wiki). The app grades locally for an instant result and queues answers in an outbox; `POST /game/sync` sends them (online within a second, offline on reconnect). The server re-grades and owns the bank.
- Score integrity: block API tampering (no endpoint accepts a bank or right/wrong flag, one payout per ticket, answers in ticket order). Players seeing answers in app data is fine.
- Stack: Go backend, React Native app (iOS first). The grader is implemented in both Go and TypeScript and kept in sync by a shared test-case file; the server's result wins.
- Accounts: Sign in with Apple + Sign in with Google only (no passwords, no email). The server verifies the provider's ID token and issues its own session token; users pick a username on first sign-in.
- Guest play (no account): `GET /guest/clues` serves random clues; grading, bank and streak are local only, nothing tracked on the server. Signing up starts the account at $0.

## Development rules

- Comments: only where the code isn't self-explanatory; brief, descriptive, one line max.
- Scarif: never run commands on scarif yourself; tell the user what to run and why (this is a learning project).
