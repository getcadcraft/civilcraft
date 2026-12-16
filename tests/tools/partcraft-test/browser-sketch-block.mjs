#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sketch-block.mjs — PartCraft sketch blocks (0.14 MW.334) in headless Chromium, by real clicks: draw a slot (two lines, two arcs),
 * Make block, Insert it twice (one turned 90°), a dimension on a base point, Extrude cut = three slots, Edit block + Finish (all three longer),
 * Explode one, undo, save + reload.
 * 0.15 MW.713: a block with a spline and text, two copies at other scales, Edit block moves a spline point (all copies change, the solid
 * rebuilds); the Dimension tool from a copy's edge line to the origin; deleting that line names the dropped dimension; Save and Open.
 *   node tools/partcraft-test/browser-sketch-block.mjs [--out dir]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, tool, shot, near } = h;
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await page.waitForTimeout(60); };
  const sketch = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.editing ? window.partcraft.part.features.find((f) => f.id === window.partcraft.editing).sketch : window.partcraft.part.features.filter((f) => f.type === 'sketch').pop().sketch)));
  const status = () => page.textContent('[data-status]');
  const key = (k) => page.keyboard.press(k);
  const line = async (a, b) => { await key('l'); await clickSk(a); await clickSk(b); await key('Escape'); };
  const arc = async (c, s, e) => { await key('a'); await clickSk(c); await clickSk(s); await clickSk(e); };

  console.log('\n== sketch blocks: make, insert, extrude, edit');
  await pc(() => localStorage.setItem('partcraft.lastUnits', JSON.stringify({ unit: 'mm' })));   // the typed values and volumes here are millimeters; a shared test account may remember inches
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await page.click('[data-plane="top"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 45, cy: 0, s: 5 }));
  await page.click('[data-sketch-menu] > summary'); await page.click('[data-sketch-menu] [data-cmd="tool-slot"]');   // More > Slot: two lines and two arcs
  await clickSk([0, 0]); await clickSk([20, 0]); await clickSk([10, 5]);
  let sk = await sketch();
  ok(sk.entities.filter((e) => e.type === 'line').length === 2 && sk.entities.filter((e) => e.type === 'arc').length === 2, 'a slot drawn: two lines and two arcs');
  await pc(() => { const e = window.partcraft.editor; e.sel = new Set(e.sk.entities.filter((x) => x.type === 'line' || x.type === 'arc').map((x) => x.id)); e.draw(); });
  await page.waitForSelector('[data-block-card]:not([hidden])');
  await page.fill('[data-block-name]', 'Slot');
  await page.selectOption('[data-block-base]', 'origin');
  await page.click('[data-block-make]');
  sk = await sketch();
  ok(sk.blocks?.length === 1 && !sk.entities.some((e) => e.type === 'line') && (await pc(() => window.partcraft.part.sketchBlocks.length)) === 1, 'Make block: the selection is one instance of block "Slot": ' + await status());
  ok((await page.textContent('[data-block-row] [data-block-insert]')).includes('Slot (1)'), 'the list shows "Slot (1)"');
  // drag the instance as a whole: pick its geometry, drag
  const before = (await sketch()).entities.find((e) => e.id === sk.blocks[0].at);
  await page.click('[data-block-insert]');
  ok((await pc(() => window.partcraft.editor.tool)) === 'block', 'the list entry starts the Insert block tool');
  await clickSk([0, 40]);
  await page.fill('[data-block-angle]', '90');
  await clickSk([60, -20]);
  await key('Escape');
  sk = await sketch();
  ok(sk.blocks.length === 3 && sk.blocks[2].angle === 90, 'two more placed, the second turned 90°');
  // dimensions on the base points: type through the sketch API of the page
  await pc(async () => {
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/sketch\.js(\?|$)/.test(n));
    const S = await import(url);
    const e = window.partcraft.editor;
    e.runTool('test dims', (s) => { s.blocks.forEach((b, i) => { S.addConstraint(s, 'hdistance', ['O', b.at], [0, 0, 40][i]); S.addConstraint(s, 'vdistance', ['O', b.at], [0, 40, 0][i]); }); });
  });
  sk = await sketch();
  const at = (i) => sk.entities.find((e) => e.id === sk.blocks[i].at);
  ok(near(at(2).x, 40, 1e-6) && near(at(1).y, 40, 1e-6), 'the base points moved to the typed values: ' + JSON.stringify([at(1), at(2)].map((p) => [p.x, p.y])));
  await shot('blocks-three');
  await tool('exit-sketch');
  await tool('extrude');
  await built();
  const depth = await pc(() => window.partcraft.part.features.filter((x) => x.type === 'extrude').pop().depth);
  const AREA = (len) => len * 10 + Math.PI * 25;
  const vol3 = await pc(() => window.partcraft.regen.stats?.volume);
  ok(Math.abs(vol3 - 3 * AREA(20) * depth) / (3 * AREA(20) * depth) < 3e-3, `Extrude: three slots, volume ${vol3?.toFixed(1)} = 3 x area x depth ${(3 * AREA(20) * depth).toFixed(1)}`);
  // Edit block, longer
  await pc(() => window.partcraft.editSketch(window.partcraft.part.features.find((f) => f.type === 'sketch').id));
  ok((await pc(() => window.partcraft.mode)) === 'sketch', 'the sketch reopens');
  await page.click('[data-block-edit]');
  await page.waitForSelector('[data-block-editing]:not([hidden])');
  await pc(() => window.partcraft.editor.fit?.());
  const longer = await pc(async () => {
    const e = window.partcraft.editor, s = e.sk;
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/sketch\.js(\?|$)/.test(n));
    const S = await import(url);
    const right = s.entities.filter((p) => p.type === 'point' && p.x > 10).map((p) => p.id);
    e.runTool('longer', (k) => { for (const id of right) S.byId(k, id).x += 10; });
    return right.length;
  });
  ok(longer >= 2, 'in the block editor the right end is moved 10 mm');
  await page.click('[data-block-finish]');
  await pc(() => window.partcraft.editor.draw());
  sk = await sketch();
  const widths = await pc(async () => {
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/sketch\.js(\?|$)/.test(n));
    const S = await import(url);
    const p = S.profile(window.partcraft.part.features.filter((f) => f.type === 'sketch').pop().sketch);
    return p.error ? p.error : p.loops.map((l) => +(Math.max(...l.map((q) => q[0])) - Math.min(...l.map((q) => q[0]))).toFixed(3)).sort((a, b) => a - b);
  });
  ok(Array.isArray(widths) && widths.length === 3 && near(widths[1], 40, 1e-6) && near(widths[2], 40, 1e-6) && near(widths[0], 10, 1e-6), 'Finish: all three slots longer (widths ' + JSON.stringify(widths) + ')');
  await tool('exit-sketch');
  await built();
  const vol4 = await pc(() => window.partcraft.regen.stats?.volume);
  ok(Math.abs(vol4 - 3 * AREA(30) * depth) / (3 * AREA(30) * depth) < 3e-3, `after the block edit the part rebuilt: volume ${vol4?.toFixed(1)} = 3 x longer slot x depth ${(3 * AREA(30) * depth).toFixed(1)}`);
  await pc(() => window.partcraft.editSketch(window.partcraft.part.features.find((f) => f.type === 'sketch').id));
  // explode one
  await page.click('[data-block-explode]');
  sk = await sketch();
  ok(sk.blocks.length === 2 && sk.entities.filter((e) => e.type === 'line').length === 2, 'Explode: loose lines, two copies left');
  ok((await page.textContent('[data-block-insert]')).includes('Slot (2)'), 'the list shows "Slot (2)"');
  await page.click('[data-cmd="undo"]');
  sk = await sketch();
  ok(sk.blocks.length === 3 && !sk.entities.some((e) => e.type === 'line'), 'Undo: the exploded copy is one piece again');
  await shot('blocks-explode-undone');
  await tool('exit-sketch');
  await built();
  // save and reload through the part JSON
  const back = await pc(async () => {
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/part\.js(\?|$)/.test(n));
    const P = await import(url);
    const part = P.readPart(P.toJSON(window.partcraft.part));
    if (!part) return null;
    return { blocks: part.sketchBlocks?.length, inst: part.features.find((f) => f.type === 'sketch').sketch.blocks?.length };
  });
  ok(back && back.blocks === 1 && back.inst >= 2, 'save and read back: the block and its instances are there ' + JSON.stringify(back));
  await parts(h, { sk2page, clickSk, sketch, status, key });
  ok(h.problems.length === 0, 'sketch blocks: no console errors' + (h.problems.length ? ':\n    ' + h.problems.join('\n    ') : ''));
}

