import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { api, ApiError } from '../api/client';
import type { ServerResult, SyncItem } from '../api/types';
import { grade } from '../grader/grade';
import { answerDelta, clueValue } from '../lib/money';
import * as db from './db';
import type { Mode, OutboxRow, PlayCard } from './db';

const CACHE_TARGET = 500;
const REFILL_BELOW = 200;
const GUEST_BATCH = 100;
const SYNC_CHUNK = 100;
const SYNC_DELAY_MS = 300;
const RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 60_000];

export type Outcome = { result: ServerResult; delta: number };

export type GameSnapshot = {
  mode: Mode | null;
  bank: number;
  streak: number;
  ticketCount: number;
  pending: number;
  online: boolean;
  fetching: boolean;
  // Server results that differ from what the phone showed, keyed by attempt ID.
  corrections: Record<string, Outcome>;
};

type Account = { token: string; deviceId: string; onUnauthorized: () => void };

function outboxItem(row: OutboxRow): SyncItem {
  if (row.kind === 'appeal') return { attemptId: row.attempt_id, appeal: true, answeredAt: row.answered_at };
  if (row.kind === 'pass') return { attemptId: row.attempt_id, pass: true, answeredAt: row.answered_at };
  return { attemptId: row.attempt_id, answer: row.answer ?? '', answeredAt: row.answered_at };
}

class GameStore {
  private mode: Mode | null = null;
  private account: Account | null = null;
  private online = true;
  private fetching = false;
  private syncing = false;
  private syncAgain = false;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private retryIndex = 0;
  private corrections: Record<string, Outcome> = {};
  private listeners = new Set<() => void>();
  private snapshot: GameSnapshot = this.buildSnapshot();
  private started = false;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = () => this.snapshot;

  private emit() {
    this.snapshot = this.buildSnapshot();
    this.listeners.forEach((fn) => fn());
  }

  private buildSnapshot(): GameSnapshot {
    const mode = this.mode;
    let bank = 0;
    let streak = 0;
    let pending = 0;
    if (mode === 'guest') {
      bank = db.getState('guest.bank', 0);
      streak = db.getState('guest.streak', 0);
    } else if (mode === 'account') {
      // Server baseline plus answers it hasn't confirmed yet.
      bank = db.getState('account.bank', 0);
      streak = db.getState('account.streak', 0);
      for (const row of db.outboxRows()) {
        if (row.kind === 'appeal') continue;
        pending++;
        bank += row.delta;
        streak = row.result === 'correct' ? streak + 1 : 0;
      }
    }
    return {
      mode,
      bank,
      streak,
      ticketCount: mode ? db.ticketCount(mode) : 0,
      pending,
      online: this.online,
      fetching: this.fetching,
      corrections: this.corrections,
    };
  }

  private start() {
    if (this.started) return;
    this.started = true;
    NetInfo.addEventListener((state) => {
      const online = state.isConnected !== false && state.isInternetReachable !== false;
      if (online === this.online) return;
      this.online = online;
      this.emit();
      if (online) this.wake();
    });
    AppState.addEventListener('change', (s) => {
      if (s === 'active') this.wake();
    });
  }

  private wake() {
    this.retryIndex = 0;
    void this.sync().then(() => this.refill());
  }

  useGuest() {
    this.start();
    this.mode = 'guest';
    this.account = null;
    this.emit();
    void this.refill();
  }

  useAccount(account: Account, user?: { bank: number; streak: number }) {
    this.start();
    this.mode = 'account';
    this.account = account;
    if (user && db.outboxRows().length === 0) {
      db.setState('account.bank', user.bank);
      db.setState('account.streak', user.streak);
    }
    this.emit();
    void this.recover().then(() => this.wake());
  }

  signOut() {
    this.account = null;
    this.mode = null;
    this.corrections = {};
    db.clearAccountData();
    this.emit();
  }

  // On a fresh install the device's open tickets still exist on the server.
  private async recover() {
    const acct = this.account;
    if (!acct || db.getState('account.recovered', false)) return;
    try {
      const tickets = await api.tickets(acct.token, acct.deviceId);
      if (this.account !== acct) return;
      db.insertTickets(tickets);
      db.setState('account.recovered', true);
      this.emit();
    } catch (e) {
      this.handleError(e);
    }
  }

  current(): PlayCard | null {
    return this.mode ? db.nextTicket(this.mode) : null;
  }

