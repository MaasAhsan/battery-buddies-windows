// The notch: a shape that grows, two eyes, a tail and the files it holds.
// Everything moves on springs. When they come to rest nothing is drawn at all, so a quiet notch costs next to nothing.
const K = .72, W = 900, H = 338 / K, C = 450, STEP = 22, REST = 44, HOLE = { w: 110, h: 36 }, MOST = 8, SHEET = { w: 136, h: 168 }, DISC = 33, SPOT = { x: C - 273, y: 382 };
const cv = document.getElementById('c'), g = cv.getContext('2d'), now = () => performance.now() / 1000, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const still = matchMedia('(prefers-reduced-motion: reduce)'); let S = null, look = { eyes: 'pill', colour: 0, right: 'left', tail: true, hover: true };
let mode = 'idle', note = null, waiting = null, focus = null, song = null, cover = null, tint = PLAIN, ink = PLAIN.map(c => [...c]), level = { kind: 'volume', v: 0 }, zones = [], over = null, down = null, seen = false, tuck = false;
let calm = still.matches, frugal = false; still.onchange = () => { calm = still.matches; wake(); };
const battery = () => S.battery, low = () => battery().present && battery().level <= 20 && !battery().plugged, playing = () => !!song?.playing, home = () => playing() ? 'music' : 'open', timed = () => (song?.length ?? 0) > 1;
const beats = () => playing() && !focus && !low() && look.right !== 'none', left = () => focus ? Math.max(0, (focus.end - Date.now()) / 1000) : 0, saverOn = () => battery().saver || S.saverMine, waits = () => S.saverMine && !battery().saver && battery().plugged;

// MARK: words
const twelve = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12, two = n => String(n).padStart(2, '0');
const clock = d => `${twelve ? (d.getHours() + 11) % 12 + 1 : two(d.getHours())}:${two(d.getMinutes())}`;
const inMin = m => new Date(Date.now() + m * 60000), roundTo5 = d => new Date(Math.round(d / 300000) * 300000);
const runOut = () => battery().present && !battery().charging && !battery().plugged && battery().minutes != null ? inMin(battery().minutes) : null;
const lastUntil = () => { const e = runOut(); return e ? 'You’ll last until about ' + clock(battery().minutes < 20 ? e : roundTo5(e)) : null; };
function headline() {
  const b = battery(), l = b.level; if (!b.present) return ['Running on power', 'This PC has no battery'];
  if (b.plugged) return l >= 100 ? ['Fully charged', 'Plugged in'] : b.charging ? [b.minutes != null ? 'Full at ' + clock(inMin(b.minutes)) : 'Charging', `Plugged in, ${l}%`] : ['Plugged in', 'Not charging right now'];
  return lastUntil() ? [lastUntil(), S.busy ? `${fit(S.busy.short, 210, 17, 500)} is using the most` : 'At the rate you’re using it now'] : [l + '% left', 'Working out how long that lasts'];
}

