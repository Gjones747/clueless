import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ApiError } from '../api/client';
import { useSession } from '../auth/session';
import { Button, T } from '../components/ui';
import { colors, font } from '../theme';

const USERNAME = /^[A-Za-z0-9_]{3,20}$/;

export default function Username() {
  const { setUsername, signOut } = useSession();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const valid = USERNAME.test(name.trim());

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await setUsername(name.trim());
      router.dismissAll();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'username_taken') setError('That username is taken.');
      else if (e instanceof ApiError && e.code === 'invalid_username') setError(e.message);
      else setError('Something went wrong. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const cancel = async () => {
    await signOut();
    router.dismissAll();
  };

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.body} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ gap: 8 }}>
          <T weight={800} style={styles.title}>Pick a username</T>
          <T style={styles.subtitle}>Friends find you by it. 3–20 letters, numbers or underscores.</T>
        </View>
        <TextInput
          value={name}
          onChangeText={(s) => {
            setName(s);
            setError(null);
          }}
          placeholder="username"
          placeholderTextColor={colors.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus
          maxLength={20}
          returnKeyType="done"
          onSubmitEditing={() => valid && save()}
          accessibilityLabel="Username"
          style={styles.input}
        />
        {error && <T weight={600} style={styles.error}>{error}</T>}
        <Button title="Continue" disabled={!valid} loading={saving} onPress={save} />
        <Button variant="link" title="Cancel and keep playing as a guest" onPress={cancel} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  body: { flex: 1, padding: 24, paddingTop: 48, gap: 16 },
  title: { fontSize: 26 },
  subtitle: { fontSize: 15, lineHeight: 22, color: colors.warmGray },
  input: { ...font(400), fontSize: 18, paddingVertical: 14, paddingHorizontal: 16, borderWidth: 2, borderColor: colors.ink, borderRadius: 10, color: colors.ink },
  error: { fontSize: 14, color: colors.ink },
});
