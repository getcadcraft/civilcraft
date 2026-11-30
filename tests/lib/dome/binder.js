/* SPDX-License-Identifier: Apache-2.0 */
/**
 * binder.js — the dome's report as pages for the project report binder (0.12 DOME.7, hosts-finish). Host-free.
 *
 * The report binder is SuperCad Studio's (plugin `report-binder`, docs/SUPER-WORKFLOW-SPEC.md): it binds the documents filed in the project's Documentation folder, and a
 * calculation report reaches that folder through the window event `cc-calc-report` ({ name, markdown }), which Super's page files as a project document made by Engineer.
 * The dome files two documents the same way: a Markdown report (every figure of the CSV report: quantities, floors, the bar schedule, spraying, the forces under the
 * engineer notice, the checks) and a one-page PDF of the plan and section (vector lines and text, nothing rasterized). Both names say "calculation" so the binder's
 * guess puts them under Calculations. The event carries `filed`: Super's handler sets it, so the panel can say plainly when no binder was listening (any other app).
 *
 *   binderMarkdown(result, t, system) → string          the CSV report set as Markdown tables
 *   drawingPdf(result, words) → Uint8Array              plan and section on one page, scaled to fit A3 landscape
 *   fileToBinder(result, t, system, { words, win }) → { filed, names }
 */
import { reportCsv } from './report.js';
import { msg } from './words.js';
import { sheetEnts, extent } from './drawings.js';