// MARK: pages
const zone = (id, name, x, y, w, h, act, on) => zones.push({ id, name, x, y, w, h, act, on });
function button(c, id, s, x, y, main, act, on) { const w = wide(s) + 36; zone(id, s, x, y, w, 38, act, on); R(c, x, y, w, 38, 19, main ? over === id ? '#fff' : WARM : over === id ? KEY_OVER : KEY); T(c, s, x + w / 2, y + 24.5, 16, 600, main ? INK : WARM, 'center'); return w; }
const PAINT = {
  idle(c) {
    const x = C + HOLE.w / 2 + 62, y = HOLE.h / 2 + 6, b = battery(), l = b.level, col = low() ? AMBER : WARM; if (beats()) return;
    if (focus) { const s = Math.ceil(left()); return T(c, `${Math.floor(s / 60)}:${two(s % 60)}`, x, y, 17, 600, WARM, 'right'); }
    if (!b.present) return;
    if (look.right === 'left') { const m = b.minutes == null ? null : about(b.minutes); T(c, b.plugged ? l >= 100 ? 'Full' : l + '%' : m == null ? l + '%' : m < 60 ? m + ' min' : `${Math.floor(m / 60)}h ${two(m % 60)}`, x, y, 17, 600, col, 'right'); }
    if (look.right === 'percent') T(c, l + '%', x, y, 17, 600, col, 'right');
    if (look.right === 'meter') for (let i = 0; i <= 10; i++) { const X = x - 52 + i * 5.2; L(c, X, y - 13, X, y + 1, i * 10 <= l ? col : RAIL, 2); }
  },
  alert(c) {
    if (!note) return; const x = C - 148; T(c, fit(note.title, 440, 22, 600), x, 98, 22, 600); T(c, fit(note.text, 440, 17, 500), x, 126, 17, 500, DIM);
    if (note.button) { const w = button(c, 'yes', fit(note.button, 260, 16, 600), x, 146, true, note.go), X = x + w + 6; zone('no', 'Not now', X, 146, wide('Not now') + 32, 38, close); T(c, 'Not now', X + 16, 170.5, 16, 600, over === 'no' ? WARM : DIM); }
  },
  drop(c) { const full = files.length >= MOST; T(c, full ? 'My pocket is full' : 'Drop it in', C - 46, 86, 22, 600); T(c, full ? 'Take something out first.' : 'I’ll hold on to it.', C - 46, 110, 16, 500, DIM); },
  open(c) {
    const b = battery(), d = new Date(), s = new Date(d); s.setMinutes(0, 0, 0); const x0 = C - 302, y = 218, X = t => x0 + clamp((t - s) / 3600000, 0, 6) * 604 / 6, [a, line] = headline(), hint = over === 'clean' ? 'Clean your keyboard: the keys are ignored for a minute' : waits() ? 'Battery Saver starts when you unplug' : null, oops = S.saverError;
    T(c, a, C - 214, 96, 30, 600); T(c, fit(oops || hint || line, 520, 17, 500), C - 214, 125, 17, 500, oops ? AMBER : hint ? WARM : DIM); if (b.present) T(c, b.level + '%', C + 306, 96, 30, 600, low() ? AMBER : WARM, 'right');
    if (b.minutes != null) { const ix = C - 214 + wide(a, 30, 600) + 24, iy = 86, on = over === 'about', k = on ? INK : WARM; zone('about', 'How this time is worked out', ix - 17, iy - 17, 34, 34, () => go('about')); O(c, ix, iy, 10.5, on ? WARM : KEY); O(c, ix, iy - 4.6, 1.5, k); L(c, ix, iy - .6, ix, iy + 5, k, 2.2); }
    for (let h = 0; h <= 6; h++) { const v = (d.getHours() + h) % 24; T(c, String(twelve ? (v + 11) % 12 + 1 : v), x0 + h * 604 / 6, y + 34, 15, 500, DIM, 'center'); }
    const nx = X(d), end = b.plugged || !b.present ? x0 + 604 : runOut() ? X(runOut()) : null; L(c, x0, y, nx, y, RAIL, 4);
    if (end != null) { if (end < x0 + 594) L(c, end + 9, y, x0 + 604, y, DOTS, 4, true); L(c, nx, y, Math.max(nx, end), y, WARM, 4); } else L(c, nx, y, x0 + 604, y, DOTS, 4, true);
    cat(c, Math.max(nx, x0 + 22), y - 1, .7);
    let x = C - 306; const put = (id, s, main, act, on) => { x += button(c, id, s, x, 290, main, act, on) + 10; };
    // with every button showing there is only room for the short name; the light colour already says it is on
    const tight = S.busy && focus, st = S.saverBusy ? 'One moment…' : tight ? 'Saver' : waits() ? 'Saver when unplugged' : saverOn() ? 'Battery Saver on' : 'Battery Saver', at = tight ? 'Screen on' : S.awake ? 'Screen stays on' : 'Keep screen on', saver = b.present && S.helper;
    if (S.busy) { const room = 604 - 92 - [saver && st, at, focus && 'Stop timer'].filter(Boolean).reduce((n, t) => n + wide(t) + 46, 0) - 36; put('quit', fit('Close ' + S.busy.short, room, 16, 600), true, () => app.send('quit-busy')); }
    if (saver) put('saver', st, saverOn(), () => app.send('saver'), saverOn()); put('awake', at, S.awake, () => app.send('awake'), S.awake); if (focus) put('stop', 'Stop timer', false, () => setFocus(null));
    if (S.helper) { zone('clean', 'Clean your keyboard', C + 220, 290, 38, 38, () => app.send('clean')); const q = over === 'clean' ? KEY_OVER : KEY; R(c, C + 220, 290, 38, 38, 19, q); R(c, C + 228, 301.5, 22, 15, 3.5, WARM); R(c, C + 229.8, 303.3, 18.4, 11.4, 2, q); for (let i = 0; i < 4; i++) O(c, C + 233.1 + i * 3.95, 306.8, 1.15, WARM); L(c, C + 235, 311.4, C + 243, 311.4, WARM, 1.8); }
    const u = C + 287, v = 309, k = over === 'custom' ? KEY_OVER : KEY; zone('custom', 'Customise', C + 268, 290, 38, 38, () => go('custom')); R(c, C + 268, 290, 38, 38, 19, k); for (const [dy, dx] of [[-5, 3], [5, -3]]) { L(c, u - 8, v + dy, u + 8, v + dy); O(c, u + dx, v + dy, 4.4, WARM); O(c, u + dx, v + dy, 2.4, k); }
    if (song) { const X = C - 214, Y = SPOT.y, two = !!song.artist; T(c, fit(song.title, 370, 17, 600), X, two ? Y - 4 : Y + 6, 17, 600); if (two) T(c, fit(song.artist, 370, 15, 500), X, Y + 17, 15, 500, DIM); zone('record', 'Show the music', SPOT.x - 33, Y - 33, 66, 66, () => go('music')); keys(c, C + 239, Y); }
  },
  /** The open notch while music plays. */
  music(c) {
    if (!song) return; const x = C - 78, y = timed() ? 0 : 6, two = !!song.artist, l = battery().level;
    T(c, fit(song.title, 336, 28, 600), x, (two ? 124 : 136) + y, 28, 600); if (two) T(c, fit(song.artist, 336, 18, 500), x, 151 + y, 18, 500, '#ffffffb3'); keys(c, x + 67, timed() ? 214 : 194);
    // the way to the battery
    const b = battery().present ? l + '%' : 'Day', w = wide(b) + 58, X = C + 272 - w, by = 73, bx = X + 14; zone('battery', battery().present ? `Show the battery, ${l} percent` : 'Show the day', X, 56, w, 34, () => go('open')); R(c, X, 56, w, 34, 17, over === 'battery' ? '#ffffff42' : '#ffffff26');
    c.strokeStyle = WARM; c.lineWidth = 1.6; c.beginPath(); c.roundRect(bx, by - 6, 22, 12, 3.6); c.stroke(); R(c, bx + 23.4, by - 2.4, 2, 4.8, 1, WARM); R(c, bx + 2.4, by - 3.6, Math.max(2, 17.2 * l / 100), 7.2, 1.6, low() ? AMBER : WARM); T(c, b, X + w - 14, by + 5.5, 16, 600, WARM, 'right');
  },
  /** Where the time comes from, and why it can be wrong. */
  about(c) { T(c, battery().plugged ? 'How long until full' : 'How long you’ll last', C - 214, 106, 26, 600); let y = 170; S.story.forEach((s, i) => { for (const l of lines(s, 612, 17)) { T(c, l, C - 306, y, 17, 500, i ? DIM : WARM); y += 25; } y += 11; }); button(c, 'back', 'Done', C + 306 - wide('Done') - 36, 76, true, () => go('open')); },
  custom(c) {
    T(c, 'Make it yours', C - 214, 96, 26, 600); let y = 134; const col = COLOURS[look.colour][1];
    const row = (name, key, list, pic) => {
      T(c, name, C - 306, y + 20, 16, 500, DIM); let x = C - 150;
      for (const [v, s] of list) { const on = look[key] === v, w = pic ? 58 : wide(s, 15.5, on ? 600 : 500) + 30, id = key + v; zone(id, `${name}: ${s}`, x, y - 3, w, 36, () => app.send('set', { [key]: v }), on); R(c, x, y - 3, w, 36, 18, on && !pic ? WARM : on || over === id ? RAIL : '#1d1c1f'); if (pic) pic(v, x + w / 2, y + 15); else T(c, s, x + w / 2, y + 20.5, 15.5, on ? 600 : 500, on ? INK : WARM, 'center'); x += w + 8; }
      y += 41;
    };
    row('Eyes', 'eyes', Object.entries(EYES).map(([k, e]) => [k, e.name]), (v, x, y) => stillEyes(c, v, x, y, .5, col)); row('Colour', 'colour', COLOURS.map(([n], i) => [i, n]), (v, x, y) => O(c, x, y, 9, COLOURS[v][1]));
    row('On the right', 'right', [['left', 'Time left'], ['percent', 'Percent'], ['meter', 'Meter'], ['none', 'Nothing']]); row('Tail', 'tail', [[true, 'Hanging'], [false, 'Hidden']]); row('Opens when you', 'hover', [[true, 'Hover'], [false, 'Click']]); row('Maximised window', 'large', [['tuck', 'Tuck away'], ['stay', 'Stay']]); row('In full screen', 'full', [['hide', 'Hide'], ['stay', 'Stay']]);
    button(c, 'back', 'Done', C + 306 - wide('Done') - 36, 66, true, () => go('open'));
  },
  /** Volume or brightness while you slide along the edge of the touchpad. */
  level(c) {
    const y = HOLE.h + 30, x0 = C - 96, v = level.v, lit = v * 16;
    if (level.kind === 'brightness') { const x = C - 124, r = 4 + 2.5 * v; O(c, x, y, r, WARM); for (let i = 0; i < 8; i++) { const a = i * TAU / 8, u = r + 3.5, w = u + 1.5 + 3 * v; L(c, x + Math.cos(a) * u, y + Math.sin(a) * u, x + Math.cos(a) * w, y + Math.sin(a) * w, WARM, 2.2); } }
    else { const x = C - 134; c.fillStyle = WARM; c.beginPath(); c.moveTo(x, y - 3.5); for (const [a, b] of [[4, -3.5], [10, -9], [10, 9], [4, 3.5], [0, 3.5]]) c.lineTo(x + a, y + b); c.fill(); if (v < .004) { L(c, x + 14, y - 4, x + 22, y + 4, WARM, 2.2); L(c, x + 22, y - 4, x + 14, y + 4, WARM, 2.2); } else { c.strokeStyle = WARM; c.lineWidth = 2.2; c.lineCap = 'round'; for (const r of v > .5 ? [5, 9.5] : [5]) { c.beginPath(); c.arc(x + 11, y, r, -.8, .8); c.stroke(); } } }
    for (let i = 0; i < 16; i++) { const x = x0 + i * 13.2, f = clamp(lit - i), h = 15 + Math.max(0, 1 - Math.abs(lit - i - .5) / 2.2) * 11; L(c, x, y - h / 2, x, y + h / 2, RAIL, 4); if (f > .02) { c.globalAlpha = f; L(c, x, y - h / 2, x, y + h / 2, WARM, 4); c.globalAlpha = 1; } }
    T(c, String(Math.round(v * 100)), C + 172, y + 7, 20, 600, WARM, 'right');
  },
};
function keys(c, mid, y) {
  [['back', 'Previous song'], ['play', song.playing ? 'Pause' : 'Play'], ['next', 'Next song']].forEach(([id, name], i) => {
    const m = mid + (i - 1) * 48, main = id === 'play', k = main ? INK : WARM; zone(id, name, m - 19, y - 19, 38, 38, () => app.send('music', id));
    R(c, m - 19, y - 19, 38, 38, 19, down === id ? main ? '#b9b5ae' : '#5a575e' : main ? over === id ? '#fff' : WARM : mode === 'music' ? over === id ? '#ffffff42' : '#ffffff26' : over === id ? KEY_OVER : KEY);
    // rounded corners come from a line of the same colour around the triangle
    const wedge = (a, tip, h) => { c.fillStyle = c.strokeStyle = k; c.lineWidth = 2.4; c.lineJoin = 'round'; c.beginPath(); c.moveTo(a, y - h); c.lineTo(tip, y); c.lineTo(a, y + h); c.closePath(); c.fill(); c.stroke(); };
    if (main) { if (song.playing) for (const d of [-4, 4]) L(c, m + d, y - 5.5, m + d, y + 5.5, k, 4); else wedge(m - 3.6, m + 6.4, 6); } else { const d = id === 'next' ? 1 : -1; wedge(m - 5.5 * d, m + 2.5 * d, 5); L(c, m + 6 * d, y - 5, m + 6 * d, y + 5, k, 2.6); }
  });
}
// every page is drawn once and kept as a picture, only as long as it can be seen
const pages = {}, fades = {}; for (const m in PAINT) fades[m] = m === 'idle' ? 1 : 0;
const scale = () => K * (devicePixelRatio || 1);
function draw(m) {
  if (!S || m !== mode && m !== 'idle') return; const kept = zones; zones = []; const s = scale(), h = m === 'idle' ? 60 : m === 'level' ? 110 : 450, w = Math.ceil(W * s), hh = Math.ceil(h * s);
  let p = pages[m]; if (!p || p.width !== w || p.height !== hh) p = pages[m] = new OffscreenCanvas(w, hh); const c = p.getContext('2d'); c.reset(); c.scale(s, s); PAINT[m](c); if (m !== mode) zones = kept; else spots(); dirty = true;
}
function drawAll() { draw('idle'); if (mode !== 'idle') draw(mode); wake(); }
/** The same buttons for screen readers. */
let spotted = '';
function spots() {
  const l = mode === 'idle' ? [{ name: `Notch, battery ${battery().level} percent, ${S.line}`, x: C - nl.t, y: 0, w: nl.t + nr.t, h: nh.t, act: () => { pin = now() + 8; go(home()); } }] : zones, key = JSON.stringify(l.map(z => [z.name, z.on, z.x])); if (key === spotted) return; spotted = key;
  document.getElementById('zones').replaceChildren(...l.map(z => { const b = document.createElement('button'); b.textContent = z.name; b.tabIndex = -1; if (z.on != null) b.setAttribute('aria-pressed', !!z.on); b.style.cssText = `left:${z.x * K}px;top:${z.y * K}px;width:${z.w * K}px;height:${z.h * K}px`; b.onclick = z.act; return b; }));
}

