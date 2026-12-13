#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * lamp-lux.mjs — 0.14 MW.394: a lamp typed as lumens or as lux at a distance (render/lamp-photometry.js), lamps written to IFC as light
 * fixtures (io.js exportIFCReport), and USD and glTF keeping the lumens. Standalone: node tools/modelcraft-test/lamp-lux.mjs
 *   run({ ok, close, section, APP })
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run({ ok, close, section, APP }) {
  const M = await import(path.join(APP, 'model.js'));
  const V = await import(path.join(APP, 'vec.js'));
  const P = await import(path.join(APP, 'render/lamp-photometry.js'));
  const IO = await import(path.join(APP, 'io.js'));
  const U = await import(path.join(APP, 'usd-modelcraft.js'));
  const W = await import(path.join(APP, 'io/gltf-write.js'));
  const R = await import(path.join(APP, 'io/gltf-read.js'));
  const I = await import(path.join(APP, 'io/gltf-import.js'));

  section('lamps: lumens and lux');
  const pt = { kind: 'point', lumens: 800 }, sp = { kind: 'spot', lumens: 800, angle: 60 }, ar = { kind: 'area', lumens: 800 };
  ok(close(P.lampLux(pt, 1), 800 / (4 * Math.PI), 1e-9), 'a 800 lm point lamp gives ' + P.lampLux(pt, 1).toFixed(2) + ' lux at 1 m (about 64)');
  ok(P.lampLumens(pt, 200, 2) === 10053, '200 lux at 2 m is ' + P.lampLumens(pt, 200, 2) + ' lm (about 10 050)');
  ok(close(P.lampLux(pt, 2), P.lampLux(pt, 1) / 4, 1e-9), 'twice as far is a quarter of the lux');
  const om = 2 * Math.PI * (1 - Math.cos(Math.PI / 6));
  ok(close(P.lampLux(sp, 1), 800 / om, 1e-9) && close(P.lampLux(sp, 1), 800 / 0.8418, 0.2), 'a 60° spot: solid angle ' + om.toFixed(4) + ' sr → ' + P.lampLux(sp, 1).toFixed(1) + ' lux at 1 m');
  ok(P.lampLux({ ...sp, angle: 30 }, 1) > P.lampLux(sp, 1), 'a narrower cone is brighter on its axis');
  ok(close(P.lampLux(ar, 1), 800 / Math.PI, 1e-9), 'a panel (approximation): π lux per lumen');
  for (const L of [pt, sp, ar]) { const lx = P.lampLux(L, 1.7); ok(Math.abs(P.lampLumens(L, lx, 1.7) - 800) <= 1, L.kind + ': lumens → lux → lumens returns 800 (to a lumen)'); }
  ok(P.lampLux(pt, 0) === 0 && P.lampLumens(pt, -3, 1) === 0 && P.lampLumens(pt, 'x', 1) === 0, 'a zero distance or a bad lux gives 0, not NaN');
  ok(P.sunLevelLux(60) > P.sunLevelLux(30) && P.sunLevelLux(30) > P.sunLevelLux(5) && P.sunLevelLux(5) > 0 && P.sunLevelLux(-3) === 0, 'sun lux: ' + [60, 30, 5, -3].map((a) => P.sunLevelLux(a)).join(' / ') + ' at 60, 30, 5, -3°');
  ok(P.sunLevelLux(90) > 80000 && P.sunLevelLux(90) < 130000, 'a high sun is about 100 000 lux: ' + P.sunLevelLux(90));

  section('lamps: IFC');
  const model = new M.Model();
  model.change('lamps', (m) => {
    m.addLight({ kind: 'point', p: [1, 2, 2.5], lumens: 800, name: 'Hall', color: '#ffe7c4' });
    m.addLight({ kind: 'spot', p: [3, 2, 2.5], dir: [0, 0, -1], angle: 40, lumens: 1200, name: 'Spot "A"' });
    m.addLight({ kind: 'area', p: [5, 2, 2.5], dir: [0, 0, -1], size: [0.6, 0.3], lumens: 2000, on: false });
  }, []);
  const r = IO.exportIFCReport(model, { name: 't', date: new Date(0) });
  const lines = r.text.split('\n');
  ok(r.report.lights === 3 && lines.filter((l) => /=IFCLIGHTFIXTURE\(/.test(l)).length === 3, 'three light fixtures written');
  ok(/IFCLIGHTSOURCEPOSITIONAL\('Hall'/.test(r.text) && /IFCLIGHTSOURCESPOT\('Spot ""A""'|IFCLIGHTSOURCESPOT\('Spot "A"'/.test(r.text), 'a point source and a spot source, with the lamp names');
  const sets = lines.filter((l) => /CadCraft_Light/.test(l));
  ok(sets.length === 3, 'a CadCraft_Light set on each fixture');
  ok(/IFCPROPERTYSINGLEVALUE\('Lumens',\$,IFCREAL\(800\.\)/.test(r.text) && /IFCREAL\(1200\.\)/.test(r.text) && /IFCREAL\(2000\.\)/.test(r.text), 'the flux of each: 800, 1200, 2000');
  ok(/IFCBOOLEAN\(\.F\.\)/.test(r.text) && /IFCPROPERTYSINGLEVALUE\('Kind',\$,IFCLABEL\('area'\)/.test(r.text), 'the panel is off and called area');
  ok(/IFCCARTESIANPOINT\(\(1\.,2\.,2\.5\)\)/.test(r.text) && /IFCCARTESIANPOINT\(\(3\.,2\.,2\.5\)\)/.test(r.text), 'fixtures placed at the lamps\' points');
  const off = IO.exportIFCReport(model, { name: 't', date: new Date(0), lights: false });
  ok(off.report.lights === 0 && !/IFCLIGHTFIXTURE/.test(off.text), 'with the Lights tick off, none are written');
  try {
    const { conform } = await import(path.join(APP, 'ifc/conform.js'));
    const c = conform(new TextEncoder().encode(r.text));
    ok(c.ok, 'the file matches its schema (' + c.lines + ' lines)', JSON.stringify(c.errors.slice(0, 4)));
  } catch (e) { ok(false, 'conform ran', e.message); }

  section('lamps: USD and glTF keep the lumens');
  const file = model.toJSON();
  for (const fmt of ['usda', 'usdc']) {
    const bytes = U.saveUsd(file, model, { format: fmt, name: 'lamps.modelcraft' }).data;
    const b = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
    const o = U.openUsd(b, { name: 'l.' + fmt });
    const m2 = new M.Model(); m2.setImages(o.file.images || []); m2.load(o.file);
    ok([...m2.lights.values()].map((l) => l.lumens).join() === '800,1200,2000', fmt + ': opened as a ModelCraft file, lumens 800, 1200, 2000');
    const m3 = new M.Model();
    m3.change('imp', (m) => { const x = U.importUsd(m, b, 'lamps'); m.place(m.root, x.def.id, V.ident()); }, []);
    const lm = [...m3.lights.values()].map((l) => l.lumens).sort((a, b2) => a - b2);
    ok(lm.length === 3 && lm.every((v, k) => Math.abs(v - [800, 1200, 2000][k]) <= 1), fmt + ': imported as a foreign USD scene, lumens ' + lm.join(', '));
  }
  const g = W.exportGltf(model);
  const s = await R.readGltf(g.bytes, { baseUrl: '' });
  const m4 = new M.Model();
  m4.change('imp', (m) => { const x = I.importGltfScene(m, s, 'g'); m.place(m.root, x.def.id, V.ident()); }, []);
  const gl = [...m4.lights.values()].map((l) => l.lumens).sort((a, b2) => a - b2);
  ok(gl.length === 2 && Math.abs(gl[0] - 800) <= 1 && Math.abs(gl[1] - 1200) <= 1, 'glTF: point 800 and spot 1200 come back (the panel that is off is not written): ' + gl.join(', '));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/modelcraft/dev');
  let fails = 0, n = 0;
  const ok = (c, what, extra) => { n++; if (!c) { fails++; console.log('FAIL', what, extra || ''); } else console.log('ok  ', what); };
  const close = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
  await run({ ok, close, section: (s) => console.log('##', s), APP });
  console.log(n - fails + '/' + n + ' passed');
  process.exit(fails ? 1 : 0);
}
