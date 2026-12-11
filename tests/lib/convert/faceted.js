/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: STEP and B-rep file content. */
/**
 * faceted.js — a model of flat faces (ModelCraft's) as exact STEP (AP214, millimeters) and as OpenCASCADE's text B-rep, for the engine's
 * writers (write-out.js) and the FreeCAD document (fcstd-out.js). Corners closer than WELD are one; faces that share edges are one shell;
 * a shell whose every edge has two faces is a solid (a closed shell inside it, facing inward, is its cavity), else a surface. Written from
 * the published ISO 10303-21 / -42 schemas and the published "BRep Format" description. DOM-free.
 *
 *   const shells = shellsOf([{ name, faces: [{ loops: [[[x, y, z], …], …holes] }] }])    // loops[0] counter-clockwise seen from outside
 *   facetedStep(shells, { name }) → text · facetedBreps(shells) → [{ name, brep, solid }]
 */
const WELD = 1e-5, FLAT = 1e-4;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a); return [a[0] / l, a[1] / l, a[2] / l]; };
/** Twice the area, along the normal (Newell). */
const newell = (ps) => { const n = [0, 0, 0], o = ps[0]; for (let i = 1; i + 1 < ps.length; i++) { const c = cross(sub(ps[i], o), sub(ps[i + 1], o)); n[0] += c[0]; n[1] += c[1]; n[2] += c[2]; } return n; };

export function shellsOf(bodies) {
  const out = [];
  for (const body of bodies) {
    const verts = [], at = new Map();
    const vertex = (p) => {
      const q = p.map((v) => Math.round(v / WELD));
      const k = q.join(',');
      let i = at.get(k);
      if (i === undefined) { i = verts.length; verts.push(p); at.set(k, i); }
      return i;
    };
    const faces = [];
    const add = (loops) => {
      const ids = loops.map((l) => l.map(vertex).filter((v, i, a) => v !== a[(i + 1) % a.length])).filter((l) => l.length >= 3);
      if (!ids.length) return;
      const pts = ids.map((l) => l.map((i) => verts[i]));
      const nn = newell(pts[0]);
      if (!(len(nn) > 1e-9)) return;
      const n = unit(nn), o = pts[0][0];
      if (pts.some((l) => l.some((p) => Math.abs(dot(sub(p, o), n)) > FLAT))) {   // not flat: triangles (holes of such a face are not kept apart)
        if (ids.length > 1) throw new Error('face_not_flat');
        for (let i = 1; i + 1 < ids[0].length; i++) add([[pts[0][0], pts[0][i], pts[0][i + 1]]]);
        return;
      }
      for (let h = 1; h < ids.length; h++) if (dot(newell(pts[h]), n) > 0) ids[h].reverse();
      faces.push({ loops: ids, n });
    };
    for (const f of body.faces) add(f.loops);
    // faces joined over shared edges
    const parent = faces.map((_, i) => i);
    const root = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    const uses = new Map();
    faces.forEach((f, i) => {
      for (const l of f.loops) {
        for (let k = 0; k < l.length; k++) {
          const a = l[k], b = l[(k + 1) % l.length], key = a < b ? a + ':' + b : b + ':' + a;
          let u = uses.get(key);
          if (!u) uses.set(key, u = { first: i, n: 0, way: 0 });
          else parent[root(i)] = root(u.first);
          u.n++;
          u.way += a < b ? 1 : -1;
        }
      }
    });
    const open = new Set();
    for (const u of uses.values()) if (u.n !== 2 || u.way !== 0) open.add(root(u.first));
    const groups = new Map();
    faces.forEach((f, i) => { const r = root(i); (groups.get(r) || groups.set(r, []).get(r)).push(f); });
    const parts = [...groups].map(([r, list]) => {
      let vol = 0;
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const f of list) {
        for (const l of f.loops) {
          const ps = l.map((i) => verts[i]);
          for (let k = 1; k + 1 < ps.length; k++) vol += dot(ps[0], cross(ps[k], ps[k + 1])) / 6;
          for (const p of ps) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], p[c]); hi[c] = Math.max(hi[c], p[c]); }
        }
      }
      return { faces: list, solid: !open.has(r) && list.length >= 4, vol, lo, hi, voids: [] };
    });
    const flip = (p) => { for (const f of p.faces) { for (const l of f.loops) l.reverse(); f.n = f.n.map((v) => -v); } p.vol = -p.vol; };
    const inside = (a, b) => a.lo.every((v, c) => v > b.lo[c] && a.hi[c] < b.hi[c]);
    const keep = parts.filter((p) => !(p.solid && p.vol < 0 && parts.some((q) => q !== p && q.solid && q.vol > 0 && inside(p, q))));
    for (const p of parts) if (!keep.includes(p)) keep.filter((q) => q.solid && q.vol > 0 && inside(p, q)).sort((a, b) => a.vol - b.vol)[0].voids.push(p.faces);
    for (const p of keep) if (p.solid && p.vol < 0) flip(p);
    keep.forEach((p, i) => out.push({ name: keep.length > 1 ? `${body.name} ${i + 1}` : body.name, solid: p.solid, faces: p.faces, voids: p.voids, verts }));
  }
  return out;
}

