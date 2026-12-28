/* SPDX-License-Identifier: Apache-2.0 */
/**
 * element-scene.js — element styles (element-styles.js) on the plan scene. No DOM. Screen, PDF, DXF and DWG draw from the
 * same scene, so one pass styles all four.
 *
 *   An item says which style draws it with  it.st = { type, name, existing }.
 *   applyElementStyles(scene, styles, { mmPerUnit }) → scene: each tagged item takes its plan view's color, weight (mm),
 *     dashes, layer and text height; a filled closed line gets a fill; styled points become markers. A blank view leaves the
 *     item exactly as it was. What the DXF and DWG writers need is left on the item as it.dxf = { color, ltype, lw }.
 *   dxfLinetypes(mmPerUnit) → [{ name, description, pattern }] pattern in drawing units (+ dash, − gap)
 *   tagSurface(items, es, existing) — the shown surface's items (by their layer)
 */
import { viewOf, LINETYPES, ownershipType } from './element-styles.js';
import { nearestAci } from './dwg/model.js';

const aciOf = (c) => nearestAci(parseInt(c.slice(1), 16));
const DEF_MARK = '#808080';
export const LINETYPE_NAMES = { continuous: 'CONTINUOUS', dashed: 'DASHED', hidden: 'HIDDEN', center: 'CENTER', phantom: 'PHANTOM', dotted: 'DOT', dashdot: 'DASHDOT' };

export function dxfLinetypes(mmPerUnit) {
  return Object.entries(LINETYPES).filter(([, p]) => p.length).map(([k, p]) => ({ name: LINETYPE_NAMES[k], description: k, pattern: p.map((v, i) => ((i % 2 ? -v : v) / mmPerUnit)) }));
}

export const viewIsBlank = (v) => !v || Object.keys(v).every((k) => k === 'more');

/** What the shown surface's display panel styles, by plan layer: [type after "Surface ", which dropdown]. */
const SURFACE_LAYERS = {
  'C-TOPO-MAJR': ['Surface contour major', 'contours'], 'C-TOPO-MINR': ['Surface contour minor', 'contours'], 'C-TOPO-TEXT': ['Surface contour major', 'labels'],
  'C-TOPO-TINN': ['Surface triangles', 'triangles'], 'C-TOPO-BNDY': ['Surface boundary', 'edge'], 'C-TOPO-SLOP': ['Surface slope arrows', 'slopes'],
  'C-TOPO-BRKL': ['Surface breaklines', 'breaklines'], 'V-NODE': ['Surface points', 'points'], 'V-NODE-TEXT': ['Point name', 'pointLabels'],
};
/** es: the display's { surface, contours, labels, … } names ('' or absent = the surface's own name, else Default). `existing`: the
 *  existing ground is shown. Points stay as they are unless a style was picked for them (their ready Existing look is gray). */
export function tagSurface(items, es = {}, existing = false) {
  for (const it of items) {
    if (it.st || !Object.hasOwn(SURFACE_LAYERS, it.layer)) continue;
    const [type, key] = SURFACE_LAYERS[it.layer], name = es[key] || es.surface || '';
    const points = key === 'points' || key === 'pointLabels';
    it.st = { type, name, existing: existing && (!points || !!name) };
  }
}

const mark = (groups, x, y, z, key, make) => {
  let g = groups.get(key);
  if (!g) groups.set(key, (g = { ...make(), x: [], y: [], z: [] }));
  g.x.push(x); g.y.push(y); g.z.push(z || 0);
};

