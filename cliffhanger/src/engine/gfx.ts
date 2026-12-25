import { AccessibilityInfo } from 'react-native';
import { GPUBufferUsage, GPUTextureUsage, type RNCanvasContext } from 'react-native-webgpu';
import { advance, ATLAS, atlas, S, textWidth, type Face } from './art';

// One game pixel is 2 points, so the art always lands on whole screen pixels.
export const PIXEL = 2;
export type RGB = [number, number, number];
export const hex = (s: string): RGB => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as RGB;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const motion = { reduced: false };
AccessibilityInfo.isReduceMotionEnabled().then((v) => { motion.reduced = v; });
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => { motion.reduced = v; });

/* ---------- Shaders ----------
   Everything is drawn at game-pixel size: sprites, then lights, then the far background, then all three are mixed.
   A last pass scales the result up to the screen. Heights in the shaders count up from the bottom, like the world. */
const COMMON = /* wgsl */ `
struct U { cam: vec2f, res: vec2f, t: f32, water: f32, flash: f32, starY: f32, mistY: f32, stars: f32, aurora: f32, fade: f32, far: vec2f, feat: vec2f, rowOff: vec4f, rowId: vec4f, skyA: vec4f, skyB: vec4f, ridge: vec4f, mist: vec4f, ambient: vec4f, glow: vec4f, screen: vec4f, pal: array<vec4f, 15> }
@group(0) @binding(0) var<uniform> u: U;
fn bayer(p: vec2f) -> f32 { let i = vec2i(p) & vec2i(3); let x = i.x ^ i.y; return (f32((x & 1) * 8 + (i.y & 1) * 4 + ((x >> 1) & 1) * 2 + ((i.y >> 1) & 1)) + .5) / 16.; }
fn up(pos: vec4f) -> vec2f { return vec2f(floor(pos.x), u.res.y - 1. - floor(pos.y)); }
fn at(p: vec2f) -> vec2i { return vec2i(i32(p.x), i32(u.res.y - 1. - p.y)); }
@vertex fn full(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = array<vec2f, 3>(vec2f(-1., -1.), vec2f(3., -1.), vec2f(-1., 3.)); return vec4f(p[i], 0., 1.); }
fn gmod(x: f32, y: f32) -> f32 { return x - y * floor(x / y); }
fn h1(n: f32) -> f32 { return fract(sin(n * 127.1) * 43758.5453); }
fn h2(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn n1(x: f32) -> f32 { let i = floor(x); var f = fract(x); f = f * f * (3. - 2. * f); return mix(h1(i), h1(i + 1.), f); }
`;
const SPRITE = /* wgsl */ `${COMMON}
@group(0) @binding(1) var atlas: texture_2d<f32>;
struct V { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) tint: vec3f, @location(2) lit: f32 }
@vertex fn vs(@location(0) p: vec2f, @location(1) uv: vec2f, @location(2) tint: vec3f, @location(3) lit: f32) -> V { return V(vec4f((p - u.cam) / u.res * 2. - 1., 0., 1.), uv, tint, lit); }
@fragment fn fs(v: V) -> @location(0) vec4f {
  let i = i32(textureLoad(atlas, vec2i(floor(v.uv)), 0).r * 255. + .5);
  if (i == 0) { discard; }
  var c = v.tint;
  if (i < 15) { c = u.pal[i].rgb; } else if (i == 16) { c = v.tint * vec3f(.55, .5, .7); } else if (i == 17) { c = min(v.tint * 1.25 + .12, vec3f(1.)); }
  return vec4f(c, v.lit);
}`;
const LAMP = /* wgsl */ `${COMMON}
struct V { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) c: vec3f }
@vertex fn vs(@location(0) p: vec2f, @location(1) q: vec2f, @location(2) c: vec3f) -> V { return V(vec4f((p - u.cam) / u.res * 2. - 1., 0., 1.), q, c); }
@fragment fn fs(v: V) -> @location(0) vec4f { var f = max(0., 1. - length(v.q)); f = f * f * (3. - 2. * f); f = floor(f * 6. + bayer(up(v.pos))) / 6.; return vec4f(v.c * f, 1.); }`;
// Sky, one landmark, and three layers of far scenery. Crossing a border dissolves one place's shapes into the next.
const FAR = /* wgsl */ `${COMMON}
fn shape(k: i32, x: f32, r: f32) -> f32 {
  if (k == 1) { return .28 + .1 * sin(x * .021 + r * 2.) + .05 * sin(x * .05 + r) + .02 * n1(x * .2); }
  if (k == 2) { let c = floor(x / 14.); return .16 + .4 * h1(c + r * 7.) + .05 * step(.7, h1(c + r)) * step(abs(fract(x / 14.) - .5), .08); }
  if (k == 3) { let f = 1. - abs(fract(x / 12.) - .5) * 2.; return .16 + .14 * n1(x * .03) + floor(f * 6.) / 6. * (.12 + .14 * h1(floor(x / 12.) + r)); }
  if (k == 4) { let f = fract(x / 30.) * 2. - 1.; return .24 + .1 * n1(x * .015) + .13 * sqrt(max(0., 1. - f * f)) * (.5 + .7 * h1(floor(x / 30.) + r)); }
  if (k == 5) { let c = floor(x / 18.); let f = fract(x / 18.); let p = .3 + .4 * h1(c + 5.); let tri = select((1. - f) / (1. - p), f / p, f < p); return .12 + tri * (.16 + .34 * h1(c + r)); }
  if (k == 10) { let c = floor(x / 92.); let f = 1. - abs(fract(x / 92.) - .5) * 2.; return .1 + floor(f * 11.) / 11. * (.2 + .3 * h1(c + r)); }
  return .3 + .2 * n1(x * .022) + .1 * n1(x * .07) + .035 * n1(x * .25);
}
// Shapes that overhang can't be a simple height, so they say which pixels they fill. Returns the height for shading, or 0.
fn hollow(k: i32, x: f32, y: f32, sp: f32, r: f32) -> f32 {
  let w = select(30., 44., k == 8); let c = floor(x / w); let f = abs(fract(x / w) - .5) * w; let ground = sp * (.12 + .04 * n1(x * .05));
  if (k == 8) { let h = sp * (.26 + .34 * h1(c + r)); let cap = 9. + 9. * h1(c + r + 4.); if (y < ground || (y <= h && f < 2.5)) { return h; } if (y > h && f < cap && y < h + sqrt(max(0., 1. - f * f / cap / cap)) * cap * .8) { return h + 14.; } return 0.; }
  let h = sp * (.36 + .16 * floor(h1(floor(c / 3.) + r) * 3.) / 2.); let hole = h - 22.;
  if (y < ground) { return h; } if (y > h || (f < 10. && y < hole + sqrt(max(0., 100. - f * f)))) { return 0.; } return h;
}
// A solid landmark color with a=1, or light to add with a=0.
fn landmark(k: i32, p: vec2f, b: f32) -> vec4f {
  var m = p - vec2f(u.res.x * .74, u.res.y * .66); var d = length(m); let glow = u.glow.rgb; let mist = u.mist.rgb; let ridge = u.ridge.rgb;
  if (k == 1) {
    if (d < 17.) { let cr = step(length(m - vec2f(-5., 4.)), 4.) + step(length(m - vec2f(6., -3.)), 3.) + step(length(m - vec2f(1., -9.)), 2.5); return vec4f(mix(vec3f(.96, .92, .86), vec3f(.78, .74, .8), min(cr, 1.)), 1.); }
    return vec4f((1. - smoothstep(17., 62., d + b * 10.)) * .16 * vec3f(1., .9, .85), 0.);
  }
  if (k == 2) { m.y += 26.; d = length(m); if (d < 27.) { return vec4f(mix(glow, vec3f(1., .97, .85), .55 + .45 * step(.5, m.y / 54. + .5 + (b - .5) * .3)), 1.); } return vec4f((1. - smoothstep(27., 120., d + b * 16.)) * .42 * glow, 0.); }
  if (k == 3) {
    let q = vec2f(m.x * .94 + m.y * .34, -m.x * .34 + m.y * .94); let e = length(q * vec2f(1., 3.4)); let ring = e > 30. && e < 46. && !(e > 37. && e < 39.);
    if (ring && (d > 21. || q.y < 0.)) { return vec4f(mix(glow, mist, step(39., e) * .5) * .85, 1.); }
    if (d < 21.) { return vec4f(mix(ridge, glow, clamp(floor((.55 + (m.y - m.x) / 46. + .12 * step(.5, fract(q.y / 9.))) * 5. + b) / 5., .1, .95)), 1.); }
    return vec4f(0.);
  }
  if (k == 4) {
    m = p - vec2f(u.res.x * .5, u.res.y * .62); d = length(m); let q = vec2f(m.x * .97 + m.y * .24, -m.x * .24 + m.y * .97); let e = length(q * vec2f(1., 4.));
    if (e > 34. && e < 84. && (d > 26. || q.y < 0.)) { var a = 1. - (e - 34.) / 50.; a *= .65 + .5 * n1(atan2(q.y * 4., q.x) * 7. + u.t * .8 + e * .12); a = floor(a * 5. + b) / 5.; if (a > .15) { return vec4f(mix(vec3f(.6, .14, .1), vec3f(1., .92, .7), a), 1.); } }
    if (d < 25.) { return vec4f(0., 0., 0., 1.); } if (d < 28.) { return vec4f(1., .9, .72, 1.); }
    return vec4f((1. - smoothstep(28., 110., d + b * 14.)) * .3 * glow, 0.);
  }
  if (k == 5) { var f = n1(p.x * .02 + u.t * .03) * n1(p.y * .017 + 9. + n1(p.x * .03) * 2.) + .5 * n1(p.x * .05 + p.y * .03) * n1(p.y * .06 + 3.); f = floor(clamp(f * 1.7 - .35, 0., 1.) * 6. + b) / 6.; return vec4f(mix(mist, glow, f) * f * .75, 0.); }
  if (k == 6) { m = p - vec2f(u.res.x * .98, u.res.y * .8); d = length(m); if (d < 86.) { var lit = clamp(.75 - (m.x + 40.) / 90. + m.y / 200., 0., 1.); let land = step(.5, n1(m.x * .05 + 4.) * .6 + n1(m.y * .07 + m.x * .02) * .5); lit = floor(lit * 5. + b) / 5.; return vec4f(mix(vec3f(.02, .03, .09), mix(vec3f(.2, .45, .8), vec3f(.35, .65, .42), land), lit), 1.); } return vec4f((1. - smoothstep(86., 104., d + b * 5.)) * .35 * vec3f(.4, .7, 1.), 0.); }
  if (k == 7) { m = p - vec2f(u.res.x * .66, u.res.y * .66); d = length(m); let an = atan2(m.y, m.x) / 6.2832; let rim = 46. + 7. * step(.5, fract(an * 14. + u.t * .04)); let spoke = abs(fract(an * 6. + u.t * .017) - .5) < .07 + 1.25 / max(d, 8.); if (d < rim && (d > 34. || (d < 13. && d > 6.) || (spoke && d > 6.))) { return vec4f(mix(ridge, glow, .16 + .1 * step(0., m.y)), 1.); } return vec4f((1. - smoothstep(20., 90., d + b * 12.)) * .16 * glow, 0.); }
  if (k == 8) { let q = p - vec2f(u.res.x * .5, u.res.y * 1.08); let a = atan2(q.x, -q.y); let ray = n1(a * 9. + u.t * .08 + 20.) * n1(a * 23. - u.t * .05 + 50.); return vec4f(floor(clamp(ray * 1.5 - .1, 0., 1.) * (1. - length(q) / (u.res.y * 1.15)) * 6. + b) / 6. * .55 * glow, 0.); }
  if (k == 9) { let s = floor(u.t * .7); let hit = step(.62, h1(s)) * step(fract(u.t * .7), .16); let x = u.res.x * (.25 + .5 * h1(s + 3.)) + (n1(p.y * .09 + s * 7.) - .5) * 46.; if (hit > 0. && abs(p.x - x) < 1.2 && p.y > u.res.y * .45) { return vec4f(1.); } return vec4f(hit * .22 * glow, 0.); }
  if (k == 10) { m = p - vec2f(u.res.x * .5, u.res.y * .64); d = length(m); if (d < 7.) { return vec4f(1.); } let a = atan2(m.y, m.x) - u.t * .8; let beam = pow(abs(cos(a)), 40.) * (1. - smoothstep(20., 230., d)); let ring = step(abs(d - gmod(u.t * 34., 150.)), 1.) * (1. - d / 150.); return vec4f(floor((beam + ring * .5 + (1. - smoothstep(7., 40., d)) * .7) * 6. + b) / 6. * .8 * glow, 0.); }
  return vec4f(0.);
}
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = up(pos); let b = bayer(p); let nx = b < u.fade; let kind = i32(select(u.far.x, u.far.y, nx)); let mark = i32(select(u.feat.x, u.feat.y, nx));
  let skyA = u.skyA.rgb; let skyB = u.skyB.rgb; let mist = u.mist.rgb;
  var g = clamp(p.y / u.res.y, 0., 1.); g = floor(g * 14. + b) / 14.; var c = mix(skyB, skyA, g);
  let sp2 = p + vec2f(0., u.starY); let cell = floor(sp2 / 9.); let s = h2(cell); let spot = floor(vec2f(h2(cell + 3.), h2(cell + 7.)) * 8.); let inCell = floor(sp2 - cell * 9.);
  if (s > .82 && u.stars > 0. && all(inCell == spot)) { c += u.stars * (.35 + .65 * step(.4, fract(s * 17. + u.t * .35))) * vec3f(.8, .85, 1.); }
  if (u.aurora > 0.) { let w = p.y - u.res.y * .55 - sin(p.x * .03 + u.t * .2) * 22. - n1(p.x * .06 + u.t * .1) * 26.; let a = smoothstep(0., 4., w) * (1. - smoothstep(4., 85., w)) * (.55 + .45 * n1(p.x * .35 + u.t * .4)); c += u.aurora * floor(a * 5. + b) / 5. * mix(vec3f(.12, .5, .42), vec3f(.45, .18, .5), clamp(w / 85., 0., 1.)); }
  let lm = landmark(mark, p, b); var solid = lm.a > .5; if (!solid) { c += lm.rgb; }
  if (kind != 6) { for (var i = 0; i < 3; i++) {
    let k = f32(i); let sp = 210. - k * 25.; let y = p.y + u.rowOff[i]; let row = floor(y / sp); let h = y - row * sp; let id = u.rowId[i] + row; let x = p.x + k * 71. + gmod(id * 137., 900.);
    var top = 0.; if (kind == 8 || kind == 9) { top = hollow(kind, x, h, sp - k * 20., gmod(id, 97.)); } else { top = sp * shape(kind, x, gmod(id, 97.)) - k * 14.; }
    let rc = mix(mix(skyB, mist, .45), u.ridge.rgb, .35 + k * .3);
    if (h < top) {
      solid = false; let f = floor(h / top * 7. + b) / 7.; c = mix(c, mix(mist, rc, f), smoothstep(0., .5, h / top) * (.75 + .1 * k));
      // Windows light up across a city.
      if (kind == 2 && h < top - 5. && f > .3) { let bx = gmod(x, 14.); if (gmod(floor(bx), 4.) == 2. && gmod(floor(h), 6.) < 3. && h2(vec2f(floor(bx / 3.5), floor(h / 6.)) + floor(x / 14.) * 3. + id) > .66) { c = mix(c, u.glow.rgb, .4 + .2 * k); } }
    }
    // Caverns close in from above as well.
    if (kind == 7 && i > 0) { let dn = sp - h; let hang = sp * (.1 + .28 * n1(x * .05 + 40.) * n1(x * .13 + 7.) * 1.6); if (dn < hang) { solid = false; c = mix(c, rc, .8 * smoothstep(0., .3, 1. - dn / hang) + .1); } }
  } }
  if (solid) { c = lm.rgb; }
  let my = p.y + u.mistY; let wisp = n1(p.x * .018 + u.t * .05 + floor(my / 6.) * .37) * n1(my * .03 + u.t * .03);
  // Alpha carries the drifting mist, which also passes in front of the rock.
  return vec4f(c, floor(clamp(wisp - .3, 0., 1.) * 5. + b) / 5. * .5);
}`;
const MIX = /* wgsl */ `${COMMON}
@group(0) @binding(1) var scene: texture_2d<f32>; @group(0) @binding(2) var light: texture_2d<f32>; @group(0) @binding(3) var far: texture_2d<f32>;
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = up(pos); var q = p; let b = bayer(p); let mist = u.mist.rgb;
  let surf = u.water + sin(p.x * .16 + u.t * 1.7) * 1.2 + sin(p.x * .07 - u.t) * 1.2; let under = p.y < surf;
  var s = textureLoad(scene, at(p), 0);
  // Water ripples everything except lit signs, which have to stay readable.
  if (under && (s.a < .4 || s.a > .7)) { q.x = clamp(q.x + floor(sin(p.y * .13 + u.t * 2.) * 1.4 + .5), 0., u.res.x - 1.); let w = textureLoad(scene, at(q), 0); if (w.a < .4 || w.a > .7) { s = w; } }
  let l = textureLoad(light, at(q), 0).rgb; let glow = max(l - u.ambient.rgb, vec3f(0.)); let f = textureLoad(far, at(q), 0); var c: vec3f;
  if (s.a < .1) { c = f.rgb + glow * .2; }
  else if (s.a < .4) { c = mix(f.rgb * .75 + mist * .12, s.rgb * l * 1.3, .72) + glow * .12; }
  else if (s.a < .7) { c = s.rgb; }
  else { c = s.rgb * min(l * 1.5, vec3f(1.7)); }
  if (s.a < .4 || s.a > .7) { c = mix(c, mist, f.a); }
  if (under) {
    let depth = clamp((surf - p.y) / 150., 0., 1.); var amount = .38 + .3 * depth; if (s.a > .7) { amount = .16 + .1 * depth; } else if (s.a > .4) { amount = .06 + .02 * depth; }
    c = mix(c, mix(vec3f(.05, .24, .33), mist, .6), amount);
    let ray = step(.72, fract((p.x + p.y * .5) / 46. + sin(u.t * .15) * .3)) * (1. - depth); c += ray * .05 * vec3f(.5, .9, .9);
    if (surf - p.y < 1.5) { c = vec3f(.72, .95, .95); }
  }
  let v = p / u.res - .5; c *= 1. - floor(dot(v, v) * 1.1 * 8. + b) / 8. * .55;
  return vec4f(mix(c, vec3f(1.), u.flash), 1.);
}`;
const BLIT = /* wgsl */ `${COMMON}
@group(0) @binding(1) var img: texture_2d<f32>;
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f { let p = floor(vec2f(pos.x, u.screen.y - pos.y) / u.screen.z); return vec4f(textureLoad(img, at(min(p, u.res - 1.)), 0).rgb, 1.); }`;

