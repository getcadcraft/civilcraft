#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * archicad.mjs — 0.4 N.3: Archicad's IFC exports open well on cc-ifc. For each Archicad export in the corpus
 * (/var/www/CADCRAFT/testfiles/ifc-corpus/archicad: IFC2X3 from Archicad 18, 22, 25; IFC4 from Archicad 20 — outside git)
 * it checks, through the same API the apps call:
 *   - every element with a body is drawn (or noted: wholly inside its own openings);
 *   - zones: every IfcSpace is drawn (StreamAllMeshesWithTypes) as a closed solid, and each IfcZone lists its spaces
 *     (IfcRelAssignsToGroup → api.properties.getGroups);
 *   - composite and profiled walls: building element parts are drawn and hang under their wall in the spatial tree;
 *     layered walls (IfcMaterialLayerSetUsage) are drawn;
 *   - element assemblies (stairs, railings, roofs, curtain walls): their parts are drawn and listed under them;
 *   - doors and windows in openings (IfcRelFillsElement): each filling sits in its opening (their boxes overlap);
 *   - Archicad property sets (ArchiCADProperties, AC_Pset_…) read with their values; classifications read
 *     (api.properties.getClassifications).
 *
 *   node tools/ifc-test/archicad.mjs [--verbose] [dir|file …]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const W = await import(path.join(ROOT, 'lib/ifc/api.js'));
const { default: Manifold } = await import(path.join(ROOT, 'public_html/assets/vendor/manifold-3d/current/manifold.js'));
const verbose = process.argv.includes('--verbose');
const targets = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const DIR = '/var/www/CADCRAFT/testfiles/ifc-corpus/archicad';
const files = (targets.length ? targets : [DIR]).flatMap((t) => (fs.existsSync(t) && fs.statSync(t).isDirectory() ? fs.readdirSync(t).filter((n) => /\.ifc$/i.test(n)).sort().map((n) => path.join(t, n)) : [t])).filter((f) => fs.existsSync(f));
if (!files.length) { console.log('skipped: no Archicad exports at ' + DIR + ' (they are outside git)'); process.exit(0); }

let pass = 0, fail = 0;
const ok = (c, label, detail = '') => { if (c) { pass++; if (verbose) console.log('  ok   ' + label); } else { fail++; console.log('  FAIL ' + label + (detail ? '  (' + detail + ')' : '')); } };

const M = await Manifold(); M.setup();
const api = new W.IfcAPI(); await api.Init({ manifold: M });

