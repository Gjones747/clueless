// Everything you can wear, and what earns it: streaks of right answers, your highest bank, or days played in a row.
export type Stats = { best: number; top: number; bestDays: number };
export type Need = { streak?: number; height?: number; days?: number };
export type Slot = 'body' | 'color' | 'hook' | 'scarf';
export type Item = { id: string; name: string; need?: Need; hex?: string };
export type Look = Record<Slot, string>;

export const WARDROBE: Record<Slot, Item[]> = {
  body: [
    { id: 'dot', name: 'Dot' }, { id: 'comma', name: 'Comma', need: { streak: 3 } }, { id: 'block', name: 'Block', need: { height: 3_300 } }, { id: 'caret', name: 'Caret', need: { days: 3 } },
    { id: 'star', name: 'Asterisk', need: { streak: 10 } }, { id: 'gem', name: 'Gem', need: { height: 34_000 } }, { id: 'cat', name: 'Cat', need: { days: 7 } }, { id: 'robot', name: 'Robot', need: { height: 49_500 } }, { id: 'crown', name: 'Champ', need: { streak: 25 } },
  ],
  color: [
    { id: 'lime', name: 'Lime', hex: '#a0c35a' }, { id: 'sky', name: 'Sky', hex: '#5cb4e8' }, { id: 'coral', name: 'Coral', hex: '#f0785c' }, { id: 'rose', name: 'Rose', hex: '#f08cb4', need: { streak: 2 } }, { id: 'amber', name: 'Amber', hex: '#f0b43c', need: { height: 1_500 } },
    { id: 'violet', name: 'Violet', hex: '#a478e0', need: { days: 2 } }, { id: 'mint', name: 'Mint', hex: '#6ce0b8', need: { height: 7_700 } }, { id: 'bone', name: 'Bone', hex: '#f0e8d8', need: { streak: 7 } }, { id: 'night', name: 'Midnight', hex: '#4c5cb8', need: { height: 22_000 } }, { id: 'gold', name: 'Gold', hex: '#ffd24c', need: { height: 101_000 } }, { id: 'prism', name: 'Prism', hex: '#ff8cf0', need: { days: 30 } },
  ],
  hook: [
    { id: 'chalk', name: 'Chalk', hex: '#f6eefb' }, { id: 'copper', name: 'Copper', hex: '#e08c54', need: { height: 5_300 } }, { id: 'ember', name: 'Ember', hex: '#ff6c30', need: { height: 10_500 } }, { id: 'gold', name: 'Gold', hex: '#ffd86a', need: { streak: 15 } },
    { id: 'ice', name: 'Ice', hex: '#8ce4ff', need: { height: 27_500 } }, { id: 'venom', name: 'Venom', hex: '#b4ff4c', need: { days: 5 } }, { id: 'star', name: 'Starlight', hex: '#ffa8f8', need: { height: 320_000 } }, { id: 'prism', name: 'Prism', hex: '#ff8cf0', need: { streak: 50 } },
  ],
  scarf: [
    { id: 'streak', name: 'Streak', hex: '#e8e2f4' }, { id: 'none', name: 'None' }, { id: 'red', name: 'Red', hex: '#e8483c', need: { streak: 5 } }, { id: 'leaf', name: 'Leaf', hex: '#6cc04c', need: { height: 2_500 } }, { id: 'royal', name: 'Royal', hex: '#7c5cf0', need: { days: 4 } },
    { id: 'flame', name: 'Flame', hex: '#ff8c2c', need: { streak: 12 } }, { id: 'frost', name: 'Frost', hex: '#a8ecff', need: { height: 24_000 } }, { id: 'aurora', name: 'Aurora', hex: '#5cf0b8', need: { height: 197_000 } }, { id: 'prism', name: 'Prism', hex: '#ff8cf0', need: { days: 14 } },
  ],
};
export const PLAIN: Look = { body: 'dot', color: 'lime', hook: 'chalk', scarf: 'streak' };
export const SLOTS: [Slot, string][] = [['body', 'Climber'], ['color', 'Color'], ['hook', 'Hook'], ['scarf', 'Scarf']];
export const itemOf = (slot: Slot, id: string) => WARDROBE[slot].find((i) => i.id === id) ?? WARDROBE[slot][0];

const have = (n: Need, s: Stats) => (n.streak ? [s.best, n.streak] : n.height ? [s.top, n.height] : [s.bestDays, n.days!]);
export const isOpen = (i: Item, s: Stats) => { if (!i.need) return true; const [a, b] = have(i.need, s); return a >= b; };
export const progress = (i: Item, s: Stats) => { if (!i.need) return 1; const [a, b] = have(i.need, s); return Math.max(0, Math.min(1, a / b)); };
export const needText = (n: Need) => (n.streak ? `${n.streak} in a row` : n.height ? `Reach $${n.height.toLocaleString('en-US')}` : `Play ${n.days} days in a row`);
export const openedSince = (before: Stats, now: Stats) => (Object.values(WARDROBE).flat()).filter((i) => i.need && !isOpen(i, before) && isOpen(i, now));

/* ---------- Days played in a row ---------- */
export const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
export function nextDays(last: string, days: number, now: Date) {
  const today = dayKey(now), y = new Date(now); y.setDate(y.getDate() - 1);
  return last === today ? { last, days } : { last: today, days: last === dayKey(y) ? days + 1 : 1 };
}
