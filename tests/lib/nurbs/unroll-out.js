/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-nurbs is a standalone library; the files it writes carry layer names and marks, not words of an app. */
/**
 * unroll-out.js — cc-nurbs (0.14 MW.285): the flat piece of Unroll (report.unroll.geometry) as files at 1:1 in the document unit:
 * DXF (R12 text; layers CUT, FOLD, MARK), SVG (the unit stated in the file) and a tiled PDF (the sheet size and the overlap of the
 * pages, a cross at each corner of the trim box, the page label and a 100-unit check ruler). DOM-free; ASCII only.
 *
 *   a net of a whole body (net.js, geometry.net = true) has its own lines: cut [{ pts, closed }], fold (mountain), valley, bend and
 *   texts [{ at, h, text }]; the layers VALLEY, BEND are written only when there is something on them, numbers go on MARK
 *   flatItems(geometry) → { cut: [[[x, y]…] closed loops], fold: [[[x, y], [x, y]]], mark: [[[x, y]…]] }
 *   toDxf(geometry, { unit = 'mm' }) → text · toSvg(geometry, { unit = 'mm' }) → text
 *   toPdfTiled(geometry, { unit = 'mm', paper = 'A4', overlap = 10 }) → { text, pages, cols, rows, paper }
 *   PAPERS: { A3: [297, 420], A4: [210, 297], A5, A6, A7, Letter: [215.9, 279.4] } (mm, portrait)
 */
export const PAPERS = { A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148], A7: [74, 105], Letter: [215.9, 279.4] };
const MM = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
const INSUNITS = { mm: 4, cm: 5, m: 6, in: 1, ft: 2 };
const f = (x) => (Math.abs(x) < 1e-12 ? '0' : String(+x.toFixed(6)));

export function flatItems(g) {
  if (g.net) return { cut: g.cut.filter((l) => l.pts.length > 1), fold: g.fold, valley: g.valley, bend: g.bend, mark: [], texts: g.texts };
  const cut = [g.outline, ...(g.holes || [])].filter((l) => l && l.length > 2);
  return { cut: cut.map((pts) => ({ pts, closed: true })), fold: g.rulings || [], valley: [], bend: [], mark: (g.curves || []).filter((l) => l && l.length > 1), texts: [] };
}

export function toDxf(g, { unit = 'mm' } = {}) {
  const it = flatItems(g), o = [];
  const w = (code, v) => o.push(String(code), String(v));
  w(0, 'SECTION'); w(2, 'HEADER'); w(9, '$ACADVER'); w(1, 'AC1009'); w(9, '$INSUNITS'); w(70, INSUNITS[unit] ?? 0); w(0, 'ENDSEC');
  const layers = [['CUT', 7], ['FOLD', 5], ['MARK', 8], ...(it.valley.length ? [['VALLEY', 1]] : []), ...(it.bend.length ? [['BEND', 9]] : [])];
  w(0, 'SECTION'); w(2, 'TABLES'); w(0, 'TABLE'); w(2, 'LAYER'); w(70, layers.length);
  for (const [n, c] of layers) { w(0, 'LAYER'); w(2, n); w(70, 0); w(62, c); w(6, 'CONTINUOUS'); }
  w(0, 'ENDTAB'); w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'ENTITIES');
  const poly = (layer, pts, closed) => {
    w(0, 'POLYLINE'); w(8, layer); w(66, 1); w(70, closed ? 1 : 0);
    for (const p of closed && pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1] ? pts.slice(0, -1) : pts) { w(0, 'VERTEX'); w(8, layer); w(10, f(p[0])); w(20, f(p[1])); w(30, 0); }
    w(0, 'SEQEND'); w(8, layer);
  };
  for (const l of it.cut) poly('CUT', l.pts, l.closed);
  for (const [layer, list] of [['FOLD', it.fold], ['VALLEY', it.valley], ['BEND', it.bend]]) for (const s of list) { w(0, 'LINE'); w(8, layer); w(10, f(s[0][0])); w(20, f(s[0][1])); w(30, 0); w(11, f(s[1][0])); w(21, f(s[1][1])); w(31, 0); }
  for (const t of it.texts) { w(0, 'TEXT'); w(8, 'MARK'); w(10, f(t.at[0])); w(20, f(t.at[1])); w(30, 0); w(40, f(t.h)); w(1, t.text); w(72, 1); w(73, 2); w(11, f(t.at[0])); w(21, f(t.at[1])); w(31, 0); }
  for (const l of it.mark) poly('MARK', l, false);
  w(0, 'ENDSEC'); w(0, 'EOF');
  return o.join('\n') + '\n';
}

