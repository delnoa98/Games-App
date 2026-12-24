import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Arcade } from '../modules/arcade';
import { showCode, type useSaves } from './useSaves';

export const MOVE_PAGE = 'https://games.delnoa98.workers.dev/preview/pocket-pitcher/move-saves.html';

export function Settings({ show, onClose, saves, size, onUpdate }: { show: boolean; onClose: () => void; saves: ReturnType<typeof useSaves>; size: number; onUpdate: () => void }) {
  const [text, setText] = useState(''), [typing, setTyping] = useState(false), [copied, setCopied] = useState(false);
  const words = { starting: 'Checking…', working: 'Backing up…', saved: 'Your progress is backed up.', offline: 'No connection. It will back up when you have signal.' }[saves.state];
  const use = () => Alert.alert('Use this backup?', 'Its progress replaces what this phone has for the same games.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Use it', onPress: async () => {
    if (await saves.useCode(text)) { setTyping(false); setText(''); } else Alert.alert("That code isn't right", 'It has 24 letters and numbers.');
  } }]);
  return (
    <Modal visible={show} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={s.sheet}>
          <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
            <Text style={s.title}>Saves</Text>
            <Text style={s.body}>{words}</Text>
            <Btn label="Bring in my Safari saves" main onPress={() => Linking.openURL(MOVE_PAGE)} />
            <Text style={s.dim}>Opens Safari, where you tap one button to send them here.</Text>
            <Text style={s.title}>Backup code</Text>
            <Text style={s.dim}>If you delete the app, it should find your saves by itself on this phone. Keep this code to be safe, or to use your saves on another device.</Text>
            <Pressable onPress={async () => { await Clipboard.setStringAsync(showCode(saves.code)); setCopied(true); }}><Text style={s.code}>{showCode(saves.code)}</Text><Text style={s.link}>{copied ? 'Copied' : 'Tap to copy'}</Text></Pressable>
            {typing ? (
              <>
                <TextInput style={s.input} value={text} onChangeText={setText} autoCapitalize="characters" autoCorrect={false} placeholder="Backup code" placeholderTextColor="#777" />
                <Btn label="Use this code" onPress={use} />
              </>
            ) : <Btn label="I have a code from another device" onPress={() => setTyping(true)} />}
            <Text style={s.title}>Games</Text>
            <Btn label="Check for game updates" onPress={onUpdate} />
            {size > 0 && <Text style={s.dim}>{Math.round(size / 1e6)} MB on this phone</Text>}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const Btn = ({ label, onPress, main }: { label: string; onPress: () => void; main?: boolean }) => (
  <Pressable style={[s.btn, main && { backgroundColor: '#7CFF6B', borderColor: '#7CFF6B' }]} onPress={onPress} accessibilityRole="button"><Text style={[s.btnText, main && { color: '#07120a' }]}>{label}</Text></Pressable>
);

export function Unlock({ show, onDone }: { show: boolean; onDone: (ok: boolean) => void }) {
  const [text, setText] = useState(''), [error, setError] = useState('');
  const go = async () => {
    try {
      if (await Arcade.login(text.trim())) { setText(''); setError(''); onDone(true); } else setError("That password didn't work.");
    } catch { setError('No connection. Try again with signal.'); }
  };
  return (
    <Modal visible={show} transparent animationType="fade" onRequestClose={() => onDone(false)}>
      <KeyboardAvoidingView behavior="padding" style={s.modal}>
        <View style={s.dialog}>
          <Text style={s.title}>Midnight Quarter</Text>
          <Text style={s.dim}>Type its password once. This phone remembers it.</Text>
          <TextInput style={s.input} secureTextEntry autoFocus value={text} onChangeText={setText} onSubmitEditing={go} placeholder="Password" placeholderTextColor="#777" />
          {!!error && <Text style={{ color: '#ff8080', fontSize: 15 }}>{error}</Text>}
          <Btn label="Unlock and download" main onPress={go} />
          <Btn label="Cancel" onPress={() => onDone(false)} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
const s = StyleSheet.create({
  sheet: { backgroundColor: '#191b28', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '88%', width: '100%', maxWidth: 640, alignSelf: 'center' },
  title: { color: '#fff', fontSize: 19, fontWeight: '800', marginTop: 4 },
  body: { color: '#fff', fontSize: 16 },
  dim: { color: '#b4b8cc', fontSize: 14, lineHeight: 20 },
  code: { color: '#7CFF6B', fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: 0.5 },
  link: { color: '#8fb8ff', fontSize: 15, fontWeight: '600', marginTop: 4 },
  btn: { minHeight: 48, borderRadius: 14, borderWidth: 1.5, borderColor: '#3a3e57', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  modal: { flex: 1, backgroundColor: '#000000B0', justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: '#191b28', borderRadius: 20, padding: 20, gap: 12, maxWidth: 420, width: '100%', alignSelf: 'center' },
  input: { backgroundColor: '#0c0d14', color: '#fff', fontSize: 17, borderRadius: 12, padding: 13, borderWidth: 1, borderColor: '#3a3e57' },
});
