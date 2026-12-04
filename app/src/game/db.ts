import * as SQLite from 'expo-sqlite';
import type { ClueCard, Ticket } from '../api/types';

export type Mode = 'guest' | 'account';

export type OutboxRow = {
  id: number;
  attempt_id: string;
  seq: number;
  kind: 'answer' | 'pass' | 'appeal';
  answer: string | null;
  answered_at: string;
  delta: number;
  result: string | null;
};

export type PlayCard = ClueCard & { id: string; seq: number };

const db = SQLite.openDatabaseSync('clueless.db');

db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    mode TEXT NOT NULL,
    seq INTEGER NOT NULL,
    card TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS tickets_mode_seq ON tickets (mode, seq);
  CREATE TABLE IF NOT EXISTS outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    attempt_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    kind TEXT NOT NULL,
    answer TEXT,
    answered_at TEXT NOT NULL,
    delta INTEGER NOT NULL,
    result TEXT
  );
  CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

export function getState<T>(key: string, fallback: T): T {
  const row = db.getFirstSync<{ value: string }>('SELECT value FROM state WHERE key = ?', key);
  return row ? (JSON.parse(row.value) as T) : fallback;
}

export function setState(key: string, value: unknown): void {
  db.runSync('INSERT OR REPLACE INTO state (key, value) VALUES (?, ?)', key, JSON.stringify(value));
}

export function transaction(fn: () => void): void {
  db.withTransactionSync(fn);
}

export function ticketCount(mode: Mode): number {
  return db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM tickets WHERE mode = ?', mode)?.n ?? 0;
}

export function nextTicket(mode: Mode): PlayCard | null {
  const row = db.getFirstSync<{ id: string; seq: number; card: string }>(
    'SELECT id, seq, card FROM tickets WHERE mode = ? ORDER BY seq LIMIT 1',
    mode,
  );
  return row ? { ...(JSON.parse(row.card) as ClueCard), id: row.id, seq: row.seq } : null;
}

export function insertTickets(tickets: Ticket[]): void {
  transaction(() => {
    for (const { id, seq, ...card } of tickets) {
      // Skip tickets already answered locally but not yet confirmed.
      const queued = db.getFirstSync('SELECT 1 FROM outbox WHERE attempt_id = ?', id);
      if (queued) continue;
      db.runSync('INSERT OR IGNORE INTO tickets (id, mode, seq, card) VALUES (?, ?, ?, ?)', id, 'account', seq, JSON.stringify(card));
    }
  });
}

export function insertGuestCards(cards: ClueCard[], newId: () => string): void {
  transaction(() => {
    let seq = db.getFirstSync<{ s: number | null }>("SELECT MAX(seq) AS s FROM tickets WHERE mode = 'guest'")?.s ?? 0;
    for (const card of cards) {
      db.runSync('INSERT INTO tickets (id, mode, seq, card) VALUES (?, ?, ?, ?)', newId(), 'guest', ++seq, JSON.stringify(card));
    }
  });
}

export function deleteTicket(id: string): void {
  db.runSync('DELETE FROM tickets WHERE id = ?', id);
}

export function enqueue(row: Omit<OutboxRow, 'id'>): void {
  db.runSync(
    'INSERT INTO outbox (attempt_id, seq, kind, answer, answered_at, delta, result) VALUES (?, ?, ?, ?, ?, ?, ?)',
    row.attempt_id,
    row.seq,
    row.kind,
    row.answer,
    row.answered_at,
    row.delta,
    row.result,
  );
}

export function outboxBatch(limit: number): OutboxRow[] {
  return db.getAllSync<OutboxRow>('SELECT * FROM outbox ORDER BY seq, id LIMIT ?', limit);
}

export function outboxRows(): OutboxRow[] {
  return db.getAllSync<OutboxRow>('SELECT * FROM outbox ORDER BY seq, id');
}

export function deleteOutbox(ids: number[]): void {
  for (const id of ids) db.runSync('DELETE FROM outbox WHERE id = ?', id);
}

export function clearAccountData(): void {
  transaction(() => {
    db.runSync("DELETE FROM tickets WHERE mode = 'account'");
    db.runSync('DELETE FROM outbox');
    db.runSync("DELETE FROM state WHERE key LIKE 'account.%'");
  });
}
