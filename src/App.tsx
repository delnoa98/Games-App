import { useKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Arcade, ArcadeView } from '../modules/arcade';
import { GAMES, type Game } from './games';
import { HOST_SCRIPT } from './hostScript';
import { isReady, syncGame, type Progress } from './sync';

type Busy = Progress & { count: string };

export default function App() {
  const [ready, setReady] = useState<Record<string, boolean>>({});
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [playing, setPlaying] = useState<Game | null>(null);
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  const [size, setSize] = useState(0);
  const working = useRef(false);
  const { width } = useWindowDimensions();
  const columns = width > 1000 ? 4 : width > 640 ? 3 : 2;

  async function look() {
    const pairs = await Promise.all(GAMES.map(async (g) => [g.id, await isReady(g)] as const));
    setReady(Object.fromEntries(pairs));
    setSize(await Arcade.sizeOnDisk());
    setChecked(true);
    return Object.fromEntries(pairs) as Record<string, boolean>;
  }
  useEffect(() => { look(); }, []);

  async function sync(list: Game[], refresh: boolean) {
    if (working.current) return;
    working.current = true;
    setNote('');
    const failed: string[] = [], updated: string[] = [];
    try {
      for (const [i, g] of list.entries()) {
        const r = await syncGame(g, refresh, (p) => setBusy({ ...p, count: list.length > 1 ? `${i + 1} of ${list.length}` : '' }));
        if (r.failed.length) failed.push(g.name); else if (r.changed) updated.push(g.name);
      }
    } finally {
      working.current = false;
      setBusy(null);
    }
    const now = await look();
    const missing = failed.filter((n) => !now[GAMES.find((g) => g.name === n)!.id]);
    setNote(missing.length ? `Didn't finish: ${missing.join(', ')}. Check your signal and tap again.`
      : refresh ? (updated.length ? `Updated: ${updated.join(', ')}` : 'Everything is up to date.') : '');
    return now;
  }

  async function open(g: Game) {
    if (working.current) return;
    if (g.locked && !Arcade.unlocked() && !ready[g.id]) return setAsking(true);
    if (ready[g.id]) return setPlaying(g);
    const now = await sync([g], false);
    if (now?.[g.id]) setPlaying(g);
  }

  if (playing) {
    return (
      <SafeAreaProvider>
        <Player game={playing} onExit={(crashed) => {
          setPlaying(null);
          if (crashed) Alert.alert(`${playing.name} closed`, 'The iPhone ran out of memory for it. Close other apps and open it again.');
        }} />
      </SafeAreaProvider>
    );
  }

  const open_ = GAMES.filter((g) => !g.locked || Arcade.unlocked());
  const missing = open_.filter((g) => !ready[g.id]);
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <SafeAreaView style={{ flex: 1, backgroundColor: '#0c0d14' }}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
          <Text style={s.h1}>Games</Text>
          {busy ? (
            <View style={s.panel}>
              <Text style={s.panelText}>Getting {busy.name} {busy.count && `(${busy.count})`}</Text>
              <View style={s.track}><View style={[s.fill, { width: `${Math.min(100, (busy.done / busy.total) * 100)}%` }]} /></View>
            </View>
          ) : checked && missing.length > 0 ? (
            <Pressable style={s.big} onPress={() => sync(missing, false)}>
              <Text style={s.bigText}>{missing.length === open_.length ? 'Download all games' : `Download ${missing.length} more`}</Text>
              <Text style={s.bigSub}>Then they play with no signal. Use Wi-Fi.</Text>
            </Pressable>
          ) : null}
          {!!note && <Text style={s.note}>{note}</Text>}
          <View style={s.grid}>
            {GAMES.map((g) => (
              <Pressable key={g.id} onPress={() => open(g)} accessibilityRole="button" style={({ pressed }) => [s.card, { width: (width - 32 - 12 * (columns - 1)) / columns, borderColor: g.color, opacity: pressed ? 0.7 : 1 }]}>
                <View style={s.cardTop}>
                  <Text style={{ fontSize: 34 }}>{g.emoji}</Text>
                  <Text style={[s.state, ready[g.id] && { color: '#7CFF6B' }]}>{ready[g.id] ? '●' : g.locked && !Arcade.unlocked() ? 'Locked' : '↓'}</Text>
                </View>
                <Text style={s.name}>{g.name}</Text>
                <Text style={s.tag}>{g.tag}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable style={s.quiet} disabled={!!busy} onPress={() => sync(open_, true)}><Text style={s.quietText}>Check for game updates</Text></Pressable>
          {size > 0 && <Text style={s.foot}>{Math.round(size / 1e6)} MB on this phone. Green dot means it plays offline.</Text>}
        </ScrollView>
      </SafeAreaView>
      <Unlock show={asking} onDone={(ok) => { setAsking(false); if (ok) sync(GAMES.filter((g) => g.locked), false); }} />
    </SafeAreaProvider>
  );
}

function Player({ game, onExit }: { game: Game; onExit: (crashed: boolean) => void }) {
  useKeepAwake();
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 2500); return () => clearTimeout(t); }, [armed]);
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <StatusBar hidden />
      <ArcadeView style={{ flex: 1 }} path={game.path} patches={game.patches ?? []} script={game.id === 'duo' ? HOST_SCRIPT : ''} onExit={(e) => onExit(!!e.nativeEvent.crashed)} />
      {/* Two taps, so a stray thumb mid-game doesn't quit. It sits at the edge, clear of the games' own buttons. */}
      <Pressable hitSlop={6} onPress={() => (armed ? onExit(false) : setArmed(true))} accessibilityLabel="Leave game" style={[s.exit, armed && s.exitOn]}>
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: armed ? 14 : 13 }}>{armed ? 'Leave game?' : '‹'}</Text>
      </Pressable>
    </View>
  );
}

