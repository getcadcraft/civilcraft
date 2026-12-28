/* SPDX-License-Identifier: Apache-2.0 */
import { cleanName as cleanStyleName } from './element-styles.js';
import { pointInPolygon } from './geom2d.js';
import { regionBounds, regionHas } from './terrain-regions.js';   // 0.13 FX.779
import { cleanCtl } from './point-controls.js';   // 0.13 WB.10: template point controls
/**
 * templates.js — corridor templates (0.9 SU.1110 + WB.6, session `civil-templates-09`). No DOM, no storage: the UI
 * (templates-ui.js) keeps the library in localStorage and files; the corridor (corridor.js) and the terrain templates
 * (project.js) call evalTemplate.
 *
 * A TEMPLATE is a small cross-section drawn for the RIGHT side of a centreline, in template coordinates (o, z): o = the
 * offset outward from the template's 0,0 point, z = the height above it. The left side uses the same template outward
 * to the left, so it is never mirrored by hand.
 *
 *   { id, name, kind 'pavement' | 'end' | 'terrain' | 'site', note, check (true = an example, for checking by an engineer),
 *     source 'example' | 'mine' | 'file' | 'project',
 *     params:     [{ key, value, kind 'len' | 'slope' | 'ratio' }]                            the template's own numbers
 *     points:     [{ code, from, kind, dx, dz, slope, cut, fill, top, target, name, material }]  in order; each from an earlier one
 *     components: [{ name, material, kind, pts: [code…] }]                                    closed shapes through point codes
 *   }
 *
 * POINTS. `from` is '0' (the template's 0,0 point) or the code of an earlier point. Numbers (dx, dz, slope, cut, fill) are
 * a number or the key of one of the params, so a template is parametric: a corridor's use of it may give other values
 * (use.params), and a point may be moved by a TARGET (`target` 'width' = its offset comes from a line, 'elev' = its
 * height). Kinds:
 *   slope     o = from.o + dx, z = from.z + dx × slope          (slope = rise per run outward: −0.02 falls 2 % away)
 *   delta     o = from.o + dx, z = from.z + dz
 *   vertical  o = from.o,      z = from.z + dz
 *   daylight  a side slope from `from` outward to the ground: up at 1 : cut in cut, down at 1 : fill in fill (H : V)
 *   ground    o = from.o + dx, z = the ground there (straight up or down to it)
 *   wall      a retaining wall dx thick at `from`: in cut the wall's road face is exposed and its top meets the ground; in
 *             fill the road runs over it and its outer face drops to the ground. It brings its own component (name,
 *             material) and two points: code_I (the wall's top at the road side or the road over it) and code (on the ground)
 * `top` = the point is on the finished surface; the surface runs through the top points in order. The LAST top point is
 * where the next template on the same side starts (its "attach" point). A daylight, ground or wall point as the last top
 * point makes the template an END CONDITION: nothing attaches after it and it meets the ground.
 *
 * COMPONENTS are closed shapes (≥ 3 point codes, '0' allowed) with a name, a material and a kind (COMP_KINDS); their area in
 * each section times the length gives each material's volume (average end areas, measured along the centreline).
 *
 * TERRAIN TEMPLATES (WB.6): the same templates draped on a terrain from their 0,0 point: widths and slopes do not matter,
 * only each component's height range above or below the 0,0 point (top = its highest point, bottom = its lowest). Clipped by a
 * plan shape: terrainQuantities(surface, clip, tpl, params) → layers with plan area, sloped area and volume.
 *
 *   TPL_FORMAT, TPL_VERSION, TPL_EXT, TPL_KINDS, POINT_KINDS, COMP_KINDS, PARAM_KINDS, MAX_* limits
 *   cleanTemplate(o, units) → template | null          (untrusted: a file, the library, the project)
 *   templateProblems(tpl) → [{ code, at, vars }]       what is wrong with a template being drawn (the creation tool lists them)
 *   paramValue(tpl, key, overrides) · evalTemplate(tpl, { params, origin, ground, cast, hit }) → { pts, top, attach, end, comps, problems }
 *   endKind(tpl) → 'daylight' | 'ground' | 'wall' | null      (the kind of its last top point when that ends it)
 *   exampleTemplates(units) → templates marked check: true (placeholders to check, never a standard's numbers)
 *   templatesFile(list) / readTemplatesFile(obj, units) → { templates, notes }   the .cctemplates.json file
 *   polyArea2(poly) · terrainLayers(tpl, params) · terrainQuantities(surface, clip, tpl, params, { cell })
 *   cleanRegions(list, ids) · cleanUse(u, ids) · regionAt(regions, sta) → index
 */

