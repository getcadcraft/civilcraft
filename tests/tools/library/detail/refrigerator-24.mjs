// Generic apartment refrigerator, 24 in (top-freezer layout), detailed multi-part build.
// Own geometry code only. Units mm, z up, plan front at -Y, back at y = 0.
// Run: node tools/library/detail/refrigerator-24.mjs [--parts out.json]
// Writes tools/library/seed/crafted/generic-apartment-refrigerator-24-in.item.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const OUT = path.join(ROOT, 'tools/library/seed/crafted/generic-apartment-refrigerator-24-in.item.json');

// ---------------------------------------------------------------- parameters
export const P = {
  W: 609.6, D: 685.8, H: 1524,
  footH: 25,            // leveling feet / rollers
  baseTop: 95,          // cabinet bottom
  yBack: -35,           // cabinet back plane (rear spacers reach y = 0)
  yFace: -618,          // cabinet front face
  gap: 4,               // door to cabinet gap
  doorT: 37,            // door thickness
  doorR: 15,            // door edge radius
  cabR: 16,
  doorHalf: 303,
  fzBot: 1180, fzTop: 1518,       // freezer door
  frBot: 102, frTop: 1175,        // fresh-food door
  handleDepth: 18, handleW: 22, standoff: 8.2, // handle bar depth, width, post length
  handleX: 262,                    // handle centre x (hinge on the left, handle on the right)
};

// ---------------------------------------------------------------- mesh kit
const parts = [];
const part = (name, color) => { const p = { name, color, pos: [], idx: [] }; parts.push(p); return p; };

function fixOutward(p) {
  // all parts are convex: flip any triangle facing toward the part centroid
  let cx = 0, cy = 0, cz = 0; const n = p.pos.length / 3;
  for (let i = 0; i < p.pos.length; i += 3) { cx += p.pos[i]; cy += p.pos[i + 1]; cz += p.pos[i + 2]; }
  cx /= n; cy /= n; cz /= n;
  for (let t = 0; t < p.idx.length; t += 3) {
    const [a, b, c] = [p.idx[t], p.idx[t + 1], p.idx[t + 2]].map((i) => i * 3);
    const u = [p.pos[b] - p.pos[a], p.pos[b + 1] - p.pos[a + 1], p.pos[b + 2] - p.pos[a + 2]];
    const v = [p.pos[c] - p.pos[a], p.pos[c + 1] - p.pos[a + 1], p.pos[c + 2] - p.pos[a + 2]];
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    const mx = (p.pos[a] + p.pos[b] + p.pos[c]) / 3 - cx, my = (p.pos[a + 1] + p.pos[b + 1] + p.pos[c + 1]) / 3 - cy, mz = (p.pos[a + 2] + p.pos[b + 2] + p.pos[c + 2]) / 3 - cz;
    if (nx * mx + ny * my + nz * mz < 0) { const tmp = p.idx[t + 1]; p.idx[t + 1] = p.idx[t + 2]; p.idx[t + 2] = tmp; }
  }
}

