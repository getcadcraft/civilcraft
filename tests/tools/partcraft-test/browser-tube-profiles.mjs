#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-tube-profiles.mjs — 0.15 MW.667 on the page as it ships (https://getcadcraft.com/lab/partcraft, headless Chromium):
 * More > Tube; Outside Square 20 across flats with corner 2, Inside round 14; Inside Hexagon 12; Inside None (a solid hex bar);
 * a wall of 0.2 refused in words; Save (version 70) and open again; Exact Solids on: the exact body and Export > STEP.
 *   node tools/partcraft-test/browser-tube-profiles.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { readStep } = await import(path.join(REPO, 'lib/step/read.js'));
const { state } = cliArgs();
const h = await startHarness({ state, out: path.join(REPO, 'tmp/shots/mw667'), exact: false });
const { page, ok, pc, built, shot, ctx } = h;
await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); delete window.showSaveFilePicker; } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const setAddon = (on) => pc((on) => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}) }; if (on) p.on['exact-solids'] = true; else delete p.on['exact-solids']; localStorage.setItem(k, JSON.stringify(p)); }, on);
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const info = () => pc(() => {
  const p = window.partcraft, g = p.regen, I = g.mesh?.indices, P = g.mesh?.positions;
  const e = new Map(); let open = 0;
  if (I) {   // weld by position: the exact build tessellates face by face
    const id = new Map(), of = (i) => { const k = [0, 1, 2].map((j) => Math.round(P[i * 3 + j] * 1e4)).join(); if (!id.has(k)) id.set(k, id.size); return id.get(k); };
    for (let i = 0; i < I.length; i += 3) { const t = [of(I[i]), of(I[i + 1]), of(I[i + 2])]; if (new Set(t).size < 3) continue; for (let k = 0; k < 3; k++) { const key = t[k] + ':' + t[(k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } }
    for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== (e.get(b + ':' + a) || 0)) open++; }
  }
  return { f: JSON.parse(JSON.stringify(p.part.features[0] || null)), vol: g.stats?.volume, open, names: (g.faces || []).map((x) => x.name), bad: [...g.results].filter(([, r]) => r.status !== 'ok').map(([i, r]) => i + ':' + r.message), krn: g.krn ? { engine: g.krn.engine, method: g.krn.method, fallback: g.krn.fallback?.why || null } : null,
    status: document.querySelector('[data-status]').textContent, props: document.querySelector('[data-props]').textContent };
});
const select = async (which, value) => {   // the Outside list has no "same" choice; the Inside list has
  const list = page.locator('[data-props] select').filter({ has: page.locator('option[value="oct"]') });
  await list.nth(which === 'outer' ? 0 : 1).selectOption(value); await settle();
};
const setField = async (key, v) => { const i = page.locator(`[data-props] input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const A = { round: (s) => Math.PI * s * s / 4, square: (s, r = 0) => s * s - (4 - Math.PI) * r * r, hex: (s) => Math.sqrt(3) / 2 * s * s };
const stepInfo = async (name) => {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), pc(() => document.querySelector('[data-cmd="export-step"]').click())]);
  const file = path.join(h.OUT, name + '.step'); await dl.saveAs(file); await page.waitForTimeout(500);
  const text = fs.readFileSync(file, 'utf8'), rd = readStep(new Uint8Array(fs.readFileSync(file)));
  let vol = 0; for (const s of rd.solids) for (let i = 0; i < s.indices.length; i += 3) { const q = (j) => [0, 1, 2].map((k) => s.positions[s.indices[i + j] * 3 + k]), a = q(0), b = q(1), d = q(2); vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6; }
  let oc = null;
  const py = path.join(HERE, 'venv/bin/python');
  if (fs.existsSync(py)) {
    try { oc = JSON.parse(execFileSync(py, ['-c', 'import sys,json\nfrom OCP.STEPControl import STEPControl_Reader\nfrom OCP.BRepCheck import BRepCheck_Analyzer\nfrom OCP.GProp import GProp_GProps\nfrom OCP.BRepGProp import BRepGProp\nfrom OCP.TopExp import TopExp_Explorer\nfrom OCP.TopAbs import TopAbs_SOLID\nr=STEPControl_Reader(); r.ReadFile(sys.argv[1]); r.TransferRoots(); s=r.OneShape()\nn=0; e=TopExp_Explorer(s,TopAbs_SOLID)\nwhile e.More(): n+=1; e.Next()\ng=GProp_GProps(); BRepGProp.VolumeProperties_s(s,g)\nprint(json.dumps({"solids":n,"valid":bool(BRepCheck_Analyzer(s).IsValid()),"volume":g.Mass()}))', file], { encoding: 'utf8' }).trim().split('\n').pop()); } catch (e) { console.log('    OpenCascade oracle did not run: ' + String(e.message).split('\n')[0]); }
  }
  return { solids: rd.solids.length, vol: Math.abs(vol), brep: /MANIFOLD_SOLID_BREP/.test(text), cyl: (text.match(/CYLINDRICAL_SURFACE\(/g) || []).length, faces: (text.match(/ADVANCED_FACE\(/g) || []).length, splines: (text.match(/B_SPLINE/g) || []).length, oc, status: await h.statusText() };
};

try {
  console.log('\n== MW.667 on the default kernel');
  await setAddon(false); await h.open(); await newPart(); await settle();
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="shape-tube"]'); await settle();
  let s = await info();
  ok(s.f.kind === 'tube' && !s.f.outer && near(s.vol, (A.round(20) - A.round(16)) * 30, 10) && /Outside/.test(s.props) && /Inside/.test(s.props), `More > Tube: the round tube as before, with Outside and Inside lists (volume ${s.vol.toFixed(1)})`);
  const id = s.f.id;

  await select('outer', 'square'); await setField(id + '.corner', 2); await select('inner', 'round'); await setField(id + '.bore', 14);
  s = await info();
  let want = (A.square(20, 2) - A.round(14)) * 30;
  ok(s.f.outer === 'square' && s.f.across === 20 && s.f.corner === 2 && s.f.inner === 'round' && s.f.bore === 14 && !s.bad.length && !s.open && near(s.vol, want, want * 0.005), `Square 20, corner 2, round inside 14: closed, ${s.vol.toFixed(1)} vs ${want.toFixed(1)}`);
  ok(/Across flats/.test(s.props) && /Inside diameter/.test(s.props) && /Thinnest wall: 3 mm/.test(s.props) && !/default kernel/.test(s.props), 'Properties: Across flats, Inside diameter, thinnest wall 3 mm');
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); await shot('1-square-round');

  await select('inner', 'hex'); await setField(id + '.bore', 12);
  s = await info(); want = (A.square(20, 2) - A.hex(12)) * 30;
  ok(s.f.inner === 'hex' && s.f.bore === 12 && !s.bad.length && !s.open && near(s.vol, want, want * 0.002) && s.names.includes(id + '.inner:s0'), `inside Hexagon 12 follows: ${s.vol.toFixed(1)} vs ${want.toFixed(1)}`);
  await shot('2-square-hex');

  await setField(id + '.bore', 17.1);
  s = await info();
  ok(s.f.bore === 12 && /at least 0\.4 mm/.test(s.status), `inside 17.1 (wall 0.13 at the corners) refused: "${s.status}", inside stays ${s.f.bore}`);
  await setField(id + '.bore', 19.8);
  s = await info();
  ok(s.f.bore === 12 && /smaller than its outside/.test(s.status), `inside 19.8 (sticks out) refused: "${s.status}"`);
  await select('inner', 'same'); await setField(id + '.wall', 0.2);
  s = await info();
  ok(s.f.wall === 2 && !s.f.inner && /at least 0\.4 mm/.test(s.status), `wall 0.2 refused: "${s.status}", wall stays ${s.f.wall}`);
  await shot('3-wall-refused');

  await select('outer', 'hex'); await select('inner', 'none');
  s = await info(); want = A.hex(20) * 30;
  ok(s.f.outer === 'hex' && s.f.inner === 'none' && !s.bad.length && !s.open && near(s.vol, want, 1e-2) && s.names.length >= 8 && !s.names.some((n) => /inner/.test(n)), `inside None: a solid hex bar, ${s.vol.toFixed(2)} vs ${want.toFixed(2)}, ${s.names.length} faces`);
  ok(!/Wall thickness|Inside diameter|Inside across/.test(s.props), 'no wall or inside size asked for a solid bar');
  await shot('4-hex-bar');

  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.keyboard.press('Control+s')]);
  const saved = path.join(h.OUT, 'bar.partcraft.json'); await dl.saveAs(saved);
  const j = JSON.parse(fs.readFileSync(saved, 'utf8'));
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'bar.partcraft.json'), fs.readFileSync(saved, 'utf8')); await settle();
  s = await info();
  ok(j.version === 70 && s.f.outer === 'hex' && s.f.inner === 'none' && near(s.vol, want, 1e-2), `Save (version ${j.version}) and open again: the same hex bar`);

  console.log('\n== Exact Solids on');
  await setAddon(true); await h.open();
  await page.waitForFunction(() => window.ccExactSolids && window.ccExactSolids.on, null, { timeout: 20000 }).catch(() => {});
  ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'the Exact Solids add-on is active');
  const tube = (o) => JSON.stringify({ format: 'partcraft', version: 70, name: 'T', units: 'mm', resolution: 64, seq: 2, rollback: null, features: [{ id: 'f1', type: 'shape', name: 'Tube1', kind: 'tube', plane: { kind: 'base', name: 'top' }, at: [0, 0], angle: 0, op: 'add', reverse: false, diameter: 20, wall: 2, height: 30, across: 20, ...o }] });
  for (const [name, o, vol, cyls] of [['hex-bar', { outer: 'hex', inner: 'none' }, A.hex(20) * 30, 0], ['square-round', { outer: 'square', corner: 2, inner: 'round', bore: 14 }, (A.square(20, 2) - A.round(14)) * 30, 5]]) {
    await pc((t) => window.partcraft.openText(t, 'T.partcraft.json'), tube(o));
    for (let i = 0; i < 40; i++) { await page.waitForTimeout(500); if (await pc(() => !!window.partcraft.regen.krn)) break; }
    await settle(); s = await info();
    ok(s.krn && !s.krn.fallback && s.krn.method === 'exact' && !s.bad.length && near(s.vol, vol, vol * 1e-6), `${name}: exact body (${JSON.stringify(s.krn)}), volume ${s.vol} vs ${vol}`);
    const st = await stepInfo(name);
    ok(st.brep && st.solids === 1 && st.splines === 0 && st.cyl === cyls && near(st.vol, vol, vol * 0.02), `${name}: STEP is one closed solid, ${st.faces} faces, ${st.cyl} cylinders, volume ${st.vol.toFixed(2)}; status "${st.status.slice(0, 90)}"`);
    if (st.oc) ok(st.oc.solids === 1 && st.oc.valid && near(st.oc.volume, vol, vol * 1e-6), `${name}: OpenCascade reads it: ${JSON.stringify(st.oc)}`);
    else console.log('    (no OpenCascade oracle here)');
  }
  await shot('5-exact');
  // a flat-sided tube cut to an angle: the mesh kernel builds it (said so), and its STEP is still one closed solid of true faces
  await pc((t) => window.partcraft.openText(t, 'T.partcraft.json'), tube({ outer: 'square', corner: 2, inner: 'round', bore: 14, sweep: 90 }));
  for (let i = 0; i < 40; i++) { await page.waitForTimeout(500); if (await pc(() => !!window.partcraft.regen.krn?.fallback)) break; }
  await settle(); s = await info();
  const q = (A.square(20, 2) - A.round(14)) * 30 / 4;
  ok(s.krn?.fallback && !s.bad.length && !s.open && near(s.vol, q, q * 0.005), `quarter of the square tube: mesh kernel (${s.krn?.fallback}), closed, ${s.vol.toFixed(1)} vs ${q.toFixed(1)}`);
  const sc = await stepInfo('quarter');
  ok(sc.brep && sc.solids === 1 && near(sc.vol, q, q * 0.02) && (!sc.oc || (sc.oc.solids === 1 && sc.oc.valid && near(sc.oc.volume, q, q * 1e-3))), `quarter: STEP is one closed solid, ${sc.faces} faces, ${sc.cyl} cylinders, ${JSON.stringify(sc.oc)}`);
  const errs = h.problems.filter((x) => !/429|exact-solids\/help\/help\.js/.test(x));
  ok(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await setAddon(false).catch(() => {});
await h.finish();
