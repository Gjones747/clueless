import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useSession } from '../auth/session';
import { Avatar, Button, T } from '../components/ui';
import { useGame } from '../game/store';
import { formatMoney } from '../lib/money';
import { colors, type } from '../theme';

export default function Profile() {
  const { session, signOut } = useSession();
  const { bank, streak, pending, online } = useGame();
  const user = session?.user;
  if (!user) return null;

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.top}>
        <Avatar name={user.displayName || user.username || '?'} tone="me" size={72} />
        <T weight={800} style={{ fontSize: 24 }}>{user.displayName || user.username}</T>
        {user.username && <T style={{ color: colors.warmGray }}>@{user.username}</T>}
      </View>
      <View style={styles.stats}>
        <Stat label="Bank" value={formatMoney(bank)} />
        <Stat label="Streak" value={String(streak)} />
      </View>
      {pending > 0 && (
        <T style={styles.pending}>
          {pending} {pending === 1 ? 'answer' : 'answers'} waiting to sync{online ? '…' : ' — you’re offline.'}
        </T>
      )}
      <View style={{ marginTop: 'auto', gap: 8 }}>
        <Button
          variant="secondary"
          title="Sign out"
          onPress={async () => {
            await signOut();
            router.back();
          }}
        />
        <Button variant="link" title="Done" onPress={() => router.back()} />
      </View>
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <T style={type.label}>{label}</T>
      <T weight={800} style={{ fontSize: 24 }}>{value}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page, padding: 24 },
  top: { alignItems: 'center', gap: 8, marginTop: 24 },
  stats: { flexDirection: 'row', gap: 12, marginTop: 32 },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: 12, padding: 16, gap: 6, alignItems: 'center' },
  pending: { marginTop: 16, textAlign: 'center', color: colors.warmGray, fontSize: 14 },
});
