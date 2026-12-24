import assert from 'node:assert/strict'; import fs from 'node:fs';
import { GAMES } from '../src/games'; import { filesIn, fontsIn } from '../src/scan';
const S = '/home/claude/study/';
assert.deepEqual(filesIn(fs.readFileSync(S + 'gamesrepo/money-rack/index.html', 'utf8'), 'money-rack/'), ['money-rack/assets/index-Cpu9dxKv.js']);
assert.deepEqual(filesIn(fs.readFileSync(S + 'gamesrepo/quickscope-ops/index.html', 'utf8'), 'quickscope-ops/play.html'), ['quickscope-ops/lib/three.min.js', 'quickscope-ops/lib/GLTFLoader.js']);
assert.deepEqual(filesIn(fs.readFileSync(S + 'gridiron.html', 'utf8'), 'gridiron-mobile/'), []);
assert.deepEqual(fontsIn('/* latin-ext */ @font-face { src: url(https://fonts.gstatic.com/a.woff2) } /* latin */ @font-face { src: url(https://fonts.gstatic.com/b.woff2) }'), ['_ext/fonts.gstatic.com/b.woff2']);
const src: Record<string, string> = { gridiron: fs.readFileSync(S + 'gridiron.html', 'utf8'), rack: fs.readFileSync(S + 'gamesrepo/money-rack/assets/index-Cpu9dxKv.js', 'utf8') };
for (const g of GAMES) if (src[g.id]) for (const p of g.patches ?? []) { assert.equal(src[g.id].split(p[1]).length, 2, p[1]); }
const grid = GAMES.find((g) => g.id === 'gridiron')!; for (const f of grid.files.filter((f) => f.startsWith('_ext/'))) assert.ok(src.gridiron.includes('https://' + f.slice(5)), f);
const sw = fs.readFileSync(S + 'gamesrepo/sideways-club/index.html', 'utf8'); for (const f of GAMES.find((g) => g.id === 'sideways')!.files) assert.ok(sw.includes('https://' + f.slice(5)), f);
console.log('ok', GAMES.length, 'games', GAMES.flatMap((g) => g.files).length, 'files');
