/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ifcout.js — a dome as an IFC4 file (0.11 DOME.1 / DOME.2), written straight from the element list of build.js. Host-free, so every host
 * (and a script) can save the same file. Written from ISO 10303-21 and buildingSMART's published IFC4 schema.
 *
 * What is in the file: IfcProject › IfcSite › IfcBuilding › IfcBuildingStorey; one element per item of the list in its own class (IfcFooting,
 * IfcSlab, IfcWall, IfcRoof with the type DOME_ROOF, IfcCovering for the foam and the membrane), each a set of IfcRevolvedAreaSolid (the true
 * surface of revolution of a many-sided profile, not a faceted mesh) with a colour, a `CadCraft_Dome` property set, base quantities and a
 * material; one IfcGroup for the whole dome; the design figures and the first membrane forces on the building as `CadCraft_DomeDesign`.
 * Lengths in millimetres, areas m², volumes m³, angles in radians. GlobalIds come from the dome's name and the element's key, so the same
 * dome writes the same file (pass `date` to fix the timestamp).
 * 0.12 DOME.7 (bim-host): the other piece kinds are written too: `ext` -> IfcExtrudedAreaSolid (a hole = IfcArbitraryProfileDefWithVoids), `mesh` ->
 * IfcTriangulatedFaceSet (closed), `bar` -> IfcReinforcingBar with an IfcSweptDiskSolid on a polyline, `rev` with `at` (its axis moved). An element
 * with `level` (mm above the dome's floor) is on an IfcBuildingStorey at that height. A door or window element (IFCDOOR / IFCWINDOW) is written with
 * OverallWidth and OverallHeight, its base at the opening's sill, and, when it has `fills`, with the opening it stands in: an IfcOpeningElement (a box
 * through the host: the oriented box round the door's own shape, 10 mm proud of each face) related to the host by IfcRelVoidsElement and to the door by
 * IfcRelFillsElement, so the door lists in a door schedule with the wall (or shell) it is in. The host is chosen by openingHostFor().
 * Not written: type objects, classification.
 *
 * 0.12 DOME.13 (hosts2): `toIfc(result, { schema: 'IFC2X3' })` writes the same element list as an IFC2X3 file (schema IFC2X3_TC1), from the same code: only the lines where the two schemas differ
 * branch on `v23`, each marked "IFC2X3". The differences handled: there is no IfcTriangulatedFaceSet, so a closed mesh is an IfcFacetedBrep (one IfcFace per triangle in an
 * IfcClosedShell, representation type Brep); an IfcStyledItem names an IfcPresentationStyleAssignment (not the surface style itself), IfcSurfaceStyleShading has no transparency, so a
 * see-through colour is an IfcSurfaceStyleRendering; IfcMaterial has only a Name; a quantity has no Formula; IfcOpeningElement, IfcDoor, IfcWindow, the walls and the other building
 * elements have fewer attributes after Tag (T23 below: a door or window has just OverallHeight and OverallWidth; a wall, beam, column, member, plate and ramp flight none; IfcRoof
 * has ShapeType and IfcStair / IfcRamp too (required there), IfcBuildingElementProxy has CompositionType, IfcReinforcingBar has BarRole in place of PredefinedType, and IfcStairFlight has no
 * PredefinedType); IfcSweptDiskSolid has StartParam and EndParam REQUIRED (0 and the number of segments, the parameter of a polyline), and the header names the schema. The enumeration
 * values each class accepts in IFC2X3 are in ENUM23, checked against lib/ifc/schema-ifc2x3.js by bin/test-dome.mjs (a value the class does not have is written NOTDEFINED). Not checked
 * against the standard text (not available here): the representation type string 'AdvancedSweptSolid' for a swept disk, which the reader does not constrain and the BimCraft host
 * writes the same way.
 */
import { polyArea2 } from './geometry.js';

const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
function hash32(s, seed) { let h = seed >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; } return (h ^ (h >>> 15)) >>> 0; }
/** A stable 22-character IFC GlobalId from a text key. */
export function guidFor(key) {
  let n = 0n;
  for (const seed of [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b]) n = (n << 32n) | BigInt(hash32(String(key), seed));
  let out = '';
  for (let i = 0; i < 22; i++) out += B64[Number((n >> BigInt(6 * (21 - i))) & 63n)];
  return out;
}
const S = (v) => (v === null || v === undefined || v === '' ? '$' : "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/[^\x20-\x7e]/g, (c) => '\\X2\\' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\') + "'");
const R = (n) => { let s = String(Number(Number(n).toFixed(6))); if (s === '-0') s = '0'; if (/e/i.test(s)) { let [m, e] = s.split(/e/i); if (!m.includes('.')) m += '.'; return m + 'E' + e; } return s.includes('.') ? s : s + '.'; };
/** A REAL with 12 significant digits (an area of a bar in m2 is 0.000113..., which 6 decimals would round to 0.000113: 0.1% off; a small volume likewise). */
const RP = (n) => { let s = String(Number(Number(n).toPrecision(12))); if (s === '-0') s = '0'; if (/e/i.test(s)) { let [m, e] = s.split(/e/i); if (!m.includes('.')) m += '.'; return m + 'E' + e.replace('+', ''); } return s.includes('.') ? s : s + '.'; };
const EN = (v) => '.' + String(v).toUpperCase() + '.';
const rgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex)); const n = m ? parseInt(m[1], 16) : 0xb8b8b0; return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

/** An element's property rows as [name, 'IFCREAL' | 'IFCLABEL', value] (the BimCraft host writes the same rows). */
export function psetRows(e) {
  const rows = [['Key', 'IFCLABEL', e.key], ['Group', 'IFCLABEL', e.group], ['Material', 'IFCLABEL', e.material]];
  if (Number.isFinite(e.fills)) rows.push(['Opening', 'IFCINTEGER', e.fills]);   // 0.12: the number of the opening a door or window stands in
  if (Number.isFinite(e.level) && e.level > 0) rows.push(['LevelMm', 'IFCREAL', Number(e.level.toFixed(6))]);
  for (const [k, v] of Object.entries(e.props || {})) {
    if (typeof v === 'number' && Number.isFinite(v)) rows.push([k, 'IFCREAL', Number(v.toFixed(6))]);
    else if (typeof v === 'string' && v) rows.push([k, 'IFCLABEL', v]);
  }
  return rows;
}
/** An element's quantities as [name, 'volume' | 'area', value in mm³ / mm²]. */
export function qtyRows(e) {
  const rows = [], q = e.qty || {};
  if (q.volume > 0) rows.push(['NetVolume', 'volume', q.volume]);
  if (q.area > 0) rows.push(['NetArea', 'area', q.area]);
  if (q.length > 0) rows.push(['Length', 'length', q.length]);   // 0.12: a bar's length
  return rows;
}
/**
 * IFC2X3 (0.12 DOME.13): what an element's class takes after Tag, from IFC2X3_TC1 as lib/ifc/schema-ifc2x3.js holds it (the test compares this table with that file).
 * `enum` = the one enumeration attribute (its name in that class: PredefinedType, ShapeType, CompositionType, BarRole) and its values; classes in NO23 take nothing after Tag.
 */
