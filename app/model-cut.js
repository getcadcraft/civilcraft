/* SPDX-License-Identifier: Apache-2.0 */
/**
 * model-cut.js — what a section line cuts through, beyond the two ground lines (0.12, suggestion #2116): terrain template
 * layers (topsoil and the like), pipes, structures, feature lines, alignments, pad edges, daylight lines, parcel lines and
 * building masses. No DOM; the Node test drives it (bin/test-civilcraft-modelcut.mjs).
 *
 * Words: o = distance along the section line from its first point (a free section), or the offset from the alignment (a
 * cross section: left negative). A RUN is a stretch of a surface along the line, [{ o, z }].
 *
 *   templateBands(runs, spans, layers) → [{ k, name, material, kind, top, bottom, t, polys: [[{ o, z }]] }]
 *       a terrain template's layers (templates.js terrainLayers / terrainQuantities rows: top and bottom measured straight up
 *       from the surface) across the stretches `spans` ([[o0, o1]]) of the surface `runs`: each poly runs along the layer's
 *       top and back along its bottom
 *   bandSegments(bands, tag) → [{ side: '', code, k, name, tt: true, a: { o, z }, b: { o, z } }]   the same as section layer lines
 *       (sections.js `layers`: what the cross-section view and the section sheets draw): every layer's top, bottom and ends
 *   sectionBands(project, sec, eg, fg) → [{ id, name, surface, bands }]   every terrain template across one cross section
 *       (sec = sections.js section: a, b, left, right)
 *   lineCrossings(line, pts, closed) → [{ o, i, u, x, y }]   where the section line crosses a polyline (i = its segment, u = how
 *       far along that segment)
 *   modelCut(project, line) → platform.js freeSection's result + { bands: [{ id, name, surface, bands }], elements: [{ n, kind,
 *       name, o, z (null = no elevation of its own), … }] }; kinds: 'pipe' (z = invert, dia in project units, crown), 'structure'
 *       (z = rim, z0 = sump, w = its width), 'feature', 'alignment' (sta), 'pad', 'daylight', 'parcel', 'mass' (o..o1, z0 = its
 *       lowest point, z = its top, floors)
 *   modelCutSvg(sec, { t, units, vexag, elements = true }) → SVG text (platform.js freeSectionSvg + the model elements)
 *   modelCutCsv(sec, { units, t }) → CSV (CRLF): the free section's table, then the layers and the elements
 */

import { cutSection, locateOn, lineLength } from './terrain-section.js';
import { freeSection, freeSectionSvg, freeSectionCsv, polylineSpans } from './platform.js';
import { surfaceSection, regionSpans, clipRuns } from './sections.js';
import { regionSpans as regionSpansOf } from './terrain-regions.js';   // 0.13 FX.779
import { flatten as flattenFeature } from './featureline.js';
import { measureMass, massHeight } from './massing.js';
import { DIA_UNIT } from './pipes.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const f2 = (v) => (fin(v) ? (Math.round(v * 100) / 100).toString() : '');
export const BAND_COLORS = ['#7a5a2e', '#9a9a9a', '#c2a35c', '#5a5a5a', '#a0704a', '#7f8c6b'];

export function templateBands(runs, spans, layers) {
  const parts = clipRuns(runs.filter((r) => r.length >= 2), spans);
  return (layers || []).map((L) => ({ k: L.k, name: L.name, material: L.material, kind: L.kind, top: L.top, bottom: L.bottom, t: L.t,
    polys: parts.filter((r) => r.length >= 2).map((r) => [...r.map((p) => ({ o: p.o, z: p.z + L.top })), ...r.slice().reverse().map((p) => ({ o: p.o, z: p.z + L.bottom }))]) }));
}

export function bandSegments(bands, tag = '') {
  const out = [];
  for (const B of bands) for (const poly of B.polys) poly.forEach((q, i) => { const r = poly[(i + 1) % poly.length]; out.push({ side: '', code: 'TT' + (tag ? ':' + tag : ''), k: B.k, name: B.name, tt: true, a: { o: q.o, z: q.z }, b: { o: r.o, z: r.z } }); });
  return out;
}

