/* SPDX-License-Identifier: Apache-2.0 */
/**
 * site3d.js — the CivilCraft 3D site scene as plain typed arrays. No DOM, no three.js: the 3D view
 * (site-view3d.js) hands these arrays to three.js, the exporters (site3d-export.js) write them as
 * GLB/OBJ, and the Node test checks them.
 *
 *   siteInput(project, {species})          → the plain input below, gathered from a Project (species: the Landscape
 *                                            workspace's plant list, a Map key → species; 0.7.1 71.19)
 *   buildSite3D(input, opts)               → scene
 *   pickSite(scene, cam, sx, sy, {tol})    → { kind: 'point'|'alignment'|'pad'|'feature'|'breakline'|'pipe'|'structure'|'surface', id, name,
 *                                             at:{x,y,z} } | null   (0.4 V5: owned lines within tol px, not behind the ground)
 *                                             (0.7.1 71.19: also 'ls-plant'|'ls-bed'|'ls-hedge' (a plant's box), 'ls-hard', and a
 *                                             corridor's road body as its 'alignment')
 *   bandLevels(stats, n) / bandColor(t, dark)   the plan's elevation bands (same levels and ramp)
 *
 * input = { units, eg, fg (Surface | null), contours: {eg, fg}, interval, major, breaklines:[{name, pts:[{x,y,z}]}],
 *           alignments:[{id, name, alignment, profile}], corridors:[{id, name, lines:{CL, EOP_L, …}}],
 *           pads:[{id, name, pts, z, daylight}], network, check (analyzeNetwork result), points:[{n,x,y,z,d}] }
 * opts  = { exag (1–10), color: 'bands'|'single'|'map', bandCount, dark, colors: {token: '#rrggbb'}, show: {…SHOW_DEFAULTS},
 *           drape: {minX, minY, maxX, maxY} }   show.gis (0.4 V4): the visible GIS layers (input.gis) as lines, key 'gis-<id>' — 0.4 V3: with color 'map' and a drape box the surfaces are white and carry
 *           `uvs` (Float32, u east, v north over the box: drapeUVs) for the map layers' picture
 *
 * Coordinates: every position is LOCAL — project coordinate minus `scene.origin` (x, y: the existing ground's own
 * local origin, so state-plane eastings/northings in the millions keep their precision in Float32; z: the lowest
 * elevation, rounded down) — and z is multiplied by the vertical exaggeration. scene.origin + scene.exag give the
 * project coordinate back: X = x + origin.x, Y = y + origin.y, Z = z / exag + origin.z. Z is up, in project units.
 *
 * scene = { units, origin:{x,y,z}, exag, bbox:{min,max} (local), notes:[],
 *           meshes:[{ key, name, positions, normals, colors (Float32 rgb), indices (Uint32), uvs?, owners?, triOwner? }],
 *           lines:[{ key, name, color, positions (Float32, segment pairs), owners?:[{kind, id, name}], segOwner? (Uint32 per segment) }],
 *           points: { positions, ids:[point numbers], color } | null, counts,
 *           labels:[{ text, at:[x,y,z] (local), kind, pri, color }] }   (0.5 WL.22, show.labels: drawn facing the camera)
 * Meshes 'cbodies' (site3d-corridor-body.js: every corridor part as closed shapes) and, 0.7.1 71.19 (site3d-landscape.js),
 * 'hardscape' (paving, paths, walls, kerbs, ramps, steps), both `onGround`; scene.instances =
 * the plants, one instanced set per shape { key, shape, proto, at, size, colors, owners, instOwner, count }. Without an existing
 * ground the corridors come from project.standInCorridors() (flat stand-in ground) and their `warnings` go into `notes`.
 * Labels (0.5 WL.22): each alignment's name at its start and its station at every major tick, each major contour's
 * elevation once (at its middle vertex), pads, feature lines and structures by name, and — with Show › Points — each
 * survey point's number and elevation (≤ MAX_LABELS in all). `pri` orders them when they crowd (0 first): alignments,
 * structures, pads, feature lines, stations, contours, points. declutterLabels(labels, project, {w, h}) → Uint8Array
 * (1 = draw): on screen, nearest first within a priority, never overlapping one already kept.
 * Pipes are cylinders between their inverts: the invert is the bottom of the inside, the crown = invert + inside
 * diameter (inches on feet projects, millimetres on metre projects, as pipes.js). Structures are vertical
 * cylinders from the rim down to the sump (lowest invert − sump depth).
 */

import { stylesOf } from './element-styles.js';
import { styleLines3D, bodyLooks3D } from './element-scene.js';
import { rayTri } from './vec.js';
import { DIA_UNIT } from './pipes.js';
import { cutFillMeshes, EXACT_MAX_TRIANGLES } from './cutfill-3d.js';   // FX.1092
import { surfaceSection } from './sections.js';   // 0.4 V4: GIS lines draped on the ground (exact at triangle edges)
import { t } from './i18n.js';
import { formatStation, fixed } from './units.js';   // 0.5 WL.22 labels
import { flatten as flattenFeature } from './featureline.js';   // 0.6 WL.24: feature lines with arcs
import { structGeom } from './structs.js';   // 0.6 WL.27: structure types (outside size, rectangles)
import { measureMass, massMesh, massHeight, centroid as massCentroid } from './massing.js';   // 0.7 LC.1 M2: building masses
import { landscapeInput, hardMesh, wallMesh, plantInstances, pickInstances, LANDSCAPE_COLORS, MAX_PLANTS_3D } from './site3d-landscape.js';   // 0.7.1 71.19
import { solarMesh } from './site3d-solar.js';   // 0.8 EG.15 (civil_PART_3)
import { planArray } from './solar-run.js';
import { pitMesh, pitLines, PIT_COLORS } from './site3d-pit.js';   // 0.8 EG.27 (civil_PART_4)
import { pitScene } from './pit-view.js';
import { railInput, railMesh, ballastMesh, sleeperInstances, RAIL_COLORS } from './site3d-rail.js';   // 0.7.1 71.26: tracks
import { turnoutLines3d } from './rail-turnouts.js';   // CV.1 2026-11-12: turnouts' diverging rails
import { buildObjects3D } from './site3d-objects.js';
import { buildBodies3D } from './site3d-bodies.js';
import { owned } from './surface-merge.js';
import { buildLines3D } from './site3d-lines.js';
import { terrainTplInput, templateMesh } from './site3d-templates.js';
import { designSplit } from './site3d-design.js';   // 0.15 FX.1021: the proposed surface alone and the existing ground clipped
import { visibleRuns, edgesNoWalls } from './surface-merge.js';   // 0.12 #2167: a pad's outline is not drawn under an object on top of it   // 0.12 #2116: terrain templates as a tinted area with an edge band

