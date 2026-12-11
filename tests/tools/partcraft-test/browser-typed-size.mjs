#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-typed-size.mjs — 0.14 MW.164: sums, fractions and units typed into PartCraft's size boxes, by real clicks and
 * keys at /lab/partcraft: the sketch dimension box (and its refusal), =width/2, a size typed while drawing, the panel's
 * length, angle and count fields, the value typed in the history, a sketch pattern's count box and fields.
 *   PC_EXACT=0 node tools/partcraft-test/browser-typed-size.mjs [--state file] [--out dir]
 *   (also run from browser-sketch-tools.mjs: run(h) takes browser-harness.mjs's helpers)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEV = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/');

export async function run(h) {
  const { page, ok, pc, built, tool, shot, near } = h;
  const S = await import(path.join(DEV, 'sketch.js'));
  const P = await import(path.join(DEV, 'part.js'));
  const F = await import('./fixtures.mjs');
  const wait = (ms = 120) => page.waitForTimeout(ms);
  const status = async () => (await page.textContent('[data-status]')).trim();
  const BOX = '[data-dim-input]', WHY = '[data-dim-why]';
  const sk2page = (p) => pc((p) => { const e = window.partcraft.editor; const r = e.canvas.getBoundingClientRect(); const [x, y] = e.toScreen(p); return [r.left + x, r.top + y]; }, p);
  const clickSk = async (p) => { const [x, y] = await sk2page(p); await page.mouse.move(x, y); await page.mouse.click(x, y); await wait(60); };
  const sketch = () => pc(() => JSON.parse(JSON.stringify(window.partcraft.part.features.find((f) => f.id === window.partcraft.editing).sketch)));
  const dimOf = async (id) => (await sketch()).constraints.find((c) => c.id === id)?.value;
  const type = async (text, key = 'Enter') => { await page.waitForSelector(BOX + ':not([hidden])'); await wait(40); await page.keyboard.type(text); await page.keyboard.press(key); await wait(); };
  // a double click on the dimension's number, as a person does it
  const reopen = async (id) => {
    await page.keyboard.press('s');
    const [x, y] = await pc((id) => { const e = window.partcraft.editor; e.draw(); const b = e.dimBoxes.find((q) => q.id === id), r = e.canvas.getBoundingClientRect(); return [r.left + b.x + b.w / 2, r.top + b.y + b.h / 2]; }, id);
    await page.mouse.dblclick(x, y);
    await page.waitForSelector(BOX + ':not([hidden])');
    await wait(60);
  };

  console.log('\n== typed sizes: the sketch dimension box');
  await page.click('[data-cmd="new"]');
  if (await page.$('dialog[open]')) await page.click('dialog[open] button[data-key="discard"]');
  await page.waitForFunction(() => window.partcraft.part.features.length === 0);
  await page.click('[data-plane="top"]');
  await tool('sketch');
  await page.waitForFunction(() => window.partcraft.mode === 'sketch');
  await pc(() => window.partcraft.editor.setView({ cx: 30, cy: 15, s: 6 }));
  await page.keyboard.press('r');
  await clickSk([0, 0]); await clickSk([40, 20]);
  await page.keyboard.press('d');
  await clickSk([20, 0]); await clickSk([20, -8]);
  await type('20+5');
  const id = (await sketch()).constraints.filter((c) => c.type === 'distance' || c.type === 'hdistance').at(-1)?.id;
  ok(id && (await dimOf(id)) === 25, `20+5 on a rectangle's side: ${id && (await dimOf(id))}`);
  for (const [text, want] of [['(30-4)/2', 13], ['1 1/2in', 38.1], ['3 cm', 30], ['1 1/2 in', 38.1], ['R5', 5], ['⌀12', 12], ['12.5mm', 12.5], ['3/4', 0.75]]) {
    await reopen(id); await type(text);
    const got = await dimOf(id);
    ok(got === want && await page.isHidden(BOX), `${text} → ${want} (got ${got})`);
  }
  await reopen(id); await type('2 +');
  const why = (await page.isVisible(WHY)) ? await page.textContent(WHY) : '';
  ok(await page.isVisible(BOX) && why === "Could not read '2 +'." && (await dimOf(id)) === 0.75, `"2 +": the box stays open and says "${why}"`);
  await shot('mw164-01-refused');
  await page.keyboard.press('Escape'); await wait();
  ok(await page.isHidden(BOX) && await page.isHidden(WHY) && (await dimOf(id)) === 0.75, 'Esc: the box and the reason go, the dimension keeps 0.75');
  await reopen(id); await type('2in*3mm');
  ok((await page.textContent(WHY)) === 'Units cannot be multiplied.', '2in*3mm: "Units cannot be multiplied."');
  await page.keyboard.press('Control+a'); await page.keyboard.type('4'); 
  ok(await page.isHidden(WHY), 'typing again takes the reason away');
  await page.keyboard.press('Enter'); await wait();
  ok((await dimOf(id)) === 4, 'and Enter then sets 4');

  console.log('\n== typed sizes: =width/2 still links');
  await page.click('#pc-tab-params');
  await page.fill('[data-new-name]', 'width'); await page.fill('[data-new-expr]', '60'); await page.press('[data-new-expr]', 'Enter'); await wait();
  await page.click('#pc-tab-props');
  await reopen(id); await type('=width/2'); await built(); await wait();
  const links = await pc(() => window.partcraft.part.params?.links || []);
  ok(links.some((l) => l.expr === 'width/2') && (await dimOf(id)) === 30, `=width/2 links the dimension (30): ${JSON.stringify(links.map((l) => l.expr))}`);

  console.log('\n== typed sizes: while drawing');
  const before = (await sketch()).entities.filter((e) => e.type === 'point').length;
  await page.keyboard.press('r');
  await clickSk([50, 0]);
  const [mx, my] = await sk2page([58, 9]); await page.mouse.move(mx, my);
  await page.keyboard.press('(');
  await type('30-4)/2', 'Tab');
  await type('1/2in');
  let sk = await sketch();
  const pts = sk.entities.filter((e) => e.type === 'point').slice(before).map((p) => S.pointXY(sk, p.id));
  const span = (k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
  ok(pts.length >= 4 && near(span(0), 13, 1e-9) && near(span(1), 12.7, 1e-9), `a rectangle typed as (30-4)/2 by 1/2in is ${span(0)} × ${span(1)}`);

  console.log('\n== typed sizes: a sketch pattern, its count box and panel fields');
  await page.keyboard.press('c');
  await clickSk([20, 35]); await clickSk([22, 35]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('s');
  await clickSk([22, 35]);
  await page.click('[data-sketch-menu] > summary'); await page.click('[data-sketch-menu] [data-cmd="tool-lpattern"]');
  await clickSk([40, 35]); await clickSk([46, 35]);
  await type('1+2');
  const circles = async () => (await sketch()).entities.filter((e) => e.type === 'circle').length;
  ok((await circles()) === 3, `the copies box takes 1+2: ${await circles()} circles`);
  await page.keyboard.press('s');
  await clickSk([26, 37]);   // the top of the first copy
  const countSel = await pc(() => { for (const l of document.querySelectorAll('[data-props] label')) if (/^(Count|Copies)/.test(l.textContent.trim())) return l.htmlFor || l.control?.id || l.querySelector('input')?.id || l.nextElementSibling?.id; return null; });
  if (countSel) {
    const f = '#' + countSel;
    await page.fill(f, '2+2'); await page.press(f, 'Enter'); await built(); await wait(250);
    ok((await circles()) === 4, `the panel's count field (not linked to parameters) takes 2+2: ${await circles()} circles`);
  } else ok(false, 'the pattern panel shows a count field: ' + (await page.textContent('[data-props]')).slice(0, 300));
  await tool('exit-sketch'); await built();

  console.log('\n== typed sizes: the Properties panel and the history');
  const pt = P.newPart('Block');
  const b = F.blockSketch(40, 20);
  const s1 = P.addFeature(pt, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
  const ex = P.addFeature(pt, 'extrude', { sketch: s1.id, depth: 10 });
  const lp = P.addFeature(pt, 'lpattern', { seeds: [ex.id], dir: { kind: 'world', axis: 'x' }, count: 2, spacing: 60 });
  await pc((t) => window.partcraft.openText(t, 'Block.partcraft.json'), JSON.stringify(pt));
  await built();
  const feature = (fid) => pc((fid) => ({ ...window.partcraft.part.features.find((f) => f.id === fid) }), fid);
  const box = (fid, k) => `[data-param-key="${fid}.${k}"]`;
  const enter = async (sel, text) => { await page.fill(sel, text); await page.press(sel, 'Enter'); await built(); await wait(200); };
  await page.click(`.pc-tree [data-id="${ex.id}"]`);
  await enter(box(ex.id, 'depth'), '25.4*2');
  ok((await feature(ex.id)).depth === 50.8 && (await page.inputValue(box(ex.id, 'depth'))) === '50.8', `Extrude's depth takes 25.4*2 and shows ${await page.inputValue(box(ex.id, 'depth'))}`);
  await enter(box(ex.id, 'depth'), '50+0.8');
  ok((await page.inputValue(box(ex.id, 'depth'))) === '50.8', 'a sum equal to the old depth still shows as its result');
  await enter(box(ex.id, 'taper'), '90/2');
  ok((await feature(ex.id)).taper === 45, `an angle field takes 90/2: ${(await feature(ex.id)).taper}`);
  await enter(box(ex.id, 'taper'), '45°');
  ok((await feature(ex.id)).taper === 45, '45° is read as before');
  await enter(box(ex.id, 'taper'), '1in');
  ok((await feature(ex.id)).taper === 45 && /takes degrees, not a length/.test(await status()), `an angle field refuses 1in: "${await status()}"`);
  await enter(box(ex.id, 'taper'), '0');
  await page.click(`.pc-tree [data-id="${lp.id}"]`);
  await enter(box(lp.id, 'count'), '5/2');
  const said = await status();
  ok((await feature(lp.id)).count === 2 && (await page.inputValue(box(lp.id, 'count'))) === '2' && /whole number \(it came out 2\.5\)/.test(said), `a count field refuses 5/2: "${said}"`);
  await shot('mw164-02-count');
  await enter(box(lp.id, 'count'), '2+2');
  ok((await feature(lp.id)).count === 4, `a pattern count of 2+2 gives ${(await feature(lp.id)).count}`);
  await enter(box(lp.id, 'spacing'), '2 1/2in');
  ok((await feature(lp.id)).spacing === 63.5, `spacing 2 1/2in gives ${(await feature(lp.id)).spacing}`);
  await page.dblclick(`.pc-tree [data-id="${ex.id}"] .pc-node-val`);
  await page.waitForSelector('.pc-node-edit');
  await page.fill('.pc-node-edit', '1in + 2mm'); await page.press('.pc-node-edit', 'Enter'); await built(); await wait(200);
  ok((await feature(ex.id)).depth === 27.4, `the value typed in the history, 1in + 2mm: ${(await feature(ex.id)).depth}`);
  await shot('mw164-03-history');
  const real = h.problems.filter((p) => !/status of 429/.test(p));   // the site's own rate limit, not the app
  ok(real.length === 0, 'typed sizes: no console errors' + (real.length ? ':\n    ' + real.join('\n    ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