export function sectionBands(project, sec, eg, fg) {
  const out = [];
  for (const r of project.terrainResults()) {
    if (!r.q?.ok) continue;
    const surf = project.ttSurface(r, eg, fg), shape = project.ttRegion(r);   // FX.845: a whole terrain's own surface too   // 0.13 FX.779: several shapes
    if (!surf || shape === undefined) continue;
    const runs = surfaceSection(surf, sec.a, sec.b, -sec.left, sec.right);
    const spans = shape ? regionSpansOf(shape, [[-sec.left, sec.right]], (polys) => regionSpans(sec, polys)) : [[-sec.left, sec.right]];
    const bands = templateBands(runs, spans, r.q.layers);
    if (bands.some((b) => b.polys.length)) out.push({ id: r.id, name: r.name, surface: r.surface, bands, strips: project.ttStrips ? project.ttStrips(r) : false });   // strips (2026-12-09, #2593): the layers lie under the existing ground
  }
  return out;
}

export function lineCrossings(line, pts, closed = false) {
  const out = [], P = closed && pts.length > 2 ? [...pts, pts[0]] : pts;
  let acc = 0;
  for (let k = 1; k < line.length; k++) {
    const a = line[k - 1], b = line[k], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
    if (!(L > 0)) continue;
    for (let i = 1; i < P.length; i++) {
      const c = P[i - 1], d = P[i], ex = d.x - c.x, ey = d.y - c.y, den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-14) continue;
      const s = ((c.x - a.x) * ey - (c.y - a.y) * ex) / den, u = ((c.x - a.x) * dy - (c.y - a.y) * dx) / den;
      if (s < -1e-12 || s > 1 + 1e-12 || u < 0 || u >= 1) continue;   // u in [0, 1): a vertex of the polyline counts once
      out.push({ o: acc + L * Math.max(0, Math.min(1, s)), i: i - 1, u, x: c.x + ex * u, y: c.y + ey * u });
    }
    acc += L;
  }
  return out.sort((m, n) => m.o - n.o);
}

const zOn = (runs, o) => { for (const r of runs) { if (!r.length || o < r[0].o - 1e-9 || o > r[r.length - 1].o + 1e-9) continue; for (let i = 1; i < r.length; i++) if (o <= r[i].o + 1e-9) { const w = r[i].o - r[i - 1].o; return w > 0 ? r[i - 1].z + ((r[i].z - r[i - 1].z) * (o - r[i - 1].o)) / w : r[i].z; } return r[0].z; } return null; };

