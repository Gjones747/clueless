import { memo } from 'react';
import { View } from 'react-native';
import { ATLAS, atlas, S } from '../engine/art';

const mixHex = (hex: string, to: number, k: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + to * k).toString(16).padStart(2, '0')).join('');
const FIXED: Record<number, string> = { 1: '#0A0612', 10: '#F8F4FF', 11: '#F0703A', 12: '#FFD86A', 13: '#7FD0FF', 14: '#C8ECFF' };
type Run = { x: number; y: number; w: number; c: number };
const cache = new Map<string, Run[]>();
function runs(name: string) {
  let out = cache.get(name); if (out) return out;
  const s = S[name]; out = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; ) { const c = atlas[(s.y + y) * ATLAS + s.x + x]; let w = 1; while (x + w < s.w && atlas[(s.y + y) * ATLAS + s.x + x + w] === c) w++; if (c) out.push({ x, y, w, c }); x += w; }
  cache.set(name, out);
  return out;
}
// Draws one of the game's own sprites in the interface.
export const Sprite = memo(function Sprite({ name, tint = '#ffffff', px = 3 }: { name: string; tint?: string; px?: number }) {
  const s = S[name], color = (c: number) => FIXED[c] ?? (c === 16 ? mixHex(tint, 20, 0.42) : c === 17 ? mixHex(tint, 255, 0.35) : tint);
  return <View style={{ width: s.w * px, height: s.h * px }}>{runs(name).map((r, i) => <View key={i} style={{ position: 'absolute', left: r.x * px, top: r.y * px, width: r.w * px + 0.2, height: px + 0.2, backgroundColor: color(r.c) }} />)}</View>;
});
// A climber with its hook on, as it stands in the world.
export const Climber = memo(function Climber({ body, color, hook = '#F6EEFB', px = 3 }: { body: string; color: string; hook?: string; px?: number }) {
  return <View style={{ alignItems: 'center' }}><View style={{ marginBottom: -2 * px }}><Sprite name="hook" tint={hook} px={px} /></View><Sprite name={`${body}:dot`} tint={color} px={px} /></View>;
});
