import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { api } from '../api/client';
import * as db from './db';

/* Clueless's guest loading plan (app/src/game/store.ts): keep up to 500 clues on the phone, and when fewer than 200 are
   left, download 100 at a time until it's full. Checked on launch, after each answer, on reconnect and on return to the app. */
const CACHE_TARGET = 500;
const REFILL_BELOW = 200;
const GUEST_BATCH = 100;

export const FINAL_VALUE = 2000;
export type Card = {
  id: string; category: string; comment: string; text: string; value: number;
  round: string; dd: boolean; year: string; answer: string; alternates: string[];
  wiki: { title: string; url: string; summary: string } | null;
};
const toCard = ({ id, clue: c, answer: a, wiki }: db.PlayCard): Card => ({
  id, category: c.category, comment: c.categoryComment, text: c.text, round: c.round, dd: c.isDailyDouble,
  value: c.round === 'final' || !c.value ? FINAL_VALUE : c.value, year: (c.airDate ?? '').slice(0, 4), answer: a.correctResponse, alternates: a.alternates ?? [], wiki,
});

type Status = { count: number; online: boolean; fetching: boolean };
let status: Status = { count: db.ticketCount(), online: true, fetching: false };
const subs = new Set<() => void>();
function emit(patch: Partial<Status> = {}) { status = { ...status, ...patch, count: db.ticketCount() }; subs.forEach((f) => f()); }
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const cluesStatus = () => status;
export const useClues = () => useSyncExternalStore(subscribe, cluesStatus);

export async function refill(): Promise<void> {
  if (status.fetching || !status.online || db.ticketCount() >= REFILL_BELOW) return;
  emit({ fetching: true });
  try {
    while (db.ticketCount() < CACHE_TARGET) {
      const cards = await api.guestClues(GUEST_BATCH);
      if (!cards.length) break;
      db.insertGuestCards(cards, Crypto.randomUUID);
      emit();
    }
  } catch (e) { console.warn('clues:', e instanceof Error ? e.message : e); } finally { emit({ fetching: false }); }
}
export function startClues() {
  NetInfo.addEventListener((state) => {
    const online = state.isConnected !== false && state.isInternetReachable !== false;
    if (online === status.online) return;
    emit({ online });
    if (online) void refill();
  });
  AppState.addEventListener('change', (s) => { if (s === 'active') void refill(); });
  void refill();
}
// Resolves once there is something to play.
export const cluesReady = () => new Promise<void>((done) => { if (status.count > 0) return done(); const off = subscribe(() => { if (status.count > 0) { off(); done(); } }); });

// Up to three clues from the front of the line. The first is worth enough to hang above the climber.
export function dealThree(): Card[] {
  const line = db.nextTickets(40).map(toCard), out: Card[] = [];
  const take = (want: (c: Card) => boolean) => { const c = line.find((x) => !out.includes(x) && want(x)) ?? line.find((x) => !out.includes(x)); if (c) out.push(c); };
  take((c) => c.value >= 600 && c.value <= 2000 && (c.round !== 'final' || Math.random() < 0.15));
  for (let i = 0; i < 2; i++) take((c) => c.round !== 'final');
  return out;
}
// Shown but not answered: back of the line, nothing lost.
export const putBack = (...cards: (Card | null | undefined)[]) => { const ids = cards.filter((c): c is Card => !!c); if (ids.length) db.transaction(() => ids.forEach((c) => db.requeue(c.id))); };
export const cluesChanged = () => emit();
