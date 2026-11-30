/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-fcstd is a standalone library; its errors are codes (the app words them). */
/**
 * read.js — cc-fcstd: an .FCStd document read into plain objects (0.12 ORS4.5). The file is a zip holding Document.xml
 * (the objects and their properties), GuiDocument.xml (what is shown) and one shape file per shape property (brep.js).
 * Our own reader, written from the files themselves and the published BRep format description; no CAD program's source
 * was read. Host-neutral and DOM-free: the caller passes its zip reader.
 *
 *   openFcstd(bytes, { unzip }) → Promise<doc>; unzip(bytes) → Map(name → () => Promise<Uint8Array>)
 *   doc = { program, schema, objects: Map(name → object) (file order), bytes(name), shapeText(object, prop?) }
 *   object = { name, type, label, props, shown: true|false|null (null: the file says nothing) }
 *   Property readers: num, bool, str, int, link, linkSub, links, vector, placement, shapeFile
 *   topShapes(doc) → [{ obj, place: 3×4 matrix of the containers around it | null }]  what the document shows as shapes
 *
 * Lengths in these files are millimeters and the world is Z up; angles in properties are degrees, in sketch constraints
 * radians. The file is untrusted: sizes are capped, nothing in it is run (scripted objects keep only their stored shape).
 */
import { parseXml, kid, kidsOf, find } from './xml.js';
import { FcError, mulM } from './brep.js';

export * from './brep.js';
export { tessellate, edgeLines, faceEdges } from './shape.js';

export const MAX_FILE = 300 * 1024 * 1024;
const MAX_XML = 80 * 1024 * 1024;
export const MAX_SHAPE = 100 * 1024 * 1024;
export const MAX_OBJECTS = 20000;

const text = (s, max = 200) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);

export async function openFcstd(bytes, { unzip }) {
  if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
  if (bytes.length > MAX_FILE) throw new FcError('ccfc.err.too_big', { mb: Math.round(MAX_FILE / 1048576) });
  let zip;
  try { zip = unzip(bytes); } catch { throw new FcError('ccfc.err.not_zip'); }
  const read = async (name, max) => {
    const get = zip.get(name);
    if (!get) return null;
    let b;
    try { b = await get(); } catch { throw new FcError('ccfc.err.damaged', { entry: text(name, 60) }); }
    if (b.length > max) throw new FcError('ccfc.err.too_big', { mb: Math.round(max / 1048576) });
    return b;
  };
  const utf8 = new TextDecoder('utf-8');
  const dx = await read('Document.xml', MAX_XML);
  if (!dx) throw new FcError('ccfc.err.no_document');
  const root = parseXml(utf8.decode(dx));
  if (root.tag !== 'Document') throw new FcError('ccfc.err.no_document');
  const list = kidsOf(kid(root, 'Objects'), 'Object');
  if (list.length > MAX_OBJECTS) throw new FcError('ccfc.err.too_many_objects', { max: MAX_OBJECTS });
  const objects = new Map();
  for (const o of list) {
    const name = o.a.name;
    if (typeof name === 'string' && typeof o.a.type === 'string' && !objects.has(name)) objects.set(name, { name, type: text(o.a.type, 100), label: name, props: new Map(), shown: null });
  }
  for (const d of kidsOf(kid(root, 'ObjectData'), 'Object')) {
    const obj = objects.get(d.a.name);
    if (!obj) continue;
    for (const p of kidsOf(kid(d, 'Properties'), 'Property')) obj.props.set(p.a.name, p);
    obj.label = text(str(obj, 'Label') || obj.name, 120);
  }
  const gx = await read('GuiDocument.xml', MAX_XML);
  if (gx) {
    let gui = null;
    try { gui = parseXml(utf8.decode(gx)); } catch { gui = null; }
    for (const v of kidsOf(find(gui, 'ViewProviderData'), 'ViewProvider')) {
      const obj = objects.get(v.a.name);
      if (!obj) continue;
      const vis = kidsOf(kid(v, 'Properties'), 'Property').find((p) => p.a.name === 'Visibility');
      if (vis) obj.shown = kid(vis, 'Bool')?.a.value === 'true';
    }
  }
  // newer files also keep Visibility with the object
  for (const o of objects.values()) if (o.shown === null && o.props.has('Visibility')) o.shown = bool(o, 'Visibility');
  const doc = {
    program: text(root.a.ProgramVersion, 40), schema: text(root.a.SchemaVersion, 10), objects,
    /** The text of an object's shape property, or null (no shape, an empty one, or the binary form). */
    async shapeText(obj, prop = 'Shape') {
      const f = shapeFile(obj, prop);
      if (!f || !/\.brp$/i.test(f)) return null;
      const b = await read(f, MAX_SHAPE);
      if (!b || b.length < 40) return null;
      const s = utf8.decode(b);
      return /^\s*$/.test(s) ? null : s;
    },
  };
  return doc;
}

// ---------------------------------------------------------------- properties

