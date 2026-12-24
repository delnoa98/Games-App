/** The app's own copy of every game's saves, so they can be backed up and put back. No phone code here: see scripts/test.ts. */
export type Item = { id: string; u: number; d: string | null };
export type Book = {
  items: Record<string, { u: number; d: string | null }>;
  /** changed here, not sent yet */ dirty: string[];
  /** arrived from the backup or Safari, not put into the games yet */ restore: string[];
  rev: number;
  /** false until the first answer from the backup: before that, a brand-new install must not beat the old saves */ pulled: boolean;
};
export const EMPTY: Book = { items: {}, dirty: [], restore: [], rev: 0, pulled: false };
const add = (list: string[], ids: string[]) => [...new Set([...list, ...ids])];
const without = (list: string[], ids: string[]) => list.filter((x) => !ids.includes(x));

export function fromGame(b: Book, e: { all: boolean; set: Record<string, string>; gone: string[] }, now: number): Book {
  const items = { ...b.items }, changed: string[] = [];
  const put = (id: string, d: string | null) => {
    if (items[id] ? items[id].d === d : d === null) return;
    // Waiting to be restored means the game hasn't seen the right value yet, so what it says is old news.
    if (b.restore.includes(id)) return;
    items[id] = { u: Math.max(now, (items[id]?.u ?? 0) + 1), d }; changed.push(id);
  };
  for (const [k, v] of Object.entries(e.set)) put(k, v);
  // Only a real delete counts. A game opening with nothing saved (a fresh install) says nothing about old saves.
  if (!e.all) for (const k of e.gone) put(k, null);
  return changed.length ? { ...b, items, dirty: add(b.dirty, changed) } : b;
}

export const outgoing = (b: Book): Item[] => (b.pulled ? b.dirty : []).filter((id) => b.items[id]).map((id) => ({ id, ...b.items[id] }));

export function fromBackup(b: Book, sent: Item[], rev: number, list: Item[], more: boolean): Book {
  const items = { ...b.items };
  let dirty = without(b.dirty, sent.filter((s) => b.items[s.id]?.u === s.u).map((s) => s.id)), restore = b.restore;
  for (const i of list) {
    const mine = items[i.id];
    if (mine && mine.d === i.d) { items[i.id] = { u: Math.max(mine.u, i.u), d: i.d }; continue; }
    if (b.pulled && mine && mine.u >= i.u) continue;
    items[i.id] = { u: i.u, d: i.d };
    restore = add(restore, [i.id]); dirty = without(dirty, [i.id]);
  }
  return { items, dirty, restore, rev, pulled: b.pulled || !more };
}

export function fromSafari(b: Book, list: Item[], now: number): Book {
  const items = { ...b.items }, ids = list.filter((i) => i.d !== null).map((i) => i.id);
  for (const i of list) if (i.d !== null) items[i.id] = { u: Math.max(now, (items[i.id]?.u ?? 0) + 1), d: i.d };
  return { ...b, items, dirty: add(b.dirty, ids), restore: add(b.restore, ids) };
}
export const restored = (b: Book, ids: string[]): Book => ({ ...b, restore: without(b.restore, ids) });

const OWNERS: [RegExp, string][] = [
  [/^duoArcade$/, 'Duo Arcade'], [/^ds_/, 'Dead Siege'], [/^lb_/, 'Light Bikes'], [/^skyward\./, 'Skyward Aces'], [/^scrapTower/, 'Scrap Tower'],
  [/^mq|midnight/i, 'Midnight Quarter'], [/gridiron|^gm/i, 'Gridiron Mobile'], [/sideways|drift/i, 'Sideways Club'], [/orbit/i, 'Night Orbit'], [/quickscope|^qso|^qs/i, 'QuickScope Ops'], [/pitcher|^pp/i, 'Pocket Pitcher'], [/rack/i, 'Money Rack'],
];
export const ownersOf = (ids: string[]) => [...new Set(ids.map((id) => OWNERS.find(([r]) => r.test(id))?.[1]).filter((n): n is string => !!n))];
export const restoreScript = (b: Book) => `(function(){var m=${JSON.stringify(Object.fromEntries(b.restore.map((id) => [id, b.items[id]?.d ?? null]))).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')},ok=[];
for(var k in m){try{if(m[k]===null)localStorage.removeItem(k);else localStorage.setItem(k,m[k]);if(localStorage.getItem(k)===m[k])ok.push(k)}catch(e){}}
window.webkit.messageHandlers.arcade.postMessage({t:'restored',ok:ok})})()`;
