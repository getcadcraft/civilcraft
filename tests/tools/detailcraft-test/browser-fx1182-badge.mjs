#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fx1182-badge.mjs: FX.1182 part 1 on /lab/detailcraft. A two-level frame (beams on Level 1 and on Level 2). In the Level 1 plan, nothing that belongs
 * to Level 2 may be drawn: every sprite (labels, badges, bubbles) in the scene is listed with its height; the clipped model hides what is 1.5 m above the level.
 *   tools/gpu-remote/run.sh --session w2-fx1182 --lab --timeout 600 -- tools/detailcraft-test/browser-fx1182-badge.mjs
 */
// gpu-with: tools/gpu-remote
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/fx1182'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cc-newhere', 'skipped'); } catch { /* none */ } });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto(`${BASE}/lab/detailcraft?space=paper`, { waitUntil: 'networkidle', timeout: 120000 });
await page.waitForFunction(() => window.detailcraft && window.detailcraft.model && window.detailcraft.view, null, { timeout: 60000 });
const info = await page.evaluate(() => {
  const m = window.detailcraft.model;
  m.change('levels', (tx) => tx.setLevels([{ name: 'Level 1', z: 0 }, { name: 'Level 2', z: 4000 }]));
  m.change('frame', (tx) => {
    for (const [x, y] of [[0, 0], [6000, 0]]) { tx.addMember({ type: 'column', profile: 'W12x50', start: [x, y, 0], end: [x, y, 4000] }); }
    tx.addMember({ type: 'beam', profile: 'W16x26', start: [0, 0, 0], end: [6000, 0, 0] });
    tx.addMember({ type: 'beam', profile: 'W16x26', start: [0, 0, 4000], end: [6000, 0, 4000] });
    tx.addMember({ type: 'beam', profile: 'W16x26', start: [0, 3000, 4000], end: [6000, 3000, 4000] });
  });
  return { levels: m.state.levels.map((l) => l.name + '@' + l.z), members: m.state.members.length };
});
console.log('  note ' + JSON.stringify(info));
await page.waitForTimeout(1500);
await page.evaluate(() => { const s = document.querySelector('[data-vlevel]'); window.detailcraft.setView('plan'); s.value = 'Level 1'; window.detailcraft.setView('plan'); });
await page.waitForTimeout(1500);
const sprites = () => page.evaluate(() => {
  const v = window.detailcraft.view, out = [];
  v.scene.traverse((o) => { if (o.isSprite) out.push({ z: Math.round(o.position.z / 0.001 * 0 + o.position.z), x: Math.round(o.position.x), y: Math.round(o.position.y), vis: o.visible, w: o.scale.x, parent: o.parent === v.root ? 'root' : o.parent === v.overlay ? 'overlay' : 'other' }); });
  return { sprites: out, plane: v.clipPlanes.map((p) => p.constant), mode: v.mode, level: v.modeOpts.level?.name };
});
const s1 = await sprites();
console.log('  note ' + JSON.stringify(s1));
await page.screenshot({ path: path.join(OUT, 'level1-plan.png') });
// everything the plan can show is cut at level + 1500 mm; a sprite above that on Level 1 would be a Level 2 badge
const above = s1.sprites.filter((s) => s.vis && s.z > 1500 + 1);
ok(s1.mode === 'plan' && s1.level === 'Level 1', 'the Level 1 plan is on');
ok(above.length === 0, 'no label or badge above the Level 1 cut (' + above.length + ' found at heights ' + above.map((s) => s.z).join(',') + ')');
console.log(errs.length ? 'errors: ' + errs.join(' | ') : 'no page errors');
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
