import { hash, S } from './art';
import { BACK, GLOW, LIT, clamp, hex, lerp, rand, view, type Batch, type Look, type RGB } from './gfx';
import { friends, type Skin } from '../store';

export const T = 8;
// Height is money: 12 pixels per $100.
export const yOf = (bank: number) => Math.round((bank / 100) * 12);
export const WATER_Y = -10;

/* ---------- Places on the climb, by bank ----------
   All 530,082 clues answered right once come to about $393 million, so the last place sits there.
   Below $1 million each gap is about 17% bigger than the one before, starting at $1,500.
   Above it there are only six, each roughly three times higher than the last. */
export const EVERY_CLUE = 392_665_000;
type Air = 'bubble' | 'firefly' | 'leaf' | 'ember' | 'snow' | 'star' | 'rain' | 'sand' | 'petal' | 'meteor' | 'gold' | 'ash';
// Far shapes: 0 mountains, 1 dunes, 2 city, 3 pines, 4 clouds, 5 crystals, 6 open space, 7 cavern, 8 giant mushrooms, 9 arches, 10 pyramids. Sky: 0 empty, 1 moon, 2 sun, 3 ringed planet, 4 black hole, 5 nebula, 6 huge planet, 7 great gear, 8 light from above, 9 lightning, 10 pulsar.
type Place = { at: number; name: string; rock: [string, string]; plant: string; glow: string; sky: [string, string]; ridge: string; mist: string; ambient: string; stars?: number; aurora?: number; air: Air; far: number; feat: number; floor: string; hang?: string; wall?: 'brick' | 'rock' | 'plate' };
const PLACES: Place[] = [
  { at: -60_000, name: 'The Abyss', rock: ['#0a0f1e', '#33507a'], plant: '#3a2a6b', glow: '#ff5fa8', sky: ['#010207', '#050b1a'], ridge: '#010309', mist: '#0a1230', ambient: '#1a2145', air: 'bubble', far: 7, feat: 0, floor: 'bone' },
  { at: -20_000, name: 'The Trench', rock: ['#101a30', '#4a6f9c'], plant: '#28507c', glow: '#5f8bff', sky: ['#02060f', '#08182f'], ridge: '#030a17', mist: '#0d2347', ambient: '#1d2f55', air: 'bubble', far: 7, feat: 0, floor: 'bone', hang: 'chain' },
  { at: -8_000, name: 'The Sunken City', rock: ['#14303a', '#7fb8a8'], plant: '#2f7d6d', glow: '#ffd36b', sky: ['#03121c', '#0c3a42'], ridge: '#06202a', mist: '#1a5a5c', ambient: '#23505a', air: 'bubble', far: 2, feat: -9_000, floor: 'column', hang: 'vine', wall: 'brick' },
  { at: -3_000, name: 'The Kelp Forest', rock: ['#12302c', '#6aa07c'], plant: '#4f9c3c', glow: '#c8f06a', sky: ['#04161a', '#125048'], ridge: '#08282a', mist: '#1f7060', ambient: '#28605a', air: 'bubble', far: 3, feat: 8, floor: 'coral', hang: 'vine' },
  { at: -1_000, name: 'The Reef', rock: ['#0f2338', '#5fa3ae'], plant: '#e0607a', glow: '#3fe0c8', sky: ['#04101f', '#0f3f52'], ridge: '#061f2e', mist: '#14606a', ambient: '#27586a', air: 'bubble', far: 0, feat: -1_500, floor: 'coral', hang: 'vine' },
  { at: 0, name: 'The Shore', rock: ['#2a2447', '#a58fc4'], plant: '#3f8f7c', glow: '#7fd0ff', sky: ['#171238', '#5b3a72'], ridge: '#1b1440', mist: '#8a5480', ambient: '#50477f', stars: 0.6, air: 'firefly', far: 0, feat: 1, floor: 'shroom', hang: 'vine' },
  { at: 1_500, name: 'The Old Wood', rock: ['#14303a', '#79ad7d'], plant: '#4f9a4a', glow: '#a5f27c', sky: ['#0a1d30', '#2b6a69'], ridge: '#0a2430', mist: '#3f8576', ambient: '#335f66', stars: 0.35, air: 'leaf', far: 3, feat: 1, floor: 'shroom', hang: 'vine' },
  { at: 3_300, name: 'The Stone Arches', rock: ['#2b2a3c', '#b8a890'], plant: '#7c8c4c', glow: '#ffe0a0', sky: ['#1a2048', '#b0706c'], ridge: '#2c2444', mist: '#c08a7c', ambient: '#665a78', stars: 0.4, air: 'firefly', far: 9, feat: 1, floor: 'column', hang: 'vine', wall: 'brick' },
  { at: 5_300, name: 'Glowcap Hollow', rock: ['#1c1838', '#7c6cc0'], plant: '#5a3f9c', glow: '#5cf0d0', sky: ['#0b0820', '#2f2560'], ridge: '#120d2e', mist: '#4b3f94', ambient: '#3c3a72', air: 'firefly', far: 7, feat: 6_500, floor: 'shroom', hang: 'vine' },
  { at: 7_700, name: 'The Falls', rock: ['#1c3040', '#8cc0c8'], plant: '#3f9c6c', glow: '#a8f8ff', sky: ['#0c2438', '#3a8c98'], ridge: '#123444', mist: '#8cd0d4', ambient: '#4a7484', air: 'rain', far: 0, feat: 8, floor: 'flower', hang: 'vine' },
  { at: 10_500, name: 'The Ember Mine', rock: ['#3a1526', '#d97b5c'], plant: '#a63f42', glow: '#ff8a4c', sky: ['#1f0a24', '#8a2f3c'], ridge: '#2a0c20', mist: '#b0503f', ambient: '#6a3346', air: 'ember', far: 7, feat: 12_000, floor: 'crystal', hang: 'chain', wall: 'brick' },
  { at: 14_000, name: 'The Red Canyon', rock: ['#4a1f22', '#eb9a62'], plant: '#7d8f3c', glow: '#ffd07a', sky: ['#3a1838', '#e0784a'], ridge: '#5a2030', mist: '#e59a5c', ambient: '#8a5258', stars: 0.2, air: 'sand', far: 1, feat: 16_000, floor: 'cactus' },
  { at: 17_500, name: 'The Pyramids', rock: ['#4c3420', '#f0cc80'], plant: '#a8984c', glow: '#fff0a8', sky: ['#2c3c78', '#f0a860'], ridge: '#8c5838', mist: '#f0c888', ambient: '#90785c', stars: 0.2, air: 'sand', far: 10, feat: 2, floor: 'cactus', wall: 'brick' },
  { at: 22_000, name: 'The Frost', rock: ['#26345f', '#b9dbf2'], plant: '#e3f0fb', glow: '#8fd8ff', sky: ['#0e1440', '#4c6ab0'], ridge: '#1a2556', mist: '#92aede', ambient: '#4d5f9c', stars: 0.8, aurora: 0.6, air: 'snow', far: 0, feat: 1, floor: 'crystal', hang: 'icicle' },
  { at: 27_500, name: 'The Cherry Terraces', rock: ['#38243c', '#e0a8b8'], plant: '#f090b0', glow: '#ffc0d8', sky: ['#1c1c48', '#c86c98'], ridge: '#3c2050', mist: '#f0a0bc', ambient: '#7c5478', stars: 0.4, air: 'petal', far: 9, feat: 1, floor: 'flower', hang: 'vine' },
  { at: 34_000, name: 'The Lantern City', rock: ['#1f1a35', '#8a6f9c'], plant: '#a8485c', glow: '#ffbf5c', sky: ['#0d0a24', '#4a2a50'], ridge: '#150f2c', mist: '#7a4560', ambient: '#4a3d66', stars: 0.4, air: 'gold', far: 2, feat: 42_000, floor: 'flower', hang: 'chain', wall: 'brick' },
  { at: 41_000, name: 'The Neon Quarter', rock: ['#14142c', '#5c70b8'], plant: '#e03c9c', glow: '#3cf0ff', sky: ['#080618', '#3c1454'], ridge: '#0c0a24', mist: '#782c8c', ambient: '#403c74', air: 'rain', far: 2, feat: 5, floor: 'antenna', hang: 'chain', wall: 'plate' },
  { at: 49_500, name: 'The Clockworks', rock: ['#2b241c', '#c9a062'], plant: '#8f6a34', glow: '#ffcf6b', sky: ['#120d10', '#5a3d2a'], ridge: '#1d1412', mist: '#8f6540', ambient: '#5e4a3e', air: 'ash', far: 2, feat: 65_000, floor: 'gear', hang: 'chain', wall: 'plate' },
  { at: 60_000, name: 'The Witch Marsh', rock: ['#1c2418', '#94a05c'], plant: '#6c9c2c', glow: '#b8ff4c', sky: ['#0a120c', '#3c4c24'], ridge: '#101a10', mist: '#788c3c', ambient: '#48583c', air: 'firefly', far: 8, feat: 1, floor: 'shroom', hang: 'vine' },
  { at: 71_000, name: 'The Storm', rock: ['#1b2333', '#7f93ad'], plant: '#4a6470', glow: '#b8d8ff', sky: ['#070b14', '#2c3a50'], ridge: '#0c121e', mist: '#4a5f7c', ambient: '#39465e', air: 'rain', far: 4, feat: 100_000, floor: 'grass0' },
  { at: 85_000, name: 'The Volcano', rock: ['#1c1014', '#a8483c'], plant: '#5c2424', glow: '#ff5c1c', sky: ['#0c0408', '#6c1410'], ridge: '#180608', mist: '#c83c14', ambient: '#5c2c2c', air: 'ember', far: 0, feat: 2, floor: 'crystal', hang: 'chain' },
  { at: 101_000, name: 'The Cloud Sea', rock: ['#6b5a8c', '#ffe3d0'], plant: '#fff2ea', glow: '#ffd9a0', sky: ['#5a6fc0', '#ffb59a'], ridge: '#d98fa8', mist: '#ffd8c4', ambient: '#a894b8', air: 'gold', far: 4, feat: 155_000, floor: 'puff' },
  { at: 120_000, name: 'The High Meadow', rock: ['#3c4c30', '#c8c890'], plant: '#7cc84c', glow: '#fff08c', sky: ['#3c7cd0', '#bce8f8'], ridge: '#5ca068', mist: '#d8f4e0', ambient: '#8ca088', air: 'petal', far: 1, feat: 2, floor: 'flower' },
  { at: 142_000, name: 'The Hanging Gardens', rock: ['#2c4a4a', '#cfe0a8'], plant: '#7fc05a', glow: '#ff9ac8', sky: ['#2f6f9c', '#a8e0c8'], ridge: '#3a8580', mist: '#c0ecd0', ambient: '#7a9a94', air: 'petal', far: 3, feat: 235_000, floor: 'flower', hang: 'vine', wall: 'brick' },
  { at: 167_000, name: 'The Toadstool Giants', rock: ['#4c2c4c', '#f0b8a0'], plant: '#f0785c', glow: '#ffe07c', sky: ['#4c3c8c', '#f0a0a0'], ridge: '#7c4080', mist: '#ffc8b0', ambient: '#8c6884', air: 'gold', far: 8, feat: 2, floor: 'shroom' },
  { at: 197_000, name: 'The Aurora', rock: ['#12283c', '#7fd0c8'], plant: '#a8f0dc', glow: '#6bffc8', sky: ['#030a1c', '#0f3a4a'], ridge: '#06182a', mist: '#1f6a70', ambient: '#2f5a6c', stars: 1, aurora: 1.5, air: 'snow', far: 0, feat: 360_000, floor: 'crystal', hang: 'icicle' },
  { at: 235_000, name: 'The Crystal Spires', rock: ['#3a1f5c', '#f0a8ff'], plant: '#c87cf0', glow: '#ff9aff', sky: ['#14082c', '#6a2f8c'], ridge: '#2a1050', mist: '#a85cc8', ambient: '#5c3f88', stars: 0.6, air: 'star', far: 5, feat: 460_000, floor: 'crystal', hang: 'icicle' },
  { at: 275_000, name: 'The Thin Air', rock: ['#24304c', '#a8bcd8'], plant: '#c8d8f0', glow: '#a8d0ff', sky: ['#02040f', '#2a5cb0'], ridge: '#1a3a7c', mist: '#6a9ce0', ambient: '#4a5f8c', stars: 1, air: 'star', far: 4, feat: 6, floor: 'antenna', wall: 'plate' },
  { at: 320_000, name: 'The Moon', rock: ['#2f2f3c', '#d8d8e0'], plant: '#b0b0c0', glow: '#c8e0ff', sky: ['#020206', '#0c0e1c'], ridge: '#3a3a48', mist: '#4c4c60', ambient: '#5c5c70', stars: 1.4, air: 'star', far: 1, feat: 6, floor: 'antenna' },
  { at: 380_000, name: 'The Rings', rock: ['#3c2f3a', '#e8c8a0'], plant: '#c89a74', glow: '#ffe0a8', sky: ['#07040f', '#3a2440'], ridge: '#2a1a30', mist: '#8c6060', ambient: '#5c4a5c', stars: 1.2, air: 'meteor', far: 6, feat: 3, floor: 'shard' },
  { at: 445_000, name: 'The Red Planet', rock: ['#4a1a18', '#f08a5c'], plant: '#c85a3c', glow: '#8cf0ff', sky: ['#1c0810', '#a8483c'], ridge: '#5c1c20', mist: '#d87850', ambient: '#7c4444', stars: 0.6, air: 'sand', far: 1, feat: 1, floor: 'antenna', wall: 'plate' },
  { at: 525_000, name: 'The Comet Field', rock: ['#1a2c48', '#a0e8ff'], plant: '#d0f8ff', glow: '#7cf0ff', sky: ['#02061a', '#12305c'], ridge: '#0a1c3c', mist: '#2c6a9c', ambient: '#38587c', stars: 1.5, air: 'meteor', far: 6, feat: 3, floor: 'crystal', hang: 'icicle' },
  { at: 615_000, name: 'The Nebula', rock: ['#2c1444', '#ff9ac0'], plant: '#a04cc0', glow: '#ff7cd8', sky: ['#0a0420', '#4c1a5c'], ridge: '#200a3c', mist: '#a83c8c', ambient: '#5c3a78', stars: 1.4, air: 'star', far: 6, feat: 5, floor: 'shard' },
  { at: 720_000, name: 'The Dying Star', rock: ['#3c0c0c', '#ffb04c'], plant: '#e0502c', glow: '#ffd84c', sky: ['#1c0408', '#c83c1c'], ridge: '#3c0808', mist: '#ff7c2c', ambient: '#8c4838', stars: 0.4, air: 'ember', far: 5, feat: 2, floor: 'shard' },
  { at: 1_000_000, name: 'The Pulsar', rock: ['#101838', '#7ca0ff'], plant: '#4c5cd0', glow: '#a8c8ff', sky: ['#02020c', '#101c4c'], ridge: '#060a20', mist: '#2c48a0', ambient: '#38487c', stars: 1.2, air: 'star', far: 6, feat: 10, floor: 'shard' },
  { at: 3_000_000, name: 'The Dark Between', rock: ['#0c0c14', '#4c5470'], plant: '#2c3450', glow: '#e8f0ff', sky: ['#000002', '#04040c'], ridge: '#020206', mist: '#14162c', ambient: '#282c44', stars: 0.5, air: 'star', far: 6, feat: 0, floor: 'shard' },
  { at: 10_000_000, name: 'The Event Horizon', rock: ['#1c1018', '#d88c5c'], plant: '#7c3c3c', glow: '#ffb86c', sky: ['#000004', '#1c0a18'], ridge: '#0c0410', mist: '#5c2c2c', ambient: '#4c3440', stars: 1.2, air: 'meteor', far: 6, feat: 4, floor: 'bone' },
  { at: 35_000_000, name: 'The Mirror Sky', rock: ['#5c6c94', '#ffffff'], plant: '#e8f4ff', glow: '#c8f0ff', sky: ['#b8c8f0', '#f4ecff'], ridge: '#c0b8e8', mist: '#ffffff', ambient: '#a8b0cc', air: 'petal', far: 5, feat: 8, floor: 'crystal', hang: 'icicle' },
  { at: 120_000_000, name: 'The Great Library', rock: ['#3a2214', '#e0b070'], plant: '#8c3c34', glow: '#ffe09c', sky: ['#1a0e14', '#6c4028'], ridge: '#2c1810', mist: '#b07c44', ambient: '#705444', air: 'gold', far: 9, feat: 8, floor: 'book', hang: 'chain', wall: 'brick' },
  { at: EVERY_CLUE, name: 'Every Last Clue', rock: ['#8c6420', '#fff4b0'], plant: '#ffe070', glow: '#ffffff', sky: ['#f0b83c', '#fff8d8'], ridge: '#f0c860', mist: '#fffbe8', ambient: '#c0a870', stars: 0, air: 'gold', far: 4, feat: 8, floor: 'flower', wall: 'brick' },
];
export const borders = PLACES.map((p) => p.at);
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const WHITE: RGB = [1, 1, 1], BLACK: RGB = [0.02, 0.02, 0.05];
function palette(p: Place) {
  const d = hex(p.rock[0]), l = hex(p.rock[1]), plant = hex(p.plant), g = hex(p.glow), wood = hex('#5a3528');
  // Outline, rock dark/mid/light, edge, plant, plant light, wood dark/light, white, flame, flame light, glow, glow light.
  return [[0, 0, 0], mix(d, BLACK, 0.68), d, mix(d, l, 0.22), mix(d, l, 0.5), mix(d, l, 0.9), plant, mix(plant, WHITE, 0.38), mix(wood, BLACK, 0.45), mix(wood, l, 0.35), hex('#f8f4ff'), hex('#f0703a'), hex('#ffd86a'), g, mix(g, WHITE, 0.55)].flat();
}
const LOOKS = PLACES.map((p) => ({ flat: palette(p), A: hex(p.sky[0]), B: hex(p.sky[1]), r: hex(p.ridge), m: hex(p.mist), am: hex(p.ambient), g: hex(p.glow) }));
const css = (c: RGB) => '#' + c.map((v) => Math.round(clamp(v) * 255).toString(16).padStart(2, '0')).join('');
export function skinAt(bank: number): Skin {
  const p = LOOKS[indexAt(bank)].flat, at = (i: number) => p.slice(i * 3, i * 3 + 3) as RGB;
  return { wood: css(at(9)), woodDark: css(at(8)), woodLight: css(mix(at(9), WHITE, 0.32)), turf: css(at(6)), turfLight: css(at(7)), soil: css(at(2)), stone: css(at(3)) };
}
const indexAt = (bank: number) => { let i = 0; while (i < PLACES.length - 1 && bank >= PLACES[i + 1].at) i++; return i; };
export const placeAt = (bank: number) => PLACES[indexAt(bank)];
// The place you're in and the next two up, for the height line.
export const placesNear = (bank: number) => { const i = indexAt(bank); return PLACES.slice(i, i + 3).map((p) => ({ name: p.name, at: p.at, color: p.glow })); };
export const nextPlace = (bank: number) => PLACES.find((p) => p.at > bank);
// Colors and backdrops change over the last stretch before a border.
export function lookAt(bank: number): Look & { glow: RGB; air: Air } {
  const i = Math.min(indexAt(bank), PLACES.length - 2), p = PLACES[i], q = PLACES[i + 1], a = LOOKS[i], b = LOOKS[i + 1], t = clamp(1 - (q.at - bank) / Math.min(4000, (q.at - p.at) * 0.35));
  return {
    pal: a.flat.map((v, k) => lerp(v, b.flat[k], t)), skyA: mix(a.A, b.A, t), skyB: mix(a.B, b.B, t), ridge: mix(a.r, b.r, t), mist: mix(a.m, b.m, t), ambient: mix(a.am, b.am, t), glow: mix(a.g, b.g, t),
    stars: lerp(p.stars ?? 0, q.stars ?? 0, t), aurora: lerp(p.aurora ?? 0, q.aurora ?? 0, t), air: t > 0.5 ? q.air : p.air, far: [p.far, q.far], feat: [p.feat, q.feat], fade: t,
  };
}

