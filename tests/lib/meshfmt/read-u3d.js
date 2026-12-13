/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-u3d.js — Universal 3D (ECMA-363, 3rd/4th edition; the 3D inside PDF) (CVT.3). Written from the public standard, including its
 * bit-stream clause and reference decoder (Annex A: the 16-bit adaptive arithmetic decoder, dynamic histograms below 0x400, static
 * contexts 0x400 + range, symbol 0 = escape, bit-reversed bytes). Blocks: type u32, data size u32, meta size u32, data and meta
 * padded to 4 bytes. Read: modifier chains (0xFFFFFF14) with their Model Node (0x22) / Group Node (0x21) transforms and the CLOD
 * Mesh Declaration (0x31), and the CLOD Base Mesh Continuation (0x3B): base positions, faces with per-corner indices. The base mesh
 * is the whole mesh when Minimum Resolution equals the final one (the usual file); finer-detail updates (0x3C) are not read.
 * Not read: point and line sets, shaders / materials / textures (faces get the file's diffuse colour only when it names one), lights,
 * views, animation. Also reads the U3D stream a PDF carries (see read-pdf3d.js).
 *   readU3d(bytes) → scene   (the standard does not name the up axis; files in practice are Y up, as the building sample stands on y = 0)
 */
import { newScene, note, u8, dvOf, bad, MeshBuilder, sane, I4, mmul, mergeMeshes } from './core.js';

const STATIC_FULL = 0x400, MAX_RANGE = STATIC_FULL + 0x3fff;
const SWAP8 = [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15];
const READ_COUNT = [4, 3, 2, 2, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0], FAST_NOT = [0xffff, 0x7fff, 0x3fff, 0x1fff, 0x0fff];
const swap8 = (v) => ((SWAP8[v & 0xf] << 4) | SWAP8[v >>> 4]) >>> 0;

class Ctx {
  constructor() { this.cum = new Map(); this.sym = new Map(); }
  add(ctx, symbol) {
    if (!(ctx < STATIC_FULL && ctx !== 0 && symbol < 0xffff)) return;
    let cum = this.cum.get(ctx), sym = this.sym.get(ctx);
    if (!cum || cum.length <= symbol) {
      const nc = new Uint16Array(symbol + 32), ns = new Uint16Array(symbol + 32);
      if (!cum) { nc[0] = 1; ns[0] = 1; } else { nc.set(cum); ns.set(sym); }
      cum = nc; sym = ns; this.cum.set(ctx, cum); this.sym.set(ctx, sym);
    }
    if (cum[0] >= 0x1fff) { let acc = 0; for (let i = cum.length - 1; i >= 0; i--) { sym[i] >>= 1; acc = (acc + sym[i]) & 0xffff; cum[i] = acc; } sym[0]++; cum[0]++; }
    sym[symbol]++; for (let i = 0; i <= symbol; i++) cum[i]++;
  }
  freq(ctx, symbol) { if (ctx < STATIC_FULL && ctx !== 0) { const s = this.sym.get(ctx); if (s && symbol < s.length) return s[symbol]; return symbol === 0 ? 1 : 0; } return 1; }
  cumFreq(ctx, symbol) { if (ctx < STATIC_FULL && ctx !== 0) { const c = this.cum.get(ctx); if (!c) return 0; return symbol < c.length ? c[0] - c[symbol] : c[0]; } return symbol - 1; }
  total(ctx) { if (ctx < STATIC_FULL && ctx !== 0) { const c = this.cum.get(ctx); return c ? c[0] : 1; } return ctx === 0 ? 256 : ctx - STATIC_FULL; }
  fromFreq(ctx, f) {
    if (ctx < STATIC_FULL && ctx !== 0) { let r = 0; const c = this.cum.get(ctx); if (c && f !== 0 && c[0] >= f) for (let i = 0; i < c.length; i++) { if (this.cumFreq(ctx, i) <= f) r = i; else break; } return r; }
    return f + 1;
  }
}

class BitReader {
  constructor(bytes) {
    const n = (bytes.length + 3) >> 2; this.data = new Uint32Array(n + 2); const dv = dvOf(bytes);
    for (let i = 0; i < n; i++) { const o = i * 4; this.data[i] = o + 4 <= bytes.length ? dv.getUint32(o, true) : (bytes[o] | ((bytes[o + 1] || 0) << 8) | ((bytes[o + 2] || 0) << 16) | ((bytes[o + 3] || 0) << 24)) >>> 0; }
    this.words = n; this.pos = 0; this.off = 0; this.local = this.data[0]; this.next = this.data[1]; this.high = 0xffff; this.low = 0; this.underflow = 0; this.code = 0; this.cx = new Ctx(); this.guard = 0;
  }
  inc() { this.pos++; this.local = this.data[this.pos] || 0; this.next = this.data[this.pos + 1] || 0; }
  seek(p) { this.pos = p >>> 5; this.off = p & 31; this.local = this.data[this.pos] || 0; this.next = this.data[this.pos + 1] || 0; }
  bit() { const v = (this.local >>> this.off) & 1; this.off++; if (this.off >= 32) { this.off -= 32; this.inc(); } return v; }
  bits15() {
    let v = this.local >>> this.off; if (this.off > 17) v = (v | (this.next << (32 - this.off))) >>> 0;
    v = (v * 2) >>> 0; v = (SWAP8[(v >>> 12) & 0xf] | (SWAP8[(v >>> 8) & 0xf] << 4) | (SWAP8[(v >>> 4) & 0xf] << 8) | (SWAP8[v & 0xf] << 12)) >>> 0;
    this.off += 15; if (this.off >= 32) { this.off -= 32; this.inc(); } return v;
  }
  symbol(ctx) {
    if (this.pos > this.words + 4) throw bad('U3D', 'the data ended inside a value');
    const position = this.pos * 32 + this.off;
    let code = this.bit(); this.off += this.underflow; while (this.off >= 32) { this.off -= 32; this.inc(); }
    code = ((code << 15) | this.bits15()) >>> 0; this.seek(position);
    const cx = this.cx, total = cx.total(ctx); const range = this.high + 1 - this.low;
    const codeCum = Math.floor((total * (1 + code - this.low) - 1) / range);
    const u = cx.fromFreq(ctx, codeCum); const vc = cx.cumFreq(ctx, u), vf = cx.freq(ctx, u);
    let low = this.low, high = this.high;
    high = (low - 1 + Math.floor(range * (vc + vf) / total)) >>> 0; low = (low + Math.floor(range * vc / total)) >>> 0;
    cx.add(ctx, u);
    let bc = READ_COUNT[((low >>> 12) ^ (high >>> 12)) & 0xf];
    low &= FAST_NOT[bc]; high &= FAST_NOT[bc]; high = (high << bc) >>> 0; low = (low << bc) >>> 0; high = (high | ((1 << bc) - 1)) >>> 0;
    let ml = 0x8000 & low, mh = 0x8000 & high;
    while (((ml | mh) === 0) || (ml === 0x8000 && mh === 0x8000)) { low = ((0x7fff & low) << 1) >>> 0; high = (((0x7fff & high) << 1) | 1) >>> 0; ml = 0x8000 & low; mh = 0x8000 & high; bc++; }
    const sl = ml, sh = mh;
    if (bc > 0) { bc += this.underflow; this.underflow = 0; }
    ml = 0x4000 & low; mh = 0x4000 & high; let uf = 0;
    while (ml === 0x4000 && mh === 0) { low &= 0x3fff; high &= 0x3fff; low += low; high += high; high |= 1; ml = 0x4000 & low; mh = 0x4000 & high; uf++; }
    this.underflow += uf; low = (low | sl) >>> 0; high = (high | sh) >>> 0; this.low = low; this.high = high;
    this.off += bc; while (this.off >= 32) { this.off -= 32; this.inc(); }
    return u;
  }
  u8() { return swap8(this.symbol(0) - 1); }
  u16() { const l = this.u8(); return l | (this.u8() << 8); }
  u32() { const l = this.u16(); return (l | (this.u16() << 16)) >>> 0; }
  f32() { const v = this.u32(); const b = new DataView(new ArrayBuffer(4)); b.setUint32(0, v); return b.getFloat32(0); }
  cu32(ctx) { if (ctx !== 0 && ctx < MAX_RANGE) { const s = this.symbol(ctx); if (s !== 0) return s - 1; const v = this.u32(); this.cx.add(ctx, v + 1); return v; } return this.u32(); }
  str() { const n = this.u16(); if (n > 4096) throw bad('U3D', 'a name is far too long'); let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(this.u8()); return s; }
}

const pad4 = (n) => Math.ceil(n / 4) * 4;
function blocksOf(b, from, to) {
  const dv = dvOf(b); const out = []; let o = from;
  while (o + 12 <= to) {
    const type = dv.getUint32(o, true), ds = dv.getUint32(o + 4, true), ms = dv.getUint32(o + 8, true); const dEnd = o + 12 + pad4(ds), end = dEnd + pad4(ms);
    if (end > to) return { blocks: out, ok: false };
    out.push({ type, data: b.subarray(o + 12, o + 12 + ds), start: o, end }); o = end;
  }
  return { blocks: out, ok: o === to };
}

export function sniffU3d(b) { return b.length > 12 && b[0] === 0x55 && b[1] === 0x33 && b[2] === 0x44 && b[3] === 0; }

export function readU3d(input) {
  const b = u8(input); const S = newScene('U3D', 'y', null);
  if (!sniffU3d(b)) throw bad('U3D', 'it does not start with the U3D file header');
  const top = blocksOf(b, 0, b.length); if (!top.blocks.length) throw bad('U3D', 'no blocks');
  const decl = new Map(), nodes = [], groups = new Map(), meshes = new Map(); let colors = new Map(); let unsupported = 0;
  for (const blk of top.blocks) {
    if (blk.type === 0xffffff14) {
      let r; try { r = new BitReader(blk.data); } catch { continue; }
      let name, ctype; try { name = r.str(); ctype = r.u32(); const attrs = r.u32(); if (attrs & 1) for (let i = 0; i < 4; i++) r.f32(); if (attrs & 2) for (let i = 0; i < 6; i++) r.f32(); } catch { note(S, 'a modifier chain header could not be read'); continue; }
      // the embedded declaration blocks start on a 4-byte boundary after the chain's own header: find where the blocks tile the rest exactly
      let emb = null; for (let o = 8; o <= blk.data.length - 12 && !emb; o += 4) { const t = dvOf(blk.data).getUint32(o, true); if ((t >>> 8) === 0xffffff || (t >= 0x100 && t <= 0xffffff)) { const rr = blocksOf(blk.data, o, blk.data.length); if (rr.ok && rr.blocks.length) emb = rr.blocks; } }
      for (const e of emb || []) {
        try {
          const rd = new BitReader(e.data);
          if (e.type === 0xffffff22 || e.type === 0xffffff21) {
            const nm = rd.str(); const np = rd.u32(); if (np > 64) throw bad('U3D', 'too many parents'); const parents = [];
            for (let i = 0; i < np; i++) { const pn = rd.str(); const m = []; for (let k = 0; k < 16; k++) m.push(rd.f32()); parents.push({ name: pn, M: m }); }
            if (e.type === 0xffffff22) { const res = rd.str(); nodes.push({ name: nm, parents, res }); } else groups.set(nm, parents);
          } else if (e.type === 0xffffff31) {
            const nm = rd.str(); rd.u32(); const attr = rd.u32(); const nf = rd.u32(), npos = rd.u32(), nn = rd.u32(), nd = rd.u32(), ns = rd.u32(), nt = rd.u32(), nsh = rd.u32();
            const sh = []; for (let i = 0; i < nsh; i++) { const a = rd.u32(); const nl = rd.u32(); if (nl > 8) throw bad('U3D', 'too many texture layers'); for (let k = 0; k < nl; k++) rd.u32(); rd.u32(); sh.push({ attr: a, layers: nl }); }
            const minRes = rd.u32(), maxRes = rd.u32(); decl.set(nm, { attr, nf, npos, nn, nd, ns, nt, sh, minRes, maxRes });
          } else if (e.type === 0xffffff36 || e.type === 0xffffff37) unsupported++;
          else if (e.type === 0xffffff45) { /* material resource: ambient, diffuse (3 F32) ... */ const mnm = nm0(name); void mnm; }
        } catch (err) { note(S, 'a declaration block could not be read (' + err.message.replace(/^This U3D file is damaged: /, '') + ')'); }
      }
    } else if (blk.type === 0xffffff3b) {
      try {
        const r = new BitReader(blk.data); const nm = r.str(); r.u32(); const d = decl.get(nm); if (!d) { note(S, 'a base mesh had no declaration'); continue; }
        const nF = r.u32(), nP = r.u32(), nN = r.u32(), nD = r.u32(), nS = r.u32(), nT = r.u32();
        if (nF > 5e6 || nP > 5e6 || nN > 5e6 || nD > 5e6 || nS > 5e6 || nT > 5e6) throw bad('U3D', 'the base mesh counts are not usable');
        const P = new Float64Array(nP * 3); for (let i = 0; i < nP * 3; i++) P[i] = r.f32();
        for (let i = 0; i < nN * 3; i++) r.f32();
        const diff = []; for (let i = 0; i < nD; i++) diff.push([r.f32(), r.f32(), r.f32(), r.f32()]);
        for (let i = 0; i < nS * 4; i++) r.f32(); for (let i = 0; i < nT * 4; i++) r.f32();
        const noNormals = (d.attr & 1) !== 0; const cnt = [], idx = [], fcol = []; let anyCol = false;
        const cP = STATIC_FULL + nP, cN = STATIC_FULL + nN, cD = STATIC_FULL + nD, cS = STATIC_FULL + nS, cT = STATIC_FULL + nT;
        for (let f = 0; f < nF; f++) {
          const shade = r.cu32(1); const sd = d.sh[shade]; if (!sd) throw bad('U3D', 'a face names a shading that does not exist');
          const ids = []; let col = null;
          for (let c = 0; c < 3; c++) {
            const pi = r.cu32(cP); if (!noNormals) r.cu32(cN);
            if (sd.attr & 1) { const di = r.cu32(cD); if (di < diff.length) col = diff[di]; anyCol = true; }
            if (sd.attr & 2) r.cu32(cS);
            for (let l = 0; l < sd.layers; l++) r.cu32(cT);
            ids.push(pi);
          }
          cnt.push(3); idx.push(...ids); fcol.push(col || [0.8, 0.8, 0.8, 1]);
        }
        const m = { name: nm, P, counts: Int32Array.from(cnt), idx: Int32Array.from(idx) };
        if (anyCol) m.faceColors = Float32Array.from(fcol.flat());
        meshes.set(nm, { m, partial: d.minRes < d.maxRes });
      } catch (err) { note(S, 'a mesh could not be decoded (' + err.message.replace(/^This U3D file is damaged: /, '') + ')'); }
    }
  }
  function nm0(x) { return x; }
  void colors;
  // place: model nodes → their mesh, by the parent chain
  const world = (parents, depth) => {
    if (depth > 32) return [I4()]; if (!parents.length) return [I4()];
    const out = []; for (const p of parents) { if (p.name === '') { out.push(p.M); continue; } const pp = groups.get(p.name) || (nodes.find((n) => n.name === p.name) || {}).parents; for (const pw of pp ? world(pp, depth + 1) : [I4()]) out.push(mmul(p.M, pw)); } return out.slice(0, 64);
  };
  let partial = 0;
  const placed = [];
  for (const n of nodes) { const r = meshes.get(n.res); if (!r) continue; if (r.partial) partial++; for (const M of world(n.parents, 0)) placed.push({ m: r.m, M, name: n.name }); }
  if (!placed.length) for (const [, r] of meshes) placed.push({ m: r.m, M: I4(), name: r.m.name });
  for (const { m, M, name } of placed) {
    const mb = new MeshBuilder(name); mb.P = Array.from(m.P); let at = 0; for (let f = 0; f < m.counts.length; f++) { mb.f([m.idx[at], m.idx[at + 1], m.idx[at + 2]], m.faceColors ? Array.from(m.faceColors.subarray(f * 4, f * 4 + 4)) : null); at += 3; }
    const done = mb.done(M); if (done) { const s = sane(done, S); if (s) S.meshes.push(s); }
  }
  if (partial) note(S, 'meshes that carry finer-detail updates show their coarsest level only', partial);
  if (unsupported) note(S, 'point and line sets are not read', unsupported);
  note(S, 'materials, textures, lights and views are not read');
  if (S.meshes.length > 200) { const all = S.meshes.splice(0); S.meshes.push(mergeMeshes(all, 'U3D scene')); }
  if (!S.meshes.length) throw bad('U3D', 'no mesh could be decoded');
  return S;
}
