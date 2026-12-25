import { fitSign } from './art';
import { itemOf } from '../outfits';
import { GLOW, anim, clamp, clearTweens, ease, freeze, hex, lerp, motion, rand, shake, view, wait, type Batch, type RGB, type Scene } from './gfx';
import { buildTiles, camps, campX, drawAir, glows, lookAt, placeAt, resetTiles, skinAt, WATER_Y, yOf } from './world';
import { cluesReady, dealThree, putBack, refill, type Card } from '../game/clues';
import { answer, banner, friends, getUi, money, save, sentence, setDock, setUi, type Outcome } from '../store';
import { buzz } from '../haptics';

const WARM: RGB = [1, 0.62, 0.3], PALE: RGB = [0.95, 0.9, 1], GOLD: RGB = [1, 0.82, 0.48], BOARD: RGB = [0.07, 0.045, 0.1], INK: RGB = [1, 1, 1];
// The scarf heats up with your streak.
const SCARF: [number, RGB][] = [[10, hex('#ff6bd6')], [5, hex('#58d8ff')], [3, hex('#ffb13d')], [0, hex('#e8e2f4')]];
const heat = () => SCARF.find(([n]) => save.streak >= n)![1];
// Prism pieces cycle through the rainbow; Aurora drifts between greens and violets.
const prism = (t: number): RGB => [0, 2.1, 4.2].map((o) => 0.62 + 0.38 * Math.sin(t * 2.2 + o)) as RGB;
const worn = (slot: 'color' | 'hook' | 'scarf', t: number, k = 0): RGB => {
  const id = save.look[slot]; if (id === 'prism') return prism(t + k); if (id === 'aurora') return [0.35 + 0.3 * Math.sin(t + k), 0.85, 0.72 + 0.25 * Math.cos(t + k)]; if (slot === 'scarf' && id === 'streak') return heat();
  return hex(itemOf(slot, id).hex ?? '#ffffff');
};
const scarfColor = () => (save.look.scarf === 'none' ? worn('color', 0) : worn('scarf', 0));

type Sign = { x: number; y: number; w: number; h: number; lines: string[] };
type Ledge = { x: number; y: number; card?: Card; sign?: Sign; tap?: number; show: number; shake: number; lamp: boolean };
type Bit = { x: number; y: number; vx: number; vy: number; life: number; max: number; g: number; spr?: string; idx?: number; size?: number; tint?: RGB };
type Trail = { x: number; y: number; life: number; tint: RGB };

const dot = { x: 100, y: 0, pose: 'dot', flip: false, hook: null as { x: number; y: number } | null, hang: false };
let ledges: Ledge[] = [], options: Ledge[] = [], bits: Bit[] = [], trail: Trail[] = [], scarf: { x: number; y: number }[] = [];
let run = 0, choose: ((i: number) => void) | null = null, held: Card | null = null, topY = 0, footY = 0, lastPlace = '', dtNow = 0.016, trailIn = 0;
const mid = () => Math.round(view.w / 2), columns = () => [mid() - 64, mid(), mid() + 64];

function dust(x: number, y: number, n = 8, idx = 5) { for (let i = 0; i < n; i++) bits.push({ x: x + rand(-6, 6), y, vx: rand(-34, 34), vy: rand(4, 26), life: 0, max: rand(0.25, 0.55), g: 40, idx, size: Math.random() > 0.6 ? 2 : 1 }); }
function sparks(x: number, y: number, n: number, tint: RGB, speed = 80) { for (let i = 0; i < n; i++) { const a = rand(0, 6.28), v = rand(0.3, 1) * speed; bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: rand(0.3, 0.8), g: 90, idx: 15, size: Math.random() > 0.7 ? 2 : 1, tint }); } }
let look = lookAt(0);
// The world takes on the look of the place Dot is standing in.
const refreshLook = () => (look = lookAt((dot.y * 100) / 12));
const lands = async () => { dot.pose = 'dotSquash'; dust(dot.x, dot.y, 12); buzz('heavy'); freeze(0.04); shake(0.12); await wait(0.06); dot.pose = 'dot'; };

/* ---------- Title screen: Dot rests at the height of your bank ---------- */
export function goHome() {
  run++; clearTweens(); choose = null;
  putBack(...options.map((o) => o.card), held); held = null; options = [];
  const y = yOf(save.bank); ledges = [{ x: mid(), y, show: 1, shake: 0, lamp: true }];
  Object.assign(dot, { x: mid() - 6, y, pose: 'dot', flip: false, hook: null, hang: false }); scarf = [];
  footY = y; topY = y + 60; bits = []; trail = [];
  setUi({ skin: skinAt(save.bank) });
  setDock({ k: 'home' });
}
export function climb() { const id = ++run; ledges[0].lamp = true; void round(id); }