export function toSvg(g, { unit = 'mm' } = {}) {
  const it = flatItems(g), pad = 1;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of [...it.cut.map((c) => c.pts), ...it.mark, ...it.fold, ...it.valley, ...it.bend]) for (const p of l) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  if (!(x1 >= x0)) { x0 = y0 = 0; x1 = y1 = 1; }
  const W = x1 - x0 + 2 * pad, H = y1 - y0 + 2 * pad, X = (x) => f(x - x0 + pad), Y = (y) => f(y1 - y + pad);   // y up in the model, down on the page
  const path = (l, closed) => 'M' + l.map((p) => X(p[0]) + ' ' + Y(p[1])).join(' L') + (closed ? ' Z' : '');
  const out = ['<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(W)}${unit}" height="${f(H)}${unit}" viewBox="0 0 ${f(W)} ${f(H)}" data-unit="${unit}">`,
    `<desc>Flat piece at 1:1. One drawing unit is 1 ${unit}.</desc>`,
    '<g id="CUT" fill="none" stroke="#000000" stroke-width="0.25">', ...it.cut.map((l) => `<path d="${path(l.pts, l.closed)}"/>`), '</g>',
    '<g id="FOLD" fill="none" stroke="#0057b8" stroke-width="0.2" stroke-dasharray="3 1.5">', ...it.fold.map((s) => `<path d="${path(s, false)}"/>`), '</g>',
    ...(it.valley.length ? ['<g id="VALLEY" fill="none" stroke="#c0392b" stroke-width="0.2" stroke-dasharray="4 1 1 1">', ...it.valley.map((s) => `<path d="${path(s, false)}"/>`), '</g>'] : []),
    ...(it.bend.length ? ['<g id="BEND" fill="none" stroke="#9a9a9a" stroke-width="0.12">', ...it.bend.map((s) => `<path d="${path(s, false)}"/>`), '</g>'] : []),
    '<g id="MARK" fill="none" stroke="#808080" stroke-width="0.2">', ...it.mark.map((l) => `<path d="${path(l, false)}"/>`),
    ...it.texts.map((t) => `<text x="${X(t.at[0])}" y="${Y(t.at[1])}" font-family="sans-serif" font-size="${f(t.h)}" fill="#404040" stroke="none" text-anchor="middle" dominant-baseline="central">${String(t.text).replace(/[<&>]/g, '')}</text>`), '</g>', '</svg>'];
  return out.join('\n') + '\n';
}

