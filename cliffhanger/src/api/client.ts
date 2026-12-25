import type { ClueCard } from './types';

// Same request rules as app/src/api/client.ts. Only the endpoints that are live are here; sign-in, sync and the leaderboard aren't yet.
const BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'https://clueless-api.gavn.sh').replace(/\/$/, '');
const TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
async function request<T>(method: string, path: string): Promise<T> {
  const res = await fetch(BASE_URL + path, { method, headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'http_error', data?.message ?? `HTTP ${res.status}`);
  return data as T;
}
export const api = {
  guestClues: async (count: number) => (await request<{ clues: ClueCard[] }>('GET', `/guest/clues?count=${count}`)).clues,
};