const real = (v) => { if (!Number.isFinite(v)) throw new Error('number'); let s = String(+v.toPrecision(15)); if (!s.includes('.')) s = s.includes('e') ? s.replace('e', '.e') : s + '.'; return s.replace('e', 'E'); };
const str = (s) => "'" + String(s).replace(/[\\]/g, '/').replace(/'/g, "''").replace(/[^\x20-\x7e]/g, '_').slice(0, 120) + "'";

export function facetedStep(shells, { name = 'model', date = new Date() } = {}) {
  const lines = [];
  const L = (s) => { lines.push(`#${lines.length + 1}=${s};`); return '#' + lines.length; };
  const point = (p) => L(`CARTESIAN_POINT('',(${p.map(real).join(',')}))`);
  const dir = (d) => L(`DIRECTION('',(${d.map(real).join(',')}))`);
  const app = L("APPLICATION_CONTEXT('automotive design')");
  L(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const pc = L(`PRODUCT_CONTEXT('',${app},'mechanical')`);
  const pdc = L(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  const mm = L('(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))');
  const rad = L('(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))');
  const sr = L('(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())');
  const unc = L(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-5),${mm},'distance_accuracy_value','')`);
  const ctx = L(`(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${unc})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr})) REPRESENTATION_CONTEXT('',''))`);
  const world = L(`AXIS2_PLACEMENT_3D('',${point([0, 0, 0])},${dir([0, 0, 1])},${dir([1, 0, 0])})`);
  // one part: every solid and surface is a body of it (the one-part formats hold no assembly)
  const items = [];
  shells.forEach((shell, si) => {
    const { verts } = shell, vp = new Map(), edges = new Map();
    const vertex = (i) => { if (!vp.has(i)) { const p = point(verts[i]); vp.set(i, { p, v: L(`VERTEX_POINT('',${p})`) }); } return vp.get(i); };
    const oriented = (a, b) => {
      const k = a < b ? a + ':' + b : b + ':' + a;
      let e = edges.get(k);
      if (!e) {
        const A = vertex(a), B = vertex(b);
        const line = L(`LINE('',${A.p},${L(`VECTOR('',${dir(unit(sub(verts[b], verts[a])))},1.)`)})`);
        edges.set(k, e = { from: a, id: L(`EDGE_CURVE('',${A.v},${B.v},${line},.T.)`) });
      }
      return L(`ORIENTED_EDGE('',*,*,${e.id},${e.from === a ? '.T.' : '.F.'})`);
    };
    const face = (f) => {
      const bounds = f.loops.map((l, j) => L(`${j ? 'FACE_BOUND' : 'FACE_OUTER_BOUND'}('',${L(`EDGE_LOOP('',(${l.map((a, i) => oriented(a, l[(i + 1) % l.length])).join(',')}))`)},.T.)`));
      const x = unit(sub(verts[f.loops[0][1]], verts[f.loops[0][0]]));
      const plane = L(`PLANE('',${L(`AXIS2_PLACEMENT_3D('',${vertex(f.loops[0][0]).p},${dir(f.n)},${dir(x)})`)})`);
      return L(`ADVANCED_FACE('',(${bounds.join(',')}),${plane},.T.)`);
    };
    if (shell.solid) {
      const closed = (list) => L(`CLOSED_SHELL('',(${list.map(face).join(',')}))`);
      const outer = closed(shell.faces);
      const voids = shell.voids.map((v) => L(`ORIENTED_CLOSED_SHELL('',*,${closed(v)},.T.)`));
      const label = str(shell.name || 'body ' + (si + 1));
      items.push(voids.length ? L(`BREP_WITH_VOIDS(${label},${outer},(${voids.join(',')}))`) : L(`MANIFOLD_SOLID_BREP(${label},${outer})`));
    } else {
      const sheet = L(`OPEN_SHELL('',(${shell.faces.map(face).join(',')}))`);
      items.push(L(`SHELL_BASED_SURFACE_MODEL('',(${sheet}))`));
    }
  });
  const product = L(`PRODUCT(${str(name)},${str(name)},'',(${pc}))`);
  const pdf = L(`PRODUCT_DEFINITION_FORMATION('','',${product})`);
  const pd = L(`PRODUCT_DEFINITION('design','',${pdf},${pdc})`);
  const pds = L(`PRODUCT_DEFINITION_SHAPE('','',${pd})`);
  const kind = shells.every((x) => x.solid) ? 'ADVANCED_BREP_SHAPE_REPRESENTATION' : shells.some((x) => x.solid) ? 'SHAPE_REPRESENTATION' : 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION';
  const rep = L(`${kind}('',(${[world, ...items].join(',')}),${ctx})`);
  L(`SHAPE_DEFINITION_REPRESENTATION(${pds},${rep})`);
  return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('flat faces'),'2;1');",
    `FILE_NAME(${str(name + '.step')},'${date.toISOString().slice(0, 19)}',(''),(''),'CadCraft','CadCraft','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));", 'ENDSEC;', 'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
}

