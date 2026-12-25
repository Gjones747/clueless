import { useSyncExternalStore } from 'react';
import Storage from 'expo-sqlite/kv-store';
import { cluesChanged, refill, type Card } from './game/clues';
import { deleteTicket, getState, setState, transaction } from './game/db';
import { grade } from './grade';
import { buzz } from './haptics';
import { isOpen, itemOf, nextDays, openedSince, PLAIN, type Look, type Slot, type Stats } from './outfits';

export type Outcome = { result: 'correct' | 'wrong' | 'passed'; delta: number; typed: string | null };
export type Player = { id: string; name: string; streak: number; bank: number; week: number; color: string; me?: boolean };

// Progress saved by versions before the clue cache moved into SQLite. Read once, then cleared.
function legacySave() {
  try {
    const v = Storage.getItemSync('save');
    if (v) { setState('save', JSON.parse(v)); for (const k of ['save', 'pool', 'used', 'reviews']) Storage.removeItemSync(k); }
    return v ? JSON.parse(v) : {};
  } catch { return {}; }
}

export const money = (n: number) => (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-US');
// Short form for tight spaces: $950, $1.2k, $18k, $3.4M.
export function brief(n: number) {
  const a = Math.abs(n), f = (v: number, u: string) => (v < 100 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)) + u;
  return (n < 0 ? '−' : '') + '$' + (a < 1000 ? a : a < 999_500 ? f(a / 1000, 'k') : f(a / 1e6, 'M'));
}
export const signed = (n: number) => (n === 0 ? '$0' : (n < 0 ? '−' : '+') + '$' + Math.abs(n).toLocaleString('en-US'));

function weekKey() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/* ---------- Dock and banner: the engine describes them, React draws them ---------- */
export type Dock =
  | { k: 'blank' }
  | { k: 'home' }
  | { k: 'waiting' }
  | { k: 'ledges'; opts: string[]; note: string; pick: (i: number) => void }
  | { k: 'ask'; card: Card; done: (typed: string | null) => void }
  | { k: 'result'; card: Card; out: Outcome; next: string; done: () => void };

type Saved = { bank: number; streak: number; best: number; week: string; weekAmt: number; top: number; lastDay: string; days: number; bestDays: number; look: Look };
export const save: Saved = { bank: 0, streak: 0, best: 0, week: weekKey(), weekAmt: 0, top: 0, lastDay: '', days: 0, bestDays: 0, look: { ...PLAIN }, ...(getState<Partial<Saved> | null>('save', null) ?? legacySave()) };
save.top = Math.max(save.top, save.bank);
export const stats = (): Stats => ({ best: save.best, top: save.top, bestDays: save.bestDays });

// Colors of the place Dot is in, so the boards look built there.
export type Skin = { wood: string; woodDark: string; woodLight: string; turf: string; turfLight: string; soil: string; stone: string };
type Ui = { skin: Skin; dock: Dock; dockId: number; banner: string | null; flash: number | null; bank: number; streak: number; keyboard: number; v: number };
let ui: Ui = { skin: { wood: '#6b4630', woodDark: '#3a2436', woodLight: '#a87a55', turf: '#3f8f7c', turfLight: '#7fc0a8', soil: '#2a2447', stone: '#403868' }, dock: { k: 'blank' }, dockId: 0, banner: null, flash: null, bank: save.bank, streak: save.streak, keyboard: 0, v: 0 };
const subs = new Set<() => void>();
export function setUi(patch: Partial<Ui>) {
  ui = { ...ui, ...patch, v: ui.v + 1 };
  subs.forEach((f) => f());
}
export const getUi = () => ui;
export const useUi = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, getUi);
export const setDock = (dock: Dock) => setUi({ dock, dockId: ui.dockId + 1 });
let bannerTimer: ReturnType<typeof setTimeout>;
export function banner(text: string | null, ms = 3000) {
  clearTimeout(bannerTimer);
  setUi({ banner: text });
  if (text) bannerTimer = setTimeout(() => setUi({ banner: null }), ms);
}
// Names can end in an initial ("Theo B."), so don't add a second period.
export const sentence = (t: string) => (t.endsWith('.') ? t : t + '.');
export const persist = () => setState('save', save);

/* ---------- Coryat scoring: right +value, wrong −value, pass $0 ---------- */
let flashTimer: ReturnType<typeof setTimeout>;
export function answer(card: Card, typed: string | null): Outcome {
  const result = typed === null ? 'passed' : grade(typed, card.answer, card.alternates);
  const delta = result === 'correct' ? card.value : result === 'wrong' ? -card.value : 0;
  if (save.week !== weekKey()) { save.week = weekKey(); save.weekAmt = 0; }
  const before = stats();
  save.bank += delta;
  save.weekAmt += delta;
  save.streak = result === 'correct' ? save.streak + 1 : 0;
  save.best = Math.max(save.best, save.streak);
  save.top = Math.max(save.top, save.bank);
  const day = nextDays(save.lastDay, save.days, new Date()); save.lastDay = day.last; save.days = day.days; save.bestDays = Math.max(save.bestDays, day.days);
  const opened = openedSince(before, stats());
  // Waits for the landing, so it doesn't cover other news.
  if (opened.length) setTimeout(() => { banner(`Unlocked: ${opened.map((i) => i.name).join(', ')}`, 3600); buzz('success'); }, 1600);
  // The clue leaves the cache in the same transaction that changes the bank, so it can't pay twice.
  transaction(() => { deleteTicket(card.id); persist(); });
  cluesChanged();
  void refill();
  buzz(result === 'correct' ? 'success' : result === 'wrong' ? 'error' : 'light');
  clearTimeout(flashTimer);
  setUi({ bank: save.bank, streak: save.streak, flash: delta || null });
  flashTimer = setTimeout(() => setUi({ flash: null }), 2400);
  return { result, delta, typed };
}

/* ---------- Friends: the leaderboard endpoint isn't live yet, so these are the app's mock friends ---------- */
export const myColor = () => itemOf('color', save.look.color).hex!;
export function wear(slot: Slot, id: string) {
  if (!isOpen(itemOf(slot, id), stats())) return;
  save.look = { ...save.look, [slot]: id }; persist(); buzz('tick'); setUi({});
}
export const friends: Player[] = [
  { id: 'u1', name: 'Maya R.', streak: 12, bank: 18200, week: 3400, color: '#e4633f' },
  { id: 'u2', name: 'Dev K.', streak: 3, bank: 9600, week: 5200, color: '#3f8fd0' },
  { id: 'u3', name: 'Ana L.', streak: 0, bank: 4800, week: -400, color: '#e0a92e' },
  { id: 'u4', name: 'Theo B.', streak: 5, bank: 1200, week: 1200, color: '#8d63b8' },
];
// The friends nearest your height, always including the next one up if there is one.
export function neighbors(bank: number, count = 3) {
  const near = [...friends].sort((a, b) => Math.abs(a.bank - bank) - Math.abs(b.bank - bank)), up = friends.filter((f) => f.bank > bank).sort((a, b) => a.bank - b.bank)[0], out = near.slice(0, count);
  if (up && !out.includes(up)) out[out.length - 1] = up;
  return out;
}
export function board(period: 'bank' | 'week') {
  const me: Player = { id: 'me', me: true, name: 'You', streak: save.streak, bank: save.bank, week: save.week === weekKey() ? save.weekAmt : 0, color: myColor() };
  return [me, ...friends].sort((a, b) => b[period] - a[period]);
}
