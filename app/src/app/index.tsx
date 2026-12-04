import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { api } from '../api/client';
import type { LeaderboardEntry } from '../api/types';
import { useIsSignedIn, useSession } from '../auth/session';
import { FlameIcon, PersonIcon, PlayIcon } from '../components/Icons';
import { SignInButtons } from '../components/SignInButtons';
import { Avatar, Button, Header, T } from '../components/ui';
import { game, useGame } from '../game/store';
import { formatMoney, initials } from '../lib/money';
import { colors, type } from '../theme';

export default function Home() {
  const { session } = useSession();
  const signedIn = useIsSignedIn();
  const { bank, streak } = useGame();
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!signedIn || !session) return;
    await game.refreshProfile();
    try {
      setEntries((await api.leaderboard(session.token, 'all')).entries);
    } catch (e) {
      console.warn('leaderboard:', e instanceof Error ? e.message : e);
    }
  }, [signedIn, session]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const name = session?.user.displayName || session?.user.username || '';

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <Header
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Profile"
            onPress={() => router.push(signedIn ? '/profile' : '/sign-in')}
            style={styles.profile}
          >
            {signedIn ? <T weight={700} style={{ fontSize: 15 }}>{initials(name)}</T> : <PersonIcon />}
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={styles.main}
        refreshControl={signedIn ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined}
      >
        <View style={styles.bankBlock}>
          <T style={type.label}>Your bank</T>
          <T weight={800} style={styles.bank} adjustsFontSizeToFit numberOfLines={1}>{formatMoney(bank)}</T>
          <View style={styles.streak}>
            <FlameIcon />
            <T weight={600} style={{ fontSize: 14 }}>{streak} in a row</T>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Play"
          onPress={() => router.push('/play')}
          style={({ pressed }) => [styles.play, pressed && { opacity: 0.8 }]}
        >
          <PlayIcon />
          <T weight={800} style={styles.playText}>Play</T>
        </Pressable>

        {signedIn ? <Leaderboard entries={entries} /> : <GuestCard />}
      </ScrollView>
    </SafeAreaView>
  );
}

const COLS = { rank: 24, streak: 64, bank: 88 };

function Leaderboard({ entries }: { entries: LeaderboardEntry[] | null }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.boardTitle}>
        <T weight={800} style={{ fontSize: 18 }}>Friends</T>
        <T weight={600} style={{ fontSize: 12, color: colors.warmGray }}>All time</T>
      </View>
      <View style={[styles.row, { paddingVertical: 0 }]}>
        <T style={[styles.colHead, { width: COLS.rank }]}>#</T>
        <T style={[styles.colHead, { flex: 1 }]}>Player</T>
        <T style={[styles.colHead, styles.right, { width: COLS.streak }]}>Streak</T>
        <T style={[styles.colHead, styles.right, { width: COLS.bank }]}>Bank</T>
      </View>
      <View style={styles.board}>
        {entries === null ? (
          <T style={styles.boardEmpty}>Loading…</T>
        ) : (
          entries.map((e, i) => (
            <View
              key={e.userId}
              style={[styles.row, i < entries.length - 1 && styles.rowRule, e.isMe && { backgroundColor: colors.card }]}
            >
              <T weight={800} style={{ width: COLS.rank }}>{i + 1}</T>
              <View style={styles.player}>
                <Avatar name={e.displayName || e.username || '?'} tone={e.isMe ? 'me' : i === 0 ? 'leader' : 'plain'} />
                <T weight={e.isMe ? 700 : 600} numberOfLines={1} style={{ flexShrink: 1 }}>
                  {e.isMe ? 'You' : e.displayName || e.username}
                </T>
              </View>
              <T weight={600} style={[styles.right, { width: COLS.streak, fontSize: 14 }]}>{e.streak}</T>
              <T weight={700} style={[styles.right, { width: COLS.bank }]}>{formatMoney(e.bank)}</T>
            </View>
          ))
        )}
      </View>
      {entries?.length === 1 && <T style={styles.boardEmpty}>Add friends to see how you stack up.</T>}
      <Button variant="link" title="+ Add friends" onPress={() => Alert.alert('Coming soon', 'Friends arrive in a later build.')} />
    </View>
  );
}

function GuestCard() {
  return (
    <View style={styles.guestCard}>
      <T weight={700} style={styles.guestTitle}>Sign up to save your progress and compete with friends</T>
      <SignInButtons />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  profile: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  main: { padding: 20, paddingTop: 24, gap: 24 },
  bankBlock: { alignItems: 'center', gap: 6 },
  bank: { fontSize: 52, lineHeight: 58, letterSpacing: -1 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, backgroundColor: colors.card, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 },
  play: { height: 76, borderRadius: 999, backgroundColor: colors.ink, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  playText: { fontSize: 26, letterSpacing: 0.5, color: colors.page },
  boardTitle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  colHead: { ...type.label, fontSize: 11, letterSpacing: 1 },
  right: { textAlign: 'right' },
  board: { borderWidth: 1, borderColor: colors.rule, borderRadius: 12, overflow: 'hidden' },
  boardEmpty: { padding: 12, textAlign: 'center', color: colors.warmGray, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 },
  rowRule: { borderBottomWidth: 1, borderBottomColor: colors.rule },
  player: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  guestCard: { backgroundColor: colors.card, borderRadius: 12, padding: 20, gap: 16, alignItems: 'center' },
  guestTitle: { fontSize: 17, lineHeight: 24, textAlign: 'center' },
});
