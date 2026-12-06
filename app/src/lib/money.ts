import type { Clue, ServerResult } from '../api/types';

export const FINAL_JEOPARDY_VALUE = 2000;

export function clueValue(clue: Clue): number {
  if (clue.round === 'final' || !clue.value) return FINAL_JEOPARDY_VALUE;
  return clue.value;
}

// Coryat scoring: passes cost nothing; wrong answers cost the clue's value.
export function answerDelta(result: ServerResult, value: number): number {
  return result === 'correct' ? value : result === 'wrong' ? -value : 0;
}

const MINUS = '−';

export function formatMoney(n: number): string {
  return (n < 0 ? MINUS : '') + '$' + Math.abs(n).toLocaleString('en-US');
}

export function formatDelta(n: number): string {
  return (n < 0 ? MINUS : '+') + Math.abs(n).toLocaleString('en-US');
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "Aired Mar 12, 2009"; parsed by hand so the time zone can't shift the day.
export function airedLine(clue: Clue): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clue.airDate ?? '');
  return m ? `Aired ${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : '';
}