/** One "CASCADE Topology V1" text per shell: lines and planes, each shape written after the shapes it is made of and named from the end. */
export function facetedBreps(shells) {
  return shells.map((shell) => {
    const { verts } = shell, curves = [], planes = [], shapes = [];
    const push = (type, flags, body, kids) => { shapes.push({ type, flags, body, kids }); return shapes.length - 1; };
    const vs = new Map(), es = new Map();
    const vertex = (i) => { if (!vs.has(i)) vs.set(i, push('Ve', '0101101', `1e-07\n${verts[i].join(' ')}\n0 0\n`, [])); return vs.get(i); };
    const edge = (a, b) => {
      const k = a < b ? a + ':' + b : b + ':' + a;
      let e = es.get(k);
      if (!e) {
        const d = sub(verts[b], verts[a]), l = len(d), va = vertex(a), vb = vertex(b);
        curves.push(`1 ${verts[a].join(' ')} ${unit(d).join(' ')}`);
        es.set(k, e = { from: a, id: push('Ed', '0101000', ` 1e-07 1 1 0\n1  ${curves.length} 0 0 ${l}\n0\n`, [['+', va], ['-', vb]]) });
      }
      return [e.from === a ? '+' : '-', e.id];
    };
    const face = (f) => {
      const wires = f.loops.map((l) => ['+', push('Wi', '0101100', '', l.map((a, i) => edge(a, l[(i + 1) % l.length])))]);
      const x = unit(sub(verts[f.loops[0][1]], verts[f.loops[0][0]]));
      planes.push(`1 ${verts[f.loops[0][0]].join(' ')} ${f.n.join(' ')} ${x.join(' ')} ${cross(f.n, x).join(' ')}`);
      return ['+', push('Fa', '0111000', `0  1e-07 ${planes.length} 0\n`, wires)];
    };
    const shellOf = (faces, closed) => push('Sh', closed ? '0101100' : '0101000', '', faces.map(face));
    let top;
    if (shell.solid) top = push('So', '1100000', '', [['+', shellOf(shell.faces, true)], ...shell.voids.map((v) => ['+', shellOf(v, true)])]);
    else top = shellOf(shell.faces, false);
    const n = shapes.length, ref = ([sign, i]) => `${sign}${n - i} 0`;
    const brep = ['DBRep_DrawableShape', '', 'CASCADE Topology V1, (c) Matra-Datavision', 'Locations 0', 'Curve2ds 0', `Curves ${curves.length}`, ...curves,
      'Polygon3D 0', 'PolygonOnTriangulations 0', `Surfaces ${planes.length}`, ...planes, 'Triangulations 0', '', `TShapes ${n}`,
      ...shapes.map((s) => `${s.type}\n${s.body}\n${s.flags}\n${s.kids.map(ref).join(' ')}${s.kids.length ? ' ' : ''}*`), '', ref(['+', top]), ''].join('\n');
    return { name: shell.name, solid: shell.solid, brep };
  });
}
