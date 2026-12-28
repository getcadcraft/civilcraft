#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 300
/**
 * browser-relief-default.mjs — Relief's Save as default / Reset defaults (MW.1381) at /lab/modelcraft: the saved start on a
 * second mesh and after a reload, no mask carried over, reset, no undo step or changed model, a store that cannot be
 * written, and the assistant's tool keeping the standard start. Beside browser-relief.mjs (which signs in with a server
 * admin and so runs only on the server).
 *   tools/gpu-remote/run.sh --session mw1381 --lab -- tools/modelcraft-test/browser-relief-default.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const OUT = path.join(process.cwd(), 'tmp/shots/mw1381');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? '  ok   ' : '  FAIL ') + m + (d ? '  [' + d + ']' : '')); };
const errors = [];
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', serviceWorkers: 'block' });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); } catch {} });
  let page;
  const open = async () => {
    page = await ctx.newPage();
    const limited = (m) => /status of 429/.test(m.text()) && /\/api\/(account\/library-session|library\/connect-auto)/.test(m.location().url);
    page.on('console', (m) => { if (m.type() === 'error' && !limited(m) && !/WebGL|GPU stall|GL_|favicon/i.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'load' });
    await page.waitForFunction(() => window.modelcraft?.model && window.modelcraft.host, null, { timeout: 90000 });
    await page.waitForTimeout(1200);
    await page.addStyleTag({ content: '[class*="guide"]:not(body):not(html), [class*="tour"]:not(body):not(html) { display: none !important; }' });
  };
  await open();
  console.log(await machine(page));

  /** A cylinder mesh object (the knob: radius 20 mm, 20 mm high) added to the model at x mm and selected. */
  const knob = async (name, x = 0) => {
    const o = await page.evaluate(async ({ name, x }) => {
      const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
      const PR = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/mesh\/primitives\.js/.test(k))[1]);
      const mc = window.modelcraft, mesh = PR.makePrimitive('cylinder', { r: 0.02, h: 0.02 });
      mc.model.units = 'mm';
      const out = mc.model.change('make', (mm) => { const d = mm.newMeshDef(mesh, name); return { def: d.id, inst: mm.place(mm.root, d.id, [1, 0, 0, x / 1000, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) }; });
      mc.host.changed();
      mc.host.setSel([{ t: 'i', id: out.inst }]);
      return out;
    }, { name, x });
    await page.waitForSelector('[data-mod-add]');
    await page.waitForTimeout(300);
    return o;
  };
  const sel = async (o) => { await page.evaluate((id) => window.modelcraft.host.setSel([{ t: 'i', id }]), o.inst); await page.waitForTimeout(500); };
  const relief = (o) => page.evaluate((id) => window.modelcraft.model.def(id).mods.filter((m) => m.type === 'relief').at(-1).params, o.def);
  const add = async () => { await page.selectOption('[data-mod-add]', 'relief'); await page.waitForTimeout(900); };
  const field = async (i, k, v) => { await page.fill(`#mc-mod-${i}-${k}`, String(v)); await page.press(`#mc-mod-${i}-${k}`, 'Enter'); await page.waitForTimeout(600); };
  const pick = async (i, k, v) => { await page.selectOption(`#mc-mod-${i}-${k}`, v); await page.waitForTimeout(600); };
  const resetOff = () => page.$eval('[data-relief-reset]', (e) => e.disabled);
  const note = () => page.$eval('[data-relief-default-note]', (e) => (e.hidden ? '' : e.textContent));
  const stamp = () => page.evaluate(() => ({ file: JSON.stringify(window.modelcraft.file()), undo: window.modelcraft.model.undoStack.length, dirty: window.modelcraft.model.dirty }));
  const click = async (sel) => { await page.click(sel); await page.waitForTimeout(500); };
  const isMine = (p) => p.pattern === 'honeycomb' && Math.abs(p.size - 0.003) < 1e-9 && Math.abs(p.depth - 0.0008) < 1e-9 && p.angle === 30;
  const isStandard = (p) => p.pattern === 'knurl' && p.size === 0.005 && p.depth === 0.0005 && p.angle === 0;
  const brief = (p) => `${p.pattern} ${p.size} ${p.depth} ${p.angle} mask=${p.mask}`;

  // 1. standard start, then save
  const A = await knob('Knob');
  await add();
  let p = await relief(A);
  ok(isStandard(p), '1. a new Relief is Knurling, 5 mm, 0.5 mm', brief(p));
  ok(await resetOff() && (await note()) === '', '1. Reset defaults is grey while nothing is saved, no note');
  await pick(0, 'pattern', 'honeycomb');
  await field(0, 'size', '3mm');
  await field(0, 'depth', '0.8mm');
  // the last setting typed and Save pressed straight away, with no Enter between
  await page.fill('#mc-mod-0-angle', '30');
  await click('[data-relief-save]');
  ok((await relief(A)).angle === 30 && await page.evaluate(() => JSON.parse(localStorage.getItem('modelcraft.mod-defaults')).relief.angle === 30), '1. one press right after typing takes the typed value and saves it');
  ok((await note()).startsWith('New Reliefs now start from these settings'), '1. the note appears', await note());
  ok(!(await resetOff()), '1. Reset defaults becomes active');
  const gap = await page.evaluate(() => { const a = document.querySelector('[data-relief-save]').getBoundingClientRect(), b = document.querySelector('[data-relief-reset]').getBoundingClientRect(); return b.top >= a.bottom ? 99 : b.left - a.right; });
  ok(gap >= 8, '1. the two buttons stand apart', String(gap));
  const before = await stamp();
  await click('[data-relief-save]');
  const after = await stamp();
  ok(before.file === after.file && before.undo === after.undo && before.dirty === after.dirty, '5. saving makes no undo step, changes no byte of the file and no unsaved mark', `undo ${before.undo}/${after.undo} dirty ${before.dirty}/${after.dirty}`);
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await click('[data-relief-save]');
  ok(!(await page.evaluate(() => window.modelcraft.model.dirty)), '5. an unchanged model stays unchanged after Save as default');
  await page.evaluate(() => document.querySelector('[data-relief-save]').scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: path.join(OUT, '1-saved.png') });

  // 2. another mesh, then a fresh page and a new model
  const B = await knob('Second', 60);
  await add();
  p = await relief(B);
  ok(isMine(p), '2. on another mesh it starts as Honeycomb, 3 mm, 0.8 mm, 30', brief(p));
  await page.evaluate(() => { window.modelcraft.model.dirty = false; });
  await page.close();
  await open();
  const C = await knob('After reload');
  await add();
  p = await relief(C);
  ok(isMine(p), '2. after a reload, in a new model: the same', brief(p));

  // 3. a mask is not carried
  const M = await knob('Mask', 30);
  await sel(C);
  await pick(0, 'mask', String(M.def));
  await page.waitForTimeout(800);
  p = await relief(C);
  ok(p.mask !== '', '3. Only inside is set on this Relief', brief(p));
  await click('[data-relief-save]');
  const D = await knob('Elsewhere', 90);
  await add();
  p = await relief(D);
  ok(isMine(p) && p.mask === '' && p.maskSide === 'inside' && p.maskFade === 0, '3. a new Relief elsewhere has no mask', brief(p));

  // 4. reset
  await click('[data-relief-reset]');
  ok(await resetOff() && (await note()).startsWith('New Reliefs start from the standard'), '4. after Reset the button is grey and the note says so', await note());
  p = await relief(D);
  ok(isMine(p), '4. Reset leaves the Relief that is there as it was', brief(p));
  const E = await knob('After reset', 120);
  await add();
  p = await relief(E);
  ok(isStandard(p), '4. the next Relief is Knurling, 5 mm, 0.5 mm again', brief(p));
  ok(await resetOff(), '4. Reset stays grey');

  // 6. the assistant's tool keeps the standard start
  await pick(0, 'pattern', 'bumps');
  await click('[data-relief-save]');
  const F = await knob('Assistant', 150);
  const said = await page.evaluate(async (instance) => {
    const c = window.modelcraft.shell.host.control;
    c.configure({ enabled: true, groups: ['read', 'edit'] });
    const r = await c.call('modifier_add', { instance, type: 'relief' });
    return JSON.stringify(r).slice(0, 300);
  }, F.inst);
  await page.waitForTimeout(600);
  p = await relief(F).catch(() => null);
  ok(!!p && isStandard(p), '6. a Relief added by the assistant tool starts from the standard', p ? brief(p) : said);
  await page.evaluate(() => window.modelcraft.shell.host.control.configure({ enabled: false, groups: [] }));

  // a browser that will not keep it
  await sel(E);
  await page.evaluate(() => { localStorage.removeItem('modelcraft.mod-defaults'); Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await click('[data-relief-save]');
  ok((await note()).startsWith('The default could not be saved') && await resetOff(), 'a store that cannot be written: the note says the default could not be saved', await note());
  await page.screenshot({ path: path.join(OUT, '2-not-saved.png') });

  ok(errors.length === 0, 'no console errors', errors.join(' | '));
} finally {
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed — screenshots in ${OUT}`);
process.exit(fail ? 1 : 0);
