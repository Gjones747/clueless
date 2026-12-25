// Mirrors the server's Go grader; both must pass testdata/grader-cases.json.

export type GradeResult = 'correct' | 'wrong';

const QUESTION_PREFIX = /^(?:(?:what|who|where|when|which)\s+(?:is|are|was|were)|whats|whos|wheres)\s+/;
const ARTICLE_PREFIX = /^(?:the|a|an)\s+/;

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

function allowedEdits(length: number): number {
  if (length < 5) return 0;
  if (length <= 8) return 1;
  if (length <= 14) return 2;
  return 3;
}

// Optimal string alignment distance: Levenshtein plus adjacent transpositions.
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

export function grade(typed: string, correct: string, alternates: string[] = []): GradeResult {
  const answer = normalize(typed, true);
  if (answer === '') return 'wrong';
  const targets = [correct, ...alternates].flatMap(variants).map((r) => normalize(r)).filter(Boolean);
  for (const target of targets) {
    if (answer === target) return 'correct';
    if (/\d/.test(answer) || /\d/.test(target)) continue;
    if (editDistance(answer, target) <= allowedEdits(target.length)) return 'correct';
  }
  return 'wrong';
}
