/* SPDX-License-Identifier: Apache-2.0 */
/**
 * render-site.js — CivilCraft's adapter for the shared renderer (render/render-core.js header says what a scene is): the 3D site as
 * site3d.js builds it becomes that plain scene. No DOM; three.js is handed in. Used by the Render dialog (render-civil.js) and by the
 * hand-off to outside engines (handoff-civil.js).
 *
 * The stage: Z up, METRES, TRUE SCALE (the view's vertical exaggeration is never applied), east = +X, north = +Y, the middle of the site
 * at x = y = 0 and the lowest ground at z = 0.
 *
 *   renderShow(show) → the Show choices a picture takes: the as-built ground (existing clipped + proposed) and the solid things, no lines
 *   buildRenderSite({ project, species, show }) → { site (buildSite3D at true scale, no plants), plants, egSurface, units, m }
 *   siteRenderScene(THREE, built, { view, detail, budget }) → render scene + { stats, dispose() }
 *       view   = { eye, target, fov, persp, exag, origin } : the 3D view's camera (its local, exaggerated space; `origin` of that scene)
 *       detail = the detail.js module (detailed trees and shrubs) or null (the view's simple forms)
 *       budget = the most triangles the plants may add up to, every placement counted (null: no limit; engines that expand instances)
 */
import { siteInput, buildSite3D, surfaceMesh } from './site3d.js';
import { proto, plantParts, LANDSCAPE_COLORS } from './site3d-landscape.js';
import { rotateQ } from './site3d-rail.js';
import { isAreaLayer, AREA_FIELD } from './site-areas-place.js';
import { triangulate } from './massing.js';
import { planarUV } from './render/materials.js';
import { Camera } from './camera.js';
import { invert } from './vec.js';

export const METERS = { ft: 1200 / 3937, m: 1 };
/** Looks that are not library materials and want their own finish (the dialog's Materials list can change them). */
export const WATER = '#2b5468', SOLAR = '#1c2a45', ASPHALT = '#4a4d52';
export const OWN_LOOKS = { [WATER]: 'glossy', [SOLAR]: 'glossy' };
const LIFT = { cbodies: 0.03, walls: 0.02, hardscape: 0.04, templates: 0.015, ballast: 0.03, solar: 0, rails: 0 };
const HEX = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; };

/** Road and hardscape vertex colors → materials (the colors site3d gives them). */
const BY_COLOR = {
  '#34373b': ASPHALT, '#4a4d52': ASPHALT, [LANDSCAPE_COLORS.asphalt]: ASPHALT, [LANDSCAPE_COLORS.concrete]: 'mat:concrete', [LANDSCAPE_COLORS.walk]: 'mat:concrete',
  [LANDSCAPE_COLORS.kerb]: 'mat:concrete', [LANDSCAPE_COLORS.ramp]: 'mat:concrete', [LANDSCAPE_COLORS.steps]: 'mat:concrete', [LANDSCAPE_COLORS.wall]: 'mat:block-gray',
  [LANDSCAPE_COLORS.paving]: 'mat:stone-limestone', [LANDSCAPE_COLORS.path]: 'mat:gravel', [LANDSCAPE_COLORS.strip]: 'mat:grass', '#8aa05a': 'mat:grass', '#a9abae': 'mat:gravel', '#8f8b82': 'mat:gravel', '#a79f8c': 'mat:gravel',
};

export function renderShow(show) {
  const s = { ...show, contours: false, triangles: false, boundary: false, breaklines: false, alignments: false, corridors: false, pads: false, points: false, gis: false, labels: false, spots: false, plants: false, proposed: false, egclip: false };
  const ground = show.eg || show.egclip, design = show.fg || show.proposed;
  s.eg = ground || !design; s.fg = design || !ground;
  return s;
}

/** Has surface `a` a height at the middle of every triangle of `b`? */
function covers(a, b) {
  const { X, Y, tris } = b;
  for (let t = 0; t < tris.length; t += 3) {
    const i = tris[t], j = tris[t + 1], k = tris[t + 2];
    if (!Number.isFinite(a.elevationAt((X[i] + X[j] + X[k]) / 3 + b.ox, (Y[i] + Y[j] + Y[k]) / 3 + b.oy, 1e-6))) return false;
  }
  return true;
}