function deal(cards: Card[]): Ledge[] {
  // The most valuable goes on the ledge over Dot, so it gets the headroom.
  const [tall, ...cs] = [...cards].sort((a, b) => b.value - a.value);
  const cols = columns(), home = cols.reduce((a, x) => (Math.abs(x - dot.x) < Math.abs(a - dot.x) ? x : a)), rest = cols.filter((x) => x !== home);
  // Keep signs off a friend camped at the same height on that side.
  const covers = (x: number, c?: Card) => !c ? 0 : camps.filter((f) => f.side * (x - mid()) > 0 && f.y + 36 > footY + yOf(c.value) - 13 && f.y < footY + yOf(c.value) + 42).length;
  const clash = covers(rest[0], cs[0]) + covers(rest[1], cs[1]) - covers(rest[0], cs[1]) - covers(rest[1], cs[0]);
  if (clash > 0 || (clash === 0 && Math.random() < 0.5)) rest.reverse();
  return [{ x: home, card: tall }, ...cs.map((card, i) => ({ x: rest[i], card }))].sort((a, b) => a.x - b.x).map((o, i) => ({ ...o, y: footY + yOf(o.card.value), tap: i, show: 0, shake: 0, lamp: false }));
}
// Stands each sign on its ledge, raising it on longer posts if it would touch another sign, a ledge or Dot.
function placeSigns(list: Ledge[]) {
  const boxes = [...list.map((l) => ({ x: l.x - 20, y: l.y - 13, w: 40, h: 14 })), { x: dot.x - 9, y: footY, w: 18, h: 24 }];
  for (const l of [...list].sort((a, b) => a.y - b.y)) {
    const { lines, w } = fitSign(l.card!.category), h = 15 + lines.length * 9, x = Math.round(clamp(l.x - w / 2, 2, view.w - w - 2)), s = { x, y: l.y + 6, w, h, lines };
    while (boxes.some((b) => s.x < b.x + b.w + 2 && b.x < s.x + s.w + 2 && s.y < b.y + b.h + 2 && b.y < s.y + s.h + 2)) s.y++;
    boxes.push(s); l.sign = s;
  }
}
async function round(id: number): Promise<void> {
  if (id !== run) return;
  const place = placeAt(save.bank).name; if (place !== lastPlace) { lastPlace = place; banner(place, 2200); }
  let cards = dealThree();
  while (!cards.length) { setDock({ k: 'waiting' }); void refill(); await cluesReady(); if (id !== run) return; cards = dealThree(); }
  options = deal(cards); placeSigns(options);
  // Old ledges near the new ones would hide them.
  ledges = ledges.filter((l) => l.y <= footY);
  options.forEach((o, i) => void wait(i * 0.03).then(() => { return anim(0.16, (v) => { o.show = v; }, ease.out); }));
  topY = Math.max(...options.map((o) => o.sign!.y + o.sign!.h)) + 6;
  const above = friends.filter((f) => f.bank > save.bank).sort((a, b) => a.bank - b.bank)[0];
  const o = await new Promise<Ledge>((res) => {
    choose = (i) => { if (!choose || !options[i]) return; choose = null; buzz('tick'); res(options[i]); };
    setDock({ k: 'ledges', opts: options.map((q) => `${money(q.card!.value)}, ${q.card!.category}`), note: above ? `${above.name} is ${money(above.bank - save.bank)} up` : 'Nobody is above you', pick: (i) => choose?.(i) });
  });
  if (id !== run) return;
  const card = o.card!; held = card;
  putBack(...options.filter((q) => q !== o).map((q) => q.card));
  for (const q of options) if (q !== o) { ledges.push(q); q.tap = undefined; q.card = undefined; void anim(0.12, (v) => { q.show = 1 - v; }).then(() => { ledges = ledges.filter((l) => l !== q); }); }
  options = [o]; o.tap = undefined;

  // Throw the hook, then ride the line up to it.
  dot.pose = 'dotUp'; dot.flip = o.x < dot.x; await wait(0.04); if (id !== run) return;
  const from = { x: dot.x, y: dot.y + 14 }, catchY = o.y - 14;
  await anim(0.11, (v) => { dot.hook = { x: lerp(from.x, o.x, v), y: lerp(from.y, catchY, v) }; }, ease.out); if (id !== run) return;
  buzz('light'); sparks(o.x, catchY + 5, 7, PALE, 50); shake(0.06); await wait(0.03); if (id !== run) return;
  dot.pose = 'dotTall'; const a = { x: dot.x, y: dot.y }; dust(a.x, a.y, 10);
  await anim(0.17, (v) => { dot.x = lerp(a.x, o.x, v); dot.y = lerp(a.y, catchY - 24, v); }, ease.in); if (id !== run) return;
  dot.pose = 'dotUp'; dot.hang = true; topY = o.y + 34;

  const out = await new Promise<Outcome>((res) => setDock({ k: 'ask', card, done: (t) => res(answer(card, t)) }));
  held = null; if (id !== run) return;
  setUi({ skin: skinAt(save.bank) }); dot.hang = false; dot.x = o.x;
  const read = new Promise<void>((res) => setDock({ k: 'result', card, out, next: 'Next ledge', done: res }));
  if (out.result === 'correct') await up(o); else if (out.result === 'wrong') await down(o); else await back(o);
  if (id !== run) return;
  await read;
  return round(id);
}
async function up(o: Ledge) {
  const before = footY, y = dot.y; dot.pose = 'dotTall';
  await anim(0.09, (v) => { dot.y = lerp(y, o.y - 26, v); }, ease.in); dot.hook = null;
  await anim(0.25, (_, p) => { dot.y = lerp(o.y - 26, o.y, p) + Math.sin(p * Math.PI) * 30; if (p > 0.55) dot.pose = 'dotUp'; }, ease.line);
  dot.y = o.y; options = []; ledges.push(o); o.lamp = true; o.card = undefined; footY = o.y; topY = footY + 60; if (ledges.length > 10) ledges.shift();
  sparks(o.x, o.y + 22, save.streak >= 3 ? 40 : 22, save.streak >= 3 ? scarfColor() : worn('color', 0)); scene.flash = 0.35; void lands();
  const met = camps.filter((c) => !c.met && yOf(c.bank) > before && yOf(c.bank) <= footY);
  if (met.length) { met.forEach((c) => { c.met = true; sparks(campX(c.side), c.y + 14, 20, c.rgb); }); banner(sentence(`You passed ${met.map((c) => c.name).join(' and ')}`), 3600); }
  else if (before < 0 && footY >= 0) banner('Back above water.');
  else if (save.streak % 5 === 0) banner(`${save.streak} in a row.`);
}
async function down(o: Ledge) {
  dot.pose = 'dotFall';
  await anim(0.12, () => { o.shake = 1; }); buzz('heavy'); freeze(0.05); shake(0.3);
  options = []; dot.hook = null; o.card = undefined;
  for (let i = 0; i < 20; i++) bits.push({ x: o.x + rand(-18, 18), y: o.y - rand(0, 10), vx: rand(-40, 40), vy: rand(-10, 70), life: 0, max: 1.6, g: 330, spr: 'chunk' + (i % 3) });
  footY = yOf(save.bank); topY = footY + 60; ledges = ledges.filter((l) => l.y < footY - 4 || Math.abs(l.x - o.x) > 45);
  const land: Ledge = { x: o.x, y: footY, show: 0, shake: 0, lamp: true }; ledges.push(land); void anim(0.2, (v) => { land.show = v; });
  const y = dot.y, dive = y > WATER_Y && footY < WATER_Y; let wet = false;
  await anim(clamp(0.2 + (y - footY) * 0.0012, 0.28, 0.6), (v) => {
    dot.y = lerp(y, footY, v);
    if (dive && !wet && dot.y < WATER_Y) { wet = true; shake(0.15); for (let i = 0; i < 34; i++) bits.push({ x: dot.x + rand(-7, 7), y: WATER_Y, vx: rand(-45, 45), vy: rand(40, 150), life: 0, max: 0.9, g: 330, idx: 14, size: Math.random() > 0.5 ? 2 : 1 }); }
  }, ease.in);
  if (dive) banner('Below $0. You are underwater.');
  await lands();
}
async function back(o: Ledge) {
  const x = dot.x, y = dot.y, home = ledges.filter((l) => l.y === footY).pop()!; dot.hook = null; dot.pose = 'dotUp'; options = []; ledges.push(o); o.card = undefined;
  void anim(0.15, (v) => { o.show = 1 - v; }).then(() => { ledges = ledges.filter((l) => l !== o); });
  await anim(clamp(0.2 + (y - footY) * 0.0012, 0.26, 0.5), (_, p) => { dot.x = lerp(x, home.x, p); dot.y = lerp(y, footY, p * p) + Math.sin(p * Math.PI) * 14; }, ease.line);
  topY = footY + 60; await lands();
}

