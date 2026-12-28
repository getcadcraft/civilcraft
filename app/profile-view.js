/* SPDX-License-Identifier: Apache-2.0 */
/**
 * profile-view.js — the profile view: existing ground and the design profile along one alignment,
 * station across, elevation up (vertically exaggerated to fill the panel; the exaggeration is shown).
 *
 *   const pv = new ProfileView(canvas)
 *   pv.set({ eg, profile, pvis, start, end, units, sel, hover, features })   then pv.draw()
 *   pv.toData(sx, sy) → { sta, z }    pv.toScreen(sta, z)    pv.hitPvi(sx, sy) → index | -1
 *   profiles (0.13 FX.846, profiles.js): [{ id, name, color, active, pvis, profile }] — every profile of the alignment, each drawn in its color (the active one thick, with the
 *     PVIs; `pvis`/`profile` above are the active one's); pv.hitProfile(sx, sy) → id | null
 *   alignments (0.13 FX.846, alignment-cross.js): [{ id, name, crossings [{ sta, sta2, z | null }] }] — other alignments that cross this one: a dashed vertical at the
 *     station with the name and the station, and a marker at the crossing alignment's own elevation when it has a profile (z null = none shown);
 *     pv.hitAlignment(sx, sy) → id | null
 *   utilities (0.11 SU.1810): [{ sta, service, name, top, bottom, size }] — a utility run crossing the alignment: a bar from the bottom to the top of the pipe or
 *   cable at that station (absolute elevations), in its service's colour, labelled "<name or service> <size> mm"
 *   features (0.5 WL.20, featureline.js featureProfile): [{ id, name, crossings [{sta, z}], runs [[{sta, z}]] }] — each
 *   crossing a diamond labelled "<name> <elevation>" (upright text, up from the mark), each run a dashed line named at its
 *   middle; `featSel` = the selected feature line's id (drawn in the action colour); pv.hitFeature(sx, sy) → id | null
 *   points (0.12 CV.9, point-profile.js): [{ n, sta, off, z | null, d, source, label }] — a point at its station and its own elevation: a dot for a survey
 *   point, a diamond for a design point, with `label` (number, station, offset L/R, elevation) beside it (a row of labels is thinned where they would overlap);
 *   pv.hitPoint(sx, sy) → number | null
 * Labels: grades on each tangent, PVI station/elevation, each vertical curve's L and K with BVC/EVC
 * ticks, and its high or low point.
 */

import { strokeOf } from './element-scene.js';
import { t } from "./i18n.js";
import { formatStation, fixed, pct } from './units.js';
import { LABEL_FONT, mix } from './view.js';
import { cantAt } from './rail.js';
const PROFILE_HEX = { red: '#b3122e', blue: '#1e48c8', green: '#17703a', orange: '#b85c00', violet: '#5b3cc4', cyan: '#0e7490', magenta: '#a21caf', ochre: '#8a6d00' };   // 0.13 FX.846: when a layer color is missing   // 0.7.1 71.26: the cant band

