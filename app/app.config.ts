import type { ExpoConfig } from 'expo/config';

const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

// Google's iOS URL scheme is the client ID reversed.
const googleUrlScheme = googleIosClientId?.split('.').reverse().join('.');

const config: ExpoConfig = {
  name: 'Clueless',
  slug: 'clueless',
  scheme: 'clueless',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    bundleIdentifier: 'sh.gavn.clueless',
    icon: {
      light: './assets/icon.png',
      dark: './assets/icon-dark.png',
      tinted: './assets/icon-tinted.png',
    },
    supportsTablet: false,
    usesAppleSignIn: true,
  },
  android: {
    package: 'sh.gavn.clueless',
    adaptiveIcon: {
      backgroundColor: '#EFEFE6',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
  },
  plugins: [
    'expo-router',
    'expo-sqlite',
    'expo-secure-store',
    'expo-apple-authentication',
    'expo-font',
    'expo-web-browser',
    ['expo-splash-screen', { image: './assets/splash-icon.png', backgroundColor: '#FFFFFF', imageWidth: 160 }],
    ...(googleUrlScheme
      ? [['@react-native-google-signin/google-signin', { iosUrlScheme: googleUrlScheme }] as [string, object]]
      : []),
  ],
  experiments: { typedRoutes: true },
};

export default config;
