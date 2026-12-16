/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: no words here (object names are ids). */
/**
 * display.js — cc-nurbs-ui (0.8 round 3, model_PART_3; SU.747b mount): a patch set drawn with three.js, the same in every host. Curves
 * as lines from curve.tessellate, surfaces as meshes from surface.tessellate with the surface's OWN normals (never recomputed), the
 * control net on request, zebra stripes from analysis.zebraValue and curvature colours from analysis.maps — the numbers stay cc-nurbs'.
 * THREE is handed in (the host's own three.js), so this file imports nothing but its sibling library.
 *
 *   const d = new NurbsDisplay(THREE, N, parent, { scale })   parent = a THREE.Object3D in the host's scene; scale = host units per mm
 *     (ModelCraft: 0.001, its model is in metres; PartCraft: 1)
 *   d.draw(doc, { mode: 'shaded' | 'zebra' | 'curvature', cvs, comb, iso, picks: [{ id, sub }], tol, marks: [[x, y, z] mm] })   rebuilds what changed (per item, by identity)
 *     comb: a curvature comb on every shown curve and on the four edges of every shown surface (0.13 ORS4.37: teeth along the normal, scaled
 *     so the longest is a tenth of the item; d.combReport() gives the numbers); iso: n lines each way on every shown surface (0 = off)
 *   MW.349: net = { on: [surface ids], all, tol, focus } draws the control net of those surfaces (the whole untrimmed surface): dots, U and V lines in two
 *     shades, doubled points ringed, kinked rows in a warning colour, spare knots as dashed isocurves; focus = { id, kind: 'doubled'|'crease'|'knot', … } marks one fault
 *   d.netInfo → { id → { points, doubled, creases, spare } } what the last draw found
 *   d.view(eye)            zebra follows the eye (host units); cheap when the eye barely moved
 *   d.pick(raycaster) → { id, kind, sub } | null      sub = the nearest edge of a surface (u0|u1|v0|v1) or end of a curve (start|end)
 *   d.range() → { min, max } | null   the Gaussian curvature range shown (1/mm²), for the host's legend
 *   d.combReport() → { items, kMax, rMin } | null   what the comb shows: the largest curvature (1/mm) over every comb drawn and the radius it is (mm)
 *   d.setCloud(map, tol)   the deviation map of a scan fit as coloured points (map = Float32Array x, y, z, distance); null clears it
 *   d.dispose()
 */
const COL = { comb: 0xc2185b, iso: 0x2a7f62, curve: 0x1f5fa8, picked: 0xd17a22, surface: 0xb8c4cf, cvs: 0x8a5a9c, edge: 0xd17a22, netU: 0x2b6cb0, netV: 0xc05621, netDot: 0x1a202c, netWarn: 0xe53e3e, netCrease: 0xd69e2e, netSpare: 0x805ad5, netFocus: 0xd53f8c, axisU: 0xe53e3e, axisV: 0x2f855a, axisN: 0x2b6cb0 };   // MW.349: net lines in two shades, faults in their own colours

