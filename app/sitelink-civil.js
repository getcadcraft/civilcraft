/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: errors carry a `code`; sitelink-ui.js words them through t() */
/**
 * sitelink-civil.js — CivilCraft's side of the site link to BimCraft (0.13 FX.720, lane site-link). No DOM. The package format, book and store are
 * cc-sitelink's (./sitelink.js, a copy of lib/sitelink/index.js written only by tools/sitelink/sync.mjs).
 *
 *   packageFromProject(project, { link, rev, origin, now }) → { pkg, objects }   the civil-owned objects as a package (P4: the ground)
 *   newLinkRecord(project) → { link, origin, bim: { name } }                     what `state.siteLink` keeps (origin is fixed for the link)
 *   objectsOf(project, origin) → [{ id, kind, name, data }]                      what goes in a package
 *   cleanSiteLink(raw) → { link, origin, bim } | null                            the project file's record (untrusted)
 *   nextRev(storage, link) → int                                                 the revision counter, per link, kept outside the project history
 */
import * as SL from './sitelink.js';
import { civilIfcModel } from './ifc-civil-model.js';   // read only: the site as plain data (lane B/other lanes own it)
import { wallRuns, wallQuantities, sideDefaults } from './sides.js';
import { computeLot } from './parking-apply.js';
import { regionOf } from './parking.js';
import { buildSurface } from './tin.js';

const fin = Number.isFinite;

/** The ground (existing-ground TIN) as one `ground` object: Float64 positions relative to `origin`, Uint32 faces. null when there is no surface. */
export function groundObject(project, origin) {
  const surf = project.eg()?.surface;
  if (!surf) return null;
  const { pts, faces } = surf.toFaces();
  if (pts.length < 3 || !faces.length) return null;
  if (pts.length > SL.LIMITS.points) throw new SL.SiteLinkError('sl.err.toobig', { n: pts.length, max: SL.LIMITS.points });
  const pos = new Float64Array(pts.length * 3);
  for (let i = 0; i < pts.length; i++) { pos[i * 3] = pts[i].x - origin.x; pos[i * 3 + 1] = pts[i].y - origin.y; pos[i * 3 + 2] = pts[i].z - origin.z; }
  const idx = new Uint32Array(faces.length * 3);
  for (let i = 0; i < faces.length; i++) { idx[i * 3] = faces[i][0]; idx[i * 3 + 1] = faces[i][1]; idx[i * 3 + 2] = faces[i][2]; }
  return { id: 'ground', kind: 'ground', name: project.state.surface?.name || 'Existing ground', data: SL.encodeMesh({ pos, idx }) };   // i18n-ignore: file data
}

/** The origin for a new link: the ground's lower-left corner and mean level, in whole project units (kept for the link, so every package is relative to it). */
export function chooseOrigin(project) {
  const surf = project.eg()?.surface;
  if (!surf) return { x: 0, y: 0, z: 0 };
  const { pts } = surf.toFaces();
  let x0 = Infinity, y0 = Infinity, zs = 0;
  for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); zs += p.z; }
  return { x: Math.floor(x0), y: Math.floor(y0), z: pts.length ? Math.round(zs / pts.length) : 0 };
}

export function newLinkRecord(project) { return { link: SL.newLinkId(), origin: chooseOrigin(project), bim: { name: '' } }; }

/** A civil mesh { pos: [x,y,z…] project coords, idx } as package data: Float64 relative to the origin. */
function meshData(m, o) {
  const pos = new Float64Array(m.pos.length);
  for (let i = 0; i < m.pos.length; i += 3) { pos[i] = m.pos[i] - o.x; pos[i + 1] = m.pos[i + 1] - o.y; pos[i + 2] = m.pos[i + 2] - o.z; }
  return SL.encodeMesh({ pos, idx: m.idx });
}
const rel = (p, o) => [p.x - o.x, p.y - o.y];
const SIDE = { L: 'left', R: 'right' };

