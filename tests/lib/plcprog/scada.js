/* SPDX-License-Identifier: Apache-2.0 */
/**
 * scada.js — a control room (SCADA) server's logic (0.12 EC.18.2): tags read from a controller, alarms with a life cycle, trends, screens drawn from tags, and a
 * request handler any transport can serve (the panel calls it in the page; tools/plcprog/scada-server.mjs puts the same handler on HTTP). DOM-free.
 *
 *   new Scada({ tags: [{name, path, unit, min, max, writable, alarm: {hh, h, l, ll, deadband = 0, onDelay = 0, priority}, trend: {every = 1000, keep = 3600}}], screens: [...] })
 *   scada.bind({ read(path), write(path, v) })        a controller (the soft PLC: lib/plcprog/model start().controller, or a SoftTarget)
 *   scada.poll(nowMs)          read every tag, run the alarms, store trend points → [events]
 *   Alarm life cycle (the usual one in alarm management practice: the standard EEMUA 191 / ISA-18.2 describe it; neither was read here, the states are our own words):
 *        normal → active unacknowledged (raised) → active acknowledged (ack) → normal;  or active unacknowledged → returned unacknowledged (the value came back before
 *        anyone acknowledged) → normal when acknowledged.  Levels: ll < l < normal < h < hh; a limit is crossed when the value passes it, and clears when the value is back by `deadband`.
 *        onDelay: the value must stay beyond the limit that many ms before the alarm raises (a spike is not an alarm).
 *   scada.ack(tag) / ackAll()      scada.alarms() → the active and unacknowledged alarms, most urgent first      scada.events → the log [{t, tag, level, type, value}]
 *   scada.trend(tag, fromMs, toMs, maxPoints) → [{t, min, max, last}] a trend cut to at most maxPoints buckets (min and max kept, so a spike survives)
 *   scada.write(tag, value) → {ok, text}     only a tag marked `writable`, inside its min and max
 *   screens: [{name, items: [{type: 'value' | 'lamp' | 'bar' | 'text' | 'button' | 'trend', x, y, w, h, tag, label, color?}]}]
 *   scada.svg(screenName) → SVG text           the screen drawn with the current values (lamps green / grey, bars filled to the value, alarms red)
 *   scada.handle({op, ...}) → JSON-able        ops: tags, alarms, events, trend, screen, screens, ack, write — the one door a transport uses
 *   alarmsCsv(events, head) → text
 */
