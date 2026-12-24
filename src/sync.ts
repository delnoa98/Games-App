import { Arcade } from '../modules/arcade';
import type { Game } from './games';
import { filesIn, fontsIn } from './scan';

export type Progress = { done: number; total: number; name: string };
export type Result = { changed: boolean; failed: string[]; locked: boolean };

/** Puts one game on the phone. With refresh on, its page and code are checked again; big art files are kept. */
export async function syncGame(g: Game, refresh: boolean, tick: (p: Progress) => void, source: string | null = null): Promise<Result> {
  if (g.locked && !Arcade.unlocked()) return { changed: false, failed: [], locked: true };
  const failed: string[] = [];
  let changed = false, done = 0, total = g.files.length + 1;
  const get = async (path: string, again: boolean) => {
    const from = path === g.path ? source : null;
    try { if (await Arcade.download(path, again, from)) changed = true; }
    catch (e) {
      if (String(e).includes('locked')) throw new Error('locked');
      try { if (await Arcade.download(path, again, from)) changed = true; } catch { failed.push(path); }
    }
    tick({ done: ++done, total, name: g.name });
  };
  const all = async (paths: string[], again: boolean) => {
    const queue = [...new Set(paths)];
    await Promise.all(Array.from({ length: 4 }, async () => { for (let p = queue.shift(); p; p = queue.shift()) await get(p, again); }));
  };
  try {
    await get(g.path, refresh);
    // Built games rename their code file with every update, so the names are read from the page itself.
    const code = filesIn((await Arcade.readText(g.path)) ?? '', g.path).filter((f) => !g.files.includes(f));
    total += code.length;
    await all([...code, ...g.files], false);
    const fonts = (await Promise.all(g.files.filter((f) => f.startsWith('_ext/fonts.googleapis.com')).map(async (f) => fontsIn((await Arcade.readText(f)) ?? '')))).flat();
    total += fonts.length;
    await all(fonts, false);
  } catch { return { changed, failed, locked: true }; }
  return { changed, failed, locked: false };
}

/** Fonts are a nicety: a game with everything else still plays with no signal. */
export async function isReady(g: Game) {
  const need = [g.path, ...filesIn((await Arcade.readText(g.path)) ?? '', g.path), ...g.files.filter((f) => !f.includes('fonts.googleapis.com'))];
  return (await Arcade.has([...new Set(need)])).every(Boolean);
}

/** Test versions: a small list on the site says which games to load from a test page. It empties once a game goes live. */
export async function testPages(): Promise<Record<string, string>> {
  try { await Arcade.download(LIST, true, null); } catch { /* no signal: use the last list */ }
  try { return JSON.parse((await Arcade.readText(LIST)) ?? '{}') as Record<string, string>; } catch { return {}; }
}
const LIST = '_ext/games-lab.delnoa98.workers.dev/tests.json';
