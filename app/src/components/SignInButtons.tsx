import { useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { router } from 'expo-router';
import { useSession } from '../auth/session';
import { SignInCancelled, signInWithApple, signInWithGoogle } from '../auth/providers';
import { isMockApi } from '../api/client';
import type { SignInResponse } from '../api/types';
import { colors, font } from '../theme';
import { GoogleIcon } from './Icons';
import { Button, T } from './ui';

// Default after sign-in: open the username picker if needed, else stay put.
export function SignInButtons({ onSignedIn }: { onSignedIn?: (needsUsername: boolean) => void }) {
  const { completeSignIn } = useSession();
  const [busy, setBusy] = useState<'apple' | 'google' | null>(null);

  const run = async (provider: 'apple' | 'google', fn: () => Promise<SignInResponse>) => {
    setBusy(provider);
    try {
      const res = await fn();
      const needsUsername = await completeSignIn(res.token, res.user, res.needsUsername);
      if (onSignedIn) onSignedIn(needsUsername);
      else if (needsUsername) router.push('/username');
    } catch (e) {
      if (!(e instanceof SignInCancelled)) {
        Alert.alert('Sign-in failed', e instanceof Error ? e.message : 'Please try again.');
      }
    } finally {
      setBusy(null);
    }
  };

  const showNativeApple = Platform.OS === 'ios' && !isMockApi;

  return (
    <View style={styles.stack}>
      {Platform.OS === 'ios' &&
        (showNativeApple ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={999}
            style={styles.apple}
            onPress={() => run('apple', signInWithApple)}
          />
        ) : (
          <Button title="Sign in with Apple" loading={busy === 'apple'} onPress={() => run('apple', signInWithApple)} />
        ))}
      <Button
        variant="secondary"
        style={styles.google}
        loading={busy === 'google'}
        onPress={() => run('google', signInWithGoogle)}
        accessibilityLabel="Sign in with Google"
        title={
          <View style={styles.googleInner}>
            <GoogleIcon />
            <T style={styles.googleText}>Sign in with Google</T>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 10, alignSelf: 'stretch' },
  apple: { height: 52 },
  google: { height: 52 },
  googleInner: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  googleText: { ...font(600), fontSize: 16, color: colors.ink },
});