export const TPL_FORMAT = 'cadcraft-corridor-templates';
export const TPL_VERSION = 1;
export const TPL_EXT = '.cctemplates.json';   // i18n-ignore: a file name ending
export const TPL_KINDS = ['pavement', 'end', 'terrain', 'site'];   // 0.15 FX.1299: 'site' = independent grading and structure objects along a line (attaches outward like a pavement)
export const POINT_KINDS = ['slope', 'delta', 'vertical', 'daylight', 'ground', 'wall'];
export const COMP_KINDS = ['surface', 'binder', 'base', 'subbase', 'concrete', 'wall', 'fill', 'topsoil',
  // 0.15 FX.1299: more material kinds, so reports can quantify them (the name of a kind is its text in lang: tpl.ck.<kind>)
  'barrier_block', 'barrier_concrete', 'barrier_noisewall', 'cement_stabilized_soil', 'curb_asphalt', 'curb_concrete', 'embankment_borrow', 'embankment_fill', 'excavation', 'gutter_concrete', 'null_component', 'pavement_filling', 'pavement_milling', 'piles_sheet', 'removal_pavement', 'removal_base', 'removal_structure', 'removal_subbase', 'removal_topsoil', 'rock_cut', 'sidewalk_concrete', 'sidewalk_hma', 'slope_armor', 'slope_paving', 'slope_riprap', 'structural_backfill', 'structural_base', 'structural_excavation', 'structure_concrete', 'structure_steel', 'surface_course_concrete', 'surface_course_hma', 'unsuitable', 'wall_base', 'wall_block', 'wall_concrete', 'wall_coping', 'wall_footing',
  'other'];
/* s-3194: a component's element style says what it is. The style names that are not a kind's own name. */
const STYLE_KINDS = { surface_course: 'surface', binder_course: 'binder', base_type_a: 'base', base_type_b: 'base', base_type_c: 'base', subbase_type_a: 'subbase', subbase_type_b: 'subbase',
  subbase_type_c: 'subbase', curb: 'concrete', cut: 'excavation', riprap: 'slope_riprap', structural_concrete: 'structure_concrete', structural_steel: 'structure_steel' };
/** The material kind a component's element style stands for, or null (Default, a style of the person's own). */
export function kindOfStyle(name) {
  const key = String(name || '').trim().toLowerCase().replace(/\s+/g, '_');
  if (COMP_KINDS.includes(key) && key !== 'other') return key;
  return Object.hasOwn(STYLE_KINDS, key) ? STYLE_KINDS[key] : null;
}
export const PARAM_KINDS = ['len', 'slope', 'ratio'];
export const TARGET_KINDS = ['', 'width', 'elev'];
export const MAX_POINTS = 40, MAX_COMPS = 16, MAX_PARAMS = 16, MAX_TEMPLATES = 200, MAX_REGIONS = 50, MAX_USES = 8;
export const ORIGIN = '0';
const END_KINDS = new Set(['daylight', 'ground', 'wall']);
const CODE_RE = /^[A-Z][A-Z0-9_]{0,15}$/;
const KEY_RE = /^[a-z][a-z0-9_]{0,23}$/;
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const str = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);

/** A number field: a finite number within limits, or a param key that exists. */
function numOrKey(v, keys, lo, hi) {
  if (fin(v)) return v >= lo && v <= hi ? v : undefined;
  if (typeof v === 'string' && KEY_RE.test(v.replace(/^-/, '')) && keys.has(v.replace(/^-/, ''))) return v;   // '-key' = the param negated
  return undefined;
}

/** An untrusted template → a clean one (or null when nothing usable is left). Keeps what can be kept, in order. */
export function cleanTemplate(o, units = 'ft') {
  if (!o || typeof o !== 'object') return null;
  const big = units === 'm' ? 300 : 1000;
  const params = [];
  for (const p of Array.isArray(o.params) ? o.params.slice(0, 64) : []) {
    if (!p || typeof p !== 'object' || !KEY_RE.test(String(p.key)) || !fin(p.value) || Math.abs(p.value) > big) continue;
    if (params.some((x) => x.key === p.key)) continue;
    params.push({ key: p.key, value: p.value, kind: PARAM_KINDS.includes(p.kind) ? p.kind : 'len' });
    if (params.length >= MAX_PARAMS) break;
  }
  const keys = new Set(params.map((p) => p.key));
  const codes = new Set([ORIGIN]), points = [];
  for (const q of Array.isArray(o.points) ? o.points.slice(0, 200) : []) {
    if (!q || typeof q !== 'object' || !CODE_RE.test(String(q.code)) || codes.has(q.code) || !POINT_KINDS.includes(q.kind)) continue;
    const from = codes.has(String(q.from)) ? String(q.from) : null;
    if (from === null) continue;
    const pt = { code: q.code, from, kind: q.kind };
    const set = (k, lo, hi, need) => { const v = numOrKey(q[k], keys, lo, hi); if (v !== undefined) pt[k] = v; else if (need !== undefined) pt[k] = need; };
    if (q.kind === 'slope') { set('dx', -big, big, 0); set('slope', -10, 10, 0); }
    else if (q.kind === 'delta') { set('dx', -big, big, 0); set('dz', -big, big, 0); }
    else if (q.kind === 'vertical') set('dz', -big, big, 0);
    else if (q.kind === 'daylight') { set('cut', 0.05, 1000, 2); set('fill', 0.05, 1000, 3); }
    else if (q.kind === 'ground') set('dx', -big, big, 0);
    else if (q.kind === 'wall') { set('dx', 0, big / 10, units === 'm' ? 0.3 : 1); pt.name = str(q.name, 60); pt.material = str(q.material, 60); }
    pt.top = q.top === true || q.kind === 'wall';
    if (q.sup === true && (q.kind === 'slope' || q.kind === 'delta' || q.kind === 'vertical')) pt.sup = true;   // 0.13 WB.10: marked as a super elevation control point (a mark only)
    const tg = TARGET_KINDS.includes(q.target) ? q.target : '';
    if (tg && (q.kind === 'slope' || q.kind === 'delta' || (tg === 'elev' && q.kind === 'vertical'))) pt.target = tg;
    const es = cleanStyleName(q.es);   // element styles
    if (es) pt.es = es;
    if (q.existing === true) pt.existing = true;
    codes.add(q.code);
    points.push(pt);
    if (points.length >= MAX_POINTS) break;
  }
  const comps = [];
  for (const c of Array.isArray(o.components) ? o.components.slice(0, 64) : []) {
    if (!c || typeof c !== 'object' || !Array.isArray(c.pts)) continue;
    const pts = c.pts.slice(0, 64).map(String).filter((k) => codes.has(k) || (k.endsWith('_I') && points.some((p) => p.kind === 'wall' && p.code + '_I' === k)));
    if (pts.length < 3) continue;
    const es = cleanStyleName(c.es);
    comps.push({ name: str(c.name, 60), material: str(c.material, 60), kind: COMP_KINDS.includes(c.kind) ? c.kind : 'other', pts, ...(es ? { es } : {}), ...(c.existing === true ? { existing: true } : {}) });
    if (comps.length >= MAX_COMPS) break;
  }
  const name = str(o.name, 80);
  if (!points.length) return null;   // a template with no point places nothing
  const out = { name: name || 'Template', kind: TPL_KINDS.includes(o.kind) ? o.kind : 'pavement', note: str(o.note, 500), check: o.check === true, params, points, components: comps };   // i18n-ignore: a fallback name stored in a file (the UI names it)
  if (typeof o.id === 'string' && /^[a-z]+[0-9a-z-]{0,40}$/.test(o.id)) out.id = o.id;
  if (['example', 'mine', 'file', 'project'].includes(o.source)) out.source = o.source;
  return out;
}