function Unlock({ show, onDone }: { show: boolean; onDone: (ok: boolean) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const go = async () => {
    try {
      if (await Arcade.login(text.trim())) { setText(''); setError(''); onDone(true); } else setError("That password didn't work.");
    } catch { setError('No connection. Try again with signal.'); }
  };
  return (
    <Modal visible={show} transparent animationType="fade" onRequestClose={() => onDone(false)}>
      <KeyboardAvoidingView behavior="padding" style={s.modal}>
        <View style={s.dialog}>
          <Text style={s.name}>Midnight Quarter</Text>
          <Text style={s.tag}>Type its password once. This phone remembers it.</Text>
          <TextInput style={s.input} secureTextEntry autoFocus value={text} onChangeText={setText} onSubmitEditing={go} placeholder="Password" placeholderTextColor="#777" />
          {!!error && <Text style={{ color: '#ff6b6b' }}>{error}</Text>}
          <Pressable style={s.big} onPress={go}><Text style={s.bigText}>Unlock and download</Text></Pressable>
          <Pressable style={s.quiet} onPress={() => onDone(false)}><Text style={s.quietText}>Cancel</Text></Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  h1: { color: '#fff', fontSize: 34, fontWeight: '900' },
  panel: { backgroundColor: '#191b28', borderRadius: 16, padding: 16, gap: 10 },
  panelText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  track: { height: 8, borderRadius: 4, backgroundColor: '#2c2f44', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: '#7CFF6B' },
  big: { backgroundColor: '#7CFF6B', borderRadius: 16, padding: 15, alignItems: 'center' },
  bigText: { color: '#07120a', fontSize: 18, fontWeight: '800' },
  bigSub: { color: '#173a1a', fontSize: 14, marginTop: 2 },
  note: { color: '#ffd479', fontSize: 15 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { backgroundColor: '#161824', borderRadius: 18, borderWidth: 2, padding: 14, minHeight: 128, gap: 3 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  state: { color: '#8b8fa8', fontSize: 14, fontWeight: '700' },
  name: { color: '#fff', fontSize: 17, fontWeight: '800' },
  tag: { color: '#a5a9c0', fontSize: 14 },
  quiet: { minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  quietText: { color: '#8fb8ff', fontSize: 16, fontWeight: '600' },
  foot: { color: '#8b8fa8', fontSize: 13, textAlign: 'center' },
  exit: { position: 'absolute', left: 0, top: '46%', minWidth: 22, height: 48, borderTopRightRadius: 12, borderBottomRightRadius: 12, backgroundColor: '#00000066', alignItems: 'center', justifyContent: 'center' },
  exitOn: { backgroundColor: '#c62828', paddingHorizontal: 14 },
  modal: { flex: 1, backgroundColor: '#000000B0', justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: '#191b28', borderRadius: 20, padding: 20, gap: 12, maxWidth: 420, width: '100%', alignSelf: 'center' },
  input: { backgroundColor: '#0c0d14', color: '#fff', fontSize: 17, borderRadius: 12, padding: 13, borderWidth: 1, borderColor: '#3a3e57' },
});
