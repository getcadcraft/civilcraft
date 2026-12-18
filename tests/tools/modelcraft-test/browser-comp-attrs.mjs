#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 280
/**
 * browser-comp-attrs.mjs: components with attributes and formulas at /lab/modelcraft. A cabinet made of parts: the attribute table and the
 * rules typed in Attributes…, Options… (width, height, doors), two copies with different widths, the Scale tool's width grip, save and open,
 * and a copy kept under My shapes placed in another model.
 *   tools/gpu-remote/run.sh --session mw979 --lab -- tools/modelcraft-test/browser-comp-attrs.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw979');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d !== '' ? '  [' + d + ']' : '')); };
const errors = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} delete window.showSaveFilePicker; delete window.showOpenFilePicker; });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const limited = (m) => /status of 429/.test(m.text()) && /\/api\/(account\/library-session|library\/connect-auto)/.test(m.location().url);
  page.on('console', (m) => { if (m.type() === 'error' && !limited(m) && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  const ready = async () => {
    await page.goto(BASE + '/lab/modelcraft', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.ccInput?.current(), null, { timeout: 90000 });
    await page.evaluate(() => window.ccInput.setStyle('modelcraft'));
    await page.waitForLoadState('networkidle').catch(() => {});   // window.modelcraft is there before start-up has finished
    await page.waitForTimeout(1000);
  };
  await ready();
  console.log(await machine(page));
  const ev = (fn, a) => page.evaluate(fn, a);
  const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
  const wait = (ms = 400) => page.waitForTimeout(ms);

  // a cabinet in millimeters: two sides 18 thick, one shelf, a door; 600 wide, 300 deep, 800 high
  await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const base = (Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js');
    const M = await import(base);
    const mc = window.modelcraft, m = mc.model;
    m.change('cabinet', (x) => {
      x.units = 'mm';
      const T = (p) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p[0] / 1000, p[1] / 1000, p[2] / 1000, 1];
      const box = (w, d, h, name) => {
        const g = x.newDef('group', name), P = (a, b, c) => [a / 1000, b / 1000, c / 1000], q = (...pts) => M.addPolygon(g, pts);
        q(P(0, 0, 0), P(0, d, 0), P(w, d, 0), P(w, 0, 0)); q(P(0, 0, h), P(w, 0, h), P(w, d, h), P(0, d, h));
        q(P(0, 0, 0), P(w, 0, 0), P(w, 0, h), P(0, 0, h)); q(P(w, 0, 0), P(w, d, 0), P(w, d, h), P(w, 0, h));
        q(P(w, d, 0), P(0, d, 0), P(0, d, h), P(w, d, h)); q(P(0, d, 0), P(0, 0, 0), P(0, 0, h), P(0, d, h));
        return g;
      };
      const c = x.newDef('component', 'Cabinet');
      const at = (def, p, name) => { const id = x.place(c, def.id, T(p)); c.insts.get(id).name = name; };
      const side = box(18, 300, 800, 'Side');
      at(side, [0, 0, 0], 'Left'); at(side, [582, 0, 0], 'Right');
      at(box(564, 300, 18, 'Shelf'), [18, 0, 200], 'Shelf');
      at(box(600, 18, 800, 'Door'), [0, -18, 0], 'Door');
      window.__iid = x.place(x.root, c.id, T([0, 0, 0]));
    });
    mc.afterHistory(); mc.host.setSel([{ t: 'i', id: window.__iid }]); mc.host.changed();
  });
  await ev(() => window.modelcraft.cam.set({ eye: [2.2, -3.2, 2.2], target: [0.4, 0, 0.6], fov: 35, persp: true }));
  await wait(700);
  const info = (iid) => ev((iid) => {
    const m = window.modelcraft.model, i = m.root.insts.get(iid ?? window.__iid), d = m.def(i.def);
    const parts = [...d.insts.values()].map((p) => { const b = m.bbox(m.def(p.def), p.m); return { name: p.name, hidden: !!p.hidden, color: p.color || '', w: Math.round((b.max[0] - b.min[0]) * 1e4) / 10, h: Math.round((b.max[2] - b.min[2]) * 1e4) / 10, x: Math.round(b.min[0] * 1e4) / 10 }; });
    const bb = m.bbox(d, i.m);
    return { parts, values: d.dyn?.values || {}, size: [0, 1, 2].map((k) => Math.round((bb.max[k] - bb.min[k]) * 1e4) / 10), m0: i.m[0], min: bb.min };
  }, iid);
  const sel = (iid) => ev((iid) => { const mc = window.modelcraft; mc.tools.set('select'); mc.host.setSel([{ t: 'i', id: iid ?? window.__iid }]); mc.host.changed(); }, iid);
  const button = (name) => page.getByRole('button', { name, exact: true });

  // the table and the rules, typed
  await button('Attributes…').click();
  await page.click('[data-add-sizes]');
  const first = page.locator('[data-attr-rows] .mc-attr-row').first();
  await first.locator('[data-a-label]').fill('Cabinet width');
  await first.locator('[data-a-max]').fill('2000');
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
  await addRule('Right', 'pos.x', 'width - 18');
  await addRule('Shelf', 'size.x', 'width - 2 * 18mm');
  await addRule('Shelf', 'copies.z', 'shelves');
  await addRule('Shelf', 'spacing.z', '(height - 18) / (shelves + 1)');
  await addRule('Door', 'size.x', 'width');
  await addRule('Door', 'hidden', 'doors = none');
  await addRule('Door', 'material', 'finish = oak ? #b08050 : #ffffff');
  // a wrong formula is refused and nothing changes
  await addRule('Left', 'size.x', 'alert(1)');
  await page.click('dialog button[type="submit"]');
  const refusal = await page.textContent('[data-attrs-error]');
  ok(/No function called/.test(refusal) && (await page.isVisible('[data-attrs-error]')), 'a formula that is not arithmetic is refused with a reason', refusal);
  await page.locator('[data-rule-rows] .mc-attr-row').last().getByText('Remove').click();
  await shot('1-attributes');
  await page.click('dialog button[type="submit"]');
  await page.waitForSelector('dialog[open]', { state: 'detached' });
  await wait();
  let got = await info();
  ok(got.parts.filter((p) => p.name === 'Shelf').length === 2 && got.size[0] === 600, 'applied: at 800 high the rule gives two shelves', JSON.stringify(got.size));

  // Options: width 900, height 2000, no door
  const options = async (vals) => {
    await button('Options…').click();
    for (const [k, v] of Object.entries(vals)) {
      const box = page.locator('dialog [data-opt="' + k + '"]');
      if (k === 'doors' || k === 'finish') await box.selectOption(v); else await box.fill(v);
    }
    await page.click('dialog button[type="submit"]');
    await page.waitForSelector('dialog[open]', { state: 'detached' });
    await wait();
  };
  await button('Options…').click();
  await page.fill('dialog [data-opt="width"]', '5000'); await page.click('dialog button[type="submit"]');
  const over = await page.textContent('[data-attrs-error]');
  ok(/Cabinet width: this must be at most 2000 mm/.test(over) && (await page.textContent('dialog label[for="mc-opt-0"]')) === 'Cabinet width', 'the label shows in Options and a value over the limit is refused', over);
  await page.click('dialog button[data-key="cancel"]');
  await options({ width: '900' });
  got = await info();
  const shelves = () => got.parts.filter((p) => p.name === 'Shelf');
  ok(got.parts.filter((p) => p.name === 'Left' || p.name === 'Right').every((p) => p.w === 18) && shelves().every((p) => p.w === 864 && p.x === 18), 'width 900: sides stay 18, shelves 864 wide', shelves().map((p) => p.w).join());
  await options({ height: '2000' });
  got = await info();
  ok(shelves().length === 5 && got.size[2] === 2000 && shelves().every((p) => p.w === 864 && p.h === 18), 'height 2000: five shelves', shelves().length);
  ok(!got.parts.find((p) => p.name === 'Door').hidden, 'the door shows');
  await options({ doors: 'none' });
  got = await info();
  ok(got.parts.find((p) => p.name === 'Door').hidden, 'doors: none hides the door');
  await wait(400); await shot('2-options');
  await button('Options…').click(); await shot('2b-options-box'); await page.click('dialog button[data-key="cancel"]');

  // two copies with different widths
  const second = await ev(() => {
    const mc = window.modelcraft, m = mc.model, i = m.root.insts.get(window.__iid);
    let id;
    m.change('copy', (x) => { const mm = i.m.slice(); mm[12] += 1.5; id = x.place(x.root, i.def, mm); });
    mc.afterHistory(); return id;
  });
  await sel(second); await wait();
  await options({ width: '500', doors: 'one', finish: 'oak' });
  const a = await info(), b = await info(second);
  ok(a.size[0] === 900 && b.size[0] === 500 && b.parts.find((p) => p.name === 'Shelf').w === 464 && b.parts.find((p) => p.name === 'Door').color === '#b08050', 'two copies with different widths live side by side', a.size[0] + ' / ' + b.size[0]);

  // Scale: pull the width grip (the middle of the +red side) of the first copy
  await sel(); await ev(() => window.modelcraft.tools.set('scale'));
  await wait();
  const at = await ev(() => {
    const mc = window.modelcraft, tool = mc.tools.tool, cam = mc.cam, vp = cam.viewProj();
    const grips = tool.grips, max = Math.max(...grips.map((g) => g.p[0]));
    const g = grips.find((q) => q.p[0] === max && q.mask[0] && !q.mask[1] && !q.mask[2]);
    const r = document.querySelector('canvas').getBoundingClientRect();
    const p2 = (p) => { const s = cam.project(p, vp); return [s[0] + r.left, s[1] + r.top]; };
    return { from: p2(g.p), to: p2([g.p[0] + 0.45, g.p[1], g.p[2]]) };
  });
  await page.mouse.move(...at.from); await wait(150);
  await page.mouse.down(); await page.mouse.up(); await wait(150);
  await page.mouse.move(at.to[0], at.to[1], { steps: 6 }); await wait(400);
  await shot('3-scale-preview');
  await page.mouse.down(); await page.mouse.up(); await wait(500);
  got = await info();
  ok(got.size[0] > 1100 && got.values.width && got.m0 === 1, 'the Scale grip changes the width attribute', got.values.width + ' / ' + got.size[0]);
  ok(got.parts.filter((p) => p.name === 'Left' || p.name === 'Right').every((p) => p.w === 18) && shelves().every((p) => Math.abs(p.w - (got.size[0] - 36)) < 0.2) && shelves().length === 5, 'nothing is distorted', shelves()[0].w);
  await shot('4-scaled');
  ok(await ev(() => document.body.innerText.includes('parts were made again instead of being scaled')), 'the app says the Scale tool changed the attributes');
  const width = got.size[0];

  // save, reopen
  await ev(() => window.modelcraft.tools.set('select'));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  const file = path.join(OUT, 'cabinet.modelcraft');
  await dl.saveAs(file);
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok((json.defs || []).some((d) => d.attrs?.rules?.length === 7) && json.defs.some((d) => d.dyn?.values?.width), 'the file holds the table and each copy\'s values');
  await ready();
  await ev((j) => { const mc = window.modelcraft; mc.model.load(j); mc.afterHistory(); window.__iid = [...mc.model.root.insts.keys()][0]; }, json);
  await sel(); await wait(600);
  got = await info();
  await button('Options…').click();
  ok(got.size[0] === width && (await page.inputValue('dialog [data-opt="height"]')) === '2000 mm' && (await page.inputValue('dialog [data-opt="doors"]')) === 'none', 'reopened: sizes and options are kept', got.size[0]);
  await page.click('dialog button[data-key="cancel"]');

  // keep under My shapes, place in another model
  await sel(); await ev(() => window.modelcraft.tools.set('shapes'));
  await page.click('[data-sh-group="mine"]');
  await page.fill('[data-sh-keep-name]', 'MW979 cabinet');
  await ev(() => { const mc = window.modelcraft; mc.host.setSel([{ t: 'i', id: window.__iid }]); });
  await page.click('[data-sh-keep-btn]');
  await wait();
  await ready();
  const empty = await ev(() => window.modelcraft.model.root.insts.size);
  await ev(() => window.modelcraft.tools.set('shapes'));
  await page.click('[data-sh-group="mine"]');
  await page.getByRole('button', { name: 'MW979 cabinet', exact: true }).first().click();
  const r = await ev(() => { const b = document.querySelector('canvas').getBoundingClientRect(); return [b.left + b.width * 0.55, b.top + b.height * 0.6]; });
  await page.mouse.move(...r); await wait(200);
  await page.mouse.down(); await page.mouse.up(); await wait(700);
  const placed = await ev(() => {
    const m = window.modelcraft.model;
    for (const [id, i] of m.root.insts) { const d = m.def(i.def); if (d?.dyn) return { id, attrs: m.def(d.dyn.src)?.attrs?.list.length, values: d.dyn.values }; }
    return { n: m.root.insts.size };
  });
  ok(placed.attrs === 6 && placed.values?.height === '2000 mm', 'kept under My shapes and placed in another model: attributes come along', 'was ' + empty + ' ' + JSON.stringify(placed));
  if (placed.id) {
    await ev((id) => { window.__iid = id; }, placed.id);
    await sel(); await wait();
    await options({ width: '700 mm' });
    got = await info();
    ok(shelves().every((p) => p.w === 664), 'and they work there', shelves()[0]?.w);
  }
  await wait(400); await shot('5-my-shapes');
  ok(!errors.length, 'no page errors', errors.slice(0, 4).join(' | '));
} catch (e) {
  fail++; console.log('  FAIL ' + e.message);
  console.log('page errors: ' + errors.slice(0, 6).join(' | '));
} finally {
  await browser.close();
}
console.log(`\n${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
