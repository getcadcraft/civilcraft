/* SPDX-License-Identifier: Apache-2.0 */
/**
 * feature-templates.js — Feature templates (0.13 FX.779, suggestion #2408 recommendation 4). No DOM; the Node test drives it
 * (bin/test-civilcraft-templates-1203.mjs).
 *
 * A feature template is ONE corridor template applied along ONE feature line, the way templates are applied to an alignment:
 * the feature line plays the alignment (its plan geometry, arcs included, is the horizontal; its own elevations are the vertical;
 * station 0 is its start). It is its own object, separate from the line (selected, renamed, deleted on its own), several can sit
 * on one line, and it can be a member of a feature group that is not the line's group.
 *
 *   state.featureTemplates = [{ id 'ft<n>', name, line: feature line id, tpl: template id (state.templates; pavement or end kind),
 *                               side: 'both' | 'L' | 'R', from?: station, to?: station, cut?, fill?, on }]
 *
 * It is swept by the corridor code (corridor.js corridorPatch) and lies into the proposed surface as ONE grading item of kind
 * 'ftemplate', so merge order, clip boundaries, volumes, sections and the plan and 3D drawings treat it like a corridor. A
 * template of kind 'end' (daylight, ditch, wall) goes on a side as its end condition; a 'pavement' template goes on as the use
 * and the side then ends in a daylight at cut / fill (the template's own, else the project's 2:1 / 3:1). A single side
 * (left or right of the line's direction) leaves the other side as a sliver 0.001 wide.
 *
 *   cleanFeatureTemplate(o) → record | null                       (untrusted: the project file)
 *   installFeatureTemplates(Project) adds
 *     p.featureTemplateRig(ft) → { ok, problems, al, prof, asm, length, line } | the ft's alignment, profile and assembly (memo)
 *     p.featureTemplateItems() → [grading item]                    those that are on
 *     p.featureTemplateDeps() → string                             for the project's memo keys
 *     p.featureTemplateLines(ft) → [{ name, pts: [{x,y,z}] }]      the design lines the template makes (against the existing ground), for a feature group
 */

import { t } from './i18n.js';
import { corridorPatch, defaultAssembly } from './corridor.js';
import { buildAlignment } from './alignment.js';
import { buildProfile } from './profile.js';
import { flatten, strokeDefault } from './featureline.js';
import { cleanTemplate } from './templates.js';
import { applied as appliedDrafts } from './apply-draft.js';   // 0.15 FX.1088: a draft or a pending change is not worked out

export const MAX_FT = 400;
export const SIDES = ['both', 'L', 'R'];
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, lo, hi) => (fin(v) && v >= lo && v <= hi ? v : undefined);
const STUB = cleanTemplate({ id: '_stub', name: 'stub', kind: 'end', params: [{ key: 'c', value: 0.001, kind: 'ratio' }], points: [{ code: 'DL', from: '0', kind: 'daylight', cut: 'c', fill: 'c', top: true }], components: [] }, 'ft');

export function cleanFeatureTemplate(o, draft = false) {
  if (!o || typeof o !== 'object') return null;
  const noTpl = draft && (o.tpl === undefined || o.tpl === null || o.tpl === '');   // 0.15 FX.1088: a draft may have no template chosen yet
  if (!/^f\d{1,16}$/.test(String(o.line)) || (!noTpl && (typeof o.tpl !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(o.tpl)))) return null;
  const out = {
    id: /^ft\d{1,16}$/.test(String(o.id)) ? String(o.id) : null,
    name: String(o.name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) || t('ft.name.default'),
    line: String(o.line), ...(noTpl ? {} : { tpl: o.tpl }), side: SIDES.includes(o.side) ? o.side : 'both', on: o.on !== false,
  };
  for (const k of ['from', 'to']) { const v = num(Number(o[k]), -1e9, 1e9); if (v !== undefined && o[k] !== null && o[k] !== '') out[k] = v; }
  for (const k of ['cut', 'fill']) { const v = num(Number(o[k]), 0.01, 100); if (v !== undefined && o[k] !== null && o[k] !== '') out[k] = v; }
  return out;
}