// Rounded box (all edges radius r) as one watertight closed surface.
function rbox(p, x0, y0, z0, x1, y1, z1, r, m = 4) {
  const hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, hz = (z1 - z0) / 2;
  r = Math.min(r, 0.9 * Math.min(hx, hy, hz));
  r = Math.max(r, 0);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  if (r < 0.01) m = 1;
  const axis = (h) => {
    const ih = h - r; const d = [];
    for (let k = 0; k <= m; k++) d.push(r * Math.tan(Math.PI / 4 * k / m));
    const lo = [], hi = [];
    for (let k = m; k >= 0; k--) lo.push(-ih - d[k]);
    for (let k = 0; k <= m; k++) hi.push(ih + d[k]);
    return lo.concat(hi); // length 2m+2
  };
  const ax = axis(hx), ay = axis(hy), az = axis(hz);
  const N = [ax.length, ay.length, az.length];
  const id = new Map();
  const base = p.pos.length / 3;
  const vtx = (i, j, k) => {
    const key = i + ',' + j + ',' + k;
    let v = id.get(key); if (v !== undefined) return v;
    const px = ax[i], py = ay[j], pz = az[k];
    const ix = hx - r, iy = hy - r, iz = hz - r;
    const qx = Math.max(-ix, Math.min(ix, px)), qy = Math.max(-iy, Math.min(iy, py)), qz = Math.max(-iz, Math.min(iz, pz));
    let ox = px - qx, oy = py - qy, oz = pz - qz;
    const L = Math.hypot(ox, oy, oz);
    if (L > 1e-9 && r > 0) { ox = ox / L * r; oy = oy / L * r; oz = oz / L * r; } else if (r === 0) { ox = oy = oz = 0; }
    const X = cx + qx + (r > 0 ? ox : px - qx), Y = cy + qy + (r > 0 ? oy : py - qy), Z = cz + qz + (r > 0 ? oz : pz - qz);
    v = base + id.size;
    id.set(key, v);
    p.pos.push(X, Y, Z);
    return v;
  };
  const quad = (a, b, c, d) => { p.idx.push(a, b, c, a, c, d); };
  for (let f = 0; f < 3; f++) for (const side of [0, 1]) {
    const u = (f + 1) % 3, w = (f + 2) % 3;
    const fi = side ? N[f] - 1 : 0;
    for (let a = 0; a < N[u] - 1; a++) for (let b = 0; b < N[w] - 1; b++) {
      const g = (ui, wi) => { const c = [0, 0, 0]; c[f] = fi; c[u] = ui; c[w] = wi; return vtx(c[0], c[1], c[2]); };
      quad(g(a, b), g(a + 1, b), g(a + 1, b + 1), g(a, b + 1));
    }
  }
  fixOutward2(p, base, cx, cy, cz);
}
// flip only triangles added since 'base' vertices (centroid known)
function fixOutward2(p, baseV, cx, cy, cz) {
  for (let t = p._fixFrom || 0; t < p.idx.length; t += 3) {
    const [a, b, c] = [p.idx[t], p.idx[t + 1], p.idx[t + 2]].map((i) => i * 3);
    const u = [p.pos[b] - p.pos[a], p.pos[b + 1] - p.pos[a + 1], p.pos[b + 2] - p.pos[a + 2]];
    const v = [p.pos[c] - p.pos[a], p.pos[c + 1] - p.pos[a + 1], p.pos[c + 2] - p.pos[a + 2]];
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    const mx = (p.pos[a] + p.pos[b] + p.pos[c]) / 3 - cx, my = (p.pos[a + 1] + p.pos[b + 1] + p.pos[c + 1]) / 3 - cy, mz = (p.pos[a + 2] + p.pos[b + 2] + p.pos[c + 2]) / 3 - cz;
    if (nx * mx + ny * my + nz * mz < 0) { const tmp = p.idx[t + 1]; p.idx[t + 1] = p.idx[t + 2]; p.idx[t + 2] = tmp; }
  }
  p._fixFrom = p.idx.length;
}

// Cylinder / cone along an axis ('x','y','z'), from a to b, radii r0 (at a) and r1 (at b). Closed.
function cyl(p, axisName, c1, c2, a, b, r0, r1 = r0, n = 32) {
  const base = p.pos.length / 3;
  const map = (t, s, u) => axisName === 'z' ? [c1 + s, c2 + u, t] : axisName === 'y' ? [c1 + s, t, c2 + u] : [t, c1 + s, c2 + u];
  const ring = (t, r) => { const s = p.pos.length / 3; for (let i = 0; i < n; i++) { const an = 2 * Math.PI * i / n; p.pos.push(...map(t, Math.cos(an) * r, Math.sin(an) * r)); } return s; };
  const ra = ring(a, r0), rb = ring(b, r1);
  p.pos.push(...map(a, 0, 0)); const ca = p.pos.length / 3 - 1;
  p.pos.push(...map(b, 0, 0)); const cb = p.pos.length / 3 - 1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    p.idx.push(ra + i, ra + j, rb + j, ra + i, rb + j, rb + i);
    p.idx.push(ca, ra + j, ra + i);
    p.idx.push(cb, rb + i, rb + j);
  }
  const m3 = map((a + b) / 2, 0, 0);
  fixOutward2(p, base, m3[0], m3[1], m3[2]);
}

