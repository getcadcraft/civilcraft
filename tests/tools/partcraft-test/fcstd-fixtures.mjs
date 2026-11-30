/* SPDX-License-Identifier: Apache-2.0 */
/**
 * fcstd-fixtures.mjs — hand-made .FCStd documents for 0.12 ORS4.5 (test-ors4-freecad.mjs, browser-ors4-freecad.mjs).
 * Everything here is written by this file from the published BRep format description: no file from another program.
 * They prove the reader's logic, not that files other people made will open (the local real samples do that).
 *
 *   prism({ w, d, h, hole? }) → BREP text: a plate w × d × h (corner at the origin), with an optional round hole
 *   cylinder({ r, h }) → BREP text
 *   plateDocument({ w, d, h, holeR, wrongPocket?, extraStep? }) → .FCStd bytes: a body (sketch, pad, sketch, pocket)
 *   zip(entries) → bytes (stored entries)
 */

/** A small writer for the shape records: shapes are added bottom-up and referred to by their number from the end. */
class Brep {
  constructor() { this.curves = []; this.surfaces = []; this.shapes = []; this.locations = []; }
  curve(s) { this.curves.push(s); return this.curves.length; }
  surface(s) { this.surfaces.push(s); return this.surfaces.length; }
  add(body, subs) { this.shapes.push({ body, subs }); return this.shapes.length - 1; }
  vertex(p) { return this.add(`Ve\n1e-07\n${p.join(' ')}\n0 0\n`, []); }
  line(v1, p1, v2, p2) {
    const d = p2.map((v, k) => v - p1[k]), l = Math.hypot(...d);
    const c = this.curve(`1 ${p1.join(' ')} ${d.map((v) => v / l).join(' ')}`);
    return this.add(`Ed\n 1e-07 1 1 0\n1  ${c} 0 0 ${l}\n0\n`, [['+', v1], ['-', v2]]);
  }
  circle(v, center, r) {
    const c = this.curve(`2 ${center.join(' ')} 0 0 1 1 0 0 0 1 0 ${r}`);
    return this.add(`Ed\n 1e-07 1 1 0\n1  ${c} 0 0 ${2 * Math.PI}\n0\n`, [['+', v], ['-', v]]);
  }
  wire(edges) { return this.add('Wi\n', edges); }
  face(surface, wires) { return this.add(`Fa\n0  1e-07 ${surface} 0\n`, wires); }
  text(root, rootLoc = 0) {
    const n = this.shapes.length;
    const rec = this.shapes.map((s) => `${s.body}\n0101000\n${s.subs.map(([o, i, loc]) => `${o}${n - i} ${loc || 0}`).join(' ')} *`).join('\n');
    return `DBRep_DrawableShape\n\nCASCADE Topology V1, (c) Matra-Datavision\nLocations ${this.locations.length}\n${this.locations.join('\n')}${this.locations.length ? '\n' : ''}Curve2ds 0\nCurves ${this.curves.length}\n${this.curves.join('\n')}\nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces ${this.surfaces.length}\n${this.surfaces.join('\n')}\nTriangulations 0\n\nTShapes ${n}\n${rec}\n\n+${n - root} ${rootLoc}\n`;
  }
}

const plane = (o, n, x) => { const y = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]]; return `1 ${o.join(' ')} ${n.join(' ')} ${x.join(' ')} ${y.join(' ')}`; };

