/* SPDX-License-Identifier: Apache-2.0 */
/**
 * sldprt-fixtures.mjs — made-up .sldprt / .sldasm files for the tests of cc-sldprt (0.12 ORS4.17). Everything here is
 * written by hand: a box and a cylinder as Parasolid XT neutral binary data (per the published format reference), put in
 * both outer layouts, with the XML streams the reader looks at. No third-party file is copied. The node layouts come from
 * the reader's own table, so these prove the plumbing and the geometry code; that the table is right is proven by real
 * files (the part of test-ors4-sw.mjs that runs where they are on the machine).
 */
import zlib from 'node:zlib';
import { BASE } from '../../lib/sldprt/xt.js';
import { crc32 } from '../../lib/sldprt/container.js';

// ---- the transmit writer ------------------------------------------------------------------------------------------------

const TYPES = Object.fromEntries(Object.entries(BASE).map(([n, [name]]) => [name, Number(n)]));

class Out {
  constructor() { this.parts = []; }
  raw(b) { this.parts.push(Buffer.from(b)); }
  u8(x) { this.raw([x & 255]); }
  i16(x) { const b = Buffer.alloc(2); b.writeInt16BE(x); this.raw(b); }
  u16(x) { const b = Buffer.alloc(2); b.writeUInt16BE(x); this.raw(b); }
  i32(x) { const b = Buffer.alloc(4); b.writeInt32BE(x); this.raw(b); }
  f64(x) { const b = Buffer.alloc(8); b.writeDoubleBE(x === null ? -3.14158e13 : x); this.raw(b); }
  ptr(i) { if (i < 32767) this.i16(i + 1); else { this.i16(-((i % 32767) + 1)); this.i16(Math.floor(i / 32767)); } }
  done() { return Buffer.concat(this.parts); }
}

function put(o, type, x) {
  if (type === 'u' || type === 'l') o.u8(Number(x || 0));
  else if (type === 'c') o.u8((x || '?').charCodeAt(0));
  else if (type === 'n' || type === 'w') o.i16(x || 0);
  else if (type === 'd') o.i32(x || 0);
  else if (type === 'p') o.ptr(x || 0);
  else if (type === 'f') o.f64(x === undefined ? null : x);
  else if (type === 'v' || type === 'h') for (const k of x || [0, 0, 0]) o.f64(k);
  else for (let k = 0; k < (type === 'i' ? 2 : 6); k++) o.f64(x?.[k] ?? 0);
}

/** nodes: [{ name, i, field: value }] → a neutral binary transmit stream with every node in its base layout. */
export function transmit(nodes) {
  const o = new Out();
  o.raw('PS\0\0');
  const version = ': TRANSMIT FILE created by modeller version 1000000', schema = 'SCH_1000000_10000_13006';
  o.u16(version.length); o.raw(version); o.i32(schema.length); o.raw(schema);
  o.u16(203); o.i32(0);
  const seen = new Set();
  for (const n of nodes) {
    const type = TYPES[n.name];
    const fields = BASE[type][1].split(' ').map((s) => { const [name, t] = s.split(':'); return { name, type: t[0], n: t.length === 1 ? 0 : t[1] === '*' ? 1 : Number(t.slice(1)) }; });
    o.u16(type);
    if (!seen.has(type)) { seen.add(type); o.u8(255); }
    const variable = fields.find((f) => f.n === 1);
    if (variable) o.i32((n[variable.name] || []).length);
    o.ptr(n.i);
    for (const f of fields) {
      if (f.n === 0) put(o, f.type, n[f.name]);
      else {
        const count = f.n === 1 ? (n[f.name] || []).length : f.n;
        for (let k = 0; k < count; k++) put(o, f.type, n[f.name]?.[k]);
      }
    }
  }
  o.u16(1); o.ptr(0);
  return o.done();
}

// ---- solids --------------------------------------------------------------------------------------------------------------