const value = (obj, name, tag) => { const p = obj?.props.get(name); return p ? kid(p, tag) : null; };
const finite = (s) => { const v = Number(s); return Number.isFinite(v) ? v : null; };
export const num = (o, name, dflt = null) => { const v = value(o, name, 'Float') || value(o, name, 'Integer'); const n = v ? finite(v.a.value) : null; return n === null ? dflt : n; };
export const int = (o, name, dflt = null) => { const n = num(o, name, null); return n === null ? dflt : Math.round(n); };
export const bool = (o, name, dflt = false) => { const v = value(o, name, 'Bool'); return v ? v.a.value === 'true' : dflt; };
export const str = (o, name) => value(o, name, 'String')?.a.value ?? null;
export const link = (o, name) => value(o, name, 'Link')?.a.value || null;
export const links = (o, name) => kidsOf(value(o, name, 'LinkList'), 'Link').map((l) => l.a.value).filter(Boolean);
/** App::PropertyLinkSub or LinkSubList → { object, subs: ['Edge1'…] } (the first object named), or null. */
export function linkSub(o, name) {
  const one = value(o, name, 'LinkSub');
  if (one) return one.a.value ? { object: one.a.value, subs: kidsOf(one, 'Sub').map((s) => s.a.value).filter(Boolean) } : null;
  const l = kidsOf(value(o, name, 'LinkSubList'), 'Link').filter((x) => x.a.obj);
  return l.length ? { object: l[0].a.obj, subs: l.filter((x) => x.a.obj === l[0].a.obj).map((x) => x.a.sub).filter(Boolean) } : null;
}
export function vector(o, name) {
  const v = value(o, name, 'PropertyVector');
  if (!v) return null;
  const r = [finite(v.a.valueX), finite(v.a.valueY), finite(v.a.valueZ)];
  return r.includes(null) ? null : r;
}
export const shapeFile = (o, name = 'Shape') => value(o, name, 'Part')?.a.file || null;

/** A placement property as a 3×4 matrix (row major; null = identity). Q0…Q3 are the quaternion's x, y, z, w. */
export function placement(o, name = 'Placement') {
  const v = value(o, name, 'PropertyPlacement');
  if (!v) return null;
  const g = (k, d) => finite(v.a[k]) ?? d;
  const p = [g('Px', 0), g('Py', 0), g('Pz', 0)];
  let x = g('Q0', 0), y = g('Q1', 0), z = g('Q2', 0), w = g('Q3', 1);
  const n = Math.hypot(x, y, z, w);
  if (!(n > 1e-12)) return null;
  x /= n; y /= n; z /= n; w /= n;
  if (Math.abs(w) > 1 - 1e-14 && !p[0] && !p[1] && !p[2]) return null;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), p[0],
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), p[1],
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), p[2],
  ];
}

// ---------------------------------------------------------------- what the document shows

/** Objects whose stored shape is not a body of its own (containers, sketches, datum objects, groups). */
const NOT_A_BODY = /^(App::(Part|Origin|Line|Plane|Point|DocumentObjectGroup|DocumentObjectGroupPython|TextDocument|VarSet|Link|LinkElement|LinkGroup|MaterialObject)|Sketcher::|Spreadsheet::|PartDesign::(Plane|Line|Point|CoordinateSystem|ShapeBinder|SubShapeBinder)|Assembly::|TechDraw::|Drawing::|Fem::|Path::|Mesh::|Points::)/;
const USES = ['Base', 'Tool', 'Shapes', 'Sketch', 'Profile', 'BaseFeature', 'Source', 'Sections', 'Spine', 'Originals', 'Objects', 'Faces'];

/** name → the objects that build on it. */
function usedBy(doc) {
  const out = new Map();
  const put = (n, by) => { if (n && doc.objects.has(n) && n !== by) { if (!out.has(n)) out.set(n, new Set()); out.get(n).add(by); } };
  for (const o of doc.objects.values()) {
    if (o.type === 'PartDesign::Body') continue;
    for (const k of USES) {
      if (!o.props.has(k)) continue;
      put(link(o, k), o.name); put(linkSub(o, k)?.object, o.name); for (const n of links(o, k)) put(n, o.name);
    }
  }
  return out;
}

export function topShapes(doc) {
  const inBody = new Set(), parent = new Map();
  for (const o of doc.objects.values()) {
    if (o.type === 'PartDesign::Body') for (const n of links(o, 'Group')) inBody.add(n);
    else if (o.type === 'App::Part' || o.type === 'App::DocumentObjectGroup') for (const n of links(o, 'Group')) if (n !== o.name && !parent.has(n)) parent.set(n, o.name);
  }
  const around = (name) => {
    let m = null, hidden = false;
    for (let p = parent.get(name), guard = 0; p && guard < 64; p = parent.get(p), guard++) {
      const c = doc.objects.get(p);
      if (!c) break;
      if (c.type === 'App::Part') { m = mulM(placement(c), m); if (c.shown === false) hidden = true; }
    }
    return { place: m, hidden };
  };
  const candidates = [...doc.objects.values()].filter((o) => shapeFile(o) && !inBody.has(o.name) && !NOT_A_BODY.test(o.type));
  const used = usedBy(doc);
  const says = candidates.some((o) => o.shown !== null);
  let pick = candidates.filter((o) => (says ? o.shown === true && !around(o.name).hidden : !used.has(o.name)));
  // nothing shown at all (a file saved with everything hidden): what nothing else is built on
  const hiddenOnly = !pick.length && candidates.length > 0;
  if (hiddenOnly) pick = candidates.filter((o) => !used.has(o.name));
  return { shapes: pick.map((obj) => ({ obj, place: around(obj.name).place })), inBody, hiddenOnly, around };
}
