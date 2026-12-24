import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { SaveEvent } from '../modules/arcade';
import { EMPTY, fromBackup, fromGame, fromSafari, outgoing, restored, type Book, type Item } from './book';
import { load, save } from './storage';

const SITE = 'https://app-sync.delnoa98.workers.dev';
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export type SaveState = 'starting' | 'working' | 'saved' | 'offline';
/** Kept in the iPhone's keychain, which outlives deleting the app, so reinstalling finds the old backup by itself. */
const KEY = 'games-backup-key', OPTS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
export const showCode = (k: string) => k.match(/.{4}/g)?.join('-') ?? k;

export function useSaves() {
  const [book, setBook] = useState<Book | null>(null);
  const [code, setCode] = useState('');
  const [state, setState] = useState<SaveState>('starting');
  const [checked, setChecked] = useState(false);
  const now = useRef<Book>(EMPTY), key = useRef(''), busy = useRef(false), again = useRef(false), timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const put = useCallback((b: Book) => { if (b === now.current) return; now.current = b; setBook(b); save('book', b).catch(() => {}); }, []);

  const sync = useCallback(async () => {
    if (!key.current) return;
    if (busy.current) { again.current = true; return; }
    busy.current = true; setState('working');
    const used = key.current, stop = new AbortController(), limit = setTimeout(() => stop.abort(), 20000);
    try {
      for (let more = true; more;) {
        const sent = outgoing(now.current);
        const r = await fetch(`${SITE}/sync/games`, { method: 'POST', signal: stop.signal, headers: { 'content-type': 'application/json', 'x-key': used }, body: JSON.stringify({ since: now.current.rev, items: sent }) });
        if (!r.ok) throw new Error(String(r.status));
        const a = (await r.json()) as { rev: number; items: Item[]; more: boolean };
        if (used !== key.current) { again.current = true; return; }
        const first = !now.current.pulled;
        put(fromBackup(now.current, sent, a.rev, a.items, a.more));
        more = a.more || (first && now.current.dirty.length > 0);
      }
      setState('saved');
    } catch { setState('offline'); }
    finally { clearTimeout(limit); busy.current = false; setChecked(true); if (again.current) { again.current = false; sync(); } }
  }, [put]);
  const soon = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(sync, 8000); }, [sync]);

  useEffect(() => {
    (async () => {
      const b = await load<Book>('book', EMPTY);
      let k = await SecureStore.getItemAsync(KEY, OPTS).catch(() => null);
      if (!k) {
        k = [...Crypto.getRandomBytes(24)].map((x) => ABC[x % 32]).join('');
        await SecureStore.setItemAsync(KEY, k, OPTS).catch(() => {});
      }
      key.current = k; setCode(k); now.current = b; setBook(b);
      sync();
    })();
    const sub = AppState.addEventListener('change', (s) => { if (s !== 'inactive') sync(); });
    return () => { sub.remove(); clearTimeout(timer.current); };
  }, [sync]);

  return {
    book, code, state,
    /** Wait for the backup's first answer (or no signal) before a new install opens a game. */
    ready: !!book && (book.pulled || checked) && !book.restore.length,
    onSaves: (e: SaveEvent) => { const b = fromGame(now.current, e, Date.now()); if (b !== now.current) { put(b); soon(); } },
    onRestored: (ids: string[]) => put(restored(now.current, ids)),
    /** If the phone refuses to take a value back, don't lock the games over it; it's still in the backup. */
    giveUp: () => put(restored(now.current, now.current.restore)),
    sync,
    async getMove(token: string): Promise<Item[] | null> {
      const r = await fetch(`${SITE}/move/${token}`);
      return r.ok ? ((await r.json()) as { items: Item[] }).items : null;
    },
    takeMove: (items: Item[]) => { put(fromSafari(now.current, items, Date.now())); sync(); },
    async useCode(text: string) {
      const k = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!/^[A-Z2-9]{24}$/.test(k)) return false;
      await SecureStore.setItemAsync(KEY, k, OPTS);
      key.current = k; setCode(k);
      // The other phone's saves win; whatever only exists here is added to them.
      put({ ...now.current, rev: 0, pulled: false, dirty: Object.keys(now.current.items) });
      sync();
      return true;
    },
  };
}
