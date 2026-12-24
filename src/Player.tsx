import { useKeepAwake } from 'expo-keep-awake';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ArcadeView, type SaveEvent } from '../modules/arcade';
import CONTROLS from './controls.json';
import { FOLD } from './fold';
import type { Game } from './games';
import { HOST_SCRIPT } from './hostScript';
import { PAD_SCRIPT, PAD_START } from './padScript';

const folder = (g: Game) => g.path.split('/')[0];
export const controlsFor = (g: Game): string[][] => (CONTROLS as Record<string, string[][]>)[folder(g)] ?? [];

export function Player({ game, onExit, onSaves }: { game: Game; onExit: (crashed: boolean) => void; onSaves: (e: SaveEvent) => void }) {
  useKeepAwake();
  const [armed, setArmed] = useState(false), [help, setHelp] = useState(false);
  const controls = controlsFor(game);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 2500); return () => clearTimeout(t); }, [armed]);
  useEffect(() => { if (!help) return; const t = setTimeout(() => setHelp(false), 6000); return () => clearTimeout(t); }, [help]);
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <StatusBar hidden />
      <ArcadeView style={{ flex: 1 }} path={game.path} patches={game.patches ?? []} controls={FOLD[folder(game)] ?? []}
        startScript={controls.length ? PAD_START : ''} script={game.id === 'duo' ? HOST_SCRIPT : controls.length ? PAD_SCRIPT : ''}
        onSaves={(e) => onSaves(e.nativeEvent)} onPad={(e) => setHelp(e.nativeEvent.connected)} onExit={(e) => onExit(!!e.nativeEvent.crashed)} />
      {help && (
        <Pressable style={s.help} onPress={() => setHelp(false)}>
          <Text style={s.title}>Controller connected</Text>
          <View style={s.keys}>{controls.map(([k, what]) => <Text key={k} style={s.key}><Text style={{ fontWeight: '800', color: '#7CFF6B' }}>{k}</Text>  {what}</Text>)}</View>
        </Pressable>
      )}
      {/* Two taps, so a stray thumb mid-game doesn't quit. */}
      <Pressable hitSlop={6} onPress={() => (armed ? onExit(false) : setArmed(true))} accessibilityLabel="Leave game" style={[s.exit, armed && s.exitOn]}>
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: armed ? 14 : 13 }}>{armed ? 'Leave game?' : '‹'}</Text>
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  exit: { position: 'absolute', left: 0, top: '46%', minWidth: 22, height: 48, borderTopRightRadius: 12, borderBottomRightRadius: 12, backgroundColor: '#00000066', alignItems: 'center', justifyContent: 'center' },
  exitOn: { backgroundColor: '#c62828', paddingHorizontal: 14 },
  help: { position: 'absolute', top: 20, alignSelf: 'center', maxWidth: 560, backgroundColor: '#0c0d14ee', borderRadius: 18, padding: 16, gap: 8 },
  title: { color: '#fff', fontSize: 17, fontWeight: '800', textAlign: 'center' },
  keys: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, columnGap: 16, justifyContent: 'center' },
  key: { color: '#e4e6f2', fontSize: 14 },
});