/** The value of a number field: a number, or a param (the use's override first, then the template's own value). */
export function paramValue(tpl, v, overrides = {}) {
  if (fin(v)) return v;
  if (typeof v !== 'string') return NaN;
  const neg = v.startsWith('-'), k = neg ? v.slice(1) : v, sg = neg ? -1 : 1;
  if (overrides && fin(overrides[k])) return sg * overrides[k];
  const p = tpl.params?.find((x) => x.key === k);
  return p ? sg * p.value : NaN;
}

// ---- 0.11 SU.1941: the binding check, and named values by station

const FIELDS_OF = { slope: ['dx', 'slope'], delta: ['dx', 'dz'], vertical: ['dz'], daylight: ['cut', 'fill'], ground: ['dx'], wall: ['dx'] };
const KIND_OF_FIELD = { dx: 'len', dz: 'len', slope: 'slope', cut: 'ratio', fill: 'ratio' };
/**
 * The binding check of a template AS DRAWN (the editor's draft, before cleanTemplate): which number of which point is tied to which
 * param, and what is not tied to anything it should be. cleanTemplate keeps a number field only when it is a number or the key of a
 * param that exists, and otherwise puts the field's default in its place WITHOUT a word (a typo in a key, a param renamed after a
 * point used it): templateProblems runs on the clean template, where 'noparam' can never happen. This one reads the draft.
 *   → { bound: [{ key, kind, value, uses: [{ code, field }] }], problems: [{ code, at, vars }] }
 *   problems: 'badkey' (a param key the file format refuses), 'dupkey', 'missing' (a field names a param the template does not have: the
 *   default is used instead), 'kind' (a param of one kind in a field of another: a slope in a width), 'unused' (no point uses the param:
 *   it cannot be a named value that moves anything).
 */
export function bindingCheck(raw) {
  const problems = [], seen = new Set(), params = [];
  for (const p of Array.isArray(raw?.params) ? raw.params : []) {
    const key = String(p?.key ?? '');
    if (!KEY_RE.test(key)) { problems.push({ code: 'badkey', at: key, vars: { key } }); continue; }
    if (seen.has(key)) { problems.push({ code: 'dupkey', at: key, vars: { key } }); continue; }
    seen.add(key); params.push({ key, kind: PARAM_KINDS.includes(p.kind) ? p.kind : 'len', value: p.value });
  }
  const bound = new Map(params.map((p) => [p.key, { key: p.key, kind: p.kind, value: p.value, uses: [] }]));
  for (const q of Array.isArray(raw?.points) ? raw.points : []) for (const f of FIELDS_OF[q?.kind] || []) {
    const v = q[f];
    if (typeof v !== 'string' || v.trim() === '') continue;
    const key = v.replace(/^-/, '').trim(), b = bound.get(key);
    if (!b) { problems.push({ code: 'missing', at: String(q.code), vars: { field: f, key: v } }); continue; }
    b.uses.push({ code: String(q.code), field: f });
    if (b.kind !== KIND_OF_FIELD[f]) problems.push({ code: 'kind', at: String(q.code), vars: { field: f, key, kind: b.kind, want: KIND_OF_FIELD[f] } });
  }
  for (const b of bound.values()) if (!b.uses.length) problems.push({ code: 'unused', at: b.key, vars: { key: b.key } });
  return { bound: [...bound.values()], problems };
}

