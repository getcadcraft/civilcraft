/* SPDX-License-Identifier: Apache-2.0 */
/**
 * idf.js (0.12 EC.4) — IDF 3.0 board (.emn) and library (.emp) files, read and write. DOM-free. The format is the "Intermediate Data Format,
 * Mechanical Data Exchange Specification for the Design and Analysis of Printed Wiring Assemblies", version 3.0 revision 1 (1996), a
 * non-proprietary text format.
 *
 * CHECK, 2026-11-25 (round 2). The specification PDF itself could not be fetched from this machine (the hosting sites refused or did not
 * resolve). The record layouts below were instead compared with a public IDF 3.0 reader, the Rust crate "idf-parser" 0.1.2 (docs.rs source:
 * headers.rs, outlines.rs, drilled_holes.rs, component_placement.rs, components.rs). Its doc comments quote the specification's field lists
 * and cite its pages (v3.0 rev 1, drilled holes on page 25). Compared and agreeing: header line 1 (file type, version, system id, date, file
 * version) and line 2 (name, THOU|MM); board outline (owner, thickness, loop records "label x y angle", cut-outs by loop label, circle =
 * angle 360); drilled hole field order (diameter x y PTH|NPTH BOARD|NOREFDES|PANEL|refdes PIN|VIA|MTG|TOOL|OTHER owner); place keepout (side,
 * height); route keepout (side incl. INNER, ALL); via keepout; placement as two lines (package, part number, refdes / x y mounting-offset
 * rotation side status; status PLACED|UNPLACED|ECAD|MCAD); library ELECTRICAL / MECHANICAL (geometry name, part number, units, height, loops,
 * PROP lines). One difference found and fixed: a data line that begins with "." (a hole of diameter ".5") was taken for a section keyword.
 * Still NOT checked against the specification text itself: arc sign convention, loop direction rule, bottom-side rotation, the date format
 * (the crate's samples use both MM/DD/YY and YYYY/MM/DD forms and we write the latter), and nothing was exchanged with another program (EC.4-HAND).
 * The layouts used:
 *
 *   .HEADER / BOARD_FILE 3.0 "source" date version / "board name" MM|THOU / .END_HEADER      (library: LIBRARY_FILE 3.0 "source" date version)
 *   .BOARD_OUTLINE owner / thickness / loop x y angle …        loop 0 = the outline, counter-clockwise; loops 1… = cut-outs, clockwise
 *       angle (degrees) is the arc swept from the previous point to this one: 0 a straight line, > 0 counter-clockwise, < 0 clockwise,
 *       360 a full circle whose centre is the previous point and whose rim passes through this point
 *   .DRILLED_HOLES / diameter x y PTH|NPTH BOARD|NOREFDES|PANEL|<reference> PIN|VIA|MTG|TOOL|OTHER owner
 *   .PLACE_KEEPOUT owner / TOP|BOTTOM|BOTH height / loop x y angle …      (height: the tallest part allowed; 0 = none)
 *   .ROUTE_KEEPOUT owner / TOP|BOTTOM|BOTH|INNER|ALL / loop x y angle …
 *   .VIA_KEEPOUT owner / loop x y angle …
 *   .PLACEMENT / "package" "part number" reference / x y mounting-offset rotation TOP|BOTTOM PLACED|UNPLACED|MCAD|ECAD
 *   .ELECTRICAL | .MECHANICAL / "package" "part number" MM|THOU height / loop x y angle …
 * owner is MCAD, ECAD or UNOWNED. Text with spaces is in double quotes.
 *
 * Writing: our board has straight outline edges only, so no arcs are written; round holes go out as drilled holes. A component's outline in the
 * library file is its courtyard rectangle and its height (a stand-in where the part has none, named in `notes`). Rotation is written as our
 * own counter-clockwise angle on both sides (the mirror rule for bottom-side parts is not checked against the specification).
 * Reading: arcs and circles are turned into short straight pieces (`segments` per full turn); cut-outs are kept on `board.cutouts` (the board
 * model has no cut-outs of its own yet); pin and via holes become plated holes (an IDF file carries no pads, nets or copper).
 */