export function applyElementStyles(scene, styles, { mmPerUnit = 1 } = {}) {
  const src = new Map(scene.layers.map((l) => [l.name, l]));
  const added = new Map();
  const unit = 1 / mmPerUnit;
  const toLayer = (it, view) => {
    if (!view.layer || view.layer === it.layer) return;
    if (!src.has(view.layer) && !added.has(view.layer)) {
      const from = src.get(it.layer);
      added.set(view.layer, { name: view.layer, token: from?.token || 'ink2', aci: view.color ? aciOf(view.color) : from?.aci ?? 7, label: view.layer });
    }
    it.layer = view.layer;
  };
  const out = [], fills = [], groups = new Map();
  for (const it of scene.items) {
    const st = it.st;
    if (!st) { out.push(it); continue; }
    const type = st.type === 'Ownership' ? ownershipType(styles, st.name) : st.type;   // a parcel may take any ownership line
    const view = viewOf(styles, type, st.name || (st.type === 'Ownership' ? 'Parcel line' : ''), st.existing, 'plan');
    if (viewIsBlank(view)) { out.push(it); continue; }
    if (it.kind === 'point' || it.kind === 'points') {
      const symbol = view.pointSymbol || '', color = view.color || '';
      if (!symbol && !color && !view.pointScale && !view.layer) { out.push(it); continue; }
      const marker = { kind: symbol || 'cross', size: (view.pointScale || 1) * 2, color: color || DEF_MARK };
      const holder = { layer: it.layer };
      toLayer(holder, view);
      const key = holder.layer + '|' + marker.kind + '|' + marker.size + '|' + marker.color;
      const make = () => ({ layer: holder.layer, kind: 'markers', marker, color: marker.color, unit });
      if (it.kind === 'point') mark(groups, it.x, it.y, it.z, key, make);
      else {
        const t = it.table;
        let i = 0;
        for (const p of t) { if (!it.skip || !it.skip[i]) mark(groups, p.x, p.y, Number.isFinite(p.z) ? p.z : 0, key, make); i++; }
      }
      continue;
    }
    out.push(it);
    toLayer(it, view);
    if (it.kind === 'markers') {
      const color = view.color || it.color, kind = view.pointSymbol || it.marker.kind, size = view.pointScale ? view.pointScale * 2 : it.marker.size;
      it.marker = { kind, size, color }; it.color = color;
      continue;
    }
    if (view.color) it.color = view.color;
    if (it.kind === 'text') {
      if (view.textHeight) it.mm = view.textHeight;
      if (view.textFont) it.font = view.textFont;
      if (view.color) it.dxf = { color: aciOf(view.color) };
      continue;
    }
    if (it.kind !== 'poly' && it.kind !== 'arc' && it.kind !== 'segs') continue;
    if (view.weight) it.width = view.weight;
    if (it.kind === 'segs') continue;
    if (view.linetype) { it.dash = LINETYPES[view.linetype]; delete it.dashed; }
    else if (it.dashed && (view.color || view.weight)) it.dash = LINETYPES.dashed;
    const dxf = {};
    if (view.color) dxf.color = aciOf(view.color);
    if (view.linetype) dxf.ltype = LINETYPE_NAMES[view.linetype];
    if (view.weight) dxf.lw = Math.round(view.weight * 100);
    if (Object.keys(dxf).length) it.dxf = dxf;
    if (view.fill && it.kind === 'poly' && it.closed && it.pts.length > 2) fills.push({ layer: it.layer, kind: 'fill', pts: it.pts, color: view.fillColor || view.color || DEF_MARK, strength: 100 - (view.transparency ?? 60) });
  }
  scene.items = fills.length || groups.size ? [...fills, ...out, ...groups.values()] : out;
  if (added.size) scene.layers = [...scene.layers, ...added.values()];
  return scene;
}

/** A template corridor's (or feature template's) point codes that have an element style: { code: st }, or null. */
export function codeStyles(templates) {
  const out = {};
  let any = false;
  for (const tpl of templates || []) for (const p of tpl.points || []) if (p.es || p.existing) { out[p.code] = { type: 'Template feature', name: p.es || '', existing: !!p.existing }; any = true; }
  return any ? out : null;
}
/** A corridor line's key ('FL2_L.3') → its point's style (a repeated point 'FL2' takes 'FL' when it has none of its own). */
export function lineStyle(codes, key) {
  if (!codes) return null;
  const code = String(key).replace(/_[LR](\.\d+)?$/, '');
  return (Object.hasOwn(codes, code) && codes[code]) || (Object.hasOwn(codes, code.replace(/\d+$/, '')) && codes[code.replace(/\d+$/, '')]) || null;
}

/* ---------- the other views: profile, cross section, 3D ---------- */

/** A style's look in one view for the views that paint their own lines: { color, weight (mm), dash (mm), fill, fillColor, alpha },
 *  only what the style sets; null when it sets nothing. */
