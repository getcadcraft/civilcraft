/* SPDX-License-Identifier: Apache-2.0 */
/**
 * building-site.js — host API for seating a building on the topographic surface (ТЗ-004.02).
 *
 * Pure host logic, no DOM: footprint validation, elevation sampling (512 calls per script run),
 * read-only preview, pad + IFC placement in ONE project.change() (one Undo step), rebuildDerived()
 * and cc-addon-model-changed. All public coordinates are metres; project coordinates may be feet.
 */

export const M_PER_FT = 0.3048006096;
export const LIMITS = Object.freeze({
  minPoints: 3, maxPoints: 256, maxAreaM2: 100000, maxCoord: 1e7,
  maxZAbs: 10000, maxSlope: 100, maxCutFill: 100, maxRotation: 360,
  maxElevationCalls: 512, maxIfcBytes: 20 * 1024 * 1024, maxSites: 50,
});

export const toMeters = (v, units) => (units === 'ft' ? Number(v) * M_PER_FT : Number(v));
export const fromMeters = (v, units) => (units === 'ft' ? Number(v) / M_PER_FT : Number(v));
const fin = (v) => typeof v === 'number' || typeof v === 'string' ? Number.isFinite(Number(v)) : false;
const num = (v) => Number(v);
const ok = (v) => ({ ok: true, ...v });
const err = (error) => ({ ok: false, error });

export function createElevationBudget(max = LIMITS.maxElevationCalls) {
  let used = 0;
  return {
    consume(n = 1) {
      used += Math.max(0, Number(n) || 0);
      return used <= max;
    },
    get used() { return used; },
    get left() { return Math.max(0, max - used); },
    get exceeded() { return used > max; },
  };
}

export function polyArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

export function pointInPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if (((a.y > y) !== (b.y > y)) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
function segmentsCross(a, b, c, d) {
  const c1 = cross(a, b, c), c2 = cross(a, b, d), c3 = cross(c, d, a), c4 = cross(c, d, b);
  if (((c1 > 0 && c2 < 0) || (c1 < 0 && c2 > 0)) && ((c3 > 0 && c4 < 0) || (c3 < 0 && c4 > 0))) return true;
  return false;
}
/** O(n²) for n ≤ 256: no self-intersection and no duplicate/zero-length edges. */
export function simplePolygon(pts) {
  const n = pts.length;
  if (n < LIMITS.minPoints || n > LIMITS.maxPoints) return false;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    if (!fin(a.x) || !fin(a.y) || Math.hypot(b.x - a.x, b.y - a.y) < 1e-9) return false;
    if (Math.abs(a.x) > LIMITS.maxCoord || Math.abs(a.y) > LIMITS.maxCoord) return false;
    for (let j = i + 1; j < n; j++) {
      const c = pts[j], d = pts[(j + 1) % n];
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;   // neighbours share an endpoint
      if (segmentsCross(a, b, c, d)) return false;
    }
  }
  return true;
}

/** Validate a footprint in metres; returns finite coordinates, area and a readable error. */
export function validateFootprint(raw) {
  if (!Array.isArray(raw) || raw.length < LIMITS.minPoints || raw.length > LIMITS.maxPoints) {
    return err('footprint needs 3..' + LIMITS.maxPoints + ' points');
  }
  const pts = [];
  for (const p of raw) {
    if (!p || typeof p !== 'object' || !fin(p.x) || !fin(p.y)) return err('footprint has a non-finite coordinate');
    pts.push({ x: num(p.x), y: num(p.y) });
  }
  if (!simplePolygon(pts)) return err('footprint is self-intersecting or has a zero-length edge');
  const area = Math.abs(polyArea(pts));
  if (!(area > 1e-6) || area > LIMITS.maxAreaM2) return err('footprint area must be > 0 and ≤ ' + LIMITS.maxAreaM2 + ' m²');
  return ok({ pts, area });
}

const IFC_FORBIDDEN = new RegExp('FILE_REFERENCE|<\\s*script|java' + 'script:|da' + 'ta:text\\/html', 'i');