export function modelCut(project, line) {
  const s = project.state, eg = project.eg().surface, g = project.graded(), fg = g.surface || null;
  const sec = freeSection(eg, fg, line, { regions: fg ? g.regions.filter(Boolean) : null });
  const length = sec.length, els = [];
  const top = (o) => { const d = zOn(sec.design, o); return d !== null ? d : zOn(sec.ground, o); };
  // terrain templates
  const bands = [];
  let fgRuns = null;
  for (const r of project.terrainResults()) {
    if (!r.q?.ok) continue;
    const shape = project.ttRegion(r);
    if (shape === undefined) continue;
    const useFg = r.surface === 'fg' && fg && !r.terrain;
    if (useFg && !fgRuns) fgRuns = cutSection(fg, line, { origin: 0 }).runs.map((run) => run.map((p) => ({ o: p.o, z: p.z })));
    const own = r.terrain ? project.ttSurface(r) : null;   // 0.13 FX.845: a whole terrain's own surface
    const b = templateBands(own ? cutSection(own, line, { origin: 0 }).runs.map((run) => run.map((p) => ({ o: p.o, z: p.z }))) : useFg ? fgRuns : sec.ground, shape ? regionSpansOf(shape, [[0, length]], (polys) => polylineSpans(line, polys)) : [[0, length]], r.q.layers);
    if (b.some((x) => x.polys.length)) bands.push({ id: r.id, name: r.name, surface: useFg ? 'fg' : 'eg', bands: b });
  }
  // pipes and structures
  const net = s.network;
  if (net) {
    const per = DIA_UNIT[s.units === 'm' ? 'm' : 'ft'].perUnit, chk = project.networkCheck(), byId = new Map(net.structures.map((x) => [x.id, x]));
    for (const p of net.pipes || []) {
      const A = byId.get(p.from), B = byId.get(p.to);
      if (!A || !B) continue;
      for (const c of lineCrossings(line, [A, B])) {
        const inv = fin(p.invUp) && fin(p.invDn) ? p.invUp + (p.invDn - p.invUp) * c.u : null, dia = (Number(p.dia) || 0) / per;
        els.push({ kind: 'pipe', id: p.id, name: p.name || p.id, o: c.o, z: inv, dia, crown: inv === null ? null : inv + dia, size: p.dia });
      }
    }
    for (const st of net.structures || []) {
      if (!fin(st.x) || !fin(st.y)) continue;
      const w = (Number(st.dia) || 0) / per, at = locateOn(line, st);
      if (!at || Math.abs(at.off) > Math.max(w / 2, 1e-6)) continue;
      const info = chk?.structs?.get(st.id);
      els.push({ kind: 'structure', id: st.id, name: st.name || st.id, o: at.d, z: fin(info?.rim) ? info.rim : null, z0: fin(info?.sump) ? info.sump : null, w });
    }
  }
  // lines that cross
  for (const f of s.features || []) {
    const pts = flattenFeature(f);
    for (const c of lineCrossings(line, pts, f.closed && !(pts.length > 2 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 1e-9))) {
      const P = [pts[c.i], pts[(c.i + 1) % pts.length]];
      els.push({ kind: 'feature', id: f.id, name: f.name, o: c.o, z: fin(P[0]?.z) && fin(P[1]?.z) ? P[0].z + (P[1].z - P[0].z) * c.u : null });
    }
  }
  for (const a of s.alignments || []) {
    const al = project.alignment(a);
    if (!al?.ok) continue;
    const pl = al.polyline(Math.max(al.length / 400, 0.5)), prof = (a.pvis || []).length >= 2 ? project.designProfile(a) : null;
    for (const c of lineCrossings(line, pl)) {
      const sta = fin(pl[c.i].sta) && fin(pl[c.i + 1].sta) ? pl[c.i].sta + (pl[c.i + 1].sta - pl[c.i].sta) * c.u : null;
      const z = prof?.ok && sta !== null ? prof.elevationAt(sta) : null;
      els.push({ kind: 'alignment', id: a.id, name: a.name, o: c.o, z: fin(z) ? z : null, sta });
    }
  }
  for (const p of s.pads || []) {
    if ((p.pts || []).length < 3) continue;
    const cz = (q) => (fin(q.z) ? q.z : Number(p.z));
    for (const c of lineCrossings(line, p.pts, true)) { const q0 = p.pts[c.i], q1 = p.pts[(c.i + 1) % p.pts.length]; els.push({ kind: 'pad', id: p.id, name: p.name, o: c.o, z: cz(q0) + (cz(q1) - cz(q0)) * c.u }); }
  }
  for (const it of g.items || []) {
    if (!it.daylight?.length || !it.region) continue;
    for (const run of it.shown?.daylight || [[...it.daylight, it.daylight[0]]]) for (const c of lineCrossings(line, run)) { const q0 = run[c.i], q1 = run[c.i + 1]; els.push({ kind: 'daylight', id: it.id, name: it.name, o: c.o, z: fin(q0.z) && fin(q1.z) ? q0.z + (q1.z - q0.z) * c.u : null }); }
  }
  for (const pc of s.parcels || []) for (const c of lineCrossings(line, pc.pts || [], true)) els.push({ kind: 'parcel', id: pc.id, name: pc.name, o: c.o, z: null });
  for (const m of s.masses || []) {
    if ((m.pts || []).length < 3) continue;
    const spans = polylineSpans(line, [m.pts]);
    if (!spans.length) continue;
    const sf = (m.ground === 'fg' && fg) || eg, me = measureMass(m, sf ? (x, y) => { const z = sf.elevationAt(x, y, 1e-6); return fin(z) ? z : null; } : null);
    for (const [o0, o1] of spans) els.push({ kind: 'mass', id: m.id, name: m.name, o: o0, o1, z0: me.zBottom, zFloor: me.z0, z: me.z0 + massHeight(m), floors: m.floors });
  }
  els.sort((a, b) => a.o - b.o || a.kind.localeCompare(b.kind));
  els.forEach((e, i) => { e.n = i + 1; e.zd = e.z !== null && e.z !== undefined ? e.z : top(e.o); });
  return { ...sec, bands, elements: els };
}

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const MARK = { feature: '#17703a', alignment: '#b3122e', pad: '#1e48c8', daylight: '#9a1f86', parcel: '#6b6b6b' };