/** Retaining walls: each run of wall edges round a pad (sides.js wallRuns, from the graded pad's rays), id wall:<pad>:<first edge>. */
function wallObjects(project, o) {
  const out = [], g = project.graded?.() || {};
  for (const it of g.items || []) {
    if (it.kind !== 'pad' || !it.walls?.length) continue;
    const pad = project.state.pads.find((p) => p.id === it.id);
    const T = pad?.sides?.wallT || sideDefaults(project.state.units).wallT;
    for (const w of it.walls) {
      if (!w.pts || w.pts.length < 2) continue;
      const q = wallQuantities([w]), edge = w.k?.[0] ?? 0;
      out.push({ id: 'wall:' + it.id + ':' + edge, kind: 'wall', name: (pad?.name || it.id) + ' wall', data: {
        path: w.pts.map((p) => rel({ x: p.x, y: p.y }, o)), outer: w.pts.map((p) => rel({ x: p.ox, y: p.oy }, o)), top: w.pts.map((p) => p.top - o.z), bottom: w.pts.map((p) => p.bottom - o.z),
        thickness: T, pad: it.id, edge, length: q.length, maxH: q.maxH } });
    }
  }
  return out;
}
/** Road parts and curbs, from the corridors' parts (ifc-civil-model.js): one object per alignment, part and side. */
function roadObjects(project, model, o) {
  const out = [];
  for (const c of model.corridors || []) {
    const a = project.state.alignments.find((x) => x.id === c.id), al = { id: c.id, name: c.name || c.id };
    for (const p of c.parts || []) {
      if (!p.mesh?.idx?.length) continue;
      if (p.part === 'curb') {
        const cp = (a?.corridor?.parts?.[p.side] || []).find((q) => q.type === 'curb');
        out.push({ id: 'kerb:' + c.id + ':' + SIDE[p.side], kind: 'kerb', name: al.name + ' curb ' + SIDE[p.side], data: { side: SIDE[p.side], alignment: al, ...meshData(p.mesh, o), h: cp?.h || 0, w: cp?.w || 0, length: p.length || 0 } });
      } else {
        out.push({ id: 'road:' + c.id + ':' + p.part + ':' + SIDE[p.side], kind: 'road', name: al.name + ' ' + p.part + ' ' + SIDE[p.side], data: { part: p.part, side: SIDE[p.side], alignment: al, ...meshData(p.mesh, o), area: p.area || 0, length: p.length || 0 } });
      }
    }
  }
  return out;
}
/** Parking lots: the lot's layout worked out again from its record (computeLot, read only), the bays as outlines, a draped surface. */
function lotObjects(project, o) {
  const out = [], units = project.state.units === 'm' ? 'm' : 'ft', eg = project.eg()?.surface || null;
  const zAt = eg ? (x, y) => { const z = eg.elevationAt(x, y); return Number.isFinite(z) ? z : null; } : null;
  for (const rec of project.state.parking || []) {
    let res;
    try { res = computeLot(rec, { units, zAt }); } catch { continue; }
    const L = res.layout, K = { standard: 's', accessible: 'a', van: 'v' }, R = regionOf(rec.opts?.region);
    let surface = null;
    const xs = rec.boundary.map((p) => p.x), ys = rec.boundary.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (zAt) {
      const step = Math.max(units === 'm' ? 2 : 6, Math.sqrt((x1 - x0) * (y1 - y0) / 1500)), pts = [];
      for (const p of rec.boundary) { const z = zAt(p.x, p.y); if (z !== null) pts.push({ x: p.x, y: p.y, z }); }
      for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step) if (inRing(x, y, rec.boundary)) { const z = zAt(x, y); if (z !== null) pts.push({ x, y, z }); }
      const r = pts.length >= 3 ? buildSurface({ points: pts, boundary: rec.boundary }) : null;
      if (r?.surface) { const f = r.surface.toFaces(); surface = meshData({ pos: f.pts.flatMap((p) => [p.x, p.y, p.z]), idx: f.faces.flat() }, o); }
    }
    const oo = rec.opts || {};
    out.push({ id: 'lot:' + rec.id, kind: 'lot', name: rec.name || rec.id, data: {
      boundary: rec.boundary.map((p) => rel(p, o)), opts: { angle: oo.angle || 90, traffic: oo.traffic || 'two', region: oo.region || 'us', stallW: oo.stallW || 0, stallL: oo.stallL || 0, aisleW: oo.aisleW || 0 },
      stalls: L.stalls.map((s) => ({ c: s.poly.map((p) => rel(p, o)), k: K[s.kind] || 's' })),
      counts: { s: L.counts.standard, a: L.counts.accessible, v: L.counts.van, total: L.counts.total },
      table: { region: oo.region || 'us', read: !R.unread && R.accessible?.verified === true && R.stall?.verified === true && R.aisle?.verified === true, source: R.source || R.stall?.source || '' }, surface } });
  }
  return out;
}
function inRing(x, y, ring) { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; }

