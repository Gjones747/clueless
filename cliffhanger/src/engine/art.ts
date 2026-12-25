// Every sprite is drawn here as palette indexes, so the whole world can change color with altitude.
// 0 clear, 1 outline, 2-4 rock dark to light, 5 rock edge, 6-7 plant or snow, 8-9 wood, 10 white, 11-12 flame, 13-14 glow, 15-17 tint: main, dark, light.
export const ATLAS = 256;
export type Sprite = { x: number; y: number; w: number; h: number };
export const atlas = new Uint8Array(ATLAS * ATLAS);
export const S: Record<string, Sprite> = {};
let shelfX = 0, shelfY = 0, shelfH = 0;

type Draw = (x: number, y: number) => number;
function add(name: string, w: number, h: number, at: Draw) {
  if (shelfX + w + 1 > ATLAS) { shelfX = 0; shelfY += shelfH + 1; shelfH = 0; }
  if (shelfY + h > ATLAS) throw new Error('atlas full');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) atlas[(shelfY + y) * ATLAS + shelfX + x] = at(x, y);
  S[name] = { x: shelfX, y: shelfY, w, h };
  shelfX += w + 1; shelfH = Math.max(shelfH, h);
}
const KEY: Record<string, number> = { '.': 0, k: 1, a: 2, b: 3, c: 4, e: 5, g: 6, G: 7, w: 8, W: 9, o: 10, f: 11, F: 12, m: 13, M: 14, t: 15, s: 16, l: 17 };
function draw(name: string, rows: string[], outline = false) {
  if (rows.some((r) => r.length !== rows[0].length)) throw new Error('uneven sprite ' + name);
  const w = rows[0].length, h = rows.length, px = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : KEY[rows[y][x]] ?? 0);
  if (!outline) return add(name, w, h, px);
  add(name, w + 2, h + 2, (X, Y) => { const x = X - 1, y = Y - 1; return px(x, y) || (px(x + 1, y) || px(x - 1, y) || px(x, y + 1) || px(x, y - 1) ? 1 : 0); });
}
export const hash = (x: number, y = 0) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

for (let i = 1; i <= 17; i++) add('p' + i, 1, 1, () => i);