const sub = (a, b) => a.map((x, i) => x - b[i]);
const unit = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };

function builder() {
  const nodes = [];
  let next = 2;
  const add = (name, fields) => { const n = { name, i: next++, ...fields }; nodes.push(n); return n; };
  return { nodes, add };
}

/** The topology above the faces: one solid body, a solid region and the faces' shell. */
function body(add, nodes) {
  nodes.push({ name: 'BODY', i: 1, body_type: 1 });
  const region = add('REGION', { body: 1, type: 'S' });
  const shell = add('SHELL', { region: region.i });
  region.shell = shell.i;
  return shell;
}

/** Edges as [startVertex, endVertex, curve]; a face as [surface, sense, loops: [[edge, '+' | '-']]]. */
function finish(add, shell, edges, faces) {
  const finsOf = new Map(edges.map((e) => [e.node.i, []]));
  for (const [surface, sense, loops] of faces) {
    const face = add('FACE', { shell: shell.i, surface: surface.i, sense });
    let prevLoop = null;
    for (const list of loops) {
      const loop = add('LOOP', { face: face.i });
      if (prevLoop) prevLoop.next = loop.i; else face.loop = loop.i;
      prevLoop = loop;
      const ring = list.map(([e, dir]) => {
        const fin = add('FIN', { loop: loop.i, edge: e.node.i, sense: dir, vertex: dir === '+' ? e.end?.i : e.start?.i });
        finsOf.get(e.node.i).push(fin);
        return fin;
      });
      ring.forEach((f, k) => { f.forward = ring[(k + 1) % ring.length].i; f.backward = ring[(k + ring.length - 1) % ring.length].i; });
      loop.fin = ring[0].i;
    }
  }
  for (const e of edges) {
    const fins = finsOf.get(e.node.i).sort((a, b) => (a.sense === '+' ? -1 : 1) - (b.sense === '+' ? -1 : 1));
    if (!fins.length) continue;
    e.node.fin = fins[0].i;
    fins.forEach((f, k) => { f.other = fins[(k + 1) % fins.length].i; });
  }
}

/** A box from the origin, sizes in meters (the files' unit). */
export function boxNodes(a, b, c) {
  const { nodes, add } = builder();
  const shell = body(add, nodes);
  const at = [[0, 0, 0], [a, 0, 0], [a, b, 0], [0, b, 0], [0, 0, c], [a, 0, c], [a, b, c], [0, b, c]];
  const verts = at.map((p) => { const point = add('POINT', { pvec: p }); return add('VERTEX', { point: point.i }); });
  const made = new Map(), edges = [];
  const edge = (u, v) => {
    const key = u < v ? `${u}-${v}` : `${v}-${u}`;
    if (!made.has(key)) {
      const line = add('LINE', { pvec: at[u], direction: unit(sub(at[v], at[u])), sense: '+' });
      const e = { node: add('EDGE', { curve: line.i }), start: verts[u], end: verts[v], from: u };
      made.set(key, e); edges.push(e);
    }
    const e = made.get(key);
    return [e, e.from === u ? '+' : '-'];
  };
  // each face's corners counter-clockwise seen from outside, with the outward normal
  const quads = [[[0, 3, 2, 1], [0, 0, -1]], [[4, 5, 6, 7], [0, 0, 1]], [[0, 1, 5, 4], [0, -1, 0]], [[2, 3, 7, 6], [0, 1, 0]], [[1, 2, 6, 5], [1, 0, 0]], [[0, 4, 7, 3], [-1, 0, 0]]];
  const faces = quads.map(([q, n]) => {
    const plane = add('PLANE', { pvec: at[q[0]], normal: n, x_axis: unit(sub(at[q[1]], at[q[0]])), sense: '+' });
    return [plane, '+', [q.map((u, k) => edge(u, q[(k + 1) % 4]))]];
  });
  finish(add, shell, edges, faces);
  return nodes;
}

