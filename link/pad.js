/* Controller core. The app calls window.__padState({connected,axes,buttons}); pages see one standard gamepad. */
(function () {
  'use strict';
  if (window.__pad) return;
  var N = 17, raw = { on: false, axes: [0, 0, 0, 0], buttons: zeros(N) };
  var latched = {}, masked = {}, quiet = false, used = false, subs = [], list = [null, null, null, null];
  var native = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : null;

  function zeros(n) { var a = []; while (n--) a.push(0); return a; }
  function num(v, lo, hi) { v = +v; return v === v ? Math.min(hi, Math.max(lo, v)) : 0; }

  // What the games may see right now: nothing after a blur, and nothing from a button that must be let go of first.
  var pad = {
    connected: false, axes: [0, 0, 0, 0], buttons: zeros(N),
    on: function (f) { subs.push(f); },
    latch: function (i) { if (raw.buttons[i] > 0) { latched[i] = true; build(); } },
    mask: function (i, v) { v = !!v; if (!!masked[i] !== v) { masked[i] = v; build(); } },
    // Lets go of everything. `soft` is for a page that only lost focus: the next update brings back the sticks and the
    // two triggers (aim, gas) if they are still held; every other button must be pressed again.
    quiet: function (soft) {
      if (!raw.on) return;
      for (var i = 0; i < N; i++) if (raw.buttons[i] > 0 && !(soft === true && (i === 6 || i === 7))) latched[i] = true;
      quiet = true; build(); tell();
    }
  };
  function build() {
    var i, b = [], v;
    pad.connected = raw.on;
    pad.axes = quiet || !raw.on ? [0, 0, 0, 0] : raw.axes.slice();
    pad.buttons = zeros(N);
    for (i = 0; i < N; i++) {
      v = raw.on && !quiet && !latched[i] ? raw.buttons[i] : 0;
      pad.buttons[i] = v;
      if (masked[i]) v = 0;
      b.push({ pressed: v > 0.3, touched: v > 0, value: v });
    }
    list = [raw.on ? {
      id: 'Phone Controller (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard',
      timestamp: performance.now(), axes: pad.axes.slice(), buttons: b, vibrationActuator: null
    } : null, null, null, null];
  }
  function tell() { for (var i = 0; i < subs.length; i++) { try { subs[i](pad); } catch (e) { console.error(e); } } }
  function say(type, gp) {
    var e = new Event(type);
    Object.defineProperty(e, 'gamepad', { value: gp, enumerable: true });
    window.dispatchEvent(e);
  }

  window.__padState = function (s) {
    s = s || {}; used = true;
    var was = raw.on, old = list[0], i, a = s.axes || [], b = s.buttons || [];
    raw.on = !!s.connected; quiet = false;
    if (raw.on) {
      for (i = 0; i < 4; i++) raw.axes[i] = num(a[i], -1, 1);
      for (i = 0; i < N; i++) { raw.buttons[i] = num(b[i], 0, 1); if (!raw.buttons[i]) latched[i] = false; }
    } else { raw.axes = [0, 0, 0, 0]; raw.buttons = zeros(N); latched = {}; }
    build();
    if (raw.on && !was) say('gamepadconnected', list[0]);
    tell();
    if (!raw.on && was) { old.connected = false; say('gamepaddisconnected', old); }
  };
  function get() { return used || !native ? list.slice() : native(); }
  try { Object.defineProperty(Navigator.prototype, 'getGamepads', { value: get, configurable: true, writable: true }); } catch (e) {}
  if (navigator.getGamepads !== get) { try { Object.defineProperty(navigator, 'getGamepads', { value: get, configurable: true }); } catch (e) {} }
  addEventListener('blur', function (e) { if (e.target === window) pad.quiet(true); });
  addEventListener('pagehide', pad.quiet);
  document.addEventListener('visibilitychange', function () { if (document.hidden) pad.quiet(); });
  Object.defineProperty(window, '__pad', { value: pad });
})();

