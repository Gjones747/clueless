# Cliffhanger

A pixel-art climbing game built on Clueless, for iPhone (Expo SDK 58, React Native, WebGPU). It lives on the `cliffhanger` branch and doesn't touch the main app.

Your height is your bank. Tap one of three signs, throw your hook, answer the clue. Right pulls you up by its value, wrong breaks the ledge and drops you the same distance, a pass costs nothing. Everyone plays as a guest for now: bank, streak and outfits stay on the phone.

On the title screen, drag the board down to climb or pull it up for your guest card and outfits. During a climb, swipe up to leave.

```
npm install
npx expo run:ios            # simulator
npx expo run:ios --device --configuration Release   # your iPhone, standalone
npm test                    # grader cases, unlocks, days in a row
```

| Path | What |
| --- | --- |
| `src/api/` | Clue API client |
| `src/game/clues.ts` | Loading plan: when to download clues and which three to offer |
| `src/game/db.ts` | SQLite: `tickets` (cached clues), `state` (progress) |
| `src/store.ts` | Coryat scoring, unlocks, friends, screen state |
| `src/outfits.ts` | Climbers, colors, hooks and scarves, and what unlocks each one |
| `src/grade.ts` | Copy of the app's grader |
| `src/engine/art.ts` | Every sprite and letter, as palette indexes; sign text fitting |
| `src/engine/world.ts` | The 40 places by altitude, rock walls, friend camps, weather |
| `src/engine/climb.ts` | The game: rounds, movement, particles, lights |
| `src/engine/gfx.ts` | WebGPU renderer: sprites, light pass, background, water, scaling |
| `src/ui/` | Clue board, title-screen board, height line |

**Places.** All 530,082 clues answered right once come to about $393 million, so the last place sits there. Gaps grow about 17% each up to $720,000, then six more places reach the top, each roughly three times higher than the last.

## Clues and caching

Same plan as Clueless guest play. The phone keeps up to 500 clues in SQLite; when fewer than 200 are left it downloads `GET /guest/clues?count=100` until it's full. It checks on launch, after each answer, on reconnect and when you come back to the app. An answered clue is deleted in the same transaction that changes the bank. Clues you saw but didn't pick go to the back of the line. Nothing is bundled, so the first launch needs a connection.

Set `EXPO_PUBLIC_API_URL` to use another server (default `https://clueless-api.gavn.sh`).

Only `GET /guest/clues` is live. When accounts arrive, picking one of three signs will clash with the planned rule that tickets are answered in order, so the server will need a way to skip or swap a ticket.

Guests have no friends or leaderboard, as in the design doc. The code for both (wall camps, the board, passing messages) is in place and switches on when `friends` in `src/store.ts` is filled from the leaderboard endpoint.