// MARK: moving between sizes
const nl = new Spring(127, 520, 40), nr = new Spring(127, 520, 40), nh = new Spring(HOLE.h, 520, 40), nc = new Spring(15, 520, 44), ex = new Spring(-91, 480, 39), ey = new Spring(18, 480, 39), ek = new Spring(.54, 480, 40), gx = new Spring(0, 170, 20), gy = new Spring(0, 170, 20), ty = new Spring(-60, 300, 30);
const body = [nl, nr, nh, nc, ex, ey, ek, gx, gy, ty];
function place() {
  const half = HOLE.w / 2, right = look.right !== 'none' && S?.battery.present || focus || playing() && look.right !== 'none', two = !!note?.button;
  const [l, r, h, c, x, y, k] = {
    idle: [half + 72, half + (right ? 72 : 8), HOLE.h, 15, -half - 36, HOLE.h / 2 + (playing() ? 3 : 0), .54], alert: [320, 320, two ? 206 : 154, 40, -232, two ? 118 : 104, 1.4], open: [360, 360, song ? 436 : 356, 44, ...(playing() ? [-268, 102, .86] : [-274, 98, 1.15])],
    music: [300, 300, timed() ? 262 : 244, 44, -184, timed() ? 146 : 138, 1.55], about: [360, 360, S?.battery.plugged ? 262 : 392, 44, -274, 98, 1.15], custom: [360, 360, 434, 44, -274, 88, 1.15], level: [220, 200, HOLE.h + 62, 30, -176, HOLE.h + 30, .86], drop: [220, 220, 134, 36, -124, 88, 1.3] }[mode];
  nl.t = l; nr.t = r; nh.t = h; nc.t = c; ex.t = x; ey.t = y; ek.t = k;
}
function shape(l, r, h, c) {
  const p = new Path2D(), a = C - l, b = C + r, f = Math.min(9, h / 3); c = Math.min(c, h / 2); const q = c * .32;
  p.moveTo(a - f, 0); p.quadraticCurveTo(a, 0, a, f); p.lineTo(a, h - c); p.bezierCurveTo(a, h - q, a + q, h, a + c, h); p.lineTo(b - c, h); p.bezierCurveTo(b - q, h, b, h - q, b, h - c); p.lineTo(b, f); p.quadraticCurveTo(b, 0, b + f, 0); p.lineTo(b + f, -4); p.lineTo(a - f, -4); p.closePath(); return p;
}
function go(m) {
  if (m === mode) return; mode = m; over = down = null; if (m !== 'alert') note = null; place(); draw(m); app.send('mode', m);
  setTimeout(() => { for (const k in pages) if (k !== mode && k !== 'idle') delete pages[k]; }, 400);
  if (m === 'idle') { spots(); if (waiting) { const n = waiting; waiting = null; setTimeout(() => say(n), 600); } } wake();
}
let noteEnd = 0, pin = 0, glad = 0, peek = false, atTop = 0;
const busyMode = () => ['open', 'music', 'about', 'custom', 'drop', 'level'].includes(mode) || !!pull;
/** Never interrupts what you are doing. */
function say(n) {
  if (!seen || !S) return; if (busyMode()) { waiting = n; return; }
  note = n; noteEnd = now() + (n.seconds || 7); document.getElementById('say').textContent = n.title + '. ' + n.text; if (mode === 'alert') { place(); draw('alert'); blink(); } else go('alert'); wakeAfter((n.seconds || 7) + .05);
}
function close() { note = null; pin = now() + .5; go('idle'); }
function cheer(s = 1.4) { glad = now() + s; wake(); wakeAfter(s + .02); }