export class NurbsDisplay {
  constructor(THREE, N, parent, { scale = 1 } = {}) {
    this.T = THREE; this.N = N; this.scale = scale;
    this.group = new THREE.Group(); this.group.name = 'nurbs';
    parent.add(this.group);
    this.cache = new Map();   // item id → { geom (the item's curve/surface object), mode, obj }
    this.extra = new THREE.Group(); this.extra.name = 'nurbs-extra';
    this.group.add(this.extra);
    this.mode = 'shaded'; this.eye = null; this.kRange = null; this.doc = null;
  }
  mat(kind, color, opts = {}) {
    const T = this.T;
    if (kind === 'line') return new T.LineBasicMaterial({ color, ...opts });
    if (kind === 'points') return new T.PointsMaterial({ color, size: 5, sizeAttenuation: false, ...opts });
    return new T.MeshStandardMaterial({ color, side: T.DoubleSide, roughness: 0.45, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...opts });
  }
  disposeObj(o) { o.traverse?.((x) => { x.geometry?.dispose?.(); if (x.material) (Array.isArray(x.material) ? x.material : [x.material]).forEach((m) => m.dispose?.()); }); }
  line(points, color) {
    const T = this.T, s = this.scale, a = new Float32Array(points.length * 3);
    points.forEach((p, i) => { a[i * 3] = p[0] * s; a[i * 3 + 1] = p[1] * s; a[i * 3 + 2] = (p[2] || 0) * s; });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a, 3));
    return new T.Line(g, this.mat('line', color));
  }
  surfaceMesh(it, mode, tol) {
    const T = this.T, s = this.scale, N = this.N;
    const tess = it.trim ? N.trim.tessellate(it.surface, it.trim, { tol, curvature: mode === 'curvature' })   // 0.8 DC.54 S2: cut along the trim loops
      : mode === 'curvature' ? N.analysis.maps(it.surface, { tol }) : N.surface.tessellate(it.surface, { tol });
    const n = tess.positions.length / 3, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) { pos[i] = tess.positions[i] * s; nor[i] = tess.normals[i]; }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.BufferAttribute(nor, 3));   // the surface's own normals: kept
    g.setAttribute('uv', new T.BufferAttribute(Float32Array.from(tess.uvs), 2));
    g.setIndex(new T.BufferAttribute(tess.indices, 1));
    let material;
    if (mode === 'shaded') material = this.mat('mesh', COL.surface);
    else {
      const col = new Float32Array(n * 3);
      g.setAttribute('color', new T.BufferAttribute(col, 3));
      material = this.mat('mesh', 0xffffff, { vertexColors: true, roughness: 1, metalness: 0 });
      if (mode === 'curvature') g.userData.K = tess.K;
    }
    const m = new T.Mesh(g, material);
    m.userData.nurbs = { id: it.id, kind: 'surface' };
    m.userData.normals = tess.normals;
    return m;
  }
  /** Diverging colours for Gaussian curvature: blue (K < 0, saddle) · white (flat) · red (K > 0, dome), symmetric about zero. */
  paintCurvature() {
    let max = 0;
    for (const o of this.surfaces()) for (const k of o.geometry.userData.K || []) if (Number.isFinite(k)) max = Math.max(max, Math.abs(k));
    this.kRange = { min: -max, max };
    for (const o of this.surfaces()) {
      const K = o.geometry.userData.K, col = o.geometry.getAttribute('color');
      if (!K || !col) continue;
      for (let i = 0; i < K.length; i++) {
        const f = max > 0 && Number.isFinite(K[i]) ? Math.max(-1, Math.min(1, K[i] / max)) : 0;
        const r = f > 0 ? 1 : 1 + f, gch = 1 - Math.abs(f) * 0.85, b = f < 0 ? 1 : 1 - f;
        col.setXYZ(i, r, gch, b);
      }
      col.needsUpdate = true;
    }
  }
  paintZebra() {
    if (!this.eye) return;
    for (const o of this.surfaces()) {
      const col = o.geometry.getAttribute('color'), nrm = o.userData.normals, pos = o.geometry.getAttribute('position');
      if (!col || !nrm) continue;
      for (let i = 0; i < col.count; i++) {
        const n = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]];
        const d = [pos.getX(i) - this.eye[0], pos.getY(i) - this.eye[1], pos.getZ(i) - this.eye[2]], l = Math.hypot(d[0], d[1], d[2]) || 1;
        const z = this.N.analysis.zebraValue(n, [d[0] / l, d[1] / l, d[2] / l]) < 0.5 ? 0.08 : 0.96;
        col.setXYZ(i, z, z, z);
      }
      col.needsUpdate = true;
    }
  }
  surfaces() { const out = []; for (const c of this.cache.values()) if (c.obj?.isMesh) out.push(c.obj); return out; }
  draw(doc, { mode = 'shaded', cvs = false, net = null, poles = null, comb = false, iso = 0, picks = [], tol = 0.05, marks = [], sides = [], len = 0.1, dens = 64 } = {}) {
    this.doc = doc; this.mode = mode;
    const seen = new Set();
    for (const it of doc ? doc.items : []) {
      seen.add(it.id);
      const geom = it[it.kind], c = this.cache.get(it.id);
      const want = it.kind === 'surface' ? mode : 'line';
      if (c && c.geom === geom && c.trim === it.trim && c.mode === want && c.hidden === !!it.hidden) continue;
      if (c) { this.group.remove(c.obj); this.disposeObj(c.obj); }
      let obj;
      if (it.kind === 'curve') { obj = this.line(this.N.curve.tessellate(geom, { tol }).points, COL.curve); obj.userData.nurbs = { id: it.id, kind: 'curve' }; }
      else obj = this.surfaceMesh(it, mode, tol);
      obj.visible = !it.hidden;
      this.group.add(obj);
      this.cache.set(it.id, { geom, trim: it.trim, mode: want, obj, hidden: !!it.hidden });
    }
    for (const [id, c] of [...this.cache]) if (!seen.has(id)) { this.group.remove(c.obj); this.disposeObj(c.obj); this.cache.delete(id); }
    // what is picked, and the control nets: small, rebuilt every time
    for (const o of [...this.extra.children]) { this.extra.remove(o); this.disposeObj(o); }
    const picked = new Set(picks.filter((p) => !p.sub).map((p) => p.id));
    for (const [id, c] of this.cache) if (c.obj.isLine) c.obj.material.color.setHex(picked.has(id) ? COL.picked : COL.curve);
    for (const p of picks) {
      if (!p.sub || !doc) continue;
      try {
        const g = this.N.tools.pick(doc, p.id + '.' + p.sub);
        if (Array.isArray(g)) { const m = new this.T.Points(new this.T.BufferGeometry().setAttribute('position', new this.T.BufferAttribute(Float32Array.from(g.map((v) => v * this.scale)), 3)), this.mat('points', COL.edge, { size: 9 })); this.extra.add(m); }
        else this.extra.add(this.line(this.N.curve.tessellate(g, { tol }).points, COL.edge));
      } catch { /* an item that went away */ }
    }
    // MW.413: the fillet's radius points, drawn on the edge (mm)
    if (marks && marks.length) this.extra.add(new this.T.Points(new this.T.BufferGeometry().setAttribute('position', new this.T.BufferAttribute(Float32Array.from(marks.flat().map((v) => v * this.scale)), 3)), this.mat('points', COL.picked, { size: 11 })));
    // MW.545: the face a focused fillet number belongs to: a tint over it and the number drawn on it
    for (const sd of sides || []) {
      const c = this.cache.get(sd.id);
      if (c && sd.curve && c.obj.isLine) {   // MW.348: a curve, drawn over itself in the pick colour (Patch: the edge of the focused box)
        const hl = new this.T.Line(c.obj.geometry, this.mat('line', COL.picked)); hl.userData.nurbsSide = sd.id; hl.renderOrder = 5;
        this.extra.add(hl); this.extra.add(new this.T.Points(c.obj.geometry, this.mat('points', COL.picked, { size: 6 }))); continue;
      }
      if (!c || !c.obj.isMesh) continue;
      const T = this.T, ov = new T.Mesh(c.obj.geometry.clone(), new T.MeshBasicMaterial({ color: COL.picked, transparent: true, opacity: 0.45, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      ov.userData.nurbsSide = sd.id;
      this.extra.add(ov);
      try {
        const bb = new T.Box3().setFromBufferAttribute(c.obj.geometry.getAttribute('position')), ctr = bb.getCenter(new T.Vector3());
        const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
        const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, 128, 64); cx.strokeStyle = '#d17a22'; cx.lineWidth = 4; cx.strokeRect(2, 2, 124, 60);
        cx.fillStyle = '#222'; cx.font = 'bold 34px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(sd.text, 64, 34);
        const sp = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(cv), depthTest: false, sizeAttenuation: false }));
        sp.scale.set(0.12, 0.06, 1); sp.position.copy(ctr); sp.userData.nurbsSideLabel = sd.id;
        this.extra.add(sp);
      } catch { /* no canvas here (a headless run): the tint alone */ }
    }
    if (cvs && doc) for (const it of doc.items) {
      if (it.hidden) continue;
      if (it.kind === 'curve') this.extra.add(this.line(it.curve.cvs, COL.cvs));
      else {
        const net = it.surface.cvs;
        for (const row of net) this.extra.add(this.line(row, COL.cvs));
        for (let j = 0; j < net[0].length; j++) this.extra.add(this.line(net.map((r) => r[j]), COL.cvs));
      }
    }
    if (net && doc) this.drawNet(doc, net);
    this.netIds = new Set((doc ? doc.items : []).filter((i) => i.kind === 'surface' && !i.hidden && (cvs || (net && (net.all || (net.on || []).includes(i.id))))).map((i) => i.id));   // MW.772: whose points can be picked
    this.handle = null;
    if (poles && doc) this.drawPoles(doc, poles);
    this.combInfo = null;
    if (doc && (comb || iso > 0)) this.drawChecks(doc, { comb, iso: Math.max(0, Math.min(64, Math.round(iso))), tol, len, dens });
    if (mode === 'curvature') this.paintCurvature(); else this.kRange = null;
    if (mode === 'zebra') this.paintZebra();
  }
  /** 0.14 MW.349: the control net of the chosen surfaces (and what the check finds in it), into `extra`; rebuilt with every draw. */
  drawNet(doc, net) {
    const T = this.T, s = this.scale, N = this.N, tol = net.tol > 0 ? net.tol : 0.001;
    this.netInfo = {};
    this.netCache = this.netCache || new Map();
    const ids = new Set(net.all ? doc.items.filter((i) => i.kind === 'surface').map((i) => i.id) : (net.on || []));
    let ring = null;
    try {
      const cv = document.createElement('canvas'); cv.width = cv.height = 32;
      const cx = cv.getContext('2d'); cx.strokeStyle = '#fff'; cx.lineWidth = 4; cx.beginPath(); cx.arc(16, 16, 12, 0, 2 * Math.PI); cx.stroke();
      ring = new T.CanvasTexture(cv);
    } catch { /* headless: square marks */ }
    const marks = (pts, color, size) => {
      if (!pts.length) return;
      const g = new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(Float32Array.from(pts.flat().map((v) => (v || 0) * s)), 3));
      const m = this.mat('points', color, { size, depthTest: false, ...(ring ? { map: ring, transparent: true, alphaTest: 0.2 } : {}) });
      const o = new T.Points(g, m); o.renderOrder = 7; this.extra.add(o);
    };
    const over = (o, order) => { o.material.depthTest = false; o.renderOrder = order; this.extra.add(o); return o; };
    for (const it of doc.items) {
      if (it.kind !== 'surface' || it.hidden || !ids.has(it.id)) continue;
      const sf = it.surface, cvs = sf.cvs;
      let c = this.netCache.get(it.id);
      if (!c || c.geom !== sf || c.tol !== tol) { c = { geom: sf, tol, r: N.analysis.checkNet(sf, { tol }) }; this.netCache.set(it.id, c); }
      const r = c.r;
      for (let j = 0; j < cvs[0].length; j++) over(this.line(cvs.map((row) => row[j]), COL.netU), 4);   // along u (one line for each column j)
      for (let i = 0; i < cvs.length; i++) over(this.line(cvs[i], COL.netV), 4);   // along v (one line for each row i)
      const dots = new T.Points(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(Float32Array.from(cvs.flat().flat().map((v) => v * s)), 3)), this.mat('points', COL.netDot, { size: 4 }));
      over(dots, 5);
      marks(r.doubled.map((d) => cvs[d.a.i][d.a.j]), COL.netWarn, 16);
      for (const k of r.creases) over(this.line(k.dir === 'u' ? cvs[k.index] : cvs.map((row) => row[k.index]), COL.netCrease), 6);
      for (const k of r.spareKnots) {
        const pts = N.curve.tessellate(N.surface.isoCurve(sf, k.dir === 'u' ? 'u' : 'v', k.knot), { tol: 0.05 }).points;
        const l = this.line(pts, COL.netSpare); l.material = new T.LineDashedMaterial({ color: COL.netSpare, dashSize: 3 * s, gapSize: 2 * s, depthTest: false }); l.computeLineDistances(); l.renderOrder = 6; this.extra.add(l);
      }
      const f = net.focus;
      if (f && f.id === it.id) {
        if (f.kind === 'doubled') marks([cvs[f.a.i][f.a.j], cvs[f.b.i][f.b.j]], COL.netFocus, 22);
        else if (f.kind === 'crease') marks((f.dir === 'u' ? cvs[f.index] : cvs.map((row) => row[f.index])), COL.netFocus, 14);
        else if (f.kind === 'knot') over(this.line(N.curve.tessellate(N.surface.isoCurve(sf, f.dir === 'u' ? 'u' : 'v', f.knot), { tol: 0.05 }).points, COL.netFocus), 8);
      }
      this.netInfo[it.id] = { points: cvs.length * cvs[0].length, doubled: r.doubled.length, creases: r.creases.length, spare: r.spareKnots.length };
    }
  }
  /** 0.13 ORS4.37: the curvature comb and the isocurves, into `extra` (rebuilt with every draw: a few hundred segments). */
  drawChecks(doc, { comb, iso, tol, len = 0.1, dens = 64 }) {
    const N = this.N, T = this.T, s = this.scale;
    const segs = (list, color, opacity = 1) => {   // list of [p, q] pairs (mm) as one LineSegments
      if (!list.length) return;
      const a = new Float32Array(list.length * 6);
      list.forEach(([p, q], i) => { for (let k = 0; k < 3; k++) { a[i * 6 + k] = (p[k] || 0) * s; a[i * 6 + 3 + k] = (q[k] || 0) * s; } });
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a, 3));
      const o = new T.LineSegments(g, this.mat('line', color, opacity < 1 ? { transparent: true, opacity } : {}));
      this.extra.add(o); return o;
    };
    const teethOf = (c, samples = Math.max(8, Math.min(256, Math.round(dens) || 64))) => {
      const r = N.analysis.comb(c, { samples, scale: 1 });
      let len = 0;   // the length of the polyline through the sampled points
      for (let i = 0; i + 1 < r.teeth.length; i++) { const a = r.teeth[i].p, b = r.teeth[i + 1].p; len += Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0)); }
      return { r, len };
    };
    const combs = [];
    if (comb) {
      for (const it of doc.items) {
        if (it.hidden) continue;
        if (it.kind === 'curve') combs.push({ id: it.id, c: it.curve });
        else for (const e of N.surface.EDGES) combs.push({ id: it.id + '.' + e, c: N.surface.edgeCurve(it.surface, e) });
      }
      // one scale for every comb of an item set: the longest tooth = a tenth of the biggest item, so teeth compare between curves
      let kMax = 0, size = 0;
      const made = combs.map((x) => { const t = teethOf(x.c); kMax = Math.max(kMax, t.r.max); size = Math.max(size, t.len); return { ...x, ...t }; });
      const scale = kMax > 0 ? ((Number.isFinite(len) && len > 0 ? len : 0.1) * size) / kMax : 0;   // 0.14 MW.535: len = the longest tooth as a share of the biggest item (0.1 is the old fixed tenth)
      const teeth = [], env = [];
      for (const m of made) {
        // q of the library is p minus one unit of curvature along the normal; here it is scaled so every tooth is k x scale long
        const pts = m.r.teeth.map((t) => ({ p: t.p, q: [0, 1, 2].map((k) => t.p[k] + ((t.q[k] || 0) - t.p[k]) * scale) }));
        for (const t of pts) teeth.push([t.p, t.q]);
        for (let i = 0; i + 1 < pts.length; i++) env.push([pts[i].q, pts[i + 1].q]);
      }
      segs(teeth, COL.comb, 0.8); segs(env, COL.comb);
      this.combInfo = { items: made.length, kMax, rMin: kMax > 0 ? 1 / kMax : Infinity, scale };
    }
    if (iso > 0) {
      for (const it of doc.items) {
        if (it.hidden || it.kind !== 'surface') continue;
        const L = N.analysis.isoLines(it.surface, { u: iso, v: iso }), list = [];
        for (const c of [...L.u, ...L.v]) { const pts = N.curve.tessellate(c, { tol }).points; for (let i = 0; i + 1 < pts.length; i++) list.push([pts[i], pts[i + 1]]); }
        segs(list, COL.iso, 0.9);
      }
    }
  }
  combReport() { return this.combInfo || null; }
  // ---- MW.772: picked control points and the three-arrow handle. `project(p mm)` → [x, y] in view pixels, or null behind the eye.
  drawPoles(doc, poles) {
    const T = this.T, s = this.scale, it = this.N.doc.item(doc, poles.id);
    if (!it || !this.netIds.has(it.id)) return;
    const pts = poles.list.map(([i, j]) => it.surface.cvs[i][j]);
    const dots = new T.Points(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(Float32Array.from(pts.flat().map((v) => v * s)), 3)), this.mat('points', COL.picked, { size: 11, depthTest: false }));
    dots.renderOrder = 19; this.extra.add(dots);
    let frame;
    try { frame = this.N.tools.poleFrame(it.surface, poles.list); } catch { return; }
    const group = new T.Group(); group.name = 'nurbs-handle';
    for (const k of ['u', 'v', 'n']) {
      const d = frame[k];
      if (!d) continue;
      const dir = new T.Vector3(d[0], d[1], d[2]), color = COL['axis' + k.toUpperCase()];
      const shaft = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(), dir.clone().multiplyScalar(0.8)]), this.mat('line', color, { depthTest: false }));
      const head = new T.Mesh(new T.ConeGeometry(0.07, 0.22, 16), new T.MeshBasicMaterial({ color, depthTest: false, transparent: true }));
      head.position.copy(dir).multiplyScalar(0.89); head.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir);
      shaft.renderOrder = head.renderOrder = 20;
      group.add(shaft, head);
    }
    group.position.set(...frame.origin.map((v) => v * s));
    this.handle = { id: it.id, frame, group, len: 1 };
    this.extra.add(group);
  }
  /** Keep the handle the same size on screen (70 px). */
  fitHandle(project) {
    const H = this.handle, a = H && project(H.frame.origin);
    if (!a) return;
    let px = 0;   // pixels for one millimetre at the handle, the largest over the three axes
    for (let k = 0; k < 3; k++) { const q = H.frame.origin.slice(); q[k] += 0.01; const b = project(q); if (b) px = Math.max(px, Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.01); }
    if (!(px > 0)) return;
    H.len = 70 / px;
    H.group.scale.setScalar(H.len * this.scale);
  }
  /** The control point of a shown net within 9 px of the pointer → { id, i, j } | null. */
  poleAt(x, y, project) {
    let best = null, d = 9;
    for (const it of this.doc ? this.doc.items : []) {
      if (!this.netIds?.has(it.id)) continue;
      it.surface.cvs.forEach((row, i) => row.forEach((p, j) => { const q = project(p); if (!q) return; const k = Math.hypot(q[0] - x, q[1] - y); if (k < d) { d = k; best = { id: it.id, i, j }; } }));
    }
    return best;
  }
  /** The arrow of the handle under the pointer: { axis: 'u' | 'v' | 'n', perMm: [x, y] its pixels for one millimetre } | null. */
  axisAt(x, y, project) {
    const H = this.handle;
    if (!H) return null;
    const o = H.frame.origin, a = project(o);
    let best = null, d = 8;
    for (const k of ['u', 'v', 'n']) {
      const dir = H.frame[k], b = dir && a && project(o.map((v, c) => v + dir[c] * H.len));
      if (!b) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      if (l2 < 64) continue;   // pointing at the eye: nothing to drag along
      const t = Math.max(0.3, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l2));   // from 30 %: the point itself stays clickable
      const e = Math.hypot(a[0] + t * dx - x, a[1] + t * dy - y);
      if (e < d) { d = e; best = { axis: k, perMm: [dx / H.len, dy / H.len] }; }
    }
    return best;
  }
  view(eye) {
    if (this.mode !== 'zebra' || !eye) { this.eye = eye ? eye.slice() : null; return false; }
    if (this.eye && Math.hypot(eye[0] - this.eye[0], eye[1] - this.eye[1], eye[2] - this.eye[2]) < 1e-3 * (Math.hypot(...eye) || 1)) return false;
    this.eye = eye.slice(); this.paintZebra();
    return true;
  }
  range() { return this.kRange; }
  /** The scan's deviation map (0.9 round 2): the measured points of a scan fit as a point cloud, blue on the face, green halfway to the tolerance, red at the tolerance or more.
   *  map = Float32Array of x, y, z (mm), distance (mm) per point; null or empty removes it. */
  setCloud(map, tol) {
    if (this.cloud) { this.group.remove(this.cloud); this.disposeObj(this.cloud); this.cloud = null; }
    if (!map || map.length < 4) return 0;
    const T = this.T, s = this.scale, n = Math.floor(map.length / 4), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), t = tol > 0 ? tol : 0.1;
    for (let i = 0; i < n; i++) {
      pos[i * 3] = map[i * 4] * s; pos[i * 3 + 1] = map[i * 4 + 1] * s; pos[i * 3 + 2] = map[i * 4 + 2] * s;
      const f = Math.max(0, Math.min(1, map[i * 4 + 3] / t));
      const [r, g, b] = f < 0.5 ? [0.1 + 0.8 * f, 0.35 + 0.9 * f, 1 - 1.6 * f] : [0.5 + 1.0 * (f - 0.5) * 1, 0.8 - 1.4 * (f - 0.5), 0.2 - 0.2 * (f - 0.5)];
      col[i * 3] = Math.min(1, r); col[i * 3 + 1] = Math.max(0, Math.min(1, g)); col[i * 3 + 2] = Math.max(0, Math.min(1, b));
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3));
    this.cloud = new T.Points(g, new T.PointsMaterial({ size: 4, sizeAttenuation: false, vertexColors: true }));
    this.cloud.name = 'nurbs-deviation-map'; this.cloud.userData.nurbsCloud = n;
    this.group.add(this.cloud);
    return n;
  }
  /** The item under a THREE.Raycaster: curves by their lines, surfaces by their faces; sub = the nearest edge or end. */
  pick(raycaster) {
    const objs = [...this.cache.values()].map((c) => c.obj).filter((o) => o.visible);
    const hits = raycaster.intersectObjects(objs, false);
    const h = hits[0];
    if (!h) return null;
    const ref = { ...h.object.userData.nurbs };
    const it = this.doc && this.N.doc.item(this.doc, ref.id);
    if (!it) return null;
    if (it.kind === 'surface' && h.uv) {
      const [ua, ub] = this.N.surface.domainU(it.surface), [va, vb] = this.N.surface.domainV(it.surface);
      const fu = (h.uv.x - ua) / ((ub - ua) || 1), fv = (h.uv.y - va) / ((vb - va) || 1);
      const d = { u0: fu, u1: 1 - fu, v0: fv, v1: 1 - fv };
      ref.sub = Object.keys(d).reduce((a, b) => (d[a] <= d[b] ? a : b));
    } else if (it.kind === 'curve') {
      const s = this.scale, cv = it.curve.cvs, p0 = cv[0], p1 = cv[cv.length - 1], q = h.point;
      const dist = (p) => Math.hypot(p[0] * s - q.x, p[1] * s - q.y, (p[2] || 0) * s - q.z);
      ref.sub = dist(p0) <= dist(p1) ? 'start' : 'end';
    }
    return ref;
  }
  dispose() { this.setCloud(null); for (const c of this.cache.values()) this.disposeObj(c.obj); this.cache.clear(); this.disposeObj(this.extra); this.group.parent?.remove(this.group); }
}