/** A cylinder on the z axis, radius r and height h in meters: two flat ends and a round side between two closed edges. */
export function cylinderNodes(r, h) {
  const { nodes, add } = builder();
  const shell = body(add, nodes);
  const ring = (z) => {
    const circle = add('CIRCLE', { centre: [0, 0, z], normal: [0, 0, 1], x_axis: [1, 0, 0], radius: r, sense: '+' });
    const point = add('POINT', { pvec: [r, 0, z] }), v = add('VERTEX', { point: point.i });
    return { node: add('EDGE', { curve: circle.i }), start: v, end: v };
  };
  const low = ring(0), high = ring(h);
  const side = add('CYLINDER', { pvec: [0, 0, 0], axis: [0, 0, 1], radius: r, x_axis: [1, 0, 0], sense: '+' });
  const bottom = add('PLANE', { pvec: [0, 0, 0], normal: [0, 0, -1], x_axis: [1, 0, 0], sense: '+' });
  const top = add('PLANE', { pvec: [0, 0, h], normal: [0, 0, 1], x_axis: [1, 0, 0], sense: '+' });
  finish(add, shell, [low, high], [[bottom, '+', [[[low, '-']]]], [top, '+', [[[high, '+']]]], [side, '+', [[[low, '+']], [[high, '-']]]]]);
  return nodes;
}

/** A partition with nothing but its root: the case where only the kept bodies of imported features hold shapes. */
export const emptyNodes = () => [{ name: 'WORLD', i: 1 }];

// ---- the stream inside a partition and the two outer layouts ------------------------------------------------------------

const le32 = (x) => { const b = Buffer.alloc(4); b.writeUInt32LE(x >>> 0); return b; };

/** Transmit streams as a "…-Partition" stream holds them: [size][packed size][zlib], in pieces of `piece` bytes. */
export function partition(streams, piece = 1 << 20) {
  const parts = [le32(0), Buffer.from('0123456789abcdef')];
  for (const s of streams) for (let at = 0; at < s.length; at += piece) {
    const cut = s.subarray(at, at + piece), packed = zlib.deflateSync(cut);
    parts.push(le32(cut.length), le32(packed.length), packed);
  }
  return Buffer.concat(parts);
}

/** The record layout (2015 and later). entries: [[name, bytes]]. */
export function records(entries, { lie = null } = {}) {
  const out = [Buffer.from([1, 2, 3, 4, 0, 0, 0, 4])];
  for (const [name, data] of entries) {
    const packed = zlib.deflateRawSync(Buffer.from(data));
    const head = Buffer.from([0x49, 0x3c, 0x87, 0x19, 20, 0, 6, 0, 8, 0, 0, 0, 0, 0]);
    const swapped = Buffer.from([...Buffer.from(name, 'latin1')].map((c) => ((c << 4) | (c >> 4)) & 255));
    out.push(head, le32(crc32(Buffer.from(data))), le32(packed.length), le32(lie === name ? 0x7fffffff : data.length), le32(swapped.length), swapped, packed);
  }
  return Buffer.concat(out);
}