// MARK: eyes
let mood = 'open', shown = 'open', shut = 0, shutAt = 0, stir = now(), glance = [0, 0], glanceEnd = 0, looked = [0, 0];
function blink() { shutAt = now(); wake(); }
function feel(t) {
  if (mode === 'alert' && note) return note.mood || 'open'; if (mode === 'drop' || pull) return 'wide'; if (mode === 'level') return level.v < .04 ? 'sleep' : level.v > .85 ? 'wide' : 'open';
  if (t < glad) return 'happy'; if (low()) return 'half'; if (playing() && !focus && ['idle', 'open', 'music'].includes(mode)) return 'happy'; if (mode === 'idle' && t - stir > 25) return 'sleep'; return focus ? 'focus' : 'open';
}
function drawEyes(c) {
  const k = ek.v, x = C + ex.v + gx.v * k, y = ey.v + gy.v * k, b = EYES[look.eyes], col = low() && shown === 'half' ? AMBER : COLOURS[look.colour][1], f = { wide: 1.18, half: .5, focus: .66 }[shown] || 1; c.lineCap = 'round'; c.fillStyle = c.strokeStyle = col;
  for (const s of [-1, 1]) {
    const X = x + s * b.gap * k;
    if (shown === 'happy' && shut < .5) { c.lineWidth = 5.4 * k; c.beginPath(); c.moveTo(X - 9 * k, y + 5 * k); c.quadraticCurveTo(X, y - 11 * k, X + 9 * k, y + 5 * k); c.stroke(); }
    else if (shown === 'sleep') { c.lineWidth = 4.6 * k; c.beginPath(); c.moveTo(X - 7 * k, y + 5 * k); c.lineTo(X + 7 * k, y + 5 * k); c.stroke(); }
    else {
      const h = Math.max(4, b.h * f * (1 - shut)); c.save(); c.translate(X, y + (shown === 'half' ? 6 * k : 0)); if (shown === 'focus') c.rotate(s * -9 * Math.PI / 180); R(c, -b.w * k / 2, -h * k / 2, b.w * k, h * k, Math.min(b.r, h / 2) * k, col);
      if (look.eyes === 'cat' && h > 9) { const w = (shown === 'wide' ? 8 : 4.4) * k; R(c, -w / 2 + gx.v * k * .45, -h * .3 * k, w, h * .6 * k, 2.2 * k, INK); } c.restore();
    }
  }
  if (phones > 0) { c.save(); c.globalAlpha *= phones; c.translate(x, y); c.scale(k, k); c.strokeStyle = c.fillStyle = `rgb(${ink[0].map(Math.round)})`; c.lineWidth = 6.4; c.beginPath(); c.moveTo(-37, 2); c.bezierCurveTo(-37, -44, 37, -44, 37, 2); c.stroke(); for (const i of [-38, 38]) { c.beginPath(); c.roundRect(i - 7.5, -11, 15, 28, 7); c.fill(); } c.restore(); }
}