/* ---------- Rock walls on both sides, with a camp cut into them for each friend ---------- */
const noise = (y: number, s: number) => { const i = Math.floor(y), f = y - i, u = f * f * (3 - 2 * f); return lerp(hash(i, s), hash(i + 1, s), u); };
export const camps = friends.map((f, i) => ({ ...f, side: i % 2 ? 1 : -1, y: Math.floor(yOf(f.bank) / T) * T, rgb: hex(f.color), met: false }));
export const campX = (side: number) => (side < 0 ? 15 : view.w - 15);
function wallWidth(ty: number, side: number) {
  let w = 1.3 + noise(ty * 0.22, side + 2) * 1.9 + noise(ty * 0.7, side + 9) * 0.9;
  for (const c of camps) if (c.side === side) { const d = ty - c.y / T; if (d >= 0 && d < 4) return 0; if (d < 0 && d >= -2) return 4 + d * 0.5; if (d >= 4 && d < 6) w = Math.max(w, 3); }
  return Math.round(w);
}
const cols = () => Math.ceil(view.w / T);
const solid = (tx: number, ty: number) => tx < wallWidth(ty, -1) || tx >= cols() - wallWidth(ty, 1);
// Ruined masonry hangs behind the climb in patches.
const backing = (tx: number, ty: number) => noise(ty * 0.16 + tx * 0.05, 31) + noise(tx * 0.35, 40 + Math.floor(ty / 9)) * 0.5 > 1.02;