export function modelCutSvg(sec, { t = (k) => k, units = 'ft', vexag = 0, elements = true } = {}) {
  if (!elements) return freeSectionSvg(sec, { t, units, vexag });
  const also = [];
  for (const T of sec.bands || []) for (const B of T.bands) for (const poly of B.polys) also.push(...poly);
  for (const e of sec.elements || []) {
    if (e.kind === 'pipe' && e.z !== null) also.push({ o: e.o, z: e.z }, { o: e.o, z: e.crown });
    else if (e.kind === 'structure') { if (e.z !== null) also.push({ o: e.o, z: e.z }); if (e.z0 !== null) also.push({ o: e.o, z: e.z0 }); }
    else if (e.kind === 'mass') also.push({ o: e.o, z: e.z0 }, { o: e.o1, z: e.z });
    else if (e.z !== null && e.z !== undefined) also.push({ o: e.o, z: e.z });
  }
  const extra = ({ X, Y, kx, ky }) => {
    const out = [];
    let ci = 0;
    for (const T of sec.bands || []) for (const B of T.bands) {
      const col = BAND_COLORS[ci++ % BAND_COLORS.length];
      for (const poly of B.polys) out.push(`<path d="${poly.map((p, i) => (i ? 'L' : 'M') + X(p.o).toFixed(1) + ' ' + Y(p.z).toFixed(1)).join('')}Z" fill="${col}" fill-opacity="0.6" stroke="${col}" stroke-width="0.8" data-cut="band" data-band="${esc(T.id)}"><title>${esc(T.name + ': ' + (B.name || B.kind || ''))}</title></path>`);
    }
    const num = (e, x, y) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="10" text-anchor="middle" fill="#222" data-cut-n="${e.n}">${e.n}</text>`;
    for (const e of sec.elements || []) {
      const x = X(e.o), title = `<title>${esc(e.n + '. ' + e.name)}</title>`;
      if (e.kind === 'mass') {
        const y1 = Y(e.z), y0 = Y(e.z0), x1 = X(e.o1);
        out.push(`<rect x="${x.toFixed(1)}" y="${y1.toFixed(1)}" width="${Math.max(1, x1 - x).toFixed(1)}" height="${Math.max(1, y0 - y1).toFixed(1)}" fill="#b8a98a" fill-opacity="0.45" stroke="#5a4f3a" data-cut="mass">${title}</rect>` + num(e, (x + x1) / 2, y1 - 4));
      } else if (e.kind === 'pipe') {
        if (e.z === null) continue;
        const ry = Math.max(2, (e.dia / 2) * ky), rx = Math.max(2, (e.dia / 2) * kx), cy = Y(e.z + e.dia / 2);
        out.push(`<ellipse cx="${x.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="#fff" stroke="#1e48c8" stroke-width="1.4" data-cut="pipe">${title}</ellipse>` + num(e, x, cy - ry - 3));
      } else if (e.kind === 'structure') {
        if (e.z === null) continue;
        const y1 = Y(e.z), y0 = Y(e.z0 !== null ? e.z0 : e.z - 1), w = Math.max(4, e.w * kx);
        out.push(`<rect x="${(x - w / 2).toFixed(1)}" y="${y1.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(2, y0 - y1).toFixed(1)}" fill="#fff" fill-opacity="0.8" stroke="#00707e" stroke-width="1.4" data-cut="structure">${title}</rect>` + num(e, x, y1 - 4));
      } else {
        const y = Y(e.zd ?? 0), c = MARK[e.kind] || '#222';
        if (e.kind === 'parcel') out.push(`<line x1="${x.toFixed(1)}" y1="${(y - 14).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y + 14).toFixed(1)}" stroke="${c}" stroke-dasharray="5 2 1 2" data-cut="parcel">${title}</line>` + num(e, x, y - 17));
        else out.push(`<path d="M${x.toFixed(1)} ${(y - 5).toFixed(1)}L${(x + 5).toFixed(1)} ${y.toFixed(1)}L${x.toFixed(1)} ${(y + 5).toFixed(1)}L${(x - 5).toFixed(1)} ${y.toFixed(1)}Z" fill="${c}" data-cut="${e.kind}">${title}</path>` + num(e, x, y - 8));
      }
    }
    return out.join('');
  };
  return freeSectionSvg(sec, { t, units, vexag, also, extra });
}

