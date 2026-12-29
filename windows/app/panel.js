{
const $ = i => document.getElementById(i), el = (t, o = {}, ...kids) => { const e = Object.assign(document.createElement(t), o); e.append(...kids); return e; };
let s = null, preview = 'now', page = 'characters', hovered = null, story = false, mouseAt = { x: 0, y: 0 }, thumbed = null;
const seen = () => {
  const b = { ...s.battery };
  if (preview === 'charging') Object.assign(b, { charging: true, plugged: true, level: 68 });
  if (preview === 'low') Object.assign(b, { charging: false, plugged: false, level: 12 });
  return b;
};
const tick = ticker(dt => { if (s && fitCanvas($('big'))) drawBuddy($('big'), 'panel', hovered || s.set.buddy, dt, seen(), { dark: s.dark, mouse: mouseAt }); });
$('scene').onpointermove = e => { const r = $('big').getBoundingClientRect(); mouseAt = { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height * .44 }; };

// a row of choices with a marker that slides
function mark(seg, v) { let on; for (const b of seg.querySelectorAll('button')) { const y = b.dataset.v === String(v); if (y) on = b; b.setAttribute(b.role === 'tab' ? 'aria-selected' : 'aria-checked', y); b.tabIndex = y ? 0 : -1; } if (on && on.offsetWidth) { const i = seg.querySelector('i'); i.style.width = on.offsetWidth + 'px'; i.style.transform = `translateX(${on.offsetLeft}px)`; } }
function segment(seg, pick) {
  for (const b of seg.querySelectorAll('button')) if (!b.role) b.role = 'radio';
  seg.onclick = e => { const b = e.target.closest('button'); if (b) pick(b.dataset.v); };
  seg.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const l = [...seg.querySelectorAll('button')], n = l[(l.indexOf(document.activeElement) + d + l.length) % l.length]; n.focus(); pick(n.dataset.v); };
}
segment($('preview'), v => { preview = v; mark($('preview'), v); });
segment($('pages'), v => go(v));
function go(v) { page = v; story = false; show(); }
$('why').onclick = () => { story = !story; show(); };

// MARK: characters
const grid = $('characters'); grid.setAttribute('role', 'radiogroup'); grid.setAttribute('aria-label', 'Characters');
$('pages').querySelector('[data-v=characters]').textContent = BUDDIES.length + ' characters';
for (const b of BUDDIES) {
  const t = el('button', { className: 'buddy', title: b.desc }, el('span', {}, el('canvas')), el('em', { textContent: b.name })); t.dataset.name = b.name; t.role = 'radio';
  t.onclick = () => app.send('set', { buddy: b.name });
  // shown big at the top before you choose it
  t.onpointerenter = t.onfocus = () => { hovered = b.name; words(); }; t.onpointerleave = t.onblur = () => { if (hovered === b.name) { hovered = null; words(); } };
  grid.append(t);
}
grid.onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 4, ArrowUp: -4 }[e.key], l = [...grid.children], i = l.indexOf(document.activeElement); if (d && l[i + d]) { e.preventDefault(); l[i + d].focus(); } };
let thumbRun = 0;
async function thumbs() {
  if (thumbed === s.dark) return; thumbed = s.dark; const run = ++thumbRun; await fontReady; let t0 = performance.now();
  for (const t of grid.children) {
    // a few at a time, so opening stays smooth
    if (performance.now() - t0 > 10) { await new Promise(requestAnimationFrame); t0 = performance.now(); if (run !== thumbRun) return; }
    const cv = t.querySelector('canvas'), n = t.dataset.name, r = Math.max(2, devicePixelRatio); cv.width = 86 * r; cv.height = 60 * r;
    // Wisp hides behind the battery half the time, so its picture is taken a little later
    drawBuddy(cv, 'thumb' + n + s.dark, n, n === 'Wisp' ? 4.7 : 1.3, { level: 68 }, { dark: s.dark, snap: true, view: { x: 2, y: 0, w: 86, h: 60 } }); delete scenes['thumb' + n + s.dark];
  }
}