// MARK: headphones, little bars and the record, while music plays
// Moving smoothly all day would cost battery. So it dances when a song starts or you come near, then rests. Plugged in, the little bars go on slowly.
let phones = 0, danceEnd = 0, spin = 0, arm = -.42, disc = null, gleam = null, discFor;
const dance = () => { danceEnd = now() + 8; wake(); }, wave = (t, a, b, s, o = 0) => a + (b - a) * (.5 - .5 * Math.cos((t + o) / s * Math.PI)), wearing = () => playing() && ['idle', 'open', 'music'].includes(mode);
/** Frames a second the music asks for. */
function musicRate(t) { if (!wearing() || !seen) return 0; const run = mode === 'music' && timed() ? 8 : 0; if (calm) return run; if (mode !== 'idle') return frugal ? Math.max(run, mode === 'open' ? 30 : 0) : 60; if (frugal || hiddenAway()) return 0; return t < danceEnd ? 60 : S.battery.plugged && beats() && !S.away ? 10 : 0; }
function drawMusic(c, t, dt, fast) {
  const go = fast && !calm && !frugal;
  if (mode === 'idle' && beats()) [[.25, .8, .52, .1, .4], [.4, 1, .44, .3, .85], [.2, .85, .6, .2, .55], [.35, 1, .48, 0, 1], [.3, .75, .56, .35, .6]].forEach(([a, b, s, o, rest], i) => { const h = 22 * (musicRate(t) ? wave(t, a, b, s, o) : rest); R(c, C + HOLE.w / 2 + 28.2 + i * 7.2, HOLE.h / 2 - h / 2, 3.6, h, 1.8, `rgb(${ink[[0, 0, 1, 1, 2][i]].map(Math.round)})`); });
  if (mode === 'music' && timed()) { const f = clamp((song.reached + (song.playing ? Date.now() / 1000 - song.at : 0)) / song.length); R(c, C - 78, 176, 330, 4, 2, '#ffffff33'); if (f > 0) R(c, C - 78, 176, Math.max(4, 330 * f), 4, 2, WARM); }
  if (mode === 'open' && song) {
    if (!disc || discFor !== cover || disc.s !== scale()) { discFor = cover; const s = scale(); disc = record(DISC, cover, s); gleam = shine(DISC, s); disc.s = s; }
    if (song.playing && !calm) spin += dt * TAU / 4; const r = DISC, { x, y } = SPOT; c.save(); c.translate(x, y); c.rotate(spin); c.drawImage(disc, -r, -r, r * 2, r * 2); c.restore(); c.drawImage(gleam, x - r, y - r, r * 2, r * 2);
    // the arm turns around its foot, beside the record
    c.save(); c.translate(x + 37, y - 27); c.rotate(arm); c.strokeStyle = WARM; c.lineWidth = 2.6; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(0, 0); c.lineTo(-3, 25); c.lineTo(-14, 39); c.stroke(); O(c, 0, 0, 4.6, WARM); L(c, -11.5, 36, -15.5, 41, WARM, 6); c.restore();
  } else disc = gleam = null;
  return go ? wave(t, -.8, 1.2, .42) : 0; // a small, calm nod
}

// MARK: the tail, a rope of 13 points. Pull it: every notch is five minutes
const ropeX = () => C + HOLE.w / 2 - 14, rope = Array.from({ length: 13 }, (_, i) => ({ x: ropeX(), y: 22 + i * 3, a: ropeX(), b: 22 + i * 3 }));
let pull = null, from = { x: 0, y: 0 }, len = 44, wag = 0, sway = 0, ropeStill = false;
const tailGoal = () => !look.tail || mode !== 'idle' ? 0 : focus ? REST + left() / 60 * 2.4 : REST, pulled = () => pull ? Math.round(clamp((len - REST - 6) / STEP, 0, 12)) * 5 : 0;
function swing(dt, t) {
  if (!pull) len += (tailGoal() - len) * (1 - Math.exp(-dt * 9)); if (calm && !pull) len = tailGoal();
  const ry = nh.v - 14, seg = Math.max(.6, (len + 14) / 12), n = Math.max(1, Math.round(dt / .008)), d = dt / n, was = rope.map(p => [p.x, p.y]), drag = pull || wag > 0 || sway > 0 ? .985 : .965;
  for (let q = 0; q < n; q++) {
    for (let i = 1; i < 13; i++) { const p = rope[i], u = i / 12, vx = (p.x - p.a) * drag, vy = (p.y - p.b) * drag, side = Math.sin(t * 2.6 + u * 1.5) * 320 * sway + Math.sin(t * 22) * 1500 * wag, curl = u > .65 && !pull ? (u - .65) * 2600 : 0; p.a = p.x; p.b = p.y; p.x += vx + (side * u + curl) * d * d; p.y += vy + (1500 - curl * .5) * d * d; }
    for (let j = 0; j < 14; j++) { rope[0].x = ropeX(); rope[0].y = ry; if (pull) { rope[12].x = pull.x; rope[12].y = pull.y; } for (let i = 1; i < 13; i++) { const a = rope[i - 1], b = rope[i], dx = b.x - a.x, dy = b.y - a.y, l = Math.max(.001, Math.hypot(dx, dy)), e = (l - seg) / l, k = i > 1 ? .5 : 1; if (i > 1) { a.x += dx * e * .5; a.y += dy * e * .5; } b.x -= dx * e * k; b.y -= dy * e * k; } }
  }
  wag = Math.max(0, wag - dt * .9); sway = Math.max(0, sway - dt * .4); ropeStill = !pull && !wag && !sway && rope.every((p, i) => Math.abs(p.x - was[i][0]) < .05 && Math.abs(p.y - was[i][1]) < .05); if (len < 6) ropeStill = true;
}
function drawTail(c) { if (len < 6) return; c.strokeStyle = INK; c.lineWidth = 12; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(rope[0].x, rope[0].y); for (let i = 1; i < 12; i++) c.quadraticCurveTo(rope[i].x, rope[i].y, (rope[i].x + rope[i + 1].x) / 2, (rope[i].y + rope[i + 1].y) / 2); c.lineTo(rope[12].x, rope[12].y); c.stroke(); }
/** The ruler beside a pulled tail, on its own dark tag so it can be read over any window. */
function drawRule(c) {
  if (!pull) return; const m = pulled(), h = STEP * 12 + 44, y = v => 22 + v / 5 * STEP; c.save(); c.translate(ropeX() + 72, nh.t + REST + 6 - 36); R(c, 0, 0, 44, h, 22, INK);
  for (let v = 0; v <= 60; v += 5) { const w = v === m ? 24 : v % 15 ? 11 : 18; L(c, 22 - w / 2, y(v), 22 + w / 2, y(v), v === m ? WARM : v < m ? DIM : '#5a575c', v === m ? 3.4 : 1.8); }
  const big = m > 0, a = big ? String(m) : 'Pull to set a timer', aw = big ? wide(a, 46, 300, -1.5) : 0, w = big ? aw + wide('min', 17, 500) + 44 : wide(a, 16, 500) + 32, hh = big ? 60 : 38, top = clamp(y(m) - hh / 2, 0, h - hh); R(c, 52, top, w, hh, big ? 22 : 19, INK);
  if (big) { T(c, a, 70, top + 46, 46, 300, WARM, 'left', -1.5); T(c, 'min', 76 + aw, top + 46, 17, 500, DIM); } else T(c, a, 68, top + 24.5, 16); c.restore();
}