/** A Microsoft compound file (MS-CFB, 512 byte sectors) with the streams in one flat directory per slash-separated path. */
export function compound(entries) {
  const S = 512, END = 0xfffffffe, FREE = 0xffffffff;
  const dirs = [{ name: 'Root Entry', kind: 5, kids: [] }];
  for (const [path, data] of entries) {
    const parts = path.split('/');
    let at = dirs[0];
    for (const p of parts.slice(0, -1)) {
      let next = at.kids.map((k) => dirs[k]).find((d) => d.name === p && d.kind === 1);
      if (!next) { next = { name: p, kind: 1, kids: [] }; at.kids.push(dirs.push(next) - 1); }
      at = next;
    }
    at.kids.push(dirs.push({ name: parts.at(-1), kind: 2, kids: [], data: Buffer.from(data) }) - 1);
  }
  const sectors = [], fat = [];
  const store = (buf) => {
    if (!buf.length) return END;
    const first = sectors.length, n = Math.ceil(buf.length / S);
    for (let k = 0; k < n; k++) { const s = Buffer.alloc(S); buf.copy(s, 0, k * S, (k + 1) * S); sectors.push(s); fat.push(k === n - 1 ? END : first + k + 1); }
    return first;
  };
  // streams under 4096 bytes live in the mini stream
  const mini = [], miniFat = [];
  for (const d of dirs) {
    if (d.kind !== 2) continue;
    if (d.data.length >= 4096) d.start = store(d.data);
    else if (!d.data.length) d.start = END;
    else {
      d.start = mini.length;
      const n = Math.ceil(d.data.length / 64);
      for (let k = 0; k < n; k++) { const s = Buffer.alloc(64); d.data.copy(s, 0, k * 64, (k + 1) * 64); mini.push(s); miniFat.push(k === n - 1 ? END : d.start + k + 1); }
    }
  }
  const miniStream = Buffer.concat(mini);
  const miniStart = store(miniStream);
  const miniFatBuf = Buffer.alloc(Math.ceil(miniFat.length / 128) * S, 0xff);
  miniFat.forEach((x, i) => miniFatBuf.writeUInt32LE(x, 4 * i));
  const miniFatStart = store(miniFatBuf);
  // the directory: each folder's children as a chain of right siblings
  const dir = Buffer.alloc(Math.ceil(dirs.length / 4) * S);
  const right = new Array(dirs.length).fill(FREE);
  for (const d of dirs) d.kids.forEach((k, i) => { if (i + 1 < d.kids.length) right[k] = d.kids[i + 1]; });
  dirs.forEach((d, i) => {
    const o = i * 128, name = Buffer.from(d.name, 'utf16le');
    name.copy(dir, o); dir.writeUInt16LE(name.length + 2, o + 64); dir[o + 66] = d.kind;
    dir.writeUInt32LE(FREE, o + 68); dir.writeUInt32LE(right[i] >>> 0, o + 72); dir.writeUInt32LE(d.kids.length ? d.kids[0] : FREE, o + 76);
    dir.writeUInt32LE((d.kind === 5 ? miniStart : d.start ?? END) >>> 0, o + 116);
    dir.writeUInt32LE(d.kind === 5 ? miniStream.length : d.data?.length || 0, o + 120);
  });
  const dirStart = store(dir);
  let nFat = 1;
  while ((fat.length + nFat) > nFat * 128) nFat++;
  const fatStart = sectors.length;
  for (let k = 0; k < nFat; k++) fat.push(0xfffffffd);
  const table = Buffer.alloc(nFat * S, 0xff);
  fat.forEach((x, i) => table.writeUInt32LE(x >>> 0, 4 * i));
  for (let k = 0; k < nFat; k++) sectors.push(table.subarray(k * S, (k + 1) * S));
  const head = Buffer.alloc(S);
  Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).copy(head);
  head.writeUInt16LE(0x3e, 24); head.writeUInt16LE(3, 26); head.writeUInt16LE(0xfffe, 28); head.writeUInt16LE(9, 30); head.writeUInt16LE(6, 32);
  head.writeUInt32LE(nFat, 44); head.writeUInt32LE(dirStart, 48); head.writeUInt32LE(4096, 56);
  head.writeUInt32LE(miniFatStart >>> 0, 60); head.writeUInt32LE(miniFatBuf.length / S, 64); head.writeUInt32LE(END, 68);
  for (let k = 0; k < 109; k++) head.writeUInt32LE(k < nFat ? fatStart + k : FREE, 76 + 4 * k);
  return Buffer.concat([head, ...sectors]);
}

// ---- whole documents ----------------------------------------------------------------------------------------------------

