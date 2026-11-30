/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ltspice.js — schematic files of the .asc kind, read and written (0.12 CL.7). Clean room, and no published specification exists: this is written from the
 * structure of example files (see tools/circuitlab/interchange/SOURCES.md) and the keyword list in a public third-party description. It never claims full coverage.
 * Plain text, one item per line: `Version`, `SHEET`, `WIRE x1 y1 x2 y2`, `FLAG x y name` (name 0 is ground), `IOPIN`, `SYMBOL name x y orientation` followed by its
 * `WINDOW` and `SYMATTR key value` lines, `TEXT x y justification size text` (a leading ! is a SPICE card, a leading ; a comment), and drawing lines.
 * Orientations R0 R90 R180 R270 (quarter turns; R90 maps an offset (x, y) to (-y, x) in the sheet's own axes, checked against example files) and M0 M90 M180 M270
 * (mirrored). Coordinates are integers, y grows downward, pins sit on a 16-unit grid.
 *
 * readAsc(text) → { plan, problems }       plan: see index.js. Positions are in our drawing units (file units × 1.25).
 * writeAsc(plan) → { text, problems }      from a plan (parts with our pin positions, nets, notes, directives).
 */
import { resolve, turn, spiral, routeNets } from './geometry.js';
import { LT_SYMBOLS, LT_DEFAULT_MODEL, MODEL_OUT, MODEL_KIND, MODEL_WORD } from './symbols.js';
import { normValue, valueOf, toDialect } from './units.js';
import { parseSource, writeSource, readParams, substitute, readModels, applyModel, readAnalysis } from './spicevals.js';

const SCALE = 1.25, GRIDLT = 16;
const BY_NAME = new Map(); for (const e of LT_SYMBOLS) for (const n of e.names) BY_NAME.set(n, e);
const BY_TYPE = new Map(LT_SYMBOLS.map((e) => [e.type, e]));
export const ltSymbolFor = (type) => BY_TYPE.get(type) || null;
const symKey = (name) => String(name).replace(/\\+/g, '/').toLowerCase();
const fmtNum = (x) => String(Number(x.toPrecision(12)));
const orient = (s) => { const m = /^([RM])(0|90|180|270)$/i.exec(s || ''); return m ? { mirror: m[1].toUpperCase() === 'M', q: +m[2] / 90 } : null; };

/** Decode the bytes of a file: UTF-8 when it is, else Windows-1252 (the programs of this kind write the micro sign as one byte). */
export function decodeText(bytes) {
  if (typeof bytes === 'string') return bytes;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, ''); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

export function readAsc(input) {
  const text = decodeText(input), problems = [];
  const lines = text.replace(/\r/g, '').split('\n');
  if (!/^\s*version\b/i.test(lines[0] || '') && !lines.some((l) => /^(WIRE|SYMBOL|FLAG)\s/i.test(l))) return { plan: null, problems: [{ key: 'files.asc.notasc' }] };
  const wires = [], flags = [], syms = [], texts = [], misc = [];
  let cur = null, cosmetic = 0;
  lines.forEach((raw, i) => {
    const l = raw.replace(/\s+$/, ''), t = l.trim();
    if (!t) return;
    const w = t.split(/\s+/), k = w[0].toUpperCase();
    if (k === 'SYMBOL') { cur = { name: w[1] || '', x: parseInt(w[2], 10), y: parseInt(w[3], 10), orient: w[4], attrs: {}, raw: [l], line: i + 1 }; syms.push(cur); return; }
    if ((k === 'SYMATTR' || k === 'WINDOW') && cur) {
      cur.raw.push(l);
      if (k === 'SYMATTR') { const m = /^SYMATTR\s+(\S+)\s?(.*)$/i.exec(t); if (m) cur.attrs[m[1].toLowerCase()] = m[2].replace(/^""$/, '').trim(); } else cosmetic++;
      return;
    }
    cur = null;
    if (k === 'VERSION' || k === 'SHEET') return;
    if (k === 'WIRE' && w.length >= 5) { const [x1, y1, x2, y2] = w.slice(1, 5).map((v) => parseInt(v, 10)); if ([x1, y1, x2, y2].every(Number.isInteger)) wires.push([x1, y1, x2, y2]); else problems.push({ key: 'files.asc.badline', vars: { line: i + 1 } }); return; }
    if (k === 'FLAG' && w.length >= 4) { const x = parseInt(w[1], 10), y = parseInt(w[2], 10); if (Number.isInteger(x) && Number.isInteger(y)) flags.push({ x, y, name: t.replace(/^FLAG\s+\S+\s+\S+\s+/i, ''), raw: l }); else problems.push({ key: 'files.asc.badline', vars: { line: i + 1 } }); return; }
    if (k === 'TEXT') { const m = /^TEXT\s+(-?\d+)\s+(-?\d+)\s+(\S+)\s+(\d+)\s?(.*)$/i.exec(t); if (m) texts.push({ x: +m[1], y: +m[2], body: m[5], raw: l, line: i + 1 }); else problems.push({ key: 'files.asc.badline', vars: { line: i + 1 } }); return; }
    misc.push({ k, raw: l, line: i + 1 });
  });

  const notes = [], directives = [], parts = [], symPins = [];
  // text: cards and comments
  for (const tx of texts) {
    if (tx.body[0] === '!') {
      const cards = tx.body.slice(1).split('\\n').map((c) => c.trim()).filter(Boolean);
      for (const c of cards) directives.push({ text: c, format: 'ltspice', kind: /^\.(tran|ac|op)\b/i.test(c) ? 'analysis' : /^\.param\b/i.test(c) ? 'param' : /^\.model\b/i.test(c) ? 'model' : 'other', raw: tx.raw, line: tx.line, x: Math.round(tx.x * SCALE), y: Math.round(tx.y * SCALE) });
    } else notes.push({ kind: 'comment', text: tx.body.replace(/^;\s?/, '').replace(/\\n/g, ' / '), raw: [tx.raw], why: 'comment', line: tx.line, format: 'ltspice' });
  }
  const cards = directives.map((d) => d.text), params = readParams(cards), models = readModels(cards), usedModels = new Set();
  for (const d of directives) if (d.kind === 'param') d.keep = true;
  const symbolsAttempted = [];
  // symbols
  for (const s of syms) {
    const e = BY_NAME.get(symKey(s.name)), o = orient(s.orient);
    if (!e || !o || !Number.isInteger(s.x) || !Number.isInteger(s.y)) { notes.push({ kind: 'symbol', text: s.raw.join('\n'), raw: s.raw, why: e ? 'badorient' : 'nosymbol', name: s.name, line: s.line, format: 'ltspice' }); symbolsAttempted.push(null); continue; }
    symbolsAttempted.push({ s, e, o });
  }
  // wire end points and flags: what mirrored parts are scored against
  const hit = new Set(); for (const [a, b, c, d] of wires) { hit.add(a + ',' + b); hit.add(c + ',' + d); } for (const f of flags) hit.add(f.x + ',' + f.y);
  const onWire = (x, y) => wires.some(([a, b, c, d]) => ((a === c && x === a && y >= Math.min(b, d) && y <= Math.max(b, d)) || (b === d && y === b && x >= Math.min(a, c) && x <= Math.max(a, c))));
  const place = (e, s, o) => {
    const cands = o.mirror ? [(x, y) => turn(-x, y, o.q), (x, y) => { const [a, b] = turn(x, y, o.q); return [-a, b]; }] : [(x, y) => turn(x, y, o.q)];
    let best = null;
    for (const f of cands) {
      const pins = {}; let score = 0;
      for (const [id, [ox, oy]] of Object.entries(e.pins)) { const [dx, dy] = f(ox, oy); pins[id] = [s.x + dx, s.y + dy]; const k = pins[id].join(','); if (hit.has(k) || onWire(...pins[id])) score++; }
      if (!best || score > best.score) best = { pins, score };
    }
    return best.pins;
  };
  symbolsAttempted.forEach((a) => {
    if (!a) return;
    const { s, e } = a, pinsFile = place(e, s, a.o), a1 = s.attrs, partNotes = [];
    const values = {}, extra = {};
    const sub = (txt) => { const r = substitute(txt || '', params); if (r.used) partNotes.push({ why: 'param', text: txt }); return r.text; };
    let type = e.type;
    if (e.kind === 'value') {
      const raw = sub(a1.value), n = normValue(raw, 'spice');
      values[e.key] = n.ok ? n.text : raw;
      if (!n.ok) partNotes.push({ why: 'badvalue', text: raw });
    } else if (e.kind === 'source') {
      const r = parseSource(e.type === 'I', [sub(a1.value), sub(a1.value2), sub(a1.spiceline)]);
      type = r.type; Object.assign(values, r.values); partNotes.push(...r.notes);
    } else if (e.kind === 'diode' || e.kind === 'bjt' || e.kind === 'mos') {
      const mname = a1.value !== undefined && a1.value !== '' ? a1.value : LT_DEFAULT_MODEL[e.type], m = models[String(mname).toLowerCase()];
      extra.model = mname;
      if (m) {
        usedModels.add(m.name.toLowerCase());
        const left = applyModel(e.type, m, values);
        if (left.length) partNotes.push({ why: 'modelleft', text: left.join(' ') });
        if (m.kind !== MODEL_WORD[e.type] && !(e.type === 'LED' && m.kind === 'D')) partNotes.push({ why: 'modelkind', text: m.card });
      } else {
        partNotes.push({ why: 'nomodel', text: String(mname) });
        if (e.kind === 'mos') Object.assign(values, { kp: '20u', vto: '0', lambda: '0' });   // SPICE's own level 1 defaults, W/L of 1
      }
      if (e.kind === 'mos') {
        const wl = (a1.spiceline || '') + ' ' + (a1.spiceline2 || ''), W = /\bw\s*=\s*([^\s]+)/i.exec(wl), L = /\bl\s*=\s*([^\s]+)/i.exec(wl);
        if (W && L && values.kp === undefined) values.kp = '20u';
        if (W && L) { const kp = valueOf(values.kp ?? '20u'), r = valueOf(normValue(W[1]).text) / valueOf(normValue(L[1]).text); if (Number.isFinite(kp) && Number.isFinite(r) && r > 0) { values.kp = fmtNum(kp * r); partNotes.push({ why: 'wl', text: W[0] + ' ' + L[0] }); } }
      }
      const rest = ['spiceline', 'spiceline2'].map((k) => a1[k]).filter(Boolean).join(' ').replace(/\b[wl]\s*=\s*\S+/gi, '').trim();
      if (rest) partNotes.push({ why: 'spiceline', text: rest });
    } else if (e.kind === 'opamp') {
      values.gain = '1e5';
      partNotes.push({ why: 'opampideal', text: s.name });
    }
    const mapped = Object.keys(a1).filter((k) => !['instname', 'value', 'value2', 'spiceline', 'spiceline2', 'prefix', 'type', 'spicemodel'].includes(k));
    if (mapped.length) partNotes.push({ why: 'attrs', text: mapped.map((k) => k + ' ' + a1[k]).join('; ') });
    const pins = {}, xs = [], ys = [];
    for (const [id, [x, y]] of Object.entries(pinsFile)) { pins[id] = [Math.round(x * SCALE), Math.round(y * SCALE)]; xs.push(pins[id][0]); ys.push(pins[id][1]); }
    parts.push({ type, tag: a1.instname || '', values, extra, fileType: e.type, pins, x: Math.round(xs.reduce((q, v) => q + v, 0) / xs.length), y: Math.round(ys.reduce((q, v) => q + v, 0) / ys.length), notes: partNotes, raw: s.raw });
    symPins.push({ part: parts.length - 1, pinsFile });
  });
  // everything else
  const kinds = {};
  for (const m of misc) (kinds[m.k] ||= []).push(m);
  for (const [k, list] of Object.entries(kinds)) notes.push({ kind: ['IOPIN'].includes(k) ? 'iopin' : 'graphics', text: list.map((x) => x.raw).join('\n'), raw: list.map((x) => x.raw), why: k === 'IOPIN' ? 'iopin' : 'graphics', count: list.length, name: k, format: 'ltspice' });
  if (cosmetic) notes.push({ kind: 'cosmetic', text: 'WINDOW × ' + cosmetic, raw: [], why: 'cosmetic', count: cosmetic, format: 'ltspice' });

  // connectivity
  const points = [];
  for (const { pinsFile } of symPins) for (const p of Object.values(pinsFile)) points.push({ x: p[0], y: p[1] });
  for (const f of flags) points.push({ x: f.x, y: f.y });
  const geo = resolve({ points, segments: wires }), nets = new Map();
  const net = (r) => nets.get(r) || nets.set(r, { name: '', ground: false, pins: [], flagNames: [] }).get(r);
  for (const { part, pinsFile } of symPins) for (const [id, p] of Object.entries(pinsFile)) net(geo.rootOf(p[0], p[1])).pins.push([part, id]);
  for (const f of flags) { const n = net(geo.rootOf(f.x, f.y)); if (f.name === '0') n.ground = true; else n.flagNames.push(f.name); }
  const outNets = [];
  for (const n of nets.values()) {
    n.flagNames = [...new Set(n.flagNames)];
    n.name = n.ground ? '' : n.flagNames[0] || '';
    if (n.flagNames.length > 1 || (n.ground && n.flagNames.length)) problems.push({ key: 'files.asc.twonames', vars: { names: (n.ground ? ['0', ...n.flagNames] : n.flagNames).join(', ') } });
    if (n.pins.length >= 2 || ((n.ground || n.name) && n.pins.length)) outNets.push({ name: n.name, ground: n.ground, pins: n.pins });
  }
  // models consumed by parts are not listed again; the other cards stay as they were
  for (const d of directives) if (d.kind === 'model') { const m = readModels([d.text]); const k = Object.keys(m)[0]; d.consumed = !!k && usedModels.has(k); }
  const analyses = directives.filter((d) => d.kind === 'analysis').map((d) => ({ ...readAnalysis(d.text), card: d.text })).filter((a) => a.type);
  for (const d of directives) if (d.kind === 'analysis' && !readAnalysis(d.text)) notes.push({ kind: 'directive', text: d.text, raw: [d.raw], why: 'analysisunread', format: 'ltspice' });
  return { plan: { format: 'ltspice', title: '', parts, nets: outNets, notes, directives: directives.filter((d) => !(d.kind === 'analysis' && !readAnalysis(d.text))), analyses }, problems };
}

// ---------------------------------------------------------------------------------------------------------------- writing
/**
 * plan.parts[]: { type, tag, values, x, y, pins: {id: [x, y]} (our units, as drawn), notes? }; plan.nets[]: { name, ground, pins: [[partIndex, pinId], ...] };
 * plan.notes[] (kept items), plan.directives[] ({ text, kind, raw?, consumed? }).
 */
export function writeAsc(plan) {
  const problems = [], out = ['Version 4'], body = [], texts = [], skipped = [];
  const placed = [];   // { part index, pins: {id: [x, y]} in file units }
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  const grow = (x, y) => { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); };
  const models = [];
  const idx = new Map();
  // which net each pin belongs to; pins of different nets must not share a point
  const netOfPin = new Map(); plan.nets.forEach((n, ni) => n.pins.forEach(([i, id]) => netOfPin.set(i + '.' + id, ni)));
  const occupied = new Map();
  plan.parts.forEach((p, i) => {
    const e = ltSymbolFor(p.type);
    if (!e) { skipped.push({ kind: 'part', tag: p.tag, type: p.type }); return; }
    // the quarter turn whose pins sit closest to ours
    const ids = Object.keys(e.pins).filter((id) => p.pins && p.pins[id]);
    const ours = ids.map((id) => [p.pins[id][0] / SCALE, p.pins[id][1] / SCALE]);
    const cen = (arr) => [arr.reduce((s, v) => s + v[0], 0) / arr.length, arr.reduce((s, v) => s + v[1], 0) / arr.length];
    const [cx, cy] = cen(ours);
    let best = null;
    for (let q = 0; q < 4; q++) {
      const rel = ids.map((id) => turn(e.pins[id][0], e.pins[id][1], q)), [rx, ry] = cen(rel);
      let err = 0; ids.forEach((id, j) => { err += Math.hypot(rel[j][0] - rx - (ours[j][0] - cx), rel[j][1] - ry - (ours[j][1] - cy)); });
      if (!best || err < best.err - 1e-9) best = { q, err, rx, ry };
    }
    const bx = Math.round((cx - best.rx) / GRIDLT) * GRIDLT, by = Math.round((cy - best.ry) / GRIDLT) * GRIDLT;
    let pins = null, ox = bx, oy = by;
    for (const [sx, sy] of spiral(8)) {
      ox = bx + sx * GRIDLT; oy = by + sy * GRIDLT;
      const cand = {}; let free = true;
      for (const [id, [px, py]] of Object.entries(e.pins)) { const [dx, dy] = turn(px, py, best.q); cand[id] = [ox + dx, oy + dy]; const o = occupied.get(cand[id].join(',')), mine = netOfPin.has(i + '.' + id) ? netOfPin.get(i + '.' + id) : -1 - i; if (o !== undefined && o !== mine) free = false; }
      if (free) { pins = cand; break; }
    }
    if (!pins) { problems.push({ key: 'files.write.crowded', vars: { what: p.tag || p.type } }); pins = {}; for (const [id, [px, py]] of Object.entries(e.pins)) { const [dx, dy] = turn(px, py, best.q); pins[id] = [bx + dx, by + dy]; } ox = bx; oy = by; }
    for (const [id, pp] of Object.entries(pins)) { occupied.set(pp.join(','), netOfPin.has(i + '.' + id) ? netOfPin.get(i + '.' + id) : -1 - i); grow(...pp); }
    grow(ox, oy);
    const lines = [`SYMBOL ${e.write} ${ox} ${oy} R${best.q * 90}`, `SYMATTR InstName ${p.tag || p.type}`], v = p.values || {};   // i18n-ignore: text written into an LTspice file
    if (e.kind === 'value') lines.push(`SYMATTR Value ${toDialect(v[e.key] ?? '', 'spice')}`);   // i18n-ignore: text written into an LTspice file
    else if (e.kind === 'source') { const [a, b] = writeSource(p.type, v); lines.push(`SYMATTR Value ${a}`); if (b) lines.push(`SYMATTR Value2 ${b}`); }   // i18n-ignore: text written into an LTspice file
    else if (e.kind === 'diode' || e.kind === 'bjt' || e.kind === 'mos') {
      const mname = 'M_' + (p.tag || p.type), kind = MODEL_KIND[p.type], pars = MODEL_OUT[kind].filter(([k]) => v[k] !== undefined && String(v[k]).trim() !== '').map(([k, n]) => `${n}=${v[k]}`);
      if (kind === 'M') pars.unshift('Level=1');
      models.push({ text: `.model ${mname} ${MODEL_WORD[p.type]}(${pars.join(' ')})`, raw: undefined });
      lines.push(`SYMATTR Value ${mname}`);   // i18n-ignore: text written into an LTspice file
    } else if (e.kind === 'opamp') lines.push('SYMATTR SpiceLine GBW=3Meg');
    idx.set(i, placed.length); placed.push({ i, pins, lines });
  });
  // nets: ground gets a ground flag on every pin; other nets are wired clear of each other; a named net carries one flag; a net that cannot be wired clear gets a flag on every pin
  const pt = (i, id) => { const k = idx.get(i); return k === undefined ? null : placed[k].pins[id]; };
  const netPins = plan.nets.map((n) => n.pins.map(([i, id]) => ({ i, id, p: pt(i, id) })).filter((q) => q.p));
  const routed = routeNets(plan.nets.map((n, ni) => ({ pts: netPins[ni].map((q) => q.p), ground: n.ground })));
  const build = (force) => {
    const W = [], F = [];
    plan.nets.forEach((n, ni) => {
      const ps = netPins[ni]; if (!ps.length) return;
      if (n.ground) { for (const q of ps) F.push(`FLAG ${q.p[0]} ${q.p[1]} 0`); return; }   // i18n-ignore: text written into an LTspice file
      const flagAll = routed.flagged.has(ni) || (force && force.has(ni));
      const name = n.name || (flagAll ? 'N' + String(ni + 1).padStart(3, '0') : '');
      if (flagAll) { for (const q of ps) F.push(`FLAG ${q.p[0]} ${q.p[1]} ${name}`); return; }   // i18n-ignore: text written into an LTspice file
      for (const s of routed.segs[ni] || []) W.push(s);
      if (name) F.push(`FLAG ${ps[0].p[0]} ${ps[0].p[1]} ${name}`);   // i18n-ignore: text written into an LTspice file
    });
    return { W, F };
  };
  // the last check: read the drawing back; any net that is not joined exactly is drawn with flags
  const check = (W, F) => {
    const pts = [...placed.flatMap((pl) => Object.values(pl.pins).map(([x, y]) => ({ x, y })))];
    for (const f of F) { const m = /^FLAG (-?\d+) (-?\d+)/.exec(f); pts.push({ x: +m[1], y: +m[2] }); }
    const g = resolve({ points: pts, segments: W }), bad = new Set(), root = new Map();
    plan.nets.forEach((n, ni) => { if (n.ground) return; const ps = netPins[ni]; for (const q of ps) { const r = g.rootOf(q.p[0], q.p[1]); if (root.has(r) && root.get(r) !== ni) { bad.add(ni); bad.add(root.get(r)); } else root.set(r, ni); } for (let k = 1; k < ps.length; k++) if (!g.same(ps[0].p[0], ps[0].p[1], ps[k].p[0], ps[k].p[1])) bad.add(ni); });
    return bad;
  };
  let { W, F } = build(null);
  const bad = check(W, F);
  if (bad.size) { ({ W, F } = build(bad)); problems.push({ key: 'files.asc.flagged', vars: { n: bad.size } }); }
  else if (routed.flagged.size) problems.push({ key: 'files.asc.flagged', vars: { n: routed.flagged.size } });
  for (const w of W) { body.push(`WIRE ${w.join(' ')}`); grow(w[0], w[1]); grow(w[2], w[3]); }   // i18n-ignore: text written into an LTspice file
  for (const f of F) body.push(f);
  for (const pl of placed) body.push(...pl.lines);
  // text: kept notes and cards
  if (!placed.length && !W.length) { minX = 0; minY = 0; maxX = 0; maxY = 0; }
  let ty = maxY + 64; const tx = Math.min(minX, 0);
  const textLine = (s, bang) => { const l = `TEXT ${Math.round(tx)} ${ty} Left 2 ${bang}${s}`; ty += 32; return l; };   // i18n-ignore: text written into an LTspice file
  for (const m of models) texts.push(textLine(m.text, '!'));
  const byRaw = new Map();
  for (const d of plan.directives || []) { if (d.format === 'ltspice' && d.raw) (byRaw.get(d.raw) || byRaw.set(d.raw, []).get(d.raw)).push(d); }
  const rawDone = new Set();
  for (const d of plan.directives || []) {
    if (d.consumed) continue;
    const group = d.format === 'ltspice' && d.raw ? byRaw.get(d.raw) : null;
    if (group && group.every((g) => !g.consumed)) { if (!rawDone.has(d.raw)) { rawDone.add(d.raw); texts.push(d.raw); } } else texts.push(textLine(d.text, '!'));
  }
  for (const n of plan.notes || []) {
    if (n.format === 'ltspice' && n.raw && n.raw.length && n.kind !== 'cosmetic') body.push(...n.raw);
    else if (n.kind === 'comment' || n.kind === 'text') texts.push(textLine(String(n.text).replace(/\n/g, ' / '), ';'));
    else skipped.push({ kind: n.kind, text: n.text });
  }
  for (const s of skipped) problems.push({ key: s.kind === 'part' ? 'files.write.skippedpart' : 'files.write.skippednote', vars: { what: s.tag ? s.tag + ' (' + s.type + ')' : String(s.text || s.kind).slice(0, 60) } });
  const wd = Math.max(880, Math.ceil((maxX - Math.min(minX, 0) + 200) / 16) * 16), ht = Math.max(680, Math.ceil((ty + 100) / 16) * 16);
  out.push(`SHEET 1 ${wd} ${ht}`, ...body, ...texts);   // i18n-ignore: text written into an LTspice file
  return { text: out.join('\r\n') + '\r\n', problems, skipped };
}