// MARK: files, drawn as small sheets of paper. The files themselves stay where they are
let files = [], reveal = false, taken = null, restAt = 0, settled = true, dropAt = null;
function setFiles(l) {
  const old = files; files = l.map(f => { let s = old.find(o => o.path === f.path); if (!s) { const p = dropAt && now() - dropAt.t < 3 ? dropAt : { x: C, y: 0 }; s = { ...f, x: new Spring(p.x, 230, 24), y: new Spring(Math.min(nh.v, p.y + 40), 230, 24), q: new Spring(0, 200, 18), k: new Spring(.44, 260, 24) }; if (p.t) s.k.v = .62; } if (f.image && !s.pic) { const i = new Image(); i.onload = () => { s.pic = i; paper(s); wake(); }; i.src = f.image; } if (!s.page) paper(s); return s; }); wake();
}
function paper(s) {
  const p = s.page = new OffscreenCanvas(SHEET.w * 2, SHEET.h * 2), c = p.getContext('2d'); c.scale(2, 2); R(c, 0, 0, SHEET.w, SHEET.h, 6, PAPER); c.imageSmoothingQuality = 'high'; const cx = SHEET.w / 2, cy = 71;
  if (s.pic) { const f = s.icon ? 84 / Math.max(s.pic.width, s.pic.height) : Math.min(116 / s.pic.width, 122 / s.pic.height), w = s.pic.width * f, h = s.pic.height * f; c.drawImage(s.pic, cx - w / 2, cy - h / 2, w, h); } T(c, fit(s.name, SHEET.w - 22, 16, 500, false), 11, 154, 16, 500, PEN);
}
function sort() { const n = files.length, step = reveal ? Math.min(96, 560 / Math.max(1, n)) : Math.min(62, 300 / Math.max(1, n)), mid = C - (n < 3 ? 52 : 0); files.forEach((s, i) => { s.x.t = mid + (i - (n - 1) / 2) * step; s.y.t = HOLE.h + (reveal ? 122 : 22) + i % 2 * 5; s.q.t = (reveal ? [-3, 2, -1] : [-2, 1.5, -1])[i % 3]; s.k.t = reveal ? .66 : .44; }); }
function drawSheets(c) { c.imageSmoothingQuality = 'high'; for (const s of files) { if (s.gone) continue; c.save(); c.translate(s.x.v, s.y.v); c.rotate(s.q.v * Math.PI / 180); c.scale(s.k.v, s.k.v); c.shadowColor = '#00000047'; c.shadowBlur = 16 * scale(); c.shadowOffsetY = 5 * scale(); c.drawImage(s.page, -SHEET.w / 2, -SHEET.h, SHEET.w, SHEET.h); c.restore(); } }

// MARK: pointer
let mouse = { x: -999, y: -999 }, inSince = 0, outSince = 0, touching = false;
const hiddenAway = () => !S?.set.notch && mode === 'idle' || tuck && mode === 'idle' && !peek && !pull;
const inBody = (p, m = 0) => p.x > C - nl.v - m && p.x < C + nr.v + m && p.y < nh.v + m && p.y >= -2, sheetAt = p => mode === 'idle' && !inBody(p) ? files.findLast(s => Math.abs(p.x - s.x.v) < SHEET.w * s.k.v / 2 + 2 && p.y < s.y.v + 3 && p.y > s.y.v - SHEET.h * s.k.v) : null;
const onTail = p => mode === 'idle' && look.tail && !inBody(p) && rope.some(d => Math.hypot(d.x - p.x, d.y - p.y) < 13), zoneAt = p => mode === 'idle' ? null : zones.findLast(z => p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h);
/** True where a click belongs to the notch and not to the window behind it. */
const owns = p => !!pull || !!taken || !hiddenAway() && (inBody(p) || onTail(p) || !!sheetAt(p));
function touch(force) { const o = owns(mouse); if (o !== touching || force) { touching = o; app.send('touch', o); } }
function pointer(p) {
  if (!S || taken?.gone) return; const jumped = p.x !== mouse.x || p.y !== mouse.y; mouse = p; const t = now(); if (jumped) { if (t - stir > 25) wake(); stir = t; } hover(t); touch(); if (!jumped) return;
  if (playing() && mode === 'idle' && Math.abs(p.x - C) < nl.v + 60 && p.y < HOLE.h + 60 && p.y >= -2) dance();
  const dx = p.x - C - ex.v, dy = p.y - ey.v, l = Math.max(1, Math.hypot(dx, dy)), k = Math.min(1, l / 70), a = [dx / l * 7 * k, dy / l * 6 * k];
  // far away and on Lowest, the eyes stay put
  if (mode !== 'alert' && !(frugal && l > 420) && Math.hypot(a[0] - looked[0], a[1] - looked[1]) > .5) { looked = a; glanceEnd = 0; if (!hiddenAway()) wake(); }
  const z = zoneAt(p)?.id ?? null; if (z !== over) { over = z; if (mode !== 'idle') { draw(mode); wake(); } }
}
function hover(t) {
  // tucked away: it comes down when the pointer rests at the very top of the screen
  if (tuck && mode === 'idle' && !pull && !taken) {
    if (!peek) { if (mouse.y < 4 && mouse.y >= -2 && Math.abs(mouse.x - C) < nl.v + 30) { if (!atTop) { atTop = t; wakeAfter(.32); } else if (t - atTop > .3) { peek = true; pin = t + .35; atTop = 0; wake(); wakeAfter(.4); } } else atTop = 0; if (!peek) return; }
    else if (!(Math.abs(mouse.x - C) < Math.max(nl.v, 260) && mouse.y < HOLE.h + (reveal || files.length ? 150 : 90) && mouse.y >= -2)) { peek = reveal = false; wake(); return; }
  } else if (!tuck) peek = false;
  if (pull || taken || mode === 'drop' || t < pin) return;
  if (!settled && mode === 'idle') { if (Math.abs(mouse.x - C) < nl.t + 60 && mouse.y < HOLE.h + 60 && mouse.y > -10) return; settled = true; }
  if (mode === 'idle') {
    if (hiddenAway()) return;
    if (inBody(mouse) && look.hover) { if (!inSince) { inSince = t; wakeAfter(.1); } else if (t - inSince > .08) { inSince = 0; return go(home()); } } else inSince = 0;
    const w = Math.max(0, ...files.map(s => Math.abs(s.x.v - C))) + 40, r = files.length && !inBody(mouse) && Math.abs(mouse.x - C) < w && mouse.y >= nh.v && mouse.y < nh.v + (reveal ? 140 : 30);
    // only when the pointer rests there, not when it passes by
    if (!r) { restAt = 0; if (reveal) { reveal = false; wake(); } } else if (!restAt) { restAt = t; wakeAfter(.28); } else if (!reveal && t - restAt > .26) { reveal = true; wake(); } return;
  }
  reveal = false; restAt = 0;
  if (mode === 'level') { inSince = 0; if (t > noteEnd) { pin = t + .3; go('idle'); } return; }
  if (mode === 'alert') { if (inBody(mouse)) { if (noteEnd < t + 1.5) { noteEnd = t + 1.5; wakeAfter(1.55); } } else if (t > noteEnd) close(); return; }
  // counts as inside from the first moment, while it is still growing
  if (inBody(mouse, 18) || mouse.x > C - nl.t - 18 && mouse.x < C + nr.t + 18 && mouse.y < nh.t + 18 && mouse.y >= -2) outSince = 0; else if (look.hover) { if (!outSince) { outSince = t; wakeAfter(.2); } else if (t - outSince > .18) { outSince = 0; go('idle'); } }
}
const at = e => ({ x: e.clientX / K, y: e.clientY / K });
function stretch(p) { const ry = nh.t - 14, dx = p.x - ropeX(), dy = Math.max(30, p.y - ry), l = Math.max(1, Math.hypot(dx, dy)), m = clamp(l, REST + 14, REST + STEP * 12 + 24); len = m - 14; pull = { x: ropeX() + dx / l * m, y: ry + dy / l * m }; }
cv.onpointerdown = e => { if (e.button || !S) return; const p = at(e); mouse = p; from = p; down = null; cv.setPointerCapture(e.pointerId); const s = sheetAt(p); if (s) { taken = s; return; } if (onTail(p)) { stretch(p); wake(); return; } down = zoneAt(p)?.id ?? null; if (down && (mode === 'music' || mode === 'open')) { draw(mode); wake(); } };
cv.onpointermove = e => { const p = at(e); if (pull) { mouse = p; stir = now(); stretch(p); wake(); return; } if (taken) { mouse = p; if (!taken.gone && Math.hypot(p.x - from.x, p.y - from.y) > 5) { taken.gone = true; wake(); app.send('drag-file', taken.path); setTimeout(backAgain, 20000, taken); } return; } pointer(p); };
cv.onpointerup = e => {
  if (e.button || !S) return; const p = at(e); mouse = p; if (pull) return release(pulled(), Math.hypot(p.x - from.x, p.y - from.y)); if (taken) { const s = taken; if (!s.gone) { taken = null; app.send('open-file', s.path); } return; }
  const z = zoneAt(p), d = down; down = null; if (z) { if (z.id === d) z.act(); } else if (mode === 'idle' && inBody(p)) { inSince = 0; go(home()); } if (d && (mode === 'music' || mode === 'open')) draw(mode); wake();
};
cv.onpointercancel = () => { if (pull) release(0, 99); if (taken && !taken.gone) taken = null; down = null; };
cv.oncontextmenu = e => { e.preventDefault(); const s = sheetAt(at(e)); s ? app.send('file-menu', s.path) : app.send('notch-menu'); };
function release(m, moved) { pull = null; if (m > 0) { setFocus({ total: m * 60000, end: Date.now() + m * 60000 }); cheer(.9); } else if (moved < 6) { wag = 1; cheer(1.2); } else setFocus(null); touch(); wake(); }
// files coming in and going out
const near = p => Math.abs(p.x - C) < 290 && p.y < HOLE.h + 96 && p.y >= -2; let leave;
addEventListener('dragover', e => { e.preventDefault(); clearTimeout(leave); mouse = at(e); stir = now(); const ok = !taken && e.dataTransfer.types.includes('Files') && (near(mouse) || mode === 'drop' && inBody(mouse, 20)); e.dataTransfer.dropEffect = ok && files.length < MOST ? 'copy' : 'none'; if (ok) go('drop'); else if (mode === 'drop') go('idle'); });
addEventListener('dragleave', () => { clearTimeout(leave); leave = setTimeout(() => { if (mode === 'drop') go('idle'); }, 60); });
addEventListener('drop', e => { e.preventDefault(); if (taken || mode !== 'drop') return; const l = [...e.dataTransfer.files].map(f => app.path(f)).filter(Boolean), room = files.length < MOST; dropAt = { ...at(e), t: now() }; if (l.length && room) { app.send('keep', l); cheer(); } settled = false; pin = now() + .7; go('idle'); touch(true); });
function backAgain(s) { if (taken === s) taken = null; if (s.gone) { s.gone = false; reveal = false; touch(true); wake(); } }

