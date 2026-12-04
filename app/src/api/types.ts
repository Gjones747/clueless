export type Clue = {
  category: string;
  categoryComment: string;
  value: number | null;
  text: string;
  round: 'jeopardy' | 'double' | 'final' | string;
  isDailyDouble: boolean;
  airDate: string;
  season?: number;
};

export type ClueCard = {
  clue: Clue;
  answer: { correctResponse: string; alternates: string[] };
  wiki: { title: string; url: string; summary: string } | null;
};

export type Ticket = ClueCard & { id: string; seq: number };

export type User = {
  id: string;
  username: string | null;
  displayName: string;
  bank: number;
  streak: number;
};

export type SignInResponse = { token: string; user: User; needsUsername: boolean };

export type RefillResponse = { bank: number; streak: number; openCount: number; tickets: Ticket[] };

export type SyncItem =
  | { attemptId: string; answer: string; answeredAt: string }
  | { attemptId: string; pass: true; answeredAt: string }
  | { attemptId: string; appeal: true; answeredAt: string };

export type ServerResult = 'correct' | 'wrong' | 'passed';

export type SyncResult = {
  attemptId: string;
  status: 'applied' | 'already_applied' | 'appeal_pending' | string;
  result?: ServerResult;
  delta?: number;
};

export type SyncResponse = { results: SyncResult[]; bank: number; streak: number; openCount: number };

export type LeaderboardEntry = {
  userId: string;
  username: string | null;
  displayName: string;
  streak: number;
  bank: number;
  isMe: boolean;
};

export type LeaderboardResponse = { period: 'all' | 'week'; entries: LeaderboardEntry[] };