export type Look = { pal: number[]; skyA: RGB; skyB: RGB; ridge: RGB; mist: RGB; ambient: RGB; stars: number; aurora: number; glow: RGB; far: [number, number]; feat: [number, number]; fade: number };
export type Scene = { rebuild(): void; update(dt: number, t: number): void; tiles(b: Batch): boolean; draw(b: Batch, t: number): void; lights(add: AddLight, t: number): void; look(): Look; flash: number; waterY: number };
type AddLight = (x: number, y: number, r: number, c: RGB, power?: number) => void;

/* ---------- Sprite batch: world pixels, y up ---------- */
export const LIT = 1, GLOW = 0.5, BACK = 0.25;
const WHITE: RGB = [1, 1, 1], STRIDE = 8, MAX = 3600;
export class Batch {
  data = new Float32Array(MAX * 4 * STRIDE); n = 0;
  reset() { this.n = 0; }
  private quad(x: number, y: number, w: number, h: number, u0: number, v0: number, u1: number, v1: number, t: RGB, lit: number) {
    if (this.n >= MAX) return;
    const d = this.data; let i = this.n++ * 4 * STRIDE;
    for (let k = 0; k < 4; k++) { const r = k & 1, top = k >> 1; d[i++] = x + (r ? w : 0); d[i++] = y - view.base + (top ? h : 0); d[i++] = r ? u1 : u0; d[i++] = top ? v0 : v1; d[i++] = t[0]; d[i++] = t[1]; d[i++] = t[2]; d[i++] = lit; }
  }
  // Placed by its bottom center.
  spr(name: string, x: number, y: number, o: { tint?: RGB; lit?: number; flip?: boolean; upside?: boolean } = {}) {
    const s = S[name], l = Math.round(x - s.w / 2), a = o.flip ? s.x + s.w : s.x, b = o.flip ? s.x : s.x + s.w, v0 = o.upside ? s.y + s.h : s.y, v1 = o.upside ? s.y : s.y + s.h;
    this.quad(l, Math.round(y), s.w, s.h, a, v0, b, v1, o.tint ?? WHITE, o.lit ?? LIT);
  }
  // Placed by its top left corner.
  tile(name: string, x: number, y: number, lit = LIT) { const s = S[name]; this.quad(x, y - s.h, s.w, s.h, s.x, s.y, s.x + s.w, s.y + s.h, WHITE, lit); }
  rect(x: number, y: number, w: number, h: number, index: number, o: { tint?: RGB; lit?: number } = {}) { const s = S['p' + index]; this.quad(Math.round(x), Math.round(y), w, h, s.x, s.y, s.x + 1, s.y + 1, o.tint ?? WHITE, o.lit ?? LIT); }
  text(str: string, x: number, y: number, tint: RGB, face: Face = 's', shadow = true) {
    const big = face === 'b';
    const w = textWidth(str, face);
    for (const pass of shadow ? [1, 0] : [0]) { let at = Math.round(x - w / 2); for (const c of str) { const s = S[face + c]; if (s) this.quad(at + (pass && big ? 1 : 0), Math.round(y) - pass, s.w, s.h, s.x, s.y, s.x + s.w, s.y + s.h, pass ? [0.05, 0.04, 0.1] : tint, GLOW); at += advance(c, face); } }
  }
}

