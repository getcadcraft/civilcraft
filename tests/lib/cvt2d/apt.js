/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — file-format reader. */
/**
 * apt.js — APT source and CL data (cutter location) files (.apt, .cls, .cl, .ncl) drawn as the cutter path seen from above (XY plan, one layer per
 * Z level, rapids on their own layer). Written from the public description of the APT language and CL data: statements end at a line end ("$" continues a line,
 * "$$" starts a comment), FROM / GOTO / GODLTA with x, y, z (and i, j, k) or a point name or an inline (POINT / x, y, z), RAPID, FEDRAT, CUTTER, UNITS / INCHES | MM,
 * "name = POINT / x, y, z" definitions, and the 7-number CIRCLE record of CL data.
 * Drawn: every move whose end point is known from numbers or point names, with the Z level in the layer name.
 * Not processed (counted): APT's geometric motion (GO / TO / PAST / ON, GOFWD, GOLFT, GORGT, GOUP, GODOWN, TANTO), lines / circles / planes defined by
 * geometry, canned cycles, tool axis changes, post-processor words. A file that is mostly geometric motion therefore shows only its point-to-point moves.
 *   readApt(bytes) → { svg, notes, stats, empty }
 */
import { Canvas } from './svg.js';

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
export function readApt(bytes) {
  const text = new TextDecoder('utf-8').decode(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  if (!/\b(GOTO|FROM|PARTNO|GODLTA)\b/i.test(text.slice(0, 200000))) throw new Error('Not an APT / CL data file (no FROM, GOTO or PARTNO statement)');
  // lines → statements
  const stmts = []; let acc = '';
  for (let raw of text.split(/\r?\n/)) {
    raw = raw.replace(/\$\$.*$/, '');
    const cont = /\$\s*$/.test(raw); raw = raw.replace(/\$\s*$/, '');
    acc += (acc ? ' ' : '') + raw.trim();
    if (!cont) { if (acc.trim()) stmts.push(acc.trim()); acc = ''; }
  }
  if (acc.trim()) stmts.push(acc.trim());
  const pts = new Map(); let unit = 1, rapid = false, pos = null;
  const cv = new Canvas({ mm: 1 }), st = { moves: 0, rapids: 0, skipped: 0, points: 0 };
  const skippedWords = new Map();
  const resolve = (s) => {   // "x,y,z" | name | (POINT / x,y,z) | POINT / x, y, z → [x, y, z] or null
    s = s.trim().replace(/^\(|\)$/g, '').replace(/^POINT\s*\/\s*/i, '').trim();
    if (pts.has(s.toUpperCase())) return pts.get(s.toUpperCase());
    const n = s.split(/[,\s]+/).filter(Boolean).map(num);
    if (n.length >= 2 && n.every((v) => v !== null)) return [n[0], n[1], n[2] ?? (pos ? pos[2] : 0)];
    return null;
  };
  const move = (to) => {
    if (!to) return;
    if (pos && (Math.abs(to[0] - pos[0]) > 1e-9 || Math.abs(to[1] - pos[1]) > 1e-9)) {
      const z = to[2]; const layer = rapid ? 'Rapid' : 'Cut Z ' + (Math.round(z * 1000) / 1000);
      cv.poly(layer, [[pos[0] * unit, pos[1] * unit], [to[0] * unit, to[1] * unit]], { stroke: rapid ? '#cc0000' : '#0033cc' });
      st.moves++; if (rapid) st.rapids++;
    } else if (!pos) { /* first point: nothing to draw yet */ }
    pos = to;
  };
  for (const s of stmts) {
    let m;
    if ((m = /^([A-Za-z_][\w]*)\s*=\s*POINT\s*\/\s*(.+)$/i.exec(s))) { const v = m[2].split(',').map(num); if (v.length >= 2 && v.every((x) => x !== null)) { pts.set(m[1].toUpperCase(), [v[0], v[1], v[2] ?? 0]); st.points++; } continue; }
    if ((m = /^UNITS\s*\/\s*(\w+)/i.exec(s))) { unit = /^(INCH|IN)/i.test(m[1]) ? 25.4 : 1; continue; }
    if (/^RAPID\b/i.test(s)) { rapid = true; continue; }
    if ((m = /^FEDRAT\b/i.exec(s))) { rapid = false; continue; }
    if ((m = /^FROM\s*\/\s*(.+)$/i.exec(s))) { pos = resolve(m[1]) || pos; continue; }
    if ((m = /^GOTO\s*\/\s*(.+)$/i.exec(s))) { const v = resolve(m[1].split(/\)\s*,/)[0]); if (v) { move(v); if (rapid && !/FEDRAT/i.test(s)) { /* the RAPID word covers the next move only */ rapid = false; } } else { st.skipped++; skippedWords.set('GOTO (geometry)', (skippedWords.get('GOTO (geometry)') || 0) + 1); } continue; }
    if ((m = /^GODLTA\s*\/\s*(.+)$/i.exec(s))) { const d = m[1].split(',').map(num); if (pos && d.length >= 2 && d.every((v) => v !== null)) { move([pos[0] + d[0], pos[1] + d[1], pos[2] + (d[2] ?? 0)]); rapid = false; } continue; }
    if ((m = /^(GO|GOFWD|GOLFT|GORGT|GOUP|GODOWN|GOBACK)\b/i.exec(s))) { st.skipped++; skippedWords.set(m[1].toUpperCase(), (skippedWords.get(m[1].toUpperCase()) || 0) + 1); continue; }
    if ((m = /^CIRCLE\s*\/\s*(.+)$/i.exec(s)) && /^[-\d.\s,+eE]+$/.test(m[1])) { const v = m[1].split(',').map(num); if (v.length >= 7 && pos) { const [x, y, z, , , k, r] = v; const cx = x, cy = y; const rad = Math.abs(r); if (rad > 0) { const a0 = Math.atan2(pos[1] - cy, pos[0] - cx) * 180 / Math.PI; cv.arc('Cut Z ' + z, cx * unit, cy * unit, rad * unit, a0, a0 + 360, { stroke: '#0033cc' }); st.moves++; } } continue; }
  }
  const notes = [];
  notes.push(st.moves + ' moves drawn (' + st.rapids + ' rapid), seen from above; the Z level is in the layer name; ' + st.points + ' named points used.');
  if (st.skipped) notes.push('APT geometric motion not processed (' + [...skippedWords].map(([k, n]) => k + ' ' + n).join(', ') + ').');
  notes.push('Tool shape, feed rates, spindle and coolant words, canned cycles and tool-axis changes are not shown.');
  return { svg: cv.toSvg(), notes, stats: st, empty: cv.empty };
}