/* Dot */
export const BODIES = ['dot', 'comma', 'block', 'caret', 'star', 'gem', 'cat', 'robot', 'crown'] as const;
// Which points a climber's outline covers, with u and v running from -1 to 1 and v pointing down.
const SHAPE: Record<string, (u: number, v: number) => boolean> = {
  dot: (u, v) => u * u + v * v < 1.02, comma: (u, v) => u * u + v * v < 1.02, crown: (u, v) => u * u + v * v < 1.02, cat: (u, v) => u * u + ((v - 0.18) / 0.84) ** 2 < 1.02 || (Math.abs(u) > 0.4 && Math.abs(u) < 0.95 && v < 0 && v > (Math.abs(u) > 0.75 || Math.abs(u) < 0.5 ? -0.75 : -1)),
  block: (u, v) => Math.max(Math.abs(u), Math.abs(v)) < 1 && Math.abs(u) + Math.abs(v) < 1.85, robot: (u, v) => Math.abs(u) < 1 && Math.abs(v) < 0.95,
  caret: (u, v) => v < 0.98 && Math.abs(u) < 0.3 + (v + 1) * 0.42, gem: (u, v) => Math.abs(u) + Math.abs(v) < 1.22 && Math.abs(v) < 0.98,
  star: (u, v) => Math.hypot(u, v) < 0.86 + 0.22 * Math.cos(Math.atan2(v, u) * 6),
};
type Eyes = 'open' | 'shut' | 'up' | 'wide' | 'none';
function climber(name: string, body: string, w: number, h: number, eyes: Eyes, feet: number[], ex: number, ey: number) {
  const px = (x: number, y: number): number => {
    if (y === h) return feet.includes(x) ? 1 : 0;
    if (x < -1 || y < 0 || x > w || y > h) return 0;
    if (body === 'comma' && y >= h - 2 && x <= 1) return x === (y === h - 2 ? 0 : -1) || x === (y === h - 2 ? 1 : 0) ? 16 : 0;
    if (x < 0 || x >= w || !SHAPE[body](((x + 0.5) / w) * 2 - 1, ((y + 0.5) / h) * 2 - 1)) return 0;
    if (eyes !== 'none') for (const e of [ex, ex + 4]) {
      if (eyes === 'shut') { if (y === ey + 1 && (x === e || x === e + 1)) return 1; } else if (eyes === 'wide') { if (x >= e - 1 && x <= e + 1 && y >= ey - 1 && y <= ey + 1) return x === e && y === ey ? 1 : 10; } else if ((x === e || x === e + 1) && (y === ey || y === ey + 1)) return x === e ? 10 : 1;
    }
    if (body === 'robot' && (y === h - 2 && x > 1 && x < w - 2)) return x % 2 ? 1 : 13;
    if (body === 'gem' && (x + y === 5 || x - y === w - 6)) return 17;
    if (body === 'crown' && y === 1 && x > 1 && x < w - 2) return 12;
    const u = (x + 0.5) / w, v = (y + 0.5) / h; return v > 0.78 || u + v > 1.6 ? 16 : u + v < 0.62 && u + v > 0.3 ? 17 : 15;
  };
  add(name, w + 4, h + 3, (X, Y) => { const x = X - 2, y = Y - 1; return px(x, y) || (px(x + 1, y) || px(x - 1, y) || px(x, y + 1) || px(x, y - 1) ? 1 : 0); });
}
for (const b of BODIES) {
  climber(b + ':dot', b, 9, 9, 'open', [2, 3, 5, 6], 3, 3); climber(b + ':dotBlink', b, 9, 9, 'shut', [2, 3, 5, 6], 3, 3); climber(b + ':dotUp', b, 9, 9, 'up', [3, 6], 4, 1); climber(b + ':dotFall', b, 9, 9, 'wide', [1, 7], 3, 3);
  climber(b + ':dotSquash', b, 13, 6, 'open', [2, 3, 9, 10], 6, 2); climber(b + ':dotTall', b, 7, 11, 'up', [2, 4], 1, 2); climber(b + ':ghost', b, 9, 9, 'none', [], 0, 0);
}
draw('hook', ['.ttt.', 'tt.tt', 'tt.tt', '...tt', '..tt.', '..t..'], true);

/* Rock */
for (let v = 0; v < 6; v++) add('rock' + v, 8, 8, (x, y) => {
  const n = hash(x + v * 9, y), brick = v < 3 ? (y === 3 && x !== (v * 3) % 8) || (x === (v * 5 + 2) % 8 && y < 3) || (x === (v * 3 + 6) % 8 && y > 3) : false;
  return brick ? 1 : n > 0.95 ? 4 : n > 0.8 ? 3 : 2;
});
for (let v = 6; v < 9; v++) add('rock' + v, 8, 8, (x, y) => (x === 0 || y === 7 ? 1 : (x === 2 || x === 6) && (y === 1 || y === 5) ? 4 : v === 7 && y === 3 ? 1 : hash(x, y + v * 5) > 0.9 ? 3 : 2));
add('back0', 8, 8, (x, y) => (y === 7 || x === (y < 4 ? 2 : 6) ? 1 : 2)); add('back1', 8, 8, (x, y) => (hash(x, y + 40) > 0.9 ? 1 : 2));
for (let v = 0; v < 3; v++) {
  add('top' + v, 8, 6, (x, y) => { const d = 2 + Math.floor(hash(x + v * 8, 3) * 3.4); return y === 0 ? 7 : y < d ? 6 : y === d ? 1 : 0; });
  add('under' + v, 8, 3, (x, y) => { const d = 1 + Math.floor(hash(x + v * 8, 9) * 2.5); return y > 2 - d ? 1 : 0; });
}
add('left', 2, 8, (x, y) => (x === 0 ? 5 : hash(y, 5) > 0.45 ? 4 : 3)); add('right', 2, 8, (x, y) => (x === 1 ? 5 : hash(y, 6) > 0.45 ? 4 : 3));

