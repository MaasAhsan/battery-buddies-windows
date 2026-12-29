// Loaded after buddies.js. Draws one frame of a character onto any canvas.
const BUDDIES = CASTS.flatMap(([style, , list]) => list.map(([fn, name, desc]) => ({ fn, name, desc, style })));
const scenes = {}, spare = document.createElement('canvas');
/** view: the part of the 90 x 66 scene to show, {x, y, w, h}, stretched over the whole canvas. */
function drawBuddy(canvas, id, name, dt, s, o = {}) {
  const b = BUDDIES.find(b => b.name === name) || BUDDIES[0], v = o.view || { x: 0, y: 0, w: W, h: H }, k = canvas.width / v.w, low = !s.charging && !s.plugged && s.level <= 20 ? 1 : 0, chg = s.charging ? 1 : 0;
  let e = scenes[id];
  if (!e || e.name !== b.name) e = scenes[id] = { name: b.name, S: { t: 5, lvl: s.level, chg, low, dt: 0 } };
  const S = e.S, q = o.snap ? 1 : 1 - Math.exp(-dt * 5);
  S.dt = dt; S.t += dt; S.lvl = lerp(S.lvl, s.level, q); S.chg = lerp(S.chg, chg, q); S.low = lerp(S.low, low, q);
  G.lvl = s.level; G.chg = !!chg; G.dark = !!o.dark; mouse = o.mouse || { x: 0, y: 0 }; BAR = !!o.bar;
  // small pictures are drawn larger and scaled down, so pixels can move by less than one dot of the screen
  const fine = k < 3 ? 4 / k : 1, to = fine > 1 ? spare : canvas, w = Math.round(canvas.width * fine), h = Math.round(canvas.height * fine);
  if (to === spare && (spare.width !== w || spare.height !== h)) { spare.width = w; spare.height = h; }
  PU = Math.min(8, k * fine);
  c = to.getContext('2d'); c.reset();
  c.setTransform(k * fine, 0, 0, k * fine, -v.x * k * fine, -v.y * k * fine);
  c.save(); b.fn(S); c.restore();
  if (to === spare) { const x = canvas.getContext('2d'); x.reset(); x.imageSmoothingQuality = 'high'; x.drawImage(spare, 0, 0, w, h, 0, 0, canvas.width, canvas.height); }
}
function fitCanvas(cv) {
  const r = devicePixelRatio || 1, w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r);
  if (w && (cv.width !== w || cv.height !== h)) { cv.width = w; cv.height = h; }
  return w > 0;
}
/** Runs draw(dt) at rate() frames a second. At 0 it draws one finished picture and then nothing at all. */
function ticker(draw) {
  let last = 0, id = 0, rate = 0;
  const step = now => {
    id = 0; if (!rate) return;
    const gap = 1000 / rate;
    // a little early is fine: it keeps 30 a second even on a 60 Hz screen
    if (now - last >= gap - 3) { const dt = Math.min(.1, (now - last) / 1000); last = now; draw(dt); }
    // slow pictures don't need to be asked for at every refresh
    id = rate < 20 ? setTimeout(() => step(performance.now()), gap) : requestAnimationFrame(step);
  };
  return { set(r) { const was = rate; rate = r; if (!r) draw(0); else if (!was || !id) { last = performance.now(); if (!id) id = requestAnimationFrame(step); } }, once() { draw(0); }, get rate() { return rate; } };
}
const fontReady = document.fonts.load('800 9px Buddy', '0123456789').catch(() => {});
