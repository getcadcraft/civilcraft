#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 600
/**
 * browser-entity-info-fx1104.mjs: FX.1104, Entity info of a large component with a modifier stack, headless Chromium at /lab/modelcraft:
 * the Modifiers stack comes first, its head, the Add list and the first modifier are inside the panel's visible part WITHOUT scrolling, at
 * 1440 x 900 and 1280 x 800, in the classic layout and in PRO-cad1 (?workspace=pro-cad1; a test browser defaults to classic on purpose);
 * the User text box follows the stack; the selection box of a large, arrayed, scaled, radial, far-away and huge object is its true size.
 *   flock /var/lock/cmp-browser.lock node tools/modelcraft-test/browser-entity-info-fx1104.mjs      Run as root.
 */
import { ok, start } from './mw-1209-lib.mjs';
const LAYOUTS = [['classic', ''], ['PRO-cad1', '&workspace=pro-cad1']];
const SIZES = [[1440, 900], [1280, 800]];
let last;
for (let li = 0; li < LAYOUTS.length; li++) {
  const [lname, q] = LAYOUTS[li];
  const S = await start({ viewport: { width: SIZES[0][0], height: SIZES[0][1] }, url: '/lab/modelcraft?space=model' + q });
  const { page, ev, frame, shot } = S;
  await page.selectOption('[data-units]', 'm');
  const a = await ev(() => window.__box([0, 0, 0], [30, 20, 40], 'component'));
  await frame();
  await ev((a) => { window.modelcraft.host.setSel([{ t: 'i', id: a }]); document.querySelector('.mc-tools [data-act="extents"]')?.click(); }, a);
  await frame(); await frame();
  await page.waitForSelector('.mc-mods [data-mod-add]', { timeout: 10000 });
  await page.selectOption('.mc-mods [data-mod-add]', 'array'); await frame();
  await page.selectOption('.mc-mods [data-mod-add]', 'scale'); await frame(); await frame();
  for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h }); await frame(); await frame();
    const r = await ev(() => {
      const mods = document.querySelector('.mc-mods'), ut = document.querySelector('[data-user-text]');
      const add = mods.querySelector('[data-mod-add]'), first = mods.querySelector('.mc-mod .mc-mod-head');
      let sc = mods.parentElement; while (sc && !/(auto|scroll)/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
      const box = sc ? sc.getBoundingClientRect() : { top: 0, bottom: innerHeight };
      const bottom = Math.min(box.bottom, innerHeight);
      const inView = (e) => { const b = e.getBoundingClientRect(); return b.top >= box.top - 1 && b.bottom <= bottom + 1; };
      return { before: !!(mods.compareDocumentPosition(ut) & Node.DOCUMENT_POSITION_FOLLOWING), head: inView(mods.querySelector('h3')), add: inView(add), first: inView(first), headTop: Math.round(mods.getBoundingClientRect().top), addTop: Math.round(add.getBoundingClientRect().top), bottom: Math.round(bottom) };
    });
    console.log(`  ${lname} ${w}x${h}: ${JSON.stringify(r)}`);
    ok(r.before, `${lname} ${w}x${h}: the Modifiers stack comes before the User text box`);
    ok(r.head && r.add && r.first, `${lname} ${w}x${h}: the stack's head, Add and first modifier are in view without scrolling`, JSON.stringify(r));
    await shot(`1104-${lname}-${w}`);
  }
  if (li === 0) {   // part 2: the selection box is the object's true size (checked once; the box code does not depend on the layout)
    const size = (id) => ev((id) => { const m = window.modelcraft.model, d = m.def(m.root.insts.get(id).def), b = m.bbox(d); return b && [0, 1, 2].map((k) => +(b.max[k] - b.min[k]).toFixed(2)); }, id);
    const eq = (x, y) => x && x.every((v, i) => Math.abs(v - y[i]) < 0.05);
    const mod = async (t) => { await page.selectOption('.mc-mods [data-mod-add]', t); await frame(); await frame(); };
    const pick = async (id) => { await ev((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), id); await frame(); await frame(); };
    ok(eq(await size(a), [90, 20, 40]), 'a 30 x 20 x 40 m component with Array (3 in a row) and Scale 1: its box is 90 x 20 x 40, the true bounds', JSON.stringify(await size(a)));
    const far = await ev(() => window.__box([1e6, 1e6, 0], [1e6 + 10, 1e6 + 10, 10], 'group')); await pick(far);
    ok(eq(await size(far), [10, 10, 10]), 'a 10 m group a million meters from the origin: its box is 10 x 10 x 10');
    const huge = await ev(() => window.__box([0, -3000, 0], [5000, 3000, 50], 'group')); await pick(huge);
    ok(eq(await size(huge), [5000, 6000, 50]), 'a 5 km group: its box is 5000 x 6000 x 50');
    const rad = await ev(() => window.__box([50, 0, 0], [60, 10, 10], 'component')); await pick(rad); await mod('array');
    const rs = await size(rad);
    ok(rs && rs[0] < 130 && rs[1] < 130 && rs[2] === 10, 'a radial array: the box stays within the ring of copies', JSON.stringify(rs));
  }
  if (li === LAYOUTS.length - 1) last = S; else await S.browser.close();
}
await last.finish('entity-info-fx1104');
