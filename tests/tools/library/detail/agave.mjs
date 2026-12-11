// Generic agave (low-water desert rosette), detailed multi-part build. Own geometry code only.
// Units mm, z up, plan front at -Y, back at y = 0 (plant centered at x = 0, y = -D/2).
// Run: node tools/library/detail/agave.mjs [--out file.json]      (default: tools/library/seed/crafted/generic-agave-rosette-36-in.item.json)
// Detail is a setting: leaf and tooth counts scale with TRIANGLE_CAP in lib/level.mjs (seg()).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Mesh, Plan, seg } from './lib/shapes.mjs';
import { HONEST } from './lib/item.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const OUT_DEFAULT = path.join(ROOT, 'tools/library/seed/crafted/generic-agave-rosette-36-in.item.json');

// ---------------------------------------------------------------- parameters
export const P = {
  W: 914.4,            // rosette diameter (36 in), also the item width and depth
  nLeaves: 34,         // leaves in the spiral (outer, oldest first)
  golden: 137.508,     // degrees between successive leaves
  leafLenOuter: 440, leafLenInner: 380,   // blade length, outermost / innermost
  widthRatio: 0.35,    // widest blade width / blade length
  baseThick: 26, midThick: 13,
  elevOuter: 40, elevInner: 84,           // blade angle above horizontal at the base (deg)
  bendOuter: 34, bendInner: 8,            // how far the blade curls outward/down toward the tip (deg)
  crownR: 34, crownH: 70,                 // short stem
  toothSpacing: 60, toothH: 8,            // marginal teeth
  spineLen: 28,
  mulchR: 440, mulchH: 22,
  dryLeaves: 7,                           // dead lower leaves hanging at the base
  pups: 2,                                // offsets at the base
};
const lerp = (a, b, t) => a + (b - a) * t;
const rad = (d) => (d * Math.PI) / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// One blade: station frames along a curved centerline, lens section (flat-ish top, keeled underside).
function blade(o) {
  const { cx, cy, z0, phi, r0, L, Wm, th0, th1, elev, bend, droop = 0, nSt = seg(7, 5) } = o;
  const er = [Math.cos(rad(phi)), Math.sin(rad(phi)), 0], et = [-Math.sin(rad(phi)), Math.cos(rad(phi)), 0];
  let pr = r0, pz = z0;
  const st = [];
  const ds = L / (nSt - 1);
  for (let k = 0; k < nSt; k++) {
    const u = k / (nSt - 1);
    const ang = rad(elev - bend * Math.pow(u, 1.4) - droop * u * u);
    const C = [cx + er[0] * pr, cy + er[1] * pr, pz];
    const T = [er[0] * Math.cos(ang), er[1] * Math.cos(ang), Math.sin(ang)];
    const N = [-er[0] * Math.sin(ang), -er[1] * Math.sin(ang), Math.cos(ang)];
    // width profile: broad clasping base, widest near 40 percent, long taper to the tip
    let w;
    if (u < 0.4) w = Wm * (0.5 + 0.5 * Math.sin((u / 0.4) * Math.PI / 2));
    else w = Wm * Math.pow(Math.max(1 - Math.pow((u - 0.4) / 0.6, 1.6), 0), 0.7);
    w = Math.max(w, 3);
    const t = lerp(th0, th1, Math.min(1, u * 1.2)) * (u > 0.85 ? Math.max(0.15, (1 - u) / 0.15) : 1);
    st.push({ C, T, N, w, t, u });
    pr += Math.cos(ang) * ds; pz += Math.sin(ang) * ds;
  }
  // ring: top s = -1..1 (5 points), then keel s = .5, 0, -.5 (3 points)
  const topS = [-1, -0.5, 0, 0.5, 1], botS = [0.5, 0, -0.5];
  const topY = (s) => 0.5 * (1 - s * s) - 0.3 * (1 - s * s * s * s) * 0.6;     // faintly channeled upper face
  const botY = (s) => -(1 - Math.abs(s) * 0.6) * 0.95 - 0.05;                  // keeled underside
  const loops = st.map((q) => {
    const L2 = [];
    for (const s of topS) L2.push(add(add(q.C, et, s * q.w / 2), q.N, topY(s) * q.t * 0.5));
    for (const s of botS) L2.push(add(add(q.C, et, s * q.w / 2), q.N, botY(s) * q.t * 0.5));
    return L2;
  });
  return { loops, st, er, et };
}