// MARK: settings
const updates = [];
function row(name, control, title) { const r = el('div', { className: 'row' }, el('span', { textContent: name }), control); if (title) r.title = title; $('settings').append(r); return r; }
function toggle(name, get, set, title) { const b = el('button', { className: 'switch' }); b.role = 'switch'; b.setAttribute('aria-label', name); b.onclick = () => set(!get()); updates.push(() => b.setAttribute('aria-checked', !!get())); return row(name, b, title); }
const flag = (name, key, title) => toggle(name, () => s.set[key], v => app.send('set', { [key]: v }), title);
function choice(name, key, list, title) { const g = el('div', { className: 'seg small' }, el('i')); g.role = 'radiogroup'; g.setAttribute('aria-label', name); for (const [v, t] of list) { const b = el('button', { textContent: t }); b.dataset.v = v; g.append(b); } segment(g, v => app.send('set', { [key]: v })); updates.push(() => mark(g, s.set[key])); return row(name, g, title); }
const line = () => $('settings').append(el('hr')), button = (t, f) => el('button', { className: 'btn', textContent: t, onclick: f });
{
  const NOTE = { Smooth: 'Always at full speed. Uses the most battery.', Balanced: 'Full speed on the charger, half on battery. Stops when you’re away.', Lowest: 'Still, like a normal icon. Moves when your pointer is near it.' };
  const same = l => l.map(x => [x, x]);
  choice('Animation', 'pace', same(['Smooth', 'Balanced', 'Lowest'])); const n = el('p', { className: 'hint' }); $('settings').append(n); updates.push(() => n.textContent = NOTE[s.set.pace]);
  flag('Pause animation in Battery Saver', 'pauseLow'); line();
  const c = button('Clean', () => app.send('clean')); updates.push(() => c.disabled = !s.helper); row('Clean your keyboard', c, 'Ignores the keys for up to a minute while you wipe them.'); line();
  choice('Icon colour', 'look', same(['Auto', 'Light', 'Dark']), 'Auto follows the colour of your taskbar.');
  flag('Show on the taskbar', 'bar', 'Drag it to slide it along the taskbar.'); flag('Show a big one on the desktop', 'desktop');
  flag('Volume and brightness edges', 'edges', 'Slide one finger up or down along the right edge of the touchpad for volume, or the left edge for brightness.'); line();
  flag('Notch with eyes and tail', 'notch', 'Shows how long your battery lasts, sets a focus timer and holds files.');
  choice('Maximised window', 'large', [['tuck', 'Tuck away'], ['stay', 'Stay']], 'Tucked away, it comes down when your pointer touches the top of the screen.'); choice('In full screen', 'full', [['hide', 'Hide'], ['stay', 'Stay']]); line();
  toggle('Open at login', () => s.login, v => app.send('set', { login: v })); line();
  const r = el('div', { className: 'row' }, button('Hide Windows’ battery icon…', () => app.send('windows-battery')), button('Quit', () => app.send('quit'))); r.firstChild.title = 'Opens Taskbar settings. Turn it off under the icons by the clock, if your version of Windows has it.'; $('settings').append(r);
  const v = el('p', { className: 'hint' }); v.style.marginTop = '8px'; $('settings').append(v); updates.push(() => v.textContent = `Version ${s.version} for Windows`);
}
$('saver').onclick = () => app.send('saver'); $('lid').onclick = () => app.send('lid');

function words() {
  const b = BUDDIES.find(b => b.name === (hovered || s.set.buddy)) || BUDDIES[0]; $('name').textContent = b.name; $('style').textContent = b.style; $('desc').textContent = b.desc;
  $('line').textContent = s.battery.present ? `${s.battery.level}% · ${s.line}` : s.line; $('why').hidden = s.battery.minutes == null; $('why').classList.toggle('on', story);
  $('big').setAttribute('aria-label', `${b.name}, battery at ${s.battery.level} percent`);
}
function tile(id, on, text, busy) { const t = $(id); t.setAttribute('aria-pressed', !!on); t.disabled = busy || !s.helper || !s.battery.present; t.querySelector('small').textContent = s.battery.present ? text : 'Needs a battery'; }
function show() {
  if (!s) return; words(); const b = s.battery;
  tile('saver', b.saver || s.saverMine, s.saverBusy ? 'One moment…' : b.saver ? 'On' : s.saverMine ? 'On when unplugged' : 'Off', s.saverBusy); tile('lid', s.lid, s.lidBusy ? 'One moment…' : s.lid ? 'Stays on until 15%' : 'Sleeps', s.lidBusy);
  const bad = s.saverError || s.lidError; $('trouble').textContent = bad || (!s.lid && s.lidNote) || ''; $('trouble').className = bad ? 'bad' : '';
  for (const p of ['characters', 'settings', 'story']) $(p).classList.toggle('on', story ? p === 'story' : p === page);
  mark($('pages'), page); mark($('preview'), preview); for (const t of grid.children) { const on = t.dataset.name === s.set.buddy; t.setAttribute('aria-checked', on); t.tabIndex = on ? 0 : -1; }
  for (const f of updates) f();
  if (story) $('story').replaceChildren(el('h2', { textContent: b.plugged ? 'How “until full” is worked out' : 'How the time left is worked out' }), ...s.story.map(x => el('p', { textContent: x })), button('Done', () => { story = false; show(); }));
}
let open = false;
app.on((type, d) => {
  if (type === 'state') { s = d; document.documentElement.style.setProperty('--accent', d.accent); show(); thumbs(); if (open) tick.set(Math.max(30, d.rate)); }
  if (type === 'opened') { open = true; preview = 'now'; hovered = null; if (d.page) page = d.page; story = false; $('card').classList.toggle('down', !d.up); show(); requestAnimationFrame(() => { $('card').classList.add('in'); show(); }); grid.querySelector('[aria-checked=true]')?.scrollIntoView({ block: 'center' }); fontReady.then(() => tick.set(Math.max(30, s?.rate || 60))); }
  if (type === 'page') go(d);
  if (type === 'closed') { open = false; tick.set(0); $('card').classList.remove('in'); }
});
addEventListener('keydown', e => { if (e.key === 'Escape') { if (story) { story = false; show(); } else app.send('hide'); } });
}