export const ENUM23 = Object.freeze({
  IFCFOOTING: ['PredefinedType', 'FOOTING_BEAM', 'PAD_FOOTING', 'PILE_CAP', 'STRIP_FOOTING', 'USERDEFINED', 'NOTDEFINED'],
  IFCSLAB: ['PredefinedType', 'FLOOR', 'ROOF', 'LANDING', 'BASESLAB', 'USERDEFINED', 'NOTDEFINED'],
  IFCROOF: ['ShapeType', 'FLAT_ROOF', 'SHED_ROOF', 'GABLE_ROOF', 'HIP_ROOF', 'HIPPED_GABLE_ROOF', 'GAMBREL_ROOF', 'MANSARD_ROOF', 'BARREL_ROOF', 'RAINBOW_ROOF', 'BUTTERFLY_ROOF', 'PAVILION_ROOF', 'DOME_ROOF', 'FREEFORM', 'NOTDEFINED'],
  IFCCOVERING: ['PredefinedType', 'CEILING', 'FLOORING', 'CLADDING', 'ROOFING', 'INSULATION', 'MEMBRANE', 'SLEEVING', 'WRAPPING', 'USERDEFINED', 'NOTDEFINED'],
  IFCBUILDINGELEMENTPROXY: ['CompositionType', 'COMPLEX', 'ELEMENT', 'PARTIAL'],
  IFCSTAIR: ['ShapeType', 'STRAIGHT_RUN_STAIR', 'TWO_STRAIGHT_RUN_STAIR', 'QUARTER_WINDING_STAIR', 'QUARTER_TURN_STAIR', 'HALF_WINDING_STAIR', 'HALF_TURN_STAIR', 'TWO_QUARTER_WINDING_STAIR', 'TWO_QUARTER_TURN_STAIR', 'THREE_QUARTER_WINDING_STAIR', 'THREE_QUARTER_TURN_STAIR', 'SPIRAL_STAIR', 'DOUBLE_RETURN_STAIR', 'CURVED_RUN_STAIR', 'TWO_CURVED_RUN_STAIR', 'USERDEFINED', 'NOTDEFINED'],
  IFCRAMP: ['ShapeType', 'STRAIGHT_RUN_RAMP', 'TWO_STRAIGHT_RUN_RAMP', 'QUARTER_TURN_RAMP', 'TWO_QUARTER_TURN_RAMP', 'HALF_TURN_RAMP', 'SPIRAL_RAMP', 'USERDEFINED', 'NOTDEFINED'],
  IFCRAILING: ['PredefinedType', 'HANDRAIL', 'GUARDRAIL', 'BALUSTRADE', 'USERDEFINED', 'NOTDEFINED'],
});
/** IfcReinforcingBarRoleEnum in IFC2X3 (BarRole is required there). */
export const BARROLE23 = Object.freeze(['MAIN', 'SHEAR', 'LIGATURE', 'STUD', 'PUNCHING', 'EDGE', 'RING', 'USERDEFINED', 'NOTDEFINED']);
export const NO23 = Object.freeze(['IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCBEAM', 'IFCCOLUMN', 'IFCMEMBER', 'IFCPLATE', 'IFCRAMPFLIGHT']);
/** The enumeration a class takes in IFC2X3 → '.VALUE.' (the element's own word if the class has it, USERDEFINED when it names an object type, else NOTDEFINED). */
export function enum23(ifc, e) {
  const t = ENUM23[ifc]; if (!t) return '.NOTDEFINED.';
  const want = String(e.predefined || (e.objectType ? 'USERDEFINED' : 'NOTDEFINED')).toUpperCase();
  return EN(t.includes(want, 1) ? want : t.includes('NOTDEFINED', 1) ? 'NOTDEFINED' : '$').replace('.$.', '$');
}
/** The words a material is called in the file. */
export const materialName = (e, d) => (e.material === 'concrete' ? 'Concrete ' + d.concreteMPa + ' MPa' : e.material === 'foam' ? 'Sprayed foam insulation' : e.material === 'membrane' ? 'Form membrane' : e.material === 'steel' ? 'Reinforcing steel' : e.material === 'framing' ? 'Framed partition (not concrete)' : '');
/** The frame a piece's profile is drawn in: its X is the radial direction at the angle a0, its Y is up, so turning about its Y by a positive angle goes counter-clockwise seen from above. */
export const pieceFrame = (pc) => ({ origin: [pc.at ? pc.at[0] : 0, pc.at ? pc.at[1] : 0, 0], x: [Math.cos(pc.a0), Math.sin(pc.a0), 0], z: [Math.sin(pc.a0), -Math.cos(pc.a0), 0] });


// ---------------------------------------------------------------------------------------------------------------- 0.12 DOME.7: bounds, openings, hosts
const TAU = Math.PI * 2;
/** The kind of a piece: `rev` (a profile turned about the axis; the only kind before 0.12), `ext`, `mesh` or `bar`. */
export const pieceKind = (pc) => (pc.ext ? 'ext' : pc.mesh ? 'mesh' : pc.bar ? 'bar' : 'rev');