export function lookOf(styles, type, name, existing, view) {
  const v = viewOf(styles, type === 'Ownership' ? ownershipType(styles, name) : type, name, existing, view);
  if (viewIsBlank(v)) return null;
  const out = {};
  if (v.color) out.color = v.color;
  if (v.weight) out.weight = v.weight;
  if (v.linetype) out.dash = LINETYPES[v.linetype];
  if (v.fill) { out.fill = v.fillColor || v.color || DEF_MARK; out.alpha = 1 - (v.transparency ?? 60) / 100; }
  return Object.keys(out).length ? out : null;
}
/** A canvas look: [color, width px, dash px] from a look (mm) and what the view would use without one. */
export const PX_MM = 96 / 25.4;
export const strokeOf = (look, color, width, dash) => [look?.color || color, look?.weight ? Math.max(0.8, look.weight * PX_MM) : width, look?.dash ? look.dash.map((v) => v * PX_MM) : dash];

/** The profile view's looks: the existing ground, the active and the other profiles, the feature lines that cross. */
export function profileLooks(state, styles, a) {
  const of = (type, name, existing) => lookOf(styles, type, name, existing, 'profile');
  // s-3194: a profile drawn in a "Profile <color>" line style takes the same color style on its VPI, VPC and VPT points and
  // labels, so two profiles read apart on one grid (null = the profile's line is not one of those)
  const annot = (es) => (/^Profile [A-Z]/.test(es || '') ? Object.fromEntries(['VPI', 'VPC', 'VPT'].flatMap((p) => [   // i18n-ignore: stored names
    [p.toLowerCase() + 'Data', of('Profile ' + p + ' data', es, !!a?.existing)], [p.toLowerCase() + 'Point', of('Profile ' + p + ' point', es, !!a?.existing)]])) : null);
  return {
    activeAnnot: annot(a?.profEs),
    annot: Object.fromEntries((a?.profiles || []).map((p) => [p.id, annot(p.es)])),
    eg: of('Surface profile and section display', state.display?.es?.surface, true),
    active: of('Profile line', a?.profEs, !!a?.existing),
    profiles: Object.fromEntries((a?.profiles || []).map((p) => [p.id, of('Profile line', p.es, !!a.existing)])),
    features: Object.fromEntries((state.features || []).map((f) => [f.id, of('Linear feature', f.es, !!f.existing)])),
  };
}

/** The cross section's looks: the two surfaces, the pavement courses and components by their component's name, the template
 *  points' dots by their point code. */
export function sectionLooks(state, styles) {
  const of = (type, name, existing) => lookOf(styles, type, name, existing, 'section');
  const name = state.display?.es?.surface, comps = {};
  for (const tpl of state.templates || []) for (const c of tpl.components || []) if (c.es || c.existing) { const l = of('Template Component', c.es, !!c.existing); if (l) comps[c.name] = l; }
  const codes = codeStyles(state.templates);
  return {
    ground: of('Surface profile and section display', name, true), design: of('Surface profile and section display', name, false), comps,
    mark: (code) => { const st = lineStyle(codes, code); return st ? of(st.type, st.name, st.existing) : null; },
  };
}

/** The 3D view's line sets with each element's own color (3D draws no weights or dashes). Sets whose segments belong to
 *  elements are split by color; the shown surfaces' lines take the surface styles. */
