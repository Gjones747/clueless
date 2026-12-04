import type { TextStyle } from 'react-native';

export const colors = {
  page: '#FFFFFF',
  ink: '#121212',
  card: '#EFEFE6',
  warmGray: '#5A594E',
  correct: '#A0C35A',
  rule: '#DCDCD2',
  link: '#2B59C3',
  body: '#3A3A33',
  placeholder: '#6B6A60',
} as const;

export const fonts = {
  wordmark: 'LibreCaslonText_700Bold',
  400: 'LibreFranklin_400Regular',
  '400i': 'LibreFranklin_400Regular_Italic',
  500: 'LibreFranklin_500Medium',
  600: 'LibreFranklin_600SemiBold',
  700: 'LibreFranklin_700Bold',
  800: 'LibreFranklin_800ExtraBold',
} as const;

export type Weight = 400 | 500 | 600 | 700 | 800;

export function font(weight: Weight, italic = false): TextStyle {
  return { fontFamily: italic && weight === 400 ? fonts['400i'] : fonts[weight] };
}

export const type = {
  label: { ...font(700), fontSize: 12, letterSpacing: 1.5, textTransform: 'uppercase', color: colors.warmGray },
} satisfies Record<string, TextStyle>;