/** [x0, y0, z0, x1, y1, z1] of one piece of any kind (millimetres, the dome's axes). A revolved piece is bounded by the angles it sweeps. */
export function pieceBounds(pc) {
  const k = pieceKind(pc);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  const add = (x, y, z) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; };
  if (k === 'rev') {
    const ox = pc.at ? pc.at[0] : 0, oy = pc.at ? pc.at[1] : 0;
    let rlo = Infinity, rhi = 0, zlo = Infinity, zhi = -Infinity;
    for (const [r, z] of pc.profile || []) { const a = Math.abs(r); rlo = Math.min(rlo, a); rhi = Math.max(rhi, a); zlo = Math.min(zlo, z); zhi = Math.max(zhi, z); }
    if (!Number.isFinite(rlo)) return [0, 0, 0, 0, 0, 0];
    const sweep = pc.a1 - pc.a0, angles = [pc.a0, pc.a1];
    if (!(sweep < TAU - 1e-9)) { for (let q = 0; q < 4; q++) angles.push(q * Math.PI / 2); }
    else for (let q = Math.ceil(pc.a0 / (Math.PI / 2)); q * Math.PI / 2 < pc.a1; q++) angles.push(q * Math.PI / 2);
    for (const a of angles) for (const r of [rlo, rhi]) for (const z of [zlo, zhi]) add(ox + r * Math.cos(a), oy + r * Math.sin(a), z);
  } else if (k === 'ext') {
    for (const [x, y] of pc.outline || []) { add(x, y, pc.z0); add(x, y, pc.z1); }
  } else if (k === 'mesh') {
    const P = pc.positions || [];
    for (let i = 0; i + 2 < P.length; i += 3) add(P[i], P[i + 1], P[i + 2]);
  } else {
    const h = (pc.dia || 0) / 2;
    for (const [x, y, z] of pc.path || []) { add(x - h, y - h, z - h); add(x + h, y + h, z + h); }
  }
  return Number.isFinite(x0) ? [x0, y0, z0, x1, y1, z1] : [0, 0, 0, 0, 0, 0];
}
/** The bounds of every piece of every element in the list (or of one element's pieces). */
export function boundsOfPieces(pieces) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const pc of pieces) { const p = pieceBounds(pc); for (let i = 0; i < 3; i++) { if (p[i] < b[i]) b[i] = p[i]; if (p[i + 3] > b[i + 3]) b[i + 3] = p[i + 3]; } }
  return Number.isFinite(b[0]) ? b : [0, 0, 0, 0, 0, 0];
}
export const elementPieceBounds = (e) => boundsOfPieces(e.pieces || []);

/** Points that stand for a piece on plan and in height (x, y, z): the corners of a revolved piece sampled every 15 degrees, the outline, the mesh, the bar. */
function pieceCloud(pc) {
  const k = pieceKind(pc), out = [];
  if (k === 'ext') { for (const [x, y] of pc.outline || []) { out.push([x, y, pc.z0], [x, y, pc.z1]); } }
  else if (k === 'mesh') { const P = pc.positions || []; for (let i = 0; i + 2 < P.length; i += 3) out.push([P[i], P[i + 1], P[i + 2]]); }
  else if (k === 'bar') { for (const [x, y, z] of pc.path || []) out.push([x, y, z]); }
  else {
    const ox = pc.at ? pc.at[0] : 0, oy = pc.at ? pc.at[1] : 0, n = Math.max(2, Math.ceil((pc.a1 - pc.a0) / (Math.PI / 12)));
    for (let i = 0; i <= n; i++) { const a = pc.a0 + (pc.a1 - pc.a0) * i / n; for (const [r, z] of pc.profile || []) out.push([ox + Math.abs(r) * Math.cos(a), oy + Math.abs(r) * Math.sin(a), z]); }
  }
  return out;
}
/**
 * The box a door or window stands in: the smallest rectangle on plan (found by turning it in quarter-degree steps) round everything its element is made of,
 * from its lowest to its highest point. → { cx, cy, z0, z1, ux, uy (unit vector along the long side), long, short } in mm, or null with no geometry.
 */
export function openingBox(e) {
  const pts = []; for (const pc of e.pieces || []) for (const p of pieceCloud(pc)) pts.push(p);
  if (!pts.length) return null;
  let zlo = Infinity, zhi = -Infinity; for (const p of pts) { zlo = Math.min(zlo, p[2]); zhi = Math.max(zhi, p[2]); }
  let best = null;
  for (let k = 0; k < 360; k++) {   // 0 to 90 degrees in quarter-degree steps
    const a = (k * 0.25) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of pts) { const u = p[0] * c + p[1] * s, v = -p[0] * s + p[1] * c; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area - 1e-9) best = { area, a, c, s, u0, u1, v0, v1 };
  }
  const du = best.u1 - best.u0, dv = best.v1 - best.v0, alongU = du >= dv;   // the long side is the opening's width
  const cu = (best.u0 + best.u1) / 2, cv = (best.v0 + best.v1) / 2;
  const ux = alongU ? best.c : -best.s, uy = alongU ? best.s : best.c;
  return { cx: cu * best.c - cv * best.s, cy: cu * best.s + cv * best.c, z0: zlo, z1: zhi, ux, uy, long: Math.max(du, dv), short: Math.min(du, dv) };
}
export const isOpeningFiller = (e) => e.ifc === 'IFCDOOR' || e.ifc === 'IFCWINDOW';
/** A door or window element's overall width and height (mm): its own figures when it states them (props.width / props.height), else its box. */
export function fillerSize(e, box = openingBox(e)) {
  const w = Number(e.props && e.props.width), h = Number(e.props && e.props.height);
  return { width: w > 0 ? w : box ? box.long : 0, height: h > 0 ? h : box ? box.z1 - box.z0 : 0 };
}
/**
 * Which element a door or window stands in: of the walls and the roof in the list the one nearest to its centre by their bounds (inside = 0), a wall before a
 * roof when equal. The stem wall is the host for a door that stands on it; the shell for one above it, or where there is no stem. → the host's index in `elements`, or -1.
 */
