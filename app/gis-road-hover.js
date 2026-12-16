/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gis-road-hover.js — the name of a street or path under the pointer on the plan (0.14 MW.585), in a Bootstrap tooltip at the pointer. Only the layers
 * "Address to site" made from the map's roads, and its water and green areas (0.15 MW.799), are asked; the GIS module is loaded the first time there are such
 * layers. Over an area with no name (a lawn inside a park) the smallest named area holding the point is said.
 *
 *   roadHover({ host, project(), view }) → { move(clientEvent, localPoint), hide() }
 */
const isRoadLayer = (l) => l.visible !== false && l.source?.format === 'OpenStreetMap' && l.fields?.some((f) => f.name === 'HIGHWAY' || f.name === 'AREA_KIND');
const inRing = (x, y, r) => { let k = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) k = !k; } return k; };
const span = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += (p[0] - r[0][0]) * (q[1] - r[0][1]) - (q[0] - r[0][0]) * (p[1] - r[0][1]); } return Math.abs(a); };
/** The name of the smallest named area holding (x, y), holes left out; '' when none. */
export function areaNameAt(layers, features, x, y) {
  let name = '', best = Infinity;
  for (const l of layers) {
    if (!l.fields.some((f) => f.name === 'AREA_KIND')) continue;
    for (const f of features(l.id) || []) {
      if (!f.p?.NAME || f.g?.t !== 'pg') continue;
      for (const poly of f.g.c) {
        if (!inRing(x, y, poly[0]) || poly.slice(1).some((h) => inRing(x, y, h))) continue;
        const a = span(poly[0]);
        if (a < best) { best = a; name = String(f.p.NAME); }
      }
    }
  }
  return name;
}

export function roadHover({ host, project, view }) {
  let tip = null, GL = null, asked = false, waiting = false, last = null;
  const hide = () => { last = null; if (tip) { tip.remove(); tip = null; } };
  function show() {
    if (!last) return;
    const P = project(), roads = (P?.state?.gis?.layers || []).filter(isRoadLayer);
    if (!roads.length) { hide(); return; }
    if (!GL) {
      if (!asked) { asked = true; import('./gis-layers.js').then((m) => { GL = m; show(); }).catch(() => { asked = false; }); }
      return;
    }
    const { s, x, y } = last, a = view.toWorld(s.x, s.y), b = view.toWorld(s.x + 6, s.y), tol = Math.hypot(b.x - a.x, b.y - a.y);
    const hit = GL.pickFeature(P, a.x, a.y, tol);
    const name = (hit && roads.some((l) => l.id === hit.layer) ? String(P.gisFeatures.get(hit.layer)?.[hit.i]?.p?.NAME || '') : '')
      || areaNameAt(roads, (id) => P.gisFeatures.get(id), a.x, a.y);
    if (!name) { if (tip) { tip.remove(); tip = null; } return; }
    if (!tip) {
      tip = document.createElement('div'); tip.className = 'tooltip bs-tooltip-top show'; tip.setAttribute('role', 'tooltip'); tip.dataset.roadTip = '';
      tip.style.cssText = 'position:fixed;pointer-events:none;transform:translate(-50%,-100%)';
      const inner = document.createElement('div'); inner.className = 'tooltip-inner'; tip.append(inner);
      document.body.append(tip);
    }
    tip.firstChild.textContent = name;
    tip.style.left = x + 'px'; tip.style.top = (y - 12) + 'px';
  }
  host.addEventListener('pointerdown', hide, true);
  host.addEventListener('pointerleave', hide);
  host.addEventListener('wheel', hide, { passive: true });
  return {
    hide,
    move(e, s) {   // one look per frame
      last = { s, x: e.clientX, y: e.clientY };
      if (!waiting) { waiting = true; requestAnimationFrame(() => { waiting = false; show(); }); }
    },
  };
}
