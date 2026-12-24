import assert from 'node:assert/strict'; import fs from 'node:fs';
import { GAMES } from '../src/games'; import { EMPTY, fromBackup, fromGame, fromSafari, outgoing, ownersOf, restored, type Book, type Item } from '../src/book'; import { filesIn, fontsIn } from '../src/scan';
const S = '/home/claude/study/';
assert.deepEqual(filesIn(fs.readFileSync(S + 'gamesrepo/money-rack/index.html', 'utf8'), 'money-rack/'), ['money-rack/assets/index-Cpu9dxKv.js']);
assert.deepEqual(filesIn(fs.readFileSync(S + 'gamesrepo/quickscope-ops/index.html', 'utf8'), 'quickscope-ops/'), ['quickscope-ops/lib/three.min.js', 'quickscope-ops/lib/GLTFLoader.js']);
assert.deepEqual(filesIn(fs.readFileSync(S + 'gridiron.html', 'utf8'), 'gridiron-mobile/'), []);
assert.deepEqual(fontsIn('/* latin-ext */ @font-face { src: url(https://fonts.gstatic.com/a.woff2) } /* latin */ @font-face { src: url(https://fonts.gstatic.com/b.woff2) }'), ['_ext/fonts.gstatic.com/b.woff2']);
const src: Record<string, string> = { gridiron: fs.readFileSync(S + 'gridiron.html', 'utf8'), rack: fs.readFileSync(S + 'gamesrepo/money-rack/assets/index-Cpu9dxKv.js', 'utf8') };
for (const g of GAMES) if (src[g.id]) for (const p of g.patches ?? []) { assert.equal(src[g.id].split(p[1]).length, 2, p[1]); }
const grid = GAMES.find((g) => g.id === 'gridiron')!; for (const f of grid.files.filter((f) => f.startsWith('_ext/'))) assert.ok(src.gridiron.includes('https://' + f.slice(5)), f);
const sw = fs.readFileSync(S + 'gamesrepo/sideways-club/index.html', 'utf8'); for (const f of GAMES.find((g) => g.id === 'sideways')!.files) assert.ok(sw.includes('https://' + f.slice(5)), f);
// Saves: play, back up, delete the app, reinstall, get them back
let store = new Map<string, Item & { rev: number }>(), top = 0;
const server = (items: Item[], since: number) => { for (const i of items) { const o = store.get(i.id); if (!o || i.u > o.u) store.set(i.id, { ...i, rev: ++top }); } return { rev: top, items: [...store.values()].filter((i) => i.rev > since).map(({ id, u, d }) => ({ id, u, d })) }; };
const go = (b: Book) => { for (let n = 0; n < 2; n++) { const out = outgoing(b), a = server(out, b.rev); b = fromBackup(b, out, a.rev, a.items, false); } return b; };
let b = go(EMPTY); b = fromGame(b, { all: true, set: { duoArcade: 'v1', ds_prog: 'x' }, gone: [] }, 100); assert.deepEqual(b.dirty, ['duoArcade', 'ds_prog']); b = go(b); assert.deepEqual([b.dirty, b.restore], [[], []]);
b = go(fromGame(b, { all: false, set: { duoArcade: 'v2' }, gone: ['ds_prog'] }, 200));
let n = fromGame(EMPTY, { all: false, set: { duoArcade: 'fresh' }, gone: [] }, 9e9); assert.equal(outgoing(n).length, 0); n = go(n); assert.equal(n.items.duoArcade.d, 'v2'); assert.ok(n.restore.includes('duoArcade'));
assert.equal(fromGame(n, { all: true, set: { duoArcade: 'fresh' }, gone: [] }, 9.1e9), n); n = restored(n, n.restore); n = fromGame(n, { all: true, set: {}, gone: [] }, 9.2e9); assert.equal(n.items.duoArcade.d, 'v2');
n = go(fromSafari(n, [{ id: 'duoArcade', u: 1, d: 'safari' }, { id: 'lb_x', u: 1, d: '1' }], 300)); assert.deepEqual(n.restore, ['duoArcade', 'lb_x']); assert.deepEqual(n.dirty, []); assert.equal(store.get('duoArcade')!.d, 'safari');
assert.deepEqual(ownersOf(['ds_a', 'ds_b', 'gridiron-mobile-v1', 'zzz']), ['Dead Siege', 'Gridiron Mobile']);
console.log('ok', GAMES.length, 'games', GAMES.flatMap((g) => g.files).length, 'files');
