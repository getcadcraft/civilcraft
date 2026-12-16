#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-view-active.mjs — MW.684 in the real pages, /lab/bimcraft and /lab/partcraft, through the page's own tools
 * channel: view_active for a plan, the split layout, 3D (orbit, section box, isolate, hide), ceiling plan, elevation and
 * sheet; and a wrong argument named by its path in error.fields.
 *   tools/gpu-remote/run.sh --session mw684 --lab --timeout 600 -- tools/bimcraft-test/browser-view-active.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 600) + ')' : '')); } };
const see = (label, v) => console.log('  seen ' + label + ': ' + JSON.stringify(v).slice(0, 700));
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
await page.addInitScript(() => performance.setResourceTimingBufferSize(5000));
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/429|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
let id = 0;
const rpc = (method, params) => page.evaluate(([m, p, i]) => window.bimcraftControl.handle({ jsonrpc: '2.0', id: i, method: m, params: p }, 'my-script'), [method, params, ++id]);
const call = async (name, args = {}) => (await rpc('tools/call', { name, arguments: args })).result;
const view = async () => { const r = await call('view_active'); if (r.isError) return { error: r.content?.[0]?.text }; return r.structuredContent; };
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(400); await quiet(); };
const shot = async (name) => { fs.mkdirSync('tmp/mw684', { recursive: true }); await page.screenshot({ path: 'tmp/mw684/' + name + '.png' }); };
const layout = async (l) => { await page.click('[data-model-layout="' + l + '"]'); await page.waitForTimeout(700); };
// a browser row of the project browser, clicked in the page (the panel may be scrolled or folded)
const row = (sel) => page.evaluate((s) => { const li = document.querySelector(s); const b = li?.querySelector('.bc-pb-go') || li; if (!b) return false; b.click(); return true; }, sel);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.setItem('bimcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })); });
  await page.reload({ waitUntil: 'networkidle' });
  console.log('machine: ' + await machine(page));
  const none = await call('view_active');
  ok(none.isError && none.structuredContent.error.code === 'not_open', 'with no model: not_open', none.content?.[0]?.text);

  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'View active'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  const levels = (await call('model_describe')).structuredContent.levels;
  const w = await call('walls_add', { level: levels[0].guid, points: [[0, 0], [10000, 0], [10000, 8000], [0, 8000]], closed: true });
  ok(!w.isError, 'four walls drawn', w.content?.[0]?.text);
  await settled();

  console.log('== plan of level 1');
  await layout('plan');
  let v = await view(); see('plan', v); await shot('plan');
  ok(v.kind === 'plan' && v.level?.guid === levels[0].guid && v.level.name === levels[0].name, 'kind plan, level 1', v);
  ok(v.scale && 'ratio' in v.scale && v.scale.label && v.viewRange && Number.isFinite(v.viewRange.cut) && v.viewRange.top === 3000 && Number.isFinite(v.viewRange.bottom), 'its scale and view range', v);
  ok(!v.camera && !v.beside3D, 'no camera in a plan alone', v);
  await layout('split');
  v = await view(); see('split', v);
  ok(v.kind === 'plan' && v.beside3D?.camera?.eye?.length === 3, 'split: the plan, with the 3D view beside it', v);

  console.log('== 3D');
  await layout('3d');
  const a = await view(); see('3D', a); await shot('3d');
  ok(a.kind === '3D' && a.camera?.eye.length === 3 && a.camera.target.length === 3 && a.camera.up.length === 3 && ['perspective', 'orthographic'].includes(a.camera.projection), 'kind 3D with eye, target, up, projection', a);
  // the model is 10 × 8 m from the origin and about 6 m tall: the camera's target must lie inside it, in millimeters, Z up
  const tg = a.camera.target;
  ok(tg[0] > -1000 && tg[0] < 11000 && tg[1] > -1000 && tg[1] < 9000 && tg[2] > -1000 && tg[2] < 7000, 'the target is inside the model, in its own axes', tg);
  ok(a.camera.up[2] > 0.3 && a.camera.eye[2] > a.camera.target[2], 'Z is up and the camera looks down on it', a.camera);
  const box = await page.locator('canvas:visible').first().boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx - 200, cy - 100); await page.mouse.down(); await page.mouse.move(cx + 60, cy - 60, { steps: 12 }); await page.mouse.up();
  await page.waitForTimeout(900);
  const b = await view(); see('3D after orbit', b.camera || b);
  ok(b.kind === '3D' && dist(a.camera.eye, b.camera.eye) > 500, 'after orbiting the eye has moved', [a.camera.eye, b.camera?.eye]);

  const walls = (await call('elements_find', { class: 'IfcWall' })).structuredContent.elements;
  const two = walls.slice(0, 2);
  const iso = await call('elements_isolate', { how: 'isolate', ids: two.map((e) => e.id) });
  ok(!iso.isError, 'two walls isolated', iso.content?.[0]?.text);
  v = await view(); see('3D isolated', { isolated: v.isolated, others: v.others, n: v.isolatedCount });
  const guids = (await call('selection_get')).isError ? [] : two.map((e) => e.guid).filter(Boolean);
  ok(v.isolated?.length === 2 && guids.length === 2 && guids.every((g) => v.isolated.includes(g)) && v.others === 'hidden', 'their GlobalIds are under isolated', { got: v.isolated, want: two });
  await call('elements_isolate', { how: 'show_all' });
  await call('elements_isolate', { how: 'hide', ids: [walls[2].id] });
  v = await view(); see('3D hidden', { hidden: v.hidden, n: v.hiddenCount });
  ok(v.hidden?.length === 1 && v.hidden[0] === walls[2].guid && !v.isolated, 'a hidden wall is under hidden', v);
  await call('elements_isolate', { how: 'show_all' });
  const boxed = await page.evaluate(() => { const bt = document.querySelector('[data-toggle="section"]'); if (document.querySelector('[data-sectionbar]')?.hidden) bt?.click(); const s = document.querySelector('[data-sec-axis="box"]'); s?.click(); return !!s; });
  await page.waitForTimeout(800);
  v = await view(); see('3D section box', v.sectionBox || v.sectionPlane || null);
  ok(boxed && v.sectionBox?.min.length === 3 && v.sectionBox.max[0] > 5000 && v.sectionBox.max[0] < 30000, 'a section box is read in model millimeters', v.sectionBox || v);
  await shot('3d-section');
  await page.evaluate(() => document.querySelector('[data-sec-off]')?.click());

  console.log('== the other views');
  await layout('plan');
  ok(await row('[data-pb-rcp="' + levels[0].guid + '"]'), 'the ceiling plan row is there');
  await page.waitForTimeout(900);
  v = await view(); see('ceiling plan', v);
  ok(v.kind === 'ceiling plan' && v.level?.guid === levels[0].guid, 'kind ceiling plan', v);
  ok(await row('[data-pb-elev="south"]'), 'the south elevation row is there');
  await page.waitForTimeout(1500);
  v = await view(); see('elevation', v); await shot('elevation');
  ok(v.kind === 'elevation' && v.name && v.scale, 'kind elevation with its name and scale', v);
  await row('[data-pb-plan="' + levels[1].guid + '"]');
  await page.waitForTimeout(900);
  v = await view();
  ok(v.kind === 'plan' && v.level?.guid === levels[1].guid, 'level 2\'s plan', v);
  await page.evaluate(() => document.querySelector('[data-pb-newsheet]')?.click());
  await page.waitForSelector('dialog[data-sh-dialog][open]', { timeout: 20000 });
  await page.waitForTimeout(600);
  v = await view(); see('sheet', v);
  ok(v.kind === 'sheet' && v.number && v.name.includes(v.number) && v.paper, 'kind sheet with number and paper', v);
  await page.keyboard.press('Escape');

  console.log('== a wrong argument');
  const bad = await call('elements_set', { filter: { class: 'IfcWall' }, size: { height: 'tall' } });
  const er = bad.structuredContent?.error;
  see('error', er); see('text', bad.content?.[0]?.text);
  ok(bad.isError && er?.code === 'invalid_argument' && er.fields?.[0]?.path === 'size.height' && er.fields[0].expected === 'number' && typeof er.fields[0].example === 'number', 'fields[0]: size.height, number, an example', er);
  ok(/arguments\.size\.height must be number/.test(bad.content?.[0]?.text || '') && er.message.startsWith('Invalid arguments: ') && er.next.length, 'the text names it; message and next as before', bad.content?.[0]?.text);
  ok(problems.length === 0, 'no console errors (BimCraft)', problems.slice(0, 4));

  console.log('== PartCraft (the shared host)');
  problems.length = 0;
  await page.evaluate(() => localStorage.setItem('partcraft.settings', JSON.stringify({ assistants: { enabled: true, groups: ['read', 'edit'] } })));
  await page.goto(BASE + '/lab/partcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  const part = await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/partcraft\/dev\/host\.js(\?|$)/.test(n));
    if (!url) return { no: 'host.js not loaded' };
    const C = (await import(url)).getHost({ app: 'partcraft' }).control;
    C.configure({ enabled: true, groups: ['read', 'edit'] });
    const ask = async (method, params, i) => C.handle({ jsonrpc: '2.0', id: i, method, params }, 'my-script');
    const tools = (await ask('tools/list', {}, 1)).result.tools;
    // the first tool with a number argument gets a word there
    const t = tools.find((x) => Object.values(x.inputSchema.properties || {}).some((p) => p.type === 'number' || p.type === 'integer'));
    const key = Object.entries(t.inputSchema.properties).find(([, p]) => p.type === 'number' || p.type === 'integer')[0];
    const r = (await ask('tools/call', { name: t.name, arguments: { [key]: 'wide' } }, 2)).result;
    return { tool: t.name, key, error: r.structuredContent?.error, text: r.content?.[0]?.text };
  });
  see('PartCraft', part);
  const f = part.error?.fields?.find((x) => x.path === part.key);
  ok(f && /number|integer/.test(f.expected) && part.text.includes('arguments.' + part.key), 'PartCraft names the wrong argument\'s path', part);
  ok(problems.length === 0, 'no console errors (PartCraft)', problems.slice(0, 4));
} catch (e) { fail++; console.log('  FAIL ' + e.message); console.log(problems.slice(0, 4)); await shot('failed').catch(() => {}); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
