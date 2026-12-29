{
const cv = document.getElementById('c'); let s = null, at = { x: 0, y: 0 };
const tick = ticker(dt => { if (s && fitCanvas(cv)) drawBuddy(cv, 'desk', s.set.buddy, dt, s.battery, { dark: s.dark, mouse: at }); });
app.on((type, d) => { if (type === 'mouse') at = d; if (type === 'state') { const first = !s; s = d; first ? fontReady.then(() => tick.set(s.rate)) : tick.set(d.rate); } });
}