// ---------------------------------------------------------------- build the parts
export function build() {
  const m = new Mesh();
  const { W, nLeaves } = P;
  const cx = 0, cy = -W / 2;

  const mulch = m.part('gravel mulch pad', '#b9a98c');
  const crown = m.part('crown and short stem', '#8a7556');
  const blades = m.part('leaf blades', '#7fa3a0');
  const inner = m.part('inner leaves', '#9bb9ae');
  const spear = m.part('central spear bud', '#b8d0bd');
  const teeth = m.part('marginal teeth', '#7a4f36');
  const spines = m.part('terminal spines', '#4a2f22');
  const dry = m.part('dry lower leaves', '#a58e68');
  const pupsL = m.part('offset (pup) leaves', '#86aaa4');
  const pupsT = m.part('offset teeth and spines', '#5d3c2a');

  // gravel mulch pad: low domed disk with a rolled edge
  const mr = P.mulchR, mh = P.mulchH;
  mulch.revolve([[0, mr * 0.92], [3, mr], [mh * 0.55, mr * 0.98], [mh, mr * 0.84], [mh + 6, mr * 0.45], [mh + 7, 40]].map(([z, r]) => [z, r]), cx, cy, seg(40, 12));
  mulch.revolve([[mh + 7, 40], [mh + 7, 0.5]], cx, cy, seg(12, 6));

  // crown: tapered short stem with a flared base
  crown.revolve([[mh - 2, 52], [mh + 12, 40], [mh + 40, P.crownR], [P.crownH, P.crownR * 0.8], [P.crownH + 6, 10]], cx, cy, seg(20, 8));

  // teeth and spines for one blade (into the given parts)
  const dress = (b, tPart, sPart, scale = 1, withTeeth = true) => {
    const { st, et } = b;
    if (withTeeth) {
      const Ltot = st.length > 1 ? Math.hypot(...sub(st[st.length - 1].C, st[0].C)) : 0;
      const n = Math.max(2, Math.floor(Ltot / (P.toothSpacing * scale)));
      for (let i = 0; i < n; i++) {
        const u = 0.14 + (0.8 * (i + 0.5)) / n, f = u * (st.length - 1), k0 = Math.min(st.length - 2, Math.floor(f)), fr = f - k0;
        const a = st[k0], c = st[k0 + 1];
        const C = add(a.C, sub(c.C, a.C), fr), T = unit(sub(c.C, a.C)), N = unit(add(a.N, c.N)), w = lerp(a.w, c.w, fr);
        for (const sg of [-1, 1]) {
          const E = [et[0] * sg, et[1] * sg, 0];
          const b0 = add(C, E, sg * 0 + w / 2 - 3 * scale);
          const h = P.toothH * scale * (0.8 + 0.4 * ((i * 7) % 5) / 4);
          const hw = 4.2 * scale, tk = 2.4 * scale;
          const V0 = add(add(b0, T, -hw), N, -tk), V1 = add(add(b0, T, hw), N, -tk), V2 = add(b0, N, tk * 1.2);
          const ap = add(add(b0, E, h), T, -1.5 * scale);
          const o = tPart.V.length;
          tPart.add({ V: [V0, V1, V2, ap], F: [[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]] });
        }
      }
    }
    const q = st[st.length - 1], q0 = st[st.length - 2];
    const T = unit(sub(q.C, q0.C));
    sPart.cyl(add(q.C, T, -5 * scale), add(q.C, T, P.spineLen * scale), 3.6 * scale, 0.6, seg(6, 4));
  };

  // main spiral: i = 0 outermost ... nLeaves-1 innermost
  for (let i = 0; i < nLeaves; i++) {
    const t = i / (nLeaves - 1);
    const t2 = Math.pow(t, 0.9);
    const L = lerp(P.leafLenOuter, P.leafLenInner, t2);
    const isInner = t > 0.62;
    const b = blade({
      cx, cy, z0: lerp(mh + 38, mh + 74, t), phi: (i * P.golden) % 360, r0: lerp(34, 14, t),
      L, Wm: L * P.widthRatio * lerp(1, 0.85, t), th0: lerp(P.baseThick, 20, t), th1: lerp(P.midThick, 9, t),
      elev: lerp(P.elevOuter, P.elevInner, Math.pow(t, 0.85)), bend: lerp(P.bendOuter, P.bendInner, t),
    });
    (isInner ? inner : blades).loft(b.loops);
    dress(b, teeth, spines, lerp(1, 0.8, t), t < 0.7);
  }

  // central spear: a tight, still-closed bundle of three narrow upright leaves
  for (let k = 0; k < 3; k++) {
    const b = blade({
      cx, cy, z0: mh + 80, phi: k * 120 + 20, r0: 4, L: 250 - k * 14, Wm: 36, th0: 16, th1: 9, elev: 86, bend: -2, nSt: seg(7, 5),
    });
    spear.loft(b.loops);
    spines.cyl(add(b.st[b.st.length - 1].C, [0, 0, -4]), add(b.st[b.st.length - 1].C, [0, 0, 18]), 2.6, 0.5, seg(6, 4));
  }

  // dry, hanging lower leaves (brown, tipped down), a few between the fresh outer leaves
  for (let k = 0; k < P.dryLeaves; k++) {
    const b = blade({
      cx, cy, z0: mh + 48, phi: 25 + k * (360 / P.dryLeaves) + (k % 2) * 9, r0: 36, L: 300 - (k % 3) * 25, Wm: 70, th0: 12, th1: 5,
      elev: 14, bend: 10, droop: 40, nSt: seg(8, 5),
    });
    dry.loft(b.loops);
  }

  // offsets (pups): small rosettes at the base, a short way out
  for (let p = 0; p < P.pups; p++) {
    const ph = 62 + p * 190, dist = 300 - p * 40, pcx = cx + dist * Math.cos(rad(ph)), pcy = cy + dist * Math.sin(rad(ph));
    const n = 7, sc = 0.3;
    pupsL.revolve([[mh - 1, 26], [mh + 8, 16], [mh + 20, 8]], pcx, pcy, seg(10, 6));
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const b = blade({
        cx: pcx, cy: pcy, z0: mh + 14 + 8 * t, phi: (i * P.golden + p * 40) % 360, r0: lerp(10, 4, t), L: lerp(190, 120, t),
        Wm: lerp(190, 120, t) * 0.27, th0: 9, th1: 5, elev: lerp(35, 78, t), bend: lerp(22, 5, t), nSt: seg(5, 4),
      });
      pupsL.loft(b.loops);
      dress(b, pupsT, pupsT, sc * 1.2, i < 3);
    }
  }
  return m;
}