export function prism({ w, d, h, hole = null, locations = [], rootLoc = 0 }) {
  const b = new Brep();
  b.locations = locations;
  const P = [[0, 0], [w, 0], [w, d], [0, d]];
  const low = P.map((p) => [...p, 0]), top = P.map((p) => [...p, h]);
  const vl = low.map((p) => b.vertex(p)), vt = top.map((p) => b.vertex(p));
  const el = [0, 1, 2, 3].map((i) => b.line(vl[i], low[i], vl[(i + 1) % 4], low[(i + 1) % 4]));
  const et = [0, 1, 2, 3].map((i) => b.line(vt[i], top[i], vt[(i + 1) % 4], top[(i + 1) % 4]));
  const ev = [0, 1, 2, 3].map((i) => b.line(vl[i], low[i], vt[i], top[i]));
  const faces = [];
  let hl = null, ht = null;
  if (hole) {
    const { x, y, r } = hole;
    const a = b.vertex([x + r, y, 0]), c = b.vertex([x + r, y, h]);
    hl = b.circle(a, [x, y, 0], r); ht = b.circle(c, [x, y, h], r);
    const seam = b.line(a, [x + r, y, 0], c, [x + r, y, h]);
    // the hole's wall: the cylinder's own normal points away from the axis, into the material, so the face is reversed
    const cyl = b.surface(`2 ${x} ${y} 0 0 0 1 1 0 0 0 1 0 ${r}`);
    faces.push(['-', b.face(cyl, [['+', b.wire([['+', hl], ['+', seam], ['-', ht], ['-', seam]])]])]);
  }
  // bottom: the plane's normal is +Z and the face is reversed
  const bottomWires = [['+', b.wire([0, 1, 2, 3].map((i) => ['+', el[i]]))]];
  const topWires = [['+', b.wire([0, 1, 2, 3].map((i) => ['+', et[i]]))]];
  if (hole) { bottomWires.push(['+', b.wire([['-', hl]])]); topWires.push(['+', b.wire([['-', ht]])]); }
  faces.push(['-', b.face(b.surface(plane([0, 0, 0], [0, 0, 1], [1, 0, 0])), bottomWires)]);
  faces.push(['+', b.face(b.surface(plane([0, 0, h], [0, 0, 1], [1, 0, 0])), topWires)]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, dir = [P[j][0] - P[i][0], P[j][1] - P[i][1], 0], l = Math.hypot(...dir), x = dir.map((v) => v / l);
    const n = [x[1], -x[0], 0];   // outward
    const wire = b.wire([['+', el[i]], ['+', ev[j]], ['-', et[i]], ['-', ev[i]]]);
    faces.push(['+', b.face(b.surface(plane(low[i], n, x)), [['+', wire]])]);
  }
  const shell = b.add('Sh\n', faces);
  const solid = b.add('So\n', [['+', shell]]);
  return b.text(solid, rootLoc);
}

export function cylinder({ r, h, open = false }) {
  const b = new Brep();
  const a = b.vertex([r, 0, 0]), c = b.vertex([r, 0, h]);
  const low = b.circle(a, [0, 0, 0], r), top = b.circle(c, [0, 0, h], r);
  const seam = b.line(a, [r, 0, 0], c, [r, 0, h]);
  const faces = [['+', b.face(b.surface(`2 0 0 0 0 0 1 1 0 0 0 1 0 ${r}`), [['+', b.wire([['+', low], ['+', seam], ['-', top], ['-', seam]])]])]];
  faces.push(['-', b.face(b.surface(plane([0, 0, 0], [0, 0, 1], [1, 0, 0])), [['+', b.wire([['+', low]])]])]);
  if (!open) faces.push(['+', b.face(b.surface(plane([0, 0, h], [0, 0, 1], [1, 0, 0])), [['+', b.wire([['+', top]])]])]);
  const shell = b.add('Sh\n', faces);
  return b.text(b.add('So\n', [['+', shell]]));
}

// ---------------------------------------------------------------- the document

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const P = {
  float: (v) => `<Float value="${v}"/>`, int: (v) => `<Integer value="${v}"/>`, bool: (v) => `<Bool value="${v}"/>`,
  string: (v) => `<String value="${esc(v)}"/>`, link: (v) => `<Link value="${v}"/>`,
  links: (l) => `<LinkList count="${l.length}">${l.map((v) => `<Link value="${v}"/>`).join('')}</LinkList>`,
  sub: (o, subs = []) => `<LinkSub value="${o}" count="${subs.length}">${subs.map((v) => `<Sub value="${v}"/>`).join('')}</LinkSub>`,
  shape: (f) => `<Part file="${f}"/>`,
  place: (p = [0, 0, 0], q = [0, 0, 0, 1]) => `<PropertyPlacement Px="${p[0]}" Py="${p[1]}" Pz="${p[2]}" Q0="${q[0]}" Q1="${q[1]}" Q2="${q[2]}" Q3="${q[3]}"/>`,
};