export class ProfileView {
  constructor(canvas) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.data = null; this.w = 1; this.h = 1; this.dpr = 1;
    this.pad = { l: 58, r: 16, t: 14, b: 30 };
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
  }
  resize() {
    const r = this.cv.parentElement.getBoundingClientRect();
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height); this.dpr = window.devicePixelRatio || 1;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
    this.fitY(); this.draw();
  }
  set(d) {
    const keep = this.data && d && this.data.key === d.key;
    // CV.3 (#1534): a zoomed window stays through edits to the same alignment (the key moves with every edit)
    const same = this.data && d && this.data.align && this.data.align === d.align && this.zoomed;
    this.data = d;
    if (!same) { this.zoomed = false; this.fitX(); }
    if (!keep && !same) this.fitY();
    this.draw();
  }
  /** CV.3: the station window shown (the whole alignment unless zoomed). */
  fitX() { const d = this.data; if (d) { this.s0 = d.start; this.s1 = d.end; } }
  fit() { this.zoomed = false; this.fitX(); this.fitY(); this.draw(); }
  /** CV.3: zoom about the screen point (sx, sy) by factor f (> 1 in); axis 'x' stations only, 'y' elevations only, else both. */
  zoomAt(sx, sy, f, axis = 'xy') {
    const d = this.data; if (!d) return;
    const a = this.toData(sx, sy), min = 0.02;
    if (axis.includes('x')) {
      const full = Math.max(d.end - d.start, 1e-9), w = Math.min(full * 1.5, Math.max(full * 1e-4, (this.s1 - this.s0) / f)), k = (a.sta - this.s0) / Math.max(this.s1 - this.s0, 1e-9);
      this.s0 = a.sta - k * w; this.s1 = this.s0 + w;
    }
    if (axis.includes('y')) {
      const h = Math.max(min, (this.z1 - this.z0) / f), k = (a.z - this.z0) / Math.max(this.z1 - this.z0, 1e-9);
      this.z0 = a.z - k * h; this.z1 = this.z0 + h;
    }
    this.zoomed = true; this.draw();
  }
  panBy(dx, dy) {
    const P = this.plot, ds = (dx / (P.x1 - P.x0)) * (this.s1 - this.s0), dz = (dy / (P.y0 - P.y1)) * (this.z1 - this.z0);
    this.s0 -= ds; this.s1 -= ds; this.z0 += dz; this.z1 += dz; this.zoomed = true; this.draw();
  }

  fitY() {
    const d = this.data;
    if (!d) return;
    let lo = Infinity, hi = -Infinity;
    for (const p of d.eg || []) if (p.z !== null) { lo = Math.min(lo, p.z); hi = Math.max(hi, p.z); }
    for (const v of d.pvis || []) { lo = Math.min(lo, v.z); hi = Math.max(hi, v.z); }
    for (const f of d.features || []) for (const q of [...f.crossings, ...f.runs.flat()]) { lo = Math.min(lo, q.z); hi = Math.max(hi, q.z); }
    for (const f of d.alignments || []) for (const q of f.crossings) if (q.z !== null) { lo = Math.min(lo, q.z); hi = Math.max(hi, q.z); }   // 0.13 FX.846
    for (const f of d.profiles || []) if (!f.active) for (const v of f.pvis || []) { lo = Math.min(lo, v.z); hi = Math.max(hi, v.z); }   // 0.13 FX.846: the other profiles
    for (const q of d.points || []) if (q.z !== null) { lo = Math.min(lo, q.z); hi = Math.max(hi, q.z); }   // CV.9: a projected point stays in view
    for (const u of d.utilities || []) if (u.bottom !== null && u.top !== null) { lo = Math.min(lo, u.bottom); hi = Math.max(hi, u.top); }   // 0.11 SU.1810: a deep pipe stays in view
    if (!Number.isFinite(lo)) { lo = 0; hi = 10; }
    const span = Math.max(hi - lo, 2), m = span * 0.15;
    this.z0 = lo - m; this.z1 = hi + m;
  }
  get plot() { const p = this.pad; return { x0: p.l, x1: this.w - p.r, y0: this.h - p.b - this.cantH(), y1: p.t }; }
  /** 0.7.1 71.26: the cant band's height under the stations (a railway alignment with cant), else 0. */
  cantH() { return this.data?.cant?.curves?.some((c) => c.cant) && this.h > 220 ? 58 : 0; }
  toScreen(sta, z) {
    const d = this.data, P = this.plot;
    const sx = P.x0 + (sta - this.s0) / Math.max(this.s1 - this.s0, 1e-9) * (P.x1 - P.x0);
    const sy = P.y0 - (z - this.z0) / Math.max(this.z1 - this.z0, 1e-9) * (P.y0 - P.y1);
    return { x: sx, y: sy };
  }
  toData(sx, sy) {
    const d = this.data, P = this.plot;
    return { sta: this.s0 + (sx - P.x0) / (P.x1 - P.x0) * (this.s1 - this.s0), z: this.z0 + (P.y0 - sy) / (P.y0 - P.y1) * (this.z1 - this.z0) };
  }
  hitFeature(sx, sy, px = 8) {
    let best = null, bd = px;
    for (const f of this.data?.features || []) for (const c of f.crossings) { const s = this.toScreen(c.sta, c.z), dd = Math.hypot(s.x - sx, s.y - sy); if (dd < bd) { bd = dd; best = f.id; } }
    return best;
  }
  hitProfile(sx, sy, px = 9) {   // 0.13 FX.846: the profile line nearest the point (any profile of the alignment), or null
    let best = null, bd = px;
    const len = Math.max(1e-6, this.s1 - this.s0);
    for (const f of this.data?.profiles || []) {
      if (!f.profile || (f.profile.pvis?.length || 0) < 2) continue;
      const pts = f.profile.sample(len / 300).filter((q) => q.z !== null).map((q) => this.toScreen(q.sta, q.z));
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
        const u = L2 > 0 ? Math.max(0, Math.min(1, ((sx - a.x) * dx + (sy - a.y) * dy) / L2)) : 0;
        const dd = Math.hypot(sx - a.x - dx * u, sy - a.y - dy * u);
        if (dd < bd) { bd = dd; best = f.id; }
      }
    }
    return best;
  }
  hitAlignment(sx, sy, px = 8) {   // 0.13 FX.846: a crossing alignment's marker (or, with no elevation, its station line near the top of the plot)
    let best = null, bd = px;
    const P = this.plot;
    for (const f of this.data?.alignments || []) for (const c of f.crossings) {
      const x = this.toScreen(c.sta, 0).x;
      const dd = c.z === null ? (sy >= P.y1 && sy <= P.y1 + 26 ? Math.abs(x - sx) : Infinity) : Math.hypot(x - sx, this.toScreen(c.sta, c.z).y - sy);
      if (dd < bd) { bd = dd; best = f.id; }
    }
    return best;
  }
  hitPvi(sx, sy, px = 9) {
    const d = this.data;
    if (!d) return -1;
    let best = -1, bd = px;
    (d.pvis || []).forEach((v, i) => { const s = this.toScreen(v.sta, v.z); const dd = Math.hypot(s.x - sx, s.y - sy); if (dd < bd) { bd = dd; best = i; } });
    return best;
  }

  colors() {
    const cs = getComputedStyle(document.documentElement), t = (n, f) => cs.getPropertyValue(n).trim() || f;
    const bg = t('--sheet-2', '#ffffff'), ink = t('--ink', '#17202b');
    return { bg, ink, ink2: t('--ink-2', '#34404e'), grid: t('--grid', '#d5dde5'), eg: mix(ink, bg, 0.25), fg: t('--layer-red', '#b3122e'), action: t('--action', '#1e48c8'), green: t('--layer-green', '#17703a'), muted: mix(ink, bg, 0.6), fl: t('--layer-violet', '#5b3cc4'), cross: t('--layer-orange', '#b85c00'), pcol: (k) => t('--layer-' + k, PROFILE_HEX[k] || '#b3122e') };
  }

  draw() {
    const ctx = this.ctx, C = this.colors(), d = this.data;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, this.w, this.h);
    ctx.font = '12px ' + LABEL_FONT;
    if (!d) {
      ctx.fillStyle = C.ink2; ctx.textAlign = 'center';
      ctx.fillText(t('pv.empty'), this.w / 2, this.h / 2);
      return;
    }
    const P = this.plot, u = d.units;
    // grid: stations and elevations
    const len = this.s1 - this.s0, pxPerSta = (P.x1 - P.x0) / Math.max(len, 1e-9);
    const sStep = niceStep(70 / pxPerSta, u === 'm' ? [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000] : [0.5, 1, 2, 5, 10, 25, 50, 100, 200, 500, 1000, 2000]);
    const zStep = niceStep(28 / ((P.y0 - P.y1) / (this.z1 - this.z0)), [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100]);
    ctx.lineWidth = 1; ctx.strokeStyle = C.grid; ctx.fillStyle = C.ink2;
    ctx.beginPath();
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let s = Math.ceil(this.s0 / sStep) * sStep; s <= this.s1 + 1e-9; s += sStep) {
      const x = this.toScreen(s, this.z0).x; ctx.moveTo(x, P.y1); ctx.lineTo(x, P.y0);
      ctx.fillText(formatStation(s, u, sStep < 1 ? 1 : 0), x, P.y0 + 6);
    }
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let z = Math.ceil(this.z0 / zStep) * zStep; z <= this.z1 + 1e-9; z += zStep) {
      const y = this.toScreen(this.s0, z).y; ctx.moveTo(P.x0, y); ctx.lineTo(P.x1, y);
      ctx.fillText(fixed(z, zStep < 1 ? 1 : 0), P.x0 - 6, y);
    }
    ctx.stroke();
    ctx.strokeStyle = C.ink; ctx.strokeRect(P.x0, P.y1, P.x1 - P.x0, P.y0 - P.y1);
    const ve = ((P.y0 - P.y1) / (this.z1 - this.z0)) / pxPerSta;
    ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = C.ink2;
    ctx.fillText(t('pv.ve', { ve: ve >= 10 ? Math.round(ve) : fixed(ve, 1) }), P.x0 + 6, P.y1 + 4);

    ctx.save();
    ctx.beginPath(); ctx.rect(P.x0, P.y1, P.x1 - P.x0, P.y0 - P.y1); ctx.clip();
    // existing ground
    const looks = d.looks || {};   // element styles (element-scene.js profileLooks): a style's color, weight and dashes
    const pen2 = (look, color, width, dash = []) => { const [c, w, ds] = strokeOf(look, color, width, dash); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.setLineDash(ds); };
    pen2(looks.eg, C.eg, 1.5); ctx.beginPath();
    let pen = false;
    for (const p of d.eg || []) { if (p.z === null) { pen = false; continue; } const s = this.toScreen(p.sta, p.z); if (pen) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y); pen = true; }
    ctx.stroke(); ctx.setLineDash([]);
    // design: tangents dashed through the PVIs, the profile itself solid
    const pv = d.pvis || [];
    if (pv.length >= 2) {
      ctx.strokeStyle = C.muted; ctx.lineWidth = 1; ctx.setLineDash([5, 4]); ctx.beginPath();
      pv.forEach((v, i) => { const s = this.toScreen(v.sta, v.z); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
      ctx.stroke(); ctx.setLineDash([]);
    }
    const prof = d.profile;
    const act = (d.profiles || []).find((q) => q.active);
    if (act) C.fg = C.pcol(act.color);   // 0.13 FX.846: the active profile's color (red until the person picks another)
    for (const q of d.profiles || []) {   // 0.13 FX.846: the other profiles, each in its color
      if (q.active || !q.profile || q.profile.pvis.length < 2) continue;
      pen2(looks.profiles?.[q.id], C.pcol(q.color), 1.8); ctx.beginPath(); let started = false;
      q.profile.sample(len / 400).forEach((s0) => { if (s0.z === null) return; const s = this.toScreen(s0.sta, s0.z); if (started) ctx.lineTo(s.x, s.y); else { ctx.moveTo(s.x, s.y); started = true; } });
      ctx.stroke(); ctx.setLineDash([]);
    }
    if (prof && prof.pvis.length >= 2) {
      pen2(looks.active, C.fg, 2.2); ctx.beginPath();
      prof.sample(len / 400).forEach((q, i) => { if (q.z === null) return; const s = this.toScreen(q.sta, q.z); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); });
      ctx.stroke(); ctx.setLineDash([]);
    }
    // feature lines alongside (0.5 WL.20): dashed, in the feature colour
    for (const f of d.features || []) {
      pen2(looks.features?.[f.id], C.fl, 1.6, [7, 4]);
      if (f.id === d.featSel) ctx.strokeStyle = C.action;
      for (const r of f.runs) { ctx.beginPath(); r.forEach((q, i) => { const s = this.toScreen(q.sta, q.z); i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y); }); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    ctx.restore();
    this.drawFeatures(C);
    this.drawAlignments(C);   // 0.13 FX.846
    this.drawProfileNames(C);
    this.drawUtilities(C);
    this.drawPoints(C);

    // labels
    const an = looks.activeAnnot || {};   // s-3194: the profile color styles of the VPI, VPC and VPT points and labels
    this.drawOtherAnnot(C, d, looks);
    ctx.font = '600 11.5px ' + LABEL_FONT;
    if (prof && prof.pvis.length >= 2) {
      ctx.fillStyle = C.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      prof.grades.forEach((g) => {
        const m = (g.from + g.to) / 2, a = this.toScreen(g.from, prof.elevationAt(g.from) ?? 0), b = this.toScreen(g.to, prof.elevationAt(g.to) ?? 0);
        const s = this.toScreen(m, prof.elevationAt(m));
        if (b.x - a.x < 60) return;
        ctx.save(); ctx.translate(s.x, s.y - 4); ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x)); ctx.fillText(pct(g.g), 0, 0); ctx.restore();
      });
      for (const c of prof.curves) {
        const a = this.toScreen(c.bvc, c.zBvc), b = this.toScreen(c.evc, c.zEvc), v = this.toScreen(c.pvi, c.zPvi);
        ctx.lineWidth = 1;
        for (const [q, look] of [[a, an.vpcPoint], [b, an.vptPoint]]) { ctx.strokeStyle = look?.color || C.fg; ctx.beginPath(); ctx.moveTo(q.x, q.y - 8); ctx.lineTo(q.x, q.y + 8); ctx.stroke(); }
        ctx.fillStyle = an.vpcData?.color || C.ink;
        // label on the outside of the curve, or inside when there is no room
        let up = c.kind === 'crest';
        let ly = up ? Math.min(v.y, a.y, b.y) - 16 : Math.max(v.y, a.y, b.y) + 16;
        if (up && ly - 30 < P.y1) { up = false; ly = Math.max(v.y, a.y, b.y) + 26; }
        else if (!up && ly + 30 > P.y0) { up = true; ly = Math.min(v.y, a.y, b.y) - 26; }
        ctx.textBaseline = up ? 'bottom' : 'top';
        ctx.fillText(t('pv.lk', { len: fixed(c.L, 2), k: fixed(c.K, 1) }), v.x, ly);
        const hp = c.high || c.low;
        if (hp) {
          const s = this.toScreen(hp.sta, hp.z);
          ctx.fillStyle = C.green; ctx.beginPath(); ctx.arc(s.x, s.y, 3.2, 0, Math.PI * 2); ctx.fill();
          ctx.fillText(t(c.high ? 'pv.high' : 'pv.low', { sta: formatStation(hp.sta, u), z: fixed(hp.z, 2) }), v.x, up ? ly - 14 : ly + 14);
        }
      }
    }
    // PVIs
    pv.forEach((v, i) => {
      const s = this.toScreen(v.sta, v.z), sel = d.sel === i, hov = d.hover === i;
      ctx.lineWidth = sel ? 2.4 : 1.6; ctx.strokeStyle = sel ? C.action : an.vpiPoint?.color || C.fg; ctx.fillStyle = C.bg;
      ctx.beginPath(); ctx.arc(s.x, s.y, sel || hov ? 6 : 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (sel || pv.length <= 8) {
        ctx.fillStyle = an.vpiData?.color || C.ink2; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.font = '11px ' + LABEL_FONT;
        ctx.fillText(t('pv.pvi', { sta: formatStation(v.sta, u), z: fixed(v.z, 2) }), s.x, s.y + 9);
      }
    });
    if (d.cursor) {
      const s = this.toScreen(d.cursor.sta, this.z0);
      ctx.strokeStyle = C.action; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(s.x, P.y1); ctx.lineTo(s.x, P.y0); ctx.stroke();
    }
    if (d.snap) {   // CV.3 (#1534): the point the next click takes (profile-snap.js)
      const q = this.toScreen(d.snap.sta, d.snap.z);
      ctx.strokeStyle = C.green; ctx.lineWidth = 2; ctx.fillStyle = C.bg;
      if (d.snap.kind === 'ground' || d.snap.kind === 'pvi') { ctx.beginPath(); ctx.rect(q.x - 6, q.y - 6, 12, 12); ctx.stroke(); }
      else { ctx.beginPath(); ctx.moveTo(q.x - 6, q.y); ctx.lineTo(q.x + 6, q.y); ctx.moveTo(q.x, q.y - 6); ctx.lineTo(q.x, q.y + 6); ctx.stroke(); }
      if (d.snap.label) { ctx.font = '600 11px ' + LABEL_FONT; ctx.fillStyle = C.green; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText(d.snap.label, Math.min(q.x + 9, P.x1 - 80), q.y - 8); }
    }
    if (this.cantH()) this.drawCant(C);   // 0.7.1 71.26
  }
}

