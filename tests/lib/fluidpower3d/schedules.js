/* SPDX-License-Identifier: Apache-2.0 */
/**
 * schedules.js — the tables of the Fluid power 3D add-on: one source for the panel, the CSV and the printable sheet (FX.766).
 * A table is { title, columns: [{ key, title, unit }], rows: [{ [key]: value }], notes: [text] }. Values stay SI-ish in the rows; `units`
 * ({ length: 'mm'|'in', pressure: 'bar'|'psi'|'MPa'|'Pa' }) converts length and pressure columns when a table is built. Every table carries
 * the note "A drafting aid, not an engineering approval; have the design reviewed by an engineer." and, when example data was used, the example note.
 */
import { say } from './words.js';

export const DEFAULT_UNITS = { length: 'mm', pressure: 'bar' };
const PRESSURE = { Pa: [1, 'Pa'], bar: [1e5, 'bar'], MPa: [1e6, 'MPa'], psi: [6894.757293168, 'psi'] };
/** convert(value, 'length'|'pressure'|'angle'|'none', units) -> number in display units (null stays null). */
export function convert(v, kind, units = DEFAULT_UNITS) {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  if (kind === 'length') return units.length === 'in' ? v / 25.4 : v;
  if (kind === 'pressure') return v / (PRESSURE[units.pressure || 'bar'] || PRESSURE.bar)[0];
  return v;
}
const unitLabel = (kind, units) => (kind === 'length' ? (units.length === 'in' ? 'in' : 'mm') : kind === 'pressure' ? (PRESSURE[units.pressure || 'bar'] || PRESSURE.bar)[1] : kind === 'angle' ? 'deg' : '');
const round = (v, d) => (v === null || !Number.isFinite(v) ? v : Math.round(v * 10 ** d) / 10 ** d);

function build(title, spec, rows, units, notes = []) {
  const columns = spec.map(([key, t, kind = 'none']) => ({ key, title: t, unit: unitLabel(kind, units), kind }));
  const out = rows.map((r) => { const o = {}; for (const c of columns) { const v = r[c.key]; o[c.key] = typeof v === 'number' ? round(convert(v, c.kind, units), c.kind === 'length' && units.length === 'in' ? 3 : c.kind === 'pressure' ? 1 : 2) : v === undefined ? null : v; } return o; });
  return { title, columns, rows: out, notes: [...notes, say('fp3d.generic.disclaimer')] };
}

/** Hose schedule. rows = hoseRecord().props (+ optional `problems`, `worstPosition`). */
export function hoseSchedule(rows, { units = DEFAULT_UNITS } = {}) {
  const lines = rows.map((r) => ({
    tag: r.Tag, net: r.Net, from: r.From, to: r.To, type: r.HoseType, dash: r.DashSize, id: r.InnerDiameter, mbr: r.MinBendRadius,
    used: r.MinRadiusUsed === null || r.MinRadiusUsed === undefined ? say('fp3d.sched.straight') : r.MinRadiusUsed, overall: r.OverallLength, cut: r.CutLength, fa: r.FittingA, fb: r.FittingB, off: r.OffsetAngle,
    work: r.WorkingPressure, src: r.PressureNote ? say('fp3d.sched.source-note', { source: r.PressureSource, note: r.PressureNote }) : r.PressureSource, rated: r.RatedPressure, worst: r.worstPosition || '', notes: (r.problems || []).filter((p) => p.severity !== 'info').map((p) => p.text).join(' '),
  }));
  const example = rows.some((r) => /example/.test(r.TableSource || ''));
  const t = build(say('fp3d.sched.title.hose'), [
    ['tag', say('fp3d.sched.col.tag')], ['net', say('fp3d.sched.col.net')], ['from', say('fp3d.sched.col.from')], ['to', say('fp3d.sched.col.to')], ['type', say('fp3d.sched.col.hosetype')], ['dash', say('fp3d.sched.col.dash')], ['id', say('fp3d.sched.col.id'), 'length'], ['mbr', say('fp3d.sched.col.minbend'), 'length'], ['used', say('fp3d.sched.col.usedradius'), 'length'],
    ['overall', say('fp3d.sched.col.overall'), 'length'], ['cut', say('fp3d.sched.col.cut'), 'length'], ['fa', say('fp3d.sched.col.fitting-a')], ['fb', say('fp3d.sched.col.fitting-b')], ['off', say('fp3d.sched.col.offset'), 'angle'],
    ['work', say('fp3d.sched.col.work'), 'pressure'], ['src', say('fp3d.sched.col.source')], ['rated', say('fp3d.sched.col.rated'), 'pressure'], ['worst', say('fp3d.sched.col.worst')], ['notes', say('fp3d.sched.col.notes')],
  ], lines.map((l) => ({ ...l, used: typeof l.used === 'number' ? l.used : l.used })), units, example ? [say('fp3d.sched.note.example')] : []);
  // 'used' may be the word "straight": build() leaves strings alone
  return t;
}