import { Board, problem } from './board.js';
import { polyArea, bbox } from './geom.js';
import { partHeight } from './enclosure.js';
import { msg as say } from './messages.js';

const f = (v) => { const s = (+v).toFixed(6).replace(/\.?0+$/, ''); return s === '-0' || s === '' ? '0' : s; };
const q = (s) => '"' + String(s ?? '').replace(/"/g, "'") + '"';
const ccw = (p) => (polyArea(p) >= 0 ? p : p.slice().reverse());
const cw = (p) => (polyArea(p) <= 0 ? p : p.slice().reverse());
const loopLines = (label, pts) => [...pts, pts[0]].map((p) => label + ' ' + f(p[0]) + ' ' + f(p[1]) + ' 0');
const holeId = (h, i) => h.id || 'H' + (i + 1);

/** board → { emn, emp, notes: [{ code, vars }], problems }. opts: date ('2026/11/24.10:00:00' form; default fixed so output repeats), source, owner ('ECAD'). */
export function writeIdf(board, opts = {}) {
  const date = opts.date || '1970/01/01.00:00:00', src = q(opts.source || 'CadCraft lib-pcb'), owner = ['MCAD', 'ECAD', 'UNOWNED'].includes(opts.owner) ? opts.owner : 'ECAD', notes = [], problems = [];
  const o = ['.HEADER', 'BOARD_FILE 3.0 ' + src + ' ' + date + ' 1', q(board.name) + ' MM', '.END_HEADER', '.BOARD_OUTLINE ' + owner, f(board.thickness), ...loopLines(0, ccw(board.outline))];
  (board.cutouts || []).forEach((c, i) => o.push(...loopLines(i + 1, cw(c))));
  o.push('.END_BOARD_OUTLINE');
  const drills = board.drills();
  if (drills.length) {
    o.push('.DRILLED_HOLES');
    for (const h of drills) {
      if (h.kind === 'pad') o.push([f(h.drill), f(h.x), f(h.y), h.plated ? 'PTH' : 'NPTH', h.id.split('.')[0], 'PIN', 'ECAD'].join(' '));
      else if (h.kind === 'via') o.push([f(h.drill), f(h.x), f(h.y), 'PTH', 'BOARD', 'VIA', 'ECAD'].join(' '));
      else o.push([f(h.drill), f(h.x), f(h.y), h.plated ? 'PTH' : 'NPTH', 'BOARD', 'MTG', owner].join(' '));
    }
    o.push('.END_DRILLED_HOLES');
  }
  for (const k of board.keepouts || []) {
    const side = k.side === 'top' ? 'TOP' : k.side === 'bottom' ? 'BOTTOM' : 'BOTH';
    if (k.kind === 'place') o.push('.PLACE_KEEPOUT ' + owner, side + ' ' + f(k.height), ...loopLines(0, ccw(k.poly)), '.END_PLACE_KEEPOUT');
    else if (k.kind === 'route') o.push('.ROUTE_KEEPOUT ' + owner, side, ...loopLines(0, ccw(k.poly)), '.END_ROUTE_KEEPOUT');
    else { o.push('.VIA_KEEPOUT ' + owner, ...loopLines(0, ccw(k.poly)), '.END_VIA_KEEPOUT'); if (k.side !== 'both') notes.push({ code: 'via_side', vars: { id: k.id } }); }
  }
  const lib = new Map(), stand = [];
  if (board.parts.length) {
    o.push('.PLACEMENT');
    for (const p of board.parts) {
      const pkg = p.footprint || 'PACKAGE', pn = p.part || p.value || 'NOPART', key = pkg + '\u0000' + pn, { h, placeholder } = partHeight(p);
      if (placeholder) stand.push(p.ref);
      if (!lib.has(key)) lib.set(key, { pkg, pn, h, box: p.courtyard });
      else if (Math.abs(lib.get(key).h - h) > 1e-9) problems.push(problem('idf.height', say('boardlink.m.idf.parts_of_package_and_part', { ref: p.ref, pkg, pn }), { severity: 'warning', ref: p.ref }));
      o.push(q(pkg) + ' ' + q(pn) + ' ' + p.ref.replace(/\s/g, '_'), [f(p.x), f(p.y), '0', f(((p.rot % 360) + 360) % 360), p.side === 'bottom' ? 'BOTTOM' : 'TOP', 'PLACED'].join(' '));
    }
    o.push('.END_PLACEMENT');
  }
  if (stand.length) notes.push({ code: 'placeholder', vars: { n: stand.length, refs: stand.slice(0, 12).join(', ') } });
  const l = ['.HEADER', 'LIBRARY_FILE 3.0 ' + src + ' ' + date + ' 1', '.END_HEADER'];
  for (const c of lib.values()) { const [x0, y0, x1, y1] = c.box; l.push('.ELECTRICAL', q(c.pkg) + ' ' + q(c.pn) + ' MM ' + f(c.h), ...loopLines(0, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]), '.END_ELECTRICAL'); }
  return { emn: o.join('\n') + '\n', emp: l.join('\n') + '\n', notes, problems };
}