export const SHOW_DEFAULTS = {
  eg: true, fg: true, proposed: false, egclip: false, triangles: false, contours: true, breaklines: true, boundary: true,
  alignments: true, corridors: true, pads: true, pipes: true, points: false, gis: true,   // gis: 0.4 V4
  labels: true,   // 0.5 WL.22
  terrains: true,   // 0.12 CV.10: terrains shown on their own
  masses: true,   // 0.7 LC.1
  mapeg: true, mapclip: true,   // 0.15 FX.1021: with Surface color > Map layers, the aerial image on each ground (a ground left off keeps the elevation bands)
  cbodies: true,   // 0.14 FX.1020, s-3212: every corridor part as closed meshes (courses, components, slabs, side slopes, ends)
  plants: true, hardscape: true, walls: true,   // walls: 0.7.1 71.22 retaining walls of pads and platforms
  track: true,   // 0.7.1 71.26: rails, sleepers and the ballast bed of a railway track
  solar: true,   // 0.8 EG.15 (civil_PART_3): ground PV tables
  templates: true,   // 0.12 #2116: terrain templates (topsoil and the like)
  pit: true,   // 0.8 EG.27 (civil_PART_4): open pits cut into the ground, their bench rims and haul ramp
  spots: true,   // 0.8 SU.914 rest: spot levels (cut and fill depth) over the platforms
    // 0.7.1 71.19: the corridor's road body, the Landscape workspace's plants and hardscape
};
export const MAX_LABELS = 6000;
export const LABEL_PRI = { alignment: 0, structure: 1, mass: 1, pad: 2, feature: 3, station: 4, spot: 5, contour: 5, point: 6 };
export const MAX_GIS_SEGMENTS = 300000;
export const EXAGGERATIONS = [1, 2, 3, 5, 10];

/** Paper defaults for every colour token the scene uses (the view passes the page's own). */
export const DEFAULT_COLORS = {
  surface: '#c9c1aa', graded: '#b9c4cf', tin: '#7a8796', major: '#17202b', minor: '#8c96a2', breakline: '#a84a00', edge: '#34404e',
  alignment: '#b3122e', corridor: '#8a6200', pad: '#1e48c8', mass: '#b8a98a', massLine: '#5a4f3a', daylight: '#9a1f86', pipe: '#1e48c8', structure: '#1e48c8', problem: '#b3122e', point: '#17703a',
  // 0.4 V4: GIS layer colours by their token (gis-state.js LAYER_TOKENS)
  'gis:blue': '#1e48c8', 'gis:orange': '#a84a00', 'gis:magenta': '#9a1f86', 'gis:cyan': '#00707e', 'gis:ochre': '#8a6200', 'gis:green': '#17703a', 'gis:red': '#b3122e',
  ifcRef: '#9aa3ad',   // 0.7.1 71.24: IFC reference elements
  ...LANDSCAPE_COLORS,   // 0.7.1 71.19: road parts, plants, hardscape (physical colours, the same in both themes)
  ...RAIL_COLORS,   // 0.7.1 71.26: rails, ballast, sleepers by material
};

// ---------------------------------------------------------------------------- input

/** 0.8 EG.15: the saved ground PV arrays as tables on the terrain. */
function solarInput(project) {
  return (project.state.solar?.arrays || []).map((a) => ({ id: a.id, name: a.name, plan: planArray(project, a) })).filter((x) => x.plan.ok && x.plan.count);
}

export function siteInput(project, { species = null, ownModels = false } = {}) {
  const s = project.state, d = s.display;
  const eg0 = project.eg().surface || null;
  const ps = pitScene(project);   // 0.8 EG.27: the ground with the pits dug out of it
  const eg = ps.ground || eg0;
  const g = project.graded();
  const fg = g.surface || null;
  const items = g.items || [];
  // the outlines of what was graded in on top of an item: a corridor's side slopes stop there (site3d-corridor-body.js)
  const onTop = (x) => { const i = items.indexOf(x); return i < 0 || !g.regions ? null : owned(g.regions, g.owners || g.regions.map((_, k) => k), i, (o) => !!items[o]?.region && items[o].kind !== 'breakline').later; };
  return {
    units: s.units,
    styled: s,   // element styles: what each element keeps
    eg, fg,
    clipped: !!(s.merge?.clips || []).length,   // FX.776
    designRings: (g.regions || []).filter(Boolean),   // s-3212: what "Existing ground clipped" is cut along
    terrains: project.terrainViews3d ? project.terrainViews3d() : [],   // 0.12 CV.10: terrains shown on their own
    contours: { eg: eg ? (ps.ground ? (project.contoursOf ? project.contoursOf(ps.ground) : ps.ground.contours(Number(d.interval) || 1) || []) : project.contours(eg, 'eg')) : [], fg: fg ? project.contours(fg, 'fg') : [] },
    interval: Number(d.interval) || 1, major: Number(d.major) || 5, bandCount: Number(d.bandCount) || 8,
    // 0.4 V5: each breakline knows what it is (picking in 3D): a drawn one (its index), a point group's, or a feature line's
    breaklines: project.egBreaklines().filter((b) => !b.feature).map((b) => ({ ...b, owner: b.fromGroup ? { kind: 'breakline', id: 'group:' + b.name, name: b.name } : { kind: 'breakline', id: 'drawn:' + s.surface.breaklines.indexOf(b), name: b.name } })),
    features: (s.features || []).filter((f) => !f.construction || s.display?.construction !== false).map((f) => ({ id: f.id, name: f.name, pts: flattenFeature(f) })),   // 0.4 V5; 0.6 WL.24: arcs in pieces
    alignments: s.alignments.map((a) => ({ id: a.id, name: a.name, alignment: project.alignment(a), profile: project.designProfile(a) })),
    // sections: 0.7.1 71.19. With no existing ground, the corridors built on a flat stand-in ground (project.standInCorridors),
    // each with its warning (owner 2026-10-26: drawn, but plainly provisional)
    corridors: (eg ? items.filter((x) => (x.kind === 'corridor' || x.kind === 'ftemplate') && x.lines && x.clip?.after !== 0) : project.standInCorridors?.() || []).map((x) => ({ id: x.id, name: x.name, lines: x.shown?.lines || x.lines || {}, runs: !!x.shown?.lines, sections: x.sections || [], clip: x.shown?.own || null, warnings: x.warnings || [], cornerFill: x.cornerFill || [], later: onTop(x) })),   // a corridor cut by a clip boundary: every run of its lines; its meshes are cut to `clip` (site3d-bodies.js)
    pads: s.pads.map((p) => { const it = items.find((x) => x.id === p.id); return { id: p.id, name: p.name, pts: p.pts, z: Number(p.z), daylight: it?.daylight || [], daylightRuns: it?.shown?.daylight || null, under: it?.shown?.later?.length ? it.shown.later : null }; }),   // daylightRuns: 0.12 #2167
    // 0.7 LC.1 M2: each mass on the ground it was set on (existing, or the graded one by choice; no graded surface: existing)
    masses: (s.masses || []).map((m) => {
      const sf = (m.ground === 'fg' && fg) || eg, elev = sf ? (x, y) => { const z = sf.elevationAt(x, y, 1e-6); return Number.isFinite(z) ? z : null; } : null;
      const me = measureMass(m, elev);
      const shapes = globalThis.ccSiteShapes, shape = shapes && typeof shapes.get === 'function' ? shapes.get(m.id) || null : null;   // a host's true shape for this mass (massing.js shapedMesh; SuperCad Studio's 3D model)
      return { id: m.id, name: m.name, mass: m, z0: me.z0, zBottom: me.zBottom, levels: me.levels, shape };
    }),
    network: s.network, check: s.network ? project.networkCheck() : null,
    points: project.points,
    // 0.4 V4: the visible GIS layers with their features (gis-layers.js)
    gis: (s.gis?.layers || []).filter((l) => l.visible).map((l) => ({ id: l.id, name: l.name, color: l.color, features: project.gisFeatures?.get(l.id) || [] })),
    // 0.7.1 71.19: the Landscape workspace's plants and hardscape, standing on the graded surface (else the existing ground)
    // 0.7.1 71.22: retaining walls (sides.js) of pads and Landscape platforms / berms, owned as the plan selects them
    walls: items.filter((x) => x.walls?.length).map((x) => ({ walls: x.walls, owner: x.kind === 'pad' ? { kind: 'pad', id: x.id, name: x.name } : { kind: 'ls-grade', id: x.id, name: x.name } })),
    pits: ps.pits, pitNotes: ps.notes, pitCut: !!ps.ground,   // 0.8 EG.27
    solar: solarInput(project),   // 0.8 EG.15: ground PV tables on the terrain
    terrainTpl: terrainTplInput(project, eg, fg),   // 0.12 #2116: terrain templates on their surface
    tracks: railInput(eg ? items : project.standInCorridors?.() || []),   // 0.7.1 71.26: corridors built as railway tracks
    // CV.1 2026-11-12: each turnout's diverging rails at the main track's top of rail (its design profile; none = not drawn in 3D)
    turnouts: (project.allTurnouts?.() || []).flatMap((x) => { const pr = x.alignment.pvis?.length >= 2 ? project.designProfile(x.alignment) : null; return pr?.ok ? turnoutLines3d(x.placed, (sta) => pr.elevationAt(sta)).map((l) => ({ ...l, owner: { kind: 'alignment', id: x.alignment.id, name: x.alignment.name } })) : []; }),
    landscape: landscapeInput(project, { species, ownModels, zAt: fg || eg ? (x, y) => { const z = (fg || eg).elevationAt(x, y, 1e-6); return Number.isFinite(z) ? z : null; } : null }),
    extraSurfaces: project.extraViews3d ? project.extraViews3d() : [],   // civilcraft#6: the extra TIN surfaces
    ifcRefs: project.ifcRefs || [],   // 0.7.1 71.24: an opened IFC's other surfaces and elements (ifc-civil-read.js applyIfcImport), as reference
  };
}