export type Glow = { x: number; y: number; r: number; power: number };
export const glows: Glow[] = [];
let builtFrom = NaN;
export const resetTiles = () => { builtFrom = NaN; };
export function buildTiles(b: Batch) {
  const from = Math.floor(view.camY / T / 6) * 6 - 4;
  if (from === builtFrom) return false;
  builtFrom = from; view.base = from * T; b.reset(); glows.length = 0;
  const to = from + Math.ceil(view.h / T) + 14, n = cols();
  for (let ty = from; ty < to; ty++) { const zone = PLACES[indexAt((ty * T * 100) / 12)], first = zone.wall === 'plate' ? 6 : zone.wall === 'brick' ? 0 : 3; for (let tx = 0; tx < n; tx++) {
    const x = tx * T, y = (ty + 1) * T, r = hash(tx + 50, ty);
    if (!solid(tx, ty)) {
      if (zone.far !== 6 && backing(tx, ty)) b.tile(r > 0.3 ? 'back0' : 'back1', x, y, BACK);
      if (solid(tx, ty - 1)) {
        if (r > 0.82) { b.spr(zone.floor, x + 4, y - T, { lit: GLOW }); glows.push({ x: x + 4, y: y - 4, r: 34, power: 0.55 }); }
        else if (r > 0.35) b.spr(r > 0.6 ? 'grass0' : 'grass1', x + 4, y - T, { flip: r > 0.5 });
      }
      if (zone.hang && solid(tx, ty + 1) && r > 0.55) b.spr(zone.hang, x + 4, y - S[zone.hang].h);
      continue;
    }
    b.tile('rock' + (first + Math.floor(r * 3)), x, y);
    if (!solid(tx + 1, ty) && tx < n / 2) b.tile('right', x + 6, y);
    if (tx > 0 && !solid(tx - 1, ty) && tx > n / 2) b.tile('left', x, y);
    if (!solid(tx, ty - 1)) b.tile('under' + (tx % 3), x, y - 5);
    if (!solid(tx, ty + 1)) b.tile('top' + (Math.floor(r * 30) % 3), x, y);
  } }
  return true;
}