/* A ledge, and the broken pieces of one */
add('ledge', 40, 13, (x, y) => {
  const cut = y < 6 ? (y === 0 || y === 5 ? 1 : 0) : 2 + (y - 6) * 2.4 + Math.floor(hash(Math.floor(x / 3), 21) * 3);
  if (x < cut || x > 39 - cut) return 0;
  const g = 2 + Math.floor(hash(x, 77) * 2.6);
  if (y === 0) return 7; if (y < g) return 6; if (y === g) return 1;
  if (x < cut + 1 || x > 38 - cut) return 5;
  return y === 7 && x % 9 !== 4 ? 1 : (x === 13 || x === 27) && y < 7 ? 1 : hash(x, y + 60) > 0.86 ? 4 : hash(x, y + 60) > 0.5 ? 3 : 2;
});
draw('chunk0', ['.bcb.', 'bccbb', 'bbbaa', '.baa.']); draw('chunk1', ['gGg', 'bcb', '.b.']); draw('chunk2', ['cb', 'ba']);

/* Props */
draw('grass0', ['G...g.', '.g.G..', '.g.g.g', 'gggggg']); draw('grass1', ['..G..', 'g.g.G', '.ggg.']);
draw('vine', ['g..', '.g.', '.gG', '.g.', 'Gg.', '.g.', '.gG', '.g.', '.g.', '.G.']);
draw('shroom', ['.MMMM.', 'MmmMmM', 'mmmmmm', '..oo..', '..oo..']); draw('crystal', ['...M..', '..MM..', '..Mm.M', 'M.MmMM', 'MmMmMm', '.mmmmm']);
draw('icicle', ['MMoM', 'Mo.M', '.o.M', '.M..', '.M..']); draw('coral', ['m...m', 'm.M.m', 'mm.mm', '.mmm.', '..m..']);
draw('cactus', ['..gg..', 'g.gG..', 'g.gG.g', 'gggG.g', '..gGgg', '..gG..', '..gG..']); draw('gear', ['..W.W..', '.WWWWW.', 'WWw.wWW', '.W...W.', 'WWw.wWW', '.WWWWW.', '..W.W..']);
draw('flower', ['.MmM.', 'mMoMm', '.MmM.', '..g..', '.gg..', '..gg.']); draw('antenna', ['m....', '.e..e', '..ee.', '..e..', '..e..', '.eee.']); draw('bone', ['.o.o.o.', 'o.o.o.o', 'o.o.o.o', 'ooooooo', '...oo..']);
draw('shard', ['..M..', '.MoM.', 'MooMM', '.MMm.', '..m..']); draw('column', ['eeeeeee', '.ccbcb.', '.cbcb..', '.ccb...', '.cbcb..', 'ccbcbcb']); draw('puff', ['..GG...', '.GGGGG.', 'GGGGGGg', 'gGGGggg']); draw('book', ['.ffff.', '.oooo.', 'mmmmm.', '.gggg.', '.oooo.']);
draw('chain', ['.e.', 'e.e', '.e.', '.e.', 'e.e', '.e.', '.e.', 'e.e', '.e.']); draw('petal', ['tt', 't.']);
draw('lamp', ['.www.', 'w...w', 'wFFFw', 'wFoFw', 'wFFFw', '.www.'], true); draw('lampOff', ['.www.', 'w...w', 'w...w', 'w...w', 'w...w', '.www.'], true);
for (let i = 0; i < 3; i++) draw('fire' + i, [['...f...', '..ff...', '..fFf..', '.fFFf..', '.fFoFf.', 'fFFoFFf', '.wWwWw.'], ['....f..', '..f.f..', '..fFf..', '..fFFf.', '.fFoFf.', 'fFFoFFf', '.wWwWw.'], ['..f....', '...ff..', '.fFFf..', '..fFFf.', '.fFFoFf', '.fFoFFf', '.wWwWw.']][i]);
draw('flag', ['ktttt.', 'kttttt', 'ktttt.', 'k.....', 'k.....', 'k.....', 'k.....', 'k.....', 'k.....']);
draw('leaf', ['ff', '.f']);