/** Validate an IFC 4.3 STEP text passed as data by the plugin (no file access, no external links). */
export function validateIfc(ifc) {
  if (!ifc || typeof ifc !== 'object') return err('ifc must be { name, text }');
  const name = String(ifc.name || 'building.ifc').trim();
  if (!name.match(/^[A-Za-z0-9_.-]{1,120}$/) || !name.match(/\.ifc$/i)) return err('invalid ifc name');
  const text = typeof ifc.text === 'string' ? ifc.text : null;
  if (!text) return err('ifc.text must be STEP text');
  if (text.length > LIMITS.maxIfcBytes) return err('ifc exceeds ' + LIMITS.maxIfcBytes + ' bytes');
  if (!text.slice(0, 200).match(/ISO-10303-21\s*;/) || !text.trimEnd().slice(-200).match(/END-ISO-10303-21\s*;/i)) return err('not a STEP/IFC text');
  const schema = text.slice(0, 8000).match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i);
  if (!schema || !String(schema[1] || '').match(/^IFC4X3/i)) return err('only IFC 4.3 (IFC4X3) is supported');
  if (text.match(IFC_FORBIDDEN)) return err('IFC contains external references or scripts');
  return ok({ name, text, schema: schema[1] });
}

/** Validate the whole spec BEFORE any project change(). */
export function validateSpec(spec) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return err('spec must be an object');
  const name = String(spec.name || 'Building site').trim().slice(0, 120);
  const foot = validateFootprint(spec.footprint);
  if (!foot.ok) return foot;
  if (!fin(spec.zFloor) || Math.abs(num(spec.zFloor)) > LIMITS.maxZAbs) return err('zFloor must be a finite elevation within ±' + LIMITS.maxZAbs + ' m');
  const rotation = spec.rotation === undefined || spec.rotation === null ? 0 : num(spec.rotation);
  if (!Number.isFinite(rotation) || Math.abs(rotation) > LIMITS.maxRotation * 100) return err('rotation must be finite degrees');
  const align = ['mean', 'min', 'max', 'manual'].includes(spec.align) ? spec.align : 'mean';
  let pad = null;
  if (spec.pad !== undefined && spec.pad !== null) {
    if (typeof spec.pad !== 'object' || Array.isArray(spec.pad)) return err('pad must be an object');
    const slope = spec.pad.slope === undefined ? 2 : num(spec.pad.slope);
    const cut = spec.pad.cut === undefined ? 2 : num(spec.pad.cut);
    const fill = spec.pad.fill === undefined ? 2 : num(spec.pad.fill);
    if (!Number.isFinite(slope) || slope <= 0 || slope > LIMITS.maxSlope) return err('pad.slope must be > 0 and ≤ ' + LIMITS.maxSlope);
    if (!Number.isFinite(cut) || cut < 0 || cut > LIMITS.maxCutFill) return err('pad.cut is out of range');
    if (!Number.isFinite(fill) || fill < 0 || fill > LIMITS.maxCutFill) return err('pad.fill is out of range');
    if (spec.pad.method !== undefined && (typeof spec.pad.method !== 'string' || spec.pad.method.length > 40)) return err('pad.method is invalid');
    pad = { slope, cut, fill, method: String(spec.pad.method || 'slope').slice(0, 40) };
  }
  let ifc = null;
  if (spec.ifc !== undefined && spec.ifc !== null) {
    const v = validateIfc(spec.ifc);
    if (!v.ok) return v;
    ifc = { name: v.name, text: v.text, schema: v.schema };
  }
  return { ok: true, spec: { name, footprint: foot.pts, area: foot.area, zFloor: num(spec.zFloor), rotation: ((rotation % 360) + 360) % 360, align, pad, ifc } };
}

export function centroidOf(pts) {
  let x = 0, y = 0;
  for (const p of pts) { x += p.x; y += p.y; }
  return { x: x / pts.length, y: y / pts.length };
}

/** Sample each vertex and the centroid on the requested surface; budget bounds calls per run. */
export function sampleElevations(footM, surface, units, budget = createElevationBudget()) {
  const points = [...footM, centroidOf(footM)];
  const elevations = [];
  for (const p of points) {
    if (!budget.consume(1)) return { error: 'surface elevation call limit exceeded (' + LIMITS.maxElevationCalls + ' per run)' };
    if (!surface || typeof surface.elevationAt !== 'function') return { error: 'no surface available' };
    const z = surface.elevationAt(fromMeters(p.x, units), fromMeters(p.y, units), 1e-6);
    if (!Number.isFinite(z)) return { error: 'footprint lies outside the topographic surface' };
    elevations.push({ x: p.x, y: p.y, z: toMeters(z, units) });
  }
  const zs = elevations.map((e) => e.z);
  return {
    elevations,
    minZ: Math.min(...zs), maxZ: Math.max(...zs),
    meanZ: zs.reduce((a, b) => a + b, 0) / zs.length,
  };
}

