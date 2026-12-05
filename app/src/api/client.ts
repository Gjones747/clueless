import type {
  ClueCard,
  LeaderboardResponse,
  RefillResponse,
  SignInResponse,
  SyncItem,
  SyncResponse,
  Ticket,
  User,
} from './types';
import { mockApi } from './mock';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export type Api = {
  signIn(provider: 'apple' | 'google', idToken: string, displayName?: string): Promise<SignInResponse>;
  setUsername(token: string, username: string): Promise<User>;
  logout(token: string): Promise<void>;
  me(token: string): Promise<User>;
  guestClues(count: number): Promise<ClueCard[]>;
  refill(token: string, deviceId: string): Promise<RefillResponse>;
  tickets(token: string, deviceId: string): Promise<Ticket[]>;
  sync(token: string, deviceId: string, answers: SyncItem[]): Promise<SyncResponse>;
  leaderboard(token: string, period: 'all' | 'week'): Promise<LeaderboardResponse>;
};

const BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'https://clueless-api.gavn.sh').replace(/\/$/, '');
const TIMEOUT_MS = 15_000;

async function request<T>(
  method: string,
  path: string,
  opts: { token?: string; deviceId?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.deviceId) headers['X-Device-Id'] = opts.deviceId;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(BASE_URL + path, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, data?.error ?? 'http_error', data?.message ?? `HTTP ${res.status}`);
  }
  return data as T;
}

const httpApi: Api = {
  signIn: (provider, idToken, displayName) =>
    request('POST', `/auth/${provider}`, { body: { idToken, displayName } }),
  setUsername: (token, username) => request('POST', '/auth/username', { token, body: { username } }),
  logout: (token) => request('POST', '/auth/logout', { token }),
  me: (token) => request('GET', '/me', { token }),
  guestClues: async (count) => (await request<{ clues: ClueCard[] }>('GET', `/guest/clues?count=${count}`)).clues,
  refill: (token, deviceId) => request('POST', '/game/refill', { token, deviceId, body: {} }),
  tickets: async (token, deviceId) =>
    (await request<{ tickets: Ticket[] }>('GET', '/game/tickets', { token, deviceId })).tickets,
  sync: (token, deviceId, answers) => request('POST', '/game/sync', { token, deviceId, body: { answers } }),
  leaderboard: (token, period) => request('GET', `/leaderboard?period=${period}`, { token }),
};

export const isMockApi = process.env.EXPO_PUBLIC_MOCK_API === '1';

export const api: Api = isMockApi ? mockApi : httpApi;
