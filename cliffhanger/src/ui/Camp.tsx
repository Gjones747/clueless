import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, View } from 'react-native';
import { nextPlace, placeAt } from '../engine/world';
import { buzz } from '../haptics';
import { isOpen, itemOf, needText, progress, SLOTS, WARDROBE, type Item, type Slot } from '../outfits';
import { board, friends, money, myColor, save, stats, useUi, wear } from '../store';
import { colors } from '../theme';
import { Board, Cut, Dim, Row, T } from './kit';
import { Climber, Sprite } from './Sprite';

function Tabs<K extends string>({ items, at, pick }: { items: readonly (readonly [K, string])[]; at: K; pick: (k: K) => void }) {
  const { skin } = useUi();
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {items.map(([k, label]) => (
        <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: at === k }} onPress={() => { buzz('tick'); pick(k); }} style={{ flex: 1, height: 42, alignItems: 'center', justifyContent: 'center' }}>
          <Cut color={colors.ink} step={2} /><Cut color={at === k ? colors.gold : skin.woodDark} inset={2} step={2} />
          <T size={15} color={at === k ? colors.ink : colors.text}>{label}</T>
        </Pressable>
      ))}
    </View>
  );
}

// Guests have no leaderboard: nothing about them is stored on the server.
function Guest() {
  const s = stats(), up = nextPlace(save.bank);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16 }}>
        <Cut color="#33264C" step={2} />
        <Climber px={4} body={save.look.body} color={myColor()} hook={itemOf('hook', save.look.hook).hex} />
        <View style={{ flex: 1 }}>
          <T size={19}>Playing as a guest</T>
          <T size={24} color={save.bank < 0 ? colors.wrong : colors.gold}>{money(save.bank)}</T>
          <Dim size={14}>{placeAt(save.bank).name}</Dim>
        </View>
      </View>
      {([['In a row', `${save.streak}`], ['Best in a row', `${s.best}`], ['Highest', money(s.top)], ['Days in a row', `${save.days}`], ...(up ? [['Next place', `${up.name}, ${money(up.at)}`]] : [])]).map(([k, v]) => <Row key={k} style={{ paddingHorizontal: 6 }}><Dim size={15}>{k}</Dim><T size={15}>{v}</T></Row>)}
      <View style={{ padding: 14, gap: 2 }}>
        <Cut color="#1B1226" step={2} />
        <T size={15}>Friends need an account</T>
        <Dim size={14}>Sign-in isn't open yet. Until then your bank stays on this phone, and an account will start fresh at $0.</Dim>
      </View>
    </View>
  );
}

function Friends() {
  const [period, setPeriod] = useState<'bank' | 'week'>('bank');
  return (
    <View style={{ gap: 8 }}>
      {board(period).map((p, i) => (
        <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, minHeight: 60 }}>
          <Cut color={p.me ? '#33264C' : '#1B1226'} step={2} />
          <T size={19} color={i === 0 ? colors.gold : colors.dim} style={{ width: 16 }}>{i + 1}</T>
          <Climber px={2} body={p.me ? save.look.body : 'dot'} color={p.color} hook={p.me ? itemOf('hook', save.look.hook).hex : undefined} />
          <View style={{ flex: 1 }}><T size={17} numberOfLines={1}>{p.name}</T><Dim size={13} numberOfLines={1}>{placeAt(p.bank).name}</Dim></View>
          <View style={{ alignItems: 'flex-end' }}><T size={18} color={p[period] < 0 ? colors.wrong : colors.gold}>{money(p[period])}</T><Dim size={13}>{p.streak} in a row</Dim></View>
        </View>
      ))}
      <Row style={{ paddingTop: 4, justifyContent: 'flex-end' }}>
        <Row style={{ gap: 16 }}>{([['bank', 'All time'], ['week', 'This week']] as const).map(([k, l]) => <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: period === k }} hitSlop={10} onPress={() => { buzz('tick'); setPeriod(k); }}><T size={14} color={period === k ? colors.gold : colors.dim}>{l}</T></Pressable>)}</Row>
      </Row>
    </View>
  );
}

