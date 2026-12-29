// Stands in for buddy-helper.exe, so the app can be tried where there is no Windows.
const say = o => process.stdout.write(JSON.stringify(o) + '\n'), b = { t: 'battery', present: true, level: 72, plugged: false, charging: false, minutes: 260, charge: 36000, full: 50000, rate: -8000, saver: false };
say(b); say({ t: 'place', bar: [0, 852, 1600, 900], tray: [1380, 852, 1600, 900], shown: true, full: false, large: false });
require('readline').createInterface({ input: process.stdin }).on('line', l => {
  const m = JSON.parse(l);
  if (m.c === 'button') say({ t: 'button', id: m.id, down: false });
  if (m.c === 'battery') say(b);
  if (m.c === 'saver') setTimeout(() => { b.saver = m.on; say({ t: 'saver', mine: m.on, error: null }); say(b); }, 200);
  if (m.c === 'lid') setTimeout(() => say({ t: 'lid', on: m.on, note: null, error: null }), 200);
  if (m.c === 'clean') say({ t: 'clean', on: m.on, seconds: 60, why: 'done' });
  if (m.c === 'close') say({ t: 'closed', name: 'Chrome' });
}).on('close', () => { require('fs').writeFileSync(process.argv[2] + '.closed', 'yes'); process.exit(); });
