/* Introduces two phones for Duo Arcade. It only passes the setup messages; the game itself goes phone to phone. */
const PAGE = "__PAGE__";
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/ws') {
      const room = u.searchParams.get('room') || '', role = u.searchParams.get('role');
      if (!/^[BCDFGHJKLMNPQRSTVWXZ]{5}$/.test(room) || !['host', 'guest'].includes(role)) return new Response('Bad room', { status: 400 });
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
      return env.PAIR.get(env.PAIR.idFromName(room)).fetch(req);
    }
    if (u.pathname !== '/' && !/^\/[A-Za-z]{5}$/.test(u.pathname)) return new Response('Not found', { status: 404 });
    return new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' } });
  },
};
export class Pair {
  constructor(state) { this.state = state; }
  async fetch(req) {
    const role = new URL(req.url).searchParams.get('role'), [client, server] = Object.values(new WebSocketPair());
    const reply = (m) => { server.accept(); server.send(JSON.stringify(m)); server.close(1000, m.t); return new Response(null, { status: 101, webSocket: client }); };
    const host = this.state.getWebSockets('host')[0];
    if (role === 'guest' && !host) return reply({ t: 'nohost' });
    // A phone that reloads or drops off comes back as a new connection, so the newest one wins.
    for (const old of this.state.getWebSockets(role)) old.close(1000, 'replaced');
    this.state.acceptWebSocket(server, [role]);
    if (role === 'guest') host.send('{"t":"guest"}');
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > 60000) return;
    const to = this.state.getTags(ws).includes('host') ? 'guest' : 'host';
    for (const w of this.state.getWebSockets(to)) try { w.send(msg); } catch {}
  }
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch {} }
  webSocketError() {}
}