/* Sign posts; the boards are sized to their text */
add('post', 3, 8, (x) => (x === 1 ? 9 : 1));

/* Lettering */
const TINY: Record<string, string> = { A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227', J: '11152', K: '55655', L: '44447', M: '57755', N: '65555', O: '25552', P: '65644', Q: '25563', R: '65655', S: '34216', T: '72222', U: '55557', V: '55552', W: '55775', X: '55255', Y: '55222', Z: '71247', 0: '75557', 1: '26227', 2: '61247', 3: '61216', 4: '55711', 5: '74616', 6: '34757', 7: '71122', 8: '75757', 9: '75716', $: '36736', '.': '00002', ',': '00024', '−': '00700', '+': '02720' };
delete TINY.M; delete TINY.N; delete TINY.W;
for (const [c, r] of Object.entries(TINY)) add('s' + c, 3, 5, (x, y) => ((Number(r[y]) >> (2 - x)) & 1 ? 15 : 0));
// These three need more than three columns to read clearly.
draw('sM', ['t...t', 'tt.tt', 't.t.t', 't...t', 't...t']); draw('sW', ['t...t', 't...t', 't.t.t', 'tt.tt', 't...t']); draw('sN', ['t..t', 'tt.t', 't.tt', 't..t', 't..t']);
const BIG: Record<string, number[]> = { 0: [14, 27, 27, 27, 27, 27, 14], 1: [6, 14, 6, 6, 6, 6, 15], 2: [14, 27, 3, 6, 12, 24, 31], 3: [30, 3, 3, 14, 3, 3, 30], 4: [3, 7, 11, 27, 31, 3, 3], 5: [31, 24, 30, 3, 3, 27, 14], 6: [14, 24, 24, 30, 27, 27, 14], 7: [31, 3, 3, 6, 6, 12, 12], 8: [14, 27, 27, 14, 27, 27, 14], 9: [14, 27, 27, 15, 3, 3, 14], $: [4, 15, 20, 14, 5, 30, 4] };
for (const [c, r] of Object.entries(BIG)) add('b' + c, 5, 7, (x, y) => ((r[y] >> (4 - x)) & 1 ? 15 : 0));
draw('b,', ['..', '..', '..', '..', '..', 'tt', '.t']);

/* Sign lettering: 7 tall. Rows are hex digits, or numbers for the wide ones. */
const SIGN: Record<string, [number, string | number[]]> = {
  A: [4, '699F999'], B: [4, 'E99E99E'], C: [4, '6988896'], D: [4, 'E99999E'], E: [4, 'F88E88F'], F: [4, 'F88E888'], G: [4, '698B997'], H: [4, '999F999'], I: [3, '7222227'], J: [4, '3111196'], K: [4, '99ACA99'], L: [4, '888888F'],
  M: [5, [17, 27, 21, 21, 17, 17, 17]], N: [4, '9DDBB99'], O: [4, '6999996'], P: [4, 'E99E888'], Q: [4, '69999A5'], R: [4, 'E99EA99'], S: [4, '788611E'], T: [5, [31, 4, 4, 4, 4, 4, 4]], U: [4, '9999996'], V: [5, [17, 17, 17, 17, 10, 10, 4]],
  W: [5, [17, 17, 17, 21, 21, 27, 17]], X: [4, '9966699'], Y: [5, [17, 17, 10, 4, 4, 4, 4]], Z: [4, 'F12248F'], 0: [4, '69BD996'], 1: [3, '2622227'], 2: [4, '691248F'], 3: [4, 'E11611E'], 4: [4, '999F111'], 5: [4, 'F88E11E'], 6: [4, '688E996'], 7: [4, 'F112244'], 8: [4, '6996996'], 9: [4, '6997116'],
  '.': [1, '0000001'], ',': [2, '0000112'], '"': [3, '5500000'], "'": [1, '1100000'], '&': [5, [12, 18, 20, 8, 21, 18, 13]], '-': [3, '0007000'], '/': [3, '1122244'], '!': [1, '1111101'], '?': [4, '6912202'], ':': [1, '0010010'], ';': [2, '0010012'], '(': [2, '1222221'], ')': [2, '2111112'], '[': [2, '3222223'], ']': [2, '3111113'], '{': [2, '1222221'], '}': [2, '2111112'],
  '#': [5, [10, 10, 31, 10, 31, 10, 10]], '%': [5, [24, 25, 2, 4, 8, 19, 3]], '=': [3, '0070700'], '*': [3, '0525000'], '+': [3, '0027200'], _: [4, '000000F'], $: [5, [4, 15, 20, 14, 5, 30, 4]], '@': [5, [14, 17, 23, 21, 23, 16, 14]], '<': [3, '0124210'], '>': [3, '0421240'], '|': [1, '1111111'], '^': [3, '2500000'], '`': [2, '2100000'], '~': [4, '0005A00'], '\\': [3, '4422211'],
};
for (const [c, [w, r]] of Object.entries(SIGN)) add('c' + c, w, 7, (x, y) => ((typeof r === 'string' ? parseInt(r[y], 16) : r[y]) >> (w - 1 - x)) & 1 ? 15 : 0);
// A few categories are written backwards or upside down.
const TURN: [string, string, boolean, boolean][] = [['Ǝ', 'E', true, false], ['ᗡ', 'D', true, false], ['Ƨ', 'S', true, false], ['Я', 'R', true, false], ['∩', 'U', false, true], ['Ԁ', 'P', true, true], ['Ɋ', 'D', true, true]];
for (const [c, from, fx, fy] of TURN) { const f = S['c' + from]; add('c' + c, f.w, 7, (x, y) => atlas[(f.y + (fy ? 6 - y : y)) * ATLAS + f.x + (fx ? f.w - 1 - x : x)]); }
draw('c♥', ['.....', 'tt.tt', 'ttttt', 'ttttt', '.ttt.', '..t..', '.....']);

/* ---------- Measuring and wrapping ---------- */
export type Face = 's' | 'b' | 'c';
const SWAP: Record<string, string> = { '‘': "'", '’': "'", '´': "'", '“': '"', '”': '"', '–': '-', '—': '-', '−': '-', '⁄': '/', '×': 'X', 'Æ': 'AE', 'æ': 'AE', 'Œ': 'OE', 'œ': 'OE', 'Ø': 'O', 'ø': 'O', 'ß': 'SS', '¿': '?', '¡': '!', '…': '...', '❤': '♥', '\ufe0f': '' };
export const plain = (t: string) => t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, (c) => SWAP[c] ?? c).toUpperCase().trim();
export const SIGN_MAX = 132;
// Very long hyphenated words may break after a hyphen.
const pieces = (word: string) => (textWidth(word, 'c') > SIGN_MAX - 6 ? word.split(/(?<=-)/) : [word]);
export const advance = (c: string, face: Face) => (c === ' ' ? 3 : (S[face + c]?.w ?? 3) + 1);
export const textWidth = (t: string, face: Face) => [...t].reduce((a, c) => a + advance(c, face), 0) - 1;
function wrap(t: string, width: number) {
  const out: string[] = []; let cur = '';
  for (const word of plain(t).split(/\s+/)) pieces(word).forEach((bit, i) => { const next = cur ? cur + (i ? '' : ' ') + bit : bit; if (cur && textWidth(next, 'c') > width) { out.push(cur); cur = bit; } else cur = next; });
  return [...out, cur];
}
// The narrowest sign that shows the whole category: wide enough for its longest word, and no more than three lines unless it runs out of width.
export function fitSign(category: string) {
  let word = Math.max(...plain(category).split(/\s+/).flatMap(pieces).map((w) => textWidth(w, 'c')));
  for (let w = Math.max(54, word); ; w += 6) { const lines = wrap(category, w); if (lines.length <= 3 || w + 6 > SIGN_MAX - 6) return { lines, w: Math.max(w, 54) + 6 }; }
}