/* ---------- Weather ---------- */
type Mote = { x: number; y: number; s: number; p: number };
const motes: Mote[] = Array.from({ length: 46 }, () => ({ x: rand(0, 220), y: rand(0, 440), s: rand(0.4, 1), p: rand(0, 6) }));
export function drawAir(b: Batch, air: Air, t: number, dt: number, glow: RGB) {
  for (const m of motes) {
    const v = { bubble: [Math.sin(t + m.p) * 4, 14], firefly: [Math.sin(t * 0.7 + m.p) * 9, Math.cos(t * 0.5 + m.p * 2) * 7], leaf: [-9 + Math.sin(t + m.p) * 12, -13], ember: [Math.sin(t * 1.5 + m.p) * 9, 21], snow: [-26 + Math.sin(t * 0.8 + m.p) * 9, -32], star: [-5, -5], rain: [-60, -330], sand: [120, -12 + Math.sin(t * 2 + m.p) * 14], petal: [-14 + Math.sin(t + m.p) * 16, -16], meteor: [-130, -95], gold: [Math.sin(t * 0.8 + m.p) * 7, 8], ash: [Math.sin(t + m.p) * 10, -14] }[air];
    m.x += v[0] * m.s * dt; m.y += v[1] * m.s * dt;
    // Motes live in screen space with a little parallax.
    const x = (((m.x % view.w) + view.w) % view.w), y = ((((m.y - view.camY * (0.6 + m.s * 0.4)) % view.h) + view.h) % view.h) + view.camY;
    const on = Math.sin(t * 2 + m.p * 3) > 0.1;
    if (air === 'rain') b.rect(x, y, 1, 7, 14, { lit: GLOW });
    else if (air === 'sand') b.rect(x, y, m.s > 0.7 ? 5 : 3, 1, 14, { lit: GLOW });
    else if (air === 'meteor') { if (m.p > 4.2) for (let i = 0; i < 6; i++) b.rect(x + i * 2, y + i * 1.5, 2, 1, i < 2 ? 14 : 13, { lit: GLOW }); else if (on) b.rect(x, y, 1, 1, 10, { lit: GLOW }); }
    else if (air === 'petal') b.spr('petal', x, y, { flip: on, lit: GLOW, tint: glow });
    else if (air === 'ash') b.rect(x, y, 1, 1, 5, { lit: GLOW });
    else if (air === 'leaf') b.spr('leaf', x, y, { flip: on, lit: GLOW });
    else if (air === 'snow') b.rect(x, y, m.s > 0.8 ? 2 : 1, m.s > 0.8 ? 2 : 1, 10, { lit: GLOW });
    else if (air === 'bubble') { if (m.p > 3) b.rect(x, y, m.s > 0.7 ? 2 : 1, m.s > 0.7 ? 2 : 1, 14, { lit: GLOW }); }
    else if (on || air === 'ember') b.rect(x, y, 1, 1, air === 'ember' ? (on ? 12 : 11) : 15, { lit: GLOW, tint: glow });
  }
}
export const lit = LIT;
