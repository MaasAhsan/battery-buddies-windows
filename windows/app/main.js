const { app, BrowserWindow, Tray, Menu, ipcMain, screen, shell, nativeTheme, nativeImage, powerMonitor, powerSaveBlocker, systemPreferences } = require('electron');
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { Forecast, statusLine, frameRate } = require('./forecast');
const testing = !!process.env.BUDDY_TEST;
if (process.env.BUDDY_DATA) app.setPath('userData', process.env.BUDDY_DATA);
app.setAppUserModelId('local.batterybuddies.windows');
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(start);
app.on('second-instance', () => openPanel());
app.on('window-all-closed', () => {});

// MARK: settings
const DEFAULTS = {
  buddy: 'Biscuit', desktop: false, look: 'Auto', pace: 'Balanced', pauseLow: false, notch: true, edges: false, bar: true, shift: 0, deskAt: null, welcomed: false, files: [], forecast: {},
  eyes: 'pill', colour: 0, right: 'left', tail: true, hover: true, large: 'tuck', full: 'hide', focusEnd: 0, focusTotal: 0,
};
const file = () => path.join(app.getPath('userData'), 'settings.json');
let set = { ...DEFAULTS }, saveTimer;
function load() { try { const v = JSON.parse(fs.readFileSync(file(), 'utf8')); for (const k in DEFAULTS) if (v[k] != null && (DEFAULTS[k] === null || typeof v[k] === typeof DEFAULTS[k])) set[k] = v[k]; } catch {} }
function saveNow() { clearTimeout(saveTimer); try { fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file() + '.new', JSON.stringify(set, null, 1)); fs.renameSync(file() + '.new', file()); } catch (e) { console.error('settings', e.message); } }
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); }

// MARK: the helper that talks to Windows
let helper, quitting = false, falls = 0;
const asks = new Map(); let askId = 0;
function startHelper() {
  const fake = process.env.BUDDY_HELPER, exe = app.isPackaged ? path.join(process.resourcesPath, 'buddy-helper.exe') : path.join(__dirname, '../helper/target/x86_64-pc-windows-gnu/release/buddy-helper.exe');
  if (!fake && process.platform !== 'win32') return;
  const memory = path.join(app.getPath('userData'), 'restore.json'); fs.mkdirSync(path.dirname(memory), { recursive: true });
  const h = helper = fake ? spawn(process.execPath, [fake, memory], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['pipe', 'pipe', 'inherit'] }) : spawn(exe, [memory], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, detached: true }); // detached: otherwise Windows ends it together with the app, before it can put the power settings back
  let rest = ''; const born = Date.now();
  h.stdout.setEncoding('utf8'); h.stdin.on('error', () => {});
  h.stdout.on('data', d => { rest += d; const l = rest.split('\n'); rest = l.pop(); for (const s of l) { let v; try { v = JSON.parse(s); } catch { continue; } heard(v); } });
  const gone = () => {
    if (helper !== h) return; helper = null; cleaned(); state.saverMine = state.lid = false; if (quitting) return;
    // it stopped by itself: try again, but not forever
    falls = Date.now() - born > 60000 ? 1 : falls + 1; if (falls < 5) setTimeout(startHelper, 1000 * falls); tell();
  };
  h.on('error', gone); h.on('exit', gone);
  if (set.edges) ask({ c: 'edges', on: true });
  watchApps();
}
const ask = o => { if (helper?.stdin.writable) helper.stdin.write(JSON.stringify(o) + '\n'); };
const buttonDown = () => new Promise(r => { const id = ++askId; asks.set(id, r); ask({ c: 'button', id }); setTimeout(() => { if (asks.delete(id)) r(false); }, 200); });