function Piece({ slot, item }: { slot: Slot; item: Item }) {
  const { skin } = useUi(), s = stats(), open = isOpen(item, s), on = save.look[slot] === item.id, hook = itemOf('hook', save.look.hook).hex!, hidden = '#3A3048';
  const art = slot === 'body' ? <Climber body={item.id} color={open ? myColor() : hidden} hook={open ? hook : hidden} />
    : slot === 'color' ? <Climber body={save.look.body} color={open ? item.hex! : hidden} hook={open ? hook : hidden} />
      : slot === 'hook' ? <Sprite name="hook" tint={open ? item.hex : hidden} px={6} />
        : item.id === 'none' ? <T size={20} color={colors.dim}>–</T> : <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>{[0, 1, 2, 3, 4].map((i) => <View key={i} style={{ width: 9, height: i < 3 ? 9 : 6, marginBottom: [6, 9, 6, 3, 6][i], backgroundColor: open ? item.hex : hidden, opacity: i % 2 ? 0.75 : 1 }} />)}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on, disabled: !open }} accessibilityLabel={`${item.name}${open ? '' : `, locked. ${needText(item.need!)}`}`} onPress={() => { if (open) wear(slot, item.id); else buzz('error'); }} style={{ width: '31.6%', height: 116, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 }}>
      <Cut color={on ? colors.gold : colors.ink} step={2} /><Cut color={on ? '#33264C' : '#1B1226'} inset={on ? 3 : 2} step={2} />
      <View style={{ height: 56, justifyContent: 'center' }}>{art}</View>
      {open ? <T size={14} color={on ? colors.gold : colors.text}>{item.name}</T> : (
        <View style={{ alignItems: 'center', alignSelf: 'stretch', paddingHorizontal: 8, gap: 4 }}>
          <Dim size={11.5} style={{ textAlign: 'center' }} numberOfLines={2}>{needText(item.need!)}</Dim>
          <View style={{ height: 4, alignSelf: 'stretch', backgroundColor: '#000000' }}><View style={{ height: 4, width: `${progress(item, s) * 100}%`, backgroundColor: skin.woodLight }} /></View>
        </View>
      )}
    </Pressable>
  );
}
function Wardrobe() {
  const [slot, setSlot] = useState<Slot>('body'); if (__DEV__) (globalThis as any).ARCADE.slot = setSlot;
  const all = WARDROBE[slot], s = stats();
  return (
    <View style={{ gap: 10 }}>
      <Tabs items={SLOTS} at={slot} pick={setSlot} />
      <Row><Dim size={13}>{all.filter((i) => isOpen(i, s)).length} of {all.length} unlocked</Dim><Dim size={13}>Best {s.best} in a row · {s.bestDays} {s.bestDays === 1 ? 'day' : 'days'}</Dim></Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{all.map((i) => <Piece key={i.id} slot={slot} item={i} />)}</View>
    </View>
  );
}