// ---------------------------------------------------------------- plan symbol: true top view of the rosette
export function plan() {
  const pl = new Plan();
  const { W, nLeaves } = P;
  const cx = 0, cy = -W / 2;
  pl.circle(cx, cy, W / 2, 'EQUIP');                 // canopy extent
  pl.circle(cx, cy, P.mulchR, 'EQUIP-DETAIL');       // gravel mulch edge
  const m = build();
  // every fresh blade drawn as its top outline (left edge out to the tip and back along the right edge)
  for (let i = 0; i < nLeaves; i++) {
    const t = i / (nLeaves - 1);
    const L = lerp(P.leafLenOuter, P.leafLenInner, Math.pow(t, 0.9));
    const b = blade({
      cx, cy, z0: 0, phi: (i * P.golden) % 360, r0: lerp(34, 14, t), L, Wm: L * P.widthRatio * lerp(1, 0.85, t), th0: 10, th1: 5,
      elev: lerp(P.elevOuter, P.elevInner, Math.pow(t, 0.85)), bend: lerp(P.bendOuter, P.bendInner, t),
    });
    const left = b.st.map((q) => [q.C[0] - b.et[0] * q.w / 2, q.C[1] - b.et[1] * q.w / 2]);
    const right = b.st.map((q) => [q.C[0] + b.et[0] * q.w / 2, q.C[1] + b.et[1] * q.w / 2]).reverse();
    pl.poly([...left, ...right.slice(1)], i < 12 ? 'EQUIP' : 'EQUIP-DETAIL', true);
  }
  pl.circle(cx, cy, P.crownR, 'EQUIP-DETAIL');
  for (let p = 0; p < P.pups; p++) {
    const ph = 62 + p * 190, dist = 300 - p * 40;
    pl.circle(cx + dist * Math.cos(rad(ph)), cy + dist * Math.sin(rad(ph)), 60, 'EQUIP-DETAIL');
  }
  return pl;
}

export function item() {
  const mesh = build();
  const built = mesh.build();
  const p = plan().build();
  const bb = [[1e9, -1e9], [1e9, -1e9], [1e9, -1e9]];
  for (let i = 0; i < built.body.positions.length; i++) { const q = i % 3; bb[q][0] = Math.min(bb[q][0], built.body.positions[i]); bb[q][1] = Math.max(bb[q][1], built.body.positions[i]); }
  const it = {
    format: 'cadcraft-library-item', format_version: 1,
    name: 'Generic agave, rosette, 36 in', kind: 'symbol', category: 'nature/trees',
    description: 'Agave, 36 in rosette. Low water, drought tolerant desert plant: spiral of thick pointed leaves with marginal teeth and terminal spines, central spear, dry lower leaves, two offsets and a gravel mulch pad.',
    maker: '', model: '',
    ifc: { class: 'IfcFurnishingElement', predefined: 'NOTDEFINED' },
    plan: p,
    body: built.body,
    clearances: [{ name: 'spine clearance (keep walkways back)', x: -P.W / 2 - 300, y: -P.W - 300, z: 0, w: P.W + 600, d: P.W + 600, h: 700 }],
    params: {
      width: P.W, depth: P.W, height: Math.round(bb[2][1] * 10) / 10,
      remarks: `Generic size; check the chosen plant's spread. ${HONEST} Water use: low (drought tolerant).`,
    },
    source_attrs: {},
  };
  Object.defineProperty(it, '_parts', { value: built.parts, enumerable: false });
  it._bb = bb;
  return it;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const oi = process.argv.indexOf('--out');
  const out = oi > 0 ? process.argv[oi + 1] : OUT_DEFAULT;
  const it = item();
  const bb = it._bb; delete it._bb;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(it));
  const pi = process.argv.indexOf('--parts');
  if (pi > 0) fs.writeFileSync(process.argv[pi + 1], JSON.stringify(it._parts));
  const tri = it.body.indices.length / 3, vtx = it.body.positions.length / 3;
  console.log('parts', it._parts.length, 'vertices', vtx, 'triangles', tri, 'bytes', fs.statSync(out).size, 'bbox', bb.map((r) => r.map((v) => Math.round(v))));
}