// MARK: the timer
let ticking;
function setFocus(f, keep) { focus = f; if (!keep) app.send('focus', f || {}); clearInterval(ticking); if (f) ticking = setInterval(() => { if (!focus) return; if (left() <= 0) return finish(); if (seen) { draw('idle'); if (mode === 'open' && Math.floor(left()) % 30 === 0) draw('open'); wake(); } }, 1000); place(); drawAll(); }
function finish() {
  const m = Math.round(focus.total / 60000); setFocus(null); chime();
  say({ title: `That’s ${m} minutes`, text: 'Look at something far away for a bit.', mood: 'happy', seconds: 14, button: 'Take five', go() { setFocus({ total: 300000, end: Date.now() + 300000 }); close(); } });
}
function chime() { try { const a = new AudioContext(); [[659.3, 0], [880, .16], [1318.5, .32]].forEach(([f, d]) => { const o = a.createOscillator(), v = a.createGain(), t = a.currentTime + d; o.frequency.value = f; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(.12, t + .012); v.gain.exponentialRampToValueAtTime(.0001, t + 1.1); o.connect(v).connect(a.destination); o.start(t); o.stop(t + 1.2); }); setTimeout(() => a.close(), 2200); } catch {} }

// MARK: every frame, only while something moves
let frame = 0, slow = 0, last = 0, dirty = true, frames = 0;
function wake() { if (frame || !seen || !S) return; clearTimeout(slow); slow = 0; frame = requestAnimationFrame(beat); }
const wakeAfter = s => setTimeout(() => { if (!S) return; hover(now()); touch(); wake(); }, s * 1000);
function beat() {
  frame = 0; if (!seen || !S) { last = 0; return; } const t = now(), dt = last ? clamp(t - last, .001, .033) : 1 / 120; last = t; frames++;
  const quiet = step(dt, t), r = musicRate(t); touch(); if (!quiet || r >= 30) frame = requestAnimationFrame(beat); else if (r) slow = setTimeout(wake, 1000 / r); else last = 0;
}
const ease = (v, to, by) => Math.abs(to - v) <= by ? to : v + Math.sign(to - v) * by;
/** Moves everything on and draws it. Returns true when there is nothing left to do. */
function step(dt, t) {
  hover(t); const want = feel(t); if (want !== mood) { mood = want; shutAt = t; } const b = (t - shutAt) / .17; shut = b >= 0 && b < 1 && !calm ? Math.sin(b * Math.PI) : 0; if (b > .4 || calm) shown = mood;
  if (mode === 'alert') { gx.t = 5; gy.t = 0; } else if (mode === 'level') { gx.t = 2 + 5 * level.v; gy.t = 0; } else if (t < glanceEnd) [gx.t, gy.t] = glance; else if (mouse.x > -900 && (t - stir < 6 || mode !== 'idle')) [gx.t, gy.t] = looked; else gx.t = gy.t = 0;
  ty.t = hiddenAway() ? -(HOLE.h + tailGoal() + 40) : 0; sort(); let rest = true; const all = [...body, ...files.flatMap(s => [s.x, s.y, s.q, s.k])];
  if (calm) for (const s of all) s.jump(); else { const n = Math.max(1, Math.round(dt / .005)); for (let i = 0; i < n; i++) for (const s of all) s.run(dt / n); for (const s of all) if (!s.resting(s === ek || s.t < 1 && s.t > 0 ? .002 : .05)) rest = false; }
  const by = calm ? 9 : dt / (mode === 'idle' ? .08 : .14); for (const m in fades) { fades[m] = ease(fades[m], m === mode ? 1 : 0, by); if (fades[m] !== (m === mode ? 1 : 0)) rest = false; }
  const p1 = wearing() ? 1 : 0, a1 = playing() ? 0 : -.42; phones = ease(phones, p1, calm ? 9 : dt / .18); arm = ease(arm, a1, calm ? 9 : dt * .42 / .45); if (phones !== p1 || mode === 'open' && song && arm !== a1) rest = false;
  // colours melt into the next song's
  ink.forEach((c, i) => c.forEach((v, j) => { const to = tint[i][j]; if (v !== to) { c[j] = calm || phones === 0 ? to : ease(v, to, dt * 700); if (c[j] !== to) rest = false; } }));
  swing(dt, t); paint(t, dt); return rest && ropeStill && b >= 1 && shown === mood && Math.abs(len - (pull ? len : tailGoal())) < .3;
}
function paint(t, dt) {
  const r = devicePixelRatio || 1, w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } const s = scale(); dirty = false;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); if (ty.v < -(HOLE.h + tailGoal() + 38) && hiddenAway()) return; g.setTransform(s, 0, 0, s, 0, ty.v * s);
  drawTail(g); drawRule(g); drawSheets(g); const p = shape(nl.v, nr.v, Math.max(HOLE.h * .8, nh.v), Math.max(6, nc.v)), big = nh.v > HOLE.h + 12;
  g.save(); if (big) { g.shadowColor = `rgba(0,0,0,${Math.min(.38, (nh.v - HOLE.h) / 300)})`; g.shadowBlur = 40 * s; g.shadowOffsetY = 14 * s; } g.fillStyle = INK; g.fill(p); g.restore();
  g.save(); g.clip(p); for (const m in pages) if (fades[m] > 0) { g.globalAlpha = fades[m]; g.drawImage(pages[m], 0, 0, pages[m].width / s, pages[m].height / s); } g.globalAlpha = fades[mode]; const nod = drawMusic(g, t, dt, musicRate(t) >= 30); g.globalAlpha = 1; g.translate(0, nod); drawEyes(g); g.restore();
}
/** A small sign of life now and then: a blink, a look around, a swing of the tail. */
setInterval(() => {
  if (!S || !seen || mode !== 'idle' || playing() || S.away || frugal || hiddenAway()) return; const t = now(), any = l => l[Math.floor(Math.random() * l.length)]; if (t - stir > 25) { if (mood !== 'sleep') wake(); return; }
  shutAt = t; if (t - stir > 4 && !calm) { glance = [any([0, -6, 6, 4]), any([0, 0, 3])]; glanceEnd = t + 1.6; wakeAfter(1.65); } if (look.tail && !calm && Math.random() < .34) sway = 1; wake();
}, 5000);
addEventListener('resize', drawAll); setInterval(() => { if (S && seen && mode === 'open') { draw('open'); wake(); } }, 30000);