// ---------------------------------------------------------------------------- colours

export function bandLevels(stats, n) {
  const levels = [];
  for (let i = 1; i < n; i++) levels.push(stats.minZ + ((stats.maxZ - stats.minZ) * i) / n);
  return levels;
}
/** The plan's band ramp (civilcraft.js): low blue-green → high ochre-brown, lightness readable on the theme. */
export function bandColor(t, dark) {
  const h = 190 - 160 * t, s = 45, l = dark ? 30 + 10 * t : 82 - 22 * t;
  return hslHex(h, s, l);
}
function hslHex(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
export function rgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) {
    const r = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/i.exec(String(hex));
    return r ? [r[1] / 255, r[2] / 255, r[3] / 255] : [0.5, 0.5, 0.5];
  }
  const v = parseInt(m[1], 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
}

// ---------------------------------------------------------------------------- building

export function buildSite3D(input, opts = {}) {
  const show = { ...SHOW_DEFAULTS, ...(opts.show || {}) };
  const exag = Math.min(10, Math.max(1, Number(opts.exag) || 1));
  const C = { ...DEFAULT_COLORS, ...(opts.colors || {}) };
  const units = input.units === 'm' ? 'm' : 'ft';
  const notes = [];
  const origin = siteOrigin(input);
  const L = (x, y, z) => [x - origin.x, y - origin.y, (z - origin.z) * exag];
  const scene = { units, origin, exag, meshes: [], lines: [], points: null, notes, labels: [], counts: { triangles: 0, segments: 0, points: 0, pipes: 0, structures: 0 } };
  // 0.5 WL.22: labels that face the camera (the view draws them); `at` is local like every position
  const label = (kind, text, x, y, z, color) => { if (show.labels && scene.labels.length < MAX_LABELS && Number.isFinite(z)) scene.labels.push({ text: String(text), at: L(x, y, z), kind, pri: LABEL_PRI[kind], color }); };

  // surfaces
  const surfs = [];
  if (show.eg && input.eg) surfs.push({ key: 'eg', name: t('surface.eg'), s: input.eg, color: C.surface });
  if (show.fg && input.fg) surfs.push({ key: 'fg', name: t('surface.fg'), s: input.fg, color: C.graded });
  if ((show.proposed || show.egclip) && input.eg && input.fg) {   // 0.15 FX.1021
    const d = designSplit(input.eg, input.fg, { rings: input.designRings });
    if (!d.ok) notes.push(t('s3.design.large'));
    else {
      if (show.proposed && d.proposed) surfs.push({ key: 'proposed', name: t('v3d.show.proposed'), s: d.proposed, color: C.graded });
      if (show.egclip && d.clipped) surfs.push({ key: 'egclip', name: t('v3d.show.egclip'), s: d.clipped, color: C.surface, ...(show.contours && !show.eg ? { list: d.clipped.contours(Number(input.interval) || 1) } : {}) });
      if (show.proposed && !d.proposed) notes.push(t('s3.design.none'));
    }
  }
  if (show.terrains !== false) for (const tn of input.terrains || []) surfs.push({ key: 'tn:' + tn.id, name: tn.name, s: tn.surface, color: C.graded, list: tn.contours });   // 0.12 CV.10
  if (show.terrains !== false) for (const x of input.extraSurfaces || []) surfs.push({ key: 'xs:' + x.id, name: x.name, s: x.surface, color: C.graded, list: x.contours });   // civilcraft#6
  for (const it of surfs) {
    const st = it.s.stats();
    const n = Math.max(2, Math.min(64, Number(opts.bandCount ?? input.bandCount) || 8));
    const map = opts.color === 'map' && opts.drape && !opts.cutfillMeshes && !(it.key === 'eg' && !show.mapeg) && !(it.key === 'egclip' && !show.mapclip);   // 0.4 V3: map layers draped on the surface (white, so the picture shows true)
    const bands = opts.color !== 'single' && !map ? { levels: bandLevels(st, n), colors: Array.from({ length: n }, (_, i) => rgb(bandColor(i / Math.max(1, n - 1), !!opts.dark))) } : null;
    const exact = opts.cutfillMeshes?.meshes?.[it.key] || null;   // FX.1092: depth per vertex, color per pixel
    const m = exact || surfaceMesh(it.s, origin, exag, bands, map ? [1, 1, 1] : rgb(it.color));
    if (map && !exact) m.uvs = drapeUVs(m.positions, origin, opts.drape);
    scene.meshes.push({ key: it.key, name: it.name, ...m });
    scene.counts.triangles += m.indices.length / 3;
    if (show.triangles) scene.lines.push({ key: it.key + '-tin', name: it.name + ' triangles', color: C.tin, positions: surfaceEdges(it.s, origin, exag, false, it.key === 'fg' && input.clipped) });
    if (show.boundary) scene.lines.push({ key: it.key + '-edge', name: it.name + ' edge', color: C.edge, positions: surfaceEdges(it.s, origin, exag, true) });
    if (show.contours) {
      const list = it.list || input.contours?.[it.key] || [];
      const step = (Number(input.interval) || 1) * (Number(input.major) || 5);
      const isMaj = (z) => step > 0 && Math.abs(z / step - Math.round(z / step)) < 1e-6;
      const maj = [], min = [];
      for (const c of list) {
        polySegs(isMaj(c.z) ? maj : min, c.pts.map((p) => L(p.x, p.y, c.z)), c.closed);
        if (isMaj(c.z) && c.pts.length >= 4) { const m = c.pts[Math.floor(c.pts.length / 2)]; label('contour', fixed(c.z, step < 1 ? 1 : 0).replace(/,/g, ''), m.x, m.y, c.z, C.major); }
      }
      if (min.length) scene.lines.push({ key: it.key + '-minor', name: t('s3.contours.minor', { surface: it.name }), color: C.minor, positions: new Float32Array(min) });
      if (maj.length) scene.lines.push({ key: it.key + '-major', name: t('s3.contours.major', { surface: it.name }), color: C.major, positions: new Float32Array(maj) });
    }
  }

  // 0.4 V5: line sets carry owners — `owners` [{kind, id, name}] and `segOwner` (Uint32, one per segment) — so a click can
  // pick an alignment, a pad, a feature line or a breakline, and the view can highlight what is selected
  const owned = () => { const seg = [], owners = [], so = []; return { seg, add(owner, fn) { const n0 = seg.length; fn(seg); const k = owners.push(owner) - 1; for (let i = n0; i < seg.length; i += 6) so.push(k); }, done(extra) { return { ...extra, positions: new Float32Array(seg), owners, segOwner: new Uint32Array(so) }; } }; };

  buildLines3D({
    show, C, units, L, scene, label, owned, input, polySegs,
  });

  // pads and their daylight lines
  if (show.pads) {
    const pad = owned(), day = owned();
    for (const p of input.pads || []) {
      if (!Number.isFinite(p.z) || (p.pts || []).length < 3) continue;
      const ow = { kind: 'pad', id: p.id, name: p.name };
      // 0.12 FX.483 (#2116): each corner at its OWN elevation when it carries one (the corner table, a ramp), as the surface is graded;
      // the outline was drawn flat at the pad's single elevation and floated off the surface
      const cz = (q) => (Number.isFinite(q.z) ? q.z : p.z);
      if (p.under) for (const run of visibleRuns(p.pts.map((q) => ({ x: q.x, y: q.y, z: cz(q) })), true, { later: p.under })) pad.add(ow, (seg) => polySegs(seg, run.map((q) => L(q.x, q.y, q.z)), false));   // 0.12 #2167
      else pad.add(ow, (seg) => polySegs(seg, p.pts.map((q) => L(q.x, q.y, cz(q))), true));
      label('pad', p.name, p.pts.reduce((a, q) => a + q.x, 0) / p.pts.length, p.pts.reduce((a, q) => a + q.y, 0) / p.pts.length, p.pts.reduce((a, q) => a + cz(q), 0) / p.pts.length, C.pad);
      // 0.12 #2167: only the parts of the daylight line not under another object or outside a clip boundary
      if (p.daylightRuns) for (const run of p.daylightRuns) day.add(ow, (seg) => polySegs(seg, run.filter((q) => Number.isFinite(q.z)).map((q) => L(q.x, q.y, q.z)), false));
      else day.add(ow, (seg) => polySegs(seg, (p.daylight || []).filter((q) => Number.isFinite(q.z)).map((q) => L(q.x, q.y, q.z)), true));
    }
    if (pad.seg.length) scene.lines.push(pad.done({ key: 'pads', name: t('scene.layer.pads'), color: C.pad }));
    if (day.seg.length) scene.lines.push(day.done({ key: 'daylight', name: t('scene.layer.dayl'), color: C.daylight }));
  }
  if (input.styled) scene.lines = styleLines3D(scene.lines, input.styled, stylesOf(input.styled));   // element styles (s-3037)

  buildBodies3D({
    show, exag, C, units, notes, L, scene, label, input, meshBuilder,
    looks: input.styled ? bodyLooks3D(input.styled, stylesOf(input.styled)) : null,   // element styles: component solids and pad walls
  });
  if (show.templates !== false && input.terrainTpl?.length) {   // 0.12 #2116
    const tb = meshBuilder();
    if (templateMesh(tb, input.terrainTpl, L, label)) scene.meshes.push({ key: 'templates', name: t('tpl.tb.tt'), onGround: true, ...tb.done() });
  }
  if (show.hardscape && input.landscape?.hard?.length) {
    const hb = meshBuilder();
    if (hardMesh(hb, input.landscape.hard, L, exag, C)) scene.meshes.push({ key: 'hardscape', name: t('s3.hardscape'), onGround: true, ...hb.done() });
  }
  buildObjects3D({
    show, exag, C, units, notes, origin, L, scene, label, input, rgb, meshBuilder, cylinder, box, MAX_GIS_SEGMENTS,
  });

  // survey points
  if (show.points && input.points?.length) {
    const pos = [], ids = [];
    for (const p of input.points) {
      if (p.z === null || !Number.isFinite(p.z)) continue;
      pos.push(...L(p.x, p.y, p.z)); ids.push(p.n);
      label('point', t('s3.label.point', { n: p.n, z: fixed(p.z, 2).replace(/,/g, '') }), p.x, p.y, p.z, C.point);
    }
    if (ids.length) scene.points = { positions: new Float32Array(pos), ids, color: C.point };
    scene.counts.points = ids.length;
  }

  for (const l of scene.lines) scene.counts.segments += l.positions.length / 6;
  if (show.labels && scene.labels.length >= MAX_LABELS) notes.push(t('s3.labels.cut', { n: MAX_LABELS.toLocaleString('en-US') }));
  if (opts.cutfillMeshes) { scene.cutfill = opts.cutfillMeshes.spec; scene.cutfillStats = { pieces: opts.cutfillMeshes.pieces, triangles: opts.cutfillMeshes.triangles, ms: opts.cutfillMeshes.ms }; }
  scene.bbox = bboxOf(scene);
  return scene;
}