function tokens(line) { const out = []; const re = /"([^"]*)"|(\S+)/g; let m; while ((m = re.exec(line))) out.push(m[1] !== undefined ? m[1] : m[2]); return out; }
/** Text → [{ name, args, rows: [tokens] }] sections. */
function sections(text, problems) {
  const out = []; let cur = null;
  for (const raw of String(text || '').replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line.startsWith('#')) continue;
    if (/^\.END_/i.test(line)) { if (!cur || '.END_' + cur.name !== line.split(/\s+/)[0].toUpperCase()) problems.push(problem('idf.read.end', say('boardlink.m.idf.a_section_end_does_not', { line: line.slice(0, 40) }), { severity: 'warning' })); if (cur) out.push(cur); cur = null; continue; }
    if (/^\.[A-Za-z_]/.test(line)) { if (cur) { problems.push(problem('idf.read.unclosed', say('boardlink.m.idf.section_is_not_closed', { name: cur.name }), { severity: 'warning' })); out.push(cur); } const t = tokens(line); cur = { name: t[0].slice(1).toUpperCase(), args: t.slice(1), rows: [] }; continue; }
    if (cur) cur.rows.push(tokens(line));
  }
  if (cur) { problems.push(problem('idf.read.unclosed', say('boardlink.m.idf.section_is_not_closed', { name: cur.name }), { severity: 'warning' })); out.push(cur); }
  return out;
}
/** Loop records [label, x, y, angle] → { label: [[x, y] …] } with arcs and circles as straight pieces; circles also reported: { label: { c, r } }. */
function loops(rows, k, seg, problems) {
  const out = new Map(), circles = new Map(); let prev = null, prevLabel = null;
  for (const r of rows) {
    const label = +r[0], x = +r[1] * k, y = +r[2] * k, a = +r[3] || 0;
    if (![label, x, y].every(Number.isFinite)) { problems.push(problem('idf.read.point', say('boardlink.m.idf.an_outline_record_without_numbers'), { severity: 'warning' })); continue; }
    if (!out.has(label)) out.set(label, []);
    const L = out.get(label);
    if (prevLabel !== label) { L.push([x, y]); prev = [x, y]; prevLabel = label; continue; }
    if (Math.abs(a) >= 360 - 1e-9) { const rr = Math.hypot(x - prev[0], y - prev[1]), c = prev; L.length = 0; for (let i = 0; i < seg; i++) { const t = 2 * Math.PI * i / seg; L.push([c[0] + rr * Math.cos(t), c[1] + rr * Math.sin(t)]); } circles.set(label, { c, r: rr }); prev = [x, y]; continue; }
    if (a !== 0) {
      // centre from the chord and the swept angle: it lies (chord/2)/tan(a/2) to the left of the direction of travel (negative = to the right)
      const dx = x - prev[0], dy = y - prev[1], ch = Math.hypot(dx, dy), ar = a * Math.PI / 180;
      if (ch > 0) { const d = (ch / 2) / Math.tan(ar / 2), cx = (prev[0] + x) / 2 - dy / ch * d, cy = (prev[1] + y) / 2 + dx / ch * d, rr = Math.hypot(prev[0] - cx, prev[1] - cy), a0 = Math.atan2(prev[1] - cy, prev[0] - cx), n = Math.max(1, Math.ceil(Math.abs(a) / (360 / seg))); for (let i = 1; i < n; i++) L.push([cx + rr * Math.cos(a0 + ar * i / n), cy + rr * Math.sin(a0 + ar * i / n)]); }
    }
    L.push([x, y]); prev = [x, y];
  }
  for (const [label, L] of out) { if (L.length > 1 && Math.abs(L[0][0] - L[L.length - 1][0]) < 1e-9 && Math.abs(L[0][1] - L[L.length - 1][1]) < 1e-9) L.pop(); if (L.length < 3) { problems.push(problem('idf.read.loop', say('boardlink.m.idf.an_outline_loop_with_fewer'), { severity: 'warning' })); out.delete(label); } }
  return { loops: out, circles };
}