/* Per-game controls and menu walking. Nothing below runs a frame loop unless a controller is connected. */
(function () {
  'use strict';
  if (window.__padGame) return;
  var m = /(?:^|\/)(skyward-aces|quickscope-ops|sideways-club|midnight-quarter|light-bikes|gridiron-mobile|night-orbit|scrap-tower|money-rack|dead-siege)(?:\/|$)/.exec(location.pathname);
  if (!m) return;
  var A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, LT = 6, RT = 7, SELECT = 8, START = 9, L3 = 10, R3 = 11, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
  var pad = window.__pad, now = function () { return performance.now(); };
  var $ = function (id) { return document.getElementById(id); }, q = function (s, r) { return (r || document).querySelector(s); };
  var held = [], i;
  for (i = 0; i < 17; i++) held.push(false);

  function used(b) { pad.latch(b); held[b] = false; } // ignore this button until it has been let go of

  /* ---------- sticks ---------- */
  function shape(x, y, dead, pow) {
    var d = Math.hypot(x, y); if (d <= dead) return { x: 0, y: 0 };
    var k = Math.pow(Math.min(1, (d - dead) / (0.96 - dead)), pow || 1) / d;
    return { x: x * k, y: y * k };
  }
  var L = function (pow) { return shape(pad.axes[0], pad.axes[1], 0.14, pow); }, R = function (pow) { return shape(pad.axes[2], pad.axes[3], 0.14, pow); };

  /* ---------- pretend keyboard ---------- */
  var KEY = { Space: [' ', 32], Escape: ['Escape', 27], Enter: ['Enter', 13], ShiftLeft: ['Shift', 16], ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40] };
  var keysDown = {};
  function key(type, code) {
    var k = KEY[code] || [code.replace(/^Key|^Digit/, '').toLowerCase(), code.charCodeAt(code.length - 1)];
    var e = new KeyboardEvent(type, { key: k[0], code: code, bubbles: true, cancelable: true });
    try { Object.defineProperty(e, 'keyCode', { value: k[1] }); Object.defineProperty(e, 'which', { value: k[1] }); } catch (x) {}
    (document.body || document).dispatchEvent(e);
  }
  function tap(code) { key('keydown', code); key('keyup', code); }
  function holdKeys(want) {
    var c;
    for (c in keysDown) if (!want[c]) { delete keysDown[c]; key('keyup', c); }
    for (c in want) if (want[c] && !keysDown[c]) { keysDown[c] = true; key('keydown', c); }
  }

  /* ---------- pretend fingers ---------- */
  var FIRST_ID = 9001, nextId = FIRST_ID, fingers = {};
  // The browser refuses to capture a pointer it doesn't know, and some games stop there. Ours need no capture.
  var EP = Element.prototype, cap = EP.setPointerCapture, rel = EP.releasePointerCapture, has = EP.hasPointerCapture;
  if (cap) EP.setPointerCapture = function (id) { if (!(id >= FIRST_ID && id < nextId)) return cap.call(this, id); };
  if (rel) EP.releasePointerCapture = function (id) { if (!(id >= FIRST_ID && id < nextId)) return rel.call(this, id); };
  if (has) EP.hasPointerCapture = function (id) { return id >= FIRST_ID && id < nextId ? !!fingersById(id) : has.call(this, id); };
  function fingersById(id) { for (var n in fingers) if (fingers[n].id === id) return fingers[n]; return null; }
  function pointer(type, el, id, x, y) {
    var up = type === 'pointerup';
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: 'touch', isPrimary: false, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: up ? 0 : 1, width: 20, height: 20, pressure: up ? 0 : 0.5 }));
  }
  function mouse(type, el, x, y, down) { el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0, buttons: down ? 1 : 0 })); }
  function touch(type, el, id, x, y) {
    var t = { identifier: id, target: el, clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y }, e = new Event(type, { bubbles: true, cancelable: true }), gone = type === 'touchend';
    Object.defineProperty(e, 'changedTouches', { value: [t] });
    Object.defineProperty(e, 'touches', { value: gone ? [] : [t] });
    Object.defineProperty(e, 'targetTouches', { value: gone ? [] : [t] });
    el.dispatchEvent(e);
  }
  function centre(el) { var r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  function fingerDown(name, el, x, y, send) {
    var f = fingers[name] = { id: nextId++, el: el, x: x, y: y, ox: x, oy: y, send: send || pointer, names: send === touch ? ['touchstart', 'touchmove', 'touchend'] : ['pointerdown', 'pointermove', 'pointerup'] };
    f.send(f.names[0], el, f.id, x, y);
    return f;
  }
  function fingerMove(name, x, y) { var f = fingers[name]; if (!f || (Math.abs(f.x - x) < 0.2 && Math.abs(f.y - y) < 0.2)) return; f.x = x; f.y = y; f.send(f.names[1], f.el, f.id, x, y); }
  function fingerUp(name) { var f = fingers[name]; if (!f) return; delete fingers[name]; f.send(f.names[2], f.el, f.id, f.x, f.y); }
  // Holds one finger on each wanted element: {name: element or null}.
  function holdFingers(want) {
    var n, c;
    for (n in fingers) if (n.slice(0, 2) === 'b:' && want[n.slice(2)] !== fingers[n].el) fingerUp(n);
    for (n in want) if (want[n] && !fingers['b:' + n]) { c = centre(want[n]); fingerDown('b:' + n, want[n], c.x, c.y); }
  }
  // A thumb on an on-screen stick: lands on (x,y) and slides up to `reach` pixels away.
  function thumb(name, el, x, y, v, reach, send) {
    if (!v.x && !v.y) return fingerUp(name);
    var f = fingers[name], d = turn(v.x * reach, v.y * reach);
    if (f && !f.el.isConnected) { fingerUp(name); f = null; }
    if (!f) f = fingerDown(name, el, x, y, send);
    fingerMove(name, f.ox + d.x, f.oy + d.y);
  }
  function letGo() { holdKeys({}); for (var n in fingers) fingerUp(n); if (G.release) G.release(); }

  /* ---------- pages that turn themselves sideways ---------- */
  var rotAt = -1e9, rot = [1, 0, 0, 1];
  function spun() {
    if (!G.rot || now() - rotAt < 300) return rot;
    rotAt = now(); rot = [1, 0, 0, 1];
    var el = q(G.rot), t = el && getComputedStyle(el).transform, p = t && /^matrix\(([^)]+)\)/.exec(t);
    if (p) { p = p[1].split(',').map(parseFloat); rot = [Math.round(p[0]), Math.round(p[1]), Math.round(p[2]), Math.round(p[3])]; }
    return rot;
  }
  function turn(x, y) { var r = spun(); return { x: r[0] * x + r[2] * y, y: r[1] * x + r[3] * y }; }     // game to screen
  function unturn(x, y) { var r = spun(); return { x: r[0] * x + r[1] * y, y: r[2] * x + r[3] * y }; }   // screen to game

  /* ---------- menu walking ---------- */
  var BASE = 'button,a[href],select,input:not([type=hidden]),textarea,[role=button]';
  var ring = null, cur = null, curBox = null, padMode = false, inMenu = null, menuAt = -1e9, checkAt = 0, rep = null;
  function shown(el) {
    if (!el || !el.isConnected || el.disabled) return false;
    var r = el.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return false;
    var s = getComputedStyle(el); return s.visibility !== 'hidden' && s.pointerEvents !== 'none' && s.display !== 'none';
  }
  function scroller(el, axis) {
    for (var p = el; p && p !== document.documentElement; p = p.parentElement) {
      var s = getComputedStyle(p), o = axis === 'x' ? s.overflowX : s.overflowY;
      if ((o === 'auto' || o === 'scroll') && (axis === 'x' ? p.scrollWidth > p.clientWidth + 2 : p.scrollHeight > p.clientHeight + 2)) return p;
    }
    return null;
  }
  function inside(r, x, y) { return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }
  // 0 covered by something, 1 can be tapped now, 2 only scrolled out of its list
  function reach(el) {
    var r = el.getBoundingClientRect(), pts = [[0.5, 0.5], [0.2, 0.3], [0.8, 0.7], [0.5, 0.15], [0.5, 0.85]], k, x, y, h, boxes = [scroller(el.parentElement, 'y'), scroller(el.parentElement, 'x')].filter(Boolean);
    for (k = 0; k < pts.length; k++) {
      x = r.left + r.width * pts[k][0]; y = r.top + r.height * pts[k][1];
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight || boxes.some(function (b) { return !inside(b.getBoundingClientRect(), x, y); })) continue;
      h = document.elementFromPoint(x, y);
      if (h && (h === el || el.contains(h) || (h.contains(el) && h.tagName === 'LABEL'))) return 1;
    }
    if (boxes.some(function (b) { var c = b.getBoundingClientRect(); return !inside(c, r.left + r.width / 2, r.top + r.height / 2) && listOpen(b); })) return 2;
    return 0;
  }
  function listOpen(b) { var r = b.getBoundingClientRect(), h = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))); return !!h && (b === h || b.contains(h)); }
  function box(it) {
    var r = it.el ? it.el.getBoundingClientRect() : it.box(), c = unturn(r.left + r.width / 2, r.top + r.height / 2), side = spun()[0] === 0;
    var w = side ? r.height : r.width, h = side ? r.width : r.height;
    return { l: c.x - w / 2, r: c.x + w / 2, t: c.y - h / 2, b: c.y + h / 2, x: c.x, y: c.y, raw: r };
  }
  function items() {
    if (G.items) return G.items() || [];
    var sel = BASE + (G.extra ? ',' + G.extra : ''), roots = (G.roots || []).map(function (s) { return q(s); }).filter(Boolean).concat(document.body), k, list;
    for (k = 0; k < roots.length; k++) {
      if (roots[k] !== document.body && !roots[k].getClientRects().length) continue;
      list = [].slice.call(roots[k].querySelectorAll(sel)).filter(shown).map(function (el) { return { el: el, at: reach(el) }; }).filter(function (o) { return o.at; });
      if (list.length) return list;
    }
    return [];
  }
  function same(a, b) { return !!a && !!b && (a.el ? a.el === b.el : a.key === b.key); }
  function label(el) { return ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '')).trim(); }
  var BACKISH = /^\W*(back|close|done|cancel|resume|continue|keep play)\b|^[✕×‹]$/i;
  function pick(list) {
    var k, hit, open = list.filter(function (o) { return !o.el || o.at === 1; });
    // A screen that redraws itself after a press gets the ring back in the same spot.
    if (cur && curBox) {
      hit = list.filter(function (o) { return same(o, cur); })[0]; if (hit) return hit;
      hit = open.filter(function (o) { if (!o.el || !cur.el) return false; var b = box(o); return o.el.tagName === cur.el.tagName && o.el.className.split(' ')[0] === cur.el.className.split(' ')[0] && Math.hypot(b.x - curBox.x, b.y - curBox.y) < 30; })[0];
      if (hit) return hit;
    }
    for (k = 0; k < (G.first || []).length; k++) { hit = list.filter(function (o) { return o.el && o.el.matches(G.first[k]); })[0]; if (hit) return hit; }
    return open.filter(function (o) { return !o.el || !BACKISH.test(label(o.el)); })[0] || open[0] || list[0] || null;
  }
  function focus(it) {
    cur = it; curBox = it ? box(it) : null;
    if (it && it.el) reveal(it.el);
    if (it && it.focus) it.focus();
    draw();
  }
  function reveal(el) {
    ['y', 'x'].forEach(function (ax) {
      var s = scroller(el.parentElement, ax); if (!s) return;
      var a = box({ el: el }), b = box({ el: s }), pad = 14, d = ax === 'y' ? (a.t < b.t + pad ? a.t - b.t - pad : a.b > b.b - pad ? a.b - b.b + pad : 0) : (a.l < b.l + pad ? a.l - b.l - pad : a.r > b.r - pad ? a.r - b.r + pad : 0);
      if (d) { if (ax === 'y') s.scrollTop += d; else s.scrollLeft += d; }
    });
  }
  function draw() {
    if (!padMode || !cur || !inMenu) { if (ring) ring.style.display = 'none'; return; }
    if (!ring) {
      ring = document.createElement('div'); ring.id = '__padRing';
      ring.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483646;pointer-events:none;box-sizing:border-box;border:3px solid #fff;border-radius:12px;box-shadow:0 0 0 3px #0a84ff,0 0 18px 5px rgba(10,132,255,.75),inset 0 0 0 2px rgba(0,0,0,.55);display:none';
      document.documentElement.appendChild(ring);
    }
    var r = cur.el ? cur.el.getBoundingClientRect() : cur.box(), p = 5, t = [r.left - p, r.top - p, r.width + 2 * p, r.height + 2 * p].map(Math.round);
    if (ring.style.display !== 'block') ring.style.display = 'block';
    var s = t.join(); if (ring.__at === s) return; ring.__at = s;
    ring.style.transform = 'translate(' + t[0] + 'px,' + t[1] + 'px)'; ring.style.width = t[2] + 'px'; ring.style.height = t[3] + 'px';
  }
  function check(force) {
    if (!force && now() - checkAt < 200) return; checkAt = now();
    if (!force && cur) {
      if (cur.el && shown(cur.el) && reach(cur.el) === 1 && !betterRoot(cur.el)) { curBox = box(cur); return; }
      if (!cur.el && items().some(function (o) { return same(o, cur); })) return;
    }
    focus(pick(items()));
  }
  function betterRoot(el) {
    for (var k = 0, r; k < (G.roots || []).length; k++) { r = q(G.roots[k]); if (!r || !r.getClientRects().length) continue; if (r.contains(el)) return false; if (q(BASE, r) && [].some.call(r.querySelectorAll(BASE), function (e) { return shown(e) && reach(e); })) return true; }
    return false;
  }
  function move(dx, dy) {
    check(true); if (!cur) return;
    var el = cur.el;
    if (el && el.type === 'range' && dx) {
      var st = parseFloat(el.step) || 1, lo = +el.min || 0, hi = el.max === '' ? 100 : +el.max, by = Math.max(st, Math.round((hi - lo) / 25 / st) * st);
      el.value = Math.min(hi, Math.max(lo, +el.value + dx * by)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return;
    }
    if (el && el.tagName === 'SELECT' && dx) { el.selectedIndex = Math.min(el.options.length - 1, Math.max(0, el.selectedIndex + dx)); el.dispatchEvent(new Event('change', { bubbles: true })); return; }
    var to = ahead(items(), cur, dx, dy);
    if (to) focus(to);
    else if (dy) scrollPage(dy * 90);
  }
  function ahead(list, me, dx, dy) {
    var from = box(me), up = me.el && me.el.parentElement, sc = up && (scroller(up, dx ? 'x' : 'y') || scroller(up, dx ? 'y' : 'x'));
    var best = function (l) {
      var win = null, low = 1e9;
      l.forEach(function (o) {
        if (same(o, me)) return;
        var b = box(o), along = dx ? (b.x - from.x) * dx : (b.y - from.y) * dy; if (along < 4) return;
        var gap = Math.max(0, dx ? (dx > 0 ? b.l - from.r : from.l - b.r) : (dy > 0 ? b.t - from.b : from.t - b.b));
        var overlap = dx ? Math.min(from.b, b.b) - Math.max(from.t, b.t) : Math.min(from.r, b.r) - Math.max(from.l, b.l);
        var off = dx ? Math.abs(b.y - from.y) : Math.abs(b.x - from.x);
        // Something straight ahead beats something nearer but off to the side.
        var score = gap + along * 0.2 + (overlap > 2 ? off * 0.15 : 60 - overlap * 2.5 + off * 0.3);
        if (dx && overlap <= 2 && off > along * 1.6) return;
        if (score < low) { low = score; win = o; }
      });
      return win;
    };
    var to = sc && best(list.filter(function (o) { return o.el && sc.contains(o.el); }));
    return to || best(list.filter(function (o) { return !o.el || o.at === 1; }));
  }
  function scrollPage(d) {
    var s = cur && cur.el && scroller(cur.el, 'y');
    if (!s) { var big = 0; [].forEach.call(document.querySelectorAll('div,section,ol,ul,main,table'), function (e) { if (e.scrollHeight > e.clientHeight + 2 && e.clientHeight > 40) { var o = getComputedStyle(e).overflowY; if ((o === 'auto' || o === 'scroll') && listOpen(e) && e.clientWidth * e.clientHeight > big) { big = e.clientWidth * e.clientHeight; s = e; } } }); }
    if (s) { s.scrollTop += d; if (cur) draw(); }
  }
  // A finger tap on one thing: pointer down and up for games that act on those, then the click.
  function press(it) {
    if (!it) return false;
    if (it.press) { it.press(); return true; }
    var el = it.el || it, c = centre(el), id = nextId++;
    pointer('pointerdown', el, id, c.x, c.y); pointer('pointerup', el, id, c.x, c.y);
    if (/^(text|search|email|number|)$/.test(el.type || 'x') && /INPUT|TEXTAREA/.test(el.tagName)) el.focus();
    if (el.isConnected) el.click();
    return true;
  }
  function firstShown(sels) {
    for (var k = 0, l, j; k < (sels || []).length; k++) { l = document.querySelectorAll(sels[k]); for (j = 0; j < l.length; j++) if (shown(l[j]) && reach(l[j])) return l[j]; }
    return null;
  }
  function back() {
    if (typeof G.back === 'function') return G.back();
    var el = firstShown(G.back);
    if (!el) { var o = items().filter(function (o) { return o.el && BACKISH.test(label(o.el)); })[0]; el = o && o.el; }
    if (el) press(el);
  }
  function tabs(d) {
    if (typeof G.tabs === 'function') return G.tabs(d);
    var l = [].slice.call(document.querySelectorAll(G.tabs || 'x-none')).filter(function (e) { return shown(e) && reach(e); }), k, on;
    if (!l.length) return;
    on = l.findIndex(function (e) { return /\b(on|sel|active)\b/.test(e.className) || e.getAttribute('aria-pressed') === 'true' || e.getAttribute('aria-selected') === 'true'; });
    k = on < 0 ? 0 : (on + d + l.length) % l.length; press(l[k]); check(true);
  }
  function menuButton(b) {
    if (b === START) { if (G.menuStart) return G.menuStart(); if (G.resume) { var r = firstShown(G.resume); if (r) { press(r); used(START); } } return; }
    if (b === LB || b === RB) return tabs(b === RB ? 1 : -1);
    if (b === B) { back(); used(B); return refresh(); }
    if (b === A) {
      check(true); var it = cur; if (!it) return;
      press(it); used(A); refresh();
    }
  }
  function refresh() { if (state()) check(true); }
  function menuFrame(dt, reveal) {
    var x = pad.axes[0], y = pad.axes[1], dx = 0, dy = 0, t = now(), rs = R(1.5), dir;
    if (Math.max(Math.abs(x), Math.abs(y)) > 0.55) { if (Math.abs(x) > Math.abs(y)) dx = Math.sign(x); else dy = Math.sign(y); }
    if (held[LEFT]) dx = -1; else if (held[RIGHT]) dx = 1; else if (held[UP]) dy = -1; else if (held[DOWN]) dy = 1;
    if (dx) dy = 0; dir = dx + ',' + dy;
    if (!dx && !dy) rep = null;
    else if (rep && rep.dir === 'wait') { /* still pushed from the round before */ }
    else if (!rep || rep.dir !== dir) { rep = { dir: dir, at: t + 380 }; if (!reveal) move(dx, dy); }
    else if (t > rep.at) { rep.at = t + 120; move(dx, dy); }
    var spin = G.spin && q(G.spin);
    if (spin && shown(spin) && (rs.x || (G.spinY && rs.y)) && (!G.spinIf || G.spinIf())) {
      var f = fingers.spin, c; if (!f) { c = centre(spin); f = fingerDown('spin', spin, c.x, c.y); }
      var d = turn(rs.x * 420 * dt, G.spinY ? rs.y * 300 * dt : 0); f.x += d.x; f.y += d.y; pointer('pointermove', f.el, f.id, f.x, f.y);
    } else fingerUp('spin');
    if (rs.y && !(G.spinY && fingers.spin)) scrollPage(rs.y * 900 * dt);
    check(false); draw();
  }
  function padShown() { return padMode && !!cur; }

  /* ---------- the games ---------- */
  function vis(sel) { var e = q(sel); return !!e && e.getClientRects().length > 0; }
  function dirs(o) { o.ArrowLeft = held[LEFT]; o.ArrowRight = held[RIGHT]; o.ArrowUp = held[UP]; o.ArrowDown = held[DOWN]; return o; }
  var flick = { x: 0, y: 0 };
  // One turn per push of the stick, for games that steer in steps.
  function flicks(onX, onY) {
    [['x', pad.axes[0], pad.axes[1], onX], ['y', pad.axes[1], pad.axes[0], onY]].forEach(function (a) {
      var v = a[1];
      if (Math.abs(v) < 0.4) flick[a[0]] = 0;
      else if (Math.abs(v) > 0.6 && Math.abs(v) > Math.abs(a[2]) && flick[a[0]] !== Math.sign(v)) { flick[a[0]] = Math.sign(v); if (a[3]) a[3](Math.sign(v)); }
    });
  }

  var GAMES = {
    'dead-siege': {
      // Reads the controller itself; only its menus need help. A and B are kept from it there so the ring decides.
      roots: ['#tip', '#armory', '#layEd', '#over', '#pause', '#menu'],
      first: ['#tipOk', '#resumeBtn', '#againBtn', '#playBtn'],
      sub: function () { return vis('#tip') || vis('#armory') || vis('#layEd'); },
      playing: function () { return !(vis('.ov:not(.hidden)') || this.sub() || vis('#loading')); },
      masks: function (menu) { var s = menu && this.sub(); pad.mask(A, menu); pad.mask(B, s); pad.mask(START, s); },
      back: function () { if (this.sub()) { var el = firstShown(['#tipOk', '#armClose', '#layCancel']); if (el) press(el); } }
    },

    'skyward-aces': {
      rot: '#app', roots: ['#over', '#pauseMenu'], tabs: '.overlay:not([hidden]) .tab', spin: '#hPrev',
      first: ['#btnResume', '#btnNext', '#btnRetry', '#btnTakeoff', '.mlist button', '#btnCampaign'],
      back: ['#btnResume', '#btnToList', '#btnBBack', '#btnMBack', '#btnTBack', '#btnRBack', '#btnCBack', '#btnHDone'], resume: ['#btnResume'],
      playing: function () { return !$('hud').hidden && !q('.overlay:not([hidden])'); },
      keys: function () { return dirs({ Space: held[RT] || held[A], ShiftLeft: held[LT] || held[LB], KeyF: held[X] || held[RB], KeyB: held[B], KeyR: held[Y] }); },
      press: function (b) { if (b === START) tap('KeyP'); else if (b === SELECT || b === R3) tap('KeyC'); },
      frame: function () {
        var c = centre($('joyBase')), v = L(1.3), k = Math.hypot(v.x, v.y); if (k) { k = (0.08 + 0.92 * k) / k; v.x *= k; v.y *= k; } // step over the game's own dead spot
        thumb('stick', $('joyZone'), c.x, c.y, v, 62);
      }
    },

    'quickscope-ops': {
      roots: ['#cheats.on', '#pause.on', '#over.on'], tabs: '#armory.on .tabs button',
      first: ['#pResume', '#oAgain', '.mapCard.sel', '#arAct', '#bPlay'],
      back: ['#chBack', '#pResume', '#oMenu', '#arBack', '#mpBack', '#dlBack', '#stBack', '#sBack'], resume: ['#pResume'],
      ready: function () { return !!window.__qso; },
      playing: function () { var s = __qso.state(), P = __qso.P(); return s === 'dead' ? !vis('#over') : s === 'play' && !(P && P.paused); },
      keys: function () { return { KeyW: held[UP], KeyS: held[DOWN], KeyA: held[LEFT], KeyD: held[RIGHT] }; },
      press: function (b) {
        if (b === RT || b === A) __qso.tryScope();
        else if (b === X) tap('KeyR');
        else if (b === START) { tap('Escape'); }
      },
      look: null,
      frame: function (dt) {
        var el = $('touch');
        if (__qso.state() !== 'play') return this.release();
        if (fingers.stick || $('joy').style.display !== 'block') thumb('stick', el, innerWidth * 0.18, innerHeight * 0.68, L(), 55, touch);
        // Looking goes in as a dragged mouse: the game scales it by zoom and sensitivity, and it can't be taken for a tap.
        var v = R(1.9);
        if (v.x || v.y) {
          if (!this.look) { this.look = { x: innerWidth * 0.7, y: innerHeight * 0.5 }; mouse('mousedown', el, this.look.x, this.look.y, true); }
          this.look.x += v.x * 720 * dt; this.look.y += v.y * 460 * dt; mouse('mousemove', el, this.look.x, this.look.y, true);
        } else this.release();
      },
      release: function () {
        var l = this.look, el = $('touch'); if (!l) return; this.look = null;
        mouse('mousemove', el, l.x + 9, l.y, true); mouse('mousemove', el, l.x, l.y, true); mouse('mouseup', el, l.x, l.y, false);
      }
    },

    'sideways-club': {
      roots: ['#photoShot', '#pause', '#results', '#photoUI'], tabs: '#gTabs button', spin: '#phDrag', spinY: true,
      first: ['#phDone', '#pResume', '#rAgain', '#phSnap', '.tcard:not(.daily) .btn.primary', '#mRace'],
      back: ['#phDone', '#phExit', '#pResume', '#rMenu', '.screen:not([hidden]) [data-back]'], resume: ['#pResume'],
      playing: function () { return !$('hud').hidden && !q('.screen:not([hidden])') && $('photoUI').hidden; },
      keys: function () { return { KeyW: held[RT] || held[A], Space: held[LT] || held[X], ShiftLeft: held[RB] || held[B], ArrowLeft: held[LEFT], ArrowRight: held[RIGHT] }; },
      press: function (b) { if (b === START) tap('Escape'); else if (b === Y || b === SELECT || b === R3) tap('KeyC'); },
      frame: function () { var c = centre($('joyBase')), x = shape(pad.axes[0], 0, 0.1).x; thumb('stick', $('stickZone'), c.x, c.y, { x: x ? x * 0.93 + Math.sign(x) * 0.07 : 0, y: 0 }, 58); }
    },

    'midnight-quarter': {
      roots: ['#sheetWrap', '#res', '#map', '#garage'], spin: '#gl', spinY: true,
      first: ['#sheetList button', '#resAgain', '#cGo', '#navRace'],
      back: ['#sheetClose', '#resGarage', '#mapBack'],
      playing: function () { return vis('#hud') && !vis('#res') && !vis('#sheetWrap'); },
      spinIf: function () { return !vis('#sheetWrap') && !vis('#res'); },
      tabs: function (d) { if (vis('#sheetWrap')) { var l = [].slice.call(document.querySelectorAll('#sheetList .chip')).filter(shown), on = l.findIndex(function (e) { return e.classList.contains('on'); }); if (l.length && on >= 0) { press(l[(on + d + l.length) % l.length]); check(true); } } else if (vis('#cPrev')) press($(d > 0 ? 'cNext' : 'cPrev')); },
      keys: function () { return { Space: held[A] || held[RT] }; },
      press: function (b, all) {
        // Shifting with one of the two while the other is still held: they share a key, so send the game's second one.
        var o = b === A ? RT : b === RT ? A : -1;
        if (o >= 0 && held[o] && all.indexOf(o) < 0 && __mq.R && __mq.R.phase === 'run') return tap('ArrowUp');
        if (b === X || b === B || b === LB || b === RB) tap('KeyN'); else if ((b === Y || b === SELECT) && vis('#camBtn')) press($('camBtn'));
      }
    },

    'light-bikes': {
      roots: ['#sPause', '#sResult'], tabs: '#gTabs button', first: ['#pResume', '#rNext:not(.hidden)', '#rRetry', '#qStart', '#dStart', '#levels button:not(.lock):not(.done)', '#sMain .big'],
      back: ['#pResume', '#rMenu', '.screen:not(.hidden) [data-go=sMain]'], resume: ['#pResume'],
      playing: function () { return !q('.screen:not(.hidden)'); },
      duo: function () { return document.body.classList.contains('duo'); },
      keys: function () { var on = held[RT] || held[X] || held[LT]; return this.duo() ? { KeyW: on } : { Space: on }; },
      go: function (x, y) {
        if (this.duo()) { if (x) tap(x < 0 ? 'KeyA' : 'KeyD'); }
        else if (x) tap(x < 0 ? 'ArrowLeft' : 'ArrowRight');
        else if ($('bView').textContent.trim() !== '2D') tap(y < 0 ? 'ArrowUp' : 'ArrowDown'); // only the flat view steers up and down
      },
      press: function (b) {
        if (b === LEFT || b === LB) this.go(-1, 0); else if (b === RIGHT || b === RB) this.go(1, 0);
        else if (b === UP) this.go(0, -1); else if (b === DOWN) this.go(0, 1);
        else if (b === A || b === B) tap(this.duo() ? 'KeyS' : 'KeyJ');
        else if (b === Y || b === SELECT) tap('KeyV'); else if (b === START) tap('Escape');
      },
      edgeFrame: true,
      frame: function () { var g = this; flicks(function (d) { g.go(d, 0); }, function (d) { g.go(0, d); }); }
    },

    'gridiron-mobile': {
      extra: '[data-act]', roots: ['#modal', '#aud', '#call'], tabs: '#call [data-tab], #ui .tabs button',
      first: ['#modal .cta', '#aud button', '#call .pc', '#ui .cta', '#ui .tchip', '#ui .tile.big'],
      back: ['#modal [data-x=resume]', '#aud [data-a=cancel]', '#ui .back'], resume: ['#modal [data-x=resume]'],
      menuStart: function () { var r = firstShown(this.resume), s = this.gs(); if (r) press(r); else if (s && s.state === 'call') tap('Escape'); else return; used(START); check(true); },
      ready: function () { return !!(window.GM && GM._debug); },
      gs: function () { return GM._debug().GS; },
      playing: function () {
        var s = this.gs(); if (!s) return false;
        if ($('km')) return true;
        if (s.paused || s.state === 'final' || s.state === 'call' || q('#modal button') || (q('#aud button') && !$('aud').hidden)) return false;
        return true;
      },
      icon: function (r) { var e = q('.ricon[data-role=' + r + ']'); return e && e.getClientRects().length ? e : null; },
      passing: function () { return this.gs().state === 'live' && vis('.ricon'); },
      badges: function (on) {
        var h = document.documentElement; if (h.classList.contains('__padon') === on) return;
        if (on && !$('__padCss')) {
          var s = document.createElement('style'), t = 'position:absolute;top:-11px;right:-11px;left:auto;bottom:auto;margin:0;border:2px solid #0a84ff;border-radius:11px;min-width:18px;height:18px;padding:0 3px;background:#fff;color:#111;font:700 13px/18px system-ui,sans-serif;text-align:center;pointer-events:none';
          s.id = '__padCss';
          s.textContent = '.__padon #snap,.__padon #audible,.__padon #preSwitch{position:relative}' + [['.ricon[data-role=WR1]', 'A'], ['.ricon[data-role=WR2]', 'B'], ['.ricon[data-role=WR3]', 'X'], ['.ricon[data-role=TE]', 'Y'], ['.ricon[data-role=RB]', 'RB'], ['#snap', 'A'], ['#audible', 'Y'], ['#preSwitch', 'B']].map(function (a) { return '.__padon ' + a[0] + '::before{content:"' + a[1] + '";' + t + '}'; }).join('') + '.__padon #snap::before{top:4px;right:12px}';
          document.head.appendChild(s);
        }
        h.classList.toggle('__padon', on);
      },
      press: function (b) {
        var s = this.gs();
        if ($('km')) { if (b === A || b === RT) tap('Space'); return; }
        if (b === START) return tap('Escape');
        if (s.state === 'banner' || s.state === 'replay') { if (b === A || b === B) { pointer('pointerdown', document.body, nextId, 5, 5); pointer('pointerup', document.body, nextId++, 5, 5); used(b); } return; }
        if (s.state === 'presnap') {
          if (b === A) { tap('Space'); used(A); } else if (b === B && shown($('preSwitch'))) press($('preSwitch')); else if (b === Y && shown($('audible'))) { press($('audible')); refresh(); }
          return;
        }
        if (s.state !== 'live') return;
        if (s.pl && s.pl.user === 'D') { if (b === A || b === X) tap('KeyF'); else if (b === B || b === LB) tap('KeyE'); else if (b === Y) tap('KeyR'); return; }
        if (b === LB) return tap('KeyI');
        if (this.passing()) return; // the face buttons are throws while the ball can still be thrown
        var k = {}; k[A] = 'KeyL'; k[B] = 'KeyK'; k[X] = 'KeyI'; k[Y] = 'KeyJ'; k[RB] = 'KeyU';
        if (k[b]) tap(k[b]);
      },
      flicked: false,
      frame: function () {
        var s = this.gs(), live = s && s.state === 'live' && !s.paused && !$('km'), w = {}, g = this;
        if (!live) { fingerUp('stick'); return holdFingers({}); }
        if ((held[RT] || held[LT]) && shown($('bSprint'))) w.sprint = $('bSprint');
        if (this.passing() || fingers['b:WR1'] || fingers['b:WR2'] || fingers['b:WR3'] || fingers['b:TE'] || fingers['b:RB'])
          [['WR1', A], ['WR2', B], ['WR3', X], ['TE', Y], ['RB', RB]].forEach(function (a) { if (held[a[1]]) w[a[0]] = g.icon(a[0]); });
        holdFingers(w);
        var st = $('stick'), r = st.getBoundingClientRect();
        if (r.width || fingers.stick) thumb('stick', st, r.left + r.width * 0.35, r.top + r.height * 0.62, L(), 50);
        // A flick of the right stick jukes sideways or lowers the shoulder.
        var x = pad.axes[2], y = pad.axes[3], d = Math.hypot(x, y);
        if (d < 0.35) this.flicked = false;
        else if (d > 0.7 && !this.flicked) { this.flicked = true; if (s.pl && s.pl.user !== 'D') tap(Math.abs(x) > Math.abs(y) ? 'KeyJ' : 'KeyU'); }
      },
      edgeFrame: true
    },

    'night-orbit': {
      rot: '#stage', roots: ['#pause', '#result', '#menu'], first: ['#resBtn', '#nxtBtn', '#retBtn', '#goBtn', '.mrow[data-m]:not(:disabled)'],
      back: ['#resBtn', '#mnuBtn2', '#backBtn'], resume: ['#resBtn'],
      playing: function () { return $('menu').hidden && $('pause').hidden && $('result').hidden; },
      keys: function () { return dirs({ Space: held[RT] || held[A] }); },
      press: function (b) {
        if (b === RB) tap('KeyE'); else if (b === LB) tap('KeyQ'); else if (b === X || b === LT) tap('KeyF'); else if (b === Y) tap('KeyG');
        else if (b === SELECT || b === R3 || b === B) tap('KeyV'); else if (b === START) tap('KeyP');
      },
      frame: function (dt) {
        var el = $('stick'), v = L(), k = Math.hypot(v.x, v.y); if (k) { k = (0.13 + 0.87 * k) / k; v.x *= k; v.y *= k; }
        if (el.getClientRects().length || fingers.stick) { var c = centre(el); thumb('stick', el, c.x, c.y, v, 40); }
        var z = R().y; // right stick: push up to zoom in
        if (z) $('view').dispatchEvent(new WheelEvent('wheel', { deltaY: z * 900 * dt, bubbles: true, cancelable: true }));
      }
    },

    'scrap-tower': {
      // Its state is plain page-level variables, so this one talks to the game directly.
      ready: function () { return typeof game !== 'undefined' && typeof keys !== 'undefined'; },
      playing: function () { return game.state !== 'title' && game.state !== 'loadout'; },
      at: function (b) { var r = cv.getBoundingClientRect(); return { left: r.left + b[0] * r.width / W, top: r.top + b[1] * r.height / H, width: b[2] * r.width / W, height: b[3] * r.height / H }; },
      spot: function (k, b, focus) { var g = this; return { key: k, box: function () { return g.at(b); }, focus: focus, press: function () { var r = g.at(b); pointer('pointerdown', cv, nextId, r.left + r.width / 2, r.top + r.height / 2); pointer('pointerup', cv, nextId++, r.left + r.width / 2, r.top + r.height / 2); } }; },
      items: function () {
        var g = this;
        if (game.state === 'title') return [g.spot('start', START_BTN), g.spot('loadout', LOADOUT_BTN)];
        if (game.state !== 'loadout') return [];
        return tabItems().map(function (t, n) { return g.spot('card' + n, cardBox(n), function () { sel = n; }); })
          .concat(TAB_BOX.map(function (b, n) { return g.spot('tab' + n, b); }), [g.spot('back', BACK_BTN, function () { sel = -1; })]);
      },
      back: function () { if (game.state === 'loadout') choose(-1); }, tabs: function (d) { if (game.state === 'loadout') setTab(1 - ltab); },
      was: {},
      frame: function () {
        var g = this, x = pad.axes[0], y = pad.axes[1], w = { left: x < -0.35 || held[LEFT], right: x > 0.35 || held[RIGHT], up: y < -0.5 || held[UP], down: y > 0.5 || held[DOWN], jump: held[A] || held[B] || held[RT] };
        Object.keys(w).forEach(function (k) { if (!!g.was[k] !== !!w[k]) { g.was[k] = !!w[k]; keys[k] = w[k] ? 1 : 0; if (k === 'jump' && w[k]) { jumpEdge = true; } } });
      },
      edgeFrame: true,
      press: function (b) { if (b === A || b === START) { anyPress = true; unlockAudio(); } else if (b === SELECT) toggleMute(); },
      release: function () { for (var k in this.was) if (this.was[k]) { this.was[k] = false; keys[k] = 0; } }
    },

    'money-rack': {
      // The whole game is one canvas, but it reports where its buttons are.
      ready: function () { return !!window.__mr && !!q('#game canvas'); },
      playing: function () { return __mr.scene === 'game' || __mr.scene === 'boot'; },
      size: { 'TAP TO START': [300, 84], DAILY: [200, 84], 'BALL SHOP': [240, 58], SOUND: [44, 44], BACK: [130, 56], START: [240, 72], 'PLAY AGAIN': [280, 72], MENU: [140, 52], SHOP: [140, 52] },
      items: function () {
        var g = this, n = Math.max(0.55, Math.min(1.3, Math.min(innerWidth, innerHeight) / 720)), o = [], b = __mr.buttons || {}, c = __mr.cards, dpr = Math.min(2, Math.max(1, devicePixelRatio || 1)), cv = q('#game canvas');
        var add = function (k, x, y, w, h) {
          o.push({ key: __mr.scene + k, box: function () { var r = cv.getBoundingClientRect(); return { left: r.left + x - w / 2, top: r.top + y - h / 2, width: w, height: h }; },
            press: function () { var r = cv.getBoundingClientRect(); mouse('mousemove', cv, r.left + x, r.top + y, false); mouse('mousedown', cv, r.left + x, r.top + y, true); mouse('mouseup', cv, r.left + x, r.top + y, false); } });
        };
        var buttons = function () { Object.keys(b).sort(function (p, r) { return (r === g.main[__mr.scene]) - (p === g.main[__mr.scene]); }).forEach(function (k) { var s = g.size[k] || [150, 56]; if (k === 'BACK' && c) s = [220, 64]; add(k, b[k].x, b[k].y, s[0] * n, s[1] * n); }); };
        if (c) {
          var ids = Object.keys(c), gap = function (f) { var v = ids.map(function (i) { return c[i][f]; }).sort(function (p, r) { return p - r; }), d = 1e9; v.forEach(function (e, i) { if (i && e - v[i - 1] > 4) d = Math.min(d, e - v[i - 1]); }); return d === 1e9 ? 120 * dpr : d; };
          var w = gap('x') / dpr - 8 * n, h = gap('y') / dpr - 8 * n; ids.forEach(function (i) { add(i, c[i].x / dpr, c[i].y / dpr, w, h); });
        }
        buttons();
        return o;
      },
      main: { title: 'TAP TO START', end: 'PLAY AGAIN', daily: 'START' },
      back: function () { if (__mr.scene === 'shop' || __mr.scene === 'daily') tap('Escape'); else if (__mr.scene === 'end') { var i = this.items().filter(function (o) { return o.key === 'endMENU'; })[0]; if (i) i.press(); } },
      keys: function () { return { Space: held[A] || held[X] || held[RT] || held[B] }; },
      press: function (b) { if (b === Y || b === SELECT) tap('KeyC'); }
    }
  };
  var G = GAMES[m[1]];

  /* ---------- running it ---------- */
  var looping = false, lastT = 0, wasOn = false;
  // Works out whether we're in a menu; returns true if so.
  function state() {
    var menu = !G.playing();
    if (menu !== inMenu) {
      var played = inMenu === false; letGo(); inMenu = menu; cur = curBox = null; rep = null; flick.x = flick.y = 0;
      if (played) menuAt = now();
      if (played) rep = { dir: 'wait', at: 1e15 };  // a stick still pushed from play mustn't move the ring until it is let go
      for (var k = 0; played && k < 16; k++) if (held[k]) used(k);
      if (!menu) draw();
    }
    if (G.masks) G.masks(menu);
    return menu;
  }
  function update() {
    if (!pad.connected) { if (wasOn) { wasOn = false; letGo(); padMode = false; if (G.masks) G.masks(false); if (G.badges) G.badges(false); for (var j = 0; j < 17; j++) held[j] = false; inMenu = null; cur = null; draw(); } return; }
    wasOn = true;
    if (G.ready && !G.ready()) { start(); return; }
    var edges = [], k, v;
    for (k = 0; k < 17; k++) { v = pad.buttons[k] > (held[k] ? 0.2 : 0.35); if (v !== held[k]) { held[k] = v; if (v) edges.push(k); } }
    var menu = state(), wasShown = padShown();
    if (edges.length || Math.max(Math.abs(pad.axes[0]), Math.abs(pad.axes[1]), Math.abs(pad.axes[2]), Math.abs(pad.axes[3])) > 0.5) padMode = true;
    if (G.badges) G.badges(padMode);
    if (!menu) { if (G.keys) holdKeys(G.keys()); if (G.edgeFrame) G.frame(0); }
    for (k = 0; k < edges.length; k++) {
      if (inMenu !== menu) break;
      if (menu) {
        if (edges[k] >= UP && edges[k] <= RIGHT) continue;
        if (!wasShown && edges[k] !== START) { check(true); continue; } // the first press only shows where you are
        if (now() - menuAt < 300 && edges[k] !== START) continue;                                               // still mashing from the round
        menuButton(edges[k]);
        state();
      } else { if (G.press) G.press(edges[k], edges); if (state()) menuAt = -1e9; } // a menu they just asked for
    }
    if (inMenu) menuFrame(0, menu && !wasShown);
    start();
  }
  function start() { if (!looping && pad.connected) { looping = true; lastT = now(); requestAnimationFrame(loop); } }
  function loop() {
    if (!pad.connected) { looping = false; return; }
    requestAnimationFrame(loop);
    if (G.ready && !G.ready()) return;
    var t = now(), dt = Math.min(0.05, (t - lastT) / 1000); lastT = t;
    if (state()) menuFrame(dt);
    else { if (G.keys) holdKeys(G.keys()); if (G.frame) G.frame(dt); }
  }
  // A real finger puts the ring away until the controller is used again.
  function finger(e) { if (e.isTrusted && padMode) { padMode = false; if (G.badges) G.badges(false); draw(); } }
  addEventListener('pointerdown', finger, true); addEventListener('touchstart', finger, { capture: true, passive: true });

  pad.on(function () { try { update(); } catch (e) { console.error('pad', e); } });
  window.__padGame = { name: m[1], info: function () { return { menu: inMenu, ring: padShown() && inMenu, on: cur && (cur.el ? cur.el.id || label(cur.el).replace(/\s+/g, ' ').slice(0, 40) : cur.key), held: Object.keys(keysDown).concat(Object.keys(fingers), G.look ? ['look'] : []) }; } };
  // For tests: every choice on screen and where each direction leads from it.
  window.__padGame.map = function () { var l = items(); return l.map(function (o) { return { n: o.el ? o.el.id || label(o.el).replace(/\s+/g, ' ').slice(0, 40) : o.key, on: same(o, cur), at: o.at, to: [[0, -1], [0, 1], [-1, 0], [1, 0]].map(function (d) { var t = ahead(l, o, d[0], d[1]); return t ? l.indexOf(t) : -1; }) }; }); };
  if (pad.connected) update();
})();