/**
 * Which labels to draw for this view (0.5 WL.22): each label's box on screen (`w` px wide when the view measured it, else
 * estimated; `h` px tall, standing on its point) — off screen or behind the eye: not drawn; then by priority and, within
 * one, nearest first, a label is drawn only when its box overlaps none already drawn. `project(at)` → [x, y, depth] | null.
 */
export function declutterLabels(labels, project, { w, h, hPx = 16, charPx = 7, gap = 2 } = {}) {
  const vis = new Uint8Array(labels.length), cand = [];
  labels.forEach((l, i) => {
    const s = project(l.at);
    if (!s || s[0] < -50 || s[0] > w + 50 || s[1] < -20 || s[1] > h + 20) return;
    const lw = l.w || l.text.length * charPx + 8;
    cand.push({ i, x0: s[0] - lw / 2 - gap, x1: s[0] + lw / 2 + gap, y0: s[1] - 6 - hPx - gap, y1: s[1] - 6 + gap, d: s[2], pri: l.pri ?? 9 });
  });
  cand.sort((a, b) => a.pri - b.pri || a.d - b.d);
  const cell = 64, grid = new Map(), key = (cx, cy) => cx + ',' + cy;
  for (const c of cand) {
    const cx0 = Math.floor(c.x0 / cell), cx1 = Math.floor(c.x1 / cell), cy0 = Math.floor(c.y0 / cell), cy1 = Math.floor(c.y1 / cell);
    let hit = false;
    for (let cx = cx0; cx <= cx1 && !hit; cx++) for (let cy = cy0; cy <= cy1 && !hit; cy++) for (const o of grid.get(key(cx, cy)) || []) if (o.x0 < c.x1 && c.x0 < o.x1 && o.y0 < c.y1 && c.y0 < o.y1) { hit = true; break; }
    if (hit) continue;
    vis[c.i] = 1;
    for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) { const k = key(cx, cy); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c); }
  }
  return vis;
}