/**
 * MW.772: a press in the view, before the host's own picking. An arrow of the handle starts a drag along it (one Undo step on
 * release); a control point of a shown net is picked (Shift adds). → true when the press was taken.
 *   o = { session, display, project(p mm) → [x, y] | null, at(ev) → [x, y] in the same pixels, hold(on) (stop the view turning),
 *         preview(doc | null) (draw this patch set for now), moved(result), label }
 */
export function polePress(ev, o) {
  const { session: S, display: d } = o;
  const [x, y] = o.at(ev), hit = d.axisAt(x, y, o.project);
  if (!hit) {
    const p = d.poleAt(x, y, o.project);
    if (!p) return false;
    ev.stopPropagation(); ev.preventDefault();
    S.pickPole(p.id, p.i, p.j, ev.shiftKey);
    return true;
  }
  ev.stopPropagation(); ev.preventDefault();
  o.hold(true);
  let dist = 0, frame = 0;
  const [mx, my] = hit.perMm, l2 = mx * mx + my * my;
  const move = (e) => {
    const [cx, cy] = o.at(e);
    dist = Math.round(((cx - x) * mx + (cy - y) * my) / l2 * 1e3) / 1e3;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; const r = S.tryMovePoles(hit.axis, dist); if (!r.error) o.preview(r.doc); });
  };
  const up = (e) => {
    window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true);
    if (frame) cancelAnimationFrame(frame);
    o.hold(false);
    if (e.type === 'pointercancel' || !dist) { o.preview(null); return; }
    const r = S.movePoles(hit.axis, dist, o.label);
    if (!r.ok) o.preview(null);
    o.moved(r.ok ? { report: r.report } : { error: r.error });
  };
  window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  return true;
}
