import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { borders, placesNear } from '../engine/world';
import { brief, myColor, neighbors, useUi } from '../store';
import { colors } from '../theme';
import { Cut, T } from './kit';

export const LINE_H = 146;
const PAD = 14, ROW = 17;
// A zoomed-out number line of the wall: you and the friends nearest your height, or for guests the places around you.
export function HeightLine() {
  const { bank, skin } = useUi(), pals = neighbors(bank), near = pals.length ? pals.map((f) => ({ id: f.id, label: f.name.split(' ')[0], value: f.bank, color: f.color })) : placesNear(bank).map((p) => ({ id: p.name, label: p.name.replace(/^The /, ''), value: p.at, color: p.color })), all = [bank, ...near.map((m) => m.value)], lo = Math.min(...all), span = Math.max(Math.max(...all) - lo, 1000);
  const y = (v: number) => PAD + (1 - (v - lo) / span) * (LINE_H - PAD * 2), mine = y(bank), at = useRef(new Animated.Value(mine)).current;
  useEffect(() => { Animated.timing(at, { toValue: mine, duration: 450, useNativeDriver: true }).start(); }, [mine, at]);
  const marks = [{ id: 'me', label: 'You', value: bank, color: myColor(), me: true }, ...near.map((m) => ({ ...m, me: false }))].sort((a, b) => b.value - a.value);
  // Labels are nudged apart when heights are close; the markers stay true.
  const rows = marks.map((m) => y(m.value) - ROW / 2);
  for (let i = 1; i < rows.length; i++) rows[i] = Math.max(rows[i], rows[i - 1] + ROW);
  const over = rows[rows.length - 1] + ROW - LINE_H + 5; if (over > 0) { rows[rows.length - 1] -= over; for (let i = rows.length - 2; i >= 0; i--) rows[i] = Math.min(rows[i], rows[i + 1] - ROW); }
  const zones = borders.filter((b) => b >= lo && b <= lo + span), every = Math.ceil(zones.length / 12);
  return (
    <View pointerEvents="none" accessible accessibilityLabel={`Heights nearby: ${marks.map((m) => `${m.label} ${brief(m.value)}`).join(', ')}`} style={{ width: 172, height: LINE_H }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0.3 }}><Cut color={colors.ink} /></View>
      <View style={{ position: 'absolute', left: 15, top: 6, bottom: 6, width: 2, backgroundColor: skin.turfLight, opacity: 0.55 }} />
      {zones.filter((_, i) => i % every === 0).map((b) => <View key={b} style={{ position: 'absolute', left: 12, top: y(b) - 1, width: 8, height: 2, backgroundColor: skin.turfLight, opacity: 0.55 }} />)}
      {marks.map((m, i) => (
        <View key={m.id} style={{ position: 'absolute', left: 30, right: 8, top: rows[i], height: ROW, flexDirection: 'row', justifyContent: 'space-between', opacity: m.me ? 1 : 0.85 }}>
          <T size={12} color={m.me ? colors.gold : colors.text} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[{ lineHeight: ROW, flex: 1, marginRight: 6 }, shade]}>{m.label}</T>
          <T size={12} color={m.me ? colors.gold : colors.text} style={[{ lineHeight: ROW }, shade]}>{brief(m.value)}</T>
        </View>
      ))}
      {marks.filter((m) => !m.me).map((m) => <View key={m.id} style={{ position: 'absolute', left: 12, top: y(m.value) - 4, width: 8, height: 8, backgroundColor: m.color }} />)}
      <Animated.View style={{ position: 'absolute', left: 4, top: -12, width: 24, height: 24, transform: [{ translateY: at }] }}>
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0.35 }}><Cut color={colors.gold} step={6} /></View>
        <View style={{ position: 'absolute', left: 6, top: 6, width: 12, height: 12, backgroundColor: myColor(), borderWidth: 2, borderColor: colors.gold }} />
      </Animated.View>
    </View>
  );
}
const shade = { textShadowColor: 'rgba(5,2,12,0.9)', textShadowOffset: { width: 0, height: 1.5 }, textShadowRadius: 1 };
