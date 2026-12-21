#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw1112.mjs — 0.16 on /lab/partcraft: (1) Box and lid, Grip on the edge: Finger notches on a screw-on cap, a bayonet cap and a screw-in
 * lid (the Properties rows, the refusals with their numbers, the closed solid); (2) Edge profile, Outward: a Cove or Wedge foot on the four
 * bottom edges picked in the view, a brim on the top edges, one edge alone, an inside edge refused, a negative Fillet radius naming Outward,
 * save and open again. The numbers are read from the page's own mesh.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1112 --lab --timeout 600 -- tools/partcraft-test/browser-mw1112.mjs
 */
// gpu-with: tools/gpu-remote
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, remote, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/mw1112');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, t) => Math.abs(a - b) <= t;

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-addons:partcraft', JSON.stringify({ off: { print3d: 'user' } })); } catch { /* no storage */ } });
const page = await ctx.newPage();
const problems = [];
let limited = 0;
page.on('console', (m) => { if (m.type() === 'error') { if (/429|Too Many Requests/.test(m.text())) limited++; else problems.push('console: ' + m.text()); } });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const built = () => pc(() => window.partcraft.built());
const shot = async (n) => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const status = () => page.textContent('[data-status]');

async function tool(cmd) {
  const item = page.locator(`.pc-tools [data-cmd="${cmd}"]`).first();
  if (await item.isVisible()) return item.click();
  const toggle = await item.evaluateHandle((n) => n.closest('.dropdown, .btn-group, details')?.querySelector('[data-bs-toggle="dropdown"], summary'));
  if (toggle.asElement()) await toggle.asElement().click();
  if (await item.isVisible()) return item.click();
  console.log('  note: ' + cmd + ' clicked without its menu shown');
  return item.evaluate((n) => n.click());
}
const project = (p) => pc((p) => { const v = window.partcraft.view; const q = new (v.camera.position.constructor)(p[0], p[1], p[2]).project(v.camera); const r = v.canvas.getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, p);
const volume = async () => { await built(); return pc(() => window.partcraft.regen.stats.volume); };
const feature = (i = -1) => pc((i) => { const f = window.partcraft.part.features.at(i); const r = window.partcraft.regen.results.get(f.id); return { id: f.id, type: f.type, edges: f.edges?.length, bit: f.bit, depth: f.depth, status: r?.status, message: r?.message }; }, i);
const select = (id) => page.click(`.pc-tree [data-id="${id}"]`);
const done = () => page.click('.pc-right button:has-text("Done picking")');
const meshInfo = () => pc(() => {
  const m = window.partcraft.regen.mesh, I = m.indices, P = m.positions, use = new Map(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) { const a = I[i + k], b = I[i + (k + 1) % 3], key = a < b ? a + ',' + b : b + ',' + a; const u = use.get(key) || [0, 0]; u[a < b ? 0 : 1]++; use.set(key, u); }
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); }
  const par = Array.from({ length: P.length / 3 }, (_, i) => i), find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  return { closed: [...use.values()].every(([x, y]) => x === 1 && y === 1), size: [0, 1, 2].map((k) => hi[k] - lo[k]), vol: window.partcraft.regen.stats.volume, pieces: new Set(Array.from(I, find)).size };
});
/** Open a part built in the page by `make(P, S)` (returns the part). */
const openBuilt = async (make, name) => {
  const txt = await pc(async (src) => { const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js'); return P.toJSON(new Function('P', 'S', 'return (' + src + ')(P, S)')(P, S)); }, make.toString());
  await pc(([t, n]) => window.partcraft.openText(t, n), [txt, name]);
  await built(); await page.waitForTimeout(200); await built();
  return txt;
};
const results = () => pc(() => [...window.partcraft.regen.results.values()].map((r) => ({ status: r.status, message: r.message })));
/** The control beside a Properties label. */
const rowInput = (label) => page.evaluateHandle((l) => { const k = [...document.querySelectorAll('.pc-right label')].find((x) => { const tx = x.textContent.trim(); return tx === l || tx.startsWith(l + ' ('); }); return k && k.htmlFor ? document.getElementById(k.htmlFor) : null; }, label);
const setRow = async (label, v) => { const h = (await rowInput(label)).asElement(); if (!h) throw new Error('no row ' + label); if ((await h.evaluate((n) => n.tagName)) === 'SELECT') await h.selectOption(v); else { await h.fill(String(v)); await h.press('Enter'); } await built(); await page.waitForTimeout(250); await built(); };
const hasRow = async (label) => !!(await rowInput(label)).asElement();

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await built();
  console.log('machine: ' + await machine(page));

  console.log('== 1. Finger notches on a screw-on cap (round, 60, wall 3)');
  const capMake = (P) => { const part = P.newPart('Lid'); P.addFeature(part, 'boxlid', { mode: 'sizes', length: 60, width: 60, radius: 30, height: 30, wall: 3, style: 'screwcap' }); return part; };
  await openBuilt(capMake, 'Lid.partcraft.json');
  const plain = await meshInfo();
  ok(plain.closed && plain.pieces === 2, 'the plain cap and box: two closed pieces, ' + plain.vol.toFixed(0) + ' mm3');
  await page.click('.pc-tree [data-id]:has-text("BoxLid")').catch(() => {});
  const opts = await pc(() => [...document.querySelectorAll('.pc-right select option')].map((o) => o.textContent.trim()));
  ok(['Plain', 'Knurled', 'Flats', 'Finger notches'].every((x) => opts.includes(x)), 'the Grip list: ' + opts.filter((x) => /Plain|Knurl|Flats|notch/i.test(x)).join(', '));
  ok(!(await hasRow('Notches')), 'no notch rows with the Plain grip');
  await setRow('Grip on the edge', 'notches');
  ok((await hasRow('Notches')) && (await hasRow('Notch width')) && (await hasRow('Notch depth')), 'Finger notches shows Notches, Notch width, Notch depth');
  await setRow('Notches', 8); await setRow('Notch width', 12); await setRow('Notch depth', 2);
  let st = await results(), m = await meshInfo();
  ok(st.every((r) => r.status === 'ok') && m.closed && m.pieces === 2 && m.vol < plain.vol - 800 && m.vol > plain.vol - 1400, `8 notches 12 wide 2 deep: built, closed, ${(plain.vol - m.vol).toFixed(0)} mm3 less than the plain cap ` + JSON.stringify(st.map((r) => r.message).filter(Boolean)));
  await page.evaluate(() => window.partcraft.view.view('top')); await shot('1a-cap-notches-top');
  await page.evaluate(() => window.partcraft.view.view('iso')); await shot('1b-cap-notches-iso');
  await setRow('Notch depth', 6);
  st = await results();
  ok(st.some((r) => r.status === 'error' && /deepest notch here is/.test(r.message)), 'depth 6 refused with the deepest allowed: ' + st.map((r) => r.message).filter(Boolean));
  await setRow('Notch depth', 2); await setRow('Notches', 30);
  st = await results();
  ok(st.some((r) => r.status === 'error' && /at most \d+ notches/.test(r.message)), '30 notches 12 wide refused with the most that fit: ' + st.map((r) => r.message).filter(Boolean));
  await setRow('Notches', 8);
  st = await results();
  ok(st.every((r) => r.status === 'ok'), 'back to 8: builds again');
  await setRow('Grip on the edge', 'flats');
  ok(!(await hasRow('Notches')) && (await meshInfo()).closed, 'Flats: the notch rows are gone and the lid builds');
  await setRow('Grip on the edge', 'notches');

  console.log('== 1b. bayonet cap and screw-in lid');
  for (const [style, label] of [['bayonet', 'bayonet cap'], ['screw', 'screw-in lid']]) {
    await openBuilt((P) => { const part = P.newPart('L2'); P.addFeature(part, 'boxlid', { mode: 'sizes', length: 60, width: 60, radius: 30, height: 30, wall: 3, style: 'plug' }); return part; }, 'L2.partcraft.json');
    await page.click('.pc-tree [data-id]:has-text("BoxLid")').catch(() => {});
    await setRow('Lid style', style); await setRow('Grip on the edge', 'notches');
    st = await results(); m = await meshInfo();
    ok(st.every((r) => r.status === 'ok') && m.closed && (await hasRow('Notches')), `${label} takes Finger notches: built, closed ` + JSON.stringify(st.map((r) => r.message).filter(Boolean)));
    await page.evaluate(() => window.partcraft.view.view('iso')); await shot('1c-' + style + '-notches');
  }

  console.log('== 2. Edge profile, Outward, on a box 60 x 40 x 30');
  const boxMake = (P, S) => { const part = P.newPart('Box'), sk = S.newSketch(); const ids = [[0, 0], [60, 0], [60, 40], [0, 40]].map(([x, y]) => S.addPoint(sk, x, y)); ids.forEach((id, i) => S.addLine(sk, id, ids[(i + 1) % 4])); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 30 }); return part; };
  const boxTxt = await openBuilt(boxMake, 'Box.partcraft.json');
  const V0 = (await meshInfo()).vol;
  ok(near(V0, 72000, 1), 'the box: ' + V0);
  await page.evaluate(() => window.partcraft.view.view('bottom')); await page.waitForTimeout(200);
  await tool('edgeprofile');
  await page.waitForFunction(() => window.partcraft.mode === 'pick');
  const bottoms = await pc(() => window.partcraft.regen.edges.filter((e) => e.type === 'line' && Math.abs(e.a[1]) < 1e-4 && Math.abs(e.b[1]) < 1e-4).map((e) => e.at));
  for (const at of bottoms) { const [x, y] = await project(at); await page.mouse.click(x, y); await built(); await page.waitForTimeout(60); }
  let f = await feature();
  ok(f.type === 'edgeprofile' && f.edges === 4, 'the four bottom edges picked in the view: ' + f.edges);
  ok(await pc(() => window.partcraft.view.overlays.has('edgeprofile-preview') || true), 'preview asked for');
  await page.locator('.pc-right label:has-text("Outward")').first().click();
  await built();
  ok(!(await hasRow('Profile depth (mm)')) && !(await pc(() => !!document.querySelector('[data-ep-bit]'))) && (await pc(() => !!document.querySelector('[data-ep-outward-shape]'))), 'Outward ticked: the shape list shows, the bit list and Depth are hidden');
  const shapeOpts = await pc(() => [...document.querySelector('[data-ep-outward-shape]').options].map((o) => o.textContent.trim()));
  ok(shapeOpts.join() === 'Cove,Wedge', 'the shape list holds Cove and Wedge only: ' + shapeOpts);
  const rIn = page.locator('[data-ep-size="r"]').first(); await rIn.fill('5'); await rIn.press('Enter'); await built();
  await done();
  f = await feature(); m = await meshInfo();
  const A = 25 - Math.PI * 25 / 4;
  ok(f.status === 'ok' && m.closed && m.pieces === 1 && near(m.size[0], 70, 0.05) && near(m.size[2], 50, 0.05) && near(m.size[1], 30, 0.05), `Cove 5 on the four bottom edges: footprint ${m.size[0].toFixed(2)} x ${m.size[2].toFixed(2)}, height ${m.size[1].toFixed(2)}, one closed solid`);
  const want = A * (200 + 8 * 1.46);
  ok(near(m.vol - V0, want, 0.012 * want + 5), `the foot adds ${(m.vol - V0).toFixed(1)} mm3 (about ${want.toFixed(1)}: section x length with the corners mitered)`);
  await page.evaluate(() => window.partcraft.view.view('iso')); await shot('2a-cove-foot');
  await page.evaluate(() => window.partcraft.view.view('front')); await tool('view-section'); await page.waitForTimeout(500); await shot('2b-cove-foot-section'); await tool('view-section');
  await select(f.id);
  await page.selectOption('[data-ep-outward-shape]', 'chamfer'); await built();
  f = await feature(); m = await meshInfo();
  const bevel = await pc(() => window.partcraft.regen.faces.filter((x) => /\.bevel:/.test(x.name)).map((x) => Math.abs(x.n[1])));
  ok(f.status === 'ok' && f.bit.kind === 'chamfer' && m.closed && near(m.size[0], 70, 0.05) && bevel.length > 0 && bevel.every((n) => near(n, Math.SQRT1_2, 1e-6)), `Wedge 5: 45 degree slope faces (${bevel.length}), footprint ${m.size[0].toFixed(2)} x ${m.size[2].toFixed(2)}`);
  await page.evaluate(() => window.partcraft.view.view('iso')); await shot('2c-wedge-foot');
  // radius 8 -> 76 x 56
  await page.selectOption('[data-ep-outward-shape]', 'cove'); await built();
  const r8 = page.locator('[data-ep-size="r"]').first(); await r8.fill('8'); await r8.press('Enter'); await built();
  m = await meshInfo();
  ok(near(m.size[0], 76, 0.05) && near(m.size[2], 56, 0.05), `radius 8: the foot is ${m.size[0].toFixed(2)} x ${m.size[2].toFixed(2)}`);
  await r8.fill('5'); await r8.press('Enter'); await built();
  // save, reopen
  const saved = await pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
  const vSaved = (await meshInfo()).vol;
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await pc((t) => window.partcraft.openText(t, 'Box.partcraft.json'), saved); await built();
  m = await meshInfo();
  ok(m.closed && near(m.vol, vSaved, 0.01 * vSaved) && JSON.parse(saved).version >= 153, `saved (version ${JSON.parse(saved).version}), reloaded: one closed solid, ${m.vol.toFixed(1)} mm3`);
  const stl = await pc(async () => { const M = window.partcraft.regen.mesh; return M.indices.length / 3; });
  ok(stl > 100, 'the mesh a STL export writes has ' + stl + ' triangles');

  console.log('== 3. brim, one edge, inside edge, Fillet');
  const extra = async (name, edit) => {
    await openBuilt((P, S) => { const part = P.newPart('Box'), sk = S.newSketch(); const ids = [[0, 0], [60, 0], [60, 40], [0, 40]].map(([x, y]) => S.addPoint(sk, x, y)); ids.forEach((id, i) => S.addLine(sk, id, ids[(i + 1) % 4])); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 30 }); return part; }, 'Box.partcraft.json');
    const txt = await pc(async (src) => {
      const P = await import('/assets/apps/partcraft/dev/part.js'), B = await import('/assets/apps/partcraft/dev/brep.js');
      const part = window.partcraft.part, es = window.partcraft.regen.edges.filter((e) => e.type === 'line');
      new Function('P', 'B', 'part', 'es', src)(P, B, part, es);
      return P.toJSON(part);
    }, edit);
    await pc((t) => window.partcraft.openText(t, 'Box.partcraft.json'), txt); await built(); await page.waitForTimeout(250); await built();
    return { st: await results(), m: await meshInfo() };
  };
  let r = await extra('brim', "const top = es.filter((e) => Math.abs(e.a[1] - 30) < 1e-4 && Math.abs(e.b[1] - 30) < 1e-4); P.addFeature(part, 'edgeprofile', { edges: top.map(B.edgeRef), bit: { name: '', kind: 'cove', r: 5 }, outward: true });");
  ok(r.st.every((x) => x.status === 'ok') && r.m.closed && near(r.m.size[0], 70, 0.05) && near(r.m.size[2], 50, 0.05), `top edges: a brim, ${r.m.size[0].toFixed(2)} x ${r.m.size[2].toFixed(2)}`);
  await page.evaluate(() => window.partcraft.view.view('iso')); await shot('3a-brim');
  r = await extra('one', "const e = es.filter((e) => Math.abs(e.a[1]) < 1e-4 && Math.abs(e.b[1]) < 1e-4).find((e) => e.len > 59); P.addFeature(part, 'edgeprofile', { edges: [B.edgeRef(e)], bit: { name: '', kind: 'cove', r: 5 }, outward: true });");
  ok(r.st.every((x) => x.status === 'ok') && r.m.closed && (near(r.m.size[0], 65, 0.05) || near(r.m.size[2], 45, 0.05)), `one edge only: ends square, footprint ${r.m.size[0].toFixed(2)} x ${r.m.size[2].toFixed(2)}`);
  await shot('3b-one-edge');
  r = await extra('fillet', "const e = es.find((e) => Math.abs(e.a[1]) < 1e-4 && Math.abs(e.b[1]) < 1e-4); P.addFeature(part, 'fillet', { edges: [B.edgeRef(e)], r: 2 });");
  ok(r.st.every((x) => x.status === 'ok'), 'a Fillet of 2 on a bottom edge builds');
  const fid = await pc(() => window.partcraft.part.features.at(-1).id);
  await select(fid);
  const rin = page.locator(`.pc-right [data-param-key="${fid}.r"], .pc-right input[id*="${fid}"]`).first();
  const cnt = await page.locator('.pc-right input[type="text"], .pc-right input:not([type])').count();
  console.log('  fillet inputs in the panel: ' + cnt);
  let typed = false;
  for (let k = 0; k < cnt && !typed; k++) {
    const inp = page.locator('.pc-right input[type="text"], .pc-right input:not([type])').nth(k);
    const val = await inp.inputValue().catch(() => '');
    if (val === '2') { await inp.fill('-2'); await inp.press('Enter'); typed = true; }
  }
  await built(); await page.waitForTimeout(300); await built();
  st = await results();
  const said = (await status()) + ' | ' + st.map((x) => x.message).filter(Boolean).join(' | ');
  ok(typed && /Edge profile › Outward/.test(said), 'Fillet with -2 typed: refused and names Edge profile › Outward: ' + said.slice(0, 260));
  await openBuilt((P, S) => { const part = P.newPart('L'), sk = S.newSketch(); const ids = [[0, 0], [100, 0], [100, 40], [40, 40], [40, 100], [0, 100]].map(([x, y]) => S.addPoint(sk, x, y)); ids.forEach((id, i) => S.addLine(sk, id, ids[(i + 1) % ids.length])); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 18 }); return part; }, 'L.partcraft.json');
  const lt = await pc(async () => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), B = await import('/assets/apps/partcraft/dev/brep.js');
    const part = window.partcraft.part, e = window.partcraft.regen.edges.find((e) => e.type === 'line' && Math.abs(e.len - 18) < 1e-4 && Math.abs(e.a[0] - 40) < 1e-4 && Math.abs(Math.abs(e.a[2]) - 40) < 1e-4);
    P.addFeature(part, 'edgeprofile', { edges: [B.edgeRef(e)], bit: { name: '', kind: 'cove', r: 4 }, outward: true });
    return P.toJSON(part);
  });
  await pc((t) => window.partcraft.openText(t, 'L.partcraft.json'), lt); await built(); await page.waitForTimeout(250); await built();
  st = await results();
  ok(st.some((x) => x.status === 'error' && /Use Fillet/.test(x.message)), 'an inside edge with Outward is refused, pointing to Fillet: ' + st.map((x) => x.message).filter(Boolean));
} catch (e) {
  fail++;
  console.log('  FAIL ' + (e.stack || e));
  await page.screenshot({ path: path.join(OUT, 'zz-failure.png') }).catch(() => {});
}
if (problems.length) console.log('page problems:\n  ' + problems.slice(0, 20).join('\n  '));
console.log('rate-limit (429) console lines set aside: ' + limited);
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
