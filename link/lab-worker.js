/* Test versions of Noah's games, read from the public Games-App repo. Everything else comes from the live games site. */
const REPO = 'https://raw.githubusercontent.com/delnoa98/Games-App/main/lab/';
const HOST = 'games-lab.delnoa98.workers.dev';
export default {
  async fetch(req, env) {
    const p = new URL(req.url).pathname;
    if (req.method !== 'GET') return new Response('Not found', { status: 404 });
    if (p === '/tests.json' || p === '/light-bikes/' || p === '/dead-siege/') {
      const r = await fetch(REPO + (p === '/tests.json' ? 'tests.json' : p.slice(1) + 'index.html'), { cf: { cacheTtl: 60 } });
      if (!r.ok) return new Response('This test has ended.', { status: 404 });
      if (p === '/tests.json') return new Response(r.body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
      const html = (await r.text()).replace(/<head>/i, '<head><meta name="robots" content="noindex"><script>window.__GAME_HOST=' + JSON.stringify(HOST) + '</script>');
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
    }
    if (/^\/dead-siege\/(m\/[a-z0-9_]+\.glb|icon-\d+\.png|manifest\.json)$/.test(p)) return env.GAMES.fetch(new Request('https://games.delnoa98.workers.dev' + p));
    if (p === '/light-bikes' || p === '/dead-siege') return Response.redirect('https://' + HOST + p + '/', 301);
    return new Response('Not found', { status: 404 });
  },
};
