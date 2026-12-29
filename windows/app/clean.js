{
const $ = i => document.getElementById(i); let s = null, end = 0, all = 60, timer;
const tick = ticker(dt => { if (s && fitCanvas($('c'))) drawBuddy($('c'), 'clean', s.set.buddy, dt, s.battery, { dark: true }); });
function count() { const n = Math.max(0, Math.ceil((end - Date.now()) / 1000)); $('p').textContent = `Wipe away. It comes back by itself in ${n} second${n === 1 ? '' : 's'}.`; document.querySelector('#time i').style.transform = `scaleX(${Math.max(0, (end - Date.now()) / 1000 / all)})`; }
app.on((type, d) => {
  if (type === 'state') s = d;
  if (type === 'clean' && d.main) { all = d.seconds; end = Date.now() + all * 1000; $('m').className = 'on'; count(); timer = setInterval(count, 200); fontReady.then(() => tick.set(30)); }
  if (type === 'cleaned') { clearInterval(timer); $('m').classList.add('back'); $('h').textContent = 'Your keyboard is back'; $('p').textContent = 'All clean.'; }
});
$('done').onclick = () => app.send('cleaned');
}