export const MAX_NAMED = 8, MAX_NAMED_ROWS = 200;
/** A corridor's named values (untrusted): [{ key (a param key), rows: [{ sta0, sta1, v0, v1 }] }], rows in station order, stop after start. */
export function cleanNamed(list) {
  const out = [];
  for (const n of Array.isArray(list) ? list.slice(0, 64) : []) {
    if (!n || typeof n !== 'object' || !KEY_RE.test(String(n.key)) || out.some((x) => x.key === n.key)) continue;
    const rows = [];
    for (const r of Array.isArray(n.rows) ? n.rows.slice(0, MAX_NAMED_ROWS) : []) {
      if (!r || !fin(r.sta0) || !fin(r.v0) || Math.abs(r.v0) > 1e5) continue;
      const sta1 = fin(r.sta1) && r.sta1 >= r.sta0 ? r.sta1 : r.sta0, v1 = fin(r.v1) && Math.abs(r.v1) <= 1e5 ? r.v1 : r.v0;
      rows.push({ sta0: r.sta0, sta1, v0: r.v0, v1 });
    }
    rows.sort((a, b) => a.sta0 - b.sta0);
    if (rows.length) out.push({ key: n.key, rows });
    if (out.length >= MAX_NAMED) break;
  }
  return out.length ? out : null;
}
/** The value of one named value at a station: inside a row it ramps linearly from v0 at sta0 to v1 at sta1; between rows it keeps
 *  the last row's stop value; before the first row, its start value. null when there are no rows. */
export function namedValueAt(n, sta) {
  const rows = n?.rows || [];
  if (!rows.length) return null;
  if (sta <= rows[0].sta0) return rows[0].v0;
  let held = rows[0].v0;
  for (const r of rows) {
    if (sta < r.sta0) return held;
    if (sta <= r.sta1) return r.sta1 > r.sta0 ? r.v0 + ((r.v1 - r.v0) * (sta - r.sta0)) / (r.sta1 - r.sta0) : r.v1;
    held = r.v1;
  }
  return held;
}
/** Every named value at a station → { key: value } (what evalTemplate takes as `params`, over a use's own). */
export function namedAt(named, sta) {
  const out = {};
  for (const n of named || []) { const v = namedValueAt(n, sta); if (v !== null) out[n.key] = v; }
  return out;
}

/** The end kind of a template: its last top point's kind when that is a daylight, ground or wall point. */
export function endKind(tpl) {
  const tops = (tpl?.points || []).filter((p) => p.top);
  const last = tops[tops.length - 1];
  return last && END_KINDS.has(last.kind) ? last.kind : null;
}

/** What is wrong with a template (for the creation tool; a clean template can still have these). [{ code, at, vars }] */
export function templateProblems(tpl) {
  const out = [];
  if (!tpl) return [{ code: 'empty' }];
  const pts = tpl.points || [];
  if (!pts.length) out.push({ code: 'nopoints' });
  if (tpl.kind !== 'terrain' && !pts.some((p) => p.top)) out.push({ code: 'notop' });
  const tops = pts.filter((p) => p.top);
  tops.forEach((p, i) => { if (END_KINDS.has(p.kind) && i < tops.length - 1) out.push({ code: 'endnotlast', at: p.code }); });
  if (tpl.kind === 'end' && !endKind(tpl)) out.push({ code: 'endnoground' });
  if ((tpl.kind === 'pavement' || tpl.kind === 'site') && endKind(tpl)) out.push({ code: 'pavementends' });
  if (tpl.kind === 'terrain' && !(tpl.components || []).length) out.push({ code: 'terrainnocomp' });
  for (const p of pts) for (const k of ['dx', 'dz', 'slope', 'cut', 'fill']) {
    if (typeof p[k] === 'string' && !tpl.params?.some((x) => x.key === p[k].replace(/^-/, ''))) out.push({ code: 'noparam', at: p.code, vars: { key: p[k] } });
  }
  const r = evalTemplate(tpl, {});
  for (const c of r.comps) if (c.area < 1e-9) out.push({ code: 'flatcomp', at: c.name || String(c.k + 1) });
  return out;
}

/**
 * Work a template out from an origin.
 *   origin {o, z}: where its 0,0 point sits (the corridor: the attach point of the template before it on this side)
 *   ground(o) → z | null: the ground at offset o (none = a preview: ground points sit 1 unit below, daylight a short stub)
 *   cast(from {o,z}, cut, fill) → {o, z, kind} : a side slope to the ground (the corridor's castSlope)
 *   hit(code, what) → { o } | { z } | null    : a target's line for that point (width → its offset, elev → its height)
 * → { pts: Map(code → {o, z, code, kind}), top: [{o, z, code, kind}], attach, end (bool), comps: [{ k, name, material,
 *     kind, poly: [{o,z}], area }], problems: [code…], hits: n }
 */