// ---------------------------------------------------------------- build the parts
export function build() {
  parts.length = 0;
  const { W, H, footH, baseTop, yBack, yFace, gap, doorT, doorR, cabR, doorHalf, fzBot, fzTop, frBot, frTop } = P;
  const hw = W / 2;
  const doorBack = yFace - gap, doorFront = doorBack - doorT;      // -622, -659
  const barFront = -P.D;                                             // -685.8
  const barBack = barFront + P.handleDepth;                          // -667.8

  // 1 cabinet shell (rounded, painted steel)
  const cab = part('cabinet', '#e9ecef');
  rbox(cab, -hw, yFace, baseTop, hw, yBack, H, cabR, 8);

  // 2 freezer door, 3 fresh-food door
  const fz = part('freezer door', '#f4f6f8');
  rbox(fz, -doorHalf, doorFront, fzBot, doorHalf, doorBack, fzTop, doorR, 8);
  const fr = part('fresh-food door', '#f4f6f8');
  rbox(fr, -doorHalf, doorFront, frBot, doorHalf, doorBack, frTop, doorR, 8);

  // 4-5 handles: vertical bar + two posts each
  const handle = (name, z0, z1) => {
    const bar = part(name + ' bar', '#aeb4ba');
    rbox(bar, P.handleX - P.handleW / 2, barFront, z0, P.handleX + P.handleW / 2, barBack, z1, 8, 5);
    const posts = part(name + ' posts', '#8d949a');
    for (const z of [z0 + 22, z1 - 22]) cyl(posts, 'y', P.handleX, z, doorFront + 1.5, barBack + 3, 6.5, 6.5, 24);
    // post rosettes on the door
    for (const z of [z0 + 22, z1 - 22]) cyl(posts, 'y', P.handleX, z, doorFront, doorFront - 2.5, 9.5, 8.2, 24);
  };
  handle('freezer handle', 1235, 1455);
  handle('fresh-food handle', 780, 1110);

  // 6 hinges: three, left side, bridging the door gap (leaf blocks + visible pins)
  const hinge = part('hinges', '#9aa1a8');
  for (const [zc, h] of [[1478, 34], [1177.5, 26], [118, 30]]) {
    rbox(hinge, -hw, doorFront + 14, zc - h / 2, -hw + 26, yFace + 14, zc + h / 2, 3, 3);
  }
  const pins = part('hinge pins', '#6e757b');
  for (const [z0, z1] of [[1462, 1496], [1160, 1196], [100, 134]]) cyl(pins, 'z', -hw + 8, doorBack + 2, z0, z1, 4.5, 4.5, 16);

  // 7 kick plinth + grille
  const plinth = part('kick plinth', '#3b4046');
  rbox(plinth, -290, -598, footH, 290, -60, baseTop + 3, 6, 4);
  const grille = part('kick grille', '#2a2e32');
  rbox(grille, -262, -606, 36, 262, -596, 88, 3, 3);                 // grille frame plate
  for (let i = 0; i < 6; i++) rbox(grille, -250, -614, 42 + i * 8, 250, -603, 47 + i * 8, 1.6, 2); // louver slats
  for (let i = 0; i < 2; i++) rbox(grille, i ? 250 : -256, -614, 40, i ? 256 : -250, -603, 86, 2, 2); // end posts

  // 8 leveling feet (front) + rear rollers
  const feet = part('leveling feet', '#1d2024');
  for (const sx of [-1, 1]) {
    cyl(feet, 'z', sx * 255, -540, 0, 6, 26, 24, 40);          // pad
    cyl(feet, 'z', sx * 255, -540, 6, 26, 10, 10, 24);          // threaded stem
    cyl(feet, 'z', sx * 255, -540, 20, 29, 17, 17, 24);         // adjuster nut
  }
  const rollers = part('rear rollers', '#1d2024');
  for (const sx of [-1, 1]) {
    cyl(rollers, 'x', -90, 15, sx * 262 - 10, sx * 262 + 10, 15, 15, 32);
    rbox(rollers, sx * 262 - 14, -112, 18, sx * 262 + 14, -68, 36, 2, 2); // roller bracket
  }

  // 9 rear: compressor cover with vent louvers, rear spacers, rear edge trim
  const rc = part('rear compressor cover', '#2d3136');
  rbox(rc, -235, yBack, 112, 235, yBack + 14, 452, 4, 4);
  const lv = part('rear vent louvers', '#14161a');
  for (let i = 0; i < 16; i++) rbox(lv, -210, yBack + 12, 140 + i * 18, 210, yBack + 19, 148 + i * 18, 1.6, 2);
  for (const sx of [-1, 1]) rbox(lv, sx * 222 - 4, yBack + 12, 128, sx * 222 + 4, yBack + 19, 436, 1.6, 2);
  const sp = part('rear spacers', '#2d3136');
  for (const sx of [-1, 1]) for (const z of [1435, 520]) cyl(sp, 'y', sx * 248, z, yBack - 1, 0, 19, 17, 32);
  // 10 rear condenser tube cover strip at top (compressor cover only); rear hinge-side reinforcement plate
  const rtop = part('rear top flange', '#cfd4d8');
  rbox(rtop, -hw + 14, yBack - 2, H - 56, hw - 14, yBack + 8, H - 8, 3, 3);

  // 11 door trim: bottom drip lip on fresh-food door, top cap on freezer door
  const trim = part('door trim', '#dfe3e6');
  rbox(trim, -doorHalf + 14, doorFront - 1.2, frBot + 6, doorHalf - 14, doorFront + 2, frBot + 20, 1.5, 2);
  rbox(trim, -doorHalf + 14, doorFront - 1.2, fzTop - 20, doorHalf - 14, doorFront + 2, fzTop - 6, 1.5, 2);

  // 12 gasket glimpses: seam rail on the cabinet face between the two doors
  const seam = part('door seam rail', '#cbd0d4');
  rbox(seam, -hw + 6, yFace - 3.5, fzBot - 5 + 0.5, hw - 6, yFace + 2, fzBot - 0.5, 1.2, 2);

  for (const p of parts) delete p._fixFrom;
  return parts;
}