export function objectsOf(project, origin, { kinds = null } = {}) {
  const want = (k) => !kinds || kinds.includes(k), out = [];
  if (want('ground')) { const g = groundObject(project, origin); if (g) out.push(g); }
  if (want('wall')) out.push(...wallObjects(project, origin));
  if (want('road') || want('kerb')) {
    let model = null;
    try { model = civilIfcModel(project); } catch { model = null; }
    if (model) out.push(...roadObjects(project, model, origin).filter((x) => want(x.kind)));
  }
  if (want('lot')) out.push(...lotObjects(project, origin));
  if (want('fence')) for (const f of project.state.fences || []) { const d = JSON.parse(JSON.stringify(f)); d.pts = (d.pts || []).map((p) => ({ x: p.x - origin.x, y: p.y - origin.y })); d.units = project.state.units === 'm' ? 'm' : 'ft'; out.push({ id: 'fence:' + f.id, kind: 'fence', name: f.name || f.id, data: d }); }
  return out;
}

export function packageFromProject(project, { link, rev = 1, origin, now, replies = [] } = {}) {
  const s = project.state, o = origin || s.siteLink?.origin || { x: 0, y: 0, z: 0 };
  const objects = objectsOf(project, o);
  if (!objects.length) throw new SL.SiteLinkError('sl.err.nothing');
  const crs = s.crs && typeof s.crs === 'object' ? { name: String(s.crs.name || s.crs.title || ''), code: String(s.crs.code || s.crs.epsg || '') } : null;
  const pkg = SL.makePackage({ link, rev, from: 'civilcraft', units: s.units === 'm' ? 'm' : 'ft', origin: o, crs, objects, replies, ...(now ? { now } : {}) });
  return { pkg, objects };
}

/** The project file's `siteLink` (untrusted). */
export function cleanSiteLink(raw) {
  if (!raw || typeof raw !== 'object' || !SL.isLinkId(raw.link)) return null;
  const o = raw.origin;
  return { link: raw.link, origin: o && fin(o.x) && fin(o.y) && fin(o.z) ? { x: o.x, y: o.y, z: o.z } : { x: 0, y: 0, z: 0 }, bim: { name: String(raw.bim?.name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 120) } };
}

/** The revision counter lives outside the project (history would roll it back): per link, in `storage` (localStorage-shaped; may throw). */
export function nextRev(storage, link) {
  const key = 'civilcraft.sitelink.rev.' + link;
  let n = 0;
  try { n = Number(storage.getItem(key)) || 0; } catch { /* this visit only */ }
  n = Math.max(n, Math.floor(Date.now() / 1000) - 1.7e9) + 1;   // never goes back, even if the stored counter was cleared
  try { storage.setItem(key, String(n)); } catch { /* this visit only */ }
  return n;
}

// ---------------------------------------------------------------- P6: the other way (BimCraft's objects, its change requests)
const UNIT_K = { m: 1, ft: 0.3048 };   // package unit → metres
const kTo = (from, to) => UNIT_K[from] / UNIT_K[to];

