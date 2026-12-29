// Colours and small drawing helpers for the notch, in the design's own units.
const INK = '#000', WARM = '#f1eee8', DIM = '#97938e', RAIL = '#3b393d', AMBER = '#e9a23b', KEY = '#29282b', KEY_OVER = '#38373b', PAPER = '#fdfcfa', PEN = '#2f2c31', DOTS = '#4f4c51';
const FACE = '"Segoe UI Variable Text","Segoe UI",system-ui,sans-serif', TAU = Math.PI * 2;
const ruler = document.createElement('canvas').getContext('2d');
const font = (c, size, w, kern) => { c.font = `${w} ${size}px ${FACE}`; c.letterSpacing = `${kern ?? -.012 * size}px`; };
const wide = (s, size = 16, w = 600, kern) => { font(ruler, size, w, kern); return ruler.measureText(s).width; };
/** Shortens long names. Files keep their end, so you still see what kind they are. */
function fit(s, room, size, w, end = true) {
  if (wide(s, size, w) <= room) return s; const l = [...s];
  for (let n = l.length - 1; n > 2; n--) { const tail = end ? 0 : Math.min(5, n >> 1), t = l.slice(0, n - tail).join('').trim() + '…' + (tail ? l.slice(-tail).join('') : ''); if (wide(t, size, w) <= room) return t; }
  return '…';
}
function lines(s, room, size, w = 500) { const l = []; for (const word of s.split(' ')) { const e = l.length && l[l.length - 1] + ' ' + word; if (e && wide(e, size, w) <= room) l[l.length - 1] = e; else l.push(word); } return l; }
const T = (c, s, x, y, size = 17, w = 500, col = WARM, a = 'left', kern) => { font(c, size, w, kern); c.fillStyle = col; c.textAlign = a; c.fillText(s, x, y); };
const R = (c, x, y, w, h, r, col) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); c.fill(); };
const L = (c, x1, y1, x2, y2, col = WARM, w = 2, dots) => { c.save(); c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; if (dots) c.setLineDash([0, 10]); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.restore(); };
const O = (c, x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
/** The cat that walks along the day. */
function cat(c, x, y, k) {
  c.save(); c.translate(x - 48 * k, y - 58 * k); c.scale(k, k); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = c.fillStyle = WARM;
  c.lineWidth = 6; c.beginPath(); c.moveTo(15, 31); c.bezierCurveTo(4, 27, 3, 14, 9, 5); c.stroke();
  c.lineWidth = 20; c.beginPath(); c.moveTo(22, 33); c.lineTo(58, 33); c.stroke();
  c.lineWidth = 7; c.beginPath(); for (const [a, b, d, e] of [[19, 38, 14, 54.5], [27, 40, 31, 54.5], [55, 40, 50, 54.5], [62, 38, 68, 54.5]]) { c.moveTo(a, b); c.lineTo(d, e); } c.stroke();
  c.beginPath(); c.moveTo(61, 25); c.lineTo(61, 6); c.quadraticCurveTo(61, 3, 64, 5); c.lineTo(72, 11); c.quadraticCurveTo(77, 9.5, 83, 11); c.lineTo(91, 5); c.quadraticCurveTo(94, 3, 94, 6); c.lineTo(94, 24); c.bezierCurveTo(94, 33, 87, 37, 78, 37); c.bezierCurveTo(69, 37, 61, 34, 61, 25); c.fill();
  c.strokeStyle = INK; c.lineWidth = 2.3; c.beginPath(); for (const a of [72.5, 83.5]) { c.moveTo(a, 21); c.quadraticCurveTo(a + 2.5, 18, a + 5, 21); } c.stroke(); c.restore();
}
const EYES = { pill: { name: 'Tall', w: 14, h: 30, r: 7, gap: 17 }, round: { name: 'Round', w: 23, h: 23, r: 11.5, gap: 18 }, cat: { name: 'Cat', w: 25, h: 27, r: 12.5, gap: 19 }, square: { name: 'Square', w: 19, h: 22, r: 4.5, gap: 17 }, dash: { name: 'Wide', w: 23, h: 11, r: 5.5, gap: 18 } };
const COLOURS = [['White', '#f1eee8'], ['Sage', '#b9c7b0'], ['Mist', '#aebfd0'], ['Clay', '#d8b4a6']];
function stillEyes(c, kind, x, y, s, col) { const e = EYES[kind]; for (const i of [-1, 1]) { const X = x + i * e.gap * s; R(c, X - e.w * s / 2, y - e.h * s / 2, e.w * s, e.h * s, e.r * s, col); if (kind === 'cat') R(c, X - 2.2 * s, y - 8 * s, 4.4 * s, 16 * s, 2.2 * s, INK); } }
/** A record with the song's cover as its label, or a pair of eyes when there is no cover. */
function record(r, cover, scale) {
  const cv = new OffscreenCanvas(Math.ceil(r * 2 * scale), Math.ceil(r * 2 * scale)), c = cv.getContext('2d'); c.scale(scale, scale);
  const ring = (q, w, k) => { c.strokeStyle = k; c.lineWidth = w; c.beginPath(); c.arc(r, r, q, 0, TAU); c.stroke(); }, label = r * .62;
  O(c, r, r, r, '#232226'); ring(r - .6, 1.2, '#49464c'); for (let q = label + 2.6; q < r - 2; q += 2.3) ring(q, .8, '#343238');
  c.save(); c.beginPath(); c.arc(r, r, label, 0, TAU); c.clip();
  if (cover) { const k = label * 2 / Math.min(cover.width, cover.height), w = cover.width * k, h = cover.height * k; c.imageSmoothingQuality = 'high'; c.drawImage(cover, r - w / 2, r - h / 2, w, h); }
  else { c.fillStyle = '#ff7a2b'; c.fillRect(0, 0, r * 2, r * 2); for (const x of [-7, 7]) R(c, r + x - 2.6, r - 11, 5.2, 11, 2.6, WARM); }
  c.restore(); ring(label, 1, '#00000073'); O(c, r, r, 2.6, INK); ring(2.6, .8, '#ffffff59'); return cv;
}
/** The light on it, which stays put while the record turns. */
function shine(r, scale) {
  const cv = new OffscreenCanvas(Math.ceil(r * 2 * scale), Math.ceil(r * 2 * scale)), c = cv.getContext('2d'); c.scale(scale, scale); const g = c.createConicGradient(0, r, r);
  for (let i = 0; i <= 72; i++) { const u = Math.cos(i / 72 * TAU + .9); g.addColorStop(i / 72, `rgba(255,255,255,${Math.pow(u * u, 9) * .2})`); }
  c.fillStyle = g; c.beginPath(); c.arc(r, r, r - 1.2, 0, TAU); c.arc(r, r, r * .62, 0, TAU, true); c.fill(); return cv;
}
// three colours from a song's cover
function hsv(h, s, v) { h = (h % 360 + 360) % 360 / 60; const f = n => { const k = (n + h) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))); }; return [f(5), f(3), f(1)]; }
const PLAIN = [hsv(24, .83, 1), hsv(255, .5, 1), hsv(166, .74, .86)];
/** The cover's strongest colours, brightened so they glow on black. Grey covers get cool, pale colours. */
function tints(cover) {
  if (!cover) return PLAIN; const n = 32, c = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true }); c.drawImage(cover, 0, 0, n, n);
  const px = c.getImageData(0, 0, n, n).data, bins = Array.from({ length: 24 }, () => ({ w: 0, x: 0, y: 0, s: 0 })); let all = 0;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255, v = Math.max(r, g, b), d = v - Math.min(r, g, b), s = v && d / v; if (s < .18 || v < .14) continue;
    const h = ((v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d) * 60 + 360) % 360, w = s * s * v, a = h * Math.PI / 180, q = bins[Math.min(23, Math.floor(h / 15))]; q.w += w; q.x += Math.cos(a) * w; q.y += Math.sin(a) * w; q.s += s * w; all += w;
  }
  if (all < n * n * .012) return [hsv(214, .3, 1), hsv(250, .24, .95), hsv(190, .26, .92)];
  const got = []; for (const b of bins.sort((a, b) => b.w - a.w)) { if (b.w <= all * .05 || got.length > 2) break; const h = Math.atan2(b.y, b.x) * 180 / Math.PI; if (got.every(g => { const d = Math.abs(g[0] - h) % 360; return Math.min(d, 360 - d) > 28; })) got.push([h, b.s / b.w]); }
  if (!got.length) return PLAIN;
  // a cover in one colour still gets three different ones
  const [h, s] = got[0]; if (got.length < 2) got.push([h + 34, s]); if (got.length < 3) got.push([h - 34, s * .9]);
  return got.map(([h, s]) => hsv(h, Math.min(.88, Math.max(.55, s)), 1));
}
/** One number that moves like it is on a spring. */
class Spring {
  constructor(v, k = 260, d = 25) { this.v = this.t = v; this.s = 0; this.k = k; this.d = d; }
  run(dt) { this.s += ((this.t - this.v) * this.k - this.s * this.d) * dt; this.v += this.s * dt; }
  jump() { this.v = this.t; this.s = 0; }
  resting(fine) { if (Math.abs(this.t - this.v) < fine && Math.abs(this.s) < fine * 8) { this.jump(); return true; } return false; }
}
