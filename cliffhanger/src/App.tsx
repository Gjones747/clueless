import { useCallback, useEffect, useRef } from 'react';
import { Keyboard, LayoutAnimation, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Canvas, type CanvasRef } from 'react-native-webgpu';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { LibreFranklin_500Medium, LibreFranklin_700Bold } from '@expo-google-fonts/libre-franklin';
import { Jersey10_400Regular } from '@expo-google-fonts/jersey-10';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { climb, goHome, scene, tapAt } from './engine/climb';
import { cost, PIXEL, start, stop, view } from './engine/gfx';
import { borders, nextPlace, placeAt } from './engine/world';
import { cluesChanged, cluesStatus, refill, startClues } from './game/clues';
import { deleteTicket, nextTickets } from './game/db';
import { getUi, money, persist, save, setUi, signed, useUi, wear } from './store';
import { colors } from './theme';
import { buzz } from './haptics';
import { Camp, lipHeight } from './ui/Camp';
import { Dock, DockFrame } from './ui/Dock';
import { HeightLine, LINE_H } from './ui/HeightLine';
import { T, Tag } from './ui/kit';

void SplashScreen.preventAutoHideAsync();
startClues();
const leave = () => { Keyboard.dismiss(); goHome(); };
// Lets a debugger drive the app while testing.
if (__DEV__) (globalThis as any).ARCADE = { refill, persist, line: (n: number) => nextTickets(n).map((t) => t.id), trim: (n: number) => { nextTickets(1000).slice(n).forEach((t) => deleteTicket(t.id)); cluesChanged(); }, borders, setUi, climb, home: leave, save, cluesStatus, ui: getUi, tapAt, cost, view };

