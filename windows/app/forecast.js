// How long the battery will really last. Windows mostly looks at this very moment, so its answer jumps with every busy minute.
// This measures the charge that actually left the battery over about the last hour, mixed with how you usually use this PC.
const MEMORY = 3600, LATELY = 1200, TRUST = 1200, HABIT = 8 * 3600; // seconds
class Forecast {
  /** store: a plain object that is saved with the settings. */
  constructor(store, now = Date.now() / 1000) {
    this.store = store; store.usual ||= {}; this.clear();
    const s = store.recent;
    // carry on after a restart of the app
    if (Array.isArray(s) && s.length === 5 && Math.abs(now - s[2]) < 1800 && s[1] > 0) [this.used, this.time, , this.fresh, this.freshTime] = s;
  }
  clear() { this.last = null; this.used = this.time = this.fresh = this.freshTime = 0; this.end = null; this.rate = null; }
  /** The PC slept: what happened in between says nothing about how you use it. */
  slept() { this.last = null; this.end = null; }
  /** Minutes left, or Windows' own answer when there is nothing better. charge and full are in mWh, wall in seconds. */
  minutes(b, wall = Date.now() / 1000) {
    if (!b.present || b.plugged || !(b.charge > 0) || !(b.full > 500) || b.charge > b.full * 1.1) { this.clear(); return b.minutes ?? null; }
    const key = b.saver ? 'saver' : 'normal', u = this.store.usual;
    if (this.saving !== undefined && this.saving !== b.saver) { for (const k of ['used', 'time', 'fresh', 'freshTime']) this[k] *= .2; this.end = null; } // Battery Saver changes the pace at once
    this.saving = b.saver;
    const s = { charge: b.charge, wall }, l = this.last;
    if (!l) this.last = s;
    else {
      const dt = wall - l.wall, gone = l.charge - s.charge;
      if (dt > 900 || dt < 0 || gone < 0) this.last = s; // slept in between, or the battery corrected itself
      else if (dt >= 50) {
        const f = Math.exp(-dt / MEMORY), g = Math.exp(-dt / LATELY), r = gone / dt;
        this.used = this.used * f + gone; this.time = this.time * f + dt; this.fresh = this.fresh * g + gone; this.freshTime = this.freshTime * g + dt; this.last = s;
        if (u[key] != null) u[key] += (r - u[key]) * (1 - Math.exp(-dt / HABIT)); else if (this.time > 1200) u[key] = this.used / this.time;
        this.store.recent = [this.used, this.time, wall, this.fresh, this.freshTime];
      }
    }
    // the last few percent can't be used: the PC goes to sleep first
    const left = Math.max(0, b.charge - b.full * .02), base = u[key] ?? (b.minutes ? left / (Math.max(1, b.minutes) * 60) : null);
    if (!(base > 0)) return b.minutes ?? null;
    // the last hour, plus the last twenty minutes so that a real change of pace shows sooner
    const hour = (this.used + base * TRUST) / (this.time + TRUST), now = (this.fresh + base * TRUST / 3) / (this.freshTime + TRUST / 3);
    const r = Math.max(b.full / (40 * 3600), hour * .6 + now * .4); this.rate = r; this.full = b.full;
    // keep the promised time until it is clearly wrong, so the number doesn't twitch
    const fresh = wall + left / r, room = Math.max(600, (fresh - wall) * .06);
    if (this.end && Math.abs(this.end - fresh) < room && this.end > wall) return Math.max(1, Math.round((this.end - wall) / 60));
    this.end = fresh; return Math.max(1, Math.round(left / r / 60));
  }
  /** What people read when they ask where the time comes from. */
  story(b) {
    if (b.plugged) return ['The time until your battery is full comes from how fast it is charging right now.', 'Charging slows down near the end, so the last part can take longer than it says.'];
    let first = 'It has only just started measuring, so expect the time to change. It settles after about 20 minutes on battery.';
    if (this.rate && this.time >= 600) {
      const p = this.rate * 3600 / this.full * 100, m = Math.min(60, Math.round(this.time / 60 / 5) * 5);
      first = `You’re using about ${p < 1 ? 1 : Math.round(p)}% an hour, measured over about the last ${m === 60 ? 'hour' : m + ' minutes'}.`;
    }
    return [first, 'The time comes from how much charge your battery really lost over about the last hour, and from how you usually use this PC.',
      'It’s an estimate, so it can be wrong. A video call, a game or a brighter screen uses more, and the time drops. Windows may show a different time, because it works it out its own way.'];
  }
}
/** Rounded, because nobody can know it to the minute. */
const about = m => m < 20 ? m : Math.round(m / 5) * 5;
function statusLine(b) {
  if (!b.present) return 'No battery, running on power';
  const m = b.minutes == null ? null : b.charging ? b.minutes : about(b.minutes), t = m == null ? null : `${Math.floor(m / 60)}h ${m % 60}m`;
  if (b.charging) return t ? `Charging · ${t} until full` : 'Charging';
  if (b.plugged) return b.level >= 100 ? 'Fully charged' : 'Plugged in, not charging';
  return t ? t + ' left' : 'On battery';
}
/** Frames a second. 0 is a still picture. lively: the pointer is near, or something just changed. */
function frameRate({ pace, plugged, saving, pauseLow, away, lively }) {
  if (pace === 'Lowest' || (saving && pauseLow)) return lively ? 30 : 0;
  if (away) return pace === 'Smooth' ? 10 : lively ? 30 : 0;
  return saving || (pace === 'Balanced' && !plugged) ? 30 : 60;
}
if (typeof module !== 'undefined') module.exports = { Forecast, about, statusLine, frameRate };