/** BimCraft's package → reference outlines in project units and absolute project coordinates: [{ id, kind, name, ring: [{x, y}], z, kindOf, depth, hash }]. */
export function refsFromPackage(pkg, projectUnits) {
  const f = kTo(pkg.units, projectUnits === 'm' ? 'm' : 'ft'), o = pkg.origin, out = [];
  const ok = projectUnits === 'm' ? 1 : 1;   // origin is in the link's own units: the link is made in project units
  void ok;
  for (const obj of pkg.objects) {
    if (!['bldg', 'site', 'region'].includes(obj.kind)) continue;
    const d = obj.data;
    out.push({ id: obj.id, kind: obj.kind, name: d.name || obj.name || obj.id, ring: d.ring.map((p) => ({ x: o.x + p[0] * f, y: o.y + p[1] * f })), z: obj.kind === 'bldg' ? o.z + d.z * f : null, kindOf: d.kind || '', depth: (d.depth || 0) * f, hash: obj.hash });
  }
  return out;
}

/** A change from BimCraft (package units, relative to the link's origin) → project units and absolute coordinates, as lane B's applyChange takes it. */
export function changeToProject(change, link, projectUnits) {
  const u = projectUnits === 'm' ? 'm' : 'ft', f = kTo(link.units || u, u), o = link.origin, set = {}, kind = change.id.split(':')[0];
  for (const [k, v] of Object.entries(change.set)) {
    if (k === 'boundary') set.boundary = v.map((p) => [o.x + p[0] * f, o.y + p[1] * f]);   // [[x, y]] as sitelink-civil-apply.js takes it
    else if (k === 'topA' || k === 'topB') set[k] = o.z + v * f;
    else if (['thickness', 'stallW', 'stallL', 'aisleW'].includes(k)) set[k] = v * f;
    else set[k] = v;
  }
  void kind;
  return { ...change, set, units: u };
}

/**
 * Apply the changes waiting for the link, each through `apply(project, change) → { ok, problems }` (lane B's sitelink-civil-apply.js applyChange). → replies [{ id, ok, problems }]
 * that go back in the next package; a change B cannot take is answered with the owner's problem code.
 */
export async function applyIncoming(project, changes, link, apply) {
  const replies = [];
  for (const ch of changes) {
    let r;
    try { r = await apply(project, changeToProject(ch, link, project.state.units)); } catch (e) { r = { ok: false, problems: [String(e && e.code || e && e.message || 'failed')] }; }
    replies.push({ id: ch.id, ok: !!(r && r.ok), problems: (r && r.problems) || [] });
  }
  return replies;
}

/** A pad outline and a parcel from a BimCraft building / site outline (one undo step each). */
export function padFromRef(project, ref) {
  const id = project.nextId('p'), n = project.state.pads.length + 1, z = ref.z ?? project.eg()?.surface?.elevationAt(ref.ring[0].x, ref.ring[0].y) ?? 0;
  project.change('Pad from the site link', (st) => st.pads.push({ id, name: ref.name || 'Pad ' + n, pts: ref.ring.map((p) => ({ x: p.x, y: p.y })), z: Number(z.toFixed(1)), cut: 2, fill: 3 }));
  return id;
}
export function parcelFromRef(project, ref) {
  const id = project.nextId('r');
  project.change('Parcel from the site link', (st) => { if (!st.parcels) st.parcels = []; st.parcels.push({ id, name: ref.name || 'Site', pts: ref.ring.map((p) => ({ x: p.x, y: p.y })) }); });
  return id;
}

/** The project file's `siteRefs` (untrusted): BimCraft's outlines kept with the project, so a reopened file still draws them. */
export function cleanSiteRefs(list, units) {
  if (!Array.isArray(list)) return [];
  const txt = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n);
  const out = [], seen = new Set();
  for (const r of list.slice(0, 200)) {
    if (!r || !SL.isObjectId(String(r.id)) || seen.has(r.id) || !['bldg', 'site', 'region'].includes(r.kind)) continue;
    const ring = (Array.isArray(r.ring) ? r.ring.slice(0, SL.LIMITS.ring) : []).filter((p) => p && fin(p.x) && fin(p.y)).map((p) => ({ x: p.x, y: p.y }));
    if (ring.length < 3) continue;
    seen.add(r.id);
    out.push({ id: r.id, kind: r.kind, name: txt(r.name, 120), ring, z: fin(r.z) ? r.z : null, kindOf: txt(r.kindOf, 30), depth: fin(r.depth) ? r.depth : 0, hash: txt(r.hash, 32) });
  }
  void units;
  return out;
}