function Game() {
  const ui = useUi(), edge = useSafeAreaInsets(), { width, height } = useWindowDimensions(), dockHeight = useRef(300);
  const top = edge.top + 48;
  const ground = edge.bottom + 14, picking = ui.dock.k === 'ledges', from = useRef({ x: 0, y: 0 });
  // The world shows around the board, so it's drawn down to the ground, but the action is framed above the board.
  const home = ui.dock.k === 'home';
  const reframe = useCallback((kb: number) => { view.top = (top + (picking ? LINE_H - 50 : 0)) / PIXEL; view.bottom = (dockHeight.current + kb) / PIXEL; }, [top, picking]);

  useEffect(() => {
    const sub = Keyboard.addListener('keyboardWillChangeFrame', (e) => {
      const kb = Math.max(0, height - e.endCoordinates.screenY);
      if (e.duration) LayoutAnimation.configureNext({ duration: e.duration, update: { type: 'keyboard' } });
      setUi({ keyboard: kb }); reframe(kb);
    });
    return () => { sub.remove(); };
  }, [height, reframe]);

  const canvas = useRef<CanvasRef>(null);
  useEffect(() => {
    const context = canvas.current?.getContext('webgpu');
    if (context) { goHome(); start(context, width, height, scene).then(() => SplashScreen.hideAsync(), (e) => console.error('graphics', e)); }
    return stop;
  }, [width, height]);
  // While you choose a sign, or sit on the title screen, the world has the whole screen.
  const docked = !home && ui.dock.k !== 'blank' && !picking;
  useEffect(() => { if (!docked) dockHeight.current = home ? lipHeight(edge.bottom) : edge.bottom; reframe(ui.keyboard); }, [docked, home, edge.bottom, ui.keyboard, reframe]);
  if (__DEV__) Object.assign((globalThis as any).ARCADE, { wear });
  const onRest = useCallback((visible: number) => { dockHeight.current = visible; reframe(0); }, [reframe]);
  const next = nextPlace(ui.bank);
  const pick = ui.dock.k === 'ledges' ? ui.dock : null;
  if (__DEV__) Object.assign((globalThis as any).ARCADE, { wear });
  const gain = ui.flash !== null && ui.flash > 0, loss = ui.flash !== null && ui.flash < 0;
  return (
    <View style={{ flex: 1, backgroundColor: colors.ink }}>
      <StatusBar style="light" />
      <Canvas ref={canvas} style={StyleSheet.absoluteFill} />
      {/* VoiceOver can't see signs drawn in the world, so it gets the same choices as actions. */}
      <View accessible={!!pick} accessibilityLabel={pick ? `Choose a sign: ${pick.opts.join('; ')}. ${pick.note}.` : undefined} accessibilityActions={pick?.opts.map((label, i) => ({ name: String(i), label }))} onAccessibilityAction={(e) => pick?.pick(Number(e.nativeEvent.actionName))}
        style={StyleSheet.absoluteFill} onStartShouldSetResponder={() => true} onResponderGrant={(e) => { from.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }; }} onAccessibilityEscape={home ? undefined : leave} onResponderRelease={(e) => {
          const { pageX: x, pageY: y } = e.nativeEvent, dx = x - from.current.x, dy = y - from.current.y;
          // Swiping up leaves the climb. The open clue goes back unanswered and costs nothing.
          if (!home && dy < -70 && -dy > Math.abs(dx)) { buzz('light'); leave(); }
          else if (ui.keyboard > 0) Keyboard.dismiss();
          else tapAt(x, y);
        }} />
      <View style={[s.hud, { top: edge.top + 2 }]} pointerEvents="box-none">
        {home || ui.keyboard ? <View /> : <HeightLine />}
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {ui.flash === null && <Tag><T>{ui.streak} in a row</T></Tag>}
          <Tag fill={gain ? colors.correct : loss ? colors.wrong : colors.board}><T size={17} color={gain || loss ? colors.ink : colors.gold} accessibilityLabel={`Bank ${money(ui.bank)}`}>{money(ui.bank)}{ui.flash === null ? '' : `  ${signed(ui.flash)}`}</T></Tag>
        </View>
      </View>
      {home && (
        <Camp height={height} bottomInset={edge.bottom} onPlay={climb} onRest={onRest}>
          <View style={[s.title, { marginTop: top + 34 }]}>
            <View>
              {[[-3, 0], [3, 0], [0, -3], [0, 3], [-3, 3], [3, 3], [0, 7]].map(([x, y], i) => <T key={i} size={56} color={colors.ink} style={{ position: 'absolute', left: x, top: y }} accessible={false}>Cliffhanger</T>)}
              <T size={56} accessibilityRole="header">Cliffhanger</T>
            </View>
            <T size={17} style={s.under}>{placeAt(ui.bank).name}</T>
            {next && <T size={14} color={colors.gold} style={s.under}>{next.name} at {money(next.at)}</T>}
          </View>
        </Camp>
      )}
      {ui.banner && <View pointerEvents="none" style={[s.banner, { top: top + 6 }]}><Tag><T size={19} accessibilityLiveRegion="polite">{ui.banner}</T></Tag></View>}
      {docked && (
        <DockFrame dockId={ui.dockId} bottom={ui.keyboard && ui.keyboard + 6} ground={ground} maxHeight={ui.keyboard ? height - ui.keyboard - top - 60 : height * 0.54} onHeight={(h) => { dockHeight.current = h; reframe(ui.keyboard); }}>
          <Dock dock={ui.dock} />
        </DockFrame>
      )}
    </View>
  );
}

export default function App() {
  const [ready] = useFonts({ LibreFranklin_500Medium, LibreFranklin_700Bold, Jersey10_400Regular });
  return ready ? <SafeAreaProvider><Game /></SafeAreaProvider> : null;
}
const s = StyleSheet.create({
  hud: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { alignItems: 'center', gap: 2 },
  under: { textShadowColor: 'rgba(5,2,12,0.95)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 2 },
  banner: { position: 'absolute', right: 16, maxWidth: 240 },
});