/* ---------- Drawing ---------- */
function drawLedge(b: Batch, l: Ledge) {
  if (l.show <= 0.02) return;
  const y = l.y - Math.round((1 - l.show) * 10), x = l.x + (l.shake ? Math.round(rand(-1.4, 1.4)) : 0);
  b.spr('ledge', x, y - 13, {});
  // Once Dot is hanging, the big board shows the clue instead.
  if (l.card && l.show > 0.5 && !dot.hang) { 
    const { w, h, lines } = l.sign!, left = l.sign!.x + x - l.x, foot = l.sign!.y, on = l.tap !== undefined;
    for (const p of [-13, 13]) { b.rect(x + p - 1, y, 3, foot - y + 2, 1); b.rect(x + p, y, 1, foot - y + 2, 9); }
    // Dark board, wooden frame, and a lit edge while it can be picked.
    b.rect(left, foot + 1, w, h - 2, 1, { lit: GLOW }); b.rect(left + 1, foot, w - 2, h, 1, { lit: GLOW });
    b.rect(left + 1, foot + 1, w - 2, h - 2, on ? 9 : 8, { lit: GLOW }); b.rect(left + 2, foot + 2, w - 4, h - 4, 15, { tint: BOARD, lit: GLOW });
    b.text(money(l.card.value), left + w / 2, foot + h - 10, GOLD, 'b', false);
    lines.forEach((t, i) => b.text(t, left + w / 2, foot + h - 20 - i * 9, INK, 'c', false));
  }
  else if (l.lamp) { b.spr('post', x + 14, y); b.spr('lamp', x + 14, y + 7, { lit: GLOW }); }
}
const BONE: RGB = [0.96, 0.93, 0.98];
function drawDot(b: Batch, x: number, y: number, pose: string, tint: RGB, flip: boolean, hook: boolean, body = 'dot', metal = BONE) {
  if (hook) b.spr('hook', x, y + (pose === 'dotSquash' ? 8 : pose === 'dotTall' ? 13 : 11), { flip, tint: metal });
  b.spr(`${body}:${pose}`, x, y, { tint, flip });
}
const blink = (t: number, k: number) => (t + k) % 3.4 < 0.12;
export const scene: Scene = {
  flash: 0, waterY: WATER_Y,
  look: refreshLook,
  rebuild: resetTiles,
  tiles: buildTiles,
  update(dt, t) {
    dtNow = dt;
    // Center the action in the space the dock leaves; on a tight screen, favor Dot.
    const low = Math.min(footY, dot.y) - 9, room = view.h - view.bottom - view.top, span = topY - low;
    const goal = getUi().keyboard > 0 || dot.hang ? dot.y - view.bottom - room * 0.42 : span < room ? low - view.bottom - (room - span) * 0.45 : low - view.bottom;
    if (Math.abs(goal - view.camY) > view.h) { view.camY = goal; resetTiles(); }
    view.camY += (goal - view.camY) * (1 - Math.exp(-dt * 9));
    scene.flash = Math.max(0, scene.flash - dt * 2.2);
    if (dot.hang && dot.hook) dot.x = dot.hook.x + (motion.reduced ? 0 : Math.sin(t * 2.1) * 3);
    bits = bits.filter((p) => { p.life += dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; return p.life < p.max; });
    trail = trail.filter((g) => (g.life -= dt) > 0);
    trailIn -= dt; if ((dot.pose === 'dotTall' || dot.pose === 'dotFall') && !dot.hang && trailIn <= 0) { trailIn = 0.035; trail.push({ x: dot.x, y: dot.y + 1, life: 0.22, tint: scarfColor() }); }
    let px = dot.x + (dot.flip ? 3 : -3), py = dot.y + 5; const wind = Math.sin(t * 5) * 0.5;
    for (let i = 0; i < 6; i++) { const s = (scarf[i] ??= { x: px, y: py }); s.x += (px + (dot.flip ? 1.6 : -1.6) - s.x) * Math.min(1, dt * 24); s.y += (py - 0.7 + wind * i * 0.3 - s.y) * Math.min(1, dt * 24); const dx = s.x - px, dy = s.y - py, d = Math.hypot(dx, dy); if (d > 2.4) { s.x = px + (dx / d) * 2.4; s.y = py + (dy / d) * 2.4; } px = s.x; py = s.y; }
  },
  draw(b, t) {
    const L = look, f = Math.floor(t * 9) % 3, seen = (y: number) => y > view.camY - 40 && y < view.camY + view.h + 40;
    for (const c of camps) if (seen(c.y)) {
      const x = campX(c.side), d = -c.side;
      b.spr('fire' + f, x + d * 11, c.y, { lit: GLOW }); drawDot(b, x - d * 3, c.y, blink(t, c.bank) ? 'dotBlink' : 'dot', c.rgb, d < 0, true);
      const w = Math.max(c.name.length, money(c.bank).length) * 2 + 2, tx = clamp(x, w, view.w - w); b.text(c.name.toUpperCase(), tx, c.y + 31, PALE); b.text(money(c.bank), tx, c.y + 24, GOLD);
    }
    // Weather stays behind the signs so it can't blur a letter.
    drawAir(b, L.air, t, dtNow, L.glow);
    ledges.forEach((l) => drawLedge(b, l)); options.forEach((l) => drawLedge(b, l));
    for (const g of trail) if (g.life > 0.11 || Math.floor(g.life * 60) % 2) b.spr(save.look.body + ':ghost', g.x, g.y, { tint: g.tint, lit: GLOW });
    const metal = worn('hook', t), skin = worn('color', t);
    if (dot.hook) {
      const x0 = dot.x, y0 = dot.y + 12, x1 = dot.hook.x, y1 = dot.hook.y, n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 1.5));
      for (let i = 0; i <= n; i++) b.rect(lerp(x0, x1, i / n), lerp(y0, y1, i / n), 1, 1, i % 4 === 3 ? 9 : 15, { lit: GLOW, tint: metal });
      b.spr('hook', x1, y1, { lit: GLOW, tint: metal });
    }
    if (save.look.scarf !== 'none') for (let i = 5; i >= 0; i--) { const s = scarf[i], sc = worn('scarf', t, i * 0.5); if (s) b.rect(s.x - 1, s.y - 1, i < 3 ? 3 : 2, i < 3 ? 3 : 2, 15, { tint: i % 2 ? [sc[0] * 0.8, sc[1] * 0.75, sc[2] * 0.85] : sc }); }
    drawDot(b, dot.x, dot.y, dot.pose === 'dot' && blink(t, 0) ? 'dotBlink' : dot.pose, skin, dot.flip, !dot.hook, save.look.body, metal);
    for (const p of bits) { if (p.life / p.max > 0.7 && Math.floor(p.life * 40) % 2) continue; if (p.spr) b.spr(p.spr, p.x, p.y); else b.rect(p.x, p.y, p.size!, p.size!, p.idx!, { tint: p.tint, lit: GLOW }); }
  },
  lights(add, t) {
    const flick = (k: number) => 0.9 + Math.sin(t * 11 + k) * 0.05 + Math.sin(t * 23 + k * 3) * 0.05, L = look;
    add(dot.x, dot.y + 8, 62, save.streak >= 3 ? scarfColor() : [0.86, 0.88, 1], 0.6);
    for (const c of camps) add(campX(c.side) - c.side * 11, c.y + 6, 66 * flick(c.bank), WARM, 1.05);
    for (const l of ledges) if (l.lamp && !l.card) add(l.x + 14, l.y + 11, 52 * flick(l.x + l.y), WARM, 0.85 * l.show);
    for (const o of options) add(o.x, o.y + 18, 52, [1, 0.8, 0.5], 0.6 * o.show);
    for (const g of glows) add(g.x, g.y, g.r, L.glow, g.power * (0.85 + Math.sin(t * 1.3 + g.x) * 0.15));
  },
};
export function tapAt(px: number, py: number) {
  // Screen points to world pixels; signs get a generous target.
  const x = px / 2, y = view.camY + view.h - py / 2;
  const over = (o: Ledge) => { const s = o.sign!; return (x > s.x - 4 && x < s.x + s.w + 4 && y > s.y - 3 && y < s.y + s.h + 4) || (Math.abs(x - o.x) < 22 && y > o.y - 14 && y <= s.y); };
  const hit = options.find((o) => o.tap !== undefined && over(o));
  if (hit) choose?.(hit.tap!);
}