export const line = (x0, y0, x1, y1) => `<Geometry type="Part::GeomLineSegment"><Construction value="0"/><LineSegment StartX="${x0}" StartY="${y0}" StartZ="0" EndX="${x1}" EndY="${y1}" EndZ="0"/></Geometry>`;
export const circle = (x, y, r) => `<Geometry type="Part::GeomCircle"><Construction value="0"/><Circle CenterX="${x}" CenterY="${y}" CenterZ="0" NormalX="0" NormalY="0" NormalZ="1" Radius="${r}"/></Geometry>`;
export const arc = (x, y, r, a0, a1) => `<Geometry type="Part::GeomArcOfCircle"><Construction value="0"/><ArcOfCircle CenterX="${x}" CenterY="${y}" CenterZ="0" NormalX="0" NormalY="0" NormalZ="1" AngleXU="0" Radius="${r}" StartAngle="${a0}" EndAngle="${a1}"/></Geometry>`;
const rel = (Type, First, FirstPos = 0, Second = -2000, SecondPos = 0, Value = 0) => `<Constrain Name="" Type="${Type}" Value="${Value}" First="${First}" FirstPos="${FirstPos}" Second="${Second}" SecondPos="${SecondPos}" Third="-2000" ThirdPos="0" LabelDistance="10" LabelPosition="0"/>`;
export const sketchProps = (geos, rels, place) => ({ Geometry: `<GeometryList count="${geos.length}">${geos.join('')}</GeometryList>`, Constraints: `<ConstraintList count="${rels.length}">${rels.join('')}</ConstraintList>`, Placement: P.place(...(place || [])) });

export function documentXml(objects) {
  const list = objects.map((o) => `<Object type="${o.type}" name="${o.name}"/>`).join('');
  const data = objects.map((o) => `<Object name="${o.name}"><Properties>${Object.entries({ Label: P.string(o.label || o.name), ...o.props }).map(([k, v]) => `<Property name="${k}" type="x">${v}</Property>`).join('')}</Properties></Object>`).join('');
  return `<?xml version='1.0' encoding='utf-8'?>\n<!-- hand-made test document -->\n<Document SchemaVersion="4" ProgramVersion="hand-made" FileVersion="1"><Objects Count="${objects.length}">${list}</Objects><ObjectData Count="${objects.length}">${data}</ObjectData></Document>\n`;
}

export function guiXml(visible) {
  return `<?xml version='1.0' encoding='utf-8'?><Document SchemaVersion="1"><ViewProviderData Count="${Object.keys(visible).length}">${Object.entries(visible).map(([n, v]) => `<ViewProvider name="${n}"><Properties><Property name="Visibility" type="App::PropertyBool">${P.bool(v)}</Property></Properties></ViewProvider>`).join('')}</ViewProviderData></Document>`;
}

