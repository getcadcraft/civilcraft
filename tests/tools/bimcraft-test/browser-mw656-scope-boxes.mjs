#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-mw656-scope-boxes.mjs — MW.656 on the real /lab/bimcraft page (a new model, walls drawn by hand):
 *   1 draw scope box "Wing A"; two plans crop from it; drag a corner: both change
 *   2 a grid line set to show in Wing A stops at the box on the plans
 *   3 Duplicate as dependent; the parent's scale changes the child's; its crop stays its own
 *   4 Split 2 × 1: two children with a match line; placed on two sheets; PDF and DXF carry them
 *   node tools/bimcraft-test/browser-mw656-scope-boxes.mjs     run as root (its own test admin)
 */
import fs from 'node:fs';
import path from 'node:path';
import { start, ROOT } from './mw-bim-harness.mjs';

const T = await start('mw656', 'mw656', { viewport: { width: 1600, height: 1700 } });
await T.ctx.addInitScript(() => { try { localStorage.setItem('cc-workspace', 'standard'); localStorage.setItem('cc-fit', 'never'); localStorage.setItem('bimcraft.units', 'mm'); } catch (e) { /* another origin */ } });
const { page, ok, shot, newPlan, settled, planClick, tool, at } = T;
const wait = (ms = 400) => page.waitForTimeout(ms);
const ev = (f, a) => page.evaluate(f, a);
const click = (sel) => ev((s) => { const e = document.querySelector(s); if (!e) throw new Error('missing ' + s); e.click(); }, sel);
const go = async (sel) => { await click(sel); await wait(); await settled(); };
const scene = () => ev(() => { const s = window.bimcraftPlan.view.scene; return { crop: s.crop, grids: (s.grids || []).map((g) => ({ tag: g.tag, a: g.a, b: g.b })), scale: s.scale, match: (s.symbols || []).filter((x) => x.matchline).map((x) => x.texts[0].text) }; });
const size = (c) => (c ? [Math.round(c[2] - c[0]), Math.round(c[3] - c[1])] : null);