/** x, y: the existing ground's local origin (else the first thing with coordinates); z: its lowest elevation, rounded down. */
export function siteOrigin(input) {
  const s = input.eg || input.fg || input.terrains?.[0]?.surface;
  if (s) { const st = s.stats(); return { x: s.ox, y: s.oy, z: Math.floor(Math.min(st.minZ, input.fg && input.eg ? input.fg.stats().minZ : Infinity)) }; }
  const first = input.points?.find((p) => Number.isFinite(p.x)) || input.network?.structures?.[0] || input.alignments?.[0]?.alignment?.pis?.[0];
  let z = Infinity;
  for (const p of input.points || []) if (Number.isFinite(p.z) && p.z < z) z = p.z;
  return { x: first ? Math.floor(first.x) : 0, y: first ? Math.floor(first.y) : 0, z: Number.isFinite(z) ? Math.floor(z) : 0 };
}

function polySegs(out, pts, closed) {
  for (let i = 0; i + 1 < pts.length; i++) out.push(...pts[i], ...pts[i + 1]);
  if (closed && pts.length > 2) out.push(...pts[pts.length - 1], ...pts[0]);
}

function bboxOf(scene) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const add = (a) => { for (let i = 0; i < a.length; i += 3) for (let k = 0; k < 3; k++) { const v = a[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; } };
  for (const m of scene.meshes) add(m.positions);
  for (const l of scene.lines) add(l.positions);
  if (scene.points) add(scene.points.positions);
  for (const s of scene.instances || []) for (let i = 0; i < s.count; i++) {   // 0.7.1 71.19: each plant's box
    add([s.at[3 * i] - s.size[3 * i] / 2, s.at[3 * i + 1] - s.size[3 * i + 1] / 2, s.at[3 * i + 2], s.at[3 * i] + s.size[3 * i] / 2, s.at[3 * i + 1] + s.size[3 * i + 1] / 2, s.at[3 * i + 2] + s.size[3 * i + 2]]);
  }
  if (min[0] === Infinity) return null;
  return { min, max };
}

// ---------------------------------------------------------------------------- surfaces

/**
 * One indexed mesh for a TIN surface: smooth vertex normals (in exaggerated space). With bands, each triangle is cut
 * at the band levels (true elevations) into pieces of one colour, so the band edges are sharp and exactly at the levels.
 */
/** 0.4 V3: texture coordinates for a drape over the box { minX, minY, maxX, maxY } (project coordinates): u east, v north. */
export function drapeUVs(positions, O, box) {
  const w = Math.max(box.maxX - box.minX, 1e-9), h = Math.max(box.maxY - box.minY, 1e-9), out = new Float32Array((positions.length / 3) * 2);
  for (let i = 0, j = 0; i < positions.length; i += 3, j += 2) { out[j] = (positions[i] + O.x - box.minX) / w; out[j + 1] = (positions[i + 1] + O.y - box.minY) / h; }
  return out;
}

/** Smooth vertex normals of a TIN surface (area-weighted face normals, faces turned to face up), in exaggerated space: Float64, 3 per vertex. */
export function surfaceNormals(s, exag) {
  const { X, Y, Z, tris } = s;
  const nV = X.length;
  const N = new Float64Array(nV * 3);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2];
    const ux = X[b] - X[a], uy = Y[b] - Y[a], uz = (Z[b] - Z[a]) * exag, vx = X[c] - X[a], vy = Y[c] - Y[a], vz = (Z[c] - Z[a]) * exag;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    for (const v of [a, b, c]) { N[3 * v] += nx; N[3 * v + 1] += ny; N[3 * v + 2] += nz; }
  }
  for (let v = 0; v < nV; v++) { const l = Math.hypot(N[3 * v], N[3 * v + 1], N[3 * v + 2]) || 1; N[3 * v] /= l; N[3 * v + 1] /= l; N[3 * v + 2] /= l; if (l === 1 && !N[3 * v + 2]) N[3 * v + 2] = 1; }
  return N;
}

/** A face this much steeper (degrees) than its neighbour is a crease (a pad's edge, a slope's foot, a breakline): their normals are not averaged. */
export const CREASE_DEGREES = 14;