export function evalTemplate(tpl, { params = {}, origin = { o: 0, z: 0 }, ground = null, cast = null, hit = null, control = null } = {}) {
  const pts = new Map([[ORIGIN, { o: origin.o, z: origin.z, code: ORIGIN, kind: 'origin' }]]);
  const top = [], problems = [], comps = [];
  let hits = 0;
  const V = (v) => paramValue(tpl, v, params);
  const wallComps = [];
  for (const q of tpl.points || []) {
    const b = pts.get(q.from);
    if (!b || !Number.isFinite(b.z)) { problems.push('from'); continue; }
    let o = b.o, z = b.z, kind = q.kind;
    const h = q.target && hit ? hit(q.code, q.target) : null;
    if (h) hits++;
    if (q.kind === 'slope' || q.kind === 'delta') {
      const dx = V(q.dx);
      o = h && q.target === 'width' && Number.isFinite(h.o) ? h.o : b.o + dx;
      z = q.kind === 'slope' ? b.z + (o - b.o) * V(q.slope) : b.z + V(q.dz);
      if (h && q.target === 'elev' && Number.isFinite(h.z)) z = h.z;
    } else if (q.kind === 'vertical') {
      z = h && q.target === 'elev' && Number.isFinite(h.z) ? h.z : b.z + V(q.dz);
    } else if (q.kind === 'daylight') {
      const cut = V(q.cut), fill = V(q.fill);
      if (cast) { const r = cast(b, cut, fill); o = r.o; z = r.z; kind = r.kind === 'off' ? 'off' : 'daylight'; }
      else { o = b.o + fill; z = b.z - 1; kind = 'preview'; }
    } else if (q.kind === 'ground') {
      o = b.o + V(q.dx);
      const g = ground ? ground(o) : null;
      if (g === null || g === undefined) { z = ground ? b.z : b.z - 1; kind = ground ? 'off' : 'preview'; } else z = g;
    } else if (q.kind === 'wall') {
      const T = Math.max(0, V(q.dx));
      const gi = ground ? ground(b.o) : b.z - 3, go = ground ? ground(b.o + T) : b.z - 3;
      if (gi === null || go === null || gi === undefined || go === undefined) {
        const off = { o: b.o + T, z: b.z, code: q.code, kind: 'off' };
        pts.set(q.code + '_I', { o: b.o + T, z: b.z, code: q.code + '_I', kind: 'wall' }); pts.set(q.code, off);
        if (q.top) top.push(pts.get(q.code + '_I'), off);
        continue;
      }
      const cut = go > b.z;
      const inner = cut ? { o: b.o, z: gi } : { o: b.o + T, z: b.z };
      const outer = { o: b.o + T, z: go };
      pts.set(q.code + '_I', { ...inner, code: q.code + '_I', kind: 'wall' });
      pts.set(q.code, { ...outer, code: q.code, kind: ground ? 'wall' : 'preview' });
      top.push(pts.get(q.code + '_I'), pts.get(q.code));
      const poly = cut ? [{ o: b.o, z: b.z }, { o: b.o, z: gi }, { o: b.o + T, z: go }, { o: b.o + T, z: b.z }]
        : [{ o: b.o, z: b.z }, { o: b.o + T, z: b.z }, { o: b.o + T, z: go }, { o: b.o, z: gi }];
      wallComps.push({ name: q.name || '', material: q.material || '', kind: 'wall', poly, wall: q.code, h: Math.abs(go - b.z) });
      continue;
    }
    let mark = '';
    if (control && (q.kind === 'slope' || q.kind === 'delta' || q.kind === 'vertical')) {
      // 0.13 WB.10: a point control (point-controls.js) places this point; the points after it follow it as usual
      const c = control(q, { o, z }, b, pts);
      if (c) {
        if (c.o !== undefined && Number.isFinite(c.o)) { o = c.o; if (q.kind === 'slope') z = b.z + (o - b.o) * V(q.slope); }
        if (c.z !== undefined && Number.isFinite(c.z)) z = c.z;
        mark = c.mark || '';
      }
    }
    if (!Number.isFinite(o) || !Number.isFinite(z)) { problems.push('number'); continue; }
    const p = { o, z, code: q.code, kind, ...(mark ? { ctl: mark } : {}) };
    pts.set(q.code, p);
    if (q.top) top.push(p);
  }
  (tpl.components || []).forEach((c, k) => {
    const poly = c.pts.map((code) => pts.get(code)).filter(Boolean);
    if (poly.length !== c.pts.length || poly.length < 3) return;
    comps.push({ k, name: c.name, material: c.material, kind: c.kind, poly: poly.map((p) => ({ o: p.o, z: p.z })), area: Math.abs(polyArea2(poly)) });
  });
  wallComps.forEach((w, i) => comps.push({ k: (tpl.components || []).length + i, ...w, area: Math.abs(polyArea2(w.poly)) }));
  const last = top[top.length - 1];
  const end = endKind(tpl) !== null;
  return { pts, top, attach: last || pts.get(ORIGIN), end, comps, problems, hits };
}

/** The signed area of a polygon in (o, z) (or (x, y) when given those). */
export function polyArea2(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const px = p.o ?? p.x, pz = p.z ?? p.y, qx = q.o ?? q.x, qz = q.z ?? q.y;
    a += px * qz - qx * pz;
  }
  return a / 2;
}

// ---------------------------------------------------------------------------------------------------- examples
/**
 * Example templates: curb and gutter, sidewalk, two lanes with courses, daylight, ditch, retaining wall, and two terrain
 * templates (topsoil below, pavement on). Every one is check: true — placeholders to edit and have an engineer check,
 * never a standard's or an agency's numbers. Names and notes are text keys the UI translates (tpl.ex.<id>.name / .note).
 */
