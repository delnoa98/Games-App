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