/** s-3194: the VPI, VPC and VPT points and labels of the other profiles whose line has a "Profile <color>" style, above their
 *  points (the active profile's are below), so two profiles are annotated on one grid. */
ProfileView.prototype.drawOtherAnnot = function drawOtherAnnot(C, d, looks) {
  const ctx = this.ctx, u = d.units;
  ctx.save();
  for (const q of d.profiles || []) {
    const an = !q.active && looks.annot?.[q.id];
    if (!an || !q.profile || q.profile.pvis.length < 2) continue;
    const col = (k) => an[k]?.color || C.pcol(q.color);
    ctx.lineWidth = 1;
    for (const c of q.profile.curves) {
      for (const [sta, z, k] of [[c.bvc, c.zBvc, 'vpcPoint'], [c.evc, c.zEvc, 'vptPoint']]) { const s = this.toScreen(sta, z); ctx.strokeStyle = col(k); ctx.beginPath(); ctx.moveTo(s.x, s.y - 8); ctx.lineTo(s.x, s.y + 8); ctx.stroke(); }
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.font = '11px ' + LABEL_FONT;
    for (const v of q.profile.pvis) {
      const s = this.toScreen(v.sta, v.z);
      ctx.strokeStyle = col('vpiPoint'); ctx.lineWidth = 1.6; ctx.fillStyle = C.bg; ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (q.profile.pvis.length <= 8) { ctx.fillStyle = col('vpiData'); ctx.fillText(t('pv.pvi', { sta: formatStation(v.sta, u), z: fixed(v.z, 2) }), s.x, s.y - 9); }
    }
  }
  ctx.restore();
};

/** 0.7.1 71.26: the cant band under the profile — each rail's height over the profile (left solid, right dashed, mm), the curves'
 *  applied cant written at the full-cant stretch, at the same stations as the profile above. */
ProfileView.prototype.drawCant = function drawCant(C) {
  const ctx = this.ctx, d = this.data, P = this.plot, plan = d.cant, y0 = P.y0 + 24, y1 = this.h - this.pad.b + 22 - 4;
  const top = Math.max(10, ...plan.curves.map((c) => Math.abs(c.cant))), X = (s) => this.toScreen(s, this.z0).x, Y = (v) => y1 - (Math.max(0, v) / top) * (y1 - y0 - 12);
  ctx.save();
  ctx.strokeStyle = C.ink; ctx.lineWidth = 1; ctx.strokeRect(P.x0, y0, P.x1 - P.x0, y1 - y0);
  ctx.fillStyle = C.ink2; ctx.font = '11px ' + LABEL_FONT; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  ctx.fillText(t('pv.cant'), P.x0 - 6, (y0 + y1) / 2);
  ctx.beginPath(); ctx.rect(P.x0, y0, P.x1 - P.x0, y1 - y0); ctx.clip();
  const n = 400;
  for (const [k, dash, col] of [['L', [], C.fg], ['R', [5, 3], C.action]]) {
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.setLineDash(dash); ctx.beginPath();
    for (let i = 0; i <= n; i++) { const s = this.s0 + ((this.s1 - this.s0) * i) / n, v = cantAt(plan, s)[k]; i ? ctx.lineTo(X(s), Y(v)) : ctx.moveTo(X(s), Y(v)); }
    ctx.stroke();
  }
  ctx.setLineDash([]); ctx.fillStyle = C.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (const c of plan.curves) if (c.cant) ctx.fillText(t('pv.cant.curve', { cant: fixed(c.cant, 0) }), X((c.sc + c.cs) / 2), y0 + 2);
  ctx.restore();
};

/** Feature line crossings (diamonds + upright labels) and run names (0.5 WL.20). Labels follow every edit: drawn from data. */
ProfileView.prototype.drawFeatures = function drawFeatures(C) {
  const ctx = this.ctx, d = this.data, P = this.plot;
  for (const f of d.features || []) {
    const col = f.id === d.featSel ? C.action : d.looks?.features?.[f.id]?.color || C.fl;
    ctx.font = '600 11px ' + LABEL_FONT;
    for (const r of f.runs) {
      const m = r[Math.floor(r.length / 2)], s = this.toScreen(m.sta, m.z);
      if (s.x < P.x0 || s.x > P.x1) continue;
      ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(f.name, s.x, s.y - 5);
    }
    for (const c of f.crossings) {
      const s = this.toScreen(c.sta, c.z);
      if (s.x < P.x0 - 1 || s.x > P.x1 + 1) continue;
      ctx.fillStyle = col; ctx.strokeStyle = C.bg; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(s.x, s.y - 5.5); ctx.lineTo(s.x + 5.5, s.y); ctx.lineTo(s.x, s.y + 5.5); ctx.lineTo(s.x - 5.5, s.y); ctx.closePath(); ctx.fill(); ctx.stroke();
      // upright label up from the mark, or down when only that fits; flat beside the mark when neither does
      const text = t('pv.fl.cross', { name: f.name, z: fixed(c.z, 2) }), w = ctx.measureText(text).width;
      const roomUp = s.y - 9 - P.y1, roomDown = P.y0 - (s.y + 9);
      ctx.save(); ctx.lineWidth = 3; ctx.strokeStyle = C.bg; ctx.fillStyle = col;
      if (w <= roomUp || w <= roomDown) {
        const up = w <= roomUp;
        ctx.translate(s.x, up ? s.y - 9 : s.y + 9); ctx.rotate(-Math.PI / 2);
        ctx.textAlign = up ? 'left' : 'right'; ctx.textBaseline = 'middle';
        ctx.strokeText(text, 0, 0); ctx.fillText(text, 0, 0);
      } else {
        const right = s.x + 9 + w <= P.x1;
        ctx.textAlign = right ? 'left' : 'right'; ctx.textBaseline = 'bottom';
        const x = right ? s.x + 8 : s.x - 8, y = Math.max(P.y1 + 12, s.y - 6);
        ctx.strokeText(text, x, y); ctx.fillText(text, x, y);
      }
      ctx.restore();
    }
  }
};

/** Utility runs crossing the alignment (0.11 SU.1810): a bar from the pipe's bottom to its top at the crossing station, in the service colour, with its name and size. */
const UTIL_COLOR = { water: '#1d6fd8', sewer: '#8a5a2b', storm: '#1a9a8a', gas: '#c79200', power: '#d3302a', telecom: '#8a3fd0' };
/** CV.9: survey (dot) and design (diamond) points at their station and elevation, labelled; labels that would overlap one another are left out (the table lists them all). */
ProfileView.prototype.drawPoints = function drawPoints(C) {
  const d = this.data, pts = (d?.points || []).filter((q) => q.z !== null);
  if (!pts.length) return;
  const ctx = this.ctx, P = this.plot;
  ctx.save();
  ctx.beginPath(); ctx.rect(P.x0, P.y1, P.x1 - P.x0, P.y0 - P.y1); ctx.clip();
  ctx.font = '600 11px ' + LABEL_FONT; ctx.textBaseline = 'bottom'; ctx.textAlign = 'left'; ctx.lineWidth = 1.6;
  const ends = [-1e9, -1e9, -1e9];   // three label rows, each the right edge of its last label
  for (const q of pts.slice().sort((a, b) => a.sta - b.sta)) {
    const s = this.toScreen(q.sta, q.z);
    if (s.x < P.x0 - 4 || s.x > P.x1 + 4) continue;
    const design = q.source === 'design', col = design ? C.fg : C.action;
    ctx.strokeStyle = col; ctx.fillStyle = design ? C.bg : col;
    ctx.beginPath();
    if (design) { ctx.moveTo(s.x, s.y - 5.5); ctx.lineTo(s.x + 5.5, s.y); ctx.lineTo(s.x, s.y + 5.5); ctx.lineTo(s.x - 5.5, s.y); ctx.closePath(); } else ctx.arc(s.x, s.y, 3.6, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    const w = ctx.measureText(q.label).width;
    const row = ends.findIndex((e) => e < s.x - 2);
    if (row >= 0) {
      ends[row] = s.x + w + 8;
      const y = Math.max(P.y1 + 12, s.y - 7 - row * 13);
      ctx.fillStyle = C.bg; ctx.globalAlpha = 0.75; ctx.fillRect(s.x + 5, y - 12, w + 4, 13); ctx.globalAlpha = 1;
      ctx.fillStyle = col; ctx.fillText(q.label, s.x + 7, y);
    }
  }
  ctx.restore();
};
ProfileView.prototype.hitPoint = function hitPoint(sx, sy, px = 8) {
  let best = null, bd = px;
  for (const q of this.data?.points || []) { if (q.z === null) continue; const s = this.toScreen(q.sta, q.z), dd = Math.hypot(s.x - sx, s.y - sy); if (dd < bd) { bd = dd; best = q.n; } }
  return best;
};
ProfileView.prototype.drawUtilities = function drawUtilities(C) {
  const ctx = this.ctx, d = this.data, P = this.plot;
  ctx.font = '600 11px ' + LABEL_FONT;
  for (const u of d.utilities || []) {
    if (u.top === null || u.bottom === null) continue;
    const a = this.toScreen(u.sta, u.top), b = this.toScreen(u.sta, u.bottom);
    if (a.x < P.x0 - 1 || a.x > P.x1 + 1) continue;
    const h = Math.max(6, Math.abs(b.y - a.y)), y = (a.y + b.y) / 2 - h / 2, col = UTIL_COLOR[u.service] || C.action;
    ctx.fillStyle = col; ctx.strokeStyle = C.bg; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.rect(a.x - 4, y, 8, h); ctx.fill(); ctx.stroke();
    const text = t('pv.un.cross', { name: u.name || t('un.s.' + u.service), size: u.size }), w = ctx.measureText(text).width, right = a.x + 9 + w <= P.x1;
    ctx.save(); ctx.lineWidth = 3; ctx.strokeStyle = C.bg; ctx.fillStyle = col; ctx.textAlign = right ? 'left' : 'right'; ctx.textBaseline = 'middle';
    const x = right ? a.x + 8 : a.x - 8, ty = y + h / 2;
    ctx.strokeText(text, x, ty); ctx.fillText(text, x, ty);
    ctx.restore();
  }
};

/** 0.13 FX.846: with several profiles, each line's name at its right end, in its color (the active one marked with a dot). */
ProfileView.prototype.drawProfileNames = function drawProfileNames(C) {
  const ctx = this.ctx, d = this.data, P = this.plot, list = (d.profiles || []).filter((q) => q.profile && q.profile.pvis.length >= 2);
  if (list.length < 2) return;
  ctx.font = '600 11px ' + LABEL_FONT; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
  const used = [];
  for (const q of list) {
    const last = q.profile.pvis[q.profile.pvis.length - 1];
    const s = this.toScreen(Math.min(this.s1, last.sta), q.profile.elevationAt(Math.min(this.s1, last.sta)) ?? last.z);
    if (s.y < P.y1 - 2 || s.y > P.y0 + 2) continue;
    let y = s.y - 5; while (used.some((u) => Math.abs(u - y) < 13)) y -= 13;
    used.push(y);
    ctx.save(); ctx.lineWidth = 3; ctx.strokeStyle = C.bg; ctx.fillStyle = C.pcol(q.color);
    const text = (q.active ? '\u25CF ' : '') + q.name, x = Math.min(P.x1 - 4, Math.max(P.x0 + 4, s.x - 4));
    ctx.strokeText(text, x, y); ctx.fillText(text, x, y); ctx.restore();
  }
};

/** 0.13 FX.846: alignments crossing this one: a dashed station line, a marker at the crossing alignment's elevation (when it has a profile), and
 *  its name, station and elevation up the line (the name and station alone when it has no profile). */
ProfileView.prototype.drawAlignments = function drawAlignments(C) {
  const ctx = this.ctx, d = this.data, P = this.plot;
  const units = d.units;
  for (const f of d.alignments || []) {
    ctx.font = '600 11px ' + LABEL_FONT;
    for (const c of f.crossings) {
      const x = this.toScreen(c.sta, 0).x;
      if (x < P.x0 - 1 || x > P.x1 + 1) continue;
      ctx.save(); ctx.strokeStyle = C.cross; ctx.globalAlpha = 0.55; ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
      ctx.beginPath(); ctx.moveTo(x, P.y1); ctx.lineTo(x, P.y0); ctx.stroke(); ctx.restore();
      const text = c.z === null ? t('pv.al.cross', { name: f.name, sta: formatStation(c.sta, units) }) : t('pv.al.cross.z', { name: f.name, sta: formatStation(c.sta, units), z: fixed(c.z, 2) });
      let y = P.y1 + 4;
      if (c.z !== null) {
        const s = this.toScreen(c.sta, c.z);
        ctx.fillStyle = C.cross; ctx.strokeStyle = C.bg; ctx.lineWidth = 1.2;
        ctx.fillRect(s.x - 4.5, s.y - 4.5, 9, 9); ctx.strokeRect(s.x - 4.5, s.y - 4.5, 9, 9);
        y = Math.max(P.y1 + 4, Math.min(s.y - 8 - ctx.measureText(text).width, P.y0 - 4 - ctx.measureText(text).width));
      }
      const w = ctx.measureText(text).width;
      ctx.save(); ctx.lineWidth = 3; ctx.strokeStyle = C.bg; ctx.fillStyle = C.cross;
      ctx.translate(x - 4, y + w); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.strokeText(text, 0, 0); ctx.fillText(text, 0, 0); ctx.restore();
    }
  }
};

function niceStep(raw, steps) { for (const s of steps) if (s >= raw) return s; return steps[steps.length - 1] * Math.ceil(raw / steps[steps.length - 1]); }