for (const file of files) {
  const name = path.basename(file);
  const t0 = performance.now();
  const mid = api.OpenModel(new Uint8Array(fs.readFileSync(file)), { COORDINATE_TO_ORIGIN: true });
  const f = api.file(mid), geo = api.geometry(mid), g = geo.g;
  const app = String(f.header.name?.[5] || f.header.name?.[4] || '');
  console.log('== ' + name + ' (' + f.schemaName + ', ' + (app.match(/ARCHICAD[^ ]*\s*[\d.]+/i) || [app.slice(0, 40)])[0] + ')');
  const ids = (t) => f.ofType(t, true);
  const boxOf = new Map();
  const streamed = new Set();
  api.StreamAllMeshes(mid, (m) => {
    streamed.add(m.expressID);
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < m.geometries.size(); i++) {
      const pg = m.geometries.get(i), gm = api.GetGeometry(mid, pg.geometryExpressID), v = gm.GetVertexData(), t = pg.flatTransformation;
      for (let k = 0; k < v.length; k += 6) for (let r = 0; r < 3; r++) { const x = t[r] * v[k] + t[4 + r] * v[k + 1] + t[8 + r] * v[k + 2] + t[12 + r]; if (x < lo[r]) lo[r] = x; if (x > hi[r]) hi[r] = x; }
    }
    boxOf.set(m.expressID, { lo, hi });
  });
  const ms = performance.now() - t0;
  // 1. every element with a body is drawn
  const withBody = geo.products().filter((p) => geo.bodyReps(p).length);
  const voided = geo.notes.get('An element lies wholly inside its own openings and is cut away (as the file says)') || 0;
  const undrawn = withBody.filter((p) => !streamed.has(p));
  ok(undrawn.length === voided, 'all ' + withBody.length + ' elements with a body drawn' + (voided ? ' (' + voided + ' lie wholly inside their own openings: cut away, noted)' : '') + ' in ' + (ms / 1000).toFixed(1) + ' s', undrawn.slice(0, 5).map((p) => '#' + p + ' ' + f.type(p)).join(', '));
  const other = [...geo.notes.keys()].filter((k) => !/wholly inside/.test(k));
  ok(!other.length, 'nothing left out (no other notes)', other.join('; '));
  // 2. spaces and zones
  const spaces = ids('IFCSPACE').filter((s) => geo.bodyReps(s).length);
  let spaceDrawn = 0, spaceClosed = 0;
  api.StreamAllMeshesWithTypes(mid, [W.IFCSPACE], (m) => {
    spaceDrawn++;
    let vol = 0;
    for (let i = 0; i < m.geometries.size(); i++) vol += geo.mesh(m.geometries.get(i).geometryExpressID).volume();
    if (vol > 0) spaceClosed++;
  });
  ok(spaceDrawn === spaces.length && spaceClosed === spaces.length, 'spaces: ' + spaceDrawn + '/' + spaces.length + ' drawn as solids');
  const zones = ids('IFCZONE');
  if (zones.length) {
    const members = new Map();
    for (const s of ids('IFCSPACE')) for (const z of await api.properties.getGroups(mid, s)) if (z.type === 'IfcZone') members.set(z.expressID, (members.get(z.expressID) || 0) + 1);
    ok(members.size === zones.length, 'zones: all ' + zones.length + ' IfcZone list their spaces (' + [...members.values()].reduce((a, b) => a + b, 0) + ' space assignments)');
  }
  // 3. composite walls: parts drawn and under their wall in the tree
  const tree = await api.properties.getSpatialStructure(mid);
  const parentOf = new Map();
  (function walk(n) { for (const c of n.children) { parentOf.set(c.expressID, n.expressID); walk(c); } })(tree);
  const parts = ids('IFCBUILDINGELEMENTPART');
  if (parts.length) {
    const drawn = parts.filter((p) => streamed.has(p) || !geo.bodyReps(p).length).length;
    const hosts = new Map();
    const underHost = parts.filter((p) => { const up = parentOf.get(p); const t = up && f.type(up); if (!t || !f.schema.isA(t, 'IFCELEMENT')) return false; hosts.set(f.schema.pretty(t), (hosts.get(f.schema.pretty(t)) || 0) + 1); return true; }).length;
    ok(drawn === parts.length && underHost === parts.length, 'composite elements: ' + parts.length + ' layer parts drawn, each under its host in the tree (' + [...hosts].map(([k, v]) => k + ' ' + v).join(', ') + ')', drawn + ' drawn, ' + underHost + ' placed');
  }
  const layered = ids('IFCRELASSOCIATESMATERIAL').flatMap((r) => (f.type(f.attr(r, 'RelatingMaterial')?.ref) === 'IFCMATERIALLAYERSETUSAGE' ? (f.attr(r, 'RelatedObjects') || []).map((x) => x.ref) : []));
  const layeredBody = layered.filter((p) => geo.bodyReps(p).length);
  if (layeredBody.length) ok(layeredBody.filter((p) => streamed.has(p)).length + voided >= layeredBody.length, 'layered walls and slabs (IfcMaterialLayerSetUsage): ' + layeredBody.length + ' with a body, drawn');
  // 4. assemblies: stairs, railings, roofs, curtain walls
  for (const t of ['IFCSTAIR', 'IFCRAILING', 'IFCROOF', 'IFCCURTAINWALL', 'IFCRAMP']) {
    const list = ids(t);
    if (!list.length) continue;
    let partsN = 0, partsOk = 0, selfOk = 0;
    for (const a of list) {
      const kids = (f.inverse('IFCRELAGGREGATES', 'RelatingObject').get(a) || []).flatMap((r) => (f.attr(r, 'RelatedObjects') || []).map((x) => x.ref));
      partsN += kids.length;
      partsOk += kids.filter((k) => (streamed.has(k) || !geo.bodyReps(k).length) && parentOf.get(k) === a).length;
      if (streamed.has(a) || kids.length || !geo.bodyReps(a).length) selfOk++;
    }
    ok(selfOk === list.length && partsOk === partsN, f.schema.pretty(t) + ': ' + list.length + (partsN ? ', with ' + partsN + ' parts drawn under them in the tree' : ', drawn as one piece each'));
  }
  // 5. doors and windows sit in their openings
  const fills = ids('IFCRELFILLSELEMENT');
  if (fills.length) {
    let inside = 0, checked = 0;
    const opBox = (op) => {
      // the opening's own geometry, placed (openings are not streamed)
      const w = g.placement(g.ref(g.a(op, 'ObjectPlacement')));
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const rep of geo.bodyReps(op)) for (const it of g.refs(g.a(rep, 'Items'))) for (const p of geo.item(it, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], null, 0)) {
        const flat = api.toYupMetres(mid, [...(function m(a, b) { const o = []; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; })(w, p.matrix)]);
        const C = api.GetCoordinationMatrix(mid);
        const P = geo.mesh(p.geomId).pos;
        for (let k = 0; k < P.length; k += 3) for (let r = 0; r < 3; r++) { const x = flat[r] * P[k] + flat[4 + r] * P[k + 1] + flat[8 + r] * P[k + 2] + flat[12 + r] + C[12 + r]; if (x < lo[r]) lo[r] = x; if (x > hi[r]) hi[r] = x; }
      }
      return lo[0] <= hi[0] ? { lo, hi } : null;
    };
    for (const r of fills) {
      const op = f.attr(r, 'RelatingOpeningElement')?.ref, el = f.attr(r, 'RelatedBuildingElement')?.ref;
      const b = boxOf.get(el), o = op && opBox(op);
      if (!b || !o) continue;
      checked++;
      const overlap = [0, 1, 2].every((k) => Math.min(b.hi[k], o.hi[k]) - Math.max(b.lo[k], o.lo[k]) > -0.01);
      if (overlap) inside++;
    }
    ok(checked > 0 && inside === checked, 'doors and windows: ' + inside + '/' + checked + ' sit in their openings (IfcRelFillsElement)');
  }
  // 6. Archicad property sets and classifications
  let acSets = 0, acValues = 0, withSets = 0;
  const sample = withBody.slice(0, 200);
  for (const p of sample) {
    const sets = await api.properties.getPropertySets(mid, p, true);
    if (sets.length) withSets++;
    for (const s of sets) {
      const n = s.Name?.value || '';
      if (!/^(ArchiCADProperties|AC_Pset_)/.test(n)) continue;
      acSets++;
      for (const pr of s.HasProperties || []) if (pr && pr.NominalValue && pr.NominalValue.value !== undefined && pr.NominalValue.value !== null) acValues++;
    }
  }
  ok(withSets > 0, 'property sets read on ' + withSets + ' of ' + sample.length + ' sampled elements');
  if (ids('IFCPROPERTYSET').some((s) => /^(ArchiCADProperties|AC_Pset_)/.test(f.params(s)[2] || ''))) ok(acSets > 0 && acValues > 0, 'Archicad property sets (ArchiCADProperties, AC_Pset_…): ' + acSets + ' sets, ' + acValues + ' values on the sample');
  const classed = ids('IFCRELASSOCIATESCLASSIFICATION').flatMap((r) => (f.attr(r, 'RelatedObjects') || []).map((x) => x.ref)).filter((x) => f.has(x));
  if (classed.length) {
    let read = 0;
    const seen = new Set();
    for (const p of classed.slice(0, 100)) { const c = await api.properties.getClassifications(mid, p); if (c.length && (c[0].code || c[0].name || c[0].system)) { read++; seen.add((c[0].system || '?') + ' ' + (c[0].code || c[0].name || '')); } }
    ok(read === Math.min(100, classed.length), 'classifications read on ' + read + ' elements (' + [...seen].slice(0, 3).join('; ') + ')');
  }
  api.CloseModel(mid);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