/** A body: a w × d rectangle padded h, then a circle of radius holeR on top of it cut through. */
export function plateDocument({ w = 40, d = 30, h = 8, holeR = 5, wrongPocket = false, extraStep = null, bodyPlace = null, spreadsheet = true } = {}) {
  const rect = [line(0, 0, w, 0), line(w, 0, w, d), line(w, d, 0, d), line(0, d, 0, 0)];
  // joins, two across and two upright, the width and the height, and the corner on the origin
  const rels = [rel(1, 0, 2, 1, 1), rel(1, 1, 2, 2, 1), rel(1, 2, 2, 3, 1), rel(1, 3, 2, 0, 1), rel(2, 0), rel(2, 2), rel(3, 1), rel(3, 3), rel(7, 0, 0, -2000, 0, w), rel(8, 1, 0, -2000, 0, d), rel(1, 0, 1, -1, 1)];
  const step = (name, type, props) => ({ name, type, props });
  const group = ['Sketch', 'Pad', 'Sketch001', 'Pocket'];
  const common = { Midplane: P.bool(false), Reversed: P.bool(false), Placement: P.place() };
  const objects = [
    { name: 'Body', type: 'PartDesign::Body', label: 'Plate', props: { Group: P.links(extraStep ? [...group, extraStep.name] : group), Tip: P.link(extraStep ? extraStep.name : 'Pocket'), Placement: P.place(...(bodyPlace || [])), Shape: P.shape('Body.brp') } },
    { name: 'Sketch', type: 'Sketcher::SketchObject', label: 'Outline', props: sketchProps(rect, rels) },
    step('Pad', 'PartDesign::Pad', { ...common, Profile: P.sub('Sketch'), Type: P.int(0), Length: P.float(h), Length2: P.float(0), Shape: P.shape('Pad.brp') }),
    { name: 'Sketch001', type: 'Sketcher::SketchObject', label: 'Hole sketch', props: sketchProps([circle(w / 2, d / 2, holeR)], [rel(11, 0, 0, -2000, 0, holeR)], [[0, 0, h]]) },
    step('Pocket', 'PartDesign::Pocket', { ...common, Profile: P.sub('Sketch001'), BaseFeature: P.link('Pad'), Type: P.int(1), Length: P.float(5), Length2: P.float(0), Shape: P.shape('Pocket.brp') }),
    ...(extraStep ? [extraStep] : []),
    ...(spreadsheet ? [{ name: 'Spreadsheet', type: 'Spreadsheet::Sheet', props: {} }] : []),
  ];
  const hole = { x: w / 2, y: d / 2, r: holeR };
  const pad = prism({ w, d, h }), done = prism({ w, d, h, hole: wrongPocket ? { ...hole, r: holeR * 1.4 } : hole });
  const moved = bodyPlace ? prism({ w, d, h, hole, locations: [matrixRecord(bodyPlace)], rootLoc: 1 }) : done;
  const entries = { 'Document.xml': documentXml(objects), 'GuiDocument.xml': guiXml({ Body: true, Sketch: false, Pad: false, Sketch001: false, Pocket: true }), 'Body.brp': bodyPlace ? moved : done, 'Pad.brp': pad, 'Pocket.brp': done };
  if (extraStep) entries[extraStep.name + '.brp'] = done;
  return zip(entries);
}

function matrixRecord([p = [0, 0, 0], q = [0, 0, 0, 1]]) {
  const [x, y, z, w] = q;
  const m = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), p[0], 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), p[1], 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), p[2]];
  return `1\n ${m.slice(0, 4).join(' ')}\n ${m.slice(4, 8).join(' ')}\n ${m.slice(8).join(' ')}`;
}

export { P as props };

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export function zip(entries) {
  const enc = new TextEncoder(), parts = [], dir = [];
  let at = 0;
  const rec = (n, fill) => { const b = new Uint8Array(n), v = new DataView(b.buffer); fill(v); return b; };
  for (const [name, text] of Object.entries(entries)) {
    const nm = enc.encode(name), data = typeof text === 'string' ? enc.encode(text) : text, c = crc32(data);
    const local = rec(30, (v) => { v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint32(14, c, true); v.setUint32(18, data.length, true); v.setUint32(22, data.length, true); v.setUint16(26, nm.length, true); });
    dir.push(rec(46, (v) => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint32(16, c, true); v.setUint32(20, data.length, true); v.setUint32(24, data.length, true); v.setUint16(28, nm.length, true); v.setUint32(42, at, true); }), nm);
    parts.push(local, nm, data); at += local.length + nm.length + data.length;
  }
  const dirSize = dir.reduce((n, b) => n + b.length, 0), count = Object.keys(entries).length;
  const end = rec(22, (v) => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, count, true); v.setUint16(10, count, true); v.setUint32(12, dirSize, true); v.setUint32(16, at, true); });
  return new Uint8Array(Buffer.concat([...parts, ...dir, end]));
}