/** Quote one CSV cell. Text that a spreadsheet could read as a formula gets a leading apostrophe-free guard: a leading space is NOT used, a single quote is. */
function cell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
/** CSV (UTF-8 text, CRLF): units in the header ("Cut length (mm)"), the notes as trailing "# ..." lines. */
export function toCsv(table) {
  const head = table.columns.map((c) => cell(c.unit ? `${c.title} (${c.unit})` : c.title)).join(',');
  const body = table.rows.map((r) => table.columns.map((c) => cell(r[c.key])).join(','));
  const notes = (table.notes || []).map((n) => cell('# ' + n));
  return [head, ...body, ...notes].join('\r\n') + '\r\n';
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A printable table sheet as an SVG string (monospace-free, widths from the longest cell). */
export function toSvg(table, { title = table.title, charW = 6.4, rowH = 18 } = {}) {
  const cols = table.columns.map((c) => {
    const head = c.unit ? `${c.title} (${c.unit})` : c.title;
    const w = Math.max(head.length, ...table.rows.map((r) => String(r[c.key] === null || r[c.key] === undefined ? '' : r[c.key]).length)) * charW + 14;
    return { c, head, w };
  });
  const W = cols.reduce((s, x) => s + x.w, 0) + 20, y0 = 44, H = y0 + rowH * (table.rows.length + 1) + 24 + 16 * (table.notes || []).length;
  let x = 10, svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="sans-serif" font-size="11">`;
  svg += `<rect width="${W}" height="${H}" fill="#fff"/><text x="10" y="22" font-size="15" font-weight="bold">${esc(title)}</text>`;
  cols.forEach((k) => {
    svg += `<text x="${x + 4}" y="${y0 + 13}" font-weight="bold">${esc(k.head)}</text>`;
    table.rows.forEach((r, i) => { const v = r[k.c.key]; svg += `<text x="${x + 4}" y="${y0 + rowH * (i + 1) + 13}">${esc(v === null || v === undefined ? '' : v)}</text>`; });
    x += k.w;
  });
  for (let i = 0; i <= table.rows.length + 1; i++) svg += `<line x1="10" x2="${W - 10}" y1="${y0 + rowH * i}" y2="${y0 + rowH * i}" stroke="#999" stroke-width="0.5"/>`;
  (table.notes || []).forEach((n, i) => { svg += `<text x="10" y="${y0 + rowH * (table.rows.length + 1) + 18 + 16 * i}" fill="#444">${esc(n)}</text>`; });
  return svg + '</svg>';
}

/**
 * Bend list of one tube: the bender table in two spellings. style 'ybc' (Y feed, B rotation, C bend angle) or 'lra' (L, R, A).
 * "Bend to" shows the angle plus the springback allowance the person ENTERED; without one the cell says "not computed". Tube stretch and wall thinning are not computed.
 */
export function bendList(tube, { style = 'ybc', units = DEFAULT_UNITS, tag = '' } = {}) {
  const names = style === 'lra' ? [say('fp3d.sched.col.feed-l'), say('fp3d.sched.col.rot-r'), say('fp3d.sched.col.ang-a')] : [say('fp3d.sched.col.feed-y'), say('fp3d.sched.col.rot-b'), say('fp3d.sched.col.ang-c')];
  const rows = tube.bends.map((r) => ({ n: r.i, y: r.y, b: r.b, c: r.c, to: r.c === null ? null : r.bendTo === null ? say('fp3d.sched.not-computed') : r.bendTo, arc: r.arc }));
  const t = build((tag ? say('fp3d.sched.title.bend-tag', { tag }) : say('fp3d.sched.title.bend')), [['n', '#'], ['y', names[0], 'length'], ['b', names[1], 'angle'], ['c', names[2], 'angle'], ['to', say('fp3d.sched.col.bendto'), 'angle'], ['arc', say('fp3d.sched.col.arc'), 'length']], rows, units,
    [say('fp3d.sched.note.developed', { dev: round(convert(tube.developed, 'length', units), 3), cut: round(convert(tube.cut, 'length', units), 3), unit: unitLabel('length', units) }),
      say('fp3d.sched.note.rotation')]);
  return t;
}

/** One line per tube: tag, net, material, OD x wall, CLR, bends, developed, cut. rows = tubeRecord().props (+ bends count read from the Bends JSON). */
export function tubeSummary(rows, { units = DEFAULT_UNITS } = {}) {
  const lines = rows.map((r) => ({
    tag: r.Tag, net: r.Net, material: r.Material, size: say('fp3d.sched.size', { od: round(convert(r.OD, 'length', units), 3), wall: round(convert(r.Wall, 'length', units), 3) }), clr: r.CLR,
    bends: Math.max(0, JSON.parse(r.Bends || '[]').length - 1), developed: r.DevelopedLength, cut: r.CutLength,
  }));
  return build(say('fp3d.sched.title.tube'), [['tag', say('fp3d.sched.col.tag')], ['net', say('fp3d.sched.col.net')], ['material', say('fp3d.sched.col.material')], ['size', say('fp3d.sched.col.odwall'), 'length'], ['clr', say('fp3d.sched.col.bendradius'), 'length'], ['bends', say('fp3d.sched.col.bends')], ['developed', say('fp3d.sched.col.developed'), 'length'], ['cut', say('fp3d.sched.col.cut'), 'length']], lines, units,
    rows.some((r) => /example/.test(r.TableSource || '')) ? [say('fp3d.sched.note.example')] : []);
}

/** Drill list of a manifold check (manifoldCheck result). */
export function drillList(check, { units = DEFAULT_UNITS, tag = '' } = {}) {
  return build(tag ? say('fp3d.sched.title.drill-tag', { tag }) : say('fp3d.sched.title.drill'), [['id', say('fp3d.sched.col.drill')], ['face', say('fp3d.sched.col.face')], ['u', 'u', 'length'], ['v', 'v', 'length'], ['dia', say('fp3d.sched.col.dia'), 'length'], ['depth', say('fp3d.sched.col.depth'), 'length'], ['tip', say('fp3d.sched.col.tip'), 'angle'], ['net', say('fp3d.sched.col.net')], ['port', say('fp3d.sched.col.port')], ['joins', say('fp3d.sched.col.joins')]], check.drillList, units,
    [say('fp3d.sched.note.drill-tips')]);
}

/** Plug list: the drills that open on a face and are not ports. */
export function plugList(check, { units = DEFAULT_UNITS, tag = '' } = {}) {
  return build(tag ? say('fp3d.sched.title.plug-tag', { tag }) : say('fp3d.sched.title.plug'), [['drill', say('fp3d.sched.col.drill')], ['face', say('fp3d.sched.col.face')], ['dia', say('fp3d.sched.col.dia'), 'length'], ['thread', say('fp3d.sched.col.thread')]], check.plugs, units);
}

/**
 * One parts table for a circuit: diagram parts (and what 3D object each is linked to), hoses (and hose stock by type), tubes (stock length by material and OD), end fittings,
 * manifolds, plugs. partsList({ circuit, hoses (hoseRecord props), tubes (tubeRecord props), manifolds: [{ props, check }], placed: { tag: guid|true } }) → table with
 * columns group, item, description, qty, length (total, mm), note.
 */
export function partsList({ circuit = null, hoses = [], tubes = [], manifolds = [], placed = {} }, { units = DEFAULT_UNITS } = {}) {
  const rows = [], add = (group, item, description, qty, length, note = '') => rows.push({ group, item, description, qty, length: length === null ? null : length, note });
  if (circuit) for (const p of circuit.parts) add(say('fp3d.parts.group.diagram'), p.id, p.type, 1, null, placed[p.id] ? say('fp3d.parts.note.placed') : say('fp3d.parts.note.notplaced'));
  for (const h of hoses) add(say('fp3d.parts.group.hoses'), h.Tag, say('fp3d.parts.desc.hose', { type: h.HoseType, dash: h.DashSize, from: h.From, to: h.To }), 1, h.CutLength, say('fp3d.parts.note.hose', { overall: Math.round(h.OverallLength * 100) / 100 }));
  const stock = new Map();
  for (const h of hoses) { const k = `${h.HoseType}|${h.DashSize}`; const s = stock.get(k) || { qty: 0, len: 0, type: h.HoseType, dash: h.DashSize }; s.qty++; s.len += h.CutLength; stock.set(k, s); }
  for (const s of [...stock.values()].sort((a, b) => (a.type + a.dash < b.type + b.dash ? -1 : 1))) add(say('fp3d.parts.group.hosestock'), s.type, say('fp3d.parts.desc.hosestock', { dash: s.dash }), s.qty, s.len, say('fp3d.parts.note.stock'));
  const fit = new Map();
  for (const h of hoses) for (const id of [h.FittingA, h.FittingB]) if (id) fit.set(id, (fit.get(id) || 0) + 1);
  for (const [id, n] of [...fit.entries()].sort()) add(say('fp3d.parts.group.fittings'), id, say('fp3d.parts.desc.fitting'), n, null);
  for (const t of tubes) add(say('fp3d.parts.group.tubes'), t.Tag, say('fp3d.parts.desc.tube', { material: t.Material, od: t.OD, wall: t.Wall, from: t.From, to: t.To }), 1, t.CutLength, say('fp3d.parts.note.tube'));
  const tstock = new Map();
  for (const t of tubes) { const k = `${t.Material}|${t.OD}|${t.Wall}`; const s = tstock.get(k) || { qty: 0, len: 0, m: t.Material, od: t.OD, wall: t.Wall }; s.qty++; s.len += t.CutLength; tstock.set(k, s); }
  for (const s of [...tstock.values()].sort((a, b) => (a.m + a.od < b.m + b.od ? -1 : 1))) add(say('fp3d.parts.group.tubestock'), s.m, say('fp3d.sched.size', { od: s.od, wall: s.wall }), s.qty, s.len, say('fp3d.parts.note.stock'));
  const plugs = new Map();
  for (const m of manifolds) {
    const size = m.props && m.props.Size ? JSON.parse(m.props.Size).join(' x ') : '';
    add(say('fp3d.parts.group.manifolds'), m.props ? m.props.Tag : '', m.props && m.props.Material ? say('fp3d.parts.desc.manifold-mat', { size, material: m.props.Material }) : say('fp3d.parts.desc.manifold', { size }), 1, null);
    for (const pl of (m.check && m.check.plugs) || []) { const k = `${pl.dia}|${pl.thread}`; plugs.set(k, { dia: pl.dia, thread: pl.thread, n: (plugs.get(k) || { n: 0 }).n + 1 }); }
  }
  for (const pl of [...plugs.values()].sort((a, b) => a.dia - b.dia)) add(say('fp3d.parts.group.plugs'), say('fp3d.parts.item.plug'), pl.thread ? say('fp3d.parts.desc.plug-thread', { dia: pl.dia, thread: pl.thread }) : say('fp3d.parts.desc.plug', { dia: pl.dia }), pl.n, null);
  const example = [...hoses, ...tubes].some((r) => /example/.test(r.TableSource || ''));
  return build(say('fp3d.sched.title.parts'), [['group', say('fp3d.sched.col.group')], ['item', say('fp3d.sched.col.item')], ['description', say('fp3d.sched.col.description')], ['qty', say('fp3d.sched.col.qty')], ['length', say('fp3d.sched.col.length'), 'length'], ['note', say('fp3d.sched.col.note')]], rows, units, example ? [say('fp3d.sched.note.example')] : []);
}
