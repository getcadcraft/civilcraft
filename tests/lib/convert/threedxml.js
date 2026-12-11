/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: file-format words and developer errors; what a person reads is worded by each app. */
/**
 * threedxml.js — 3D XML (.3dxml, CVT.3) read in the page: a zip archive of a manifest, a product-structure document and one document per
 * representation. Written from the published 3D XML schema notes and from what real files hold (schema 4.3 samples with TESSELLATED
 * representations). DOM-free (a small tag reader, not DOMParser), so it runs in a page, a worker or Node.
 *
 *   const r = await read3dxml(bytes)  → { parts: [{ name, faces: [{ loops: [[[x, y, z] …]] }], colour, solid }], notes: [], counts: { parts, occurrences, triangles } }
 *
 * Product structure: Reference3D (a part or assembly), Instance3D (placement RelativeMatrix, 12 numbers: three rows of the 3x3 part, then the
 * translation; applied to row vectors), ReferenceRep + InstanceRep (a representation file under a Reference3D). Every occurrence of a part is
 * written out placed (the engine's own STEP writer then holds one shell per occurrence). Polygonal representations only: `Face` with `triangles`,
 * `strips`, `fans` over `VertexBuffer/Positions`. Exact surfaces (the CATIA flavor) and materials beyond a face color are not read.
 * The archive is untrusted: member sizes, counts and index values are checked and capped.
 */
export class ThreeDxmlError extends Error { constructor(code, vars = {}) { super(code); this.code = code; this.vars = vars; } }
const bad = (code, vars) => { throw new ThreeDxmlError(code, vars); };

export const MAX_MEMBER = 400 * 1024 * 1024;
export const MAX_TRIANGLES = 1500000;

async function inflateRaw(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/** The members of a zip archive: Map(lower-cased name → { name, read() }). Central directory only; stored and deflated members. */
export function zipMembers(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let e = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) bad('3dxml.not_zip');
  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const out = new Map();
  for (let k = 0; k < n; k++) {
    if (p + 46 > bytes.length || dv.getUint32(p, true) !== 0x02014b50) bad('3dxml.zip_damaged');
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    out.set(name.toLowerCase(), {
      name,
      async read() {
        if (usize > MAX_MEMBER) bad('3dxml.member_too_big', { name });
        if (lho + 30 > bytes.length || dv.getUint32(lho, true) !== 0x04034b50) bad('3dxml.zip_damaged');
        const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
        const raw = bytes.subarray(start, start + csize);
        if (method === 0) return raw;
        if (method === 8) return inflateRaw(raw);
        return bad('3dxml.zip_method', { name, method });
      },
    });
  }
  return out;
}

// ---- a small XML reader: elements with attributes, text, children (no DTD, entities for the five names) ----
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unent = (s) => (s.indexOf('&') < 0 ? s : s.replace(/&(amp|lt|gt|quot|apos);/g, (_, k) => ENT[k]));
export function parseXml(text) {
  const root = { tag: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  const attrRe = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m, depth = 0;
  while ((m = re.exec(text))) {
    if (m[6] !== undefined) { if (stack.length > 1) stack[stack.length - 1].text += unent(m[6]); continue; }
    if (m[1] !== undefined) { stack[stack.length - 1].text += m[1]; continue; }
    if (m[3] === undefined) continue;
    const local = m[3].replace(/^.*:/, '');
    if (m[2]) { if (stack.length > 1) { stack.pop(); depth--; } continue; }
    const attrs = {};
    let a;
    attrRe.lastIndex = 0;
    while ((a = attrRe.exec(m[4]))) attrs[a[1].replace(/^.*:/, '')] = unent(a[2] ?? a[3]);
    const el = { tag: local, attrs, children: [], text: '' };
    stack[stack.length - 1].children.push(el);
    if (!m[5]) { if (++depth > 200) bad('3dxml.xml_too_deep'); stack.push(el); }
  }
  return root;
}
const find = (el, tag) => { for (const c of el.children) { if (c.tag === tag) return c; const d = find(c, tag); if (d) return d; } return null; };
const findAll = (el, tag, out = []) => { for (const c of el.children) { if (c.tag === tag) out.push(c); findAll(c, tag, out); } return out; };
const kid = (el, tag) => el.children.find((c) => c.tag === tag) || null;
const nums = (s) => String(s || '').split(/[\s,]+/).filter(Boolean).map(Number);

function faceTriangles(face) {
  const t = [];
  const tri = nums(face.attrs.triangles);
  for (let i = 0; i + 2 < tri.length; i += 3) t.push([tri[i], tri[i + 1], tri[i + 2]]);
  for (const [attr, strip] of [['strips', true], ['fans', false]]) {
    for (const list of String(face.attrs[attr] || '').split(',')) {
      const v = nums(list);
      for (let k = 2; k < v.length; k++) t.push(strip ? (k % 2 === 0 ? [v[k - 2], v[k - 1], v[k]] : [v[k - 1], v[k - 2], v[k]]) : [v[0], v[k - 1], v[k]]);
    }
  }
  return t;
}

/** One representation document → [{ faces: [{ pts: [[x,y,z]…] (per triangle: 3 points) , colour }], solid }] */
function readRep(xml, notes) {
  const doc = parseXml(xml);
  const out = [];
  for (const rep of findAll(doc, 'Rep')) {
    if (!/PolygonalRep/.test(rep.attrs.type || '')) continue;
    const pos = nums((find(rep, 'Positions') || { text: '' }).text);
    const P = (i) => (i >= 0 && 3 * i + 2 < pos.length ? [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]] : null);
    const rc = (a) => { const c = a && find(a, 'Color'); return c ? [c.attrs.red, c.attrs.green, c.attrs.blue].map((v) => (v === undefined ? 0.8 : +v)) : null; };
    const repColour = rc(kid(rep, 'SurfaceAttributes'));
    const tris = [];
    for (const face of findAll(rep, 'Face')) {
      const colour = rc(face) || repColour;
      for (const t of faceTriangles(face)) {
        const a = P(t[0]), b = P(t[1]), c = P(t[2]);
        if (!a || !b || !c) { notes.push('a triangle names a position that is not in the vertex buffer'); continue; }
        tris.push({ p: [a, b, c], colour });
      }
    }
    if (tris.length) out.push({ tris, solid: rep.attrs.solid === '1' });
  }
  return out;
}

