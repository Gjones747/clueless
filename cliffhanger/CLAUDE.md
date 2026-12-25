# Cliffhanger

Pixel-art climbing game built on Clueless clues, for iPhone. Expo SDK 58, React Native, WebGPU. Lives in `cliffhanger/` on the `cliffhanger` branch; the rest of the repo is the main Clueless app and backend. See [README.md](README.md) for the file map and commands.

## Rules of the game

- Height is the bank: 12 game pixels per $100. Right +value, wrong −value, pass $0 (Coryat). Final Jeopardy is $2,000. The bank can go negative (underwater).
- 40 places. Gaps grow about 17% each up to $720,000, then six more reach $392,665,000 (every clue right once).
- Outfits unlock by best answer streak, highest bank, or days played in a row.
- Title screen: drag the board down to climb, pull it up for the guest card and outfits. In a climb: tap a sign to pick, swipe up to leave.
- Clues load exactly like Clueless guest play (`src/game/clues.ts` mirrors `app/src/game/store.ts`): 500 cached, refill below 200 in 100s. Keep the two in step.
- Guest play only for now. No friends or leaderboard is shown to guests, and never show made-up friends. `friends` in `src/store.ts` turns those features on once accounts exist.

## Design

- Everything should feel part of the world: wooden boards, translucent height line, colors from the current place.
- No instructional text and no explicit buttons where a gesture works. No sound. Fast animations.
- Art is palette-indexed sprites in `src/engine/art.ts`; one game pixel is 2 points. Never mix pixel sizes in the world.
- Every category in the clue archive must fit on a sign without being cut off (`fitSign`).

## Notes

- Renderer is WebGPU, not `expo-gl`: OpenGL runs on the CPU in the iOS Simulator.
- `src/grade.ts` is a copy of `app/src/grader/grade.ts`; `npm test` runs it against the shared `testdata/grader-cases.json`. Keep them identical.
- `ios/` is generated. Change native settings in `app.json`, then `npx expo prebuild -p ios`.
- Comments: only where the code isn't self-explanatory; brief, one line where possible.
