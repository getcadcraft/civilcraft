/* SPDX-License-Identifier: Apache-2.0 */
/**
 * terminals.js — terminal strips: the editor's model, its checks and its lists (0.12 EC.2.2). DOM-free, mm.
 *
 * A strip file ("cadcraft-terminal-strips", version 1): { format, version, strips: [strip] }. A strip:
 *   { id ('-X1'), name, rail (id of the rail it sits on, optional), endStops (true: an end plate and two end stops are added to its length),
 *     terminals: [{ num, label, type (a key of TYPES), potential (net or supply name), jumper (true: bridged to the NEXT terminal), wires: [{ side 'a' | 'b', wire, to, mm2 }] }] }
 * The sizes in TYPES are typical outside sizes of rail terminals written for this add-on; they are not any maker's data and no standard says them.
 * The limits (conductors per side, a rating) are the person's own rules: the defaults are stated in the panel.
 *
 *   TYPES · cleanStrips(obj) → { format, version, strips } · readStrips(text) · toText(strips)
 *   renumber(strip, { start, prefix }) · move(strip, from, to) · stripWidth(strip) → mm · stripDevice(strip) → catalogue device
 *   checks(strips, { maxPerSide }) → [{ code, strip, num, vars }]   dupnum badjumper.potential badjumper.type badjumper.last toomany mm2 nolabel wire.count nopotential
 *   rows(strips) → [{ strip, num, label, type, potential, a, b, jumper }] · labels(strips) → [{ strip, num, label, text }] · toCsv({ columns, rows })
 *   fromConnections(rows, { isTerminal }) → strips   (rows: [{ wire, fromDev, from, toDev, to, mm2 }], as the Harness add-on's from-to list)
 */
export const FORMAT = 'cadcraft-terminal-strips';
export const VERSION = 1;
const str = (v, n = 60) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '');
const nb = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? '' : Number(v));

// key: { w (mm along the rail), h, d, mm2 (the cross-section the name says; the largest conductor), group: 'pass' | 'ground' | 'fuse' | 'disconnect' | 'double' | 'end' }
export const TYPES = {
  'feedthrough-2.5': { w: 5.2, h: 50, d: 42, mm2: 2.5, group: 'pass' }, 'feedthrough-4': { w: 6.2, h: 50, d: 42, mm2: 4, group: 'pass' },
  'feedthrough-6': { w: 8.2, h: 56, d: 46, mm2: 6, group: 'pass' }, 'feedthrough-10': { w: 10.2, h: 62, d: 50, mm2: 10, group: 'pass' }, 'feedthrough-16': { w: 12.2, h: 70, d: 56, mm2: 16, group: 'pass' },
  'ground-2.5': { w: 5.2, h: 50, d: 42, mm2: 2.5, group: 'ground' }, 'ground-4': { w: 6.2, h: 50, d: 42, mm2: 4, group: 'ground' }, 'ground-6': { w: 8.2, h: 56, d: 46, mm2: 6, group: 'ground' }, 'ground-10': { w: 10.2, h: 62, d: 50, mm2: 10, group: 'ground' },
  'double-2.5': { w: 5.2, h: 60, d: 50, mm2: 2.5, group: 'double' }, 'fuse-2.5': { w: 8.2, h: 56, d: 46, mm2: 2.5, group: 'fuse' }, 'disconnect-2.5': { w: 6.2, h: 50, d: 42, mm2: 2.5, group: 'disconnect' },
  'end-plate': { w: 2.2, h: 50, d: 42, mm2: 0, group: 'end' }, 'end-stop': { w: 9.5, h: 40, d: 40, mm2: 0, group: 'end' },
};
export const TYPE_KEYS = Object.keys(TYPES);
const END_WIDTH = TYPES['end-plate'].w + 2 * TYPES['end-stop'].w;