export function styleLines3D(lines, state, styles) {
  const color = (type, name, existing) => lookOf(styles, type, name, existing, 'view3d')?.color || null;
  const byId = (list) => new Map((list || []).map((x) => [x.id, x]));
  const features = byId(state.features), alignments = byId(state.alignments), pads = byId(state.pads);
  const ofOwner = (ow, key) => {
    if (ow?.kind === 'feature') { const f = features.get(ow.id); return f && color('Linear feature', f.es, f.existing); }
    if (ow?.kind === 'alignment') { const a = alignments.get(ow.id); return a && color('Alignment line', a.es, a.existing); }
    if (ow?.kind === 'pad') { const p = pads.get(ow.id); return p && color(key === 'daylight' ? 'Pad daylight' : 'Pad top', key === 'daylight' ? p.esDay : p.es, p.existing); }
    return null;
  };
  const SURFACE = { major: ['Surface contour major', 'contours'], minor: ['Surface contour minor', 'contours'], tin: ['Surface triangles', 'triangles'], edge: ['Surface boundary', 'edge'] };
  const es = state.display?.es || {};
  const terrains = byId(state.terrains), codes = codeStyles(state.templates);
  const out = [];
  // Points that sit on each other give lines on each other (a curb's flowline and a shoulder of no width): the styled one is the one seen.
  const along = (p, k) => Array.from({ length: 6 }, (_, i) => Math.round(p[k * 6 + i] * 1e3)).join(',');
  const styledAt = new Set();
  if (codes) for (const l of lines) for (let k = 0; l.segCode && k < l.segCode.length; k++) {
    const st = lineStyle(codes, l.segCode[k]);
    if (st && color(st.type, st.name, st.existing)) styledAt.add(along(l.positions, k));
  }
  for (const l of lines) {
    const tm = /^tn:(.+)-(major|minor|tin|edge)$/.exec(l.key);   // a terrain shown on its own: its own item styles
    if (tm) {
      const [, part] = SURFACE[tm[2]], tn = terrains.get(tm[1]), c = tn && color('Terrain' + SURFACE[tm[2]][0].slice('Surface'.length), tn.es?.[part] || tn.es?.surface, !!tn.existing);
      out.push(c ? { ...l, color: c } : l);
      continue;
    }
    if (l.segCode) {   // corridor lines: each by its template point's Template feature style
      const { segCode, ...line } = l;
      const parts = new Map();
      if (codes) for (let k = 0; k < segCode.length; k++) {
        const st = lineStyle(codes, segCode[k]), own = st && color(st.type, st.name, st.existing), c = own || line.color;
        if (!own && styledAt.has(along(line.positions, k))) continue;
        let p = parts.get(c);
        if (!p) parts.set(c, (p = []));
        for (let i = 0; i < 6; i++) p.push(line.positions[k * 6 + i]);
      }
      if (!codes || (!styledAt.size && parts.size === 1 && parts.has(line.color))) out.push(line);
      else for (const [c, pos] of parts) out.push({ ...line, color: c, positions: new Float32Array(pos) });
      continue;
    }
    const m = /^(eg|fg)-(major|minor|tin|edge)$/.exec(l.key);
    if (m) {
      const [type, part] = SURFACE[m[2]], c = color(type, es[part] || es.surface, m[1] === 'eg');
      out.push(c ? { ...l, color: c } : l);
      continue;
    }
    if (!l.owners) { out.push(l); continue; }
    const want = l.owners.map((ow) => ofOwner(ow, l.key));
    if (!want.some(Boolean)) { out.push(l); continue; }
    const parts = new Map();
    for (let k = 0; k < l.segOwner.length; k++) {
      const c = want[l.segOwner[k]] || l.color;
      let p = parts.get(c);
      if (!p) parts.set(c, (p = { pos: [], own: [] }));
      for (let i = 0; i < 6; i++) p.pos.push(l.positions[k * 6 + i]);
      p.own.push(l.segOwner[k]);
    }
    for (const [c, p] of parts) out.push({ ...l, color: c, positions: new Float32Array(p.pos), segOwner: new Uint32Array(p.own) });
  }
  return out;
}

/** The 3D view's solids with their element styles' colors: a template component (a corridor's component solid) and a pad's
 *  retaining walls (the Pad wall style). Each gives a color, or null to keep the solid's own. */
export function bodyLooks3D(state, styles) {
  const look = (type, name, existing) => lookOf(styles, type, name, existing, 'view3d');
  const templates = new Map((state.templates || []).map((t) => [t.id, t])), pads = new Map((state.pads || []).map((p) => [p.id, p]));
  return {
    component: (cp) => {
      const c = templates.get(cp.tpl)?.components?.find((x) => x.name === cp.name);
      if (!c || (!c.es && !c.existing)) return null;
      const l = look('Template Component', c.es, !!c.existing), v = viewOf(styles, 'Template Component', c.es, !!c.existing, 'view3d');
      return v.fillColor || l?.color || null;
    },
    wall: (owner) => {
      const p = owner?.kind === 'pad' ? pads.get(owner.id) : null;
      return p ? look('Pad wall', p.esWall, !!p.existing)?.color || null : null;
    },
  };
}
