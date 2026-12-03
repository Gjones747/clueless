# Clueless — Jeopardy Trainer Design Doc

Nov 26, 2026 · @gj

## Key features

- **Real Jeopardy clues:** the full archive of past clues, one at a time, each worth its dollar value.
- **Learn as you play:** every answer shows the correct response and a short Wikipedia summary with a link.
- **Bank and streak:** right answers add the clue's value; wrong answers and passes subtract it. The bank can go negative.
- **Smart repeats:** clues you've answered come back weeks later, rarely enough not to crowd out new ones, until you get each one right three times in a row.
- **Typo-tolerant grading:** no need to phrase it as a question, and small typos still count.
- **Instant results:** answers are graded on the phone immediately; the server confirms in the background.
- **Offline play:** about 500 clues cached on the phone; answers sync when you reconnect.
- **Friends leaderboard:** add friends and rank by bank, all time or this week.
- **Appeals:** flag an answer the grader got wrong for review.
- **Guest mode:** play without an account; bank and streak stay on the phone.
- **One-tap sign-in:** Sign in with Apple or Google; no passwords.
- **Fair scores:** the server owns every bank, so no one can set their own or get paid twice for a clue.

## Overview

Clueless is a mobile trivia trainer built on the full archive of past Jeopardy clues. Players answer one clue at a time, earn or lose its dollar value, and see a Wikipedia summary after each answer so they learn the topic. Missed and answered clues come back later on a long delay until the player has answered each one correctly three times in a row.

Core loop:

1. Show a clue: dollar value at the top, clue text below, an answer box.
2. Player submits. The app grades the answer instantly on the phone and shows the result; the server re-grades it in the background and owns the official bank.
3. The answer locks in place, marked right or wrong, with a Wikipedia link and summary beneath it.
4. Player taps Next clue. The next clue is already on the phone, so it appears instantly. It is almost always new; occasionally it is one that is due for review.

The phone keeps about 500 clues cached, so play continues offline and answers sync when the connection returns.

Friends see each other on a leaderboard ranked by bank.

