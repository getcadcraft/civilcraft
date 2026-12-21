#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-recipe-commands.mjs — Mirror, Array, Array around an axis and Cut as one-step recipes, and Back to the original
 * (0.16 MW.1095), in a real page at /lab/modelcraft. Neighbor of browser-mw514-boolean.mjs (the Modifiers section, Boolean).
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1095 --lab --timeout 600 -- tools/modelcraft-test/browser-recipe-commands.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/mw1095'); fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US', acceptDownloads: true });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const wait = (ms = 400) => page.waitForTimeout(ms);
const fresh = async (url = '/lab/modelcraft?space=paper') => {
  await page.goto(BASE + url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft?.model);
  await page.evaluate(() => { const h = document.querySelector('[data-hint]'); if (h) h.hidden = true; });
  await page.addStyleTag({ content: '[class^="mc-guide"] { display: none !important; }' });
  await page.evaluate(async () => { window.__M = await import('/assets/apps/modelcraft/dev/model.js'); });
};
/** A 1 m box drawn as LOOSE faces with its lowest corner at (o, o, 0), everything selected. */
const looseBox = (o = 2) => page.evaluate((o) => {
  const M = window.__M, mc = window.modelcraft, m = mc.model;
  m.change('box', (mm) => { M.addPolygon(mm.root, [[o, o, 0], [o + 1, o, 0], [o + 1, o + 1, 0], [o, o + 1, 0]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 1); });
  mc.host.setSel([...m.root.faces.keys()].map((id) => ({ t: 'f', id })).concat([...m.root.edges.keys()].map((id) => ({ t: 'e', id }))));
  mc.host.changed();
  return { faces: m.root.faces.size, edges: m.root.edges.size };
}, o);
/** A box made into a group, selected. → its placement id. */
const groupBox = (o = 2, kind = 'group', name = 'Post') => page.evaluate(([o, kind, name]) => {
  const M = window.__M, mc = window.modelcraft, m = mc.model;
  m.change('box', (mm) => { M.addPolygon(mm.root, [[o, o, 0], [o + 1, o, 0], [o + 1, o + 1, 0], [o, o + 1, 0]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), 1); });
  const iid = m.change('group', (mm) => mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((id) => ({ t: 'f', id })), kind, name));
  mc.host.setSel([{ t: 'i', id: iid }]); mc.host.changed();
  return iid;
}, [o, kind, name]);
const state = () => page.evaluate(() => {
  const M = window.__M, m = window.modelcraft.model, root = m.root, out = { faces: root.faces.size, insts: root.insts.size, defs: [] };
  for (const [iid, i] of root.insts) { const d = m.def(i.def); out.defs.push({ iid, kind: d.kind, name: d.name, stacked: M.isStacked(d), ops: d.mods?.ops?.map((o) => ({ type: o.type, params: o.params })) || [], n: d.insts.size }); }
  const b = m.bbox(root, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  out.box = b ? { min: b.min, max: b.max } : null;
  out.status = window.modelcraft.ui.msg.textContent;
  return out;
});
/** Right-click the middle of the view, open the Recipe sub-menu, click an item. */
async function viaMenu(item) {
  await page.click('button:has-text("Extents")').catch(() => {}); await wait(500);
  const r = await page.evaluate(() => { const b = window.modelcraft.ui.over.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await page.mouse.click(r.x, r.y, { button: 'right' }); await wait(300);
  const labels = await page.$$eval('[data-mc-ctx] [role="menuitem"]', (b) => b.map((x) => x.textContent.trim()));
  await page.click('[data-mc-ctx] [data-ctx="recipe"]'); await wait(250);
  const sub = await page.$$eval('[data-mc-ctx] [role="menuitem"]', (b) => b.map((x) => x.textContent.trim()));
  await page.screenshot({ path: path.join(OUT, 'menu-' + item + '.png') });
  await page.click(`[data-mc-ctx] [data-ctx="${item}"]`); await wait(900);
  return { labels, sub };
}
const undo = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+z'); await wait(); };
const redo = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('Control+y'); await wait(); };
const modTypes = () => page.$$eval('.mc-mod', (n) => n.map((x) => x.dataset.modType));

try {
  await fresh();
  try { console.log('  machine: ' + await machine(page)); } catch { /* optional */ }

  console.log('\n== 1. Mirror as a recipe on loose faces');
  const L = await looseBox(2);
  const m0 = await viaMenu('recipe-mirror');
  ok(m0.labels.includes('Recipe') && m0.sub.some((x) => /Mirror as a recipe/.test(x)) && m0.sub.some((x) => /Array around an axis as a recipe/.test(x)) && m0.sub.some((x) => /Cut as a recipe/.test(x)) && !m0.sub.some((x) => /Back to the original/.test(x)), 'right-click: one Recipe item; its sub-menu lists the four, no Back yet: ' + m0.sub.join(' | '));
  let s = await state();
  ok(s.insts === 1 && s.faces === 0 && s.defs[0].stacked && s.defs[0].ops[0].type === 'mirror' && s.defs[0].n === 2, 'one component, faces gone from the model, Mirror stacked, two placements of the source');
  ok(near(s.box.min[0], 1) && near(s.box.max[0], 3) && near(s.box.min[1], 2) && near(s.box.max[1], 3), `the other box is across the plane through the first one's lowest corner (x 2): x from ${s.box.min[0]} to ${s.box.max[0]}`);
  const types = await modTypes();
  const ticks = await page.$$eval('.mc-mod[data-mod-type="mirror"] input[type="checkbox"]', (c) => c.map((x) => x.checked));
  ok(types.join() === 'mirror' && ticks.slice(-3).join() === 'true,false,false', 'Entity info lists Mirror with Across X ticked: ' + ticks.join());
  await page.screenshot({ path: path.join(OUT, '1-mirror.png') });
  await undo(); s = await state();
  ok(s.insts === 0 && s.faces === L.faces && s.defs.length === 0, 'ONE Undo leaves the loose faces as they were, no group behind');
  await redo(); s = await state();
  ok(s.insts === 1 && s.defs[0].stacked, 'Redo brings the recipe back');

  console.log('\n== 5. Back to the original');
  await page.evaluate(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: [...mc.model.root.insts.keys()][0] }]); mc.host.changed(); });
  const m1 = await viaMenu('recipe-back');
  ok(m1.sub.some((x) => /Back to the original/.test(x)), 'with the recipe selected the sub-menu lists Back to the original');
  s = await state();
  ok(s.insts === 1 && !s.defs[0].stacked && s.defs[0].kind === 'group' && near(s.box.min[0], 2) && near(s.box.max[0], 3), `one box, an ordinary group, at the same place (x ${s.box.min[0]} to ${s.box.max[0]})`);
  ok(/Back to the original/.test(s.status), 'status line: ' + s.status);
  await undo(); s = await state(); ok(s.defs[0]?.stacked && near(s.box.min[0], 1), 'Undo brings the mirror back');

  console.log('\n== 2. Array as a recipe on a group; Copies 5');
  await fresh(); const gi = await groupBox(2);
  await viaMenu('recipe-array'); s = await state();
  ok(s.defs[0].stacked && s.defs[0].n === 3 && near(s.box.max[0], 5), 'three copies in a line (x to ' + s.box.max[0] + ')');
  await page.fill('#mc-mod-0-count', '5'); await page.dispatchEvent('#mc-mod-0-count', 'change'); await wait(700); s = await state();
  ok(s.defs[0].n === 5, 'Copies changed to 5 in Entity info: ' + s.defs[0].n);

  console.log('\n== 6. Array on a component that already has a stack');
  await viaMenu('recipe-radial'); s = await state();
  const tp = await modTypes();
  ok(s.defs[0].ops.map((o) => o.params.mode || o.type).join() === 'linear,radial' && s.defs[0].n === 30 && tp.length === 2, 'the Array went under what was there: the stack lists both (' + s.defs[0].ops.map((o) => o.params.mode).join(', ') + ')');

  console.log('\n== 3. Array around an axis as a recipe; Pick moves the center');
  await fresh(); await groupBox(2);
  await viaMenu('recipe-radial'); s = await state();
  ok(s.defs[0].n === 6 && s.defs[0].ops[0].params.mode === 'radial' && s.defs[0].ops[0].params.center.every((v) => v === 0), 'six copies in a ring, center at the source\'s origin');
  await page.screenshot({ path: path.join(OUT, '3-ring.png') });
  const pick = await page.$('[data-mod-pick="0"]');
  ok(!!pick, 'Pick is in the modifier');
  if (pick) {
    await pick.click(); await wait(300);
    const r = await page.evaluate(() => { const b = window.modelcraft.ui.over.getBoundingClientRect(); return { x: b.left + b.width * 0.35, y: b.top + b.height * 0.6 }; });
    await page.mouse.click(r.x, r.y); await wait(800); s = await state();
    ok(s.defs[0].ops[0].params.center.some((v) => Math.abs(v) > 1e-6), 'Pick: the center moved to ' + JSON.stringify(s.defs[0].ops[0].params.center.map((v) => +v.toFixed(3))));
  }

  console.log('\n== 4. Cut as a recipe');
  await fresh();
  const two = await page.evaluate(() => {
    const M = window.__M, mc = window.modelcraft, m = mc.model;
    const make = (o, size, name) => { m.change('box', (mm) => { M.addPolygon(mm.root, [[o, o, o], [o + size, o, o], [o + size, o + size, o], [o, o + size, o]], [0, 0, 1]); M.pushPull(mm.root, [...mm.root.faces.keys()].at(-1), size); }); return m.change('group', (mm) => mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((id) => ({ t: 'f', id })), 'component', name)); };
    const bi = make(1, 2, 'Cutter'), ai = make(0, 2, 'Block');
    mc.host.setSel([{ t: 'i', id: ai }]); mc.host.changed();
    return { ai, bi, b: m.root.insts.get(bi).def };
  });
  await wait();
  await viaMenu('recipe-cut'); await wait(1200); s = await state();
  const blk = s.defs.find((d) => d.iid === two.ai);
  ok(blk.stacked && blk.ops[0].type === 'boolean', 'Cut: the Block got a Boolean waiting for its cutter; status: ' + s.status);
  await page.selectOption('#mc-mod-0-target', two.b); await wait(1500);
  const vol = await page.evaluate((ai) => { const M = window.__M, m = window.modelcraft.model; const d = m.def(m.root.insts.get(ai).def); return { vol: M.solidInfo(d).volume, closed: M.solidInfo(d).closed, faces: d.faces.size }; }, two.ai);
  ok(vol.faces > 0 && vol.closed && near(vol.vol, 7, 1e-6), `the cut shows: Block minus Cutter = 7 m3, closed (got ${vol.vol})`);
  ok(!!(await page.$('[data-mod-edit-source]')), 'Edit source is there (both stay editable)');
  await page.screenshot({ path: path.join(OUT, '4-cut.png') });

  console.log('\n== 7. The command search');
  const ids = await page.evaluate(() => window.ccInput.paletteItems().map((p) => p.id));
  const want = ['input:edit.recipe-mirror', 'input:edit.recipe-array', 'input:edit.recipe-radial', 'input:edit.recipe-cut', 'input:edit.recipe-back'];
  ok(want.every((i) => ids.includes(i)), 'all five commands are in the command search list (' + ids.filter((i) => /recipe/.test(i)).join(', ') + ' of ' + ids.length + ')');
  await fresh(); await groupBox(2);
  for (const [typed, expect] of [['Mirror as a recipe', (x) => x.defs[0].ops.some((o) => o.type === 'mirror')], ['Back to the original', (x) => !x.defs[0].stacked]]) {
    await page.keyboard.press('Control+k'); await wait(500); await page.keyboard.type(typed); await wait(700);
    await page.screenshot({ path: path.join(OUT, '7-search-' + typed.split(' ')[0] + '.png') });
    const shown = await page.evaluate(() => document.body.innerText);
    await page.keyboard.press('Enter'); await wait(900); s = await state();
    ok(shown.includes(typed) && expect(s), `Ctrl+K "${typed}" is found and runs`);
  }

  console.log('\n== 8. Save, close, open');
  await fresh(); await groupBox(2); await viaMenu('recipe-mirror');
  const file = path.join(OUT, 'recipe.modelcraft');
  fs.writeFileSync(file, await page.evaluate(() => JSON.stringify(window.modelcraft.file())));
  await fresh();
  await page.setInputFiles('[data-file-open]', file); await wait(2000); s = await state();
  ok(s.defs.length === 1 && s.defs[0].stacked && s.defs[0].ops[0].type === 'mirror' && s.defs[0].n === 2, 'saved, closed, opened: the recipe is there');
  const real = problems.filter((p) => !/status of 429/.test(p));
  ok(real.length === 0, 'no console errors or page errors (a 429 from the busy test server is not counted)' + (real.length ? ': ' + real.slice(0, 3).join(' / ') : ''));
} catch (e) { ok(false, 'stopped: ' + (e.stack || e.message)); await page.screenshot({ path: path.join(OUT, 'error.png') }).catch(() => {}); }
await browser.close();
console.log(`\nmw1095: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
