#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * shots-mw497-own-psets.mjs: the pictures for "Property sets of your own" (help topic edit-ifc-properties, MW.497, lab), PRO-cad1 layout.
 * A new building, one wall with ten doors, the set Handover, one fill for all, Color by Checked.
 *   flock /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/shots-mw497-own-psets.mjs
 * Writes tmp/shots/edit-ifc-properties-<n>.png in the results folder; convert to public_html/assets/help/img/bimcraft/*.webp
 * (listed in assets/help/img/shots.d/bimcraft-own-psets.json).
 */
import fs from 'node:fs';
import { launch, labCookie } from '../gpu-remote/browser.mjs';

const OUT = 'tmp/shots';
fs.mkdirSync(OUT, { recursive: true });
const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'my-script'), [method, params, ++id]);
const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 120000 });
const settled = async () => { await quiet(); await page.waitForTimeout(500); await quiet(); };

/** Orange ring and numbered disc on a control, painted into the picture (as tools/help-walkthrough-shots.mjs does). */
async function ring(sel, n, anchor = 'tl') {
  const b = await page.locator(sel).first().boundingBox();
  if (!b) { console.log('NO TARGET', sel); return; }
  await page.evaluate(({ b, n, anchor }) => {
    const host = document.querySelector('dialog[open]') || document.body, pad = 4, D = 40;
    const add = (css, text = '') => { const d = document.createElement('div'); d.setAttribute('data-hw-ring', ''); d.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;' + css; d.textContent = text; host.appendChild(d); };
    add(`border:3px solid #e8590c;border-radius:6px;box-shadow:0 0 0 2px rgba(255,255,255,.85);left:${b.x - pad}px;top:${b.y - pad}px;width:${b.width + pad * 2}px;height:${b.height + pad * 2}px`);
    add(`width:${D}px;height:${D}px;border-radius:50%;background:#e8590c;color:#fff;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.45);box-sizing:border-box;font:700 22px/34px Arial,sans-serif;text-align:center;left:${anchor === 'rm' ? b.x + b.width + pad + 6 : Math.max(4, (anchor[1] === 'r' ? b.x + b.width + pad : b.x - pad) - D / 2)}px;top:${anchor === 'rm' ? b.y + b.height / 2 - D / 2 : Math.max(4, (anchor[0] === 'b' ? b.y + b.height + pad : b.y - pad) - D / 2)}px`, String(n));
  }, { b, n, anchor });
}
const clear = () => page.evaluate(() => document.querySelectorAll('[data-hw-ring]').forEach((x) => x.remove()));
// the "an assistant is connected" notice comes from the way this script drives the page, not from the feature: left out of the pictures
const hideNotice = () => page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Disconnect' && x.offsetParent); let e = b; while (e && !/An assistant is connected/.test(e.textContent)) e = e.parentElement; if (e) e.style.display = 'none'; });
const shot = async (n) => { await hideNotice(); await page.screenshot({ path: `${OUT}/edit-ifc-properties-${n}.png` }); await clear(); console.log('shot', n); };
const openBlock = () => page.evaluate(() => { const d = document.querySelector('[data-ops-block]'); if (d) { d.open = true; d.scrollIntoView({ block: 'start' }); } });
const select = async (guids) => { await call('selection_set', { guids }); await page.waitForTimeout(800); await openBlock(); await page.waitForTimeout(300); };

try {
  await page.goto('https://getcadcraft.com/lab/bimcraft?shot=1&workspace=pro-cad1&space=paper', { waitUntil: 'load', timeout: 90000 });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); });
  await page.reload({ waitUntil: 'load', timeout: 90000 }); await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Handover example'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]').catch(() => console.log('no plan layout button'));
  await page.waitForTimeout(500);
  const L0 = (await call('model_describe', {})).structuredContent.levels[0];
  await call('walls_add', { level: L0.guid, points: [[0, 0], [14000, 0]] }); await settled();
  const wall = (await call('walls_list', { level: L0.guid })).structuredContent.walls[0].guid;
  const doors = [];
  for (let i = 0; i < 10; i++) { const r = await call('opening_add', { wall, kind: 'door', offset: 400 + i * 1300 }); if (r.structuredContent?.door) doors.push(r.structuredContent.door); await settled(); }
  if (doors.length !== 10) throw new Error('doors: ' + doors.length);
  await page.click('[data-rtab="props"]').catch(() => {});

  // the set, made in the editor
  await select(doors);
  await page.waitForSelector('[data-ops-block]'); await openBlock();
  await page.click('[data-ops-edit]'); await page.waitForSelector('[data-ops-dialog]');
  await page.fill('[data-ops-name]', 'Handover'); await page.click('[data-ops-addset]'); await page.waitForTimeout(400);
  for (const [name, kind, start] of [['Installer', 'text', ''], ['Warranty years', 'number', '2'], ['Checked', 'yesno', '']]) {
    await page.fill('[data-ops-fname]', name); await page.selectOption('[data-ops-fkind]', kind); await page.fill('[data-ops-fstart]', start);
    await page.click('[data-ops-addfield]'); await page.waitForTimeout(400);
  }
  await page.fill('[data-ops-name]', ''); await page.fill('[data-ops-fname]', ''); await page.fill('[data-ops-fstart]', '');
  await ring('[data-ops-addset]', 1, 'bl'); await ring('[data-ops-addfield]', 2, 'rm');
  await shot(1);
  await page.click('[data-ops-close]'); await page.waitForTimeout(400);

  // put it on the ten
  await select(doors);
  await ring('[data-ops-put]', 3, 'tr');
  await shot(2);
  await page.click('[data-ops-put]'); await page.waitForTimeout(1200); await settled();

  // one fill for ten
  await select(doors);
  const inp = '[data-ops-set-of="Handover"] [data-ops-input="Installer"]';
  await page.fill(inp, 'Ana'); await page.press(inp, 'Tab'); await page.waitForTimeout(1200); await settled();
  await select(doors);
  await page.locator('[data-ops-set-of="Handover"]').evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await ring(inp, 4, 'tr');
  await shot(3);

  // four doors checked, then the drawing colored by it
  await select(doors.slice(0, 4));
  await page.selectOption('[data-ops-set-of="Handover"] [data-ops-input="Checked"]', 'yes'); await page.waitForTimeout(1200); await settled();
  await call('selection_set', { guids: [] }); await page.waitForTimeout(500);
  await page.evaluate(() => window.bimcraftColor.apply('p:Handover.Checked', true)); await page.waitForTimeout(1200); await settled();
  await page.getByText('{3D}', { exact: true }).first().click(); await page.waitForTimeout(3000); await settled();
  await page.evaluate(() => {
    const v = document.querySelector('[data-canvas]').viewer;
    v.frameKeys([...v.allKeys()]);
    const t = v.controls.target.clone(), d = v.camera.position.clone().sub(t).length() * 0.8;
    v.camera.position.copy(t).addScaledVector(v.camera.position.clone().set(0.45, 0.5, 1).normalize(), d); v.controls.update(); v.render();
  });
  await page.click('[data-rtab="color"]').catch(() => console.log('no color tab'));
  await page.waitForTimeout(2000);
  await shot(4);
  console.log('legend', JSON.stringify(await page.evaluate(() => window.bimcraftColor.legend())).slice(0, 300));
} catch (e) {
  console.log('FAIL', e.message);
  await page.screenshot({ path: `${OUT}/failed.png` }).catch(() => {});
  process.exitCode = 1;
}
console.log('page errors:', JSON.stringify(errors.slice(0, 5)));
await browser.close();