export function modelCutCsv(sec, { units = 'ft', t = (k) => k } = {}) {
  const rows = [];
  if ((sec.bands || []).length) {
    rows.push([], [t('mc.csv.layers')], [t('mc.csv.template'), t('mc.csv.layer'), t('mc.csv.from', { unit: units }), t('mc.csv.to', { unit: units }), t('mc.csv.thick', { unit: units })]);
    for (const T of sec.bands) for (const B of T.bands) for (const poly of B.polys) { const os = poly.map((p) => p.o); rows.push([T.name, B.name || B.kind || '', f2(Math.min(...os)), f2(Math.max(...os)), f2(B.t)]); }
  }
  if ((sec.elements || []).length) {
    rows.push([], [t('mc.csv.elements')], ['#', t('mc.csv.kind'), t('mc.csv.name'), t('sx.su914.csv.dist', { unit: units }), t('mc.csv.elev'), t('mc.csv.detail')]);
    for (const e of sec.elements) rows.push([e.n, t('mc.kind.' + e.kind), e.name, f2(e.o), f2(e.z), elementDetail(e, { units, t })]);
  }
  const cell = (v) => { const s = String(v ?? ''); const q = /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?([eE][+-]?\d+)?$/.test(s) ? "'" + s : s; return /[",\r\n]/.test(q) ? '"' + q.replace(/"/g, '""') + '"' : q; };
  return freeSectionCsv(sec, { units, t }) + rows.map((r) => r.map(cell).join(',')).join('\r\n') + (rows.length ? '\r\n' : '');
}

/** The few words that say what an element is at the cut (the table and the CSV). */
export function elementDetail(e, { units = 'ft', t = (k) => k } = {}) {
  if (e.kind === 'pipe') return e.z === null ? t('mc.d.pipe.noinv', { size: e.size, du: units === 'm' ? 'mm' : 'in' }) : t('mc.d.pipe', { size: e.size, du: units === 'm' ? 'mm' : 'in', crown: f2(e.crown) });
  if (e.kind === 'structure') return e.z0 !== null && e.z !== null ? t('mc.d.structure', { sump: f2(e.z0), depth: f2(e.z - e.z0), unit: units }) : '';
  if (e.kind === 'alignment') return e.sta !== null && e.sta !== undefined ? t('mc.d.alignment', { sta: f2(e.sta) }) : '';
  if (e.kind === 'mass') return t('mc.d.mass', { len: f2(e.o1 - e.o), floors: e.floors, unit: units });
  return '';
}
export { lineLength };
