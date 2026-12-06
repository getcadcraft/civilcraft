#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-gear.mjs — 0.13 MW.18 on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel by default).
 * A Spur gear from the Features > More menu on the top plane (m2, z20, 20 degrees, width 10, bore 8: pitch 40, tip 44, root 35 in
 * Properties, closed solid, 20 teeth counted at the tip circle, volume against the exact outline); teeth typed in Properties; a second gear
 * z40 as Add at the centre distance 60 (the overlap of the two volumes is zero, and a clash 0.5 closer); helical, herringbone, ring
 * gear and rack; a Knurl on a d20 shaft picked with a real click (63 grooves, closed, time), diamond; Undo / Redo, suppress, Save
 * (version 8) and open again, STL and 3MF export; with PC_EXACT=1 the Exact Solids fallback is said.
 *   PC_EXACT=0 node tools/partcraft-test/browser-gear.mjs [--state <file>] [--out <dir>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness, cliArgs } from './browser-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { state, out } = cliArgs();
const h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/mw18/shots'), exact: false });
fs.mkdirSync(h.OUT, { recursive: true });
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(300); await built(); };
const state1 = () => page.evaluate(() => {
  const p = window.partcraft, s = p.regen.stats, I = p.regen.mesh?.indices;
  let closed = !!I; const e = new Map();
  if (I) { for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const key = I[i + k] + ':' + I[i + (k + 1) % 3]; e.set(key, (e.get(key) || 0) + 1); } for (const [key, n] of e) { const [a, b] = key.split(':'); if (n !== 1 || e.get(b + ':' + a) !== 1) { closed = false; break; } } }
  return { vol: s.volume, faces: s.faces, closed, bad: [...p.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')), names: p.regen.faces.map((f) => f.name) };
});
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const more = async (cmd) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${cmd}"]`); await settle(); };
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const setField = async (key, v) => { const i = page.locator(`input[data-param-key="${key}"]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const setByLabel = async (label, v) => { const i = page.locator(`xpath=//*[@data-props]//*[normalize-space(text())="${label}"]/following::input[1]`).first(); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const props = () => page.textContent('[data-props]');
const select = async (idx, v) => { await page.locator('[data-props] select').nth(idx).selectOption(v); await settle(); };
const clusters = (angles, gap = 0.05) => { const a = [...angles].sort((p, q) => p - q); let c = a.length ? 1 : 0; for (let i = 1; i < a.length; i++) if (a[i] - a[i - 1] > gap) c++; if (a.length > 1 && a[0] + 2 * Math.PI - a[a.length - 1] <= gap) c--; return c; };
const ringCount = (y, r, tol = 1e-4) => pc(([y, r, tol]) => { const P = window.partcraft.regen.mesh.positions, out = []; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - y) < 1e-5 && Math.abs(Math.hypot(P[i], P[i + 2]) - r) < tol) out.push(Math.atan2(P[i], P[i + 2])); return out; }, [y, r, tol]);
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
const EXACT = false;

try {
  console.log('\n== MW.18 gears and knurl' + (EXACT ? ' (Exact Solids on)' : ''));
  if (!EXACT) ok(await pc(() => !window.partcraft.useExact), 'the page runs the default (mesh) kernel');
  await newPart(); await settle();
  await page.click('.pc-tools [data-features-menu] summary');
  const items = await page.$$eval('.pc-tools [data-features-menu] [data-cmd^="gear-"], .pc-tools [data-features-menu] [data-cmd="knurl"]', (b) => b.map((x) => x.textContent.trim()));
  ok(items.join() === 'Spur gear,Helical gear,Herringbone gear,Ring gear,Rack,Knurl', 'the Features > More menu lists the gears and Knurl: ' + items.join(', '));
  await page.click('.pc-tools [data-features-menu] summary');

  // 1. Spur gear, defaults
  await more('gear-spur');
  const G1 = await idAt(0);
  let f = await feat(G1), s = await state1();
  ok(f.type === 'gear' && f.kind === 'spur' && f.module === 2 && f.teeth === 20 && f.pressure === 20 && f.width === 10 && f.bore === 8 && f.name === 'Gear1', `Spur gear added on the ${f.plane.name} plane: m${f.module} z${f.teeth} ${f.pressure} degrees, width ${f.width}, bore ${f.bore}`);
  ok(!s.bad.length && s.closed, 'builds: a closed solid, no failing feature');
  const pr = await page.locator('[data-gear-pitch]').first().getAttribute('data-gear-pitch').catch(() => null);
  const tip = await page.locator('[data-gear-pitch]').first().getAttribute('data-gear-tip').catch(() => null);
  const root = await page.locator('[data-gear-pitch]').first().getAttribute('data-gear-root').catch(() => null);
  ok(pr === '40' && tip === '44' && root === '35', `Properties shows pitch ${pr}, tip ${tip}, root ${root} (mm)`);
  ok(/Pitch diameter 40, tip 44, root 35/.test(await props()), 'the read-out sentence: "' + (await props()).match(/Pitch diameter[^.]*\./)?.[0] + '"');
  const tips = clusters((await ringCount(10, 22)));
  ok(tips === 20, `${tips} teeth counted on a section at the tip circle`);
  const fine = await pc(async () => { const G = await import('/assets/apps/partcraft/dev/gear-math.js'); const d = G.gearDims({ module: 2, teeth: 20, pressure: 20, kind: 'spur' }); return (G.area(G.outline(d, 2048)) - Math.PI * 16) * 10; });
  ok(Math.abs(100 * (s.vol - fine) / fine) < 1, `volume ${s.vol.toFixed(3)} against the exact outline's area times the width ${fine.toFixed(3)}: ${(100 * (s.vol - fine) / fine).toFixed(4)} %`);
  ok(['start', 'end', 'tip', 'root', 'flank', 'bore'].every((n) => s.names.some((x) => x.startsWith(G1 + '.' + n))), 'named faces: ' + [...new Set(s.names.map((x) => x.replace(G1 + '.', '')))].join(' '));
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400);
  await shot('mw18-1-spur');

  // 2. Teeth through Properties; a mating gear read-out
  await page.click(`.pc-tree [data-id="${G1}"]`); await page.waitForTimeout(200);
  await setField(G1 + '.teeth', 24);
  let s2 = await state1();
  ok((await feat(G1)).teeth === 24 && !s2.bad.length && s2.vol > s.vol, `teeth typed as 24 in Properties: rebuilt, volume ${s2.vol.toFixed(2)}`);
  ok(/Pitch diameter 48, tip 52, root 43/.test(await props()), 'read-out follows: pitch 48, tip 52, root 43');
  await setField(G1 + '.teeth', 20);
  await setField(G1 + '.mate', 40);
  ok(/centre distance 60 mm, ratio 2, transverse contact ratio 1\.\d+\. Turn the mate by 4\.5 degrees/.test(await props()), 'the mate read-out: ' + (await props()).replace(/\s+/g, ' ').slice(-420));

  // 3. A second gear z40 as Add at the centre distance 60
  await more('gear-spur');
  const G2 = await idAt(-1);
  await setField(G2 + '.teeth', 40); await setField(G2 + '.backlash', 0.05); await setField(G2 + '.bore', 0); await setField(G2 + '.angle', 4.5);
  await page.click(`.pc-tree [data-id="${G1}"]`); await page.waitForTimeout(200); await setField(G1 + '.backlash', 0.05);
  await page.click(`.pc-tree [data-id="${G2}"]`); await page.waitForTimeout(200);
  await setByLabel('Centre across (mm)', 60);
  const at = async (u) => { await page.click(`.pc-tree [data-id="${G2}"]`); await page.waitForTimeout(200); await setByLabel('Centre across (mm)', u); };
  const vols = async () => {
    const both = (await state1()).vol;
    await pc((ids) => { window.partcraft.part.features.find((x) => x.id === ids[0]).suppressed = true; window.partcraft.rebuild && window.partcraft.rebuild(); }, [G2]); await settle();
    const v1 = (await state1()).vol;
    await pc((ids) => { const p = window.partcraft.part; p.features.find((x) => x.id === ids[0]).suppressed = false; p.features.find((x) => x.id === ids[1]).suppressed = true; window.partcraft.rebuild && window.partcraft.rebuild(); }, [G2, G1]); await settle();
    const v2 = (await state1()).vol;
    await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = false; window.partcraft.rebuild && window.partcraft.rebuild(); }, G1); await settle();
    return { both, v1, v2, overlap: v1 + v2 - both };
  };
  let o = await vols();
  s2 = await state1();
  ok((await feat(G2)).at[0] === 60 && (await feat(G2)).teeth === 40 && !s2.bad.length && s2.closed, 'the z40 gear is at 60 across, builds, closed (one solid of two parts)');
  ok(Math.abs(o.overlap) < 1e-3, `centre distance 60, backlash 0.05 each: overlap of the two gears ${o.overlap.toExponential(2)} mm3 (no clash)`);
  await pc(() => window.partcraft.view.view('top')); await page.waitForTimeout(400); await shot('mw18-2-pair');
  await at(59.5);
  o = await vols();
  ok(o.overlap > 1, `centre distance 59.5: overlap ${o.overlap.toFixed(3)} mm3 (a clash)`);
  await shot('mw18-3-pair-clash');

  // 4. helical, herringbone, ring, rack, each on a fresh part
  const kinds = [['gear-helical', 'helical', (f) => f.helix === 15 && f.hand === 'right'], ['gear-herringbone', 'herringbone', (f) => f.helix === 15], ['gear-ring', 'ring', (f) => f.teeth === 60], ['gear-rack', 'rack', (f) => f.teeth === 10]];
  const spurV = await (async () => { await newPart(); await settle(); await more('gear-spur'); return (await state1()).vol; })();
  for (const [cmd, kind, cond] of kinds) {
    await newPart(); await settle(); await more(cmd);
    const id = await idAt(0), g = await feat(id), st = await state1();
    ok(g.kind === kind && cond(g) && !st.bad.length && st.closed, `${kind}: builds, closed (volume ${st.vol.toFixed(2)}, ${st.faces} faces)`);
    if (kind === 'helical' || kind === 'herringbone') ok(Math.abs(100 * (st.vol - spurV) / spurV) < 0.05, `${kind}: same transverse section as the spur gear (volume ${(100 * (st.vol - spurV) / spurV).toFixed(4)} % apart)`);
    if (kind === 'rack') {
      const len = await pc(() => { const P = window.partcraft.regen.mesh.positions; let lo = 1e9, hi = -1e9; for (let i = 0; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); } return hi - lo; });
      ok(near(len, 10 * Math.PI * 2, 1e-4), `rack length ${len.toFixed(5)} = 10 pi m ${(20 * Math.PI).toFixed(5)}`);
      ok(/Pitch 6\.2832 between teeth, length 62\.8319/.test(await props()), 'rack read-out: ' + (await props()).match(/Pitch [^.]*\.[^.]*\./)?.[0]);
    }
    if (kind === 'ring') ok(/tips \(inside\) 116, roots \(outside\) 125/.test(await props()), 'ring read-out: tips 116, roots 125');
    await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300);
    await shot('mw18-4-' + kind);
  }

  // 5. Knurl on a d20 shaft: Cylinder d20 h20, a real click on its side, the Knurl button
  await newPart(); await settle(); await more('shape-cylinder');
  const C = await idAt(0); await setField(C + '.height', 20);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400);
  const side = await pc((id) => { const f = window.partcraft.regen.faces.find((x) => x.name === id + '.side'); return { r: f.r, at: f.at }; }, C);
  // a point on the cylinder's wall, facing the camera: on the circle of radius 10 at height 10, towards (+x, +z)
  const wall = [10 * Math.cos(Math.PI / 4), 10, 10 * Math.sin(Math.PI / 4)];
  const [wx, wy] = await toPage(wall);
  await page.mouse.move(wx, wy); await page.waitForTimeout(150); await page.mouse.click(wx, wy); await page.waitForTimeout(300);
  const pk = await pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, name: k.info?.name, type: k.info?.type } : null; });
  ok(pk && pk.kind === 'face' && pk.type === 'cylinder', 'a real click on the shaft picks its round face: ' + JSON.stringify(pk));
  await page.click('.pc-tools [data-features-menu] summary'); await page.click('.pc-tools [data-cmd="knurl"]'); await settle();
  const K = await idAt(-1); let k = await feat(K);
  ok(k.type === 'knurl' && k.faces.length === 1 && k.faces[0].name === C + '.side' && k.style === 'straight', 'Knurl takes the picked face: ' + JSON.stringify(k.faces));
  let t0 = Date.now(); await setField(K + '.pitch', 1); await setField(K + '.depth', 0.4);
  let ks = await state1();
  const bottoms = clusters(await ringCount(20, 9.6));
  const grooves = await page.locator('[data-knurl-grooves]').first().getAttribute('data-knurl-grooves').catch(() => null);
  ok(!ks.bad.length && ks.closed && bottoms === Math.round(Math.PI * 20 / 1) && grooves === '63', `straight knurl d20, pitch 1, depth 0.4: closed, ${bottoms} grooves counted, panel says ${grooves} (round(pi d / pitch) = 63)`);
  ok(/63 grooves, pitch cut 0\.9973 mm, built in \d+ ms/.test(await props()), 'the panel says: ' + (await props()).match(/20 mm face[^.]*\.[^.]*\./)?.[0]);
  await shot('mw18-5-knurl-straight');
  await select(0, 'diamond');
  const tD = Date.now(); await setField(K + '.pitch', 1); const dms = Date.now() - tD;
  ks = await state1();
  const ms = await pc((id) => window.partcraft.regen.results.get(id).info.ms, K);
  ok(!ks.bad.length && ks.closed && (await feat(K)).style === 'diamond', `diamond knurl: closed; the build took ${ms} ms in this page (the field edit round trip ${dms} ms)`);
  await shot('mw18-6-knurl-diamond');
  await setField(K + '.chamfer', 0.5);
  ks = await state1(); ok(!ks.bad.length && ks.closed, 'with a 0.5 end chamfer: still closed');

  // 6. Undo / Redo, suppress, save, reopen, export
  await pc(() => document.activeElement?.blur());
  const vNow = (await state1()).vol;
  await page.keyboard.press('Control+z'); await settle();
  ok((await feat(K)).chamfer === 0, 'Ctrl+Z: the chamfer is back to 0');
  await page.keyboard.press('Control+y'); await settle();
  ok((await feat(K)).chamfer === 0.5 && near((await state1()).vol, vNow, 1e-6), 'Ctrl+Y: 0.5 again');
  await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = true; window.partcraft.rebuild && window.partcraft.rebuild(); }, K); await settle();
  const sup = await state1(); ok(near(sup.vol, Math.PI * 100 * 20, 40), `suppress the Knurl: the plain shaft (${sup.vol.toFixed(1)})`);
  await pc((id) => { window.partcraft.part.features.find((x) => x.id === id).suppressed = false; window.partcraft.rebuild && window.partcraft.rebuild(); }, K); await settle();
  await newPart(); await settle(); await more('gear-helical');
  const GH = await idAt(0), vH = (await state1()).vol;
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const file = JSON.parse(saved);
  ok(file.version === 8 && file.features[0].type === 'gear' && file.features[0].helix === 15, `saved as file version ${file.version} with the Gear`);
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'g.partcraft.json'), saved); await settle();
  ok(near((await state1()).vol, vH, 1e-6) && (await feat(GH)).kind === 'helical', 'opened again: same gear, same volume');
  for (const kind of ['stl', '3mf']) {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate((k) => document.querySelector(`[data-cmd="export-${k}"]`).click(), kind)]);
    const p = await dl.path(); const size = fs.statSync(p).size;
    ok(size > 10000, `${kind.toUpperCase()} export: ${dl.suggestedFilename()} ${size} bytes`);
  }
  if (process.env.PC_KRN === '1') {
    // Exact Solids add-on on (the choice is kept in localStorage cc-addons:partcraft, as browser-krn.mjs does): a gear, and a knurl, fall back whole to the mesh kernel and say so
    await pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
    await h.open();
    ok(await pc(() => !!(window.ccExactSolids && window.ccExactSolids.on)), 'Exact Solids is on');
    for (const [what, json] of [['gear', saved], ['knurl', await pc(async () => { const P = await import('/assets/apps/partcraft/dev/part.js'); const p = P.newPart('K'); P.addFeature(p, 'shape', { kind: 'cylinder', diameter: 20, height: 20 }); P.addFeature(p, 'knurl', { faces: [{ name: p.features[0].id + '.side' }] }); return P.toJSON(p); })]]) {
      await pc((t) => window.partcraft.openText(t, 'x.partcraft.json'), json); await built(); await page.waitForTimeout(1500); await built();
      const g = await pc(() => { const r = window.partcraft.regen; return { fb: r.krn && r.krn.fallback ? r.krn.fallback.why : '', engine: r.krn && r.krn.engine, chip: document.querySelector('[data-krn]')?.dataset.krn || '', vol: r.stats && r.stats.volume, status: document.querySelector('[data-status]').textContent }; });
      ok(g.engine === 'mesh' && g.fb && g.chip === 'fallback' && g.vol > 0, `Exact Solids on, a ${what}: the mesh kernel builds it (engine ${g.engine}, fallback "${g.fb}", chip ${g.chip}, volume ${g.vol && g.vol.toFixed(2)}); status: "${g.status.slice(0, 120)}"`);
    }
    await shot('mw18-7-exact-fallback');
  }

  // ---- MW.39: the face coupling (Gear, kind Face coupling) ----
  console.log('\n== MW.39 face coupling');
  const faceAttr = (a) => page.locator('[data-face-step]').first().getAttribute(a).catch(() => null);
  const meshOf = () => pc(() => { const m = window.partcraft.regen.mesh; return { pos: Array.from(m.positions), idx: Array.from(m.indices) }; });
  // sample seating of two meshes (the app's own output, axis y): the second turned over about the apex height and by `turn` degrees
  const seatIn = (A, B, apex, turn) => pc(([A, B, apex, turn]) => {
    const inside = (m, x, y, z) => { let c = 0; const P = m.pos, T = m.idx;
      for (let i = 0; i < T.length; i += 3) { const a = T[i] * 3, b = T[i + 1] * 3, d = T[i + 2] * 3;
        const ax = P[a], az = P[a + 2], bx = P[b], bz = P[b + 2], cx = P[d], cz = P[d + 2], den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(den) < 1e-14) continue;
        const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, l3 = 1 - l1 - l2; if (l1 < 0 || l2 < 0 || l3 < 0) continue;
        if (l1 * P[a + 1] + l2 * P[b + 1] + l3 * P[d + 1] > y) c++; }
      return c % 2 === 1; };
    let seed = 777; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const tw = turn * Math.PI / 180, ca = Math.cos(tw), sa = Math.sin(tw);
    let both = 0, neither = 0; const N = 1200;
    for (let i = 0; i < N; i++) {
      const r = 10.3 + rnd() * 9.4, a = rnd() * 2 * Math.PI, y = 4.05 + rnd() * (2 * apex - 8.1), x = r * Math.cos(a), z = r * Math.sin(a);
      const i1 = inside(A, x, y, z), i2 = inside(B, x * ca - z * sa, 2 * apex - y, x * sa + z * ca);
      if (i1 && i2) both++; if (!i1 && !i2) neither++;
    }
    return { both, neither, N };
  }, [A, B, apex, turn]);
  const badNow = () => pc(() => ({ bad: [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')), mesh: !!window.partcraft.regen.mesh }));
  const checkBox = async (label) => { const c = page.locator(`xpath=//*[@data-props]//label[contains(normalize-space(.),"${label}")]//input[@type="checkbox"]`).first(); await c.click(); await settle(); };
  await newPart(); await settle(); await more('gear-spur');
  const F1 = await idAt(0);
  await select(0, 'face');
  await setField(F1 + '.teeth', 24); await setField(F1 + '.outer', 40); await setField(F1 + '.inner', 20); await setField(F1 + '.tooth', 60); await setField(F1 + '.base', 4); await setField(F1 + '.bore', 6);
  let ff = await feat(F1), fs1 = await state1();
  ok(ff.kind === 'face' && ff.teeth === 24 && ff.outer === 40 && ff.inner === 20 && ff.tooth === 60 && ff.base === 4 && ff.bore === 6, 'Gear kind Face coupling: 24 teeth, outer 40, inner 20, angle 60, base 4, bore 6');
  ok(!fs1.bad.length && fs1.closed, `1. one closed solid (volume ${fs1.vol.toFixed(2)}, ${fs1.faces} faces)`);
  const hOut = parseFloat(await faceAttr('data-face-h-out')), hIn = parseFloat(await faceAttr('data-face-h-in'));
  ok(await faceAttr('data-face-step') === '15' && Math.abs(hOut - 4.5345) < 1e-3 && Math.abs(hOut / hIn - 2) < 1e-3, `1. Properties: indexing step ${await faceAttr('data-face-step')} degrees, tooth height ${hOut} outside and ${hIn} inside (ratio ${(hOut / hIn).toFixed(4)})`);
  ok(!/Mating gear teeth|Module|Pressure|Helix|Backlash/.test(await props()), '1. the involute fields (module, pressure angle, helix, backlash) are hidden for this kind');
  const crestA = clusters(await ringCount(4 + hOut, 20, 2e-3));
  const crestAng = (await ringCount(4 + hOut, 20, 2e-3)).sort((a, b) => a - b);
  const pitchMeasured = 20 * (crestAng[1] - crestAng[0]);
  ok(crestA === 24 && Math.abs(await faceAttr('data-face-pitch') - Math.PI * 40 / 24) < 1e-3 && Math.abs(pitchMeasured - 5.2360) < 0.01, `2. ${crestA} crests at the outer diameter; pitch there pi x 40 / 24 = ${await faceAttr('data-face-pitch')} (read-out), arc between two crests measured on the mesh ${pitchMeasured.toFixed(4)} mm`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400); await shot('mw39-1-face');
  const mesh1 = await meshOf();
  // 3. mating half: the second disc in place of the first (one solid per part), seated against it
  const A1 = 4 + 20 * (2 * Math.PI / 24 / 2) / Math.tan(Math.PI / 6) / 2;
  await checkBox('Mating half');
  ff = await feat(F1); const fs2 = await state1(); const mesh2 = await meshOf();
  ok(ff.mating === true && !fs2.bad.length && fs2.closed && Math.abs(fs2.vol - fs1.vol) < 1e-3 * fs1.vol, `3. Mating half: the second disc builds in place, closed, volume ${fs2.vol.toFixed(2)} (the same as the first)`);
  ok(/Mating half: this is the second disc/.test(await props()), '3. the panel says it is the second disc and not added beside the first');
  let st0 = await seatIn(mesh1, mesh2, A1, 0);
  ok(st0.both <= 2 && st0.neither <= 2, `3. seated: overlap samples ${st0.both}, gap samples ${st0.neither} of ${st0.N}`);
  const st15 = await seatIn(mesh1, mesh2, A1, 15), st75 = await seatIn(mesh1, mesh2, A1, 7.5);
  ok(st15.both <= 2 && st15.neither <= 2, `3. turned 15 degrees: still seated (overlap ${st15.both}, gap ${st15.neither})`);
  ok(st75.both > 100, `3. turned 7.5 degrees: crests meet crests (overlap samples ${st75.both})`);
  await shot('mw39-2-mating');
  await checkBox('Mating half');
  // 4. clearance 0.2
  await setField(F1 + '.clearance', 0.2);
  const fs3 = await state1(), meshC1 = await meshOf();
  ok(!fs3.bad.length && fs3.closed && fs3.vol < fs1.vol - 1, `4. clearance 0.2: the teeth are thinner (volume ${fs3.vol.toFixed(2)} < ${fs1.vol.toFixed(2)}); the app says: ${/cuts the point off/.test(await props())}`);
  await checkBox('Mating half'); const meshC2 = await meshOf();
  const stc = await seatIn(meshC1, meshC2, A1, 0);
  ok(stc.both === 0 && stc.neither > 10, `4. section sample with the pair: no overlap, a gap of ${stc.neither} of ${stc.N} samples shows`);
  await checkBox('Mating half'); await setField(F1 + '.clearance', 0);
  // 5. flats
  await setField(F1 + '.crest', 0.5); await setField(F1 + '.rootflat', 0.5);
  const fs4 = await state1();
  const hOutF = parseFloat(await faceAttr('data-face-h-out')), flatCrest = await pc((h) => { const P = window.partcraft.regen.mesh.positions; let n = 0; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - (4 + h)) < 2e-4 && Math.abs(Math.hypot(P[i], P[i + 2]) - 20) < 2e-3) n++; return n; }, hOutF);
  ok(!fs4.bad.length && fs4.closed && flatCrest === 48, `5. crest flat 0.5 and root flat 0.5: builds, closed (tooth height ${hOutF}); ${flatCrest} vertices on the outer crest ring (two per tooth: the flats show)`);
  await shot('mw39-3-flats');
  await setField(F1 + '.crest', 2.7); await setField(F1 + '.rootflat', 2.7);
  let fb = await badNow();
  ok(fb.bad.length === 1 && /leave no flank/.test(fb.bad[0]), '5. a value that leaves no flank is refused in words (no solid is built from it): ' + fb.bad[0]);
  await setField(F1 + '.crest', 0); await setField(F1 + '.rootflat', 0);
  // 6. 5 teeth and inner 40: refused, then undo and redo per change
  const vBefore = (await state1()).vol;
  await setField(F1 + '.teeth', 5); fb = await badNow();
  ok(fb.bad.length === 1 && /6 to 360/.test(fb.bad[0]), '6. 5 teeth: refused in words: ' + fb.bad[0]);
  await page.click('[data-cmd="undo"]'); await settle();
  ok((await feat(F1)).teeth === 24 && Math.abs((await state1()).vol - vBefore) < 1e-6, '6. Undo: back to 24 teeth, the part is as before');
  await page.click('[data-cmd="redo"]'); await settle();
  ok((await feat(F1)).teeth === 5 && (await badNow()).bad.length === 1, '6. Redo: 5 teeth again (refused)');
  await page.click('[data-cmd="undo"]'); await settle();
  await setField(F1 + '.inner', 40); fb = await badNow();
  ok(fb.bad.length === 1 && /smaller than the outer/.test(fb.bad[0]), '6. inner 40 with outer 40: refused in words: ' + fb.bad[0]);
  await page.click('[data-cmd="undo"]'); await settle();
  ok((await feat(F1)).inner === 20 && Math.abs((await state1()).vol - vBefore) < 1e-6, '6. Undo: inner 20 again, same volume');
  // 8. save and reload, then 7. a plate
  const savedF = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  await newPart(); await settle();
  await pc((t) => window.partcraft.openText(t, 'f.partcraft.json'), savedF); await settle();
  const fr = await state1(), frf = await feat(F1);
  ok(Math.abs(fr.vol - vBefore) < 1e-6 && frf.kind === 'face' && frf.teeth === 24, `8. saved and opened again: the same part (volume ${fr.vol.toFixed(2)})`);
  const files = JSON.parse(savedF); ok(files.features[0].type === 'gear' && files.features[0].kind === 'face', '8. the file holds the face coupling as a Gear feature (version ' + files.version + ')');
  await newPart(); await settle(); await more('shape-box');
  const BX = await idAt(0); await setField(BX + '.length', 60); await setField(BX + '.width', 60); await setField(BX + '.height', 12);
  const plateV = (await state1()).vol;
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(400);
  const [tx, ty] = await toPage([0, 12, 0]);
  await page.mouse.move(tx, ty); await page.waitForTimeout(150); await page.mouse.click(tx, ty); await page.waitForTimeout(300);
  const pk2 = await pc(() => { const k = window.partcraft.pick; return k ? { kind: k.kind, type: k.info?.type } : null; });
  await more('gear-spur');
  const FP = await idAt(-1); await select(0, 'face');
  const fpf = await feat(FP), fa = await state1();
  ok(fpf.plane.kind === 'face' && !fa.bad.length && fa.closed && fa.vol > plateV + 300, `7. on a plate, on the picked top face (${JSON.stringify(pk2)}): the coupling adds, closed (volume ${fa.vol.toFixed(1)} > ${plateV.toFixed(1)})`);
  await pc(() => window.partcraft.view.view('iso')); await page.waitForTimeout(300); await shot('mw39-4-plate-add');
  await select(1, 'cut');
  const fcut = await state1();
  ok(!fcut.bad.length && fcut.closed && fcut.vol < plateV - 300, `7. with Cut it cuts the tooth form into the plate (volume ${fcut.vol.toFixed(1)} < ${plateV.toFixed(1)})`);
  await shot('mw39-5-plate-cut');
  ok(!h.problems.filter((p) => !/429/.test(p)).length, 'no console or page errors' + (h.problems.length ? ': ' + h.problems.slice(0, 3).join(' | ') : ''));
} catch (e) { await h.failed(e); }
await h.finish();