// ---------------------------------------------------------------- plan (2D)
export function plan() {
  const { W, gap, yFace, yBack, doorT, doorHalf } = P;
  const hw = W / 2, doorBack = yFace - gap, doorFront = doorBack - doorT, barFront = -P.D;
  const E = [];
  const rrect = (layer, x0, y0, x1, y1, r) => {
    const b = Math.tan(Math.PI / 8);
    E.push({ type: 'poly', layer, color: null, closed: true, pts: [[x0 + r, y0, 0], [x1 - r, y0, b], [x1, y0 + r, 0], [x1, y1 - r, b], [x1 - r, y1, 0], [x0 + r, y1, b], [x0, y1 - r, 0], [x0, y0 + r, b]].map(([x, y, bb]) => [x, y, bb]) });
  };
  // outline: cabinet plus doors (true plan footprint), rounded
  rrect('EQUIP', -hw, doorFront, hw, yBack, 12);
  // door line (door slab behind the front line), handles, hinge, seam in plan
  rrect('EQUIP', -doorHalf, doorFront, doorHalf, doorBack, 8);
  const hx = P.handleX;
  rrect('EQUIP', hx - 11, barFront, hx + 11, barFront + P.handleDepth, 6);
  E.push({ type: 'line', layer: 'EQUIP', color: null, x1: hx - 6.5, y1: barFront + P.handleDepth, x2: hx - 6.5, y2: doorFront });
  E.push({ type: 'line', layer: 'EQUIP', color: null, x1: hx + 6.5, y1: barFront + P.handleDepth, x2: hx + 6.5, y2: doorFront });
  // hinge on the left
  E.push({ type: 'poly', layer: 'EQUIP', color: null, closed: true, pts: [[-hw, doorFront + 14], [-hw + 26, doorFront + 14], [-hw + 26, yFace + 14], [-hw, yFace + 14]] });
  E.push({ type: 'circle', layer: 'EQUIP', color: null, x: -hw + 8, y: doorBack + 2, r: 4.5 });
  // rear: spacers and compressor cover
  for (const sx of [-1, 1]) E.push({ type: 'poly', layer: 'EQUIP', color: null, closed: true, pts: [[sx * 248 - 19, yBack], [sx * 248 + 19, yBack], [sx * 248 + 17, 0], [sx * 248 - 17, 0]] });
  E.push({ type: 'poly', layer: 'EQUIP', color: null, closed: true, pts: [[-235, yBack], [235, yBack], [235, yBack + 14], [-235, yBack + 14]] });
  // hidden: kick plinth, leveling feet and rollers
  E.push({ type: 'poly', layer: 'EQUIP-HIDDEN', color: null, closed: true, pts: [[-290, -598], [290, -598], [290, -60], [-290, -60]] });
  for (const sx of [-1, 1]) E.push({ type: 'circle', layer: 'EQUIP-HIDDEN', color: null, x: sx * 255, y: -540, r: 26 });
  for (const sx of [-1, 1]) E.push({ type: 'poly', layer: 'EQUIP-HIDDEN', color: null, closed: true, pts: [[sx * 262 - 14, -112], [sx * 262 + 14, -112], [sx * 262 + 14, -68], [sx * 262 - 14, -68]] });
  // door swing: hinge on the left, leaf at 90 degrees and arc
  const hy = doorFront, r = 2 * doorHalf;
  E.push({ type: 'arc', layer: 'EQUIP-SWING', color: null, x: -hw, y: hy, r, a0: 270, a1: 360 });
  E.push({ type: 'line', layer: 'EQUIP-SWING', color: null, x1: -hw, y1: hy, x2: -hw, y2: hy - r });
  E.push({ type: 'line', layer: 'EQUIP-SWING', color: null, x1: -hw, y1: hy - r, x2: -hw + doorT, y2: hy - r });
  E.push({ type: 'line', layer: 'EQUIP-SWING', color: null, x1: -hw + doorT, y1: hy - r, x2: -hw + doorT, y2: hy });
  return {
    layers: [{ name: 'EQUIP', color: 7 }, { name: 'EQUIP-HIDDEN', color: 8 }, { name: 'EQUIP-SWING', color: 8 }],
    entities: E,
  };
}