export function cleanStrips(o) {
  o = o && typeof o === 'object' ? o : {};
  const seen = new Set(), strips = [];
  for (const s of (Array.isArray(o.strips) ? o.strips : []).slice(0, 200)) {
    if (!s || typeof s !== 'object') continue;
    let id = str(s.id, 30) || '-X' + (strips.length + 1);
    while (seen.has(id)) id += '_';
    seen.add(id);
    strips.push({ id, name: str(s.name, 80), rail: str(s.rail, 30), endStops: s.endStops !== false,
      terminals: (Array.isArray(s.terminals) ? s.terminals : []).slice(0, 1000).filter((t) => t && typeof t === 'object').map((t) => ({
        num: str(t.num, 12), label: str(t.label, 40), type: TYPES[t.type] ? t.type : 'feedthrough-2.5', potential: str(t.potential, 30), jumper: !!t.jumper,
        wires: (Array.isArray(t.wires) ? t.wires : []).slice(0, 8).filter((w) => w && typeof w === 'object').map((w) => ({ side: w.side === 'b' ? 'b' : 'a', wire: str(w.wire, 30), to: str(w.to, 40), mm2: nb(w.mm2) })) })) });
  }
  return { format: FORMAT, version: VERSION, strips };
}
export function readStrips(text) {
  let o; try { o = JSON.parse(String(text)); } catch { return { ok: false, error: 'json', strips: null }; }
  if (!o || o.format !== FORMAT) return { ok: false, error: 'format', strips: null };
  if (!(Number(o.version) >= 1) || Number(o.version) > VERSION) return { ok: false, error: 'version', strips: null };
  return { ok: true, error: '', strips: cleanStrips(o) };
}
export const toText = (strips) => JSON.stringify(strips, null, 1);

const isEnd = (t) => TYPES[t.type].group === 'end';
export function renumber(strip, { start = 1, prefix = '' } = {}) {
  let n = Math.max(0, Math.round(Number(start) || 1));
  for (const t of strip.terminals) { if (isEnd(t)) { t.num = ''; continue; } t.num = prefix + n; n++; }
  return strip;
}
export function move(strip, from, to) {
  const n = strip.terminals.length;
  if (!(from >= 0 && from < n && to >= 0 && to < n) || from === to) return strip;
  const [t] = strip.terminals.splice(from, 1);
  strip.terminals.splice(to, 0, t);
  return strip;
}
export const stripWidth = (strip) => Math.round((strip.terminals.reduce((s, t) => s + TYPES[t.type].w, 0) + (strip.endStops === false ? 0 : END_WIDTH)) * 100) / 100;

/** A catalogue device standing for the whole strip, so a strip can be put on a rail like any other device. */
export function stripDevice(strip) {
  const ts = strip.terminals.map((t) => TYPES[t.type]);
  const h = ts.length ? Math.max(...ts.map((t) => t.h)) : 50, d = ts.length ? Math.max(...ts.map((t) => t.d)) : 42;
  return { id: 'strip' + String(strip.id).toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: strip.name || strip.id, kind: 'terminal-strip', mount: 'rail', w: stripWidth(strip), h, d, loss: 0, weight: Math.round(strip.terminals.length * 0.012 * 1000) / 1000, generic: true, mfr: '', part: '', pins: [] };
}