// MARK: news from the app
const songKey = s => s && s.title + '\n' + s.artist;
app.on((type, d) => {
  switch (type) {
    case 'state': {
      const first = !S; S = d; frugal = d.set.pace === 'Lowest' || d.set.pauseLow && d.battery.saver; const l = {}; for (const k of ['eyes', 'colour', 'right', 'tail', 'hover', 'large', 'full']) l[k] = d.set[k]; if (!first && ['eyes', 'colour'].some(k => l[k] !== look[k])) blink(); look = l;
      if (first) { if (d.set.focusEnd > Date.now()) setFocus({ total: Math.max(60000, d.set.focusTotal), end: d.set.focusEnd }, true); place(); for (const s of body) if (s !== ty) s.jump(); } place(); drawAll(); break;
    }
    case 'pointer': pointer({ x: d.x / K, y: d.y / K }); break;
    case 'song': {
      const old = song, n = d.song; song = n; if (S) { if (n?.playing !== old?.playing) { stir = now(); blink(); } if (n?.playing && (!old?.playing || songKey(n) !== songKey(old))) dance(); if (!n && mode === 'music') go('open'); }
      if (!d.cover) { if (cover || !n) { cover = null; tint = PLAIN; } } else if (cover?.src !== d.cover) { const i = new Image(); i.onload = () => { cover = i; tint = tints(i); wake(); }; i.src = d.cover; }
      if (S) { place(); drawAll(); } break;
    }
    case 'files': setFiles(d); break;
    case 'note': {
      if (!S) break; const span = battery().minutes, n = { ...d, text: d.until ? [d.text, lastUntil() && lastUntil() + '.'].filter(Boolean).join(' ') : d.span ? span ? `About ${span < 60 ? about(span) + ' min' : `${Math.floor(about(span) / 60)} h ${about(span) % 60} min`} at this pace.` : 'Plug in when you can.' : d.text };
      n.go = () => { if (d.act === 'saver') app.send('note-saver'); if (d.act === 'quit') app.send('quit-busy'); close(); }; say(n); break;
    }
    case 'level': { if (!['idle', 'alert', 'level'].includes(mode) || pull) break; const same = mode === 'level' && level.kind === d.kind && Math.abs(level.v - d.v) < .002; level = { kind: d.kind, v: d.v }; noteEnd = now() + 1.1; wakeAfter(1.15); if (same) break; if (mode === 'level') { draw('level'); wake(); } else { if (note) waiting = note; go('level'); } break; }
    case 'cheer': cheer(); break;
    case 'shown': seen = d; if (d) { last = 0; touch(true); drawAll(); } else { waiting = null; if (mode !== 'idle') go('idle'); touching = false; } break;
    case 'tuck': if (tuck !== d) { tuck = d; peek = false; wake(); touch(); } break;
    case 'touch-again': touch(true); break;
    case 'away': if (['open', 'music', 'about', 'custom'].includes(mode)) go('idle'); break;
    case 'stop': setFocus(null); break;
    case 'custom': pin = now() + 4; go('custom'); break;
    case 'dragged': { const s = files.find(f => f.path === d.path); taken = null; if (s) { if (d.far) cheer(); else s.gone = false; } reveal = false; touch(true); wake(); break; }
  }
});