// MARK: what the PC is doing
const state = { battery: { present: true, level: 100, plugged: true, charging: false, minutes: null, saver: false }, saverMine: false, saverBusy: false, saverError: null, lid: false, lidBusy: false, lidError: null, lidNote: null, awake: false, busy: null, busySpan: 0, song: null, cover: null };
let forecast, before = null, placeNow = null, lastSwap = 0, quieted = {}, wantSaver = false, livelyUntil = 0, away = false, rate = 30, raw = null;
function heard(v) {
  switch (v.t) {
    case 'battery': raw = v; battery(v); break;
    case 'place': placeNow = v; place(); break;
    case 'bar': if (placeNow) { placeNow = { ...placeNow, bar: v.bar, tray: v.tray }; placeBar(); } break;
    case 'front': if (bar?.isVisible()) bar.moveTop(); break;
    case 'button': asks.get(v.id)?.(v.down); asks.delete(v.id); break;
    case 'saver':
      state.saverBusy = false; state.saverMine = v.mine; state.saverError = v.error; tell();
      clearTimeout(saverTimer); if (v.error) saverTimer = setTimeout(() => { state.saverError = null; tell(); }, 10000);
      if (wantSaver) { wantSaver = false; v.error ? note({ title: 'Battery Saver didn’t turn on', text: v.error, mood: 'half' }, 5) : note({ title: 'Battery Saver is on', text: 'Your PC will last longer now.', mood: 'happy' }, 3); }
      break;
    case 'lid': state.lidBusy = false; state.lid = v.on; state.lidError = v.error; state.lidNote = v.note; tell(); break;
    case 'busy': state.busy = v.app; state.busySpan = v.span; busyAlert(); tell(); break;
    case 'closed': state.busy = null; to(notch, 'cheer'); note({ title: v.name + ' is closed', text: 'One less thing using your battery.', mood: 'happy' }, 3); tell(); break;
    case 'music': state.song = v.song; if (!v.song) state.cover = null; to(notch, 'song', { song: state.song, cover: state.cover }); break;
    case 'cover': state.cover = v.image; to(notch, 'song', { song: state.song, cover: state.cover }); break;
    case 'level': to(notch, 'level', v); if (!set.notch) brief(); break;
    case 'clean': v.on ? cover(v.seconds) : v.error ? note({ title: 'The keyboard stays on', text: v.error, mood: 'wide' }, 6) : cleaned(true); break;
    case 'error': console.error('helper', v.what, v.text); break;
  }
}
function battery(v) {
  const b = { present: v.present, level: v.level, plugged: v.plugged, charging: v.charging, saver: !!v.saver, charge: v.charge, full: v.full, minutes: v.minutes ?? null };
  if (b.charging) forecast.clear(); else b.minutes = forecast.minutes(b);
  const a = before; before = b; state.battery = b; if (!b.plugged) save();
  if (a && a.plugged !== b.plugged) watchApps();
  if (!a || ['level', 'plugged', 'charging', 'saver'].some(k => a[k] !== b[k])) lively(5);
  tell(); if (!a || !b.present) return;
  if (a.plugged !== b.plugged) {
    // a loose cable shouldn't make it chatter
    if (Date.now() - lastSwap > 4000) b.plugged ? note({ title: b.level >= 100 ? 'Fully charged' : 'Charging', text: b.level >= 100 ? 'Plugged in' : b.level + '% now', mood: 'happy' }, 3.5) : note({ title: 'The charger came out', text: b.level + '% left.', until: true, mood: 'wide' }, 4);
    lastSwap = Date.now();
  } else if (!b.plugged && [20, 10, 5].some(m => b.level <= m && a.level > m)) note({ title: b.level + '% left', text: b.saver ? 'Plug in when you can.' : '', span: !b.saver, mood: 'half', button: b.saver ? null : 'Turn on Battery Saver', act: 'saver' }, 10);
  if (state.awake && !b.plugged && b.level <= 10) stayAwake(false);
}
function watchApps() { ask({ c: 'apps', on: !state.battery.plugged && set.notch }); if (state.battery.plugged) state.busy = null; }
/** Only for apps in the background that keep the processor busy for minutes, and not again for three hours. */
function busyAlert() {
  const h = state.busy; if (!h || h.front || state.battery.plugged || state.busySpan < 240 || h.share < .2 || Date.now() - (quieted[h.name] || 0) < 3 * 3600e3) return;
  quieted[h.name] = Date.now(); note({ title: `${short(h.name)} is working hard`, text: `It used ${Math.round(h.share * 100)}% of your processor lately.`, mood: 'side', button: 'Close ' + short(h.name), act: 'quit' }, 10);
}
const short = n => { for (const p of ['Google ', 'Microsoft ', 'Adobe ']) if (n.startsWith(p) && n.length > p.length + 2) return n.slice(p.length); return n.replace(/^Visual Studio /, 'VS '); };
const note = (n, s) => to(notch, 'note', { ...n, seconds: s });
let blocker = null;
function stayAwake(on) { if (on === state.awake) return; if (on) blocker = powerSaveBlocker.start('prevent-display-sleep'); else if (blocker != null) powerSaveBlocker.stop(blocker); state.awake = on; tell(); }

