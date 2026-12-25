// Mirrors the server's Go grader; both must pass testdata/grader-cases.json.

export type GradeResult = 'correct' | 'wrong';

const QUESTION_PREFIX = /^(?:(?:what|who|where|when|which)\s+(?:is|are|was|were)|whats|whos|wheres)\s+/;
const ARTICLE_PREFIX = /^(?:the|a|an)\s+/;
const LIST_COUNT = /^(?:(?:any|name)\s+)?(\d+|one|two|three|four|five|six)\s+(?:of|from)\s+(?:the\s+)?(.+)$/i;
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const LIST_SEPARATOR = /\s*(?:,|;|\/|&|\band\b|\bor\b)\s*/i;

// Generic words that name what kind of thing an answer is ("Mount Whitney", "Bosporus Strait").
const LEADING_DESCRIPTORS = new Set(['mount', 'mt', 'lake', 'cape']);
const TRAILING_DESCRIPTORS = new Set([
  'river', 'strait', 'straits', 'sea', 'ocean', 'mountain', 'mountains', 'range', 'desert', 'peninsula', 'falls',
  'volcano', 'glacier', 'instrument', 'instruments',
]);
// Dropping a descriptor the response has needs a distinctive core: "whitney" passes, "red" for "Red Sea" doesn't.
const MIN_CORE_WHEN_OMITTED = 6;
const MIN_CORE_WHEN_ADDED = 4;

function clean(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Typed answers may reduce to nothing ("what is"), which grades wrong; responses keep a bare article ("The The").
export function normalize(s: string, isTyped = false): string {
  let out = clean(s) + ' ';
  if (isTyped) out = out.replace(QUESTION_PREFIX, '');
  const stripped = out.replace(ARTICLE_PREFIX, '').trim();
  return stripped === '' && !isTyped ? out.trim() : stripped;
}

// "(Leo) Tolstoy" accepts both "Leo Tolstoy" and "Tolstoy".
function variants(response: string): string[] {
  if (!response.includes('(')) return [response];
  return [response.replace(/[()]/g, ''), response.replace(/\([^)]*\)/g, '')];
}

// The answer with one generic descriptor word removed from either end, if it has one.
function withoutDescriptor(s: string): string | null {
  const words = s.split(' ');
  if (words.length < 2) return null;
  if (LEADING_DESCRIPTORS.has(words[0])) return words.slice(1).join(' ');
  if (TRAILING_DESCRIPTORS.has(words[words.length - 1])) return words.slice(0, -1).join(' ');
  return null;
}

function letters(s: string): number {
  return s.replace(/ /g, '').length;
}

function allowedEdits(length: number): number {
  if (length < 5) return 0;
  if (length <= 7) return 1;
  if (length === 8) return 1.5;
  if (length <= 14) return 2;
  return 3;
}

// Per-word limit for multi-word answers, so all the edits can't land in one word ("putin" for "lenin").
function allowedWordEdits(length: number): number {
  if (length < 4) return 0;
  if (length <= 8) return 1;
  return 2;
}

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u', 'y']);

const SILENT_H_AFTER = new Set(['p', 'g', 'k', 'b', 'd', 'r']);
// Below this length every edit costs 1, so short words keep their strict limits.
const MIN_WEIGHTED_LENGTH = 8;

// Long words pay half to drop a silent h ("bosphorus") or one of a doubled consonant ("mississippi"),
// only when the letter before it lines up with the other string.
function dropCost(s: string, i: number, other: string, j: number, weighted: boolean): number {
  if (!weighted || i < 2 || j < 1 || other[j - 1] !== s[i - 2]) return 1;
  const c = s[i - 1], prev = s[i - 2];
  return (c === 'h' && SILENT_H_AFTER.has(prev)) || (c === prev && !VOWELS.has(c)) ? 0.5 : 1;
}

// Optimal string alignment distance: Levenshtein plus adjacent transpositions, weighted for long words.
export function editDistance(a: string, b: string): number {
  const w = Math.min(a.length, b.length) >= MIN_WEIGHTED_LENGTH;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(
        d[i - 1][j] + dropCost(a, i, b, j, w),
        d[i][j - 1] + dropCost(b, j, a, i, w),
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

// Plurals match singulars: "park" for "parks".
function singular(s: string): string {
  return s.split(' ').map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)).join(' ');
}

function withinEdits(a: string, b: string): boolean {
  if (editDistance(a, b) > allowedEdits(Math.min(a.length, b.length))) return false;
  const aw = a.split(' '), bw = b.split(' ');
  if (aw.length < 2 || aw.length !== bw.length) return true;
  return aw.every((w, i) => editDistance(w, bw[i]) <= allowedWordEdits(Math.min(w.length, bw[i].length)));
}

// Exact or typo-tolerant match of two normalized strings; numbers must match exactly.
function close(answer: string, target: string): boolean {
  if (answer === target) return true;
  if (answer === '' || target === '' || /\d/.test(answer) || /\d/.test(target)) return false;
  return singular(answer) === singular(target) || withinEdits(answer, target);
}

function matches(answer: string, target: string): boolean {
  if (close(answer, target)) return true;
  const bareTarget = withoutDescriptor(target);
  if (bareTarget && letters(bareTarget) >= MIN_CORE_WHEN_OMITTED && close(answer, bareTarget)) return true;
  const bareAnswer = withoutDescriptor(answer);
  return bareAnswer !== null && letters(bareAnswer) >= MIN_CORE_WHEN_ADDED && close(bareAnswer, target);
}

type List = { items: string[]; needed: number };

// "2 of Venezuela, Brazil & Belize" needs any two items; "Lewis & Clark" needs both, in any order.
function asList(response: string): List | null {
  const counted = response.trim().match(LIST_COUNT);
  const body = counted ? counted[2] : response;
  const items = body.split(LIST_SEPARATOR).map((item) => normalize(item)).filter(Boolean);
  if (items.length < 2) return null;
  if (!counted) return { items, needed: items.length };
  const n = NUMBER_WORDS[counted[1].toLowerCase()] ?? Number(counted[1]);
  return { items, needed: Math.min(n, items.length) };
}

// Every typed item must match a different list item, so naming a wrong one is never safe.
function matchesList(parts: string[], list: List): boolean {
  if (parts.length < list.needed || parts.length > list.items.length) return false;
  const used = new Set<number>();
  return parts.every((part) => {
    const i = list.items.findIndex((item, k) => !used.has(k) && matches(part, item));
    if (i === -1) return false;
    used.add(i);
    return true;
  });
}

export function grade(typed: string, correct: string, alternates: string[] = []): GradeResult {
  const answer = normalize(typed, true);
  if (answer === '') return 'wrong';
  const responses = [correct, ...alternates].flatMap(variants);
  if (responses.some((r) => matches(answer, normalize(r)))) return 'correct';

  const parts = typed.replace(/\?\s*$/, '').split(LIST_SEPARATOR).map((p, i) => normalize(p, i === 0)).filter(Boolean);
  if (parts.length < 2) return 'wrong';
  for (const r of responses) {
    const list = asList(r);
    if (list && matchesList(parts, list)) return 'correct';
  }
  return 'wrong';
}