/**
 * Normals for lighting, per triangle CORNER (9 numbers per triangle: corner k of triangle t at 9t + 3k): at each vertex the area-weighted average of the
 * faces that lie within CREASE_DEGREES of the corner's own face, so a flat pad meeting its slope or the natural ground keeps a sharp edge and does not
 * smear one normal across it (that smear was the dark and light spikes at pad corners and the torn edges where graded slopes meet the ground).
 */
export function creaseNormals(s, exag, deg = CREASE_DEGREES) {
  const { X, Y, Z, tris } = s, nT = tris.length / 3, nV = X.length;
  const F = new Float64Array(nT * 3), U = new Float64Array(nT * 3);   // area-weighted face normals (turned up) and the unit ones
  for (let t = 0; t < nT; t++) {
    const a = tris[3 * t], b = tris[3 * t + 1], c = tris[3 * t + 2];
    const ux = X[b] - X[a], uy = Y[b] - Y[a], uz = (Z[b] - Z[a]) * exag, vx = X[c] - X[a], vy = Y[c] - Y[a], vz = (Z[c] - Z[a]) * exag;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    F[3 * t] = nx; F[3 * t + 1] = ny; F[3 * t + 2] = nz;
    const l = Math.hypot(nx, ny, nz) || 1; U[3 * t] = nx / l; U[3 * t + 1] = ny / l; U[3 * t + 2] = nz / l;
  }
  const start = new Int32Array(nV + 1);
  for (let i = 0; i < tris.length; i++) start[tris[i] + 1]++;
  for (let v = 0; v < nV; v++) start[v + 1] += start[v];
  const fillAt = start.slice(0, nV), list = new Int32Array(tris.length);
  for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) list[fillAt[tris[3 * t + k]]++] = t;
  const cosMin = Math.cos((deg * Math.PI) / 180), out = new Float64Array(nT * 9);
  for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) {
    const v = tris[3 * t + k];
    let sx = 0, sy = 0, sz = 0;
    for (let q = start[v]; q < start[v + 1]; q++) {
      const u = list[q];
      if (U[3 * t] * U[3 * u] + U[3 * t + 1] * U[3 * u + 1] + U[3 * t + 2] * U[3 * u + 2] >= cosMin) { sx += F[3 * u]; sy += F[3 * u + 1]; sz += F[3 * u + 2]; }
    }
    const l = Math.hypot(sx, sy, sz);
    const o = 9 * t + 3 * k;
    if (l > 0) { out[o] = sx / l; out[o + 1] = sy / l; out[o + 2] = sz / l; } else { out[o] = 0; out[o + 1] = 0; out[o + 2] = 1; }
  }
  return out;
}

/**
 * FX.1092: the exact "Cut and fill" meshes for the existing and the proposed ground (cutfill-3d.js), in the scene's local frame, or null when the exact way
 * does not apply (a surface missing, too large: cutfill-3d.js limits) so the caller keeps the grid picture. spec = platform-ui.js exact3d().
 */
export function cutFillFor(input, exag, spec) {
  if (!spec || !input.eg || !input.fg) return null;
  if ((input.eg.tris.length + input.fg.tris.length) / 3 > EXACT_MAX_TRIANGLES) return null;   // too large for the exact way: the grid picture
  const origin = siteOrigin(input), ex = Math.min(10, Math.max(1, Number(exag) || 1));
  const r = cutFillMeshes(input.eg, input.fg, { origin, exag: ex, regions: spec.regions, normals: { eg: creaseNormals(input.eg, ex), fg: creaseNormals(input.fg, ex) }, colorAt: spec.colorAt });
  return r.ok ? { ...r, spec: spec.shader } : null;
}

/**
 * FX.1093: the same exact colors for a KEPT volume surface (surface-volume-ui.js exact3d()): its own two surfaces (any of eg, fg, sf<n>), its own bands and
 * colors, and only inside its outline (spec.regions; none = the whole overlap). The two meshes are keyed as the scene keys its surfaces ('eg', 'fg', 'xs:<id>').
 */
export function cutFillForPair(input, exag, spec) {
  if (!spec) return null;
  const pick = (k) => (k === 'eg' ? input.eg : k === 'fg' ? input.fg : (input.extraSurfaces || []).find((x) => x.id === k)?.surface) || null;
  const A = pick(spec.base), B = pick(spec.comp);
  if (!A || !B) return null;
  if ((A.tris.length + B.tris.length) / 3 > EXACT_MAX_TRIANGLES) return null;
  const ex = Math.min(10, Math.max(1, Number(exag) || 1)), sk = (k) => (k === 'eg' || k === 'fg' ? k : 'xs:' + k);
  const r = cutFillMeshes(A, B, { origin: siteOrigin(input), exag: ex, regions: spec.regions, normals: { eg: creaseNormals(A, ex), fg: creaseNormals(B, ex) }, colorAt: spec.colorAt });
  return r.ok ? { ...r, meshes: { [sk(spec.base)]: r.meshes.eg, [sk(spec.comp)]: r.meshes.fg }, spec: spec.shader } : null;
}

export function surfaceMesh(s, O, exag, bands, single) {
  const { X, Y, Z, tris } = s;
  const nV = X.length;
  const dx = s.ox - O.x, dy = s.oy - O.y;
  const NC = creaseNormals(s, exag);   // per triangle corner: a crease keeps its edge
  const pos = [], nor = [], col = [], idx = [];
  const upCCW = (i0, i1, i2) => { const ux = pos[3 * i1] - pos[3 * i0], uy = pos[3 * i1 + 1] - pos[3 * i0 + 1], vx = pos[3 * i2] - pos[3 * i0], vy = pos[3 * i2 + 1] - pos[3 * i0 + 1]; return ux * vy - uy * vx >= 0; };
  const tri = (i0, i1, i2) => { if (upCCW(i0, i1, i2)) idx.push(i0, i1, i2); else idx.push(i0, i2, i1); };
  const push = (x, y, z, nx, ny, nz, c) => { pos.push(x + dx, y + dy, (z - O.z) * exag); nor.push(nx, ny, nz); col.push(c[0], c[1], c[2]); return pos.length / 3 - 1; };
  if (!bands) {
    for (let t = 0; t < tris.length; t += 3) {
      const ids = [0, 1, 2].map((k) => { const v = tris[t + k], o = 3 * t + 3 * k; return push(X[v], Y[v], Z[v], NC[o], NC[o + 1], NC[o + 2], single); });
      tri(ids[0], ids[1], ids[2]);
    }
  } else {
    const { levels, colors } = bands;
    const band = (z) => { let b = 0; while (b < levels.length && z > levels[b]) b++; return b; };
    for (let t = 0; t < tris.length; t += 3) {
      const vs = [tris[t], tris[t + 1], tris[t + 2]];
      const bs = vs.map((v) => band(Z[v]));
      const lo = Math.min(...bs), hi = Math.max(...bs);
      if (lo === hi) {
        const ids = vs.map((v, k) => push(X[v], Y[v], Z[v], NC[3 * t + 3 * k], NC[3 * t + 3 * k + 1], NC[3 * t + 3 * k + 2], colors[lo]));
        tri(ids[0], ids[1], ids[2]);
        continue;
      }
      const poly0 = vs.map((v, k) => [X[v], Y[v], Z[v], NC[3 * t + 3 * k], NC[3 * t + 3 * k + 1], NC[3 * t + 3 * k + 2]]);
      for (let b = lo; b <= hi; b++) {
        let poly = poly0;
        if (b > 0) poly = clipZ(poly, levels[b - 1], 1);
        if (b < levels.length) poly = clipZ(poly, levels[b], -1);
        if (poly.length < 3) continue;
        const ids = poly.map((q) => { const l = Math.hypot(q[3], q[4], q[5]) || 1; return push(q[0], q[1], q[2], q[3] / l, q[4] / l, q[5] / l, colors[b]); });
        for (let k = 1; k + 1 < ids.length; k++) tri(ids[0], ids[k], ids[k + 1]);
      }
    }
  }
  return { positions: new Float32Array(pos), normals: new Float32Array(nor), colors: new Float32Array(col), indices: new Uint32Array(idx) };
}