try {
  await newPlan();
  const levels = await ev(() => window.bimcraftPlan.state.data.levels.map((l) => ({ id: l.id, guid: l.guid, name: l.name })));
  ok(levels.length >= 2, 'a new model with two levels or more', levels);
  const [L1, L2] = levels;
  await click('[data-pb-plan="' + L1.guid + '"]'); await wait(); await settled();
  await click('[data-model-layout="plan"]').catch(() => {}); await wait(600);
  const frame = async () => { await ev(() => { const v = window.bimcraftPlan.view; v.resize(); v.fitPage({ x0: -5000, y0: -5000, x1: 26000, y1: 17000 }); v.render(); }); await wait(300); };
  await frame();
  // the building: 20 m × 12 m
  await tool('wall');
  for (const p of [[0, 0], [20000, 0], [20000, 12000], [0, 12000], [0, 0]]) await planClick(...p);
  await wait(1500); await settled();   // the walls' rebuild first
  await page.keyboard.press('Escape'); await tool('select'); await wait(800); await settled();
  await frame();
  // a grid line across the building, past both ends
  await tool('grid');
  await planClick(-3000, 6000); await planClick(23000, 6000);
  await wait(600); await settled(); await tool('select');
  ok((await scene()).grids.length === 1, 'walls and one grid line drawn', await scene());

  // ---- 1 the box
  await frame();
  await tool('scopebox');
  ok(await ev(() => /corner/i.test(document.querySelector('[data-model-hint]')?.textContent || '')), 'the Scope box tool says to click a corner');
  await planClick(-1000, -1000); await planClick(10000, 13000); await wait(600); await settled();
  let boxes = await ev(() => window.bimcraftScopeBoxes.state.boxes);
  ok(boxes.length === 1 && Math.abs(boxes[0].w - 11000) < 150 && Math.abs(boxes[0].h - 14000) < 150, 'drawn on the plan', boxes);
  await go('[data-pb-scopebox="box-1"]');
  await page.fill('[data-sb-name]', 'Wing A');
  await page.click('[data-sb-ok]'); await wait(700); await settled();
  boxes = await ev(() => window.bimcraftScopeBoxes.state.boxes);
  ok(boxes[0].name === 'Wing A', 'named Wing A', boxes[0]);
  const cropFrom = async (guid) => {
    await go('[data-pb-range="' + guid + '"]');
    await page.selectOption('[data-pv-dialog] [data-sb-crop]', 'box-1');
    await page.click('[data-pv-ok]'); await wait(800); await settled();
  };
  await cropFrom(L1.guid); await cropFrom(L2.guid);
  const cropOf = async (guid) => { await go('[data-pb-plan="' + guid + '"]'); return (await scene()).crop; };
  const before1 = await cropOf(L1.guid), before2 = await cropOf(L2.guid);
  ok(JSON.stringify(size(before1)) === JSON.stringify([Math.round(boxes[0].w), Math.round(boxes[0].h)]) && JSON.stringify(size(before2)) === JSON.stringify(size(before1)), 'both plans crop to the box', [before1, before2]);
  await go('[data-pb-plan="' + L1.guid + '"]');
  await click('[data-model-fit]'); await wait();
  // resize: pick the outline, drag the upper right corner
  const k = await ev(() => { const b = window.bimcraftScopeBoxes.state.boxes[0]; return { c: b.at, w: b.w, h: b.h }; });
  const x1 = k.c[0] + k.w / 2, y1 = k.c[1] + k.h / 2, x0 = k.c[0] - k.w / 2;
  await frame();
  await planClick(x0, k.c[1]); await wait(400);
  ok(await ev(() => window.bimcraftScopeBoxes.state.pick === 'box-1'), 'a click on the outline picks the box');
  await shot('1-box-picked');
  const [px, py] = await at(x1, y1), [qx, qy] = await at(x1 + 3000, y1);
  await page.mouse.move(px, py); await page.mouse.down(); await page.mouse.move((px + qx) / 2, py, { steps: 4 }); await page.mouse.move(qx, qy, { steps: 4 }); await page.mouse.up();
  await wait(800); await settled();
  const big = await ev(() => window.bimcraftScopeBoxes.state.boxes[0]);
  const after1 = await cropOf(L1.guid), after2 = await cropOf(L2.guid);
  ok(big.w > k.w + 2000 && size(after1)[0] === Math.round(big.w) && size(after2)[0] === Math.round(big.w), 'the box resized by its grip: both plans change', [k.w, big.w, size(after1), size(after2)]);

  // ---- 2 the grid
  await go('[data-pb-plan="' + L1.guid + '"]');
  await click('[data-model-fit]'); await wait();
  const free = (await scene()).grids[0];
  await frame();
  await planClick(5000, 6000); await wait(600);
  const sel = await page.$('[data-mp-gridshowin]');
  ok(!!sel, 'Properties of a picked grid line has Show in');
  if (sel) { await sel.selectOption('box-1'); await wait(800); await settled(); }
  const cut = (await scene()).grids[0];
  const boxX1 = big.at[0] + big.w / 2;
  ok(!!cut && Math.max(cut.a[0], cut.b[0]) <= boxX1 + 1 && Math.max(free.a[0], free.b[0]) > boxX1 + 1000, 'the grid line stops at the box', [free, cut, boxX1]);
  await go('[data-pb-plan="' + L2.guid + '"]');
  const cut2 = (await scene()).grids[0];
  ok(!!cut2 && Math.max(cut2.a[0], cut2.b[0]) <= boxX1 + 1, 'on the other level too', cut2);
  await go('[data-pb-plan="' + L1.guid + '"]');
  await click('[data-model-fit]'); await wait(); await shot('2-grid-in-box');

  // ---- 3 dependent
  await go('[data-pb-dup="plan:' + L1.guid + '"]');
  await click('[data-dup-mode="dependent"]');
  await page.fill('[data-dup-name]', 'Level 1 part');
  await page.click('[data-dup-ok]'); await wait(1200); await settled();
  const dep = await ev(() => window.bimcraftViews.api.copies().find((c) => c.name === 'Level 1 part'));
  ok(dep?.mode === 'dependent', 'Duplicate as dependent makes a child', dep);
  ok(!!(await page.$('[data-pb-deps="plan:' + L1.guid + '"] [data-pb-copy="' + dep.id + '"]')), 'listed under its parent');
  // give the child its own crop (not the box)
  await go('[data-pb-cpedit="' + dep.id + '"]');
  await page.selectOption('[data-cp-dialog] [data-sb-crop]', '');
  await page.click('[data-cp-cropdraw]'); await wait(1200); await settled();
  await frame();
  await planClick(1000, 1000); await planClick(8000, 9000); await wait(900); await settled();
  await go('[data-pb-copy="' + dep.id + '"]');
  const c0 = await scene();
  await go('[data-pb-range="' + L1.guid + '"]');
  const scales = await ev(() => [...document.querySelectorAll('[data-pv-dialog] [data-pv-scale] option')].map((o) => o.value));
  const want = scales.find((v) => v !== '0' && Number(v) !== c0.scale);
  await page.selectOption('[data-pv-dialog] [data-pv-scale]', want);
  await page.click('[data-pv-ok]'); await wait(900); await settled();
  await go('[data-pb-copy="' + dep.id + '"]');
  const c1 = await scene();
  ok(c1.scale === Number(want) && c0.scale !== c1.scale, 'the parent\'s scale changes the child\'s', [c0.scale, c1.scale, want]);
  ok(JSON.stringify(size(c1.crop)) === JSON.stringify(size(c0.crop)) && size(c1.crop)[0] < 8000, 'the child\'s crop stays its own', [c0.crop, c1.crop]);
  await click('[data-model-fit]'); await wait(); await shot('3-dependent');

  // ---- 4 split 2 × 1 (the other level, cropped by the box)
  await go('[data-pb-split="plan:' + L2.guid + '"]');
  ok(!!(await page.$('[data-split-dialog]')), 'Split into dependent views opens');
  await page.click('[data-split-ok]'); await wait(1200); await settled();
  const kids = await ev((g) => window.bimcraftViews.api.copies().filter((c) => c.of === 'plan:' + g), L2.guid);
  ok(kids.length === 2 && kids.every((c) => c.mode === 'dependent'), 'two dependent children', kids);
  const shots = [];
  for (const c of kids) {
    await go('[data-pb-copy="' + c.id + '"]'); await click('[data-model-fit]'); await wait();
    const s = await scene(); shots.push(s);
    await shot('4-half-' + (shots.length));
  }
  ok(shots.every((s) => s.match.length === 1 && /Match line/.test(s.match[0])), 'each half shows the match line and names the other', shots.map((s) => s.match));
  ok(Math.abs(size(shots[0].crop)[0] * 2 - size(after2)[0]) < 3, 'each half is half as wide', [size(shots[0].crop), size(after2)]);

  // two sheets, one half each
  const place = async (child, number) => {
    await go('[data-pb-newsheet]');
    const num = await page.$('[data-sh-number]');
    if (num) { await num.fill(number); }
    await click('[data-sh-add="callout:' + child + '"]').catch(async () => {
      const hooks = await ev(() => [...document.querySelector('dialog[open]').querySelectorAll('*')].flatMap((e) => [...e.attributes].map((a) => a.name)).filter((n) => n.startsWith('data-')));
      console.log('  sheet editor hooks:', [...new Set(hooks)].join(' '));
      throw new Error('no add button');
    });
    await wait(600);
    await click('dialog[open] [data-sh-save]'); await wait(900); await settled();
  };
  await place(kids[0].id, 'A-201'); await place(kids[1].id, 'A-202');
  await go('[data-pb-copy="' + kids[0].id + '"]');
  const noted = (await scene()).match[0] || '';
  ok(/A-202/.test(noted), 'the match line names the sheet the other part is on', noted);
  // PDF of the arranged sheets, DXF of the set
  await go('[data-pb-set]');
  await page.selectOption('[data-res-shwhich]', 'own'); await wait(2500);
  const grab = async (sel, pick) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), (async () => { await click(sel); if (pick) await pick(); })()]);
    return fs.readFileSync(await dl.path());
  };
  const pdf = await grab('[data-res-shpdf]');
  const text = pdf.toString('latin1');
  ok(pdf.length > 1000 && /Match line, see A-202/.test(text) && /Match line, see A-201/.test(text), 'the sheet set PDF carries both halves with their match lines', pdf.length);
  fs.writeFileSync(path.join(ROOT, 'tmp/shots/mw-bim-1209/mw656-sheets.pdf'), pdf);
  const dxf = await grab('[data-res-shcad]', async () => {
    await page.waitForSelector('[data-cad-dlg]', { timeout: 30000 });
    await page.selectOption('[data-cad-format]', 'dxf');
    await page.click('[data-cad-save]');
  });
  const dx = dxf.toString('utf8');
  fs.writeFileSync(path.join(ROOT, 'tmp/shots/mw-bim-1209/mw656-set.dxf'), dxf);
  ok((dx.match(/Match line, see A-20[12]/g) || []).length === 2 && /A-ANNO-SYMB/.test(dx), 'the set DXF carries both halves with their match lines', (dx.match(/Match line[^\r\n]*/g) || []));
  await ev(() => document.querySelector('dialog[open]')?.close()); await wait(500);
  const dwg = await grab('[data-res-shcad]', async () => {
    await page.waitForSelector('[data-cad-dlg]', { timeout: 30000 });
    await page.selectOption('[data-cad-format]', 'dwg');
    await page.click('[data-cad-save]');
  });
  fs.writeFileSync(path.join(ROOT, 'tmp/shots/mw-bim-1209/mw656-set.dwg'), dwg);
  const { readDwg } = await import(path.join(ROOT, 'public_html/assets/apps/bimcraft/dev/dwg/read.js'));
  const found = JSON.stringify(readDwg(dwg), (k, v) => (typeof v === 'bigint' ? String(v) : v)).match(/Match line, see A-20[12]/g) || [];
  ok(found.length === 2, 'the set DWG carries both halves with their match lines', found);
  await ev(() => document.querySelector('dialog[open]')?.close());

  // undo takes the last sheet back, then reload keeps everything
  const saved = await ev(() => Array.from(window.bimcraftLive.editor.save ? window.bimcraftLive.editor.save() : []).length);
  ok(saved > 1000, 'the model saves', saved);
  const bytes = await ev(() => new TextDecoder().decode(window.bimcraftLive.editor.save()));
  ok(/CadCraft_ScopeBoxes/.test(bytes) && /CadCraft_ShowIn/.test(bytes) && /dependent/.test(bytes), 'the file holds the box, what follows it and the dependent views');
  await T.load(Buffer.from(bytes, 'utf8'), 'mw656.ifc');
  await wait(1500);
  if (!(await page.$('[data-pb-plan]'))) await click('[data-model-toggle]');
  await page.waitForSelector('[data-pb-plan]', { state: 'attached', timeout: 30000 });
  await go('[data-pb-plan="' + L1.guid + '"]');
  ok(JSON.stringify(size((await scene()).crop)) === JSON.stringify(size(after1)), 'opened again: the plan still crops to the box', (await scene()).crop);
  const back = await ev(() => ({ boxes: window.bimcraftScopeBoxes.state.boxes.map((b) => b.name), deps: window.bimcraftViews.api.copies().filter((c) => c.mode === 'dependent').length }));
  ok(back.boxes.join() === 'Wing A' && back.deps === 3, 'opened again: the box and the three dependent views are there', back);
} catch (e) {
  ok(false, 'the run stopped', e.message.slice(0, 600));
  await shot('stopped').catch(() => {});
}
await T.finish();
