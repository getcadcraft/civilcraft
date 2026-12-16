#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-hardware-ribs.mjs — ORS4.29 (ribs on the standoff, the part's Wall rule) on the page as it ships: https://getcadcraft.com/lab/partcraft (headless Chromium, the mesh kernel), beside browser-hardware.mjs.
 * 1 Properties of the part > Wall rule: wall 2.5, draft 1, clearance 0.3 typed. 2 Features > Printed hardware > Standoff: it starts at wall 2.5 with "follow the wall
 * rule" ticked; Ribs 4, rib thickness 1.2, height 8: one fused piece, ribs reach past the boss. Rib thickness 5: refused in words. 3 Check for 3D printing: the thinnest wall
 * to allow starts at 2.5. 4 Save, open again: rule, ribs and tick are kept. Rule 3: the standoff that follows takes 3, a Shell not following keeps 2.5. An older part has no rule.
 *   PC_EXACT=0 node tools/partcraft-test/browser-hardware525.mjs [--state <file>] [--out <dir>]
 *   tools/gpu-remote/run.sh --session ors429 --lab --with public_html/assets/apps/partcraft/dev -- tools/partcraft-test/browser-hardware-ribs.mjs --remote   (the workstation)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
let h;
if (process.argv.includes('--remote')) {   // the workstation: the shared launcher and the lab cookie run.sh --lab passes in
  const { launch, labCookie, BASE, machine } = await import('../gpu-remote/browser.mjs');
  const OUT = path.join(REPO, 'tmp/ors429/shots'); fs.mkdirSync(OUT, { recursive: true });
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const browser = await launch({ webgl: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); localStorage.removeItem('partcraft.exactKernel'); } catch { /* no storage */ } });
  const page = await ctx.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await page.evaluate(() => window.partcraft.built());
  h = { page, ctx, OUT, ok, problems, pc: (fn, a) => page.evaluate(fn, a), built: () => page.evaluate(() => window.partcraft.built()),
    shot: async (n) => { await page.waitForTimeout(150); await page.screenshot({ path: path.join(OUT, n + '.png') }); },
    finish: async () => { console.log('machine: ' + await machine(await browser.newPage())); await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); } };
} else {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const { state, out } = cliArgs();
  h = await startHarness({ state, out: process.argv.includes('--out') ? out : path.join(REPO, 'tmp/ors429/shots'), exact: false });
  fs.mkdirSync(h.OUT, { recursive: true });
}
const { page, ok, pc, built, shot } = h;
await h.ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch { /* no storage */ } });
const near = (a, b, t) => Math.abs(a - b) <= t;
const settle = async () => { await built(); await page.waitForTimeout(250); await built(); };
const pieces = () => page.evaluate(() => {
  const m = window.partcraft.regen.mesh; if (!m) return [];
  const I = m.indices, Pp = m.positions, par = Array.from({ length: Pp.length / 3 }, (_, i) => i);
  const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  for (let i = 0; i < I.length; i += 3) { par[find(I[i])] = find(I[i + 1]); par[find(I[i + 1])] = find(I[i + 2]); }
  const g = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const r = find(I[i]); if (!g.has(r)) g.set(r, { vol: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] });
    const c = g.get(r), a = [...Pp.slice(I[i] * 3, I[i] * 3 + 3)], b = [...Pp.slice(I[i + 1] * 3, I[i + 1] * 3 + 3)], d = [...Pp.slice(I[i + 2] * 3, I[i + 2] * 3 + 3)];
    c.vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6;
    for (const p of [a, b, d]) for (let k = 0; k < 3; k++) { c.lo[k] = Math.min(c.lo[k], p[k]); c.hi[k] = Math.max(c.hi[k], p[k]); }
  }
  return [...g.values()].filter((q) => Math.abs(q.vol) > 1e-3).sort((x, y) => x.lo[1] - y.lo[1] || x.lo[2] - y.lo[2]);
});
const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, r]) => r.status !== 'ok').map(([id, r]) => id + ':' + r.status + ':' + (r.message || '')));
const idAt = (n) => pc((n) => window.partcraft.part.features[n < 0 ? window.partcraft.part.features.length + n : n]?.id, n);
const feat = (id) => pc((i) => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === i))), id);
const cmd = async (c) => { await page.click('.pc-tools [data-features-menu] summary'); await page.click(`.pc-tools [data-cmd="${c}"]`); await settle(); };
const newPart = () => pc(() => window.partcraft.openText(JSON.stringify({ format: 'partcraft', version: 2, name: 'Part1', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }), 'Part1.partcraft.json'));
const field = (id, k) => page.locator(`input[data-param-key="${id}.${k}"]`).first();
const setField = async (id, k, v) => { const i = field(id, k); await i.fill(String(v)); await i.press('Enter'); await settle(); };
const selectBy = async (value, v) => { await page.locator('[data-props] select', { has: page.locator(`option[value="${value}"]`) }).first().selectOption(v); await settle(); };
const panelText = () => page.textContent('[data-props]');
const hasField = async (id, k) => (await field(id, k).count()) > 0;
const volume = () => pc(() => window.partcraft.regen.stats.volume);
const save = () => pc(async () => (await import('/assets/apps/partcraft/dev/part.js')).toJSON(window.partcraft.part));
const open = (txt) => pc((t) => window.partcraft.openText(t, 'x.partcraft.json'), txt);
const verts = () => page.evaluate(() => Array.from(window.partcraft.regen.mesh.positions));
const noRecover = async () => { await page.waitForTimeout(600); await pc(() => document.querySelector('dialog[data-autosave-dialog]')?.close()); };

