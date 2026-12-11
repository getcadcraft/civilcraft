#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** FX.844 (s-2400) in the lab app: panel captions follow what a panel holds; a palette shell with nothing in it is not drawn and its splitter goes.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-panels-1206.mjs */
import fs from 'node:fs';
import { start, ok, finish, REPO, BASE } from './msg1206-harness.mjs';
const H = await start('msg1206cadp', 'cad-panels');
const t0 = Date.now();
const base = JSON.parse(fs.readFileSync(REPO + '/public_html/assets/layouts/docked.ccworkspace.json', 'utf8'));
const state = (T) => T.cc(() => {
  const q = (s) => document.querySelector(s);
  const grip = (side) => q('.cc-' + side + ' .shell-grip-name')?.textContent || null;
  const side = (n) => (!n ? 'none' : n.closest('.cc-left') ? 'left' : n.closest('.cc-right') ? 'right' : '?');
  const sec = (s) => [...document.querySelectorAll(s)].map((n) => ({ id: n.dataset.wsPalette || n.dataset.wsStack || (n.classList.contains('ws-browser') ? 'browser' : '?'), h: Math.round(n.getBoundingClientRect().height), shown: n.getClientRects().length > 0 }));
  const splits = [...document.querySelectorAll('.ws-hsplit')].map((n) => n.getClientRects().length > 0);
  return { lg: grip('left'), rg: grip('right'), props: side(q('[data-props]')), layers: side(q('[data-layers-sec]')), left: sec('.cc-left .ws-palette'), right: sec('.cc-right .ws-palette'), splits,
    leftH: Math.round(q('.cc-left .ws-palettes')?.getBoundingClientRect().height || 0) };
});
async function use(T, name, pal) {
  const lay = JSON.parse(JSON.stringify(base)); lay.version = 2; lay.id = 'p1206-' + name; lay.name = 'P1206 ' + name;
  const b = lay.blocks.find((x) => x.block === 'palettes'); delete b.upper; delete b.lower; Object.assign(b, pal);
  const r = await T.cc((txt) => window.ccWorkspaceEngine.importText(txt), JSON.stringify(lay));
  ok(r.ok, name + ': layout accepted', JSON.stringify(r));
  await T.cc((k) => localStorage.setItem('cc-workspace', k), r.key);
  await T.page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await T.page.waitForFunction(() => !!window.cadcraft?.commands); await T.page.waitForTimeout(1500);
  return r.key;
}
try {
  const T = await H.open({ url: '/lab/cadcraft', lunits: 0 });
  // 1. the built-in arrangement (Properties and browser left, Layers right)
  await T.cc(() => localStorage.setItem('cc-workspace', 'docked')); await T.page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' }); await T.page.waitForFunction(() => !!window.cadcraft?.commands); await T.page.waitForTimeout(1500);
  let s = await state(T); console.log('docked', JSON.stringify(s)); await T.shot('1-docked');
  ok(s.props === 'left' && s.layers === 'right' && s.rg === 'Layers' && /^Properties/.test(s.lg), 'docked: Properties left, Layers right, right caption Layers', JSON.stringify([s.lg, s.rg]));
  // 2. the report: the property grid in the right panel, the browser on the left
  await use(T, 'other', { stacks: [['browser', 'panel'], ['properties']], place2: 'right-panel' });
  s = await state(T); console.log('other', JSON.stringify(s)); await T.shot('2-properties-right');
  ok(s.props === 'right', 'properties right: the live grid is in the right panel', JSON.stringify(s));
  ok(s.rg === 'Properties', 'properties right: the right panel is titled Properties (was Layers)', s.rg);
  ok(!/Properties/.test(s.lg) && /Project browser/.test(s.lg), 'properties right: the left caption names only what is there', s.lg);
  ok(s.left.length === 1 && s.left[0].shown && s.splits.every((x) => !x), 'properties right: one full-height section on the left, no splitter', JSON.stringify([s.left, s.splits]));
  ok(s.layers === 'left', 'properties right: Layers stays in the left panel', s.layers);
  // survives another drawing: open a file
  await T.cc(() => { const d = window.cadcraft.doc; d.load({ entities: [{ type: 'line', layer: '0', x1: 0, y1: 0, x2: 10, y2: 10 }], layers: [{ name: '0' }] }); });
  await T.page.waitForTimeout(700);
  const s2 = await state(T);
  ok(s2.rg === 'Properties' && s2.props === 'right' && /Project browser/.test(s2.lg) && s2.left.length === 1, 'properties right: same after another drawing is opened', JSON.stringify(s2));
  // select the line: the grid is live
  await T.cc(() => { window.cadcraft.host.setSelection?.(new Set([...window.cadcraft.doc.entities.keys()].slice(0, 1))); });
  await T.page.waitForTimeout(500);
  const sel = await T.cc(() => document.querySelector('.cc-right [data-props]')?.textContent.trim().slice(0, 60) || '');
  ok(sel.length > 0, 'properties right: the grid shows text for a selected line', sel);
  // 3. the layout names no Properties palette: the live grid and its caption stay in the right panel, Layers does not move
  await use(T, 'noprops', { upper: 'browser', lower: ['panel'] });
  s = await state(T); console.log('noprops', JSON.stringify(s)); await T.shot('3-no-properties-palette');
  ok(s.props === 'right' && s.layers === 'left' && s.rg === 'Properties', 'no Properties palette: grid stays right and titled Properties', JSON.stringify([s.props, s.layers, s.rg]));
  // 4. the left upper shell whose content went elsewhere: not drawn, no height, no splitter
  await T.cc(() => { localStorage.setItem('cc-workspace', 'docked'); }); await T.page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' }); await T.page.waitForFunction(() => !!window.cadcraft?.commands); await T.page.waitForTimeout(1500);
  const before = await state(T);
  await T.cc(() => { const box = document.querySelector('.cc-ws-props'); const dest = document.createElement('div'); dest.id = 'p1206-elsewhere'; document.querySelector('.cc-right').append(dest); dest.append(...box.children); });
  await T.page.waitForTimeout(300); await T.cc(() => window.ccWorkspaceEngine.refresh()); await T.page.waitForTimeout(700);
  s = await state(T); console.log('emptied', JSON.stringify(s)); await T.shot('4-emptied-shell');
  ok(before.left.length === 2 && before.splits.some(Boolean), 'emptied shell: before, two sections and a splitter', JSON.stringify(before));
  ok(s.left.filter((x) => x.shown).length === 1 && s.left.find((x) => x.shown)?.id === 'browser' && s.splits.every((x) => !x), 'emptied shell: only the browser is drawn, splitter gone', JSON.stringify([s.left, s.splits]));
  ok(s.left.find((x) => x.id === 'browser').h > before.left.find((x) => x.id === 'browser').h * 1.6, 'emptied shell: the browser takes the height', JSON.stringify([s.left, before.left]));
  ok(!/^Properties/.test(s.lg), 'emptied shell: the left caption no longer says Properties', s.lg);
  // the content comes back: the shell is drawn again
  await T.cc(() => { const box = document.querySelector('.cc-ws-props'); const dest = document.getElementById('p1206-elsewhere'); box.append(...dest.children); dest.remove(); window.ccWorkspaceEngine.refresh(); });
  await T.page.waitForTimeout(700);
  s = await state(T);
  ok(s.left.filter((x) => x.shown).length === 2 && s.splits.some(Boolean) && /^Properties/.test(s.lg), 'emptied shell: content back, shell and splitter back', JSON.stringify(s));
  // 5. leave the layout: captions are the app's own again
  await T.cc(() => { localStorage.removeItem('cc-workspace'); }); await T.page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' }); await T.page.waitForFunction(() => !!window.cadcraft?.commands); await T.page.waitForTimeout(1200);
  s = await state(T); console.log('classic', JSON.stringify(s));
  ok(s.rg === 'Properties' && s.props === 'right' && s.layers === 'left', 'classic: right Properties, left Layers', JSON.stringify([s.lg, s.rg]));
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
console.log('wall clock ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
finish();