/** Keep the part of a polygon with z ≥ level (side 1) or z ≤ level (side −1); every attribute interpolated. */
function clipZ(poly, level, side) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = (a[2] - level) * side, db = (b[2] - level) * side;
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const t = da / (da - db);
      const p = a.map((v, k) => v + (b[k] - v) * t);
      p[2] = level;
      out.push(p);
    }
  }
  return out;
}

/** Triangle edges (all) or the surface's outer edge (edges with one triangle), as segment pairs. */
function surfaceEdges(s, O, exag, outerOnly, noWalls = false) {   // noWalls: FX.776, a clip boundary's step is not drawn as triangles
  const { X, Y, Z, tris } = s, dx = s.ox - O.x, dy = s.oy - O.y;
  const out = [];
  const seg = (a, b) => out.push(X[a] + dx, Y[a] + dy, (Z[a] - O.z) * exag, X[b] + dx, Y[b] + dy, (Z[b] - O.z) * exag);
  if (!outerOnly) {
    const e = noWalls ? edgesNoWalls(s) : s.edges();
    for (let i = 0; i < e.length; i += 2) seg(e[i], e[i + 1]);
  } else {
    const dir = new Set();
    const key = (a, b) => a * 4294967296 + b;
    for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) dir.add(key(tris[t + k], tris[t + (k + 1) % 3]));
    for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = tris[t + k], b = tris[t + (k + 1) % 3];
      if (!dir.has(key(b, a))) seg(a, b);
    }
  }
  return new Float32Array(out);
}

// ---------------------------------------------------------------------------- pipes and structures

export function meshBuilder() {
  const pos = [], nor = [], col = [], idx = [], triOwner = [], owners = [];
  return {
    pos, nor, col, idx,
    owner(o) { owners.push(o); },
    tri(a, b, c) { idx.push(a, b, c); triOwner.push(owners.length - 1); },
    vert(p, n, c) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); col.push(c[0], c[1], c[2]); return pos.length / 3 - 1; },
    count() { return owners.length; },
    done() { return { positions: new Float32Array(pos), normals: new Float32Array(nor), colors: new Float32Array(col), indices: new Uint32Array(idx), owners, triOwner: new Uint32Array(triOwner) }; },
  };
}

/** 0.6 WL.27: an upright box centred on (x, y), turned by ang, half sizes hl (along) × hw (across), from z0 to z1. */
function box(B, x, y, ang, hl, hw, z0, z1, L, exag, color) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const P = (a, b, z) => L(x + a * c - b * s, y + a * s + b * c, z);
  const nrm = (n) => { const m = [n[0], n[1], n[2] / exag], l = Math.hypot(...m) || 1; return m.map((v) => v / l); };
  const corners = [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]];
  for (let k = 0; k < 4; k++) {
    const [a0, b0] = corners[k], [a1, b1] = corners[(k + 1) % 4];
    const ex = a1 - a0, ey = b1 - b0, el = Math.hypot(ex, ey), nx = ey / el, ny = -ex / el;   // outward (corners run anticlockwise)
    const n = nrm([nx * c - ny * s, nx * s + ny * c, 0]);
    const v = [P(a0, b0, z0), P(a1, b1, z0), P(a1, b1, z1), P(a0, b0, z1)].map((p) => B.vert(p, n, color));
    B.tri(v[0], v[1], v[2]); B.tri(v[0], v[2], v[3]);
  }
  for (const [z, up] of [[z0, false], [z1, true]]) {
    const n = nrm([0, 0, up ? 1 : -1]), v = corners.map(([a, b]) => B.vert(P(a, b, z), n, color));
    if (up) { B.tri(v[0], v[1], v[2]); B.tri(v[0], v[2], v[3]); } else { B.tri(v[0], v[2], v[1]); B.tri(v[0], v[3], v[2]); }
  }
}

/** A cylinder of radius r around the segment a → b (project coordinates, true scale), then mapped by L (local + exaggeration). */
function cylinder(B, a, b, r, sides, caps, L, exag, color) {
  const ax = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...ax);
  if (len <= 0) return;
  const w = ax.map((v) => v / len);
  let u = Math.abs(w[2]) < 0.9 ? [-w[1], w[0], 0] : [1, 0, 0];
  const ul = Math.hypot(...u); u = u.map((v) => v / ul);
  const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  // normals through the exaggeration: n' ∝ (nx, ny, nz / exag)
  const nrm = (n) => { const m = [n[0], n[1], n[2] / exag], l = Math.hypot(...m) || 1; return m.map((x) => x / l); };
  const ring = [];
  for (let k = 0; k < sides; k++) {
    const t = (2 * Math.PI * k) / sides, c = Math.cos(t), s = Math.sin(t);
    const n = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
    const p0 = L(a[0] + n[0] * r, a[1] + n[1] * r, a[2] + n[2] * r), p1 = L(b[0] + n[0] * r, b[1] + n[1] * r, b[2] + n[2] * r);
    const nn = nrm(n);
    ring.push([B.vert(p0, nn, color), B.vert(p1, nn, color)]);
  }
  for (let k = 0; k < sides; k++) {
    const [a0, a1] = ring[k], [b0, b1] = ring[(k + 1) % sides];
    B.tri(a0, b0, b1); B.tri(a0, b1, a1);
  }
  if (caps) {
    for (const [end, sgn, j] of [[a, -1, 0], [b, 1, 1]]) {
      const n = nrm(w.map((x) => x * sgn));
      const c = B.vert(L(end[0], end[1], end[2]), n, color);
      const rim = ring.map((q) => { const i = q[j]; return B.vert([B.pos[3 * i], B.pos[3 * i + 1], B.pos[3 * i + 2]], n, color); });
      for (let k = 0; k < sides; k++) { if (sgn > 0) B.tri(c, rim[k], rim[(k + 1) % sides]); else B.tri(c, rim[(k + 1) % sides], rim[k]); }
    }
  }
}

