import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOpen, nextDays, openedSince, WARDROBE, SLOTS, PLAIN, itemOf } from './outfits.ts';

test('days in a row: same day holds, next day adds, a gap restarts', () => {
  const d = (s: string) => new Date(s + 'T12:00:00');
  let s = nextDays('', 0, d('2026-12-30')); assert.equal(s.days, 1);
  s = nextDays(s.last, s.days, d('2026-12-30')); assert.equal(s.days, 1);
  s = nextDays(s.last, s.days, d('2026-12-31')); s = nextDays(s.last, s.days, d('2027-01-01')); assert.equal(s.days, 3);
  assert.equal(nextDays(s.last, s.days, d('2027-01-03')).days, 1);
});
test('unlocks open exactly at their mark and are announced once', () => {
  const at = (best: number, top = 0, bestDays = 0) => ({ best, top, bestDays }), comma = itemOf('body', 'comma');
  assert.equal(isOpen(comma, at(2)), false); assert.equal(isOpen(comma, at(3)), true);
  assert.deepEqual(openedSince(at(2), at(3)).map((i) => i.id), ['comma']); assert.equal(openedSince(at(3), at(3)).length, 0);
});
test('ids are unique and the starting look is free', () => {
  for (const [slot] of SLOTS) { const ids = WARDROBE[slot].map((i) => i.id); assert.equal(new Set(ids).size, ids.length); assert.equal(itemOf(slot, PLAIN[slot]).need, undefined); }
});