An account is optional. Guests can play right away: they get random clues, and their bank and streak live only on their phone. See [Guest play](#guest-play).

## Screens

The app opens on a home screen; the game itself is one screen in three states. The live, editable mockups are on the [design canvas](https://claude.ai/artifact/FnNh9JhsAkP6boH74L6PGy); the screenshots below are from it.

### 0. Home

- Header: app name on the left, profile button (initials) on the right.
- Your bank, large and centered, with your current streak beneath it ("7 in a row").
- Friends leaderboard: rank, avatar initials, name, current streak, and bank, sorted by bank. Your own row is highlighted in beige and labelled You.
- "All time" filter label (could switch to This week later), and an "+ Add friends" link under the list.
- A large Play button directly under your bank and streak, above the leaderboard, which opens the clue screen.
- Streak = consecutive correct answers. A wrong answer or a pass resets it to 0.
- **Guest version:** same bank, streak and Play button. The leaderboard is replaced by a card, "Sign up to save your progress and compete with friends", with Sign in with Apple and Sign in with Google buttons. The profile button opens the same choice.

&#91;image: Home screen: your bank and streak, large Play button, friends leaderboard\]

### 1. Clue

- Header: app name on the left, bank balance in a beige pill on the right.
- Category in small caps and the dollar value, large, centered at the top of the screen.
- The category description (the host's note on what the category wants, e.g. "Every capital in this category sits on a river"), in small gray italic between the category and the dollar value. Hidden when the clue has none.
- Clue text, centered, in a beige card below the dollar value.
- Answer box (placeholder "What is…"), a Submit button, and a Pass button.
- Pass costs the clue's value, same as a wrong answer. The button shows the amount ("Pass (−$800)") so the cost is clear before tapping.

&#91;image: Clue screen: dollar value, clue card, answer box, Submit and Pass\]

### 2. Answered right

- The bank pill turns green and shows the gain (+800).
- The category, category description and value stay at the top, slightly smaller than on the clue screen.
- The typed answer is locked into a green bar with a check mark.
- Below it: a Wikipedia link to the answer's article and a box with a 2–3 sentence summary.
- Next clue button at the bottom.

&#91;image: Answered right: green Correct bar, Wikipedia box, Next clue\]

### 3. Answered wrong (or passed)

- The bank pill turns dark gray and shows the loss (−800).
- The typed answer is locked into a dark bar with an X and struck through. A pass shows "Passed" instead.
- The correct response is shown beneath it.
- Same category header, Wikipedia link and summary box, then Next clue, plus an "I was right — appeal" link for answers the grader got wrong.

&#91;image: Answered wrong: struck-through answer, correct response, Wikipedia box, appeal link\]

## Visual style

The look borrows the feel of NYT Games — clean white page, warm beige cards, bold sans-serif type — without copying their proprietary fonts. Both fonts below are free Google Fonts. (A newspaper-style serif variant was tried and set aside; this is the working design.)

| Role | Font | Use |
| --- | --- | --- |
| Wordmark | Libre Caslon Text Bold | App name in the header |
| Everything else | Libre Franklin (400–800) | Dollar value, clue, buttons, body |

| Token | Hex | Use |
| --- | --- | --- |
| Page | #FFFFFF | Screen background |
| Ink | #121212 | Text, primary buttons, input border |
| Card | #EFEFE6 | Clue card, bank pill |
| Warm gray | #5A594E | Labels; wrong-answer bar |
| Correct | #A0C35A | Right-answer bar and bank pill |
| Rule | #DCDCD2 | Dividers, summary box border |
| Link | #2B59C3 | Wikipedia link |

Right and wrong differ in lightness (light green vs dark gray) as well as color, so they read for color-blind players.

## Data model

Six MongoDB collections. Per-clue progress and attempts live in their own collections, not inside the user record, because they grow to thousands of rows per player.

| Collection | One record per | Key fields |
| --- | --- | --- |
| clues | Past Jeopardy clue | text, response, alternate responses, category, category comment, value, round, daily double, air date, show number, has media, wiki title, wiki summary |
| users | Account | auth provider (apple / google), provider user id, email (optional), username, display name, avatar, bank, streak, stats (seen, accuracy, best streak), created at |
| attempts | Clue handed to a player (a "ticket") | user id, device id, clue id, seq, status (open / answered), typed answer, result, delta, issued at, answered at |
| user\_clue\_progress | User × clue | user id, clue id, correct count, times seen, last seen, next due, retired |
| friendships | Friend link | requester, recipient, status (pending / accepted / blocked) |
| appeals | Disputed grade | user id, attempt id, typed answer, status (pending / upheld / rejected) |

Indexes:

- `attempts` on (user id, device id, status, seq) to find open tickets in order.
- `user_clue_progress` on (user id, retired, next due) so due reviews are one query.
- `users` on username (unique, for friend search) and on (auth provider, provider user id) (unique, for sign-in).

## Repetition logic

A clue retires for a player after they answer it correctly three times in a row. A wrong answer or pass resets the correct count to 0, so a clue keeps coming back until the player really knows it.

| Answer | Correct count becomes | Next appearance |
| --- | --- | --- |
| Wrong or pass (any count) | 0 | \~14 days |
| 1st correct in a row | 1 | \~30 days |
| 2nd correct in a row | 2 | \~60 days |
| 3rd correct in a row | 3 | Retired |

- Each delay gets ±20% random jitter so reviews don't feel scheduled.
- Passes are scheduled exactly like wrong answers.
- Daily Doubles count once toward retirement, like any other clue.
- Choosing clues: almost always a uniformly random clue the player has never seen. About 2.5% are clues due for review instead (roughly 5–10 repeats in 300 clues). If none are due, all are new. The server applies this when it fills the phone's cache.

## Scoring

- A right answer adds the clue's value; a wrong answer or pass subtracts it. The bank can go negative.
- Daily Doubles play at their board value, with no wager.
- Final Jeopardy clues have no board value, so they are worth a flat $2,000.
- Streak = consecutive correct answers. A wrong answer or pass resets it to 0.

## Answer checking and Wikipedia summaries

The grader exists twice: in Go on the server, which decides the official result, and in TypeScript in the app, for an instant result. Both are tested against one shared file of test cases (`grader-cases.json`: typed answer, correct response, alternates, expected result), so they behave the same. Any change to the grading rules updates that file first, and both versions must pass it. If they ever disagree, the server wins.

1. Normalize: lowercase, drop punctuation, drop leading articles (the, a, an) and the "what is / who are" phrasing. Players don't have to phrase it as a question.
2. Exact match against the correct response or any stored alternate.
3. Fuzzy match for typos: allow a small edit distance scaled to answer length, and never fuzzy-match numbers or years.

Wikipedia link and summary:

- Resolve each clue's response to a Wikipedia article title once, during import, and store it on the clue.
- Pull the article's lead summary from Wikipedia's REST API and cache it on the clue, refreshed every few months.
- Wikipedia text is CC BY-SA licensed: show the "From Wikipedia" label and the link, as in the mock.
- If no confident match is found, hide the box rather than show the wrong article.

Appeals: the "I was right — appeal" link creates a pending appeal. An admin reviews it; an upheld appeal reverses the score change and adds the typed answer as an alternate. Appeals are never approved automatically, so they can't be used to farm money.

## How play works: tickets, cache and outbox

Every clue the server hands out is a **ticket**: a row in `attempts` with an ID, an order number (`seq`) and status `open`. A ticket can be answered once.

The phone keeps three local tables (SQLite):

| Table | Holds |
| --- | --- |
| tickets | Up to 500 open tickets, each with its clue, answer and Wikipedia summary |
| outbox | Answers the server hasn't confirmed yet |
| state | Last bank and streak from the server, last sync time |

The flow is the same online and offline. The only difference is how long the outbox waits.

1. **Play:** the app shows the lowest-`seq` ticket. On Submit, it grades locally, shows the result, and writes the answer to the outbox **before** showing it, so a closed app or dropped connection never loses an answer.
2. **Bank on screen:** the last bank from the server plus the deltas of answers still in the outbox.
3. **Sync:** whenever the phone is online, the outbox is sent within about a second, oldest first, in chunks of up to 100. Confirmed answers are removed, and the server's bank and streak become the new baseline.
4. **Refill:** when the phone is online and has fewer than 200 tickets, it asks for more; the server tops it up to 500.
5. **Out of clues offline:** if all 500 are used without a connection, the app shows "You're out of clues — connect to get more."

Each device has its own set of tickets, so two phones never hold the same ticket. A reinstall downloads that device's open tickets again.

## Guest play

Players can skip sign-up and play as a guest. Guest play is deliberately simple: nothing about a guest is stored on the server.

- **Clues:** the app downloads batches of 100 random clues, each with its answer and Wikipedia summary, and keeps about 500 cached, the same way as accounts, so guest play works offline too.
- **No tracking:** clues are picked at random from the whole archive. There are no tickets, no repetition schedule and no record of what the guest has seen. With several hundred thousand clues, repeats are rare anyway.
- **Grading:** done only in the app, with the same TypeScript grader.
- **Bank and streak:** stored only on the phone. Nothing is synced, and deleting the app erases them.
- **Not available to guests:** leaderboard, friends, appeals and stats.
- **Signing up later:** the new account starts at $0. A guest's bank only exists on the phone, so the server has no way to trust it. The sign-in screen says so: "Your guest bank of $4,200 stays on this device; your account starts fresh."

## Score integrity

The goal is simple: no one can set their own bank or get paid twice for one clue. Seeing answers in the app's data is fine; it's a game for fun.

1. **The server owns the bank.** The app sends only a ticket ID, the typed text (or a pass) and a time. No endpoint accepts a bank value or a right/wrong flag.
2. **One payout per ticket.** Answering closes the ticket in the same transaction that changes the bank. A resent answer returns its original result and changes nothing.
3. **Answers in ticket order.** The server rejects an answer while an earlier ticket on that device is still open, so a modified app can't skip hard clues.
4. **At most 500 open tickets per device.** New tickets come only as old ones are answered, which caps how much can be earned before syncing.
5. **The user comes from the session token,** never from the request body.
6. **Timestamps are clamped.** `answeredAt` is kept between the ticket's issue time and the moment the server receives it, so a changed phone clock can't move answers into another leaderboard week.
7. **Rate limit on sync requests** per user, since a reconnect legitimately sends hundreds of answers at once.
8. **Guest play can't touch any bank.** The guest endpoint only hands out clues; it is rate-limited per IP and has no way to record an answer.

## Backend API

All requests carry `Authorization: Bearer <token>`, except sign-in and the guest endpoint. JSON in and out.

| Area | Endpoint | Purpose |
| --- | --- | --- |
| Auth | `POST /auth/apple`, `POST /auth/google` | Exchange an Apple or Google ID token for a session token; creates the user with bank $0 on first sign-in |
| Auth | `POST /auth/username` | Pick a username after first sign-in |
| Auth | `POST /auth/logout` | End the session |
| Guest | `GET /guest/clues?count=100` | No login. Random clues with answers and Wikipedia summaries; the server stores nothing |
| Game | `POST /game/refill` | Top the device up to 500 open tickets; returns only the new ones |
| Game | `GET /game/tickets` | All of this device's open tickets (reinstall or recovery) |
| Game | `POST /game/sync` | Send queued answers, passes and appeals; returns official results, bank and streak |
| Profile | `GET /me`, `PATCH /me` | Profile, bank, streak and stats; update display name and avatar |
| Friends | `GET /users/search?q=` | Find users (blocked users hidden) |
| Friends | `GET /friends` | Friends plus incoming and outgoing requests |
| Friends | `POST /friends/requests`, `POST /friends/requests/:id/accept`, `/decline` | Send and answer requests |
| Friends | `DELETE /friends/:userId`, `POST /users/:userId/block` | Remove or block |
| Leaderboard | `GET /leaderboard?period=all` or `week` | Me plus friends, ranked by bank (all time) or by money earned this week |
| Admin | `GET /admin/appeals`, `POST /admin/appeals/:id/uphold`, `/reject` | Review appeals |

### Refill

```json
// POST /game/refill  →  response
{
  "bank": 12400,
  "streak": 8,
  "openCount": 500,
  "tickets": [
    {
      "id": "att_8f2k",
      "seq": 1041,
      "clue": {
        "category": "RIVERS",
        "categoryComment": "",
        "value": 800,
        "text": "Flowing north through 11 countries, it's generally considered the longest river in the world",
        "round": "jeopardy",
        "isDailyDouble": false,
        "airDate": "2009-03-12"
      },
      "answer": { "correctResponse": "the Nile", "alternates": ["Nile River", "Nile"] },
      "wiki": {
        "title": "Nile",
        "url": "https://en.wikipedia.org/wiki/Nile",
        "summary": "The Nile is a major north-flowing river in northeastern Africa..."
      }
    }
  ]
}
```

A refill of about 300 tickets is roughly 450 KB (about 150 KB compressed). A batch never contains a clue already in another open ticket.

### Sync

```json
// POST /game/sync  →  request
{
  "answers": [
    { "attemptId": "att_8f2k", "answer": "nile", "answeredAt": "2026-11-26T20:15:22Z" },
    { "attemptId": "att_9x1m", "pass": true, "answeredAt": "2026-11-26T20:15:51Z" },
    { "attemptId": "att_4qz7", "answer": "aida", "answeredAt": "2026-11-26T20:16:30Z" },
    { "attemptId": "att_4qz7", "appeal": true, "answeredAt": "2026-11-26T20:16:40Z" }
  ]
}

// response
{
  "results": [
    { "attemptId": "att_8f2k", "status": "applied", "result": "correct", "delta": 800 },
    { "attemptId": "att_9x1m", "status": "applied", "result": "passed", "delta": -400 },
    { "attemptId": "att_4qz7", "status": "already_applied", "result": "wrong", "delta": -1200 },
    { "attemptId": "att_4qz7", "status": "appeal_pending" }
  ],
  "bank": 11600,
  "streak": 0,
  "openCount": 497
}
```

The server handles each item in order, each in its own transaction: grade with its own copy of the answer, close the ticket, apply the bank and streak change, update `user_clue_progress`. `already_applied` means the answer was sent before and the response was lost; it is safe and pays nothing twice. If the server's result differs from the app's, the app updates the result bar and bank to match.

Errors: `401` bad or missing token; `404` ticket doesn't exist or isn't yours; `409` an earlier ticket is still open (out of order); `429` too many sync requests.

### Sign-in

Accounts use Sign in with Apple and Sign in with Google. There are no passwords, and the server never sends email. Apple's App Store rules require Sign in with Apple whenever an iOS app offers Google sign-in, so both are offered; Android shows only Google.

1. The app shows the system sign-in sheet (`expo-apple-authentication` for Apple, the Google Sign-In package for Google). The user approves with Face ID or their Google account.
2. Apple or Google gives the app an **ID token**: a signed JWT naming the user and the app it was issued for.
3. The app sends it to the server, which checks the signature against Apple's or Google's public keys, that it was issued for the Clueless app ID, and that it hasn't expired. Google has an official Go package for this (`google.golang.org/api/idtoken`); Apple's tokens are checked with a standard JWT library and Apple's published keys.
4. The server finds the user by provider plus the provider's user ID (`sub`), or creates one with bank $0, and returns a Clueless session token.

```json
// POST /auth/apple  (or /auth/google)  →  request
{ "idToken": "eyJraWQiOi..." }

// response
{ "token": "eyJhbGciOi...", "user": { "id": "u_gavin", "username": null, "displayName": "Gavin", "bank": 0, "streak": 0 }, "needsUsername": true }

// POST /auth/username  →  request
{ "username": "gavin" }
```

- **Usernames:** Apple and Google don't provide one, so a new account shows a "Pick a username" screen. Usernames are unique (case-insensitive) and are what friends search for.
- **Account key:** the provider's user ID never changes, even if the user changes their email, so accounts are keyed on it, not on email.
- **Apple shares the name and email only on the very first sign-in,** and the email may be a private relay address. The server saves them on that first sign-in. Email is optional and only informational, since the app never sends any.
- **Session tokens** are long-lived; `POST /auth/logout` ends one.

### Guest clues

```json
// GET /guest/clues?count=100  →  response
{
  "clues": [
    {
      "clue": { "category": "RIVERS", "categoryComment": "", "value": 800, "text": "Flowing north through 11 countries...", "round": "jeopardy", "isDailyDouble": false, "airDate": "2009-03-12" },
      "answer": { "correctResponse": "the Nile", "alternates": ["Nile River", "Nile"] },
      "wiki": { "title": "Nile", "url": "https://en.wikipedia.org/wiki/Nile", "summary": "..." }
    }
  ]
}
```

Same clue shape as a ticket, without an ID or `seq`, because there is nothing to answer back to.

## Scale

Rough numbers for 10,000 users, assuming about 25% play each day and answer about 100 clues each:

- About 250k answers a day. Online, each answer is one small sync request: about 3 requests per second on average and 15–20 at the evening peak. Even all 10,000 users online at once is about 670 per second, well within one Go server.
- Server work per answer is about 5–10 ms. Players never wait on it, because results are shown from the phone's grader.
- Bandwidth is small: refills are the largest payload, and a normal peak is well under 1 MB/s.
- The growth to watch is `user_clue_progress`: about 90 million rows and 15–20 GB after a year at this rate. If it gets heavy, store "clues seen" as one bitset per user (about 60 KB for 500k clues) and keep full rows only for clues in review.
- Friend leaderboards read a few dozen banks, so no Redis is needed at this size.
- MongoDB transactions need a replica set; a single-node replica set on scarif is enough.
- The biggest real risk is scarif itself: a power or internet outage takes the backend down. Offline play softens this, since players keep playing from the cache and sync later.

## Clue data source

The usual source is J! Archive, a fan-run archive of several hundred thousand clues. Two cautions:

- Its site terms discourage bulk scraping, so import politely and once, or look for an existing public dataset export.
- The clues are copyrighted by Jeopardy Productions. A personal or friends-only app is low risk; a public launch with ads or payments should get legal advice or a license first.

Import pipeline: download → strip HTML → drop clues that need images, audio or video → dedupe → resolve Wikipedia titles → load into `clues`.

## Build order

1. Import and clean clues; resolve Wikipedia titles and cache summaries.
2. Grader in Go and TypeScript, both passing the shared `grader-cases.json`.
3. Sign in with Apple and Google, username picking, and user profiles.
4. Tickets, refill and sync on the server; clue screen, local cache and outbox in the app.
5. Repetition scheduling (three correct in a row to retire).
6. Guest play.
7. Friends and leaderboard.
8. Appeals and the admin review screen.

## Hosting

The backend is public and runs on scarif, exposed through a Cloudflare Tunnel, the same way as https://jeopardy.gavn.sh/. MongoDB runs on scarif too, but only the backend can reach it: it sits on the internal Docker network and is never exposed to the internet.

## Decisions

- [x] Can the bank go negative? **Yes.**
- [x] What is a Final Jeopardy clue worth? **A flat $2,000.**
- [x] Do Daily Doubles let the player wager? **No. They play at board value and count once toward retirement.**
- [x] Should passed clues come back sooner than wrong ones? **No. Same schedule as wrong answers.**
- [x] Does a wrong answer reset progress? **Yes. Wrong or pass resets the correct count to 0.**
- [x] Is there a daily clue limit? **No. Endless play.**
- [x] Can players pick a category? **No. Clues are random; about 2.5% are due reviews.**
- [x] Who grades? **The server, officially. The app grades with the same code for an instant result.**
- [x] Offline play? **Yes, from a cache of about 500 tickets per device, with an outbox that syncs on reconnect.**
- [x] Stack: **Go backend; React Native app (iOS first, Android possible from the same code). The grader is written in both languages and kept in sync by shared test cases.**
- [x] Accounts: **Sign in with Apple and Sign in with Google (Apple is required on iOS when Google is offered). No passwords, no email sending. Users pick a username on first sign-in.**
- [x] Play without an account? **Yes, as a guest: random clues, no tracking, bank and streak stored only on the phone. Signing up starts a fresh account at $0.**
- [x] Hosting: **public backend on scarif behind a Cloudflare Tunnel, like jeopardy.gavn.sh; MongoDB private behind it.**

## Open questions

- [ ] Use Expo with React Native? It makes iOS builds and TestFlight much easier.