// ---------------------------------------------------------------------------- picking

/**
 * What is under a screen pixel. `cam` is camera.js's Camera looking at the scene's local (exaggerated) space.
 * Survey points within `tol` pixels win when they are not behind a pipe or structure that was hit; then pipes and
 * structures (ray against their triangles, found even under the ground); then the surfaces (the elevation read there).
 */
/** The nearest hit of a ray on the surfaces (meshes without owners), as a ray parameter, or null. */
function surfaceHit(scene, o, d) {
  let t = null;
  for (const m of scene.meshes) {
    if (m.owners) continue;
    const P = m.positions, I = m.indices;
    for (let k = 0; k < I.length; k += 3) {
      const h = rayTri(o, d, [P[3 * I[k]], P[3 * I[k] + 1], P[3 * I[k] + 2]], [P[3 * I[k + 1]], P[3 * I[k + 1] + 1], P[3 * I[k + 1] + 2]], [P[3 * I[k + 2]], P[3 * I[k + 2] + 1], P[3 * I[k + 2] + 2]]);
      if (h !== null && (t === null || h < t)) t = h;
    }
  }
  return t;
}

export function pickSite(scene, cam, sx, sy, { tol = 8 } = {}) {
  if (!scene) return null;
  const { o, d } = cam.ray(sx, sy);
  const toProject = (p) => ({ x: p[0] + scene.origin.x, y: p[1] + scene.origin.y, z: p[2] / scene.exag + scene.origin.z });
  // pipes and structures are mostly buried: they are found through the ground, so they are tested first and win
  let best = null;
  // 0.7.1 71.19: a road or hardscape (onGround) lies on the ground: it is tested before the ground and wins a tie with it, but
  // is not found through a hill in front of it the way buried pipes are
  const rank = (m) => (m.owners ? (m.onGround ? 1 : 2) : 0);
  const meshes = [...scene.meshes].sort((a, b) => rank(b) - rank(a));
  for (const m of meshes) {
    if (best && rank(best.m) === 2 && rank(m) < 2) break;
    const P = m.positions, I = m.indices;
    if (best && rank(best.m) === 1 && m.key === 'eg' && scene.meshes.some((q) => q.key === 'fg')) continue;   // the see-through ground over it
    const tie = best && rank(best.m) === 1 && !m.owners ? 1 - 1e-6 : 1;
    for (let t = 0; t < I.length; t += 3) {
      const a = [P[3 * I[t]], P[3 * I[t] + 1], P[3 * I[t] + 2]], b = [P[3 * I[t + 1]], P[3 * I[t + 1] + 1], P[3 * I[t + 1] + 2]], c = [P[3 * I[t + 2]], P[3 * I[t + 2] + 1], P[3 * I[t + 2] + 2]];
      const hit = rayTri(o, d, a, b, c);
      if (hit !== null && (!best || hit < best.t * tie)) best = { t: hit, m, tri: t / 3 };
    }
  }
  if (scene.points) {
    const P = scene.points.positions, vp = cam.viewProj();
    let pb = null;
    for (let i = 0; i < P.length; i += 3) {
      const p = [P[i], P[i + 1], P[i + 2]], s = cam.project(p, vp);
      if (!s) continue;
      const dd = Math.hypot(s[0] - sx, s[1] - sy);
      if (dd <= tol && (!pb || dd < pb.dd)) pb = { dd, i: i / 3, p };
    }
    if (pb) {
      const along = (pb.p[0] - o[0]) * d[0] + (pb.p[1] - o[1]) * d[1] + (pb.p[2] - o[2]) * d[2];
      const solid = best && best.m.owners;
      if (!solid || along <= best.t * 1.001) return { kind: 'point', id: scene.points.ids[pb.i], name: t('s3.point', { n: scene.points.ids[pb.i] }), at: toProject(pb.p) };
    }
  }
  // 0.4 V5: an owned line within tol px, unless the ground is in front of it
  {
    const vp = cam.viewProj();
    let lb = null;
    const groundT = scene.meshes.filter((m) => !m.owners).length ? surfaceHit(scene, o, d) : null;
    for (const l of scene.lines) {
      if (!l.owners) continue;
      const P = l.positions;
      for (let i = 0, k = 0; i < P.length; i += 6, k++) {
        const a = [P[i], P[i + 1], P[i + 2]], b = [P[i + 3], P[i + 4], P[i + 5]], sa = cam.project(a, vp), sb = cam.project(b, vp);
        if (!sa || !sb) continue;
        const ex = sb[0] - sa[0], ey = sb[1] - sa[1], L2 = ex * ex + ey * ey, u = L2 ? Math.max(0, Math.min(1, ((sx - sa[0]) * ex + (sy - sa[1]) * ey) / L2)) : 0;
        const dd = Math.hypot(sx - sa[0] - ex * u, sy - sa[1] - ey * u);
        if (dd > tol || (lb && dd >= lb.dd)) continue;
        const p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
        const along = (p[0] - o[0]) * d[0] + (p[1] - o[1]) * d[1] + (p[2] - o[2]) * d[2];
        if (groundT !== null && along > groundT * 1.01 + 1e-6) continue;   // behind a hill
        lb = { dd, l, k, p };
      }
    }
    // a pipe or structure right under the cursor wins over a line a few pixels away (a line within 3 px still wins)
    const solidUnder = best && best.m.owners && !best.m.onGround;
    if (lb && (!solidUnder || lb.dd <= 3)) { const ow = lb.l.owners[lb.l.segOwner[lb.k]]; return { kind: ow.kind, id: ow.id, name: ow.name, at: toProject(lb.p) }; }
  }
  // 0.7.1 71.19: a plant (its box) nearer than whatever else was hit, unless that is a buried pipe or structure
  const plant = scene.instances?.length ? pickInstances(scene, o, d) : null;
  if (plant && (!best || rank(best.m) < 2) && (!best || plant.t < best.t)) {
    const ow = plant.set.owners[plant.set.instOwner[plant.i]];
    return { kind: ow.kind, id: ow.id, name: ow.name, at: toProject([o[0] + d[0] * plant.t, o[1] + d[1] * plant.t, o[2] + d[2] * plant.t]) };
  }
  if (!best) return null;
  const at = toProject([o[0] + d[0] * best.t, o[1] + d[1] * best.t, o[2] + d[2] * best.t]);
  if (best.m.owners) { const ow = best.m.owners[best.m.triOwner[best.tri]]; return { kind: ow.kind, id: ow.id, name: ow.name, at }; }
  return { kind: 'surface', id: best.m.key, name: best.m.name, at };
}