export function estimateVolumes(area, meanZ, zFloor, pad) {
  const delta = zFloor - meanZ;
  const slope = pad && pad.slope > 0 ? 1 / pad.slope : 0;
  const perimeter = 4 * Math.sqrt(area);
  let fillM3 = delta > 0 ? delta * area * (1 + slope * perimeter / (2 * Math.max(1, Math.sqrt(area))) * 0.25) : 0;
  let cutM3 = delta < 0 ? -delta * area * (1 + slope * perimeter / (2 * Math.max(1, Math.sqrt(area))) * 0.25) : 0;
  if (pad) { cutM3 += (pad.cut || 0) * 0; fillM3 += (pad.fill || 0) * 0; }   // cut/fill are slope depth parameters, not extra volume
  return { cutM3: +cutM3.toFixed(3), fillM3: +fillM3.toFixed(3) };
}

function shapePoints(shape, units) {
  if (Array.isArray(shape)) return shape.map((p) => ({ x: toMeters(p.x, units), y: toMeters(p.y, units) }));
  return null;
}

/** Existing pads/masses whose footprint overlaps this one (read-only). */
export function findConflicts(footM, project, units) {
  const out = [];
  const box = {
    minX: Math.min(...footM.map((p) => p.x)), maxX: Math.max(...footM.map((p) => p.x)),
    minY: Math.min(...footM.map((p) => p.y)), maxY: Math.max(...footM.map((p) => p.y)),
  };
  const list = (project.state && project.state.pads) || [];
  for (const p of list) {
    const pts = shapePoints(p.pts, units);
    if (!pts || pts.length < 3) continue;
    const hit = pts.some((q) => q.x >= box.minX && q.x <= box.maxX && q.y >= box.minY && q.y <= box.maxY && pointInPoly(q.x, q.y, footM))
      || footM.some((q) => pointInPoly(q.x, q.y, pts));
    if (hit) out.push({ kind: 'pad', id: p.id, name: p.name || p.id });
  }
  for (const m of (project.state && project.state.masses) || []) {
    const pts = shapePoints(m.pts, units);
    if (!pts || pts.length < 3) continue;
    if (pts.some((q) => pointInPoly(q.x, q.y, footM))) out.push({ kind: 'mass', id: m.id, name: m.name || m.id });
  }
  return out;
}

/** Read-only Check: elevations, volumes and conflicts; never touches project.state. */
export function buildingSitePreview(spec, ctx) {
  const v = validateSpec(spec);
  if (!v.ok) return v;
  const units = (ctx.project.state && ctx.project.state.units) || 'm';
  const surface = ctx.surface ? ctx.surface('existing') : null;
  const s = sampleElevations(v.spec.footprint, surface, units, ctx.budget || createElevationBudget());
  if (s.error) return err(s.error);
  const vol = estimateVolumes(v.spec.area, s.meanZ, v.spec.zFloor, v.spec.pad);
  return ok({ elevations: s.elevations, minZ: s.minZ, maxZ: s.maxZ, meanZ: s.meanZ, ...vol, conflicts: findConflicts(v.spec.footprint, ctx.project, units) });
}

/** Transform parsed IFC reference geometry into project coordinates (centre + rotation). */
export function placeIfcGeometry(ifcResult, { x, y, z, rotation = 0 }, { siteId, name, file, crs = null }) {
  const refs = (ifcResult && ifcResult.refs) || [];
  if (!refs.length) return [];
  let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const r of refs) {
    const p = r.positions;
    if (!p || p.length < 3) continue;
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] < minX) minX = p[i]; if (p[i] > maxX) maxX = p[i];
      if (p[i + 1] < minY) minY = p[i + 1]; if (p[i + 1] > maxY) maxY = p[i + 1];
      if (p[i + 2] < minZ) minZ = p[i + 2]; if (p[i + 2] > maxZ) maxZ = p[i + 2];
    }
  }
  if (!Number.isFinite(minX)) return [];
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = minZ;   // cz = base of the building, put on zFloor
  const rad = rotation * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  return refs.map((r, k) => {
    const src = r.positions, pos = new Float64Array(src.length);
    for (let i = 0; i < src.length; i += 3) {
      const dx = src[i] - cx, dy = src[i + 1] - cy, dz = src[i + 2] - cz;
      pos[i] = x + dx * cos - dy * sin;
      pos[i + 1] = y + dx * sin + dy * cos;
      pos[i + 2] = z + dz;
    }
    return {
      id: 'bld:' + siteId + ':' + k, name: (r.name || name || 'Building').slice(0, 120),
      cls: r.cls || 'building', site: siteId, crs,
      positions: pos, indices: r.indices instanceof Uint32Array ? r.indices : Uint32Array.from(r.indices || []),
      file,
    };
  });
}