export function buildRenderSite({ project, species = null, show }) {
  const input = siteInput(project, { species, ownModels: true });
  let s = renderShow(show);
  // the ground as built: the graded surface alone where it reaches over all of the existing ground (no seam, no holes, nothing lying on
  // anything); else the proposed surface and the existing one around it
  if (s.eg && s.fg && input.eg && input.fg) s = covers(input.fg, input.eg) ? { ...s, eg: false } : { ...s, eg: false, fg: false, egclip: true, proposed: true };
  let site = buildSite3D(input, { exag: 1, color: 'single', show: s });
  if (s.egclip && !site.meshes.some((m) => m.key === 'egclip' || m.key === 'proposed')) site = buildSite3D(input, { exag: 1, color: 'single', show: { ...s, egclip: false, proposed: false, fg: true } });
  const units = input.units;
  return { site, input, plants: show.plants ? input.landscape?.plants || [] : [], units, m: METERS[units] || 1, project };
}

/** Triangle soup collected by look. */
function bins() {
  const map = new Map();
  return {
    map,
    tri(look, a, b, c, n = null) {
      let d = map.get(look);
      if (!d) map.set(look, (d = { pos: [], nor: [], uv: [] }));
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      const l = Math.hypot(fx, fy, fz);
      if (!(l > 1e-10)) return;
      fx /= l; fy /= l; fz /= l;
      [a, b, c].forEach((p, i) => {
        const nn = n ? n[i] : [fx, fy, fz];
        d.pos.push(...p); d.nor.push(...nn);
        d.uv.push(...planarUV(p, [fx, fy, fz], [0, 0, 1]));
      });
    },
  };
}

function geometryOf(THREE, pos, nor, uv = null, index = null) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos instanceof Float32Array ? pos : Float32Array.from(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor instanceof Float32Array ? nor : Float32Array.from(nor), 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(uv), 2));
  if (index) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(index), 1));
  return g;
}

const inPoly = (x, y, pts) => { let k = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) k = !k; } return k; };

/** Water areas of the drawing (the layers "Address to site" makes): polygons flat at their own level. */
function waterAreas(project, out, at) {
  for (const l of project.state.gis?.layers || []) {
    if (!l.visible || !isAreaLayer(l)) continue;
    for (const f of project.gisFeatures?.get(l.id) || []) {
      if (f.p?.[AREA_FIELD] !== 'water' || f.g?.t !== 'pg') continue;
      for (const rings of f.g.c) {
        const ring = rings[0].slice(0, -1);
        if (ring.length < 3) continue;
        const zs = ring.map((q) => q[2]).filter(Number.isFinite).sort((a, b) => a - b);
        const flat = zs.length ? zs[Math.floor(zs.length / 4)] : null;
        if (flat === null) continue;
        const holes = rings.slice(1).map((r) => r.map((q) => ({ x: q[0], y: q[1] })));
        const idx = triangulate(ring.map((q) => ({ x: q[0], y: q[1] })));
        for (let i = 0; i + 2 < idx.length; i += 3) {
          const tri = [ring[idx[i]], ring[idx[i + 1]], ring[idx[i + 2]]];
          const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
          if (holes.some((h) => inPoly(cx, cy, h))) continue;
          let [a, b, c] = tri.map((q) => at(q[0], q[1], flat, 0.05));
          if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) [b, c] = [c, b];
          out.tri(WATER, a, b, c);
        }
      }
    }
  }
}

