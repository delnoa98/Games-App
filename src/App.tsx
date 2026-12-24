import * as Linking from 'expo-linking';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ImageBackground, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Arcade, ArcadeView } from '../modules/arcade';
import { ART } from './art';
import { ownersOf, restoreScript } from './book';
import { GAMES, type Game } from './games';
import { Player } from './Player';
import { Settings, Unlock } from './Sheets';
import { load, save } from './storage';
import { isReady, syncGame, testPages, type Progress } from './sync';
import { useSaves } from './useSaves';

type Busy = Progress & { count: string };
type Prefs = { stars: string[]; recent: string[] };

export default function App() {
  const [ready, setReady] = useState<Record<string, boolean>>({});
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [playing, setPlaying] = useState<Game | null>(null);
  const [note, setNote] = useState('');
  const [sheet, setSheet] = useState<'unlock' | 'settings' | null>(null);
  const [size, setSize] = useState(0);
  const [tests, setTests] = useState<Record<string, string>>({});
  const [prefs, setPrefs] = useState<Prefs>({ stars: [], recent: [] });
  const working = useRef(false);
  const saves = useSaves();
  const { width } = useWindowDimensions();
  const columns = width > 1000 ? 4 : width > 640 ? 3 : 2;

  async function look() {
    const now = Object.fromEntries(await Promise.all(GAMES.map(async (g) => [g.id, await isReady(g)] as const))) as Record<string, boolean>;
    setReady(now); setSize(await Arcade.sizeOnDisk()); setChecked(true);
    return now;
  }
  useEffect(() => {
    (async () => {
      setPrefs(await load<Prefs>('prefs', { stars: [], recent: [] }));
      const now = await look();
      // A game that has just moved to (or off) a test page needs its other version.
      const before = await load<Record<string, string>>('tests', {}), list = await testPages();
      setTests(list); save('tests', list);
      const moved = GAMES.filter((g) => now[g.id] && (before[g.id] ?? '') !== (list[g.id] ?? ''));
      if (moved.length) sync(moved, true, list);
    })();
  }, []);

  async function sync(list: Game[], refresh: boolean, pages = tests) {
    if (working.current) return;
    working.current = true; setNote('');
    const failed: Game[] = [], updated: string[] = [];
    try {
      for (const [i, g] of list.entries()) {
        const r = await syncGame(g, refresh, (p) => setBusy({ ...p, count: list.length > 1 ? `${i + 1} of ${list.length}` : '' }), pages[g.id] ?? null);
        if (r.failed.length) failed.push(g); else if (r.changed) updated.push(g.name);
      }
    } finally { working.current = false; setBusy(null); }
    const now = await look(), missing = failed.filter((g) => !now[g.id]);
    setNote(missing.length ? `Didn't finish: ${missing.map((g) => g.name).join(', ')}. Check your signal and tap again.`
      : refresh ? (updated.length ? `Updated: ${updated.join(', ')}` : 'Everything is up to date.') : '');
    return now;
  }
  async function update() {
    const list = await testPages();
    setTests(list); save('tests', list);
    sync(GAMES.filter((g) => ready[g.id]), true, list);
  }

  function start(g: Game) {
    const next = { ...prefs, recent: [g.id, ...prefs.recent.filter((x) => x !== g.id)].slice(0, 6) };
    setPrefs(next); save('prefs', next); setPlaying(g);
  }
  async function open(g: Game) {
    if (working.current) return;
    if (!saves.ready) return setNote('Getting your saves ready. Try again in a moment.');
    if (g.locked && !Arcade.unlocked() && !ready[g.id]) return setSheet('unlock');
    if (ready[g.id] || (await sync([g], false))?.[g.id]) start(g);
  }
  function star(g: Game) {
    const next = { ...prefs, stars: prefs.stars.includes(g.id) ? prefs.stars.filter((x) => x !== g.id) : [...prefs.stars, g.id] };
    setPrefs(next); save('prefs', next);
  }

  // The page in Safari hands its saves over with a one-time link: games-app://import/<token>
  const moving = useRef('');
  async function arrive(url: string | null) {
    const token = url && /import\/([0-9a-f]{32})/.exec(url)?.[1];
    if (!token || moving.current === token) return;
    moving.current = token;
    try {
      const items = await saves.getMove(token);
      if (!items) return Alert.alert('That link ran out', 'It only works for 15 minutes. Go back to Safari and send your saves again.');
      const names = ownersOf(items.map((i) => i.id));
      Alert.alert('Move your Safari saves here?', `${names.length ? `Found: ${names.join(', ')}.` : 'Found saved progress.'}\n\nFor those games, this replaces any progress already in this app.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Move them', onPress: () => { setPlaying(null); saves.takeMove(items); setNote('Your Safari saves are in.'); } },
      ]);
    } catch { moving.current = ''; Alert.alert('No connection', 'Open the link from Safari again when you have signal.'); }
  }
  const link = Linking.useURL();
  useEffect(() => { arrive(link); }, [link]);

  const restore = saves.book?.restore.length ? saves.book.restore.join('|') + saves.book.rev : '';
  useEffect(() => { if (!restore) return; const t = setTimeout(saves.giveUp, 12000); return () => clearTimeout(t); }, [restore]);
  const script = useMemo(() => (restore && saves.book ? restoreScript(saves.book) : ''), [restore]);

  const usable = GAMES.filter((g) => !g.locked || Arcade.unlocked());
  const missing = usable.filter((g) => !ready[g.id]);
  const list = [...GAMES].sort((a, b) => Number(prefs.stars.includes(b.id)) - Number(prefs.stars.includes(a.id)));
  const recent = prefs.recent.map((id) => GAMES.find((g) => g.id === id)).filter((g): g is Game => !!g);
  const card = (width - 32 - 12 * (columns - 1)) / columns;

  if (playing) return (
    <SafeAreaProvider>
      <Player game={playing} onSaves={saves.onSaves} onExit={(crashed) => {
        setPlaying(null); saves.sync();
        if (crashed) Alert.alert(`${playing.name} closed`, 'The iPhone ran out of memory for it. Close other apps and open it again.');
      }} />
    </SafeAreaProvider>
  );
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <SafeAreaView style={{ flex: 1, backgroundColor: '#0c0d14' }}>
        <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
          <View style={s.head}>
            <Text style={s.h1}>Games</Text>
            <Pressable hitSlop={10} onPress={() => setSheet('settings')} accessibilityLabel="Settings"><Text style={s.gear}>⚙︎</Text></Pressable>
          </View>
          {recent[0] && (
            <Pressable onPress={() => open(recent[0])} accessibilityRole="button" style={({ pressed }) => [s.hero, { height: width > 640 ? 260 : 190, opacity: pressed ? 0.8 : 1 }]}>
              <ImageBackground source={ART[recent[0].id]} style={s.fill} imageStyle={{ borderRadius: 22 }}>
                <View style={s.heroText}>
                  <View style={{ flex: 1 }}><Text style={s.heroName}>{recent[0].name}</Text><Text style={s.tag}>{recent[0].tag}</Text></View>
                  <View style={[s.play, { backgroundColor: recent[0].color }]}><Text style={s.playText}>Play</Text></View>
                </View>
              </ImageBackground>
            </Pressable>
          )}
          {recent.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingBottom: 14 }}>
              {recent.slice(1).map((g) => (
                <Pressable key={g.id} onPress={() => open(g)} accessibilityLabel={g.name}><ImageBackground source={ART[g.id]} style={s.small} imageStyle={{ borderRadius: 14 }} /></Pressable>
              ))}
            </ScrollView>
          )}
          <View style={{ paddingHorizontal: 16, gap: 14 }}>
            {busy ? (
              <View style={s.panel}>
                <Text style={s.panelText}>Getting {busy.name} {busy.count && `(${busy.count})`}</Text>
                <View style={s.track}><View style={[s.bar, { width: `${Math.min(100, (busy.done / busy.total) * 100)}%` }]} /></View>
              </View>
            ) : checked && missing.length > 0 ? (
              <Pressable style={s.big} onPress={() => sync(missing, false)}>
                <Text style={s.bigText}>{missing.length === usable.length ? 'Download all games' : `Download ${missing.length} more`}</Text>
                <Text style={s.bigSub}>Then they play with no signal. Use Wi-Fi.</Text>
              </Pressable>
            ) : null}
            {!!note && <Text style={s.note}>{note}</Text>}
            <View style={s.grid}>
              {list.map((g) => (
                <Pressable key={g.id} onPress={() => open(g)} accessibilityRole="button" style={({ pressed }) => [{ width: card, height: card * 0.78, opacity: pressed ? 0.75 : 1 }]}>
                  <ImageBackground source={ART[g.id]} style={s.fill} imageStyle={{ borderRadius: 18, opacity: ready[g.id] ? 1 : 0.55 }}>
                    <Pressable hitSlop={8} style={s.star} onPress={() => star(g)} accessibilityLabel={`Favorite ${g.name}`} accessibilityState={{ selected: prefs.stars.includes(g.id) }}>
                      <Text style={{ fontSize: 20, color: prefs.stars.includes(g.id) ? '#ffd23d' : '#ffffffb0' }}>{prefs.stars.includes(g.id) ? '★' : '☆'}</Text>
                    </Pressable>
                    <View style={[s.label, { borderColor: g.color }]}>
                      <Text style={s.name} numberOfLines={1}>{g.name}</Text>
                      <Text style={s.tag} numberOfLines={1}>{tests[g.id]?.startsWith('_ext/') ? 'Test version' : ready[g.id] ? g.tag : g.locked && !Arcade.unlocked() ? 'Locked' : 'Tap to download'}</Text>
                    </View>
                  </ImageBackground>
                </Pressable>
              ))}
            </View>
          </View>
        </ScrollView>
        {!!script && <ArcadeView key={restore} style={s.hidden} path="__saves/" script={script} onRestored={(e) => saves.onRestored(e.nativeEvent.ok)} />}
      </SafeAreaView>
      <Unlock show={sheet === 'unlock'} onDone={(ok) => { setSheet(null); if (ok) sync(GAMES.filter((g) => g.locked), false); }} />
      <Settings show={sheet === 'settings'} onClose={() => setSheet(null)} saves={saves} size={size} onUpdate={() => { setSheet(null); update(); }} />
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 },
  h1: { color: '#fff', fontSize: 34, fontWeight: '900' },
  gear: { color: '#a5a9c0', fontSize: 26 },
  hero: { marginHorizontal: 16, marginBottom: 12 },
  fill: { flex: 1, justifyContent: 'flex-end' },
  heroText: { flexDirection: 'row', alignItems: 'center', padding: 14, backgroundColor: '#0c0d14cc', borderBottomLeftRadius: 22, borderBottomRightRadius: 22 },
  heroName: { color: '#fff', fontSize: 22, fontWeight: '900' },
  play: { borderRadius: 20, paddingHorizontal: 22, paddingVertical: 10 },
  playText: { color: '#07080d', fontSize: 16, fontWeight: '800' },
  small: { width: 108, height: 72 },
  panel: { backgroundColor: '#191b28', borderRadius: 16, padding: 16, gap: 10 },
  panelText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  track: { height: 8, borderRadius: 4, backgroundColor: '#2c2f44', overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#7CFF6B' },
  big: { backgroundColor: '#7CFF6B', borderRadius: 16, padding: 15, alignItems: 'center' },
  bigText: { color: '#07120a', fontSize: 18, fontWeight: '800' },
  bigSub: { color: '#173a1a', fontSize: 14, marginTop: 2 },
  note: { color: '#ffd479', fontSize: 15 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  star: { position: 'absolute', top: 6, right: 6, width: 36, height: 36, borderRadius: 18, backgroundColor: '#0c0d1499', alignItems: 'center', justifyContent: 'center' },
  label: { backgroundColor: '#0c0d14d9', borderBottomWidth: 3, borderBottomLeftRadius: 18, borderBottomRightRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  name: { color: '#fff', fontSize: 16, fontWeight: '800' },
  tag: { color: '#c0c3d6', fontSize: 13 },
  hidden: { position: 'absolute', width: 2, height: 2, left: 0, bottom: 0, opacity: 0.01 },
});