/** Pages in reading order; the sheet is turned when that needs fewer. A page is dropped when nothing is drawn on it. */
export function toPdfTiled(g, { unit = 'mm', paper = 'A4', overlap = 10, margin = 10 } = {}) {
  const k = MM[unit] || 1, it = flatItems(g), segs = [];
  const sc = (p) => [p[0] * k, p[1] * k];
  for (const l of [...it.cut.map((a) => [a.pts, a.closed, 'cut']), ...it.fold.map((a) => [a, false, 'fold']), ...it.valley.map((a) => [a, false, 'valley']), ...it.bend.map((a) => [a, false, 'bend']), ...it.mark.map((a) => [a, false, 'mark'])]) {
    const pts = l[0].map(sc), n = pts.length - (l[1] ? 0 : 1);
    for (let i = 0; i < n; i++) segs.push([pts[i], pts[(i + 1) % pts.length], l[2]]);
  }
  let x1 = 0, y1 = 0;
  for (const s of segs) for (const p of s.slice(0, 2)) { x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const base = Array.isArray(paper) ? paper : PAPERS[paper] || PAPERS.A4;
  if (Array.isArray(paper)) paper = paper[0] + 'x' + paper[1];
  const plan = (W, H) => {
    const pw = W - 2 * margin, ph = H - 2 * margin, ov = Math.min(overlap, Math.min(pw, ph) / 2), sx = pw - ov, sy = ph - ov;
    return { W, H, pw, ph, ov, cols: x1 <= pw + 1e-9 ? 1 : Math.ceil((x1 - ov) / sx - 1e-9), rows: y1 <= ph + 1e-9 ? 1 : Math.ceil((y1 - ov) / sy - 1e-9), sx, sy };
  };
  const a = plan(base[0], base[1]), b = plan(base[1], base[0]), P = a.cols * a.rows <= b.cols * b.rows ? a : b;
  const letter = (r) => { let s = ''; for (let n = r; n >= 0; n = Math.floor(n / 26) - 1) s = String.fromCharCode(65 + (n % 26)) + s; return s; };
  const pt = 72 / 25.4, pages = [];
  for (let r = 0; r < P.rows; r++) for (let c = 0; c < P.cols; c++) {
    const bx0 = c * P.sx, by0 = r * P.sy, bx1 = bx0 + P.pw, by1 = by0 + P.ph;   // the trim box in piece coordinates (lower left origin; row A is the top row)
    const ry = (P.rows - 1 - r) * P.sy;   // row letters run down the page: the piece's top is row A
    const box = { x0: bx0, y0: ry, x1: bx0 + P.pw, y1: ry + P.ph };
    void by0; void by1; void bx1;
    const mine = segs.filter((s) => {   // does the segment meet the box?
      const lo = (v, w) => Math.min(v, w), hi = (v, w) => Math.max(v, w);
      return hi(s[0][0], s[1][0]) >= box.x0 - 1e-9 && lo(s[0][0], s[1][0]) <= box.x1 + 1e-9 && hi(s[0][1], s[1][1]) >= box.y0 - 1e-9 && lo(s[0][1], s[1][1]) <= box.y1 + 1e-9;
    });
    if (!mine.length) continue;
    const X = (x) => f((margin + x - box.x0) * pt), Y = (y) => f((margin + y - box.y0) * pt);
    const o = [];
    o.push(`q ${f(margin * pt)} ${f(margin * pt)} ${f(P.pw * pt)} ${f(P.ph * pt)} re W n`);
    for (const [style, col, dash] of [['cut', '0 0 0 RG 0.7 w', '[] 0 d'], ['fold', '0 0.34 0.72 RG 0.5 w', '[6 3] 0 d'], ['valley', '0.75 0.22 0.17 RG 0.5 w', '[8 2 2 2] 0 d'], ['bend', '0.6 0.6 0.6 RG 0.3 w', '[] 0 d'], ['mark', '0.5 0.5 0.5 RG 0.5 w', '[] 0 d']]) {
      o.push(col, dash);
      for (const s of mine.filter((m) => m[2] === style)) o.push(`${X(s[0][0])} ${Y(s[0][1])} m ${X(s[1][0])} ${Y(s[1][1])} l S`);
    }
    for (const t of it.texts) {
      const x = t.at[0] * k, y = t.at[1] * k, size = t.h * k * pt;
      if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) continue;
      o.push(`BT /F1 ${f(size)} Tf 0.25 g ${f((margin + x - box.x0) * pt - size * 0.28 * String(t.text).length)} ${f((margin + y - box.y0) * pt - size * 0.35)} Td (${String(t.text).replace(/[()\\]/g, '')}) Tj ET 0 g`);
    }
    o.push('Q', '0 0 0 RG 0.5 w [] 0 d');
    const cross = (cx, cy) => { const L = 5 * pt; o.push(`${f(cx - L)} ${f(cy)} m ${f(cx + L)} ${f(cy)} l S ${f(cx)} ${f(cy - L)} m ${f(cx)} ${f(cy + L)} l S`); };
    for (const [cx, cy] of [[margin, margin], [margin + P.pw, margin], [margin, margin + P.ph], [margin + P.pw, margin + P.ph]]) cross(cx * pt, cy * pt);
    const label = `${letter(r)}${c + 1} - page ${pages.length + 1} - ${P.cols} x ${P.rows} - 1:1 ${paper} - overlap ${P.ov}`;
    o.push(`BT /F1 7 Tf ${f(margin * pt)} ${f((P.H - margin / 2) * pt - 2)} Td (${label}) Tj ET`);
    o.push(`${f(margin * pt)} ${f(margin * pt / 2)} m ${f((margin + 100) * pt)} ${f(margin * pt / 2)} l S BT /F1 6 Tf ${f((margin + 102) * pt)} ${f(margin * pt / 2 - 2)} Td (100 mm) Tj ET`);
    pages.push({ content: o.join('\n'), c, r });
  }
  // the file: catalog 1, pages 2, font 3, then a page and a content stream for each page
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', null, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  const kids = [];
  pages.forEach((pg, i) => {
    const pid = 4 + i * 2, cid = pid + 1;
    kids.push(pid + ' 0 R');
    objs[pid - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(P.W * pt)} ${f(P.H * pt)}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${cid} 0 R >>`;
    objs[cid - 1] = `<< /Length ${pg.content.length} >>\nstream\n${pg.content}\nendstream`;
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let text = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((body, i) => { offs.push(text.length); text += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = text.length;
  text += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((x) => String(x).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { text, pages: pages.length, cols: P.cols, rows: P.rows, paper: `${paper}${P.W > base[0] ? ' (landscape)' : ''}` };
}