/* ---------- Tweens ---------- */
type Tween = { t: number; dur: number; fn: (v: number, p: number) => void; e: (t: number) => number; done: () => void };
let tweens: Tween[] = [];
export const ease = { line: (t: number) => t, in: (t: number) => t * t, out: (t: number) => 1 - (1 - t) ** 3, io: (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2) };
export const anim = (dur: number, fn: Tween['fn'], e = ease.io) => new Promise<void>((done) => { tweens.push({ t: 0, dur, fn, e, done }); });
export const wait = (s: number) => anim(s, () => {});
export const clearTweens = () => { tweens = []; };
let frozen = 0, shaking = 0;
// A few held frames give hits their weight.
export const freeze = (s: number) => { frozen = motion.reduced ? 0 : s; };
export const shake = (s: number) => { shaking = motion.reduced ? 0 : Math.max(shaking, s); };

/* ---------- Screen ---------- */
export const view = { w: 201, h: 437, top: 56, bottom: 90, camY: 0, base: 0 };
// Heights run to tens of millions of pixels, past what a GPU float can hold, so everything is sent relative to `view.base`.
export const cost = { js: 0, gpu: 0, frames: 0, gap: 16 };
let raf = 0, last = 0, clock = 0, session = 0;
export const stop = () => { session++; cancelAnimationFrame(raf); };

