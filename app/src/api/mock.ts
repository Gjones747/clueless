// In-memory stand-in for the backend (EXPO_PUBLIC_MOCK_API=1); resets on reload.
import type { Api } from './client';
import type { SyncResult, Ticket, User } from './types';
import { sampleClues } from './sampleClues';
import { grade } from '../grader/grade';
import { answerDelta, clueValue } from '../lib/money';

const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));

let user: User = { id: 'u_mock', username: null, displayName: 'Mock Player', bank: 0, streak: 0 };
let nextSeq = 1;
const open = new Map<string, Ticket>();
const answered = new Map<string, SyncResult>();

function issue(count: number): Ticket[] {
  return Array.from({ length: count }, () => {
    const seq = nextSeq++;
    const t: Ticket = { id: `att_${seq}`, seq, ...sampleClues[(seq - 1) % sampleClues.length] };
    open.set(t.id, t);
    return t;
  });
}

const friends = [
  { userId: 'u1', username: 'maya', displayName: 'Maya R.', streak: 12, bank: 18200 },
  { userId: 'u2', username: 'dev', displayName: 'Dev K.', streak: 3, bank: 9600 },
  { userId: 'u3', username: 'ana', displayName: 'Ana L.', streak: 0, bank: 4800 },
  { userId: 'u4', username: 'theo', displayName: 'Theo B.', streak: 5, bank: 1200 },
];

export const mockApi: Api = {
  async signIn() {
    await wait();
    return { token: 'mock-token', user, needsUsername: user.username === null };
  },
  async setUsername(_token, username) {
    await wait();
    user = { ...user, username };
    return user;
  },
  async logout() {},
  async me() {
    await wait();
    return user;
  },
  async guestClues(count) {
    await wait();
    return Array.from({ length: count }, (_, i) => sampleClues[Math.floor(Math.random() * sampleClues.length + i) % sampleClues.length]);
  },
  async refill() {
    await wait();
    const tickets = issue(Math.max(0, 40 - open.size));
    return { bank: user.bank, streak: user.streak, openCount: open.size, tickets };
  },
  async tickets() {
    await wait();
    return [...open.values()];
  },
  async sync(_token, _deviceId, answers) {
    await wait();
    const results: SyncResult[] = answers.map((a) => {
      if ('appeal' in a) return { attemptId: a.attemptId, status: 'appeal_pending' };
      const prior = answered.get(a.attemptId);
      if (prior) return { ...prior, status: 'already_applied' };
      const t = open.get(a.attemptId);
      if (!t) return { attemptId: a.attemptId, status: 'not_found' };
      const value = clueValue(t.clue);
      const result = 'pass' in a ? 'passed' : grade(a.answer, t.answer.correctResponse, t.answer.alternates);
      const delta = answerDelta(result, value);
      user = { ...user, bank: user.bank + delta, streak: result === 'correct' ? user.streak + 1 : 0 };
      open.delete(a.attemptId);
      const r: SyncResult = { attemptId: a.attemptId, status: 'applied', result, delta };
      answered.set(a.attemptId, r);
      return r;
    });
    return { results, bank: user.bank, streak: user.streak, openCount: open.size };
  },
  async leaderboard(_token, period) {
    await wait();
    const me = { userId: user.id, username: user.username, displayName: user.displayName, streak: user.streak, bank: user.bank, isMe: true };
    const entries = [...friends.map((f) => ({ ...f, isMe: false })), me].sort((a, b) => b.bank - a.bank);
    return { period, entries };
  },
};