const xml = (body) => Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>\r\n${body}`);

const features = (type) => xml(`<swSolidWorks swVersion="11000"><swHeader><swFile id="3" swDocType="${type}" swPath="C:\\made up\\x"/></swHeader><swModelList/><swConfigurationList><swConfiguration id="1" swName="Default" swID="0" swMostRecentConfiguration="YES" swModelRef="2"/></swConfigurationList></swSolidWorks>`);
const keywords = xml('<Keywords Name="x"><Configuration id="0" Name="Default" Type="ConfigurationManager"/><Feature id="1" Name="Annotations" Type="Annotations"/><Feature id="2" Name="Front Plane" Type="Plane"/><Feature id="9" Name="Fillet1" Type="Fillet"><Dimension Name="D1">R0.4</Dimension></Feature><Extrusion id="5" Name="Boss &amp; base" Type="Boss-Extrude"><Dimension Name="D1">&lt;MOD-DIAM&gt;6</Dimension></Extrusion></Keywords>');
const core = xml('<cp:coreProperties><dcterms:modified xsi:type="dcterms:W3CDTF">2018-03-04T05:06:07Z</dcterms:modified></cp:coreProperties>');

/** The streams of a part holding `nodes`. `local`: bodies kept with imported features (the partition is then empty). */
export function partStreams(nodes, { local = null, config = 0, piece = 1 << 20 } = {}) {
  const out = [
    ['_MO_VERSION_11000/History', 'x'],
    ['swXmlContents/Features', features('PART')],
    ['swXmlContents/KeyWords', keywords],
    ['docProps/core.xml', core],
    [`Contents/Config-${config}-Partition`, partition([transmit(local ? emptyNodes() : nodes)], piece)],
  ];
  if (local) out.push([`Config-${config}-FeatureBodies/LocalBodies`, partition(local.map(transmit))]);
  return out;
}

export const part = (nodes, options = {}) => records(partStreams(nodes, options));
export const box = (a = 0.01, b = 0.02, c = 0.03) => part(boxNodes(a, b, c));
export const cylinder = (r = 0.005, h = 0.01) => part(cylinderNodes(r, h));

/** An assembly. refs: [{ name, n, file, doc?: 'PART' | 'ASSEMBLY', m: 16 numbers, suppressed?, hidden? }] */
export function assembly(refs) {
  const files = [...new Set(refs.map((r) => r.file))];
  const id = (f) => files.indexOf(f);
  const tree = xml(`<swSolidWorks swVersion="11000"><swHeader><swFile id="1" swDocType="ASSEMBLY" swPath="C:\\made up\\top.SLDASM"/>${files.map((f) => `<swFile id="${100 + id(f)}" swDocType="${refs.find((r) => r.file === f).doc || 'PART'}" swPath="C:\\made up\\${f}"/>`).join('')}</swHeader><swModelList>${files.map((f) => `<swModel id="${200 + id(f)}" swName="${f}" swConfigurationName="Default" swConfigurationId="0" swFileRef="${100 + id(f)}"/>`).join('')}<swModel id="2" swName="top" swFileRef="1">${refs.map((r, k) => `<swReference id="${300 + k}" swName="${r.name}" swReferenceNumber="${r.n}" swSuppressed="${r.suppressed ? 'YES' : 'NO'}" swHidden="${r.hidden ? 'YES' : 'NO'}" swModelRef="${200 + id(r.file)}" swTransform="${r.m.join(' ')}"/>`).join('')}</swModel></swModelList><swConfigurationList><swConfiguration id="9" swName="Default" swID="0" swMostRecentConfiguration="YES" swModelRef="2"/></swConfigurationList></swSolidWorks>`);
  return records([['_MO_VERSION_11000/History', 'x'], ['swXmlContents/COMPINSTANCETREE', tree], ['swXmlContents/KeyWords', keywords]]);
}

/** Sixteen numbers as the files write a placement: where the x, y and z axes go, then the move (meters), then the scale. */
export const placement = (x, y, z, move) => [...x, 0, ...y, 0, ...z, 0, ...move, 1];