export function openingHostFor(elements, e) {
  if (e.host) { const hi = elements.findIndex((h) => h.key === e.host && h !== e); if (hi >= 0) return hi; }   // 0.12 (openings): a door in an entry's front wall names its wall
  const b = elementPieceBounds(e), c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
  let best = -1, bestD = Infinity, bestWall = false;
  elements.forEach((h, i) => {
    if (h === e || !/^IFC(WALL|WALLSTANDARDCASE|ROOF)$/.test(h.ifc) || !(h.pieces || []).length) return;
    const hb = elementPieceBounds(h);
    const d = Math.hypot(Math.max(hb[0] - c[0], 0, c[0] - hb[3]), Math.max(hb[1] - c[1], 0, c[1] - hb[4]), Math.max(hb[2] - c[2], 0, c[2] - hb[5]));
    const wall = /WALL/.test(h.ifc);
    if (d < bestD - 1e-6 || (Math.abs(d - bestD) <= 1e-6 && wall && !bestWall)) { best = i; bestD = d; bestWall = wall; }
  });
  return best;
}
/** The same piece with its z moved by -dz (a door or window is written with its base at its own sill). */
export function liftPiece(pc, dz) {
  if (!dz) return pc;
  const k = pieceKind(pc);
  if (k === 'rev') return { ...pc, profile: pc.profile.map(([r, z]) => [r, z - dz]) };
  if (k === 'ext') return { ...pc, z0: pc.z0 - dz, z1: pc.z1 - dz };
  if (k === 'mesh') { const P = pc.positions.slice(); for (let i = 2; i < P.length; i += 3) P[i] -= dz; return { ...pc, positions: P }; }
  return { ...pc, path: pc.path.map(([x, y, z]) => [x, y, z - dz]) };
}
/** The heights (mm above the dome's floor) of the storeys the list needs besides the floor's own, ascending. */
export function storeyHeights(elements) {
  return [...new Set(elements.map((e) => (Number.isFinite(e.level) && e.level > 0 ? Math.round(e.level * 1000) / 1000 : 0)).filter((v) => v > 0))].sort((a, b) => a - b);
}
/** How far a door or window's own base is above the dome's floor (0 for every other element). */
export const fillerBase = (e) => { if (!isOpeningFiller(e)) return 0; const b = openingBox(e); return b ? b.z0 : 0; };

/**
 * → the IFC file as text. result = what index.js design() returns; opts { name (the dome's), date (a Date), designRows: [[name, type, value]] }.
 */
