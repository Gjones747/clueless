import * as SQLite from 'expo-sqlite';
import type { ClueCard } from '../api/types';

// Clueless's guest tables (app/src/game/db.ts): cached clues in the order they'll be offered, and saved state.
export type PlayCard = ClueCard & { id: string; seq: number };

const db = SQLite.openDatabaseSync('cliffhanger.db');
db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    mode TEXT NOT NULL,
    seq INTEGER NOT NULL,
    card TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS tickets_mode_seq ON tickets (mode, seq);
  CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

export function getState<T>(key: string, fallback: T): T {
  const row = db.getFirstSync<{ value: string }>('SELECT value FROM state WHERE key = ?', key);
  return row ? (JSON.parse(row.value) as T) : fallback;
}
export function setState(key: string, value: unknown): void {
  db.runSync('INSERT OR REPLACE INTO state (key, value) VALUES (?, ?)', key, JSON.stringify(value));
}
export const transaction = (fn: () => void): void => { db.withTransactionSync(fn); };

export const ticketCount = (): number => db.getFirstSync<{ n: number }>("SELECT COUNT(*) AS n FROM tickets WHERE mode = 'guest'")?.n ?? 0;
const lastSeq = (): number => db.getFirstSync<{ s: number | null }>("SELECT MAX(seq) AS s FROM tickets WHERE mode = 'guest'")?.s ?? 0;

export function nextTickets(limit: number): PlayCard[] {
  return db.getAllSync<{ id: string; seq: number; card: string }>("SELECT id, seq, card FROM tickets WHERE mode = 'guest' ORDER BY seq LIMIT ?", limit)
    .map((row) => ({ ...(JSON.parse(row.card) as ClueCard), id: row.id, seq: row.seq }));
}
export function insertGuestCards(cards: ClueCard[], newId: () => string): void {
  transaction(() => {
    let seq = lastSeq();
    for (const card of cards) db.runSync('INSERT INTO tickets (id, mode, seq, card) VALUES (?, ?, ?, ?)', newId(), 'guest', ++seq, JSON.stringify(card));
  });
}
export const deleteTicket = (id: string): void => { db.runSync('DELETE FROM tickets WHERE id = ?', id); };
// A sign that wasn't picked goes to the back of the line, so the same three don't come straight back.
export const requeue = (id: string): void => { db.runSync('UPDATE tickets SET seq = ? WHERE id = ?', lastSeq() + 1, id); };
