import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type ViewStyle } from 'react-native';
import { useUi } from '../store';
import { colors, fonts, type Face } from '../theme';

export function T({ face = 'pixel', size = 16, color = colors.text, style, ...rest }: TextProps & { face?: Face; size?: number; color?: string }) {
  return <Text maxFontSizeMultiplier={1.25} {...rest} style={[{ fontFamily: fonts[face], fontSize: face === 'pixel' ? Math.round(size * 1.32) : size, lineHeight: Math.round(size * 1.32), color }, style]} />;
}
export const Dim = (p: TextProps & { size?: number }) => <T size={14} color={colors.dim} {...p} />;
export const Row = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[s.row, style]}>{children}</View>;

// A filled rectangle with its corners stepped in, like a sprite's.
export function Cut({ color, inset = 0, step = 4 }: { color: string; inset?: number; step?: number }) {
  return (
    <>
      <View pointerEvents="none" style={{ position: 'absolute', left: inset + step, right: inset + step, top: inset, bottom: inset, backgroundColor: color }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: inset, right: inset, top: inset + step, bottom: inset + step, backgroundColor: color }} />
    </>
  );
}
// A small beveled plank: a dark outline, a lit top edge and a shaded bottom edge.
export function Plank({ fill, light, dark, pressed, style, children }: { fill: string; light: string; dark: string; pressed?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  return (
    <View style={[{ justifyContent: 'center', alignItems: 'center', transform: [{ translateY: pressed ? 2 : 0 }] }, style]}>
      <Cut color={colors.ink} step={2} /><Cut color={fill} inset={2} step={2} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 4, right: 4, top: 2, height: 2, backgroundColor: pressed ? dark : light }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 4, right: 4, bottom: 2, height: 4, backgroundColor: pressed ? fill : dark }} />
      {children}
    </View>
  );
}
export function Button({ title, onPress, wood, disabled, size = 20, style }: { title: string; onPress: () => void; wood?: boolean; disabled?: boolean; size?: number; style?: StyleProp<ViewStyle> }) {
  const { skin } = useUi();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} onPress={onPress} hitSlop={4} style={{ opacity: disabled ? 0.45 : 1 }}>
      {({ pressed }) => (
        <Plank pressed={pressed} fill={wood ? skin.wood : colors.gold} light={wood ? skin.woodLight : '#FFF3CC'} dark={wood ? skin.woodDark : '#B9822F'} style={[{ minHeight: 50, paddingHorizontal: 16, paddingBottom: 3 }, style]}>
          <T size={size} color={wood ? colors.text : colors.ink} style={wood && s.shadow}>{title}</T>
        </Plank>
      )}
    </Pressable>
  );
}
// Something carved into the board: dark, with the shadow at the top.
export function Slot({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { skin } = useUi();
  return <View style={style}><Cut color={skin.wood} step={2} /><Cut color="#000000" inset={2} step={2} /><Cut color="#1B1226" inset={2} step={2} /><View pointerEvents="none" style={{ position: 'absolute', left: 4, right: 4, top: 2, height: 4, backgroundColor: '#000000' }} />{children}</View>;
}
// HUD tag, in the same dark-board style as the signs.
export function Tag({ children, fill = colors.board, style }: { children: ReactNode; fill?: string; style?: StyleProp<ViewStyle> }) {
  const { skin } = useUi();
  return <View style={[{ minHeight: 38, justifyContent: 'center', paddingHorizontal: 12 }, style]}><Cut color={colors.ink} step={2} /><Cut color={skin.wood} inset={2} step={2} /><Cut color={fill} inset={4} step={2} />{children}</View>;
}

const RAGGED = Array.from({ length: 60 }, (_, i) => { const n = Math.sin(i * 127.1) * 43758.5453; return Math.floor((n - Math.floor(n)) * 4); });
// The big sign: a wooden frame nailed around a dark board, on posts driven into this place's ground.
export function Board({ children, ground, posts }: { children: ReactNode; ground: number; posts: boolean }) {
  const { skin } = useUi();
  return (
    <View>
      {posts && [46, undefined].map((left, i) => <View key={i} style={{ position: 'absolute', left, right: left === undefined ? 46 : undefined, bottom: 0, width: 16, height: ground + 30, backgroundColor: colors.ink, paddingHorizontal: 2 }}><View style={{ flex: 1, backgroundColor: skin.wood, borderRightWidth: 4, borderRightColor: skin.woodDark }} /></View>)}
      <View style={{ marginHorizontal: 10 }}>
        <Cut color={colors.ink} /><Cut color={skin.woodDark} inset={2} /><Cut color={skin.wood} inset={2} step={6} />
        <View pointerEvents="none" style={{ position: 'absolute', left: 8, right: 8, top: 2, height: 2, backgroundColor: skin.woodLight }} />
        {[[24, 5, 46], [120, 7, 30], [230, 5, 58]].map(([left, y, width], i) => <View key={i} pointerEvents="none" style={[{ position: 'absolute', left, width, height: 2, backgroundColor: skin.woodDark, opacity: 0.7 }, i % 2 ? { bottom: y } : { top: y }]} />)}
        <Cut color={colors.ink} inset={10} step={2} /><Cut color={colors.board} inset={12} step={2} />
        {[{ left: 5, top: 5 }, { right: 5, top: 5 }, { left: 5, bottom: 5 }, { right: 5, bottom: 5 }].map((at, i) => <View key={i} pointerEvents="none" style={[{ position: 'absolute', width: 4, height: 4, backgroundColor: '#F1E6D2', borderBottomWidth: 2, borderBottomColor: '#8A7A6A' }, at]} />)}
        <View style={{ padding: 12 }}>{children}</View>
      </View>
      {posts && (
        <View style={{ height: ground, marginTop: 14, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', left: 0, right: 0, top: 6, bottom: 0, backgroundColor: skin.soil }} />
          <View style={{ flexDirection: 'row' }}>{RAGGED.map((h, i) => <View key={i} style={{ width: 8, paddingTop: h % 2 ? 0 : 2 }}><View style={{ height: 2, backgroundColor: skin.turfLight }} /><View style={{ height: 6 + h * 2, backgroundColor: skin.turf }} /><View style={{ height: 2, backgroundColor: colors.ink }} /></View>)}</View>
          {RAGGED.slice(0, 26).map((h, i) => <View key={i} style={{ position: 'absolute', left: i * 17 + h * 3, top: 24 + ((i * 7) % 5) * 5, width: 6, height: 2, backgroundColor: skin.stone }} />)}
        </View>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  shadow: { textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 0 },
});