export function toIfc(result, opts = {}) {
  const d = result.design, els = result.built.elements;
  const v23 = String(opts.schema || '').toUpperCase() === 'IFC2X3';   // IFC2X3 (see the header)
  const name = String(opts.name || d.name || 'Dome').slice(0, 80);
  const date = opts.date instanceof Date ? opts.date : new Date();
  const lines = [];
  const E = (type, ...args) => { lines.push('#' + (lines.length + 1) + '=' + type + '(' + args.join(',') + ');'); return '#' + lines.length; };
  const L = (list) => '(' + list.join(',') + ')';
  const G = (key) => S(guidFor(name + '|' + key));
  const P3 = (p) => E('IFCCARTESIANPOINT', L(p.map(R))), D3 = (v) => E('IFCDIRECTION', L(v.map(R)));
  const org = E('IFCORGANIZATION', '$', S('CadCraft'), '$', '$', '$');
  const person = E('IFCPERSON', '$', '$', S(''), '$', '$', '$', '$', '$');
  const pao = E('IFCPERSONANDORGANIZATION', person, org, '$');
  // i18n-ignore: text written into the IFC file
  const app = E('IFCAPPLICATION', org, S('0.11'), S('CadCraft dome generator'), S('cadcraft-dome'));
  const oh = E('IFCOWNERHISTORY', pao, app, '$', '.ADDED.', '$', '$', '$', String(Math.floor(date.getTime() / 1000)));
  const units = E('IFCUNITASSIGNMENT', L([E('IFCSIUNIT', '*', '.LENGTHUNIT.', '.MILLI.', '.METRE.'), E('IFCSIUNIT', '*', '.AREAUNIT.', '$', '.SQUARE_METRE.'), E('IFCSIUNIT', '*', '.VOLUMEUNIT.', '$', '.CUBIC_METRE.'), E('IFCSIUNIT', '*', '.PLANEANGLEUNIT.', '$', '.RADIAN.')]));
  const o = P3([0, 0, 0]), ax = E('IFCAXIS2PLACEMENT3D', o, '$', '$');
  const ctx = E('IFCGEOMETRICREPRESENTATIONCONTEXT', '$', S('Model'), '3', '1.E-5', ax, '$');
  const body = E('IFCGEOMETRICREPRESENTATIONSUBCONTEXT', S('Body'), S('Model'), '*', '*', '*', '*', ctx, '$', '.MODEL_VIEW.', '$');
  const project = E('IFCPROJECT', G('project'), oh, S(name), '$', '$', '$', '$', L([ctx]), units);
  const lpSite = E('IFCLOCALPLACEMENT', '$', ax), lpB = E('IFCLOCALPLACEMENT', lpSite, ax), lpS = E('IFCLOCALPLACEMENT', lpB, ax);
  const site = E('IFCSITE', G('site'), oh, S('Site'), '$', '$', lpSite, '$', '$', '.ELEMENT.', '$', '$', '$', '$', '$');
  const building = E('IFCBUILDING', G('building'), oh, S(name), '$', '$', lpB, '$', '$', '.ELEMENT.', '$', '$', '$');
  const storey = E('IFCBUILDINGSTOREY', G('storey'), oh, S('Floor'), '$', '$', lpS, '$', '$', '.ELEMENT.', '0.');
  // 0.12: a storey at each height an element asks for (`level`, mm above the floor); the elements stay where they are, their placements reach down to the dome's floor
  const heights = storeyHeights(els), storeyAt = new Map([[0, { id: storey, lp: lpS }]]);
  heights.forEach((h, i) => {
    const lp = E('IFCLOCALPLACEMENT', lpB, E('IFCAXIS2PLACEMENT3D', P3([0, 0, h]), '$', '$'));
    storeyAt.set(h, { id: E('IFCBUILDINGSTOREY', G('storey-' + h), oh, S('Floor ' + (i + 2)), '$', '$', lp, '$', '$', '.ELEMENT.', R(h)), lp });
  });
  E('IFCRELAGGREGATES', G('agg-project'), oh, '$', '$', project, L([site]));
  E('IFCRELAGGREGATES', G('agg-site'), oh, '$', '$', site, L([building]));
  E('IFCRELAGGREGATES', G('agg-building'), oh, '$', '$', building, L([...storeyAt.values()].map((x) => x.id)));
  // every profile is turned about its own frame's Y axis (the dome's axis)
  const axis = E('IFCAXIS1PLACEMENT', E('IFCCARTESIANPOINT', L([R(0), R(0), R(0)])), D3([0, 1, 0]));
  const styles = new Map(), mats = new Map(), contained = new Map(), all = [];
  const styleFor = (hex, alpha) => {
    const k = hex + '|' + alpha;
    if (!styles.has(k)) {
      const colour = E('IFCCOLOURRGB', '$', ...rgb(hex).map(R)), nm = S('Dome ' + hex + (alpha < 1 ? ' ' + alpha : ''));
      if (v23) {   // IFC2X3: IfcSurfaceStyleShading has the colour only (see-through = IfcSurfaceStyleRendering, whose last attribute ReflectanceMethod is required) and an IfcStyledItem names an IfcPresentationStyleAssignment
        const look = alpha < 1 ? E('IFCSURFACESTYLERENDERING', colour, R(1 - alpha), '$', '$', '$', '$', '$', '$', '.NOTDEFINED.') : E('IFCSURFACESTYLESHADING', colour);
        styles.set(k, E('IFCPRESENTATIONSTYLEASSIGNMENT', L([E('IFCSURFACESTYLE', nm, '.BOTH.', L([look]))])));
      } else styles.set(k, E('IFCSURFACESTYLE', nm, '.BOTH.', L([E('IFCSURFACESTYLESHADING', colour, R(1 - alpha))])));
    }
    return styles.get(k);
  };
  const pset = (target, key, setName, rows) => {
    if (!rows.length) return;
    const props = rows.map(([n, type, v]) => E('IFCPROPERTYSINGLEVALUE', S(n), '$', type + '(' + (type === 'IFCLABEL' || type === 'IFCTEXT' ? S(v) : type === 'IFCINTEGER' ? String(Math.round(v)) : R(v)) + ')', '$'));
    E('IFCRELDEFINESBYPROPERTIES', G(key + '-rel-' + setName), oh, '$', '$', L([target]), E('IFCPROPERTYSET', G(key + '-' + setName), oh, S(setName), '$', L(props)));
  };
  const ptCache23 = new Map();   // IFC2X3 meshes: coordinates written → the IfcCartesianPoint already in the file
  const idByIndex = new Map(), baseByIndex = new Map(), levelByIndex = new Map();
  const ring = (pts) => E('IFCPOLYLINE', L([...pts, pts[0]].map((p) => E('IFCCARTESIANPOINT', L([R(p[0]), R(p[1])])))));
  els.forEach((e, ei) => {
    const reps = { SweptSolid: [], Tessellation: [], Brep: [], AdvancedSweptSolid: [] }, items = [];
    const base = fillerBase(e);   // a door or window is written with its base at its sill
    for (const src of e.pieces) {
      const pc = liftPiece(src, base), kind = pieceKind(pc);
      let item;
      if (kind === 'rev') {
        if (!(pc.a1 > pc.a0) || !(Math.abs(polyArea2(pc.profile)) > 0)) continue;
        const pts = pc.profile.map(([a, b]) => E('IFCCARTESIANPOINT', L([R(a), R(b)])));
        const prof = E('IFCARBITRARYCLOSEDPROFILEDEF', '.AREA.', '$', E('IFCPOLYLINE', L([...pts, pts[0]])));
        const f = pieceFrame(pc);
        item = E('IFCREVOLVEDAREASOLID', prof, E('IFCAXIS2PLACEMENT3D', P3(f.origin), D3(f.z), D3(f.x)), axis, R(pc.a1 - pc.a0));
        reps.SweptSolid.push(item);
      } else if (kind === 'ext') {
        if (!((pc.outline || []).length >= 3) || !(pc.z1 > pc.z0)) continue;
        const outer = ring(pc.outline);
        const prof = (pc.holes || []).length ? E('IFCARBITRARYPROFILEDEFWITHVOIDS', '.AREA.', '$', outer, L(pc.holes.filter((h) => h.length >= 3).map(ring))) : E('IFCARBITRARYCLOSEDPROFILEDEF', '.AREA.', '$', outer);
        item = E('IFCEXTRUDEDAREASOLID', prof, E('IFCAXIS2PLACEMENT3D', P3([0, 0, pc.z0]), '$', '$'), D3([0, 0, 1]), R(pc.z1 - pc.z0));
        reps.SweptSolid.push(item);
      } else if (kind === 'mesh') {
        const P = pc.positions || [], I = pc.indices || [];
        if (P.length < 9 || I.length < 3) continue;
        if (v23) {   // IFC2X3 has no IfcTriangulatedFaceSet: the closed mesh is an IfcFacetedBrep, one IfcFace (one outer bound, one polyloop) per triangle in an IfcClosedShell
          // 2026-11-29 (DOME.36 hosts): the file is smaller with nothing lost. (1) One IfcCartesianPoint for each distinct point of the whole file (a corner shared by
          // two pieces was written twice); the coordinates are the same R() digits as before and as the IFC4 file keeps. (2) Two triangles that share an edge and lie in
          // one plane (the fourth corner within 1e-6 mm of the plane through the other three, the precision R() writes) are one four-cornered IfcFace, the winding kept.
          const pts = []; for (let k = 0; k + 2 < P.length; k += 3) {
            const key = R(P[k]) + ',' + R(P[k + 1]) + ',' + R(P[k + 2]);
            let id = ptCache23.get(key); if (!id) { id = P3([P[k], P[k + 1], P[k + 2]]); ptCache23.set(key, id); }
            pts.push(id);
          }
          const rc = (i) => [Number(R(P[3 * i])), Number(R(P[3 * i + 1])), Number(R(P[3 * i + 2]))];
          const tris = [];
          for (let k = 0; k + 2 < I.length; k += 3) {
            if (I[k] === I[k + 1] || I[k + 1] === I[k + 2] || I[k] === I[k + 2] || !pts[I[k]] || !pts[I[k + 1]] || !pts[I[k + 2]]) continue;
            tris.push([I[k], I[k + 1], I[k + 2]]);
          }
          const dirEdge = new Map();   // "a_b" (the directed edge) → triangle number
          tris.forEach((t, n) => { for (let j = 0; j < 3; j++) dirEdge.set(t[j] + '_' + t[(j + 1) % 3], n); });
          const used = new Uint8Array(tris.length), polys = [];
          for (let n = 0; n < tris.length; n++) {
            if (used[n]) continue;
            used[n] = 1;
            const t = tris[n]; let poly = null;
            for (let j = 0; j < 3 && !poly; j++) {
              const u = t[j], v = t[(j + 1) % 3], w = t[(j + 2) % 3], m = dirEdge.get(v + '_' + u);
              if (m === undefined || used[m]) continue;
              const z = tris[m].find((x) => x !== u && x !== v);
              const A = rc(u), B = rc(v), C = rc(w), Z = rc(z);
              const ab = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], ac = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
              const nn = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]], nl = Math.hypot(nn[0], nn[1], nn[2]);
              if (!(nl > 0)) continue;
              const dist = Math.abs((Z[0] - A[0]) * nn[0] + (Z[1] - A[1]) * nn[1] + (Z[2] - A[2]) * nn[2]) / nl;
              if (dist > 1e-6) continue;
              poly = [u, z, v, w]; used[m] = 1;   // u → z → v is tri 2 from u; v → w → u is tri 1 from v: one ring, same winding as both
            }
            polys.push(poly || t);
          }
          const faces = polys.map((q) => E('IFCFACE', L([E('IFCFACEOUTERBOUND', E('IFCPOLYLOOP', L(q.map((i) => pts[i]))), '.T.')])));
          if (!faces.length) continue;
          item = E('IFCFACETEDBREP', E('IFCCLOSEDSHELL', L(faces)));
          reps.Brep.push(item);
        } else {
        const coords = []; for (let k = 0; k + 2 < P.length; k += 3) coords.push('(' + R(P[k]) + ',' + R(P[k + 1]) + ',' + R(P[k + 2]) + ')');
        const tri = []; for (let k = 0; k + 2 < I.length; k += 3) tri.push('(' + (I[k] + 1) + ',' + (I[k + 1] + 1) + ',' + (I[k + 2] + 1) + ')');
        item = E('IFCTRIANGULATEDFACESET', E('IFCCARTESIANPOINTLIST3D', '(' + coords.join(',') + ')'), '$', '.T.', '(' + tri.join(',') + ')', '$');
        reps.Tessellation.push(item);
        }
      } else {
        const path = (pc.path || []).slice(); if (path.length < 2 || !(pc.dia > 0)) continue;
        if (pc.closed) path.push(path[0]);
        item = E('IFCSWEPTDISKSOLID', E('IFCPOLYLINE', L(path.map((p) => P3(p)))), R(pc.dia / 2), '$', v23 ? R(0) : '$', v23 ? R(path.length - 1) : '$');   // IFC2X3: StartParam and EndParam are required (a polyline's parameter runs 0 .. segments)
        reps.AdvancedSweptSolid.push(item);
      }
      E('IFCSTYLEDITEM', item, L([styleFor(e.color, e.alpha ?? 1)]), '$');
      items.push(item);
    }
    if (!items.length && !e.container) return;   // 0.12 DOME.11 (ramps): a container (an IfcRamp or IfcStair) has no body of its own: its flights and landings are aggregated into it
    const shape = !items.length ? '$' : E('IFCPRODUCTDEFINITIONSHAPE', '$', '$', L(Object.entries(reps).filter(([, v]) => v.length).map(([type, v]) => E('IFCSHAPEREPRESENTATION', body, S('Body'), S(type), L(v)))));
    const lvl = Number.isFinite(e.level) && e.level > 0 ? Math.round(e.level * 1000) / 1000 : 0, st = storeyAt.get(lvl) || storeyAt.get(0);
    const lp = E('IFCLOCALPLACEMENT', st.lp, lvl || base ? E('IFCAXIS2PLACEMENT3D', P3([0, 0, base - lvl]), '$', '$') : ax);
    const pre = e.predefined ? EN(e.predefined) : e.objectType ? '.USERDEFINED.' : '.NOTDEFINED.';
    let id;
    if (v23) {   // IFC2X3: the attributes after Tag are the ones of that class in IFC2X3_TC1 (ENUM23, NO23)
      const head = [G(e.key), oh, S(e.name), '$', S(e.objectType), lp, shape, S(e.key)];
      let cls = e.ifc, tail;
      if (isOpeningFiller(e)) { const sz = fillerSize(e); tail = [R(sz.height), R(sz.width)]; }   // OverallHeight, OverallWidth (nothing else in IFC2X3)
      else if (e.ifc === 'IFCREINFORCINGBAR') {   // SteelGrade, NominalDiameter, CrossSectionArea, BarLength, BarRole (required), BarSurface
        const dia = Math.max(0, ...e.pieces.map((p) => p.dia || 0)), len = e.pieces.reduce((t, p) => t + (p.bar ? p.path.reduce((l, q, k) => l + (k ? Math.hypot(q[0] - p.path[k - 1][0], q[1] - p.path[k - 1][1], q[2] - p.path[k - 1][2]) : 0), p.closed && p.path.length ? Math.hypot(p.path[0][0] - p.path[p.path.length - 1][0], p.path[0][1] - p.path[p.path.length - 1][1], p.path[0][2] - p.path[p.path.length - 1][2]) : 0) : 0), 0);
        const roles = BARROLE23, want = String(e.predefined || 'NOTDEFINED').toUpperCase();
        tail = ['$', R(dia), RP(Math.PI * dia * dia / 4 / 1e6), R(len), EN(roles.includes(want) && (want !== 'USERDEFINED' || e.objectType) ? want : 'NOTDEFINED'), '$'];
      } else if (e.ifc === 'IFCSTAIRFLIGHT') {   // NumberOfRiser, NumberOfTreads, RiserHeight, TreadLength (no PredefinedType in IFC2X3)
        const q = e.props || {};
        tail = [Number.isFinite(q.NumberOfRiser) ? String(Math.round(q.NumberOfRiser)) : '$', Number.isFinite(q.NumberOfTreads) ? String(Math.round(q.NumberOfTreads)) : '$', Number.isFinite(q.RiserHeightMm) ? R(q.RiserHeightMm) : '$', Number.isFinite(q.TreadLengthMm) ? R(q.TreadLengthMm) : '$'];
      } else if (NO23.includes(e.ifc)) tail = [];
      else if (ENUM23[e.ifc]) tail = [e.ifc === 'IFCBUILDINGELEMENTPROXY' ? '$' : enum23(e.ifc, e)];
      else { cls = 'IFCBUILDINGELEMENTPROXY'; tail = ['$']; }   // a class IFC2X3 does not have: a proxy (its own key and property set say what it is)
      id = E(cls, ...head, ...tail);
    } else if (isOpeningFiller(e)) {   // OverallHeight, OverallWidth, PredefinedType, Operation / PartitioningType, UserDefined...
      const sz = fillerSize(e);
      id = E(e.ifc, G(e.key), oh, S(e.name), '$', S(e.objectType), lp, shape, S(e.key), R(sz.height), R(sz.width), pre, '.NOTDEFINED.', '$');
    } else if (e.ifc === 'IFCREINFORCINGBAR') {   // SteelGrade, NominalDiameter, CrossSectionArea, BarLength, PredefinedType, BarSurface
      const dia = Math.max(0, ...e.pieces.map((p) => p.dia || 0));
      const len = e.pieces.reduce((t, p) => t + (p.bar ? p.path.reduce((l, q, k) => l + (k ? Math.hypot(q[0] - p.path[k - 1][0], q[1] - p.path[k - 1][1], q[2] - p.path[k - 1][2]) : 0), p.closed && p.path.length ? Math.hypot(p.path[0][0] - p.path[p.path.length - 1][0], p.path[0][1] - p.path[p.path.length - 1][1], p.path[0][2] - p.path[p.path.length - 1][2]) : 0) : 0), 0);
      id = E(e.ifc, G(e.key), oh, S(e.name), '$', S(e.objectType), lp, shape, S(e.key), '$', R(dia), RP(Math.PI * dia * dia / 4 / 1e6), R(len), pre, '$');
    } else if (e.ifc === 'IFCSTAIRFLIGHT') {   // NumberOfRisers, NumberOfTreads, RiserHeight, TreadLength, PredefinedType
      const q = e.props || {};
      id = E(e.ifc, G(e.key), oh, S(e.name), '$', S(e.objectType), lp, shape, S(e.key), Number.isFinite(q.NumberOfRiser) ? String(Math.round(q.NumberOfRiser)) : '$', Number.isFinite(q.NumberOfTreads) ? String(Math.round(q.NumberOfTreads)) : '$', Number.isFinite(q.RiserHeightMm) ? R(q.RiserHeightMm) : '$', Number.isFinite(q.TreadLengthMm) ? R(q.TreadLengthMm) : '$', pre);
    } else id = E(e.ifc, G(e.key), oh, S(e.name), '$', S(e.objectType), lp, shape, S(e.key), pre);
    idByIndex.set(ei, id); baseByIndex.set(ei, base); levelByIndex.set(ei, lvl);
    if (!e.parent) { if (!contained.has(st.id)) contained.set(st.id, []); contained.get(st.id).push(id); }   // a flight or landing is part of its ramp or stair, not contained in the storey itself
    all.push(id);
    pset(id, e.key, 'CadCraft_Dome', psetRows(e));
    const fx = v23 ? [] : ['$'];   // IFC2X3: a quantity has no Formula
    const q = qtyRows(e).map(([n, kind, v]) => (kind === 'volume' ? E('IFCQUANTITYVOLUME', S(n), '$', '$', RP(v / 1e9), ...fx) : kind === 'length' ? E('IFCQUANTITYLENGTH', S(n), '$', '$', R(v), ...fx) : E('IFCQUANTITYAREA', S(n), '$', '$', RP(v / 1e6), ...fx)));
    if (q.length) E('IFCRELDEFINESBYPROPERTIES', G(e.key + '-rel-qto'), oh, '$', '$', L([id]), E('IFCELEMENTQUANTITY', G(e.key + '-qto'), oh, S('Qto_CadCraftDomeBaseQuantities'), '$', '$', L(q)));
    const mn = materialName(e, d);
    if (mn) { if (!mats.has(mn)) mats.set(mn, []); mats.get(mn).push(id); }
  });
  // 0.12 DOME.11 (ramps): the flights and landings of a ramp or stair are aggregated into it
  { const kids = new Map(); els.forEach((e, ei) => { if (e.parent && idByIndex.has(ei)) { if (!kids.has(e.parent)) kids.set(e.parent, []); kids.get(e.parent).push(idByIndex.get(ei)); } });
    els.forEach((e, ei) => { if (kids.has(e.key) && idByIndex.has(ei)) E('IFCRELAGGREGATES', G(e.key + '-parts'), oh, '$', '$', idByIndex.get(ei), L(kids.get(e.key))); }); }
  // 0.12: a door or window that fills an opening: the opening (a box through its host) voids the host and the door fills the opening
  els.forEach((e, ei) => {
    if (!isOpeningFiller(e) || !Number.isFinite(e.fills) || !idByIndex.has(ei)) return;
    const hi = openingHostFor(els, e), box = openingBox(e);
    if (hi < 0 || !idByIndex.has(hi) || !box) return;
    const PROUD = 10, sz = fillerSize(e, box), lvl = levelByIndex.get(ei), st = storeyAt.get(lvl) || storeyAt.get(0);
    const w2 = sz.width / 2, d2 = box.short / 2 + PROUD, ox = box.cx, oy = box.cy;
    const place = E('IFCAXIS2PLACEMENT3D', P3([ox, oy, box.z0 - lvl]), D3([0, 0, 1]), D3([box.ux, box.uy, 0]));
    const prof = E('IFCARBITRARYCLOSEDPROFILEDEF', '.AREA.', '$', ring([[-w2, -d2], [w2, -d2], [w2, d2], [-w2, d2]]));
    const solid = E('IFCEXTRUDEDAREASOLID', prof, E('IFCAXIS2PLACEMENT3D', P3([0, 0, 0]), '$', '$'), D3([0, 0, 1]), R(sz.height));
    const shape = E('IFCPRODUCTDEFINITIONSHAPE', '$', '$', L([E('IFCSHAPEREPRESENTATION', body, S('Body'), S('SweptSolid'), L([solid]))]));
    const opening = E('IFCOPENINGELEMENT', G(e.key + '-opening'), oh, S(e.name), '$', '$', E('IFCLOCALPLACEMENT', st.lp, place), shape, '$', ...(v23 ? [] : ['.OPENING.']));   // IFC2X3: no PredefinedType
    E('IFCRELVOIDSELEMENT', G(e.key + '-voids'), oh, '$', '$', idByIndex.get(hi), opening);
    E('IFCRELFILLSELEMENT', G(e.key + '-fills'), oh, '$', '$', opening, idByIndex.get(ei));
  });
  for (const [sid, list] of contained) E('IFCRELCONTAINEDINSPATIALSTRUCTURE', G(sid === storey ? 'contained' : 'contained-' + sid), oh, '$', '$', L(list), sid);
  for (const [mn, ids] of mats) E('IFCRELASSOCIATESMATERIAL', G('mat-' + mn), oh, '$', '$', L(ids), E('IFCMATERIAL', S(mn), ...(v23 ? [] : ['$', '$'])));   // IFC2X3: a material has only a Name
  if (all.length) E('IFCRELASSIGNSTOGROUP', G('group-rel'), oh, '$', '$', L(all), '$', E('IFCGROUP', G('group'), oh, S(name), '$', S('DOME')));
  pset(building, 'building', 'CadCraft_DomeDesign', opts.designRows || designRows(result));
  const stamp = date.toISOString().slice(0, 19);
  return ['ISO-10303-21;', 'HEADER;', v23 ? "FILE_DESCRIPTION(('ViewDefinition [CoordinationView_V2.0]'),'2;1');" : "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');",
    'FILE_NAME(' + S(name + '.ifc') + ",'" + stamp + "',(''),('CadCraft'),'CadCraft lib/dome','CadCraft dome generator','');", v23 ? "FILE_SCHEMA(('IFC2X3'));" : "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    ...lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
}