import { msg as say } from './messages.js';
const LEVELS = ['ll', 'l', 'h', 'hh'];
const URGENCY = { hh: 4, ll: 4, h: 2, l: 2 };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class Scada {
  constructor({ tags = [], screens = [] } = {}) {
    this.tags = new Map(); this.screens = screens; this.events = []; this.io = null; this.now = 0;
    for (const t of tags) this.tags.set(t.name, { ...t, value: undefined, quality: 'waiting', alarmState: { level: null, state: 'normal', since: 0, pending: null }, points: [], lastTrend: -Infinity });
  }
  bind(io) { this.io = io; return this; }
  _event(t, tag, level, type, value) { const e = { t, tag, level, type, value }; this.events.push(e); if (this.events.length > 5000) this.events.shift(); return e; }
  _level(tag, v) {
    const a = tag.alarm; if (!a || typeof v !== 'number') return null;
    const st = tag.alarmState, db = a.deadband || 0, cur = st.level;
    const beyond = { hh: a.hh !== undefined && v >= a.hh, h: a.h !== undefined && v >= a.h, l: a.l !== undefined && v <= a.l, ll: a.ll !== undefined && v <= a.ll };
    const holds = { hh: a.hh !== undefined && v > a.hh - db, h: a.h !== undefined && v > a.h - db, l: a.l !== undefined && v < a.l + db, ll: a.ll !== undefined && v < a.ll + db };
    let want = beyond.hh ? 'hh' : beyond.ll ? 'll' : beyond.h ? 'h' : beyond.l ? 'l' : null;
    if (!want && cur && holds[cur]) want = cur;   // inside the deadband: the alarm stays
    if (!want && cur === 'hh' && holds.h) want = 'h';   // back under hh but still over h (less the deadband): the lower alarm goes on
    if (!want && cur === 'll' && holds.l) want = 'l';
    return want;
  }
  poll(now) {
    this.now = now; const out = [];
    for (const tag of this.tags.values()) {
      let v; try { v = this.io ? this.io.read(tag.path) : undefined; } catch { v = undefined; }
      if (v === undefined || v === null) { tag.quality = 'bad'; continue; }
      tag.value = v; tag.quality = 'good';
      const st = tag.alarmState, want = this._level(tag, v);
      if (want !== (st.pending ? st.pending.level : st.level) || st.pending) {
        if (want && want !== st.level) {
          const delay = tag.alarm.onDelay || 0;
          if (!st.pending || st.pending.level !== want) st.pending = { level: want, since: now };
          if (now - st.pending.since >= delay) {
            st.level = want; st.state = 'active-unacked'; st.pending = null; st.since = now; out.push(this._event(now, tag.name, want, 'raise', v));
          }
        } else if (!want) {
          st.pending = null;
          if (st.level) { const lv = st.level; if (st.state === 'active-unacked') { st.state = 'returned-unacked'; out.push(this._event(now, tag.name, lv, 'return', v)); } else if (st.state === 'active-acked') { st.state = 'normal'; st.level = null; out.push(this._event(now, tag.name, lv, 'clear', v)); } }
        } else st.pending = null;
      }
      if (tag.trend) { const every = tag.trend.every || 1000; if (now - tag.lastTrend >= every) { tag.lastTrend = now; tag.points.push({ t: now, v }); const keep = tag.trend.keep || 3600; if (tag.points.length > keep) tag.points.shift(); } }
    }
    return out;
  }
  ack(name) {
    const tag = this.tags.get(name), out = []; if (!tag) return out; const st = tag.alarmState;
    if (st.state === 'active-unacked') { st.state = 'active-acked'; out.push(this._event(this.now, name, st.level, 'ack', tag.value)); }
    else if (st.state === 'returned-unacked') { const lv = st.level; st.state = 'normal'; st.level = null; out.push(this._event(this.now, name, lv, 'ack', tag.value)); }
    return out;
  }
  ackAll() { const out = []; for (const n of this.tags.keys()) out.push(...this.ack(n)); return out; }
  alarms() {
    const rows = [];
    for (const tag of this.tags.values()) { const s = tag.alarmState; if (s.state !== 'normal') rows.push({ tag: tag.name, level: s.level, state: s.state, since: s.since, value: tag.value, unit: tag.unit || '', priority: tag.alarm.priority || URGENCY[s.level] }); }
    return rows.sort((a, b) => b.priority - a.priority || (a.state === 'active-unacked' ? -1 : 1) - (b.state === 'active-unacked' ? -1 : 1) || a.since - b.since);
  }
  trend(name, from, to, maxPoints = 200) {
    const tag = this.tags.get(name); if (!tag) return [];
    const pts = tag.points.filter((p) => p.t >= from && p.t <= to); if (pts.length <= maxPoints) return pts.map((p) => ({ t: p.t, min: p.v, max: p.v, last: p.v }));
    const out = [], per = pts.length / maxPoints;
    for (let b = 0; b < maxPoints; b++) { const seg = pts.slice(Math.floor(b * per), Math.floor((b + 1) * per)); if (!seg.length) continue; out.push({ t: seg[0].t, min: Math.min(...seg.map((p) => p.v)), max: Math.max(...seg.map((p) => p.v)), last: seg[seg.length - 1].v }); }
    return out;
  }
  write(name, value) {
    const tag = this.tags.get(name); if (!tag) return { ok: false, text: say('plcprog.m.scada.no_tag', { name }) };
    if (!tag.writable) return { ok: false, text: say('plcprog.m.scada.is_read_only', { name }) };
    if (typeof value === 'number' && ((tag.min !== undefined && value < tag.min) || (tag.max !== undefined && value > tag.max))) return { ok: false, text: say('plcprog.m.scada.the_value_is_outside_to', { value, min: tag.min, max: tag.max }) };
    if (!this.io || !this.io.write(tag.path, value)) return { ok: false, text: say('plcprog.m.scada.the_controller_did_not_take') };
    this._event(this.now, name, null, 'write', value); return { ok: true, text: 'Written.' };
  }
  svg(screenName) {
    const sc = this.screens.find((s) => s.name === screenName); if (!sc) return null;
    const W = Math.max(100, ...sc.items.map((i) => i.x + (i.w || 80))) + 10, H = Math.max(60, ...sc.items.map((i) => i.y + (i.h || 24))) + 10, parts = [];
    for (const it of sc.items) {
      const tag = it.tag ? this.tags.get(it.tag) : null, v = tag ? tag.value : undefined, w = it.w || 80, h = it.h || 24, al = tag && tag.alarmState.state !== 'normal', stroke = al ? '#b91c1c' : '#475569';
      const label = esc(it.label || it.tag || '');
      if (it.type === 'text') parts.push('<text x="' + it.x + '" y="' + (it.y + 16) + '" font-size="14" fill="#111">' + label + '</text>');
      else if (it.type === 'lamp') parts.push('<g data-scada="' + esc(it.tag) + '"><circle cx="' + (it.x + 10) + '" cy="' + (it.y + 10) + '" r="9" fill="' + (v ? (it.color || '#16a34a') : '#cbd5e1') + '" stroke="' + stroke + '"/><text x="' + (it.x + 26) + '" y="' + (it.y + 15) + '" font-size="13" fill="#111">' + label + '</text></g>');
      else if (it.type === 'value') parts.push('<g data-scada="' + esc(it.tag) + '"><rect x="' + it.x + '" y="' + it.y + '" width="' + w + '" height="' + h + '" fill="#fff" stroke="' + stroke + '"/><text x="' + (it.x + 4) + '" y="' + (it.y + h - 7) + '" font-size="13" fill="#111">' + label + ' ' + (v === undefined ? '--' : esc(typeof v === 'number' ? +v.toFixed(3) : v)) + ' ' + esc((tag && tag.unit) || '') + '</text></g>');
      else if (it.type === 'bar') { const lo = tag && tag.min !== undefined ? tag.min : 0, hi = tag && tag.max !== undefined ? tag.max : 100, f = typeof v === 'number' ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : 0; parts.push('<g data-scada="' + esc(it.tag) + '"><rect x="' + it.x + '" y="' + it.y + '" width="' + w + '" height="' + h + '" fill="#fff" stroke="' + stroke + '"/><rect data-bar="1" x="' + it.x + '" y="' + it.y + '" width="' + (w * f).toFixed(2) + '" height="' + h + '" fill="' + (al ? '#fca5a5' : '#93c5fd') + '"/><text x="' + (it.x + 4) + '" y="' + (it.y + h - 7) + '" font-size="12" fill="#111">' + label + '</text></g>'); }
      else if (it.type === 'button') parts.push('<g data-scada-button="' + esc(it.tag) + '"><rect x="' + it.x + '" y="' + it.y + '" width="' + w + '" height="' + h + '" rx="4" fill="#e2e8f0" stroke="#475569"/><text x="' + (it.x + 6) + '" y="' + (it.y + h - 7) + '" font-size="13" fill="#111">' + label + '</text></g>');
      else if (it.type === 'trend') {
        const pts = this.trend(it.tag, 0, Infinity, w), lo = tag && tag.min !== undefined ? tag.min : Math.min(0, ...pts.map((p) => p.min)), hi = tag && tag.max !== undefined ? tag.max : Math.max(1, ...pts.map((p) => p.max));
        const y = (x) => it.y + h - ((x - lo) / (hi - lo || 1)) * h, line = pts.map((p, i) => (pts.length > 1 ? it.x + (i / (pts.length - 1)) * w : it.x) + ',' + y(p.last).toFixed(1)).join(' ');
        parts.push('<g data-scada-trend="' + esc(it.tag) + '"><rect x="' + it.x + '" y="' + it.y + '" width="' + w + '" height="' + h + '" fill="#fff" stroke="#475569"/><polyline fill="none" stroke="#2563eb" points="' + line + '"/><text x="' + (it.x + 3) + '" y="' + (it.y + 12) + '" font-size="11" fill="#111">' + label + '</text></g>');
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '">' + parts.join('') + '</svg>';
  }
  handle(req) {
    const op = req && req.op;
    if (op === 'tags') return { ok: true, tags: [...this.tags.values()].map((t) => ({ name: t.name, value: t.value, unit: t.unit || '', quality: t.quality, alarm: t.alarmState.state, writable: !!t.writable })) };
    if (op === 'alarms') return { ok: true, alarms: this.alarms() };
    if (op === 'events') return { ok: true, events: this.events.slice(-(req.limit || 100)) };
    if (op === 'trend') return { ok: true, points: this.trend(String(req.tag), Number(req.from) || 0, req.to === undefined ? Infinity : Number(req.to), Math.min(1000, Number(req.max) || 200)) };
    if (op === 'screens') return { ok: true, screens: this.screens.map((s) => s.name) };
    if (op === 'screen') { const s = this.svg(String(req.name)); return s ? { ok: true, svg: s } : { ok: false, text: say('plcprog.m.scada.no_such_screen') }; }
    if (op === 'ack') { const e = req.tag ? this.ack(String(req.tag)) : this.ackAll(); return { ok: true, acknowledged: e.length }; }
    if (op === 'write') return this.write(String(req.tag), req.value);
    return { ok: false, text: say('plcprog.m.scada.unknown_request') };
  }
}
export function alarmsCsv(events, head = ['Time (ms)', 'Tag', 'Level', 'Event', 'Value']) {
  const q = (v) => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; };
  return [head.join(','), ...events.map((e) => [e.t, q(e.tag), e.level || '', e.type, q(e.value)].map((x) => (/[",\r\n]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : x)).join(','))].join('\n') + '\n';
}