/** Library text → Map 'package\0part number' → { pkg, pn, height, box [x0, y0, x1, y1], outline, kind }. */
export function readIdfLibrary(emp, opts = {}) {
  const problems = [], seg = opts.segments || 32, out = new Map();
  for (const s of sections(emp, problems)) {
    if (s.name !== 'ELECTRICAL' && s.name !== 'MECHANICAL') continue;
    const h = s.rows[0] || [], k = /^THOU$/i.test(h[2] || '') ? 0.0254 : 1, L = loops(s.rows.slice(1).filter((r) => r[0] !== 'PROP'), k, seg, problems).loops.get(0);
    if (!L) { problems.push(problem('idf.read.component', say('boardlink.m.idf.component_has_no_outline_skipped', { h: (h[0] || '?') }), { severity: 'warning' })); continue; }
    out.set(h[0] + '\u0000' + h[1], { pkg: h[0], pn: h[1], height: (+h[3] || 0) * k, box: bbox(L), outline: L, kind: s.name.toLowerCase() });
  }
  return { parts: out, problems };
}

/** Board file (+ optional library file) → { board | null, problems, notes: [{ code, vars }], header }. opts.segments: pieces per full turn (32). */
export function readIdf(emn, emp = '', opts = {}) {
  const problems = [], notes = [], seg = opts.segments || 32, secs = sections(emn, problems);
  const head = secs.find((s) => s.name === 'HEADER');
  if (!head || !head.rows[0] || head.rows[0][0] !== 'BOARD_FILE') return { board: null, problems: [...problems, problem('idf.read.header', say('boardlink.m.idf.not_an_idf_board_file'))], notes, header: null };
  const version = head.rows[0][1], name = (head.rows[1] || [])[0] || 'board', k = /^THOU$/i.test((head.rows[1] || [])[1] || '') ? 0.0254 : 1;
  if (version !== '3.0') problems.push(problem('idf.read.version', say('boardlink.m.idf.the_file_says_idf_version', { version }), { severity: 'warning' }));
  const ol = secs.find((s) => s.name === 'BOARD_OUTLINE');
  if (!ol) return { board: null, problems: [...problems, problem('idf.read.outline', say('boardlink.m.idf.the_file_has_no_board'))], notes, header: { version, name } };
  const thickness = +(ol.rows[0] || [])[0] * k, lp = loops(ol.rows.slice(1), k, seg, problems), outer = lp.loops.get(0);
  if (!outer || !(thickness > 0)) return { board: null, problems: [...problems, problem('idf.read.outline', say('boardlink.m.idf.the_board_outline_or_its'))], notes, header: { version, name } };
  const board = new Board({ name: String(name).slice(0, 120), outline: ccw(outer), thickness }); board.cutouts = [];
  for (const [label, L] of lp.loops) { if (label === 0) continue; const c = lp.circles.get(label); if (c) board.addHole(c.c[0], c.c[1], 2 * c.r, false, 'cut' + label); else board.cutouts.push(cw(L)); }
  if (board.cutouts.length) notes.push({ code: 'cutouts', vars: { n: board.cutouts.length } });
  let hn = 0, pins = 0;
  for (const s of secs.filter((x) => x.name === 'DRILLED_HOLES')) for (const r of s.rows) {
    const d = +r[0] * k, x = +r[1] * k, y = +r[2] * k; if (!(d > 0) || !Number.isFinite(x) || !Number.isFinite(y)) { problems.push(problem('idf.read.hole', say('boardlink.m.idf.a_drilled_hole_without_numbers'), { severity: 'warning' })); continue; }
    const type = (r[5] || '').toUpperCase(); if (type === 'PIN' || type === 'VIA') pins++;
    board.addHole(x, y, d, (r[3] || '').toUpperCase() === 'PTH', type === 'PIN' ? 'pin' + (++hn) : type === 'VIA' ? 'via' + (++hn) : 'H' + (++hn));
  }
  if (pins) notes.push({ code: 'pins', vars: { n: pins } });
  let kn = 0;
  for (const s of secs) {
    if (!['PLACE_KEEPOUT', 'ROUTE_KEEPOUT', 'VIA_KEEPOUT'].includes(s.name)) continue;
    const kind = s.name === 'PLACE_KEEPOUT' ? 'place' : s.name === 'ROUTE_KEEPOUT' ? 'route' : 'via', hd = kind === 'via' ? [] : s.rows[0] || [], L = loops(kind === 'via' ? s.rows : s.rows.slice(1), k, seg, problems).loops.get(0);
    if (!L) continue;
    const sd = (hd[0] || 'BOTH').toUpperCase(); if (sd === 'INNER' || sd === 'ALL') notes.push({ code: 'layers', vars: { layers: sd } });
    board.addKeepout(kind, ccw(L), { side: sd === 'TOP' ? 'top' : sd === 'BOTTOM' ? 'bottom' : 'both', height: kind === 'place' ? (+hd[1] || 0) * k : 0, id: 'K' + (++kn) });
  }
  for (const other of ['OTHER_OUTLINE', 'ROUTE_OUTLINE', 'PLACE_OUTLINE', 'PLACE_REGION', 'NOTES']) { const n = secs.filter((s) => s.name === other).length; if (n) notes.push({ code: 'skipped', vars: { section: other, n } }); }
  const lib = emp ? readIdfLibrary(emp, opts) : { parts: new Map(), problems: [] }; problems.push(...lib.problems);
  let nolib = 0;
  for (const s of secs.filter((x) => x.name === 'PLACEMENT')) for (let i = 0; i + 1 < s.rows.length; i += 2) {
    const a = s.rows[i], b = s.rows[i + 1], ref = a[2], x = +b[0] * k, y = +b[1] * k;
    if (!ref || !Number.isFinite(x) || !Number.isFinite(y)) { problems.push(problem('idf.read.placement', say('boardlink.m.idf.a_placement_record_could_not'), { severity: 'warning' })); continue; }
    if (ref === 'NOREFDES' || ref === 'BOARD' || board.part(ref)) { problems.push(problem('idf.read.reference', say('boardlink.m.idf.placement_has_no_reference_of', { ref }), { severity: 'warning' })); continue; }
    const c = lib.parts.get(a[0] + '\u0000' + a[1]); if (!c) nolib++;
    board.addPart(ref, { name: a[0], pads: [], courtyard: c ? c.box : [-1, -1, 1, 1], silk: [] }, { x, y, rot: +b[3] || 0, side: (b[4] || '').toUpperCase() === 'BOTTOM' ? 'bottom' : 'top', part: a[1] === 'NOPART' ? '' : a[1], height: c ? c.height : 0 });
    if ((b[5] || '').toUpperCase() === 'UNPLACED') notes.push({ code: 'unplaced', vars: { ref } });
  }
  if (nolib) notes.push({ code: 'nolib', vars: { n: nolib } });
  return { board, problems, notes, header: { version, name, units: k === 1 ? 'MM' : 'THOU' } };
}