// ---------------------------------------------------------------- item
export function item() {
  const ps = build();
  const pos = [], idx = [];
  for (const p of ps) {
    const off = pos.length / 3;
    for (const v of p.pos) pos.push(Math.round(v * 1000) / 1000);
    for (const i of p.idx) idx.push(i + off);
  }
  const { W, D, H, doorHalf, doorT, yFace, gap } = P;
  const hw = W / 2, hy = yFace - gap - doorT;
  return {
    format: 'cadcraft-library-item', format_version: 1,
    name: 'Generic apartment refrigerator, 24 in', kind: 'equipment', category: 'appliances/residential',
    description: 'Compact refrigerator for a small kitchen.', maker: '', model: '',
    ifc: { class: 'IfcFurnishingElement', predefined: 'NOTDEFINED' },
    plan: plan(),
    body: { type: 'mesh', positions: pos, indices: idx },
    clearances: [
      { name: 'door swing', x: -hw, y: hy - 2 * doorHalf, z: 0, w: W, d: 2 * doorHalf, h: 80 },
      { name: 'rear air space', x: -hw, y: 0, z: 0, w: W, d: 25.4, h: H },
      { name: 'side air space, left', x: -hw - 19, y: -P.D, z: 0, w: 19, d: P.D, h: H },
      { name: 'side air space, right', x: hw, y: -P.D, z: 0, w: 19, d: P.D, h: H },
    ],
    params: {
      width: W, depth: D, height: H,
      remarks: 'Generic representative geometry (top-freezer layout, left hinge, right-hand handles); not manufacturer-verified. Air-space clearances are typical figures; check the chosen unit\'s installation instructions.',
    },
    source_attrs: {},
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const it = item();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(it));
  const pi = process.argv.indexOf('--parts');
  if (pi > 0) fs.writeFileSync(process.argv[pi + 1], JSON.stringify(parts.map((p) => ({ name: p.name, color: p.color, pos: p.pos, idx: p.idx }))));
  const tri = parts.reduce((s, p) => s + p.idx.length / 3, 0);
  const vtx = parts.reduce((s, p) => s + p.pos.length / 3, 0);
  console.log('parts', parts.length, 'vertices', vtx, 'triangles', tri, 'bytes', fs.statSync(OUT).size);
}