/** One CSV text into rows of cells (the quoting report.js writes: doubled quotes inside quotes; a leading ' guards a formula-looking cell). */
export function csvRows(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

/** The report as Markdown: a line with one cell is a paragraph (the first is the title), runs of lines with several cells are tables. */
export function binderMarkdown(result, t = (k) => k, system = result.design.units) {
  const rows = csvRows(reportCsv(result, t, system)), out = [];
  let table = [], first = true;
  const flush = () => {
    if (!table.length) return;
    const w = Math.max(...table.map((r) => r.length)), pad = (r) => [...r, ...Array(w - r.length).fill('')].map((c) => esc(c.replace(/^'(?=[=+\-@])/, '')));
    out.push('| ' + pad(table[0]).join(' | ') + ' |', '|' + Array(w).fill(' --- ').join('|') + '|', ...table.slice(1).map((r) => '| ' + pad(r).join(' | ') + ' |'), '');
    table = [];
  };
  for (const r of rows) {
    const cells = r.filter((c, i) => i === 0 || c !== '' || r.slice(i).some((x) => x !== ''));
    if (cells.length === 0 || (cells.length === 1 && cells[0] === '')) { flush(); continue; }
    if (cells.length === 1) { flush(); out.push(first ? '# ' + esc(cells[0]) : esc(cells[0]), ''); first = false; continue; }
    if (first) { out.push('# ' + esc(cells[0]) + ' ' + esc(cells.slice(1).join(' ')), ''); first = false; continue; }
    table.push(cells);
  }
  flush();
  return out.join('\n');
}

// ---------------------------------------------------------------------------------------------------------------- the drawing as one PDF page
const INK = { 'DOME-SHELL': [0.1, 0.1, 0.1], 'DOME-SKIN': [0.79, 0.64, 0], 'DOME-BASE': [0.54, 0.56, 0.6], 'DOME-OPENING': [0.82, 0.29, 0.23], 'DOME-CLEAR': [0.18, 0.56, 0.85], 'DOME-TEXT': [0, 0, 0], 'DOME-DIMS': [0.18, 0.49, 0.18], 'DOME-FLOOR': [0.54, 0.31, 0.75] };
const f = (v) => (Math.round(v * 100) / 100).toString();
const pdfText = (s) => '(' + String(s).replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, (c) => { const n = c.charCodeAt(0); return n >= 0xa0 && n <= 0xff ? '\\' + n.toString(8).padStart(3, '0') : '?'; }) + ')';

/** Plan and section as one A3-landscape page: vector lines, the layer's pen colour, Helvetica text. The scale is the one that fits; it is printed in the corner. */
export function drawingPdf(result, words = {}, title = '') {
  const ents = sheetEnts(result, words), [x0, y0, x1, y1] = extent(ents);
  const PW = 1190.55, PH = 841.89, M = 40;   // A3 landscape in points
  const k = Math.min((PW - 2 * M) / Math.max(x1 - x0, 1), (PH - 2 * M - 30) / Math.max(y1 - y0, 1));
  const X = (x) => M + (x - x0) * k, Y = (y) => M + 30 + (y - y0) * k;
  const out = ['0.6 w 1 J 1 j'];
  const pen = (layer) => { const c = INK[layer] || [0, 0, 0]; out.push(c.map(f).join(' ') + ' RG ' + c.map(f).join(' ') + ' rg'); };
  const poly = (pts, closed) => { out.push(f(X(pts[0][0])) + ' ' + f(Y(pts[0][1])) + ' m'); for (let i = 1; i < pts.length; i++) out.push(f(X(pts[i][0])) + ' ' + f(Y(pts[i][1])) + ' l'); out.push(closed ? 's' : 'S'); };
  const arcPts = (c, r, a0, a1) => { const n = Math.max(8, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 36))); return [...Array(n + 1)].map((_, i) => { const a = a0 + (a1 - a0) * i / n; return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]; }); };
  // i18n-ignore: PDF content-stream operator
  const text = (s, x, y, h, ha) => { const size = Math.max(5, Math.min(14, h * k)), w = String(s).length * size * 0.5, dx = ha === 'left' ? 0 : ha === 'right' ? -w : -w / 2; out.push('BT /F1 ' + f(size) + ' Tf ' + f(X(x) + dx) + ' ' + f(Y(y) - size * 0.35) + ' Td ' + pdfText(s) + ' Tj ET'); };
  for (const e of ents) {
    pen(e.layer);
    if (e.type === 'line') poly([e.a, e.b], false);
    else if (e.type === 'poly') poly(e.pts, !!e.closed);
    else if (e.type === 'circle') poly(arcPts(e.c, e.r, 0, 2 * Math.PI).slice(0, -1), true);
    else if (e.type === 'arc') { const a1 = e.a1 > e.a0 ? e.a1 : e.a1 + 2 * Math.PI; poly(arcPts(e.c, e.r, e.a0, a1), false); }
    else if (e.type === 'text') text(e.s, e.at[0], e.at[1], e.h, e.ha);
    else if (e.type === 'dim') {   // a linear dimension: the line at `loc`, two ticks, the length at its middle
      const horiz = !e.rot, a = horiz ? [e.p1[0], e.loc[1]] : [e.loc[0], e.p1[1]], b = horiz ? [e.p2[0], e.loc[1]] : [e.loc[0], e.p2[1]];
      poly([e.p1, a], false); poly([e.p2, b], false); poly([a, b], false);
      const len = Math.hypot(e.p2[0] - e.p1[0], e.p2[1] - e.p1[1]);
      text(result.design.units === 'imperial' ? (len / 304.8).toFixed(2) + ' ft' : (len / 1000).toFixed(2) + ' m', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 60, 130, 'center');
    }
  }
  // i18n-ignore: PDF content-stream operator
  out.push('0 0 0 rg BT /F1 11 Tf ' + f(M) + ' ' + f(PH - M) + ' Td ' + pdfText(title || result.design.name || '') + ' Tj ET');
  const body = out.join('\n'), objs = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + f(PW) + ' ' + f(PH) + '] /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Length ' + body.length + ' >>\nstream\n' + body + '\nendstream'];
  let pdf = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(pdf.length); pdf += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const xref = pdf.length;
  pdf += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  return Uint8Array.from(pdf, (c) => c.charCodeAt(0) & 255);
}

/** File the report and the drawing with the project's report binder. Nobody listening (any app but SuperCad Studio with a project) = nothing filed, said so. */
export function fileToBinder(result, t = (k) => k, system = result.design.units, { words = {}, win = typeof window !== 'undefined' ? window : null } = {}) {
  if (!win || typeof win.dispatchEvent !== 'function' || typeof CustomEvent === 'undefined') return { filed: 0, names: [] };
  const base = String(result.design.name || 'Dome').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Dome', names = [];
  const send = (detail) => { const d = { ...detail, filed: false }; win.dispatchEvent(new CustomEvent('cc-calc-report', { detail: d })); if (d.filed) names.push(d.name); };
  send({ name: msg('dome.lib.binder.report', { name: base }), markdown: binderMarkdown(result, t, system) });
  send({ name: msg('dome.lib.binder.drawings', { name: base }), bytes: drawingPdf(result, words, base), markdown: '' });
  return { filed: names.length, names };
}