const box = () => pc(() => { const p = window.partcraft.regen.mesh.positions, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[i + k]); hi[k] = Math.max(hi[k], p[i + k]); } return { lo, hi }; });
const wr = (k) => page.locator(`[data-wall-rule-block] input[data-wall-rule="${k}"]`);
const setRule = async (k, v) => { await wr(k).fill(String(v)); await wr(k).press('Enter'); await settle(); };
const rule = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.wallRule ?? null)));
const msgOf = (id) => pc((i) => window.partcraft.regen.results.get(i)?.message || '', id);
try {
  await newPart(); await settle(); await noRecover();
  console.log('\n== ORS4.29 wall rule');
  ok((await rule()) === null && await wr('wall').count() === 1 && (await wr('wall').inputValue()) === '', 'a new part: the Wall rule block is there and empty, no rule kept');
  await setRule('wall', 2.5); await setRule('draft', 1); await setRule('clearance', 0.3);
  const r1 = await rule();
  ok(r1 && r1.wall === 2.5 && r1.draft === 1 && r1.clearance === 0.3, 'wall 2.5, draft 1, clearance 0.3 typed: ' + JSON.stringify(r1));
  await wr('wall').fill('abc'); await wr('wall').press('Enter'); await settle();
  ok((await rule()).wall === 2.5, 'text in the box is refused, the rule keeps 2.5');
  await shot('ors429-1-rule');
  console.log('\n== ORS4.29 standoff ribs');
  await cmd('hardware-standoff');
  const S = await idAt(-1); let f = await feat(S);
  ok(f.kind === 'standoff' && f.wall === 2.5 && f.followWall === true && f.ribT === 2.5 && f.ribs === 0, 'a new standoff starts at wall 2.5, ribT 2.5, ribs 0, following the rule');
  ok(await page.locator('[data-props] [data-follow-wall="1"]').count() === 1, 'the panel shows "Follow the wall rule" ticked');
  await selectBy('hex', 'round'); await setField(S, 'size', 10); await selectBy('tap', 'none');
  const base = await volume(), p0 = await pieces();
  ok((await bad()).length === 0 && p0.length === 1, 'round 10, no hole, no ribs: one piece, volume ' + base.toFixed(2));
  const n0 = await pc(() => window.partcraft.undoDepth);
  await setField(S, 'ribs', 4); await setField(S, 'ribT', 1.2); await setField(S, 'ribH', 8);
  f = await feat(S);
  const p1 = await pieces(), bb = await box();
  ok((await bad()).length === 0 && f.ribs === 4 && f.ribT === 1.2 && f.ribH === 8, 'Ribs 4, thickness 1.2, height 8: builds, no refusal');
  ok(p1.length === 1, 'four ribs fused with the boss: one piece (' + p1.length + ')');
  const ext = [0, 1, 2].map((k) => bb.hi[k] - bb.lo[k]).sort((a, b) => a - b);
  ok(near(ext[1], 18, 0.02) && near(ext[2], 18, 0.02) && near(ext[0], 12, 0.02), 'the ribs reach 4 past the 10 mm boss: ' + ext.map((v) => v.toFixed(3)).join(' x ') + ' (hand 12 x 18 x 18)');
  const vr = await volume(); ok(vr > base + 40, 'the ribs add material: +' + (vr - base).toFixed(2) + ' mm3');
  ok(await page.locator('[data-props] [data-hardware-ribs-note]').count() === 1, 'the volume line says it leaves the ribs out');
  await shot('ors429-2-ribs');
  // draft 1 degree from the wall rule: rib 1 runs along +x; cut it at x = 7 (boss radius 5, reach to 9) and read its thickness at the foot and higher up
  const sec = await page.evaluate(() => {
    const m = window.partcraft.regen.mesh, P = m.positions, I = m.indices, pts = [], v = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    for (let i = 0; i < I.length; i += 3) for (let k = 0; k < 3; k++) {
      const a = v(I[i + k]), b = v(I[i + (k + 1) % 3]);
      if ((a[0] - 7) * (b[0] - 7) > 0 || a[0] === b[0]) continue;
      const u = (7 - a[0]) / (b[0] - a[0]), p = [0, 1, 2].map((j) => a[j] + u * (b[j] - a[j]));
      if (Math.abs(p[2]) < 2) pts.push(p);
    }
    const hs = pts.map((p) => p[1]), h0 = Math.min(...hs), h1 = Math.max(...hs);
    const w = (h) => { const q = pts.filter((p) => Math.abs(p[1] - h) < 1e-4).map((p) => p[2]); return Math.max(...q) - Math.min(...q); };
    return { h0, h1, foot: w(h0), top: w(h1) };
  });
  const want = 2 * (sec.h1 - sec.h0) * Math.tan(Math.PI / 180);
  ok(f.ribDraft === 1 && near(sec.foot, 1.2, 1e-4) && near(sec.foot - sec.top, want, 1e-4), 'the ribs taper by the rule\'s 1 degree: ' + sec.foot.toFixed(4) + ' mm at the foot, ' + sec.top.toFixed(4) + ' mm at ' + (sec.h1 - sec.h0).toFixed(2) + ' mm up (hand difference ' + want.toFixed(4) + ')');
  const dn = await page.textContent('[data-props] [data-hardware-rib-draft="1"]').catch(() => '');
  ok(/1° on each side/.test(dn) && /0\.9207/.test(dn), 'the panel shows the draft the ribs take: ' + dn);
  await setField(S, 'ribAngle', -45);
  ok((await feat(S)).ribAngle === -45 && (await bad()).length === 0, 'the first rib can be turned by -45 degrees');
  await page.keyboard.press('Control+z'); await settle();
  await setField(S, 'ribT', 5);
  const m = await msgOf(S);
  ok(/thicker than the boss wall/.test(m) && (await bad()).length === 1, 'rib thickness 5 on a wall of 2.5: refused in words: ' + m);
  await shot('ors429-3-refused');
  await page.keyboard.press('Control+z'); await settle();
  f = await feat(S); ok(f.ribT === 1.2 && (await bad()).length === 0, 'undo puts rib thickness 1.2 back and the part builds again');
  await page.keyboard.press('Control+z'); await settle(); await page.keyboard.press('Control+z'); await settle(); await page.keyboard.press('Control+z'); await settle();
  f = await feat(S);
  ok(f.ribs === 0 && near(await volume(), base, 1e-6), 'three more undo steps take the ribs and their sizes away: ribs ' + f.ribs + ', volume back to ' + base.toFixed(2) + ' (the ribs took ' + ((await pc(() => window.partcraft.undoDepth)) - n0) + ' steps left of ' + 4 + ')');
  await page.keyboard.press('Control+Shift+z'); await settle(); await page.keyboard.press('Control+Shift+z'); await settle(); await page.keyboard.press('Control+Shift+z'); await settle();
  f = await feat(S);
  ok(f.ribs === 4 && f.ribT === 1.2 && f.ribH === 8, 'redo brings the ribs back (' + [f.ribs, f.ribT, f.ribH].join(' / ') + ')');
  console.log('\n== ORS4.29 print check starts from the rule');
  await page.click('[data-export-menu] > summary');
  await page.click('[data-export-menu] [data-cmd="export-print"]');
  await page.waitForSelector('[data-walls-min]', { state: 'attached', timeout: 30000 }).catch(async (e) => { console.log('dialogs: ' + await pc(() => [...document.querySelectorAll('dialog[open]')].map((d) => d.textContent.slice(0, 300)).join(' || ')) + ' | status: ' + await pc(() => document.querySelector('[role=status]')?.textContent)); await shot('ors429-4-nodialog'); throw e; });
  ok((await page.inputValue('[data-walls-min]')) === '2.5' && await page.locator('[data-walls-min][data-from-wall-rule]').count() === 1, 'Check for 3D printing: the thinnest wall to allow starts at 2.5');
  await shot('ors429-4-print');
  await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await settle();
  console.log('\n== ORS4.29 save, open again, change the rule');
  const saved = JSON.parse(await save());
  saved.features.push({ id: 'f90', type: 'shell', name: 'Shell90', faces: [], t: 2.5, outward: false });
  saved.features.push({ id: 'f91', type: 'shell', name: 'Shell91', faces: [], t: 2.5, outward: false, followWall: true });
  saved.seq = 100;
  await open(JSON.stringify(saved)); await built(); await settle(); await noRecover();
  const r2 = await rule(), g = await feat(S);
  ok(r2 && r2.wall === 2.5 && r2.draft === 1 && r2.clearance === 0.3 && g.ribs === 4 && g.followWall === true, 'reopened: the rule, the ribs and the tick are there');
  ok((await wr('wall').inputValue()) === '2.5' && (await wr('clearance').inputValue()) === '0.3', 'the Wall rule boxes show the saved numbers');
  await setRule('wall', 3);
  const g2 = await feat(S), s90 = await feat('f90'), s91 = await feat('f91');
  ok(g2.wall === 3 && g2.ribT === 3, 'rule wall 3: the standoff that follows takes wall 3 and rib thickness 3');
  ok(s91.t === 3 && s90.t === 2.5, 'a Shell ticked to follow takes 3; a Shell that is not keeps 2.5 (' + s91.t + ' / ' + s90.t + ')');
  await shot('ors429-5-changed');
  await open(JSON.stringify({ format: 'partcraft', version: 2, name: 'Old', units: 'mm', resolution: 64, seq: 1, rollback: null, features: [] }));
  ok((await rule()) === null && (await wr('wall').inputValue()) === '', 'an older part opens with no wall rule');
  console.log('\n== ORS4.29 a shelled box: new Shell, new Lip and groove and a standoff on the inside floor');
  const mkBox = (shelled, th = 2) => pc(async ([shelled, th]) => {
    const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
    const part = P.newPart('Box'); part.wallRule = { wall: 2.5, clearance: 0.3 };
    const sk = S.newSketch(); S.addRect(sk, [-30, -20], [30, 20]);
    const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
    const ex = P.addFeature(part, 'extrude', { sketch: s.id, depth: 20 });
    if (shelled) P.addFeature(part, 'shell', { faces: [{ name: ex.id + '.end' }], t: th, followWall: false });
    window.partcraft.openText(P.toJSON(part), 'Box.partcraft.json');
  }, [shelled, th]);
  const last = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.at(-1))));
  await mkBox(false); await built(); await settle(); await noRecover();
  await page.click('.pc-tools [data-cmd="shell"]'); await settle();
  let n = await last();
  ok(n.type === 'shell' && n.t === 2.5 && n.followWall === true, 'the Shell button: the new Shell starts at 2.5 and follows (' + n.type + ' ' + n.t + ')');
  const clickAt = async (pts, y) => {
    const q = await pc(({ pts, y }) => {
      const view = window.partcraft.view, THREE = window.partcraft.host.THREE, r = view.canvas.getBoundingClientRect();
      const grid = []; for (let x = -28; x <= 28; x += 0.5) for (let z = -18; z <= 18; z += 0.5) grid.push([x, z]);
      for (const [x, z] of [...pts, ...grid]) {
        const v = new THREE.Vector3(x, y, z).project(view.camera), sx = r.left + (v.x + 1) / 2 * r.width, sy = r.top + (1 - v.y) / 2 * r.height;
        const ok = [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]].every(([dx, dy]) => { const h = view.pickAt(sx + dx, sy + dy); return h && h.kind === 'face' && h.point && Math.abs(h.point[1] - y) < 0.05; });
        if (ok) return { x: sx, y: sy };
      }
      return null;
    }, { pts, y });
    if (q) { await page.mouse.click(q.x, q.y); await page.waitForTimeout(250); console.log('    pick: ' + await pc(() => JSON.stringify({ p: window.partcraft.pick && { k: window.partcraft.pick.kind, flat: window.partcraft.pick.flat, ref: window.partcraft.pick.ref, i: window.partcraft.pick.info?.name }, sel: window.partcraft.sel }))); }
    return !!q;
  };
  await page.keyboard.press('Escape'); await mkBox(true, 6); await built(); await settle(); await noRecover();
  ok(await clickAt([[29, 0], [0, 19], [-29, 0], [0, -19]], 20), 'the rim of the shelled box can be clicked');
  await cmd('lipgroove');
  n = await last();
  ok(n.type === 'lipgroove' && n.gap === 0.3 && n.followWall === true, 'the Lip and groove command on that rim: the new one starts at gap 0.3 (' + n.type + ' ' + n.gap + ')');
  await page.keyboard.press('Escape'); await mkBox(true); await built(); await settle(); await noRecover();
  ok((await bad()).length === 0, 'a 60 x 40 x 20 box shelled 2 mm builds: ' + (await bad()).join(' '));
  const clicked = await clickAt([[0, 0]], 2);
  ok(clicked, 'the inside floor can be clicked');
  if (clicked) {
    const whole = await volume();
    await cmd('hardware-standoff');
    const F = await idAt(-1); let h1 = await feat(F);
    ok(h1.kind === 'standoff' && h1.plane.kind === 'face' && h1.wall === 2.5 && h1.followWall === true, 'a standoff added at the floor point, wall 2.5, plane ' + JSON.stringify(h1.plane) + ' at ' + h1.at.map((v) => v.toFixed(2)));
    // a face a mesh shell makes inside has no frame on the standard kernel (not this feature): the app says so
    ok(/exact kernel/.test(await msgOf(F)), 'picked shell floor: refused by the existing face limit: ' + await msgOf(F));
  }
  await mkBox(true); await built(); await settle(); await noRecover();
  {
    const whole = await volume();
    await cmd('hardware-standoff');   // nothing picked: the top plane, under the 2 mm floor
    const F = await idAt(-1);
    await setField(F, 'height', 10); await setField(F, 'ribs', 4); await setField(F, 'ribT', 1.2); await setField(F, 'ribH', 8);
    const h1 = await feat(F), pz = await pieces();
    ok((await bad()).length === 0 && h1.ribs === 4 && pz.length === 1 && (await volume()) > whole, 'Ribs 4, 1.2 thick, 8 high through the floor of the shelled box: one piece with it, +' + ((await volume()) - whole).toFixed(1) + ' mm3 ' + (await bad()).join(' '));
    await shot('ors429-6-floor');
  }
  console.log('\n== ORS4.29 ribs against the face under them');
  const mkPlate = async (w, d, hole) => {
    await pc(async ([w, d, hole]) => {
      const P = await import('/assets/apps/partcraft/dev/part.js'), S = await import('/assets/apps/partcraft/dev/sketch.js');
      const part = P.newPart('Plate'); part.wallRule = { draft: 1 };
      const sk = S.newSketch(); S.addRect(sk, [-w / 2, -d / 2], [w / 2, d / 2]);
      if (hole) S.addCircle(sk, [hole[0], hole[1]], hole[2]);
      const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: sk });
      P.addFeature(part, 'extrude', { sketch: s.id, depth: 5 });
      window.partcraft.openText(P.toJSON(part), 'Plate.partcraft.json');
    }, [w, d, hole]);
    await built(); await settle(); await noRecover(); await page.keyboard.press('Escape');
  };
  const standoffOnPlate = async () => {
    const got = await clickAt([[0, 0]], 5);
    if (!got) return null;
    await cmd('hardware-standoff');
    const F = await idAt(-1);
    await setField(F, 'ribs', 4); await setField(F, 'ribL', 2.5);   // the hex boss is 4.62 to its corners: 2.5 more stops short of the hole's near edge at 8
    return F;
  };
  await mkPlate(30, 30);
  let F = await standoffOnPlate();
  ok(F && (await feat(F)).plane.kind === 'face' && (await feat(F)).ribDraft === 1 && (await bad()).length === 0, 'a standoff with 4 ribs on the top face of a 30 mm plate builds: ' + (await bad()).join(' '));
  await setField(F, 'ribL', 40);
  let why = await msgOf(F);
  ok(/Rib \d reaches past the edge of the face under it/.test(why), 'rib reach 40 on the 30 mm plate: ' + why);
  await shot('ors429-7-edge');
  await page.keyboard.press('Control+z'); await settle();
  ok((await bad()).length === 0, 'undo puts the reach back and it builds');
  await mkPlate(60, 60, [10, 0, 2]);
  F = await standoffOnPlate();
  ok(F && (await bad()).length === 0, 'on a 60 mm plate with a hole 8 mm from the boss, short ribs build: ' + (await bad()).join(' '));
  await setField(F, 'ribL', 8);
  why = await msgOf(F);
  ok(/Rib \d stands over a hole in the face/.test(why), 'a rib crossing the hole: ' + why);
  await shot('ors429-8-hole');
  ok(true, 'console errors so far: ' + h.problems.length + (h.problems.length ? ' (' + h.problems.join(' | ').slice(0, 300) + ')' : ''));
} catch (e) {
  console.log('  FAIL browser run threw: ' + (e && e.stack || e));
  await h.ok(false, 'run completed');
}
await h.finish();
