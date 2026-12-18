#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 280
/**
 * shots-comp-attrs.mjs: follows the tutorial modelcraft/components-with-attributes by hand in the lab build (PRO-cad1 Ribbon layout):
 * draws the cabinet's parts with the tools and typed sizes, types the attributes and rules, checks what comes out and takes the step
 * pictures (tmp/shots/mw979doc/*.png; converted to webp in assets/help/img/modelcraft/).
 *   tools/gpu-remote/run.sh --session mw979doc --lab -- tools/modelcraft-test/shots-comp-attrs.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw979doc');
fs.mkdirSync(OUT, { recursive: true });
let fail = 0;
const ok = (c, m, d = '') => { if (!c) fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d !== '' ? '  [' + d + ']' : '')); };
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/lab/modelcraft?shot=1&shotv=0.16&workspace=pro-cad1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
  await page.waitForLoadState('networkidle').catch(() => {});
  const wait = (ms = 500) => page.waitForTimeout(ms);
  await wait(1500);
  const ev = (fn, a) => page.evaluate(fn, a);
  const tidy = async () => {
    for (const s of ['[data-guide-close]', 'button:has-text("No thanks")']) await page.locator(s).first().click({ timeout: 1200 }).catch(() => {});
    await ev(() => document.querySelectorAll('.nh-offer').forEach((n) => n.remove()));
  };
  await tidy();
  await page.locator('select').filter({ hasText: 'ft and in' }).last().selectOption({ label: 'mm' });   // the picker at the bottom right
  await wait(500);
  await page.getByRole('button', { name: 'Collide', exact: true }).last().click();   // parts must be able to touch and overlap
  const btn = (name) => page.getByRole('button', { name, exact: true }).first();
  const view = (eye, target) => ev(([eye, target]) => window.modelcraft.cam.set({ eye, target, fov: 35, persp: true }), [eye, target]).then(() => wait(600));
  const at = (p) => ev((p) => { const mc = window.modelcraft, s = mc.cam.project(p, mc.cam.viewProj()), r = document.querySelector('[data-over]').getBoundingClientRect(); return [s[0] + r.left, s[1] + r.top]; }, p);
  const move = async (p) => { await page.mouse.move(...(await at(p)), { steps: 4 }); await wait(250); };
  const click = async (p) => { await move(p); await page.mouse.down(); await page.mouse.up(); await wait(350); };
  const type = async (s) => { await page.keyboard.type(s); await wait(150); await page.keyboard.press('Enter'); await wait(700); };
  const tool = (t) => ev((t) => window.modelcraft.tools.set(t), t).then(() => wait(250));
  const boxes = () => ev(() => { const m = window.modelcraft.model; return [...m.root.insts.values()].map((i) => { const b = m.bbox(m.def(i.def), i.m); return [...b.min, ...b.max.map((v, k) => v - b.min[k])].map((v) => Math.round(v * 1000)); }); });

  /* a part: draw its footprint, pull it up, group it, then Move its corner to the exact point */
  const part = async (name, wdh, to, from) => {
    const [w, d, h] = wdh.map((v) => v / 1000), o = from;
    await view([o[0] + 0.55, o[1] - 0.75, 1.15], [o[0] + 0.12, o[1] + 0.12, 0.2]);
    await btn('Rectangle').click(); await wait(300);
    await click([o[0], o[1], 0]);
    await move([o[0] + 0.05, o[1] + 0.05, 0]);
    await type(`${wdh[0]}mm,${wdh[1]}mm`);
    const a = await ev(() => { const g = window.modelcraft.model.root; const xs = [...g.verts.values()].map((v) => v.p || v); return [0, 1].map((k) => Math.min(...xs.map((p) => p[k]))); }).catch(() => null);
    const c = a && Number.isFinite(a[0]) ? a : [o[0], o[1]];
    await btn('Push/pull').click(); await wait(300);
    await view([o[0] + w / 2 + 0.2, o[1] - 0.25, 0.6], [o[0] + w / 2, o[1] + d / 2, 0]);
    await click([c[0] + w / 2, c[1] + d / 2, 0]);
    await move([c[0] + w / 2, c[1] + d / 2, 0.4]);
    await type(`${wdh[2]}mm`);
    await btn('Select').click(); await wait(300);
    await view([o[0] + 1.3, o[1] - 2.0, 2.0], [o[0] + 0.3, o[1] + 0.15, 0.3]);
    await page.mouse.click(...(await at([c[0] + w / 2, c[1] + d / 2, h])), { clickCount: 3 }); await wait(400);
    await page.getByRole('button', { name: /^Make group/ }).first().click(); await wait(600);
    const nameBox = page.getByLabel('Name', { exact: true }).first();
    await nameBox.fill(name); await nameBox.press('Enter'); await wait(400);
    if (to) {
      await btn('Move').click(); await wait(300);
      await view([c[0] - 0.25, c[1] - 0.45, 0.4], [c[0] + 0.02, c[1], 0]);
      await click([c[0], c[1], 0]);
      await move([c[0] + 0.05, c[1], 0]);
      await type(`[${to.map((v) => v + 'mm').join(',')}]`);
      await btn('Select').click(); await wait(300);
      await page.keyboard.press('Escape'); await wait(300);
    }
  };
  await part('Left side', [18, 300, 800], null, [0, 0]);
  await part('Right side', [18, 300, 800], [582, 0, 0], [1.2, 0]);
  await part('Shelf', [564, 300, 18], [18, 0, 200], [1.2, 0]);
  await part('Door', [600, 18, 800], [0, -18, 0], [1.2, 0]);
  const b = await boxes();
  ok(JSON.stringify(b) === JSON.stringify([[0, 0, 0, 18, 300, 800], [582, 0, 0, 18, 300, 800], [18, 0, 200, 564, 300, 18], [0, -18, 0, 600, 18, 800]]), 'the four parts are drawn and placed as the tutorial says', JSON.stringify(b));

  await page.keyboard.press('Control+a'); await wait(500);
  await page.getByRole('button', { name: /^Make component/ }).first().click(); await wait(800);
  const nameBox = page.getByLabel('Name', { exact: true }).first();
  await nameBox.fill('Cabinet'); await nameBox.press('Enter'); await wait(700);

  let rings = [];
  const ring = async (loc, n) => {
    const r = await loc.first().boundingBox().catch(() => null);
    if (!r) { ok(false, 'no control to ring for step ' + n); return; }
    await ev(({ r, n }) => {
      const mk = (css, text) => { const d = document.createElement('div'); d.setAttribute('data-hw-ring', ''); d.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;' + css; if (text) d.textContent = text; (document.querySelector('dialog[open]') || document.body).appendChild(d); };
      mk(`border:3px solid #e8590c;border-radius:6px;box-shadow:0 0 0 2px rgba(255,255,255,.85);left:${r.x - 4}px;top:${r.y - 4}px;width:${r.width + 8}px;height:${r.height + 8}px;box-sizing:border-box`);
      mk(`width:46px;height:46px;border-radius:50%;background:#e8590c;color:#fff;border:3px solid #fff;box-sizing:border-box;box-shadow:0 2px 6px rgba(0,0,0,.45);font:700 26px/40px Arial,sans-serif;text-align:center;left:${Math.max(4, r.x - 44)}px;top:${Math.max(4, r.y - 40)}px`, String(n));
    }, { r, n });
  };
  const shot = async (n) => {
    await page.screenshot({ path: path.join(OUT, n + '.png') });
    await ev(() => document.querySelectorAll('[data-hw-ring]').forEach((x) => x.remove()));
  };
  const front = () => view([1.7, -2.6, 1.5], [0.3, 0.1, 0.42]);
  await tidy(); await front();
  await ring(btn('Attributes…'), 1); await shot('1');

  await btn('Attributes…').click();
  await page.click('[data-add-sizes]');
  const addAttr = async (name, kind, text, choices) => {
    await page.click('[data-add-attr]');
    const row = page.locator('[data-attr-rows] .mc-attr-row').last();
    await row.locator('[data-a-name]').fill(name);
    await row.locator('[data-a-kind]').selectOption(kind);
    await row.locator('[data-a-text]').fill(text);
    if (choices) await row.locator('[data-a-choices]').fill(choices);
  };
  await addAttr('shelves', 'number', 'floor(height / 400mm)');
  await addAttr('doors', 'choice', 'one', 'one, none');
  await addAttr('finish', 'choice', 'white', 'white, oak');
  const addRule = async (part, prop, text) => {
    await page.click('[data-add-rule]');
    const row = page.locator('[data-rule-rows] .mc-attr-row').last();
    await row.locator('[data-r-part]').selectOption({ label: part });
    await row.locator('[data-r-prop]').selectOption(prop);
    await row.locator('[data-r-text]').fill(text);
  };
  await addRule('Right side', 'pos.x', 'width - 18mm');
  await addRule('Shelf', 'size.x', 'width - 36mm');
  await addRule('Shelf', 'pos.z', '(height - 18mm) / (shelves + 1)');
  await addRule('Shelf', 'copies.z', 'shelves');
  await addRule('Shelf', 'spacing.z', '(height - 18mm) / (shelves + 1)');
  await addRule('Door', 'size.x', 'width');
  await addRule('Door', 'hidden', 'doors = none');
  await addRule('Door', 'material', 'finish = oak ? #b08050 : #ffffff');
  await ring(page.locator('dialog button[type="submit"]'), 2); await shot('2');
  await page.click('dialog button[type="submit"]');
  await page.waitForSelector('dialog[open]', { state: 'detached' }); await wait(900);

  const info = () => ev(() => {
    const mc = window.modelcraft, m = mc.model, id = mc.host.sel[0]?.id, i = m.root.insts.get(id), d = m.def(i.def), bb = m.bbox(d, i.m);
    const parts = [...d.insts.values()].map((p) => { const b = m.bbox(m.def(p.def), p.m); return { name: p.name || m.def(p.def).name, hidden: !!p.hidden, color: p.color || '', box: [...b.min, ...b.max.map((v, k) => v - b.min[k])].map((v) => Math.round(v * 1000)) }; });
    return { size: bb.max.map((v, k) => Math.round((v - bb.min[k]) * 1000)), parts };
  });
  const options = async (vals) => {
    await btn('Options…').click();
    for (const [k, v] of Object.entries(vals)) {
      const f = page.locator('dialog [data-opt="' + k + '"]');
      if (k === 'doors' || k === 'finish') await f.selectOption(v); else await f.fill(v);
    }
    await page.click('dialog button[type="submit"]');
    await page.waitForSelector('dialog[open]', { state: 'detached' }); await wait(800);
  };
  let got = await info();
  ok(got.parts.filter((p) => p.name === 'Shelf').map((p) => p.box[2]).join() === '261,521', 'applied: two shelves, evenly spaced', JSON.stringify(got.parts.map((p) => p.box)));
  await options({ width: '900', height: '2000', doors: 'none' });
  got = await info();
  const sh = got.parts.filter((p) => p.name === 'Shelf');
  ok(got.size[0] === 900 && got.size[2] === 2000 && sh.length === 5 && sh.every((p) => p.box[3] === 864), 'width 900, height 2000, no door: five shelves 864 wide', JSON.stringify(got));
  ok(got.parts.filter((p) => p.name.endsWith('side')).every((p) => p.box[3] === 18 && p.box[5] === 2000), 'sides 18 thick and full height');
  await tidy(); await view([3.3, -4.6, 2.3], [0.45, 0.1, 0.95]);
  await ring(btn('Options…'), 3); await shot('3');

  await tool('scale');
  const g = await ev(() => { const t = window.modelcraft.tools.tool, max = Math.max(...t.grips.map((q) => q.p[0])); return t.grips.find((q) => q.p[0] === max && q.mask[0] && !q.mask[1] && !q.mask[2]).p; });
  await click(g);
  await move([g[0] + 0.45, g[1], g[2]]);
  await ring(btn('Scale'), 4); await shot('4');
  await page.mouse.down(); await page.mouse.up(); await wait(700);
  got = await info();
  ok(got.size[0] > 1100 && got.parts.filter((p) => p.name.endsWith('side')).every((p) => p.box[3] === 18), 'the Scale grip changes the width, sides stay 18', got.size.join());
  await page.keyboard.press('Control+z'); await wait(700);
  await tool('select');

  // a run of cabinets: copies along red, each with its own options
  const made = await ev(() => {
    const mc = window.modelcraft, m = mc.model, i = [...m.root.insts.values()][0], ids = [mc.host.sel[0]?.id ?? [...m.root.insts.keys()][0]];
    for (let n = 1; n < 6; n++) m.change('copy', (x) => { const mm = i.m.slice(); mm[12] = n * 2; ids.push(x.place(x.root, i.def, mm)); });
    mc.afterHistory(); return ids;
  });
  const run = [['600', '800', 'one', 'oak'], ['900', '2000', 'none', 'white'], ['450', '2000', 'one', 'oak'], ['900', '1200', 'none', 'white'], ['600', '2000', 'one', 'white'], ['900', '800', 'one', 'oak']];
  let x = 0;
  for (let n = 0; n < made.length; n++) {
    await ev((id) => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id }]); mc.host.changed(); }, made[n]); await wait(300);
    await options({ width: run[n][0], height: run[n][1], doors: run[n][2], finish: run[n][3] });
    await ev(([id, x]) => { const mc = window.modelcraft, m = mc.model; m.change('place', () => { const i = m.root.insts.get(id), b = m.bbox(m.def(i.def), i.m), mm = i.m.slice(); mm[12] += x - b.min[0]; mm[13] += 0; i.m = mm; }); mc.afterHistory(); }, [made[n], x]);
    x += Number(run[n][0]) / 1000 + 0.002;
  }
  await ev((id) => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id }]); mc.host.changed(); }, made[1]);
  await tidy(); await view([x / 2 + 3.6, -6.2, 2.7], [x / 2, 0, 0.85]); await wait(800);
  await shot('5');
  ok((await ev(() => window.modelcraft.model.root.insts.size)) === 6, 'six copies side by side, each its own options');
} catch (e) {
  fail++; console.log('  FAIL ' + e.message);
  for (const pg of browser.contexts()[0]?.pages() || []) await pg.screenshot({ path: path.join(OUT, 'failed.png') }).catch(() => {});
} finally {
  await browser.close();
}
console.log(`\n${fail} failed`);
process.exit(fail ? 1 : 0);