/** 0.15 MW.713: splines and text in a block; dimensions on one line of a copy. */
async function parts(h, { sk2page, clickSk, sketch, status, key }) {
  const { page, ok, pc, built, tool, shot, near } = h;
  console.log('\n== sketch blocks: splines, text, dimensions on a part of a copy');
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await page.click('[data-plane="top"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  const view = () => pc(() => { window.partcraft.editor.setView({ cx: 45, cy: 0, s: 8 }); window.partcraft.editor.draw(); });
  await view();
  await key('l'); await clickSk([2, 2]); await clickSk([22, 2]); await key('Escape');
  await pc(() => document.querySelector('[data-cmd="tool-spline"]').click());
  await clickSk([22, 2]); await clickSk([17, 13]); await clickSk([7, 15]); await clickSk([2, 2]); await key('Enter'); await key('Escape');
  await pc(() => document.querySelector('[data-cmd="tool-text"]').click());
  await clickSk([8, 5]);
  await page.waitForFunction(() => window.partcraft.editor.sel.size === 1 && window.partcraft.editor.tool === 'select', null, { timeout: 15000 });
  for (const [sel, v] of [['[data-text-words]', 'OK'], ['[data-text-field="size"]', '5'], ['[data-text-field="x"]', '8'], ['[data-text-field="y"]', '4']]) {
    await page.fill(sel, v); await page.dispatchEvent(sel, 'change'); await page.waitForTimeout(350);
  }
  let sk = await sketch();
  ok(sk.entities.filter((e) => e.type === 'spline').length === 1 && sk.texts?.[0]?.text === 'OK', 'drawn: a line, a spline and the text "OK"');
  await key('Escape');
  // box-select everything by dragging
  const a = await sk2page([-4, 22]), b = await sk2page([30, -4]);
  await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move(...b, { steps: 6 }); await page.mouse.up();
  await page.waitForSelector('[data-block-card]:not([hidden])');
  await page.fill('[data-block-name]', 'Leaf');
  await page.selectOption('[data-block-base]', 'first');
  await page.click('[data-block-make]');
  sk = await sketch();
  const def = await pc(() => window.partcraft.part.sketchBlocks[0]);
  ok(sk.blocks?.length === 1 && !sk.texts && !sk.entities.some((e) => e.type === 'spline') && def.texts?.length === 1 && def.entities.some((e) => e.type === 'spline'),
    'Make block: the spline and the text are in the block: ' + await status());
  await page.click('[data-block-insert]');
  await page.fill('[data-block-angle]', '0');
  await page.fill('[data-block-scale]', '2');
  await clickSk([28, -24]);
  await page.fill('[data-block-scale]', '0.6');
  await clickSk([36, 14]);
  await key('Escape');
  await view();
  sk = await sketch();
  ok(sk.blocks.length === 3 && sk.blocks[1].scale === 2 && sk.blocks[2].scale === 0.6, 'two copies placed at scales 2 and 0.6');
  const sizes = () => pc(async () => {
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/sketch-block\.js(\?|$)/.test(n));
    const BL = await import(url);
    const w = window.partcraft, s = w.part.features.filter((f) => f.type === 'sketch').pop().sketch;
    const u = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/sketch\.js(\?|$)/.test(n));
    const S = await import(u);
    return s.blocks.map((i) => {
      const all = BL.withDerived(s), e = BL.instanceEntities(s, i);
      const q = e.filter((x) => x.type === 'spline').flatMap((x) => S.tessSpline(all, x, 24)), tx = BL.instanceTexts(s, i)[0];
      return { h: Math.max(...q.map((v) => v[1])) - Math.min(...q.map((v) => v[1])), w: Math.max(...q.map((v) => v[0])) - Math.min(...q.map((v) => v[0])), text: tx.size };
    });
  });
  const s0 = await sizes();
  ok(near(s0[1].w / s0[0].w, 2, 1e-6) && near(s0[1].h / s0[0].h, 2, 1e-6) && near(s0[2].h / s0[0].h, 0.6, 1e-6) && near(s0[1].text, 10, 1e-9) && near(s0[2].text, 3, 1e-9),
    'splines and letters follow the scale: ' + JSON.stringify(s0.map((v) => [+v.w.toFixed(2), +v.h.toFixed(2), v.text])));
  await shot('blocks-parts-placed');
  const sketchId = () => pc(() => window.partcraft.part.features.find((f) => f.type === 'sketch').id);
  await tool('exit-sketch');
  await tool('extrude');
  await built();
  const vol = () => pc(() => window.partcraft.regen.stats?.volume);
  const bad = () => pc(() => [...window.partcraft.regen.results].filter(([, x]) => x.status !== 'ok').map(([k, x]) => k + ': ' + x.message));
  const v1 = await vol();
  ok(v1 > 0 && !(await bad()).length, 'Extrude of the three copies: volume ' + v1?.toFixed(1) + ' ' + await bad());
  await shot('blocks-parts-extruded');
  // Edit block: drag a spline point
  await pc(async (id) => window.partcraft.editSketch(id), await sketchId());
  await page.click('[data-block-edit]');
  await page.waitForSelector('[data-block-editing]:not([hidden])');
  await view();
  const bsk = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.editor.sk)));
  let e = await bsk();
  const spline = e.entities.find((x) => x.type === 'spline');
  const P = (s, id) => { const q = s.entities.find((x) => x.id === id); return [q.x, q.y]; };
  const top = P(e, spline.pts[1]);
  const from = await sk2page(top), to = await sk2page([top[0], top[1] + 6]);
  await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 8 }); await page.mouse.up();
  e = await bsk();
  ok(P(e, spline.pts[1])[1] > top[1] + 4 && e.texts?.length === 1, 'in Edit block a spline point is dragged up; the text is there too');
  await shot('blocks-parts-edit');
  await page.click('[data-block-finish]');
  const s1 = await sizes();
  ok(s1.every((v, i) => v.h > s0[i].h * 1.2), 'Finish: every copy changed: ' + JSON.stringify(s1.map((v) => +v.h.toFixed(2))));
  await tool('exit-sketch');
  await built();
  const v2 = await vol();
  ok(v2 > v1 * 1.1 && !(await bad()).length, `the extrude rebuilt: volume ${v1?.toFixed(1)} -> ${v2?.toFixed(1)}`);
  // Dimension tool: the edge line of the scale-2 copy to the sketch origin
  await pc(async (id) => window.partcraft.editSketch(id), await sketchId());
  await view();
  const lineOf = (i) => pc(async (i) => {
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/sketch-block\.js(\?|$)/.test(n));
    const BL = await import(url);
    const s = window.partcraft.editor.sk, es = BL.instanceEntities(s, s.blocks[i]), l = es.find((x) => x.type === 'line');
    const q = (id) => es.find((x) => x.id === id);
    return { id: l.id, a: [q(l.p1).x, q(l.p1).y], b: [q(l.p2).x, q(l.p2).y], at: s.entities.find((x) => x.id === s.blocks[i].at) };
  }, i);
  const l0 = await lineOf(1);
  const mid = [(l0.a[0] + l0.b[0]) / 2, l0.a[1]];
  await key('d'); await clickSk(mid); await clickSk([0, 0]); await clickSk([-6, mid[1] / 2]);
  await page.waitForSelector('[data-dim-input]:not([hidden])');
  await page.fill('[data-dim-input]', '30'); await page.press('[data-dim-input]', 'Enter'); await page.waitForTimeout(150);
  await key('Escape');
  sk = await sketch();
  const dim = sk.constraints.find((c) => c.type === 'distance' && c.refs.includes(l0.id));
  const l1 = await lineOf(1);
  ok(dim && dim.value === 30 && near(Math.abs(l1.a[1]), 30, 1e-6) && near(Math.abs(l1.b[1]), 30, 1e-6),
    `Dimension from the copy's line to the origin, typed 30: the line was at y ${l0.a[1].toFixed(2)}, now ${l1.a[1].toFixed(2)}`);
  await shot('blocks-parts-dimension');
  // drag the copy by that line: the dimension holds, the copy slides along it
  const g0 = await sk2page([(l1.a[0] + l1.b[0]) / 2, l1.a[1]]), g1 = await sk2page([(l1.a[0] + l1.b[0]) / 2 + 6, l1.a[1]]);   // along the free direction (a drag against a dimension is dropped, as for any point)
  await page.mouse.move(...g0); await page.mouse.down(); await page.mouse.move(...g1, { steps: 8 }); await page.mouse.up();
  const l2 = await lineOf(1);
  ok(Math.abs(l2.a[0] - l1.a[0]) > 3 && near(l2.a[1], l1.a[1], 1e-6), `dragging the copy's line moves the copy along the dimension (x ${l1.a[0].toFixed(2)} -> ${l2.a[0].toFixed(2)})`);
  // Edit block: delete the line, close the profile with a new one, finish
  await page.click('[data-block-edit]');
  await page.waitForSelector('[data-block-editing]:not([hidden])');
  await view();
  e = await bsk();
  const line = e.entities.find((x) => x.type === 'line');
  const ea = P(e, line.p1), eb = P(e, line.p2);
  await clickSk([(ea[0] + eb[0]) / 2, ea[1]]);
  await key('Delete');
  e = await bsk();
  ok(!e.entities.some((x) => x.type === 'line'), 'in Edit block the edge line is deleted');
  const sp = e.entities.find((x) => x.type === 'spline');
  await key('l'); await clickSk(P(e, sp.pts[0])); await clickSk(P(e, sp.pts.at(-1))); await key('Escape');
  await page.click('[data-block-finish]');
  await page.waitForTimeout(400);
  const card = (await page.textContent('[data-block-lost]')).trim(), bar = await status();
  ok(/Removed/.test(card) && /30/.test(card), 'the message names the dropped dimension: "' + card + '" (status: "' + bar + '")');
  sk = await sketch();
  ok(!sk.constraints.some((c) => c.id === dim.id), 'the dimension is gone');
  await shot('blocks-parts-dropped');
  // a dimension on a point of a copy, then Save and Open: it is kept
  await view();
  const corner = await pc(async () => {
    const url = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\/sketch-block\.js(\?|$)/.test(n));
    const BL = await import(url);
    const s = window.partcraft.editor.sk, es = BL.instanceEntities(s, s.blocks[2]), sp = es.find((x) => x.type === 'spline');
    const q = es.find((x) => x.id === sp.pts[2]);
    return [q.x, q.y];
  });
  await key('d'); await clickSk(corner); await clickSk([0, 0]); await clickSk([corner[0] / 2, corner[1] + 8]);
  await page.waitForSelector('[data-dim-input]:not([hidden])');
  await page.fill('[data-dim-input]', '50'); await page.press('[data-dim-input]', 'Enter'); await page.waitForTimeout(150);
  await key('Escape');
  const kept = (await sketch()).constraints.filter((c) => c.refs.some((r) => r.includes(':')));
  ok(kept.length === 1 && kept[0].value === 50, 'a dimension on a point of the third copy: ' + JSON.stringify(kept.map((c) => [c.type, c.refs, c.value])));
  const placedAt = () => pc(() => { const f = window.partcraft.part.features.find((x) => x.type === 'sketch').sketch; return f.blocks.map((i) => { const p = f.entities.find((x) => x.id === i.at); return [+p.x.toFixed(6), +p.y.toFixed(6), i.scale]; }); });
  const before = await placedAt();
  await tool('exit-sketch');
  await built();
  const v3 = await vol();
  const [dl] = await Promise.all([page.waitForEvent('download'), pc(() => document.querySelector('[data-cmd="save"]').click())]);
  const file = await dl.path();
  const json = JSON.parse((await import('node:fs')).readFileSync(file, 'utf8'));
  ok(json.version >= 81, 'the saved file says version ' + json.version);
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await page.setInputFiles('input[data-file]', { name: dl.suggestedFilename(), mimeType: 'application/json', buffer: (await import('node:fs')).readFileSync(file) });
  await page.waitForFunction(() => window.partcraft.part.features.length === 2, null, { timeout: 15000 });
  await built();
  const after = await placedAt();
  const re = await pc(() => { const p = window.partcraft.part, s = p.features.find((x) => x.type === 'sketch').sketch; return { dims: s.constraints.filter((c) => c.refs.some((r) => r.includes(':'))).map((c) => c.value), texts: p.sketchBlocks[0].texts?.length, spline: p.sketchBlocks[0].entities.some((x) => x.type === 'spline') }; });
  const v4 = await vol();
  ok(JSON.stringify(after) === JSON.stringify(before) && re.dims[0] === 50 && re.texts === 1 && re.spline && near(v4, v3, 1e-6 * v3) && !(await bad()).length,
    'Save and Open: copies, spline, text and the dimension are kept ' + JSON.stringify(re) + ' volume ' + v4?.toFixed(1));
  await shot('blocks-parts-reopened');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