export function exampleTemplates(units = 'ft') {
  const m = units === 'm';
  const L = (ft, mm) => (m ? mm : ft);   // a length in the project's units
  const P = (key, value, kind = 'len') => ({ key, value, kind });
  const ex = (id, kind, params, points, components) => cleanTemplate({ id: 'ex-' + id, name: 'tpl.ex.' + id + '.name', note: 'tpl.ex.' + id + '.note', kind, check: true, source: 'example', params, points, components }, units);
  return [
    ex('lanes', 'pavement', [P('w', L(12, 3.6)), P('s', -0.02, 'slope'), P('t1', L(0.33, 0.1)), P('t2', L(0.67, 0.2))], [
      { code: 'EOP', from: '0', kind: 'slope', dx: 'w', slope: 's', top: true, target: 'width' },
      { code: 'SUR_C', from: '0', kind: 'vertical', dz: '-t1' },
      { code: 'SUR_E', from: 'EOP', kind: 'vertical', dz: '-t1' },
      { code: 'BAS_C', from: 'SUR_C', kind: 'vertical', dz: '-t2' },
      { code: 'BAS_E', from: 'SUR_E', kind: 'vertical', dz: '-t2' },
    ], [
      { name: 'tpl.ex.lanes.surface', material: 'tpl.mat.asphalt', kind: 'surface', pts: ['0', 'EOP', 'SUR_E', 'SUR_C'] },
      { name: 'tpl.ex.lanes.base', material: 'tpl.mat.aggregate', kind: 'base', pts: ['SUR_C', 'SUR_E', 'BAS_E', 'BAS_C'] },
    ]),
    ex('curb', 'pavement', [P('gw', L(2, 0.6)), P('gs', -0.08, 'slope'), P('ch', L(0.5, 0.15)), P('cw', L(0.5, 0.15)), P('d', L(0.67, 0.2))], [
      { code: 'FL', from: '0', kind: 'slope', dx: 'gw', slope: 'gs', top: true },
      { code: 'TC', from: 'FL', kind: 'delta', dx: L(0.01, 0.003), dz: 'ch', top: true },
      { code: 'BC', from: 'TC', kind: 'slope', dx: 'cw', slope: 0, top: true },
      { code: 'GB', from: '0', kind: 'vertical', dz: '-d' },
      { code: 'BCB', from: 'BC', kind: 'vertical', dz: m ? -0.35 : -1.17 },
    ], [{ name: 'tpl.ex.curb.body', material: 'tpl.mat.concrete', kind: 'concrete', pts: ['0', 'FL', 'TC', 'BC', 'BCB', 'GB'] }]),
    ex('walk', 'pavement', [P('w', L(5, 1.5)), P('s', 0.02, 'slope'), P('t', L(0.33, 0.1))], [
      { code: 'BW', from: '0', kind: 'slope', dx: 'w', slope: 's', top: true, target: 'width' },
      { code: 'BWB', from: 'BW', kind: 'vertical', dz: '-t' },
      { code: 'FWB', from: '0', kind: 'vertical', dz: '-t' },
    ], [{ name: 'tpl.ex.walk.slab', material: 'tpl.mat.concrete', kind: 'concrete', pts: ['0', 'BW', 'BWB', 'FWB'] }]),
    ex('daylight', 'end', [P('cut', 2, 'ratio'), P('fill', 3, 'ratio')], [
      { code: 'DL', from: '0', kind: 'daylight', cut: 'cut', fill: 'fill', top: true },
    ], []),
    ex('ditch', 'end', [P('fw', L(8, 2.4)), P('fs', -0.25, 'slope'), P('b', L(4, 1.2)), P('back', 3, 'ratio')], [
      { code: 'DF', from: '0', kind: 'slope', dx: 'fw', slope: 'fs', top: true },
      { code: 'DB', from: 'DF', kind: 'slope', dx: 'b', slope: 0, top: true },
      { code: 'DL', from: 'DB', kind: 'daylight', cut: 'back', fill: 'back', top: true },
    ], []),
    ex('wall', 'end', [P('t', L(1, 0.3))], [
      { code: 'W', from: '0', kind: 'wall', dx: 't', name: 'tpl.ex.wall.body', material: 'tpl.mat.concrete' },
    ], []),
    ex('topsoil', 'terrain', [P('t', L(0.5, 0.15))], [
      { code: 'A', from: '0', kind: 'delta', dx: 1, dz: 0 },
      { code: 'B', from: 'A', kind: 'vertical', dz: '-t' },
      { code: 'C', from: '0', kind: 'vertical', dz: '-t' },
    ], [{ name: 'tpl.ex.topsoil.layer', material: 'tpl.mat.topsoil', kind: 'topsoil', pts: ['0', 'A', 'B', 'C'] }]),
    ex('gravel', 'terrain', [P('t', L(0.5, 0.15))], [   // 0.13 FX.779: a gravel course under the surface (the pad's top, say)
      { code: 'A', from: '0', kind: 'delta', dx: 1, dz: 0 },
      { code: 'B', from: 'A', kind: 'vertical', dz: '-t' },
      { code: 'C', from: '0', kind: 'vertical', dz: '-t' },
    ], [{ name: 'tpl.ex.gravel.layer', material: 'tpl.mat.gravel', kind: 'base', pts: ['0', 'A', 'B', 'C'] }]),
    ex('parking', 'terrain', [P('base', L(1, 0.3)), P('pave', L(5 / 12, 0.125))], [
      { code: 'A', from: '0', kind: 'delta', dx: 1, dz: 0 },
      { code: 'B1', from: '0', kind: 'vertical', dz: 'base' },
      { code: 'B2', from: 'A', kind: 'vertical', dz: 'base' },
      { code: 'S1', from: 'B1', kind: 'vertical', dz: 'pave' },
      { code: 'S2', from: 'B2', kind: 'vertical', dz: 'pave' },
    ], [
      { name: 'tpl.ex.parking.base', material: 'tpl.mat.aggregate', kind: 'base', pts: ['0', 'A', 'B2', 'B1'] },
      { name: 'tpl.ex.parking.surface', material: 'tpl.mat.asphalt', kind: 'surface', pts: ['B1', 'B2', 'S2', 'S1'] },
    ]),
    // 0.15 FX.1300: the seed for pavement designed to the finished grade: the 0,0 point is the TOP LEFT of the template (the top of the surface course),
    // the surface course lies below it and the base course below that; cut and fill of a template on the finished grade is worked out to the bottom of the base.
    ex('belowpave', 'terrain', [P('pave', L(5 / 12, 0.125)), P('base', L(1, 0.3))], [
      { code: 'A', from: '0', kind: 'delta', dx: 1, dz: 0 },
      { code: 'S1', from: '0', kind: 'vertical', dz: '-pave' },
      { code: 'S2', from: 'A', kind: 'vertical', dz: '-pave' },
      { code: 'B1', from: 'S1', kind: 'vertical', dz: '-base' },
      { code: 'B2', from: 'S2', kind: 'vertical', dz: '-base' },
    ], [
      { name: 'tpl.ex.belowpave.surface', material: 'tpl.mat.asphalt', kind: 'surface', pts: ['0', 'A', 'S2', 'S1'] },
      { name: 'tpl.ex.belowpave.base', material: 'tpl.mat.aggregate', kind: 'base', pts: ['S1', 'S2', 'B2', 'B1'] },
    ]),
  ].filter(Boolean);
}
// ---------------------------------------------------------------------------------------------------- files
/** The template library as a file: { format, version, templates }. */
export function templatesFile(list) {
  return { format: TPL_FORMAT, version: TPL_VERSION, templates: (list || []).map(({ source, ...t }) => t) };
}
/** Read a template file (untrusted). → { templates, notes: [{ code, vars }] } */
export function readTemplatesFile(obj, units = 'ft') {
  if (!obj || obj.format !== TPL_FORMAT) return { templates: [], notes: [{ code: 'notfile' }] };
  if (obj.version !== TPL_VERSION) return { templates: [], notes: [{ code: 'newer', vars: { v: String(obj.version).slice(0, 10) } }] };
  const list = Array.isArray(obj.templates) ? obj.templates.slice(0, MAX_TEMPLATES) : [];
  const templates = list.map((x) => cleanTemplate(x, units)).filter(Boolean).map((x) => ({ ...x, source: 'file' }));
  const notes = templates.length < (Array.isArray(obj.templates) ? obj.templates.length : 0) ? [{ code: 'dropped', vars: { n: obj.templates.length - templates.length } }] : [];
  return { templates, notes };
}

