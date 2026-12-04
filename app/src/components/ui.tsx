import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type ViewStyle } from 'react-native';
import { colors, font, fonts, type Weight } from '../theme';
import { formatDelta, formatMoney, initials } from '../lib/money';

export function T({ weight = 400, italic, style, ...rest }: TextProps & { weight?: Weight; italic?: boolean }) {
  return <Text {...rest} style={[{ color: colors.ink }, font(weight, italic), style]} />;
}

export function Header({ right, left }: { right?: ReactNode; left?: ReactNode }) {
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        {left}
        <Text style={styles.wordmark}>Clueless</Text>
      </View>
      {right}
    </View>
  );
}

export type PillTone = 'neutral' | 'correct' | 'wrong';

export function BankPill({ bank, delta, tone = 'neutral' }: { bank: number; delta?: number; tone?: PillTone }) {
  const bg = tone === 'correct' ? colors.correct : tone === 'wrong' ? colors.warmGray : colors.card;
  const fg = tone === 'wrong' ? colors.page : colors.ink;
  const labelColor = tone === 'neutral' ? colors.warmGray : fg;
  return (
    <View style={[styles.pill, { backgroundColor: bg }]} accessibilityLabel={`Bank ${formatMoney(bank)}`}>
      <T weight={500} style={{ fontSize: 14, color: labelColor }}>Bank</T>
      <T weight={700} style={{ fontSize: 14, color: fg }}>{formatMoney(bank)}</T>
      {delta !== undefined && <T weight={600} style={{ fontSize: 14, color: fg }}>{formatDelta(delta)}</T>}
    </View>
  );
}

type ButtonProps = {
  title: ReactNode;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'link';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function Button({ title, onPress, variant = 'primary', disabled, loading, style, accessibilityLabel }: ButtonProps) {
  const v = buttonVariants[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [v.box, { opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }, style]}
    >
      {loading ? <ActivityIndicator color={v.text.color} /> : typeof title === 'string' ? <Text style={v.text}>{title}</Text> : title}
    </Pressable>
  );
}

const buttonVariants = {
  primary: StyleSheet.create({
    box: { height: 52, borderRadius: 999, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 },
    text: { ...font(700), fontSize: 16, color: colors.page },
  }),
  secondary: StyleSheet.create({
    box: { height: 44, borderRadius: 999, borderWidth: 1, borderColor: colors.ink, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
    text: { ...font(600), fontSize: 14, color: colors.ink },
  }),
  link: StyleSheet.create({
    box: { height: 44, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
    text: { ...font(600), fontSize: 14, color: colors.ink, textDecorationLine: 'underline' },
  }),
};

export function Avatar({ name, tone = 'plain', size = 30 }: { name: string; tone?: 'plain' | 'me' | 'leader'; size?: number }) {
  const bg = tone === 'me' ? colors.ink : tone === 'leader' ? colors.correct : colors.card;
  const fg = tone === 'me' ? colors.page : colors.ink;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <T weight={700} style={{ fontSize: size * 0.4, color: fg }}>{initials(name)}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 10,
    minHeight: 64,
    borderBottomWidth: 1,
    borderBottomColor: colors.rule,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  wordmark: { fontFamily: fonts.wordmark, fontSize: 22, color: colors.ink },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 },
});
