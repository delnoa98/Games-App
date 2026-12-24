/* Added to Duo Arcade inside the app. This phone runs the match and sends its picture to the second phone; the
   second phone sends back touches. Duo Arcade itself isn't changed. Uses the game's own globals:
   cv, RW, RH, S, name, eng, cur, curId, GAMES, startGame, fwd, resize, buildMenu, toMenu. */
(function () {
  if (typeof GAMES === 'undefined' || typeof fwd !== 'function' || window.__duoLink) return;
  var BASE = window.__DUO_LINK || 'https://duo-link.delnoa98.workers.dev';
  var SECRET = ['ship', 'hang']; // each player must not see the other's screen in these
  var ws = null, pc = null, ch = null, code = '', on = false, touching = {}, timer = 0, last = '', upright = {}, failT = 0, realDpr = window.devicePixelRatio, retry = 0;
  window.__duoLink = { get state() { return { on: on, code: code, channel: ch && ch.readyState }; } };

  var css = document.createElement('style');
  css.textContent = '#dlBtn{display:block;width:100%;margin:14px 0 4px;padding:14px;border-radius:14px;border:2px solid #7CFF6B;background:rgba(124,255,107,.12);color:#fff;font:800 17px system-ui}' +
    '#dl{position:fixed;inset:0;z-index:99;background:rgba(7,6,15,.94);display:none;align-items:center;justify-content:center;padding:24px;color:#fff;font:600 16px/1.45 system-ui;text-align:center}' +
    '#dl.show{display:flex}#dl .b{max-width:340px;width:100%}#dl .c{font:900 46px system-ui;letter-spacing:8px;color:#7CFF6B;margin:10px 0 10px 8px}#dl p{margin:8px 0;color:#c9c5ec}' +
    '#dl button{display:block;width:100%;margin-top:12px;padding:14px;border-radius:14px;border:0;font:800 17px system-ui;background:#7CFF6B;color:#07060f}#dl button.o{background:none;border:2px solid #6d6896;color:#fff}' +
    'body.linked .card.solo{opacity:.35}';
  document.head.appendChild(css);
  var btn = document.createElement('button'); btn.id = 'dlBtn'; btn.textContent = 'Play on two phones';
  var h = document.querySelector('#menu .players'); h.parentNode.insertBefore(btn, h.nextSibling);
  var box = document.createElement('div'); box.id = 'dl';
  box.innerHTML = '<div class="b"><div id="dlT"></div><div class="c" id="dlC"></div><p id="dlP"></p><button id="dlS">Send the link</button><button id="dlX" class="o">Cancel</button></div>';
  document.body.appendChild(box);
  var $id = function (i) { return document.getElementById(i); };
  function panel(title, text, share) { $id('dlT').textContent = title; $id('dlC').textContent = code; $id('dlP').textContent = text; $id('dlS').style.display = share ? '' : 'none'; $id('dlX').textContent = on ? 'Close' : 'Cancel'; box.classList.add('show'); }

  btn.onclick = function () {
    if (ws || pc) { if (on) { panel('Two phones connected', 'Pick any game. Tap Disconnect to go back to one phone.', false); $id('dlX').textContent = 'Disconnect'; } else panel('Waiting for the other phone', 'Open the link on the other phone.', true); return; }
    var abc = 'BCDFGHJKLMNPQRSTVWXZ', r = crypto.getRandomValues(new Uint8Array(5)); code = '';
    for (var i = 0; i < 5; i++) code += abc[r[i] % 20];
    connect(); panel('Your code', 'On the other phone, open the link or go to ' + BASE.replace(/^https?:\/\//, '') + ' and type this code.', true);
  };
  $id('dlS').onclick = function () { var u = BASE + '/' + code; if (window.__arcade) window.__arcade({ t: 'share', url: u }); else if (navigator.share) navigator.share({ url: u }).catch(function () {}); };
  $id('dlX').onclick = function () { if (this.textContent !== 'Close') stop(); box.classList.remove('show'); };

  function connect() {
    var s = ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/ws?role=host&room=' + code);
    s.onopen = function () { retry = 0; };
    s.onmessage = function (e) { var m; try { m = JSON.parse(e.data); } catch (x) { return; } signal(m); };
    s.onclose = function () { if (ws !== s) return; ws = null; if (code && !on && retry++ < 5) setTimeout(function () { if (code && !ws) connect(); }, 1000 * retry); else if (code && !on) panel('No connection', 'Two-phone play needs internet to connect. Check your signal and try again.', false); };
  }
  function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }

  function signal(m) {
    if (m.t === 'guest') return offer();
    if (!pc) return;
    if (m.t === 'answer') pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }).catch(function () {});
    if (m.t === 'ice' && m.c) pc.addIceCandidate(m.c).catch(function () {});
  }
  function offer() {
    closePeer();
    layout(true);
    var p = pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] });
    var stream = cv.captureStream(60);
    stream.getVideoTracks().forEach(function (t) { try { t.contentHint = 'motion'; } catch (e) {} p.addTrack(t, stream); });
    ch = p.createDataChannel('duo');
    ch.onopen = function () { clearTimeout(failT); on = true; last = ''; box.classList.remove('show'); btn.textContent = 'Two phones connected'; document.body.classList.add('linked'); mark(); push(); clearInterval(timer); timer = setInterval(push, 150); tune(p); };
    ch.onclose = function () { if (pc === p) lost(); };
    ch.onmessage = function (e) { var m; try { m = JSON.parse(e.data); } catch (x) { return; } input(m); };
    p.onicecandidate = function (e) { if (e.candidate) send({ t: 'ice', c: e.candidate.toJSON() }); };
    var gone = 0; p.onconnectionstatechange = function () { clearTimeout(gone); if (pc !== p) return; if (p.connectionState === 'failed') lost(true); if (p.connectionState === 'disconnected') gone = setTimeout(function () { if (pc === p) lost(); }, 4000); };
    p.createOffer().then(function (o) { return p.setLocalDescription(o); }).then(function () { send({ t: 'offer', sdp: p.localDescription.sdp }); });
    panel('Connecting…', 'The other phone found you.', false);
    clearTimeout(failT); failT = setTimeout(function () { if (!on) lost(true); }, 15000);
  }
  function tune(p) { p.getSenders().forEach(function (s) { if (!s.track) return; var q = s.getParameters(); if (!q.encodings || !q.encodings.length) return; q.encodings[0].maxBitrate = 8e6; q.encodings[0].maxFramerate = 60; q.degradationPreference = 'maintain-framerate'; s.setParameters(q).catch(function () {}); }); }

  /* Linked play always draws upright, so the other phone's view is a plain half turn, and at 2x so video keeps up. */
  function layout(yes) {
    for (var k in GAMES) { if (yes) { if (!(k in upright)) upright[k] = GAMES[k].upright; GAMES[k].upright = true; } else if (k in upright) GAMES[k].upright = upright[k]; }
    if (!yes) upright = {};
    try { Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: function () { return yes ? Math.min(2, realDpr) : realDpr; } }); } catch (e) {}
    window.dispatchEvent(new Event('resize'));
  }
  function mark() { document.querySelectorAll('#gTB .card').forEach(function (b, i) { var ids = Object.keys(GAMES).filter(function (k) { return GAMES[k].turn; }); b.classList.toggle('solo', on && SECRET.indexOf(ids[i]) >= 0); }); }
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('.card.solo'); if (b && on) { e.preventDefault(); e.stopImmediatePropagation(); panel('One phone only', 'This game hides things from each player, so it still needs passing one phone.', false); $id('dlC').textContent = ''; } }, true);

  function input(m) {
    if (m.t === 'again') { if (eng.state === 'result' && curId) startGame(curId); return; }
    if (['down', 'move', 'up'].indexOf(m.t) < 0 || !isFinite(m.x) || !isFinite(m.y)) return;
    var id = 'g' + String(m.i).slice(0, 12), x = Math.min(1, Math.max(0, m.x)), y = Math.min(1, Math.max(0, m.y));
    if (m.t === 'down') { if (!cur || (!GAMES[curId].turn && y > 0.5)) return; touching[id] = 1; }
    else if (!touching[id]) return;
    if (m.t === 'up') delete touching[id];
    fwd(m.t, { identifier: id, clientX: x * RW, clientY: y * RH });
  }
  function text(sel, q) { var e = document.querySelector(sel + ' ' + q); return e ? e.textContent.trim() : ''; }
  function push() {
    if (!ch || ch.readyState !== 'open') return;
    var res = eng.state === 'result' && document.getElementById('result').classList.contains('show');
    var m = { t: 's', st: res ? 'result' : eng.state === 'result' ? 'play' : eng.state, g: curId && GAMES[curId] ? GAMES[curId].name : '', a: RW / RH, host: name(0) };
    if (res) { m.big = text('#rTop', '.big'); m.sub = text('#rTop', '.det'); m.w = [S.wins[1], S.wins[0]]; }
    var j = JSON.stringify(m); if (j !== last) { last = j; ch.send(j); }
    mark();
  }
  function release() { for (var id in touching) fwd('up', { identifier: id, clientX: RW / 2, clientY: 0 }); touching = {}; }
  function closePeer() { clearInterval(timer); clearTimeout(failT); release(); var p = pc; pc = null; ch = null; on = false; if (p) p.close(); }
  function lost(failed) {
    closePeer(); if (!code) return;
    if (eng.state === 'play' || eng.state === 'countdown') pause();
    btn.textContent = 'Play on two phones'; document.body.classList.remove('linked'); mark();
    if (!ws) { retry = 0; connect(); }
    panel(failed ? 'Couldn’t connect' : 'Other phone left', failed ? 'Put both phones on the same Wi-Fi, or have one use the other’s hotspot, then open the link again.' : 'They can open the same link to get back in.', true);
  }
  function stop() { closePeer(); code = ''; var s = ws; ws = null; if (s) s.close(); layout(false); btn.textContent = 'Play on two phones'; document.body.classList.remove('linked'); mark(); }
})();