/** The design figures written on the building. */
export function designRows(result) {
  const d = result.design, b = result.basis, M = result.built.metrics, F = result.forces, c = F.cases.snow || F.cases.dead;
  const B = result.bending && (result.bending.cases.snow || result.bending.cases.dead);
  const rows = [
    ['Shape', 'IFCLABEL', d.shape], ['FormDiameterMm', 'IFCREAL', d.diameter], ['FormHeightMm', 'IFCREAL', d.height], ['StemWallMm', 'IFCREAL', d.stem],
    ['ShellCrownMm', 'IFCREAL', d.shell], ['ShellBaseMm', 'IFCREAL', d.shell + d.thicken], ['FoamMm', 'IFCREAL', d.foam],
    ['ConcreteMPa', 'IFCREAL', d.concreteMPa], ['CoverMm', 'IFCREAL', d.cover], ['CoverEarthMm', 'IFCREAL', d.coverEarth], ['RebarRatio', 'IFCREAL', d.rebarRatio],
    ['FormAreaM2', 'IFCREAL', M.formArea / 1e6], ['FloorAreaM2', 'IFCREAL', M.floorArea / 1e6], ['InsideVolumeM3', 'IFCREAL', M.insideVolume / 1e9], ['ClearHeightMm', 'IFCREAL', M.clearHeight],
    ['Openings', 'IFCREAL', result.built.layout.kept.length],
    // i18n-ignore: text written into the IFC file
    ...(F.partial ? [['TorusOpenDeg', 'IFCREAL', d.torusOpen], ['TorusOpenAzimuthDeg', 'IFCREAL', d.torusOpenAz], ['TorusEnds', 'IFCLABEL', d.torusEnds], ['ForcesNote', 'IFCLABEL', 'A partial ring has no closed analysis here (membrane, bending, wind and buckling solutions assume a whole ring): use the shell analysis.']] : []),
    // i18n-ignore: text written into the IFC file
    ...(F.partial ? [] : result.principal ? [['Plan', 'IFCLABEL', d.plan || 'round'], ['DomesJoined', 'IFCREAL', result.built.layout.units.length], ['ForcesNote', 'IFCLABEL', 'No analysis of this whole shape is made: the report gives two sections analysed as round domes, as bounds for an engineer to start from.']] : [
    // i18n-ignore: text written into the IFC file
    ['LoadCase', 'IFCLABEL', (F.cases.snow ? c.label.dead + ' x own weight + ' + c.label.snow + ' x snow ' + d.snow + ' kPa' : c.label.dead + ' x own weight') + (F.unfactored ? ', unfactored' : ', factored')],
    ['MembraneMaxCompressionMPa', 'IFCREAL', c.maxCompression.stress], ['MembraneRingTensionKN', 'IFCREAL', c.base.ringTension], ['MembraneHoopTensionKNm', 'IFCREAL', c.maxHoopTension ? c.maxHoopTension.n : 0],
    ...(B ? [['BaseCondition', 'IFCLABEL', result.bending.base], ['BendingBaseMomentKNmPerM', 'IFCREAL', B.baseMoment], ['BendingMaxMomentKNmPerM', 'IFCREAL', B.maxMoment.m], ['BendingRingBeamTensionKN', 'IFCREAL', B.ringTension], ['BendingMaxTensionMPa', 'IFCREAL', B.maxTension ? B.maxTension.stress : 0], ['BendingCrownDropMm', 'IFCREAL', B.crownDrop]] : []),
    ...(F.buckling ? [['BucklingClassicalRatio', 'IFCREAL', F.buckling.ratio]] : []),
    ...(F.cases.wind ? [['WindBaseShearKN', 'IFCREAL', F.cases.wind.baseShear], ['WindFloorForceMaxKNm', 'IFCREAL', F.cases.wind.floor.withDead.max]] : []),
    ...(F.cases.seismic ? [['SeismicBaseShearKN', 'IFCREAL', F.cases.seismic.baseShear], ['SeismicFloorForceMaxKNm', 'IFCREAL', F.cases.seismic.floor.withDead.max]] : [])
    ]),
    ['Spec', 'IFCLABEL', result.spec ? result.spec.name : 'none'],
    ['FiguresFromSpec', 'IFCLABEL', Object.entries(b).filter(([, x]) => x.from === 'spec').map(([k]) => k).join(' ') || 'none'],
    ['FiguresNotFromAStandard', 'IFCLABEL', Object.entries(b).filter(([, x]) => x.from === 'start').map(([k]) => k).join(' ') || 'none'],
    // i18n-ignore: text written into the IFC file
    ['Notice', 'IFCLABEL', 'A drawing and take-off aid. Not a structural design: the forces are linear elastic theory for an uncracked shell with simple load patterns. A licensed engineer must design and check the dome.'],
  ];
  return rows.map(([n, t, v]) => [n, t, typeof v === 'number' ? Number(v.toFixed(6)) : v]);
}
