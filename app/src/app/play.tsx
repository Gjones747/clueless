import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { BackIcon, CheckIcon, ExternalIcon, XIcon } from '../components/Icons';
import { BankPill, Button, Header, T } from '../components/ui';
import { game, useGame, type Outcome } from '../game/store';
import type { PlayCard } from '../game/db';
import { airedLine, clueValue, formatMoney } from '../lib/money';
import { colors, font, type } from '../theme';

type Answered = { typed: string | null; outcome: Outcome; appealed: boolean };

export default function Play() {
  const snap = useGame();
  const [card, setCard] = useState<PlayCard | null>(() => game.current());
  const [answered, setAnswered] = useState<Answered | null>(null);
  const [typed, setTyped] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);
  const [footerHeight, setFooterHeight] = useState(0);

  // Picks up the first clue once a refill lands.
  useEffect(() => {
    if (!card && !answered) setCard(game.current());
  }, [snap.ticketCount, card, answered]);

  useEffect(() => {
    if (snap.ticketCount === 0 && !card) void game.refill();
  }, [snap.ticketCount, card]);

  const submit = (answer: string | null) => {
    if (!card) return;
    const outcome = game.answer(card, answer);
    setAnswered({ typed: answer, outcome, appealed: false });
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  const next = () => {
    setAnswered(null);
    setTyped('');
    setCard(game.current());
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  const appeal = () => {
    if (!card || !answered) return;
    game.appeal(card);
    setAnswered({ ...answered, appealed: true });
  };

  // The server's grade wins if it disagrees with the phone's.
  const outcome = answered && card ? (snap.corrections[card.id] ?? answered.outcome) : null;
  const tone = outcome ? (outcome.result === 'correct' ? 'correct' : 'wrong') : 'neutral';

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <Header
        left={
          <Pressable accessibilityRole="button" accessibilityLabel="Back to home" onPress={() => router.back()} style={styles.back} hitSlop={8}>
            <BackIcon />
          </Pressable>
        }
        right={<BankPill bank={snap.bank} delta={outcome?.delta} tone={tone} />}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} contentContainerStyle={[styles.main, answered && { paddingBottom: footerHeight + 8 }]} keyboardShouldPersistTaps="handled">
          {!card ? (
            <Empty fetching={snap.fetching} online={snap.online} />
          ) : answered && outcome ? (
            <Result card={card} typed={answered.typed} outcome={outcome} />
          ) : (
            <Question card={card} typed={typed} setTyped={setTyped} onSubmit={submit} />
          )}
        </ScrollView>
        {card && answered && outcome && (
          <ResultFooter
            outcome={outcome}
            appealed={answered.appealed}
            canAppeal={snap.mode === 'account'}
            onNext={next}
            onAppeal={appeal}
            onHeight={setFooterHeight}
          />
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ClueHeading({ card, compact }: { card: PlayCard; compact?: boolean }) {
  const { clue } = card;
  return (
    <View style={styles.heading}>
      <T style={type.label}>{clue.category}</T>
      {!!clue.categoryComment && <T italic style={styles.comment}>{clue.categoryComment}</T>}
      {(clue.isDailyDouble || clue.round === 'final') && (
        <View style={styles.badge}>
          <T weight={700} style={styles.badgeText}>{clue.round === 'final' ? 'Final Jeopardy' : 'Daily Double'}</T>
        </View>
      )}
      <T weight={800} style={[styles.value, compact && styles.valueCompact]}>{formatMoney(clueValue(clue))}</T>
      {!!airedLine(clue) && <T weight={600} style={styles.aired}>{airedLine(clue)}</T>}
    </View>
  );
}

function Question({ card, typed, setTyped, onSubmit }: { card: PlayCard; typed: string; setTyped: (s: string) => void; onSubmit: (a: string | null) => void }) {
  const value = clueValue(card.clue);
  const canSubmit = typed.trim().length > 0;
  const submit = () => canSubmit && onSubmit(typed.trim());
  return (
    <>
      <ClueHeading card={card} />
      <View style={styles.clueCard}>
        <T weight={600} style={styles.clueText}>{card.clue.text}</T>
      </View>
      <View style={styles.form}>
        <T weight={600} style={styles.inputLabel} nativeID="answer-label">Your answer</T>
        <TextInput
          accessibilityLabelledBy="answer-label"
          value={typed}
          onChangeText={setTyped}
          placeholder="What is…"
          placeholderTextColor={colors.placeholder}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="send"
          onSubmitEditing={submit}
          style={styles.input}
        />
        <Button title="Submit" disabled={!canSubmit} onPress={submit} />
        <Button
          variant="secondary"
          onPress={() => onSubmit(null)}
          accessibilityLabel={`Pass, costs ${formatMoney(value)}`}
          title={
            <T weight={600} style={{ fontSize: 14 }}>
              Pass <T weight={600} style={{ fontSize: 14, color: colors.warmGray }}>({formatMoney(-value)})</T>
            </T>
          }
        />
      </View>
    </>
  );
}

function Result({ card, typed, outcome }: { card: PlayCard; typed: string | null; outcome: Outcome }) {
  const correct = outcome.result === 'correct';
  const passed = outcome.result === 'passed';
  return (
    <>
      <ClueHeading card={card} compact />
      <View style={[styles.clueCard, styles.clueCardCompact]}>
        <T weight={600} style={styles.clueTextCompact}>{card.clue.text}</T>
      </View>

      {correct ? (
        <View style={[styles.resultBar, { backgroundColor: colors.correct }]}>
          <CheckIcon />
          <View style={{ flex: 1, gap: 2 }}>
            <T weight={700} style={styles.resultLabel}>Correct</T>
            <T weight={700} style={styles.resultAnswer}>{typed}</T>
          </View>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <View style={[styles.resultBar, { backgroundColor: colors.warmGray }]}>
            <XIcon />
            <View style={{ flex: 1, gap: 2 }}>
              {passed ? (
                <T weight={700} style={[styles.resultAnswer, { color: colors.page }]}>Passed</T>
              ) : (
                <>
                  <T weight={700} style={[styles.resultLabel, { color: colors.page }]}>Your answer</T>
                  <T weight={700} style={[styles.resultAnswer, { color: colors.page, textDecorationLine: 'line-through' }]}>{typed}</T>
                </>
              )}
            </View>
          </View>
          <T style={styles.correctResponse}>
            <T weight={500} style={{ color: colors.warmGray }}>Correct response: </T>
            <T weight={700}>{card.answer.correctResponse}</T>
          </T>
        </View>
      )}

      {card.wiki && (
        <View style={styles.wiki}>
          <Pressable accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(card.wiki!.url)} style={styles.wikiLink} hitSlop={6}>
            <ExternalIcon />
            <T weight={700} style={{ fontSize: 15, color: colors.link, flexShrink: 1 }}>{card.wiki.title} — Wikipedia</T>
          </Pressable>
          <T style={styles.wikiSummary}>{card.wiki.summary}</T>
          <T style={styles.wikiCredit}>From Wikipedia, CC BY-SA</T>
        </View>
      )}

    </>
  );
}

type FooterProps = {
  outcome: Outcome;
  appealed: boolean;
  canAppeal: boolean;
  onNext: () => void;
  onAppeal: () => void;
  onHeight: (h: number) => void;
};

// Pinned over the scroll view so Next is always reachable; content fades out behind it.
function ResultFooter({ outcome, appealed, canAppeal, onNext, onAppeal, onHeight }: FooterProps) {
  const wrong = outcome.result === 'wrong';
  return (
    <View style={styles.footer} onLayout={(e) => onHeight(e.nativeEvent.layout.height)}>
      <Svg style={styles.fade} width="100%" height="100%" pointerEvents="none">
        <Defs>
          <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.page} stopOpacity="0" />
            <Stop offset="1" stopColor={colors.page} stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#fade)" />
      </Svg>
      <View style={styles.actions}>
        <Button title="Next clue" onPress={onNext} />
        {wrong && canAppeal && (
          appealed ? (
            <T weight={600} style={styles.appealed}>Appeal sent for review</T>
          ) : (
            <Button variant="link" title={<T weight={600} style={styles.appealText}>I was right — appeal</T>} onPress={onAppeal} />
          )
        )}
      </View>
    </View>
  );
}

function Empty({ fetching, online }: { fetching: boolean; online: boolean }) {
  return (
    <View style={styles.empty}>
      {fetching ? (
        <>
          <ActivityIndicator color={colors.ink} />
          <T weight={600} style={styles.emptyText}>Loading clues…</T>
        </>
      ) : !online ? (
        <T weight={700} style={styles.emptyText}>You're out of clues — connect to get more.</T>
      ) : (
        <>
          <T weight={700} style={styles.emptyText}>Couldn't load clues.</T>
          <Button variant="secondary" title="Try again" style={{ paddingHorizontal: 24 }} onPress={() => void game.refill()} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  back: { width: 32, height: 44, justifyContent: 'center', marginLeft: -6 },
  main: { flexGrow: 1, padding: 24, gap: 22 },
  heading: { alignItems: 'center', gap: 6 },
  comment: { maxWidth: 300, fontSize: 14, lineHeight: 20, color: colors.warmGray, textAlign: 'center' },
  badge: { backgroundColor: colors.ink, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 10, marginTop: 4 },
  badgeText: { fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', color: colors.page },
  value: { fontSize: 64, lineHeight: 70, letterSpacing: -1, marginTop: 6 },
  valueCompact: { fontSize: 48, lineHeight: 54 },
  aired: { fontSize: 13, color: colors.warmGray },
  clueCard: { backgroundColor: colors.card, borderRadius: 12, paddingVertical: 28, paddingHorizontal: 22, minHeight: 220, justifyContent: 'center' },
  clueCardCompact: { minHeight: 0, padding: 18 },
  clueText: { fontSize: 22, lineHeight: 31, textAlign: 'center' },
  clueTextCompact: { fontSize: 17, lineHeight: 24, textAlign: 'center' },
  form: { gap: 12, marginTop: 'auto' },
  inputLabel: { fontSize: 13, color: colors.warmGray },
  input: { ...font(400), fontSize: 18, paddingVertical: 14, paddingHorizontal: 16, borderWidth: 2, borderColor: colors.ink, borderRadius: 10, color: colors.ink },
  resultBar: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 10, paddingVertical: 14, paddingHorizontal: 16 },
  resultLabel: { fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  resultAnswer: { fontSize: 20 },
  correctResponse: { fontSize: 15, paddingHorizontal: 4 },
  wiki: { borderWidth: 1, borderColor: colors.rule, borderRadius: 12, padding: 16, gap: 10 },
  wikiLink: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wikiSummary: { fontSize: 14, lineHeight: 21, color: colors.body },
  wikiCredit: { fontSize: 11, color: colors.warmGray },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 28 },
  fade: { position: 'absolute', top: 0, left: 0, right: 0, height: 28 },
  actions: { gap: 8, paddingHorizontal: 24, paddingBottom: 12, backgroundColor: colors.page },
  appealText: { fontSize: 13, color: colors.warmGray, textDecorationLine: 'underline' },
  appealed: { fontSize: 13, color: colors.warmGray, textAlign: 'center', paddingVertical: 12 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 24 },
  emptyText: { fontSize: 17, textAlign: 'center' },
});