// ---------------------------------------------------------------------------------------------------- corridor regions
/** One use of a template on one side: { tpl (id), params: { key: number }, targets: { CODE: from } } (from as corridor.js cleanTargets). */
export function cleanUse(u, ids) {
  if (!u || typeof u !== 'object' || typeof u.tpl !== 'string' || !ids.has(u.tpl)) return null;
  const params = {};
  if (u.params && typeof u.params === 'object') for (const [k, v] of Object.entries(u.params).slice(0, MAX_PARAMS)) if (KEY_RE.test(k) && fin(v) && Math.abs(v) < 1e5) params[k] = v;
  const targets = {};
  if (u.targets && typeof u.targets === 'object') for (const [k, f] of Object.entries(u.targets).slice(0, 8)) {
    if (!CODE_RE.test(k) || !f || typeof f !== 'object') continue;
    const id = String(f.id ?? '');
    if (f.kind === 'feature' && /^f\d{1,16}$/.test(id)) targets[k] = { kind: 'feature', id };
    else if (f.kind === 'corridor' && /^a\d{1,16}$/.test(id) && typeof f.line === 'string' && /^[A-Z][A-Z0-9_]{0,24}$/.test(f.line)) targets[k] = { kind: 'corridor', id, line: f.line };
    else if (f.kind === 'alignment' && /^a\d{1,16}$/.test(id)) targets[k] = { kind: 'alignment', id };   // 0.13.2 #2598
    else if (f.kind === 'offset' && /^oa\d{1,16}$/.test(id)) targets[k] = { kind: 'offset', id };
  }
  const ctl = cleanCtl(u.ctl);   // 0.13 WB.10: point controls (alignment, super elevation)
  return { tpl: u.tpl, ...(Object.keys(params).length ? { params } : {}), ...(Object.keys(targets).length ? { targets } : {}), ...(ctl ? { ctl } : {}) };
}
/** The regions of a corridor: [{ from (station), L: { uses: [use], end: use | null }, R: {…} }], sorted by station, one per station. */
export function cleanRegions(list, ids) {
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const r of list.slice(0, 200)) {
    if (!r || typeof r !== 'object' || !fin(r.from)) continue;
    const side = (s) => { const o = { uses: (Array.isArray(s?.uses) ? s.uses.slice(0, MAX_USES) : []).map((u) => cleanUse(u, ids)).filter(Boolean), end: cleanUse(s?.end, ids) }; if (s?.noEnd === true && !o.end) o.noEnd = true; return o; };   // 0.13.2 #2564: noEnd = the side stops at the outer edge of its last template (no daylight)
    if (out.some((x) => Math.abs(x.from - r.from) < 1e-6)) continue;
    const L = side(r.L), R = side(r.R);
    if (!L.uses.length && !L.end && !R.uses.length && !R.end) continue;   // nothing left to build (its templates are gone)
    out.push({ from: r.from, L, R });
    if (out.length >= MAX_REGIONS) break;
  }
  out.sort((a, b) => a.from - b.from);
  return out.length ? out : null;
}
/** The region a station falls in: the last one starting at or before it (−1 before the first). */
export function regionAt(regions, sta) {
  let k = -1;
  for (let i = 0; i < (regions || []).length; i++) if (regions[i].from <= sta + 1e-9) k = i;
  return k;
}