  // Grades locally and records the answer before the caller shows the result.
  answer(card: PlayCard, typed: string | null): Outcome {
    const mode = this.mode;
    if (!mode) throw new Error('no game mode');
    const value = clueValue(card.clue);
    const result: ServerResult =
      typed === null ? 'passed' : grade(typed, card.answer.correctResponse, card.answer.alternates);
    const delta = answerDelta(result, value);

    db.transaction(() => {
      db.deleteTicket(card.id);
      if (mode === 'guest') {
        db.setState('guest.bank', db.getState('guest.bank', 0) + delta);
        db.setState('guest.streak', result === 'correct' ? db.getState('guest.streak', 0) + 1 : 0);
      } else {
        db.enqueue({
          attempt_id: card.id,
          seq: card.seq,
          kind: typed === null ? 'pass' : 'answer',
          answer: typed,
          answered_at: new Date().toISOString(),
          delta,
          result,
        });
      }
    });
    this.emit();
    if (mode === 'account') this.scheduleSync(SYNC_DELAY_MS);
    else void this.refill();
    return { result, delta };
  }

  appeal(card: PlayCard) {
    if (this.mode !== 'account') return;
    db.enqueue({
      attempt_id: card.id,
      seq: card.seq,
      kind: 'appeal',
      answer: null,
      answered_at: new Date().toISOString(),
      delta: 0,
      result: null,
    });
    this.scheduleSync(SYNC_DELAY_MS);
  }

  private scheduleSync(ms: number) {
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null;
      void this.sync().then(() => this.refill());
    }, ms);
  }

  async sync(): Promise<void> {
    const acct = this.account;
    if (!acct || !this.online) return;
    if (this.syncing) {
      this.syncAgain = true;
      return;
    }
    this.syncing = true;
    try {
      for (;;) {
        const rows = db.outboxBatch(SYNC_CHUNK);
        if (rows.length === 0) break;
        const res = await api.sync(acct.token, acct.deviceId, rows.map(outboxItem));
        if (this.account !== acct) return;
        db.transaction(() => {
          db.deleteOutbox(rows.map((r) => r.id));
          db.setState('account.bank', res.bank);
          db.setState('account.streak', res.streak);
        });
        res.results.forEach((r, i) => {
          const row = rows[i];
          if (!row || row.kind === 'appeal' || !r.result || r.delta === undefined) return;
          if (r.result !== row.result || r.delta !== row.delta) {
            this.corrections = { ...this.corrections, [r.attemptId]: { result: r.result, delta: r.delta } };
          }
        });
        this.emit();
        if (rows.length < SYNC_CHUNK) break;
      }
      this.retryIndex = 0;
    } catch (e) {
      this.handleError(e);
      if (!(e instanceof ApiError && e.status === 401) && db.outboxRows().length > 0) {
        this.scheduleSync(RETRY_DELAYS_MS[Math.min(this.retryIndex++, RETRY_DELAYS_MS.length - 1)]);
      }
    } finally {
      this.syncing = false;
      if (this.syncAgain) {
        this.syncAgain = false;
        void this.sync();
      }
    }
  }

  async refill(): Promise<void> {
    const mode = this.mode;
    if (!mode || this.fetching || !this.online) return;
    if (db.ticketCount(mode) >= REFILL_BELOW) return;
    this.fetching = true;
    this.emit();
    try {
      if (mode === 'guest') {
        while (this.mode === 'guest' && db.ticketCount('guest') < CACHE_TARGET) {
          const cards = await api.guestClues(GUEST_BATCH);
          if (cards.length === 0) break;
          db.insertGuestCards(cards, Crypto.randomUUID);
          this.emit();
        }
      } else {
        const acct = this.account;
        if (!acct) return;
        if (db.outboxRows().length > 0) await this.sync();
        const res = await api.refill(acct.token, acct.deviceId);
        if (this.account !== acct) return;
        db.insertTickets(res.tickets);
        if (!this.syncing && db.outboxRows().length === 0) {
          db.setState('account.bank', res.bank);
          db.setState('account.streak', res.streak);
        }
      }
    } catch (e) {
      this.handleError(e);
    } finally {
      this.fetching = false;
      this.emit();
    }
  }

  // Refreshes bank and streak from the server when nothing is waiting to sync.
  async refreshProfile(): Promise<void> {
    const acct = this.account;
    if (!acct || !this.online) return;
    if (db.outboxRows().length > 0) return this.sync();
    try {
      const user = await api.me(acct.token);
      if (this.account !== acct || db.outboxRows().length > 0) return;
      db.setState('account.bank', user.bank);
      db.setState('account.streak', user.streak);
      this.emit();
    } catch (e) {
      this.handleError(e);
    }
  }

  private handleError(e: unknown) {
    if (e instanceof ApiError && e.status === 401) {
      this.account?.onUnauthorized();
      return;
    }
    console.warn('game:', e instanceof Error ? e.message : e);
  }
}

export const game = new GameStore();

export function useGame(): GameSnapshot {
  return useSyncExternalStore(game.subscribe, game.getSnapshot);
}