const mulRow = (m, p) => [p[0] * m[0] + p[1] * m[3] + p[2] * m[6] + m[9], p[0] * m[1] + p[1] * m[4] + p[2] * m[7] + m[10], p[0] * m[2] + p[1] * m[5] + p[2] * m[8] + m[11]];
/** a then b (a point goes through a, then b): row-vector convention */
function compose(a, b) {
  const r = new Array(12);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[3 * i + j] = a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j];
  for (let j = 0; j < 3; j++) r[9 + j] = a[9] * b[j] + a[10] * b[3 + j] + a[11] * b[6 + j] + b[9 + j];
  return r;
}
const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

export async function read3dxml(bytes) {
  const z = zipMembers(bytes);
  const get = async (name) => {
    const want = String(name).replace(/^urn:3DXML:/i, '').split('#')[0].toLowerCase();
    let m = z.get(want);
    if (!m) for (const [k, v] of z) if (k.endsWith('/' + want)) { m = v; break; }
    if (!m) bad('3dxml.member_missing', { name: want });
    return new TextDecoder().decode(await m.read());
  };
  const manifest = z.get('manifest.xml');
  if (!manifest) bad('3dxml.no_manifest');
  const rootName = (find(parseXml(new TextDecoder().decode(await manifest.read())), 'Root') || { text: '' }).text.trim();
  if (!rootName) bad('3dxml.no_root');
  const doc = parseXml(await get(rootName));
  const ps = find(doc, 'ProductStructure');
  if (!ps) bad('3dxml.no_structure');
  const notes = [];
  const refs = new Map(), repFile = new Map(), kids = new Map(), partReps = new Map();
  for (const n of ps.children) {
    if (n.tag === 'Reference3D') { refs.set(n.attrs.id, { id: n.attrs.id, name: n.attrs.name || 'Part' }); kids.set(n.attrs.id, []); partReps.set(n.attrs.id, []); }
    else if (n.tag === 'ReferenceRep' && n.attrs.associatedFile) repFile.set(n.attrs.id, n.attrs.associatedFile);
  }
  for (const n of ps.children) {
    const by = (kid(n, 'IsAggregatedBy') || { text: '' }).text.trim(), of = (kid(n, 'IsInstanceOf') || { text: '' }).text.trim();
    if (n.tag === 'InstanceRep' && partReps.has(by) && repFile.has(of)) partReps.get(by).push(repFile.get(of));
    else if (n.tag === 'Instance3D' && kids.has(by) && refs.has(of)) {
      let m = nums((kid(n, 'RelativeMatrix') || { text: '' }).text);
      if (m.length !== 12 || m.some((v) => !Number.isFinite(v))) { notes.push('an instance has no usable placement matrix; placed at the origin'); m = IDENT; }
      kids.get(by).push({ child: of, m, name: n.attrs.name || '' });
    }
  }
  const rootId = ps.attrs.root && refs.has(ps.attrs.root) ? ps.attrs.root : [...refs.keys()].find((id) => ![...kids.values()].some((l) => l.some((k) => k.child === id)));
  if (!rootId) bad('3dxml.no_root_part');
  const cache = new Map();
  const repsOf = async (file) => {
    const f = file.split('#')[0];
    if (!cache.has(f)) { try { cache.set(f, readRep(await get(f), notes)); } catch (e) { notes.push(f + ': ' + (e.code || e.message)); cache.set(f, []); } }
    return cache.get(f);
  };
  const parts = [];
  let occurrences = 0, triangles = 0;
  const walk = async (id, m, path, depth) => {
    if (depth > 64) { notes.push('the structure nests too deeply; cut off'); return; }
    occurrences++;
    for (const file of partReps.get(id) || []) {
      for (const rep of await repsOf(file)) {
        triangles += rep.tris.length;
        if (triangles > MAX_TRIANGLES) bad('3dxml.too_many_triangles', { n: MAX_TRIANGLES });
        const colour = rep.tris[0].colour;
        parts.push({ name: path.join(' / '), solid: rep.solid, colour, faces: rep.tris.map((t) => ({ loops: [t.p.map((p) => mulRow(m, p))] })) });
      }
    }
    for (const k of kids.get(id) || []) await walk(k.child, compose(k.m, m), [...path, k.name || refs.get(k.child).name], depth + 1);
  };
  await walk(rootId, IDENT, [refs.get(rootId).name], 0);
  if (!parts.length) bad('3dxml.no_tessellation');
  return { parts, notes, counts: { parts: parts.length, occurrences, triangles } };
}