export function installFeatureTemplates(Project) {
  /** 0.15 FX.1088: the feature templates the model works from (drafts left out, pending changes not yet in). */
  Project.prototype.ftApplied = function () { return appliedDrafts(this.state.featureTemplates || []); };
  /** The feature line as an alignment + design profile, and the assembly that puts the template on its sides. */
  Project.prototype.featureTemplateRig = function (ft) {
    const f = (this.state.features || []).find((x) => x.id === ft.line);
    const tpl = (this.state.templates || []).find((x) => x.id === ft.tpl);
    return this.memo('ftrig:' + ft.id, JSON.stringify([ft, f ? [f.pts, f.closed, f.stroke] : null, tpl, this.state.units]), () => {   // f.stroke: 0.13.2 #2598
      const bad = (msg) => ({ ok: false, problems: [msg] });
      if (!f || (f.pts || []).length < 2) return bad(t('ft.err.line'));
      if (!tpl || !['pavement', 'site', 'end'].includes(tpl.kind)) return bad(t('ft.err.tpl'));
      const P = flatten(f);
      const sta = [0];
      for (let i = 1; i < P.length; i++) sta.push(sta[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
      const pis = P.filter((q, i) => i === 0 || sta[i] - sta[i - 1] > 1e-9).map((q) => ({ x: q.x, y: q.y }));
      const pvis = []; P.forEach((q, i) => { if (fin(q.z) && (!pvis.length || sta[i] - pvis[pvis.length - 1].sta > 1e-6)) pvis.push({ sta: sta[i], z: q.z }); });
      if (pvis.length < 2) return bad(t('ft.err.z'));
      const al = buildAlignment({ pis, start: 0 }), prof = buildProfile(pvis);
      if (!al.ok) return bad(t('corr.err.al'));
      if (!prof.ok) return bad(t('corr.err.prof'));
      const m = this.state.units === 'm', def = defaultAssembly(this.state.units);
      // 0.13.2 #2598: sections come at the feature line's own stroking interval (featureline.js `stroke`; none, or 0 = off, keeps the old 10 ft / 3 m) and at every
      // vertex of the line (its corners, and the start and end of each arc), so corners and curve ends are exact. Never more than ~4000 sections along a line.
      const own = fin(f.stroke) && f.stroke > 0 ? f.stroke : 0, length = sta[sta.length - 1];
      const stationStep = Math.max(own || strokeDefault(this.state.units), length / 4000);
      const extraStations = P.map((q, i) => (i > 0 && i < P.length - 1 && q.v >= 0 ? sta[i] : null)).filter((x) => x !== null);
      const side = (on) => (!on ? { uses: [], end: { tpl: STUB.id } } : tpl.kind === 'end' ? { uses: [], end: { tpl: tpl.id } } : { uses: [{ tpl: tpl.id }], end: null });
      const asm = { ...def, cut: ft.cut || def.cut, fill: ft.fill || def.fill, step: m ? 3 : 10, stationStep, extraStations, regions: [{ from: 0, L: side(ft.side !== 'R'), R: side(ft.side !== 'L') }], templates: new Map([[tpl.id, tpl], [STUB.id, STUB]]),
        ...(fin(ft.from) ? { from: ft.from } : {}), ...(fin(ft.to) ? { to: ft.to } : {}) };
      return { ok: true, problems: [], al, prof, asm, length: sta[sta.length - 1], line: f };
    });
  };
  Project.prototype.featureTemplateItems = function () {
    return this.ftApplied().filter((ft) => ft.on !== false).map((ft) => ({
      id: ft.id, kind: 'ftemplate', name: ft.name, about: { kind: 'ftemplate', id: ft.id }, line: ft.line,
      patch: (surf) => {
        const r = this.featureTemplateRig(ft);
        if (!r.ok) return { problems: r.problems, region: null, points: [], breaklines: [], info: { sections: [], lines: {} } };
        const out = corridorPatch(surf, r.al, r.prof, r.asm, { units: this.state.units });
        if (out.info) out.info.featureLine = ft.line;
        return out;
      },
    }));
  };
  Project.prototype.featureTemplateDeps = function () {
    const L = this.ftApplied();
    if (!L.length) return '';
    const ids = new Set(L.map((x) => x.line)), tp = new Set(L.map((x) => x.tpl));
    return JSON.stringify(['ft', L, (this.state.features || []).filter((f) => ids.has(f.id)).map((f) => [f.id, f.pts, f.closed, f.stroke]), (this.state.templates || []).filter((x) => tp.has(x.id)), this.state.units]);
  };
  /** The design lines a template makes, worked against the existing ground: the codes' lines along the line (for a feature group). */
  Project.prototype.featureTemplateLines = function (ft) {
    return this.memo('ftlines:' + ft.id, this.surfaceDeps() + '|' + this.featureTemplateDeps(), () => {
      const r = this.featureTemplateRig(ft), eg = this.eg().surface;
      if (!r.ok || !eg) return [];
      const out = corridorPatch(eg, r.al, r.prof, r.asm, { units: this.state.units });
      return (out.breaklines || []).filter((b) => b.pts?.length >= 2).map((b) => ({ name: b.name || ft.name, pts: b.pts.map((p) => ({ x: p.x, y: p.y, z: p.z })) }));
    });
  };
}
