import { useRef, useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { refill, useClues, type Card } from '../game/clues';
import { money, signed, type Dock as D, type Outcome } from '../store';
import { colors, fonts } from '../theme';
import { Board, Button, Cut, Dim, Slot, T } from './kit';

type P<K extends D['k']> = Extract<D, { k: K }>;

export function Dock({ dock }: { dock: D }) {
  switch (dock.k) {
    case 'waiting': return <Waiting />;
    case 'ask': return <Ask d={dock} />;
    case 'result': return <Result d={dock} />;
    default: return null;
  }
}

const meta = (c: Card) => [c.round === 'final' ? 'Final Jeopardy' : c.dd ? 'Daily Double' : null, c.year && `Aired ${c.year}`].filter(Boolean).join(' · ');

function Waiting() {
  const { fetching, online } = useClues();
  return (
    <View style={{ alignItems: 'center', gap: 12, paddingVertical: 10 }}>
      <T size={18} style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">{fetching ? 'Loading clues…' : online ? "Couldn't load clues." : "You're out of clues. Connect to get more."}</T>
      {!fetching && online && <Button title="Try again" onPress={() => void refill()} />}
    </View>
  );
}

function Ask({ d }: { d: P<'ask'> }) {
  const sent = useRef(false), [v, setV] = useState(''), c = d.card;
  const done = (t: string | null) => { if (sent.current) return; sent.current = true; d.done(t); };
  const send = () => { if (v.trim()) done(v.trim()); };
  return (
    <>
      <View style={{ alignItems: 'center' }}>
        <T size={28} color={colors.gold}>{money(c.value)}</T>
        <T size={16} style={{ textAlign: 'center', textTransform: 'uppercase' }}>{c.category}</T>
        <Dim size={12}>{meta(c)}</Dim>
      </View>
      {!!c.comment && <Dim size={14} style={{ textAlign: 'center' }}>{c.comment}</Dim>}
      <T size={c.text.length > 150 ? 17 : 20} style={{ textAlign: 'center', paddingVertical: 4 }}>{c.text}</T>
      <Slot>
        <TextInput
          value={v} onChangeText={setV} onSubmitEditing={send} submitBehavior="submit" placeholder="What is…" placeholderTextColor="#7D6F94" keyboardAppearance="dark" selectionColor={colors.gold}
          autoCapitalize="none" autoCorrect={false} spellCheck={false} returnKeyType="go" accessibilityLabel="Your answer" maxFontSizeMultiplier={1.25} style={s.input}
        />
      </Slot>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Pass" wood onPress={() => done(null)} style={{ width: 96 }} />
        <View style={{ flex: 1 }}><Button title="Answer" disabled={!v.trim()} onPress={send} /></View>
      </View>
    </>
  );
}

function Bar({ out }: { out: Outcome }) {
  const ok = out.result === 'correct', no = out.result === 'wrong', fg = ok || no ? colors.ink : colors.text;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 11 }}>
      <Cut color={ok ? '#D6F08F' : no ? '#FFA0AF' : colors.line} step={2} /><Cut color={ok ? colors.correct : no ? colors.wrong : colors.raised} inset={2} step={2} />
      <T size={17} color={fg}>{ok ? 'Right' : no ? 'Wrong' : 'Passed'}</T>
      <T face="readBold" size={15} color={fg} numberOfLines={2} style={[{ flex: 1 }, no && { textDecorationLine: 'line-through' }]}>{out.typed}</T>
      <T size={17} color={fg}>{signed(out.delta)}</T>
    </View>
  );
}
function Result({ d }: { d: P<'result'> }) {
  const { card, out } = d, [clue, setClue] = useState(false);
  return (
    <>
      <Bar out={out} />
      {out.result !== 'correct' && <T face="readBold" size={21} selectable>{card.answer}</T>}
      {card.wiki && (
        <Slot style={{ padding: 12, gap: 3 }}>
          <T face="readBold" size={15} color={colors.link} accessibilityRole="link" onPress={() => void Linking.openURL(card.wiki!.url)}>{card.wiki.title}</T>
          <T face="read" size={14} numberOfLines={6}>{card.wiki.summary}</T>
          <Dim size={12}>From Wikipedia, CC BY-SA</Dim>
        </Slot>
      )}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: clue }} onPress={() => setClue(!clue)} hitSlop={8}>{clue ? <T face="read" size={14} color={colors.dim}>{card.text}</T> : <Dim>Show the clue again</Dim>}</Pressable>
      <Button title={d.next} onPress={d.done} />
    </>
  );
}

export function DockFrame({ dockId, maxHeight, bottom, ground, onHeight, children }: { dockId: number; maxHeight: number; bottom: number; ground: number; onHeight: (h: number) => void; children: ReactNode }) {
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom }} pointerEvents="box-none" onLayout={(e) => onHeight(e.nativeEvent.layout.height)}>
      <Board ground={ground} posts={bottom === 0}>
        <ScrollView key={dockId} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false} style={{ flexGrow: 0, maxHeight }} contentContainerStyle={{ padding: 12, gap: 10 }}>{children}</ScrollView>
      </Board>
    </View>
  );
}
const s = StyleSheet.create({
  input: { height: 50, paddingHorizontal: 12, fontFamily: fonts.pixel, fontSize: 25, color: colors.text },
});