export function siteRenderScene(THREE, built, { view = null, detail = null, budget = null } = {}) {
  const { site, input, m: k, project } = built;
  const O = site.origin;
  // the middle of the site and its lowest ground, in the scene's local project units
  const surfaces = site.meshes.filter((s) => /^(eg|egclip|fg|proposed)$|^(tn|xs):/.test(s.key));
  const bb = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const grow = (P) => { for (let i = 0; i < P.length; i++) { const a = i % 3; if (P[i] < bb.min[a]) bb.min[a] = P[i]; if (P[i] > bb.max[a]) bb.max[a] = P[i]; } };
  for (const s of surfaces.length ? surfaces : site.meshes) grow(s.positions);
  for (const p of built.plants) if (!Number.isFinite(bb.min[0])) grow([p.x - O.x, p.y - O.y, (p.z ?? O.z) - O.z]);
  if (!Number.isFinite(bb.min[0])) { bb.min = [0, 0, 0]; bb.max = [10, 10, 1]; }
  const C = [(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2, bb.min[2]];
  const toStage = (x, y, z) => [(x - C[0]) * k, (y - C[1]) * k, (z - C[2]) * k];
  const atProject = (x, y, z, lift = 0) => { const p = toStage(x - O.x, y - O.y, z - O.z); p[2] += lift; return p; };

  const out = bins();
  const pads = (project.state.pads || []).filter((p) => p.pts?.length >= 3);
  const skipSurface = !surfaces.length;
  for (const mesh of site.meshes) {
    const P = mesh.positions, N = mesh.normals, I = mesh.indices, col = mesh.colors;
    const isGround = surfaces.includes(mesh);
    const lift = LIFT[mesh.key] ?? 0;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const ids = [I[t], I[t + 1], I[t + 2]];
      const v = ids.map((i) => { const p = toStage(P[3 * i], P[3 * i + 1], P[3 * i + 2]); p[2] += lift; return p; });
      const n = ids.map((i) => [N[3 * i], N[3 * i + 1], N[3 * i + 2]]);
      const nz = (n[0][2] + n[1][2] + n[2][2]) / 3;
      let look;
      if (isGround) {
        const cx = (P[3 * ids[0]] + P[3 * ids[1]] + P[3 * ids[2]]) / 3 + O.x, cy = (P[3 * ids[0] + 1] + P[3 * ids[1] + 1] + P[3 * ids[2] + 1]) / 3 + O.y;
        const paved = (mesh.key === 'proposed' || mesh.key === 'fg') && Math.abs(nz) > 0.995 && pads.some((p) => inPoly(cx, cy, p.pts));
        look = paved ? 'mat:gravel' : Math.abs(nz) > 0.83 ? 'mat:grass' : Math.abs(nz) > 0.6 ? '#7a6a4e' : 'mat:stone-field';
      } else if (mesh.key === 'masses') look = Math.abs(nz) > 0.5 ? 'mat:roof-metal' : 'mat:stucco-sand';
      else if (mesh.key === 'walls') look = 'mat:block-gray';
      else if (mesh.key === 'rails') look = 'mat:metal-steel';
      else if (mesh.key === 'ballast' || mesh.key === 'pit-ramp') look = 'mat:gravel';
      else if (mesh.key === 'solar') look = SOLAR;
      else if (mesh.key === 'pipes' || mesh.key === 'structures') look = 'mat:concrete';
      else {
        const c = col ? HEX(col[3 * ids[0]], col[3 * ids[0] + 1], col[3 * ids[0] + 2]) : '#9aa3ad';
        look = BY_COLOR[c] || c;
      }
      out.tri(look, v[0], v[1], v[2], n);
    }
  }

  // the ground's edge closed down to the render's ground plane, so a hillside reads as a solid site
  const eg = input.eg || input.fg;
  if (eg && !skipSurface) {
    const em = surfaceMesh(eg, O, 1, null, [1, 1, 1]);
    const at = new Map(), edges = new Map();
    const id = (i) => { const key = em.positions[3 * i].toFixed(3) + ',' + em.positions[3 * i + 1].toFixed(3); if (!at.has(key)) at.set(key, [em.positions[3 * i], em.positions[3 * i + 1], em.positions[3 * i + 2]]); return key; };
    for (let t = 0; t < em.indices.length; t += 3) {
      const v = [id(em.indices[t]), id(em.indices[t + 1]), id(em.indices[t + 2])];
      for (let e = 0; e < 3; e++) { const a = v[e], b = v[(e + 1) % 3], key = a < b ? a + '|' + b : b + '|' + a; if (edges.has(key)) edges.set(key, null); else edges.set(key, [a, b]); }
    }
    for (const e of edges.values()) {
      if (!e) continue;
      const a = toStage(...at.get(e[0])), b = toStage(...at.get(e[1])), a0 = [a[0], a[1], -0.5], b0 = [b[0], b[1], -0.5];
      out.tri('#6e5a42', a, a0, b0); out.tri('#6e5a42', a, b0, b);
    }
  }
  waterAreas(project, out, atProject);

  const items = [], owned = [], stats = { plants: 0, detailed: 0, light: 0, simple: 0, plantTriangles: 0, triangles: 0 };
  for (const [look, d] of out.map) {
    const g = geometryOf(THREE, d.pos, d.nor, d.uv);
    owned.push(g); items.push({ geometry: g, look });
    stats.triangles += d.pos.length / 9;
  }

  // ---- instanced things: one geometry per shape and part, one matrix per placement ----
  const geos = new Map();
  const shared = (key, make) => { let g = geos.get(key); if (g === undefined) { g = make(); geos.set(key, g); if (g) owned.push(...g.map((x) => x.geometry)); } return g; };
  const place = (at, sx, sy, sz, turn) => { const c = Math.cos(turn), s = Math.sin(turn); return [c * sx, s * sx, 0, 0, -s * sy, c * sy, 0, 0, 0, 0, sz, 0, at[0], at[1], at[2], 1]; };

  // sleepers (and any other instances the site holds)
  for (const set of site.instances || []) {
    const parts = shared('set:' + set.key, () => [{ geometry: geometryOf(THREE, set.proto.positions, set.proto.normals, null, set.proto.indices), tris: set.proto.indices.length / 3 }]);
    for (let i = 0; i < set.count; i++) {
      const at = toStage(set.at[3 * i], set.at[3 * i + 1], set.at[3 * i + 2]), size = [set.size[3 * i] * k, set.size[3 * i + 1] * k, set.size[3 * i + 2] * k];
      const q = set.rot ? [set.rot[4 * i], set.rot[4 * i + 1], set.rot[4 * i + 2], set.rot[4 * i + 3]] : [0, 0, 0, 1];
      const ax = rotateQ(q, [size[0], 0, 0]), ay = rotateQ(q, [0, size[1], 0]), az = rotateQ(q, [0, 0, size[2]]);
      const c = [set.colors[3 * i], set.colors[3 * i + 1], set.colors[3 * i + 2]];
      items.push({ geometry: parts[0].geometry, matrix: [...ax, 0, ...ay, 0, ...az, 0, ...at, 1], look: set.key === 'sleepers' ? 'mat:concrete' : HEX(...c) });
      stats.triangles += parts[0].tris;
    }
  }

  // plants: a detailed tree or shrub for each plant form, nearest the eye first while the triangle budget lasts
  const eye = view ? stageCamera(view, O, C, k).eye : [0, -1000, 1000];
  const list = built.plants.filter((p) => p.h > 0 && p.s > 0).map((p) => {
    const at = atProject(p.x, p.y, p.z ?? O.z);
    return { p, at, d: Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]) };
  }).sort((a, b) => a.d - b.d);
  const detailParts = (slug, seed, light) => shared((light ? 'light:' : 'full:' + seed + ':') + slug, () => {
    const pl = light ? detail.lightPlant(slug) : detail.detailedPlant(slug, seed);
    if (!pl) return null;
    return pl.parts.filter((x) => x.indices.length).map((part) => {
      const pos = new Float32Array(part.indices.length * 3), nor = new Float32Array(part.indices.length * 3);
      for (let i = 0; i < part.indices.length; i += 3) {
        const v = [0, 1, 2].map((q) => { const j = part.indices[i + q] * 3; return [part.positions[j] / 1000, part.positions[j + 1] / 1000, part.positions[j + 2] / 1000]; });
        const u = v[1].map((x, a) => x - v[0][a]), w = v[2].map((x, a) => x - v[0][a]);
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
        for (let q = 0; q < 3; q++) { pos.set(v[q], (i + q) * 3); nor.set(n.map((x) => x / l), (i + q) * 3); }
      }
      return { geometry: geometryOf(THREE, pos, nor), tris: part.indices.length / 3, look: String(part.color).toLowerCase(), size: pl.size };
    });
  });
  let spent = 0, left = list.length;
  for (const { p, at } of list) {
    const vary = 0.9 + 0.2 * hash(p.seed), turn = hash(p.seed + 't') * Math.PI * 2, h = p.h * k * vary, s = p.s * k * vary;
    left--;
    const slug = !p.own && detail ? detail.plantSlugFor({ type: p.type, form: p.form, foliage: p.foliage, h: (p.grownH ?? p.h) * k, s: (p.grownS ?? p.s) * k }) : null;   // the kind is the grown plant's: a stage only resizes it
    let parts = null, kind = 'simple';
    if (slug) {
      const seed = 1 + Math.floor(hash(p.seed + 'v') * 3);
      const full = detailParts(slug, seed, false), cost = full ? full.reduce((a, x) => a + x.tris, 0) : 0;
      // what every plant still to come needs at the least (a stand-in), so the far ones are never dropped
      if (full && (budget === null || spent + cost + left * 500 <= budget)) { parts = full; kind = 'detailed'; }
      else if (budget === null || spent + 1000 + left * 200 <= budget) { parts = detailParts(slug, 1, true); if (parts) kind = 'light'; }
    }
    if (parts) {
      for (const part of parts) {
        items.push({ geometry: part.geometry, matrix: place(at, s / (part.size[0] / 1000), s / (part.size[1] / 1000), h / (part.size[2] / 1000), turn), look: part.look });
        spent += part.tris;
      }
    } else {   // the view's own simple form (a plant with its own model, a climber, turf; or no detailed plants)
      for (const [shape, z0, hf, wf, tok] of plantParts(p)) {
        const pr = shared('proto:' + shape, () => { const q = proto(shape); return [{ geometry: geometryOf(THREE, q.positions, q.normals, null, q.indices), tris: q.indices.length / 3 }]; })[0];
        const col = LANDSCAPE_COLORS[tok || (p.foliage === 'evergreen' ? 'evergreen' : p.foliage === 'semi' ? 'semi' : 'foliage')];
        items.push({ geometry: pr.geometry, matrix: place([at[0], at[1], at[2] + h * z0], Math.max(s * wf, 0.01), Math.max(s * wf, 0.01), h * hf, turn), look: col });
        spent += pr.tris;
      }
    }
    stats.plants++; stats[kind]++;
  }
  stats.plantTriangles = spent; stats.triangles += spent;

  const half = [((bb.max[0] - bb.min[0]) / 2) * k, ((bb.max[1] - bb.min[1]) / 2) * k, (bb.max[2] - bb.min[2]) * k];
  const bounds = { min: [-half[0], -half[1], 0], max: [half[0], half[1], Math.max(half[2], 1)] };
  const radius = Math.hypot(half[0], half[1], half[2] / 2) || 10;
  return {
    items, looks: OWN_LOOKS, defaultColor: '#b9bcc0', up: [0, 0, 1], bounds, groundAt: -0.5,
    groundLook: { color: '#6f7a58', rough: 1, metal: 0 },
    sun: null, lights: [], clip: [], stats,
    camera(aspect) {
      const c = new Camera();
      const v = view ? stageCamera(view, O, C, k) : null;
      if (v) { c.set(v); } else { c.target = [0, 0, half[2] / 4]; c.eye = [radius * 1.6, -radius * 1.9, radius * 1.3]; }
      c.setSize(1000 * aspect, 1000);
      c.clip(radius);
      c.near = Math.max(c.near, c.distance * 0.02);   // a site is hundreds of meters deep: the fast render's depth buffer needs a near plane out here
      return { world: invert(c.view()), proj: c.proj() };
    },
    dispose() { for (const g of owned) g.dispose(); },
  };
}

/**
 * The view's camera on the true-scale stage: it looks at the same spot (the target's height without the exaggeration), from the
 * same direction and distance. view = { eye, target, fov, persp, exag, origin, up? }.
 */
export function stageCamera(view, O, C, k) {
  const ex = view.exag || 1, o = view.origin || O;
  const target = [view.target[0] + o.x - O.x, view.target[1] + o.y - O.y, view.target[2] / ex + o.z - O.z];
  const t = [(target[0] - C[0]) * k, (target[1] - C[1]) * k, (target[2] - C[2]) * k];
  const eye = [0, 1, 2].map((a) => t[a] + (view.eye[a] - view.target[a]) * k);
  return { eye, target: t, fov: view.fov, persp: view.persp, ...(view.up ? { up: view.up } : {}) };
}