function view() {
  const b = state.battery;
  return { ...state, song: undefined, cover: undefined, busy: state.busy && { ...state.busy, short: short(state.busy.name) }, line: statusLine(b), story: forecast.story(b), rate, away, set: { ...set, forecast: undefined, files: undefined }, helper: !!helper,
    barDark: set.look === 'Dark' || (set.look === 'Auto' && (nativeTheme.shouldUseDarkColorsForSystemIntegratedUI ?? nativeTheme.shouldUseDarkColors)), dark: nativeTheme.shouldUseDarkColors,
    login: testing ? false : app.getLoginItemSettings(loginAt()).openAtLogin, version: app.getVersion(), accent: accent() };
}
const accent = () => { let c = ''; try { c = process.platform === 'win32' ? systemPreferences.getAccentColor() : ''; } catch {} return /^[0-9a-f]{6}/i.test(c) ? '#' + c.slice(0, 6) : '#4c8dff'; };
const to = (w, type, data) => { if (w && !w.isDestroyed()) w.webContents.send('app', type, data); };
function tell() {
  const v = view(); for (const w of [bar, desk, panel, notch, ...covers]) to(w, 'state', v);
  tray?.setToolTip(`${set.buddy}: ${state.battery.level}% – ${state.battery.present ? statusLine(state.battery) : 'on power'}${state.battery.saver ? '\nBattery Saver is on' : ''}${state.lid ? '\nStays on with the lid closed' : ''}`.slice(0, 127));
}
function lively(s) { livelyUntil = Date.now() + s * 1000; pickRate(); }
function pickRate() {
  away = !testing && powerMonitor.getSystemIdleTime() > (set.pace === 'Smooth' ? 300 : 60);
  const r = frameRate({ pace: set.pace, plugged: state.battery.plugged, saving: state.battery.saver, pauseLow: set.pauseLow, away, lively: Date.now() < livelyUntil });
  if (r !== rate) { rate = r; tell(); }
}