export async function start(context: RNCanvasContext, width: number, height: number, scene: Scene) {
  stop(); const mine = session;
  view.w = Math.ceil(width / PIXEL); view.h = Math.ceil(height / PIXEL);
  const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), format = navigator.gpu.getPreferredCanvasFormat();
  if (mine !== session) return device.destroy();
  device.addEventListener('uncapturederror', (e) => console.error('gpu', (e as GPUUncapturedErrorEvent).error.message));
  const canvas = context.canvas as unknown as { width: number; height: number; clientWidth: number; clientHeight: number };
  // Whole screen pixels per game pixel, whatever the phone's density.
  const density = Math.max(1, Math.round((canvas.width / canvas.clientWidth) || 3)); canvas.width = canvas.clientWidth * density; canvas.height = canvas.clientHeight * density;
  context.configure({ device, format, alphaMode: 'opaque' });

  const uniforms = device.createBuffer({ size: 28 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), U = new Float32Array(28 * 4);
  const target = () => device.createTexture({ size: [view.w, view.h], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }).createView();
  const sceneT = target(), lightT = target(), farT = target(), mixT = target();
  const atlasTex = device.createTexture({ size: [ATLAS, ATLAS], format: 'r8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  device.queue.writeTexture({ texture: atlasTex }, atlas, { bytesPerRow: ATLAS }, [ATLAS, ATLAS]);

  const vertex = (sizes: number[]): GPUVertexBufferLayout => { let offset = 0; const attributes = sizes.map((n, shaderLocation) => { const a = { shaderLocation, offset, format: (n === 1 ? 'float32' : `float32x${n}`) as GPUVertexFormat }; offset += n * 4; return a; }); return { arrayStride: offset, attributes }; };
  const pipeline = (code: string, out: GPUTextureFormat, buffers?: GPUVertexBufferLayout, blend?: GPUBlendState) => { const module = device.createShaderModule({ code }); return device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: buffers ? 'vs' : 'full', buffers: buffers ? [buffers] : [] }, fragment: { module, entryPoint: 'fs', targets: [{ format: out, blend }] }, primitive: { topology: 'triangle-list' } }); };
  const add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };
  const spriteP = pipeline(SPRITE, 'rgba8unorm', vertex([2, 2, 3, 1])), lampP = pipeline(LAMP, 'rgba8unorm', vertex([2, 2, 3]), { color: add, alpha: add }), farP = pipeline(FAR, 'rgba8unorm'), mixP = pipeline(MIX, 'rgba8unorm'), blitP = pipeline(BLIT, format);
  const bind = (p: GPURenderPipeline, ...views: GPUTextureView[]) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: uniforms } }, ...views.map((resource, i) => ({ binding: i + 1, resource }))] });
  const spriteB = bind(spriteP, atlasTex.createView()), lampB = bind(lampP), farB = bind(farP), mixB = bind(mixP, sceneT, lightT, farT), blitB = bind(blitP, mixT);

  const LIGHTS = 64, buffer = (size: number, usage: number) => device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
  const index = new Uint16Array(MAX * 6); for (let i = 0; i < MAX; i++) index.set([0, 1, 2, 2, 1, 3].map((k) => k + i * 4), i * 6);
  const indexB = buffer(index.byteLength, GPUBufferUsage.INDEX), tileB = buffer(MAX * 4 * STRIDE * 4, GPUBufferUsage.VERTEX), dynB = buffer(MAX * 4 * STRIDE * 4, GPUBufferUsage.VERTEX), lightB = buffer(LIGHTS * 4 * 7 * 4, GPUBufferUsage.VERTEX);
  device.queue.writeBuffer(indexB, 0, index);
  const tiles = new Batch(), dyn = new Batch(), lightData = new Float32Array(LIGHTS * 4 * 7);
  const upload = (to: GPUBuffer, data: Float32Array, floats: number) => { if (floats) device.queue.writeBuffer(to, 0, data.buffer as ArrayBuffer, 0, floats * 4); };
  const wrapped = (v: number, m: number) => ((v % m) + m) % m;
  scene.rebuild();

  const frame = (ms: number) => {
    if (mine !== session) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, last ? (ms - last) / 1000 : 0.016), t0 = performance.now(); if (last) cost.gap += (ms - last - cost.gap) * 0.05; last = ms; clock += dt;
    if (frozen > 0) frozen -= dt;
    else {
      const cur = tweens; tweens = [];
      for (const w of cur) { w.t += dt; const p = Math.min(1, w.t / w.dur); w.fn(w.e(p), p); if (p < 1) tweens.push(w); else w.done(); }
      scene.update(dt, clock);
    }
    shaking = Math.max(0, shaking - dt);
    const L = scene.look(), jolt = () => (shaking > 0 ? Math.round(rand(-2, 2) * Math.min(1, shaking * 5)) : 0), cx = jolt(), cy = Math.round(view.camY) + jolt();
    if (scene.tiles(tiles)) upload(tileB, tiles.data, tiles.n * 4 * STRIDE);
    dyn.reset(); scene.draw(dyn, clock); upload(dynB, dyn.data, dyn.n * 4 * STRIDE);
    let ln = 0;
    scene.lights((x, y, r, c, power = 1) => { if (ln >= LIGHTS || y + r < cy || y - r > cy + view.h) return; let i = ln++ * 28; for (let k = 0; k < 4; k++) { const qx = k & 1 ? 1 : -1, qy = k >> 1 ? 1 : -1; lightData.set([Math.round(x) + qx * r, Math.round(y) - view.base + qy * r, qx, qy, c[0] * power, c[1] * power, c[2] * power], i); i += 7; } }, clock);
    upload(lightB, lightData, ln * 28);

    // Each far layer's scroll is split into a row number and a small remainder, so it stays exact at any height.
    const rows = [0, 1, 2].map((i) => { const sp = 210 - i * 25, y = cy * (0.05 + i * 0.06) + i * 60, n = Math.floor(y / sp); return [y - n * sp, wrapped(n, 9700)]; });
    U.set([cx, cy - view.base, view.w, view.h, clock % 1000, clamp(scene.waterY - cy, -1e6, 1e6), motion.reduced ? 0 : scene.flash, wrapped(Math.floor(cy * 0.02), 9000), wrapped(cy * 0.5, 6000), L.stars, L.aurora, L.fade, ...L.far, ...L.feat, rows[0][0], rows[1][0], rows[2][0], 0, rows[0][1], rows[1][1], rows[2][1], 0]);
    [L.skyA, L.skyB, L.ridge, L.mist, L.ambient, L.glow, [canvas.width, canvas.height, density * PIXEL]].forEach((v, i) => U.set(v, 24 + i * 4));
    for (let i = 0; i < 15; i++) for (let k = 0; k < 3; k++) U[52 + i * 4 + k] = L.pal[i * 3 + k];
    device.queue.writeBuffer(uniforms, 0, U);

    const enc = device.createCommandEncoder();
    const pass = (v: GPUTextureView, clear: number[], go: (p: GPURenderPassEncoder) => void) => { const p = enc.beginRenderPass({ colorAttachments: [{ view: v, clearValue: clear, loadOp: 'clear', storeOp: 'store' }] }); go(p); p.end(); };
    const quads = (p: GPURenderPassEncoder, b: GPUBuffer, n: number) => { if (n) { p.setVertexBuffer(0, b); p.drawIndexed(n * 6); } };
    const cover = (v: GPUTextureView, pipe: GPURenderPipeline, group: GPUBindGroup) => pass(v, [0, 0, 0, 1], (p) => { p.setPipeline(pipe); p.setBindGroup(0, group); p.draw(3); });
    pass(sceneT, [0, 0, 0, 0], (p) => { p.setPipeline(spriteP); p.setBindGroup(0, spriteB); p.setIndexBuffer(indexB, 'uint16'); quads(p, tileB, tiles.n); quads(p, dynB, dyn.n); });
    pass(lightT, [...L.ambient, 1], (p) => { p.setPipeline(lampP); p.setBindGroup(0, lampB); p.setIndexBuffer(indexB, 'uint16'); quads(p, lightB, ln); });
    cover(farT, farP, farB); cover(mixT, mixP, mixB); cover(context.getCurrentTexture().createView(), blitP, blitB);
    device.queue.submit([enc.finish()]);
    context.present();
    // Development only: how long until the GPU has really finished this frame.
    if (__DEV__ && cost.frames % 10 === 0) void device.queue.onSubmittedWorkDone().then(() => { cost.gpu += (performance.now() - t0 - cost.gpu) * 0.2; });
    cost.frames++; cost.js += (performance.now() - t0 - cost.js) * 0.05;
  };
  raf = requestAnimationFrame(frame);
}
