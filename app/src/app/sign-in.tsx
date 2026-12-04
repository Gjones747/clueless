import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { SignInButtons } from '../components/SignInButtons';
import { Button, T } from '../components/ui';
import { useGame } from '../game/store';
import { formatMoney } from '../lib/money';
import { colors, fonts } from '../theme';

export default function SignIn() {
  const { bank } = useGame();
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.body}>
        <T style={styles.wordmark}>Clueless</T>
        <T weight={800} style={styles.title}>Save your progress</T>
        <T style={styles.subtitle}>Sign up to save your progress and compete with friends.</T>
        <SignInButtons onSignedIn={(needsUsername) => (needsUsername ? router.replace('/username') : router.back())} />
        {bank !== 0 && (
          <T style={styles.note}>Your guest bank of {formatMoney(bank)} stays on this device; your account starts fresh.</T>
        )}
      </View>
      <Button variant="link" title="Not now" onPress={() => router.back()} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page, padding: 24 },
  body: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16 },
  wordmark: { fontFamily: fonts.wordmark, fontSize: 30 },
  title: { fontSize: 26, textAlign: 'center' },
  subtitle: { fontSize: 16, lineHeight: 23, textAlign: 'center', color: colors.warmGray, marginBottom: 8 },
  note: { fontSize: 13, lineHeight: 19, textAlign: 'center', color: colors.warmGray, marginTop: 4 },
});