export function checks(strips, { maxPerSide = 1 } = {}) {
  const out = [], wireAt = new Map();
  for (const s of strips.strips) {
    const nums = new Map();
    s.terminals.forEach((t, i) => {
      const T = TYPES[t.type], end = T.group === 'end';
      if (!end) {
        if (t.num === '') out.push({ code: 'nolabel', strip: s.id, num: String(i + 1), vars: { strip: s.id, pos: i + 1 } });
        else if (nums.has(t.num)) out.push({ code: 'dupnum', strip: s.id, num: t.num, vars: { strip: s.id, num: t.num } }); else nums.set(t.num, i);
        if (t.potential === '' && t.wires.length) out.push({ code: 'nopotential', strip: s.id, num: t.num, vars: { strip: s.id, num: t.num } });
      }
      for (const side of ['a', 'b']) {
        const ws = t.wires.filter((w) => w.side === side);
        if (ws.length > maxPerSide) out.push({ code: 'toomany', strip: s.id, num: t.num, vars: { strip: s.id, num: t.num, side, n: ws.length, max: maxPerSide } });
      }
      for (const w of t.wires) {
        if (w.mm2 !== '' && T.mm2 > 0 && w.mm2 > T.mm2) out.push({ code: 'mm2', strip: s.id, num: t.num, vars: { strip: s.id, num: t.num, wire: w.wire, mm2: w.mm2, max: T.mm2 } });
        if (w.wire) (wireAt.get(w.wire) || wireAt.set(w.wire, []).get(w.wire)).push(s.id + ':' + t.num);
      }
      if (t.jumper) {
        const nx = s.terminals[i + 1];
        if (!nx || isEnd(nx)) out.push({ code: 'badjumper.last', strip: s.id, num: t.num, vars: { strip: s.id, num: t.num } });
        else {
          if (t.potential !== nx.potential) out.push({ code: 'badjumper.potential', strip: s.id, num: t.num, vars: { strip: s.id, num: t.num, next: nx.num, a: t.potential || '–', b: nx.potential || '–' } });
          if (T.group !== TYPES[nx.type].group && (T.group === 'ground' || TYPES[nx.type].group === 'ground')) out.push({ code: 'badjumper.type', strip: s.id, num: t.num, vars: { strip: s.id, num: t.num, next: nx.num } });
        }
      }
    });
  }
  // a wire has two ends: it may be on at most two terminal points across all strips
  for (const [wire, at] of wireAt) if (at.length > 2) out.push({ code: 'wire.count', strip: at[0].split(':')[0], num: at[0].split(':')[1], vars: { wire, n: at.length, at: at.join(', ') } });
  return out;
}

export function rows(strips) {
  const out = [];
  for (const s of strips.strips) s.terminals.forEach((t) => {
    if (isEnd(t)) return;
    const side = (k) => t.wires.filter((w) => w.side === k).map((w) => [w.wire, w.to].filter(Boolean).join(' / ')).join('; ');
    out.push({ strip: s.id, num: t.num, label: t.label, type: t.type, potential: t.potential, a: side('a'), b: side('b'), jumper: t.jumper });
  });
  return out;
}
/** What is printed on a marker: the number, and the label under it. */
export const labels = (strips) => rows(strips).map((r) => ({ strip: r.strip, num: r.num, label: r.label, text: r.label ? r.num + ' / ' + r.label : r.num }));

export function toCsv({ columns, rows: body }) {
  const cell = (v) => { let s = v === null || v === undefined ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [columns, ...body].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

const TERM = /^-?X\d*/i;
export function fromConnections(conns, { isTerminal = (tag) => TERM.test(tag) } = {}) {
  const strips = new Map();
  const pinOf = (p) => { const s = String(p ?? ''); const i = s.lastIndexOf(':'); return i >= 0 ? s.slice(i + 1) : s; };
  const get = (dev, num) => {
    const s = strips.get(dev) || strips.set(dev, { id: dev, name: '', rail: '', endStops: true, terminals: [], by: new Map() }).get(dev);
    if (!s.by.has(num)) { const t = { num, label: '', type: 'feedthrough-2.5', potential: '', jumper: false, wires: [] }; s.by.set(num, t); s.terminals.push(t); }
    return s.by.get(num);
  };
  for (const r of conns || []) {
    for (const [dev, pin, other, otherPin] of [[r.fromDev, r.from, r.toDev, r.to], [r.toDev, r.to, r.fromDev, r.from]]) {
      if (!dev || !isTerminal(dev)) continue;
      const t = get(dev, pinOf(pin));
      const side = t.wires.some((w) => w.side === 'a') ? 'b' : 'a';
      t.wires.push({ side, wire: String(r.wire ?? ''), to: [other, otherPin].filter(Boolean).join(':'), mm2: r.mm2 ?? '' });
    }
  }
  const out = [...strips.values()].map(({ by, ...s }) => ({ ...s, terminals: s.terminals.sort((a, b) => String(a.num).localeCompare(String(b.num), 'en', { numeric: true })) }));
  return cleanStrips({ strips: out });
}