/** Create/update pad + placed building in ONE project.change() — one Undo step. */
export async function setBuildingSite(spec, ctx) {
  const v = validateSpec(spec);
  if (!v.ok) return v;
  const p = ctx.project, units = (p.state && p.state.units) || 'm';
  const surface = ctx.surface ? ctx.surface('existing') : null;
  const s = sampleElevations(v.spec.footprint, surface, units, ctx.budget || createElevationBudget());
  if (s.error) return err(s.error);
  let zFloor = v.spec.zFloor;
  if (v.spec.align === 'min') zFloor = s.minZ;
  else if (v.spec.align === 'max') zFloor = s.maxZ;
  else if (v.spec.align === 'mean') zFloor = +s.meanZ.toFixed(3);
  const vol = estimateVolumes(v.spec.area, s.meanZ, zFloor, v.spec.pad);
  // Parse and validate IFC BEFORE change(): a broken IFC never touches the project.
  let parsed = null;
  if (v.spec.ifc) {
    if (typeof ctx.parseIfc !== 'function') return err('this host cannot read IFC');
    try { parsed = await ctx.parseIfc(v.spec.ifc.text, units); }
    catch (e) { return err('IFC parse failed: ' + (e && e.message || e)); }
    if (!parsed || parsed.ok === false) return err('IFC parse failed: ' + (parsed && parsed.error || 'no geometry'));
  }
  const ptsProject = v.spec.footprint.map((q) => ({ x: fromMeters(q.x, units), y: fromMeters(q.y, units) }));
  const padId = p.nextId('p');
  const siteId = p.nextId('bs');
  const centre = centroidOf(v.spec.footprint);
  const pad = {
    id: padId, name: v.spec.name, pts: ptsProject,
    z: fromMeters(zFloor, units),
    cut: v.spec.pad ? v.spec.pad.cut : 2,
    fill: v.spec.pad ? v.spec.pad.fill : 2,
    ...(v.spec.pad ? { sides: { slope: v.spec.pad.slope, method: v.spec.pad.method } } : {}),
  };
  const site = {
    id: siteId, padId, name: v.spec.name,
    footprint: v.spec.footprint, zFloor, rotation: v.spec.rotation, align: v.spec.align,
    units: 'm', crs: (p.state && p.state.crs) || null,
    ...(v.spec.ifc ? { ifc: { name: v.spec.ifc.name, schema: v.spec.ifc.schema, text: v.spec.ifc.text,
      placement: { x: centre.x, y: centre.y, z: zFloor, rotation: v.spec.rotation, units: 'm', crs: (p.state && p.state.crs) || null } } } : {}),
  };
  let placed = 0;
  const refs = parsed ? placeIfcGeometry(parsed,
    { x: fromMeters(centre.x, units), y: fromMeters(centre.y, units), z: fromMeters(zFloor, units), rotation: v.spec.rotation },
    { siteId, name: v.spec.ifc.name, 'file': v.spec.ifc.name, crs: site.crs }) : [];
  const beforeRefs = (p.ifcRefs || []).filter((r) => r['site'] !== siteId);
  try {
    p.change('Building on surface', (st) => {
      (st.pads ||= []).push(pad);
      (st.buildingSites ||= []).push(site);
      p.ifcRefs = [...beforeRefs, ...refs];
    });
  } catch (e) { return err('building site failed: ' + (e && e.message || e)); }
  placed = refs.length;
  p.rebuildDerived();
  if (typeof ctx.changed === 'function') ctx.changed('building-site');
  if (typeof ctx.audit === 'function') ctx.audit({
    type: 'building_site', name: v.spec.name, points: v.spec.footprint.length,
    zFloor, padId, placed, areaM2: +v.spec.area.toFixed(2),
    cutM3: vol.cutM3, fillM3: vol.fillM3,
    ...(v.spec.ifc ? { ifcName: v.spec.ifc.name, ifcBytes: v.spec.ifc.text.length } : {}),
  });
  return ok({ count: v.spec.footprint.length, padId, placed, cutM3: vol.cutM3, fillM3: vol.fillM3, zFloor });
}