// How much of the board shows at rest: its top edge and the arrows, clear of the home indicator.
export const lipHeight = (bottomInset: number) => bottomInset + 36;
const Arrow = ({ down }: { down?: boolean }) => <View style={{ alignItems: 'center', transform: [{ scaleY: down ? -1 : 1 }] }}>{[2, 6, 10, 14].map((w) => <View key={w} style={{ width: w, height: 2, backgroundColor: down ? colors.gold : colors.text }} />)}</View>;
// The title screen's board. Its top edge rests at the bottom of the screen: pull it up for friends and outfits, or drag it down and away to climb.
export function Camp({ height, bottomInset, onPlay, onRest, children }: { height: number; bottomInset: number; onPlay: () => void; onRest: (visible: number) => void; children: ReactNode }) {
  const [tab, setTab] = useState<'friends' | 'look'>('friends'), [open, setOpen] = useState(false), h = Math.round(height * 0.62), rest = h - lipHeight(bottomInset);
  // `y` is how far the board has slid down from fully open.
  const y = useRef(new Animated.Value(h)).current, now = useRef({ open: false, busy: false });
  const settle = (to: boolean) => { if (now.current.open !== to) buzz('light'); now.current.open = to; setOpen(to); onRest(to ? h : h - rest); Animated.spring(y, { toValue: to ? 0 : rest, useNativeDriver: true, bounciness: 4, speed: 16 }).start(); };
  const play = () => { if (now.current.busy) return; now.current.busy = true; buzz('light'); Animated.timing(y, { toValue: h + 20, duration: 130, useNativeDriver: true }).start(onPlay); };
  const act = useRef({ settle, play, open }); act.current = { settle, play, open };
  useEffect(() => { act.current.settle(false); }, []);
  const pan = useRef(PanResponder.create({
    // While open, only the world and the board's top edge drag it; the rest scrolls.
    onMoveShouldSetPanResponderCapture: (_, g) => !now.current.busy && Math.abs(g.dy) > 7 && Math.abs(g.dy) > Math.abs(g.dx) && (!now.current.open || g.moveY - g.dy < height - h + 76),
    onPanResponderGrant: () => y.stopAnimation(),
    onPanResponderMove: (_, g) => { const at = (now.current.open ? 0 : rest) + g.dy; y.setValue(at < 0 ? at * 0.2 : at); },
    onPanResponderRelease: (_, g) => {
      const flick = Math.abs(g.vy) > 0.5, down = g.dy > 45 || (flick && g.vy > 0), up = g.dy < -45 || (flick && g.vy < 0);
      if (now.current.open) act.current.settle(!down); else if (down) act.current.play(); else act.current.settle(up);
    },
    onPanResponderTerminate: () => act.current.settle(now.current.open),
  })).current;
  if (__DEV__) Object.assign((globalThis as any).ARCADE, { tab: setTab, drop: play, rest: settle });
  const fade = (from: number, to: number) => y.interpolate({ inputRange: [Math.min(from, to), Math.max(from, to)], outputRange: from < to ? [1, 0] : [0, 1], extrapolate: 'clamp' });
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} {...pan.panHandlers}>
      {open && <Pressable accessibilityRole="button" accessibilityLabel="Lower the board" onPress={() => settle(false)} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: h }} />}
      <Animated.View pointerEvents="none" style={{ opacity: fade(rest, rest - 110) }}>{children}</Animated.View>
      <Animated.View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: h, transform: [{ translateY: y }] }}>
        <Board ground={0} posts={false}>
          {/* Taller than the space it fills, so its bottom edge never shows. */}
          <View style={{ height: h + 30, paddingHorizontal: 12 }}>
            <Pressable accessible accessibilityRole="button" accessibilityLabel={open ? 'Lower the board' : friends.length ? 'Friends and outfits' : 'Guest and outfits'} accessibilityActions={[{ name: 'climb', label: 'Climb' }]} onAccessibilityAction={play} onPress={() => settle(!open)} hitSlop={{ top: 12, bottom: open ? 0 : 40, left: 160, right: 160 }} style={{ alignItems: 'center', gap: 4, paddingTop: 5, height: open ? 24 : 34 }}>
              {!open && <Arrow />}<Arrow down />
            </Pressable>
            <Animated.View style={{ flex: 1, opacity: fade(h * 0.35, rest - 20) }} pointerEvents={open ? 'auto' : 'none'} accessibilityElementsHidden={!open}>
              <Tabs items={[['friends', friends.length ? 'Friends' : 'Guest'], ['look', 'Outfits']]} at={tab} pick={setTab} />
              <ScrollView key={tab} style={{ marginTop: 10 }} contentContainerStyle={{ paddingBottom: bottomInset + 60 }} alwaysBounceVertical={false} showsVerticalScrollIndicator={false}>{tab === 'friends' ? friends.length ? <Friends /> : <Guest /> : <Wardrobe />}</ScrollView>
            </Animated.View>
          </View>
        </Board>
      </Animated.View>
    </View>
  );
}
