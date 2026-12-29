{
// The character on the taskbar.
const cv = document.getElementById('c'), b = document.getElementById('b');
let s = null, at = { x: 0, y: 0 }, sent = '';
const draw = dt => { if (s && fitCanvas(cv)) drawBuddy(cv, 'bar', s.set.buddy, dt, s.battery, { dark: s.barDark, bar: true, mouse: at, view: { x: 1, y: 0, w: 84, h: 84 * cv.height / cv.width } }); };
const tick = ticker(draw), tiny = document.createElement('canvas'); tiny.width = tiny.height = 64;
app.on((type, d) => {
  if (type === 'mouse') { at = d; if (s && !tick.rate) return; }
  if (type !== 'state') return;
  const first = !s; s = d; document.getElementById('leaf').classList.toggle('on', d.battery.saver);
  b.setAttribute('aria-label', `Battery ${d.battery.level} percent, ${d.line}`);
  if (first) fontReady.then(() => tick.set(s.rate)); else tick.set(d.rate);
  // the small icon by the clock shows the same character, as a still picture
  const key = [d.set.buddy, d.battery.level, d.battery.charging, d.barDark].join();
  if (key !== sent) { sent = key; fontReady.then(() => { for (let i = 0; i < 2; i++) drawBuddy(tiny, 'tray', d.set.buddy, i ? 0 : 1, d.battery, { dark: d.barDark, snap: true, view: { x: 21, y: 4, w: 45, h: 45 } }); app.send('icon', tiny.toDataURL()); }); }
});
addEventListener('resize', () => tick.rate || draw(0));
// a click opens the panel; dragging slides it along the taskbar
let down = null, slid = false;
b.onpointerdown = e => { if (e.button) return; down = e.screenX + e.screenY; slid = false; b.setPointerCapture(e.pointerId); app.send('grab'); };
b.onpointermove = e => { if (down == null) return; if (Math.abs(e.screenX + e.screenY - down) > 5) slid = true; if (slid) app.send('slide'); };
b.onpointerup = b.onpointercancel = e => { if (down == null) return; down = null; app.send('let-go'); if (!slid && e.type === 'pointerup') app.send('panel'); };
b.oncontextmenu = e => { e.preventDefault(); app.send('menu'); };
}
