/* Backups for Noah's phone apps. Every record is {id, u: when it changed, d: value or null if deleted}; the newest change wins.
   The Sales Kit's map uses the kit's own passcode, checked by the kit itself. Games use a long random key made on the phone. */
const cors = { 'access-control-allow-origin': 'https://games.delnoa98.workers.dev', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' };
const J = (o, status = 200, extra = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });
const MAX = 9e6;
const hex = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function body(req) {
  if (Number(req.headers.get('content-length')) > MAX) return null;
  const t = await req.text();
  if (t.length > MAX) return null;
  try { return JSON.parse(t); } catch { return null; }
}
const clean = (list) => Array.isArray(list) && list.length <= 20000 && list.every((i) => i && typeof i.id === 'string' && i.id && i.id.length <= 200 && Number.isFinite(i.u) && (i.d === null || typeof i.d === 'string') && (i.d || '').length < 1.8e6);
export default {
  async fetch(req, env) {
    const { pathname: p } = new URL(req.url);
    const vault = (name) => env.VAULT.get(env.VAULT.idFromName(name));
    if (p === '/sync/kit' && req.method === 'POST') {
      const ok = await env.KIT.fetch('https://kit/api/viewed', { headers: { 'x-kit-code': req.headers.get('x-kit-code') || '' } });
      if (ok.status === 401) return J({ error: 'passcode' }, 401);
      if (!ok.ok) return J({ error: 'kit' }, 502);
      const b = await body(req);
      return b && clean(b.items) ? J(await vault('kit').sync(b.items, Number(b.since) || 0)) : J({ error: 'bad' }, 400);
    }
    if (p === '/sync/games' && req.method === 'POST') {
      const key = req.headers.get('x-key') || '';
      if (!/^[A-Z2-9]{24}$/.test(key)) return J({ error: 'key' }, 401);
      const b = await body(req);
      return b && clean(b.items) ? J(await vault('g:' + (await hex(key))).sync(b.items, Number(b.since) || 0)) : J({ error: 'bad' }, 400);
    }
    if (p === '/move' && req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (p === '/move' && req.method === 'POST') {
      const b = await body(req);
      if (!b || !clean(b.items) || !b.items.length) return J({ error: 'bad' }, 400, cors);
      const token = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
      await vault('m:' + token).sync(b.items, 0, 15 * 60e3);
      return J({ token }, 200, cors);
    }
    const m = /^\/move\/([0-9a-f]{32})$/.exec(p);
    if (m && req.method === 'GET') { const r = await vault('m:' + m[1]).peek(); return r.length ? J({ items: r }) : J({ error: 'expired' }, 404); }
    return new Response('Not found', { status: 404 });
  },
};
import { DurableObject } from 'cloudflare:workers';
export class Vault extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.ready = false;
  }
  table() { if (!this.ready) { this.sql.exec('CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, u REAL, d TEXT, rev INTEGER)'); this.sql.exec('CREATE INDEX IF NOT EXISTS by_rev ON items (rev)'); this.ready = true; } }
  async sync(items, since, ttl) {
    this.table();
    const out = this.ctx.storage.transactionSync(() => {
      let rev = this.sql.exec('SELECT COALESCE(MAX(rev),0) r FROM items').one().r;
      // A phone whose clock runs ahead must not win every later edit.
      const cap = Date.now() + 60e3;
      for (const i of items) {
        const u = Math.min(i.u, cap), old = this.sql.exec('SELECT u FROM items WHERE id=?', i.id).toArray()[0];
        if (!old || u > old.u) this.sql.exec('INSERT OR REPLACE INTO items (id,u,d,rev) VALUES (?,?,?,?)', i.id, u, i.d, ++rev);
      }
      // A backup that was wiped or restored has a lower number than the phone remembers: send everything.
      const from = since > rev ? 0 : since;
      const rows = [], all = this.sql.exec('SELECT id,u,d,rev FROM items WHERE rev>? ORDER BY rev', from);
      let size = 0, last = from;
      for (const r of all) { if (size > 8e6) break; size += (r.d || '').length + 100; last = r.rev; rows.push({ id: r.id, u: r.u, d: r.d }); }
      return { rev: rows.length ? last : rev, items: rows, more: last < rev && rows.length > 0 };
    });
    if (ttl) await this.ctx.storage.setAlarm(Date.now() + ttl);
    return out;
  }
  async peek() {
    // Asking about a token that never existed shouldn't leave an empty table behind.
    if (!(await this.ctx.storage.getAlarm())) return [];
    this.table();
    return this.sql.exec('SELECT id,u,d FROM items').toArray();
  }
  async alarm() { await this.ctx.storage.deleteAll(); this.ready = false; }
}