// ---------------------------------------------------------------------------------------------------- terrain templates
/** A terrain template's layers: each component's height range above (+) or below (−) the 0,0 point, top down. */
export function terrainLayers(tpl, params = {}) {
  const r = evalTemplate(tpl, { params });
  return r.comps.map((c) => {
    const zs = c.poly.map((p) => p.z);
    const top = Math.max(...zs), bottom = Math.min(...zs);
    return { k: c.k, name: c.name, material: c.material, kind: c.kind, top, bottom, t: top - bottom };
  }).filter((L) => L.t > 1e-9).sort((a, b) => b.top - a.top);
}

/** Point in polygon (x, y). */
function inside(x, y, poly) { return pointInPolygon(x, y, poly); }
/**
 * A terrain template draped on a surface inside a plan shape (clip = [{x,y}], or null = the whole surface's extent). Sampled
 * on a grid of `cell` (default: about 20 000 cells over the shape): plan area = cells on the surface × cell², sloped area adds
 * each cell's slope (from the surface on either side), volume = plan area × the layer's thickness (thickness is measured
 * straight up and down, so a draped layer's volume is its plan area × thickness exactly; only the area is sampled).
 * → { ok, cells, cell, planArea, slopedArea, shapeArea, layers: [{ …terrainLayers row, volume, planArea, slopedArea }] }
 */
export function terrainQuantities(surface, clip, tpl, params = {}, { cell, ground } = {}) {
  const layers = terrainLayers(tpl, params);
  if (!surface) return { ok: false, why: 'noground', layers: [] };
  const b = surface.bounds;
  // 0.13 FX.779: clip = a polygon, null (the whole surface) or a region { inc, exc } of several shapes, each outside or a hole (terrain-regions.js)
  const R = clip && clip.inc ? clip : null;
  const rb = R ? regionBounds(R) : null;
  const poly = !R && clip && clip.length >= 3 ? clip : null;
  const box = rb || { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  if (poly) for (const p of poly) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  else { x0 = box.minX; y0 = box.minY; x1 = box.maxX; y1 = box.maxY; }
  const hole = (x, y) => (R ? !regionHas(R, x, y) : poly ? !inside(x, y, poly) : false);
  const boxArea = (x1 - x0) * (y1 - y0);
  const shapeArea = poly ? Math.abs(polyArea2(poly)) : boxArea;
  if (!(shapeArea > 0)) return { ok: false, why: 'noshape', layers: [] };
  const c = cell > 0 ? cell : Math.sqrt(shapeArea / 20000);
  // 0.15 FX.1300: with `ground` (the existing ground) and the template on the finished grade, cut and fill are worked out twice over the same cells: to the finished
  // grade (the old figure) and to the SUBGRADE, the bottom of the template's lowest component (finished grade + the lowest bottom; a template that lies on the grade has its bottom at 0).
  const low = layers.length ? Math.min(0, ...layers.map((L) => L.bottom)) : 0;
  const gr = ground && ground !== surface ? { depth: -low, cutFG: 0, fillFG: 0, cutSub: 0, fillSub: 0 } : null;
  let n = 0, sloped = 0, nShape = 0;
  const h = c / 2;
  for (let y = y0 + h; y < y1; y += c) for (let x = x0 + h; x < x1; x += c) {
    if (hole(x, y)) continue;
    nShape++;
    const z = surface.elevationAt(x, y);
    if (z === null || z === undefined || !Number.isFinite(z)) continue;
    n++;
    if (gr) {
      const zg = ground.elevationAt(x, y);
      if (zg !== null && zg !== undefined && Number.isFinite(zg)) {
        const dF = z - zg, dS = z + low - zg;   // + = fill, − = cut (per cell, times its area below)
        if (dF >= 0) gr.fillFG += dF; else gr.cutFG -= dF;
        if (dS >= 0) gr.fillSub += dS; else gr.cutSub -= dS;
      }
    }
    const zx1 = surface.elevationAt(x + h, y), zx0 = surface.elevationAt(x - h, y), zy1 = surface.elevationAt(x, y + h), zy0 = surface.elevationAt(x, y - h);
    const gx = Number.isFinite(zx1) && Number.isFinite(zx0) ? (zx1 - zx0) / c : 0, gy = Number.isFinite(zy1) && Number.isFinite(zy0) ? (zy1 - zy0) / c : 0;
    sloped += Math.sqrt(1 + gx * gx + gy * gy);
  }
  const planArea = n * c * c, slopedArea = sloped * c * c;
  if (gr) for (const k of ['cutFG', 'fillFG', 'cutSub', 'fillSub']) gr[k] *= c * c;
  return { ok: n > 0, why: n > 0 ? '' : 'offground', ...(gr ? { grade: gr } : {}), cells: n, cell: c, planArea, slopedArea, shapeArea: R ? nShape * c * c : shapeArea,
    layers: layers.map((L) => ({ ...L, planArea, slopedArea, volume: planArea * L.t, where: L.bottom >= -1e-9 ? 'on' : L.top <= 1e-9 ? 'below' : 'both' })) };
}