// MARK: windows
let saverTimer, rest = null, bar, desk, panel, notch, covers = [], tray, closedAt = 0, panelTimer;
function make(page, o) {
  const w = new BrowserWindow({ show: false, frame: false, transparent: true, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false, thickFrame: false, roundedCorners: false, alwaysOnTop: true, title: 'Battery Buddies', icon: path.join(__dirname, 'icon.png'), ...o,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required', spellcheck: false } });
  w.setAlwaysOnTop(true, 'screen-saver'); w.removeMenu();
  // nothing in here ever opens another page
  w.webContents.on('will-navigate', e => e.preventDefault()); w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.loadFile(path.join(__dirname, page)); return w;
}
const dip = r => r && (process.platform === 'win32' ? screen.screenToDipRect(null, { x: r[0], y: r[1], width: r[2] - r[0], height: r[3] - r[1] }) : { x: r[0], y: r[1], width: r[2] - r[0], height: r[3] - r[1] });
const same = (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
/** Puts the character on the taskbar, left of the icons by the clock, and the notch at the top of the main screen. */
function place() { placeBar(); placeNotch(); }
// a taskbar that hides itself slides out of the screen, and the character rides along. slide.v is how far out it is
const slide = { v: null, to: 0, timer: null };
function glide() {
  if (slide.timer) return;
  slide.timer = setInterval(() => {
    const d = slide.to - slide.v; if (Math.abs(d) < 1) { slide.v = slide.to; clearInterval(slide.timer); slide.timer = null; } else slide.v += d * .3;
    placeBar(true);
  }, 16);
}
function placeBar(gliding) {
  const p = placeNow, s = screen.getPrimaryDisplay().bounds; let B = p && dip(p.bar), T = p && dip(p.tray), show = set.bar && !!B && !p.full, at;
  if (show) {
    const side = B.height > B.width, now = JSON.stringify([s, side]), thin = (side ? B.width : B.height) < 20;
    if (rest?.now !== now) { rest = null; slide.v = null; }
    if (!thin) rest = { now, B: { ...B, x: Math.max(s.x, Math.min(s.x + s.width - B.width, B.x)), y: Math.max(s.y, Math.min(s.y + s.height - B.height, B.y)) }, T: T?.width ? T : rest?.T };
    if (rest) {
      const R = rest.B, thick = side ? R.width : R.height, from = side ? B.x - R.x : B.y - R.y, away = side ? (R.x + R.width / 2 < s.x + s.width / 2 ? -1 : 1) : R.y + R.height / 2 < s.y + s.height / 2 ? -1 : 1;
      if (!gliding) {
        slide.to = thin || !p.shown ? thick : Math.min(thick, Math.abs(from));
        // small steps are the taskbar's own movement: follow them. A leap means some of it was missed: smooth it out
        if (slide.v == null) slide.v = slide.to; else if (slide.timer || Math.abs(slide.to - slide.v) > thick * .4) glide(); else slide.v = slide.to;
      }
      T = rest.T; const out = away * slide.v, h = Math.min(48, side ? thick * .69 : thick), w = Math.round(h * 84 / 58), end = T ? (side ? T.y : T.x) : (side ? R.y + R.height - 120 : R.x + R.width - 240);
      at = side ? { x: Math.round(R.x + (R.width - w) / 2 + out), y: Math.round(Math.max(R.y, end - h - 6 + set.shift)), width: w, height: Math.round(h) }
        : { x: Math.round(Math.min(R.x + R.width - w, Math.max(R.x, end - w - 4 + set.shift))), y: Math.round(R.y + (R.height - h) / 2 + out), width: w, height: Math.round(h) };
      // Windows leaves a line of a couple of pixels on the screen
      show = slide.v < thick - 4;
    } else show = false;
  }
  if (show) {
    if (!bar) { bar = make('bar.html', { width: at.width, height: at.height, focusable: false }); bar.on('closed', () => { bar = null; }); }
    if (!same(bar.getBounds(), at) && !barDrag) bar.setBounds(at);
    if (!bar.isVisible()) bar.showInactive(); if (!gliding) bar.moveTop();
  } else if (bar?.isVisible()) bar.hide();
}
const NW = 648, NH = 338;
let notchMode = 'idle', through = true, briefTimer;
function notchWanted() { return set.notch && !(placeNow?.full && set.full === 'hide'); }
function placeNotch() {
  const d = screen.getPrimaryDisplay(), y = Math.max(d.bounds.y, d.workArea.y), at = { x: Math.round(d.bounds.x + (d.bounds.width - NW) / 2), y, width: NW, height: NH };
  const show = notchWanted() || !!briefTimer;
  if (!notch) { if (!set.notch && !set.edges) return; notch = make('notch.html', { ...at, focusable: false }); through = true; notch.setIgnoreMouseEvents(true); notch.on('closed', () => { notch = null; }); }
  if (!same(notch.getBounds(), at)) notch.setBounds(at);
  if (show !== notch.isVisible()) { if (show) { notch.showInactive(); to(notch, 'shown', true); } else { notch.hide(); to(notch, 'shown', false); } }
  to(notch, 'tuck', set.large === 'tuck' && !!placeNow?.large);
}
/** With the notch switched off it still appears for a moment to show the volume or brightness. */
function brief() { clearTimeout(briefTimer); const was = briefTimer; briefTimer = setTimeout(() => { briefTimer = null; placeNotch(); }, 1800); if (!was) placeNotch(); }
function placeDesk() {
  if (!set.desktop) { desk?.destroy(); desk = null; return; }
  if (desk) return;
  const a = screen.getPrimaryDisplay().workArea; let at = { x: a.x + a.width - 260, y: a.y + a.height - 196 };
  // still on a screen that is there?
  if (set.deskAt && screen.getAllDisplays().some(d => { const r = d.workArea; return set.deskAt.x + 120 > r.x && set.deskAt.x + 120 < r.x + r.width && set.deskAt.y + 88 > r.y && set.deskAt.y + 88 < r.y + r.height; })) at = set.deskAt;
  const w = desk = make('desk.html', { ...at, width: 240, height: 176, focusable: false });
  w.on('moved', () => { const [x, y] = w.getPosition(); set.deskAt = { x, y }; save(); });
  w.on('closed', () => { if (desk === w) desk = null; });
  w.once('ready-to-show', () => w.showInactive());
}
const PW = 392; let lastOpened;
function openPanel(page) {
  if (panel?.isVisible()) { if (page) to(panel, 'page', page); else hidePanel(); return; }
  // clicking the icon while the panel is open already closed it: don't open it again
  if (!page && Date.now() - closedAt < 300) return;
  clearTimeout(panelTimer);
  const near = bar?.isVisible() ? bar.getBounds() : tray?.getBounds?.()?.width ? tray.getBounds() : null;
  const d = near ? screen.getDisplayMatching(near) : screen.getPrimaryDisplay(), a = { ...d.workArea };
  // with a taskbar that hides itself, the panel opens above the character instead of over it
  if (near && near.y + near.height > d.bounds.y + d.bounds.height - 80) a.height = Math.min(a.height, near.y + 8 - a.y);
  const h = Math.min(790, a.height - 8), mid = near ? near.x + near.width / 2 : a.x + a.width;
  const up = !near || near.y > a.y + a.height / 2, at = { x: Math.round(Math.min(a.x + a.width - PW, Math.max(a.x, mid - PW / 2))), y: Math.round(up ? a.y + a.height - h : a.y), width: PW, height: h };
  const show = () => { if (!panel) return; panel.setBounds(at); panel.show(); panel.focus(); lastOpened = { page, up }; to(panel, 'opened', lastOpened); lively(3); };
  if (panel) return show();
  const w = panel = make('panel.html', at);
  w.on('blur', () => { if (!testing) hidePanel(); }); w.on('closed', () => { if (panel === w) panel = null; });
  w.once('ready-to-show', show);
}
function hidePanel() {
  if (!panel?.isVisible()) return; closedAt = Date.now(); to(panel, 'closed'); panel.hide();
  // it opens at once if you come back soon, and costs nothing if you don't
  clearTimeout(panelTimer); panelTimer = setTimeout(() => { if (panel && !panel.isVisible()) panel.destroy(); }, 60000);
}
// cleaning the keyboard: a dark screen with a countdown and a big Done button, while the helper ignores the keys
let coverTimer;
function cover(seconds) {
  if (covers.length) return; hidePanel(); const p = screen.getCursorScreenPoint(), here = screen.getDisplayNearestPoint(p).id;
  covers = screen.getAllDisplays().map(d => { const w = make('clean.html', { ...d.bounds, transparent: false, backgroundColor: '#000' }); w.once('ready-to-show', () => { if (w.isDestroyed()) return; w.show(); }); w.news = { seconds, main: d.id === here }; return w; });
  // the dark screen never outlives the cleaning
  clearTimeout(coverTimer); coverTimer = setTimeout(() => cleaned(), (seconds + 5) * 1000);
}
function cleaned(nicely) { clearTimeout(coverTimer); const l = covers; covers = []; const end = () => { for (const w of l) if (!w.isDestroyed()) w.destroy(); }; if (nicely) { for (const w of l) to(w, 'cleaned'); setTimeout(end, 1100); } else end(); }

// MARK: files in the pocket
const MOST = 8, pocketDir = () => path.join(app.getPath('userData'), 'Pocket'), inside = (f, d) => { const r = path.relative(d, f); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
const mine = f => inside(f, pocketDir());
async function picture(f) {
  try { const i = await nativeImage.createThumbnailFromPath(f, { width: 232, height: 244 }); if (!i.isEmpty()) return { image: i.toDataURL(), icon: false }; } catch {}
  try { const i = await app.getFileIcon(f, { size: 'large' }); return { image: i.toDataURL(), icon: true }; } catch { return { image: null, icon: true }; }
}
async function sendFiles() { set.files = set.files.filter(f => typeof f === 'string' && fs.existsSync(f)); const l = await Promise.all(set.files.map(async f => ({ path: f, name: path.basename(f), ...await picture(f) }))); to(notch, 'files', l); }
function keep(list) {
  for (let f of list) {
    if (typeof f !== 'string' || !path.isAbsolute(f) || set.files.length >= MOST || set.files.includes(f) || !fs.existsSync(f)) continue;
    // files in temporary folders are about to vanish, so those are copied. Everything else is only remembered
    if (!mine(f) && inside(f, os.tmpdir()) && !testing) { const d = path.join(pocketDir(), crypto.randomUUID()); try { fs.mkdirSync(d, { recursive: true }); const g = path.join(d, path.basename(f)); fs.cpSync(f, g, { recursive: true }); f = g; } catch { continue; } }
    set.files.push(f);
  }
  save(); sendFiles();
}
/** Lets go of a file. The original is never touched; a copy made by the app goes to the Recycle Bin. */
function letGo(f) { set.files = set.files.filter(x => x !== f); save(); sendFiles(); if (mine(f)) setTimeout(() => shell.trashItem(f).catch(() => {}), 60000); }

// MARK: menus
function popup(w, items) { const m = Menu.buildFromTemplate(items); w.setFocusable(true); m.popup({ window: w, callback: () => { if (!w.isDestroyed()) { w.setFocusable(false); w.setAlwaysOnTop(true, 'screen-saver'); } } }); }
const clean = () => { if (helper) ask({ c: 'clean', on: true }); };
const appMenu = () => [
  { label: 'Open', click: () => openPanel('characters') }, { label: 'Settings', click: () => openPanel('settings') }, { label: 'Clean Keyboard', click: clean, enabled: !!helper }, { type: 'separator' },
  { label: 'Show on the Taskbar', type: 'checkbox', checked: set.bar, click: () => change({ bar: !set.bar }) }, { label: 'Show the Notch', type: 'checkbox', checked: set.notch, click: () => change({ notch: !set.notch }) }, { type: 'separator' }, { label: 'Quit', click: () => app.quit() }];

// MARK: messages from the windows
const CHOICES = { look: ['Auto', 'Light', 'Dark'], pace: ['Smooth', 'Balanced', 'Lowest'], eyes: ['pill', 'round', 'cat', 'square', 'dash'], colour: [0, 1, 2, 3], right: ['left', 'percent', 'meter', 'none'], large: ['tuck', 'stay'], full: ['hide', 'stay'] };
const loginAt = () => process.env.PORTABLE_EXECUTABLE_FILE ? { path: process.env.PORTABLE_EXECUTABLE_FILE } : {};
function change(o) {
  for (const k in o) {
    if (k === 'login') { if (!testing) app.setLoginItemSettings({ openAtLogin: !!o.login, ...loginAt() }); continue; }
    if (k === 'buddy' ? typeof o[k] === 'string' : CHOICES[k] ? CHOICES[k].includes(o[k]) : ['desktop', 'pauseLow', 'notch', 'edges', 'bar', 'tail', 'hover'].includes(k) && typeof o[k] === 'boolean') set[k] = o[k];
  }
  if ('edges' in o) ask({ c: 'edges', on: set.edges });
  if ('notch' in o) watchApps();
  if ('pace' in o || 'pauseLow' in o || 'buddy' in o) lively(5);
  save(); placeDesk(); place(); tell();
}
const setSaver = on => { if (state.saverBusy || !helper) return; state.saverBusy = true; state.saverError = null; ask({ c: 'saver', on }); tell(); };
let barDrag = null;
ipcMain.on('app', (e, type, d) => {
  const w = BrowserWindow.fromWebContents(e.sender); if (!w) return;
  switch (type) {
    case 'hello': to(w, 'state', view()); if (w === panel && w.isVisible()) to(w, 'opened', lastOpened); if (w.news) to(w, 'clean', w.news); if (w === notch) { sendFiles(); to(notch, 'song', { song: state.song, cover: state.cover }); to(notch, 'shown', notch.isVisible()); to(notch, 'tuck', set.large === 'tuck' && !!placeNow?.large); } break;
    case 'set': change(d || {}); break;
    case 'panel': openPanel(); break;
    case 'hide': hidePanel(); break;
    case 'menu': popup(w, appMenu()); break;
    case 'saver': setSaver(d ?? !(state.battery.saver || state.saverMine)); break;
    case 'note-saver': wantSaver = true; setSaver(true); break;
    case 'lid': if (!state.lidBusy && helper) { state.lidBusy = true; state.lidError = state.lidNote = null; ask({ c: 'lid', on: !state.lid }); tell(); } break;
    case 'awake': stayAwake(!state.awake); break;
    case 'clean': clean(); break;
    case 'cleaned': ask({ c: 'clean', on: false }); break;
    case 'quit-busy': if (state.busy) ask({ c: 'close', exe: state.busy.exe }); break;
    case 'music': ask({ c: 'music', key: d }); break;
    case 'windows-battery': shell.openExternal('ms-settings:taskbar'); break;
    case 'quit': app.quit(); break;
    case 'icon': if (typeof d === 'string' && d.startsWith('data:image/png')) tray?.setImage(nativeImage.createFromDataURL(d).resize({ width: 32, height: 32 })); break;
    // sliding the character along the taskbar
    case 'grab': barDrag = { x: screen.getCursorScreenPoint(), at: bar?.getBounds(), shift: set.shift }; break;
    case 'slide': if (barDrag?.at && bar) { const p = screen.getCursorScreenPoint(), B = dip(placeNow?.bar), side = B && B.height > B.width, m = side ? p.y - barDrag.x.y : p.x - barDrag.x.x; set.shift = Math.min(0, barDrag.shift + m); bar.setBounds({ ...barDrag.at, ...(side ? { y: barDrag.at.y + set.shift - barDrag.shift } : { x: barDrag.at.x + set.shift - barDrag.shift }) }); } break;
    case 'let-go': barDrag = null; save(); place(); break;
  }
  if (w !== notch) return;
  switch (type) {
    case 'mode': notchMode = d; if (d === 'open' || d === 'music') { ask({ c: 'busy' }); setTimeout(() => { if (['open', 'music'].includes(notchMode)) ask({ c: 'busy' }); }, 5300); } break;
    case 'touch': setThrough(!d && !dragging); break;
    case 'focus': set.focusEnd = +d.end || 0; set.focusTotal = +d.total || 0; save(); break;
    case 'keep': if (Array.isArray(d)) keep(d); break;
    case 'open-file': if (set.files.includes(d)) shell.openPath(d); break;
    case 'drag-file': dragOut(d); break;
    case 'file-menu': if (set.files.includes(d)) popup(w, [{ label: 'Open', click: () => shell.openPath(d) }, { label: 'Show in Folder', click: () => shell.showItemInFolder(d) }, { type: 'separator' }, { label: 'Take Out of the Notch', click: () => letGo(d) }]); break;
    case 'notch-menu': popup(w, [...(set.focusEnd > Date.now() ? [{ label: 'Stop Timer', click: () => to(notch, 'stop') }] : []), { label: 'Clean Keyboard', click: clean, enabled: !!helper }, { label: 'Customise…', click: () => to(notch, 'custom') }, { label: 'Hide the Notch', click: () => change({ notch: false }) }]); break;
  }
});
/** Only ever hands out the file's own path to the other app; nothing is moved or deleted here. */
async function dragOut(f) {
  if (!set.files.includes(f) || !notch) return;
  let icon = nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 48, height: 48 });
  try { const i = await app.getFileIcon(f, { size: 'large' }); if (!i.isEmpty()) icon = i; } catch {}
  if (!notch) return; notch.webContents.startDrag({ file: f, icon });
  // Windows doesn't tell whether someone took it. Let go well away from the notch means it was handed over; the file itself stays where it is
  const p = screen.getCursorScreenPoint(), b = notch.getBounds(), far = p.y > b.y + 170 || Math.abs(p.x - b.x - NW / 2) > 260;
  to(notch, 'dragged', { path: f, far }); if (far) letGo(f);
}

// MARK: the pointer. The notch lets clicks through except where it can be seen, so the main process follows the pointer for it
let dragging = false, asking = false, lastP = null;
function setThrough(t) { if (notch && t !== through) { through = t; notch.setIgnoreMouseEvents(t); } }
function follow() {
  let wait = 250;
  if (notch?.isVisible()) {
    const p = screen.getCursorScreenPoint(), b = notch.getBounds(), x = p.x - b.x, y = p.y - b.y, near = Math.abs(x - NW / 2) < 420 && y < 420 && y > -20, moved = !lastP || lastP.x !== p.x || lastP.y !== p.y; lastP = p;
    if ((moved || notchMode !== 'idle') && !testing) to(notch, 'pointer', { x, y });
    const zone = Math.abs(x - NW / 2) < 210 && y < 100 && y >= -2, open = notchMode !== 'idle' && notchMode !== 'alert' && notchMode !== 'level';
    // something is being dragged up here: let the notch catch it. Or a click elsewhere, which closes it
    if ((dragging || through && (zone || open)) && !asking) { asking = true; buttonDown().then(down => { asking = false; const d = down && zone; if (d !== dragging) { dragging = d; if (d) setThrough(false); else setTimeout(() => to(notch, 'touch-again'), 300); } if (down && open && through && !zone) to(notch, 'away'); }); }
    wait = near || dragging ? 16 : away ? 500 : 80;
  }
  const n = screen.getCursorScreenPoint(), at = [bar, desk].some(w => { if (!w?.isVisible()) return false; const b = w.getBounds(); return n.x > b.x - 60 && n.x < b.x + b.width + 60 && n.y > b.y - 60 && n.y < b.y + b.height + 60; });
  if (at && !away) { livelyUntil = Date.now() + 3000; if (!rate) pickRate(); }
  if (set.buddy === 'Gloop') for (const w of [bar, desk]) if (w?.isVisible()) { const b = w.getBounds(); to(w, 'mouse', { x: n.x - b.x - b.width / 2, y: n.y - b.y - b.height / 2 }); }
  setTimeout(follow, wait);
}

function start() {
  load(); forecast = new Forecast(set.forecast);
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 32, height: 32 })); tray.on('click', () => openPanel()); tray.on('right-click', () => tray.popUpContextMenu(Menu.buildFromTemplate(appMenu())));
  startHelper(); placeDesk(); placeNotch(); tell(); follow();
  setInterval(() => { pickRate(); if (raw && !raw.plugged && Date.now() % 60000 < 2000) ask({ c: 'busy' }); }, 2000);
  nativeTheme.on('updated', tell); for (const n of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(n, place);
  powerMonitor.on('resume', () => { forecast.slept(); ask({ c: 'battery' }); place(); });
  if (!set.welcomed) { set.welcomed = true; save(); setTimeout(() => openPanel('characters'), 1200); }
}
// closing its input is what makes the helper put every power setting back
app.on('before-quit', () => { quitting = true; if (forecast) saveNow(); if (helper) { try { helper.stdin.end(); } catch {} } });
if (testing) global.buddyTest = { state, moves: () => slide.v, get set() { return set; }, get bar() { return bar; }, get panel() { return panel; }, get notch() { return notch; }, get desk() { return desk; }, get covers() { return covers; }, openPanel, change, heard, view };
