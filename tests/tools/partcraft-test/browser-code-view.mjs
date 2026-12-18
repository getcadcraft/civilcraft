#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-code-view.mjs — 0.16 MW.936 in /lab/partcraft: the Code view on the sample part. A depth changed by mouse updates
 * the text, a typed depth rebuilds the part and Undo twice restores both; a hole added by mouse appears as marked lines and
 * deleting them removes it; a comment typed above a step survives a mouse edit, save and reopen; mistakes are underlined and
 * nothing is applied; selection goes both ways; the pause setting; no console errors.
 *   tools/gpu-remote/run.sh --session mw936 --lab -- tools/partcraft-test/browser-code-view.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { quietInit } from './browser-harness.mjs';
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

const OUT = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'tmp/shots/partcraft-code-view');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies(labCookie());
await quietInit(ctx);
// the classic toolbar layout for the main run, whatever the site's default layout is; ?workspace= picks another
await ctx.addInitScript(() => { try { localStorage.setItem('cc-workspace', new URL(location.href).searchParams.get('workspace') || 'standard'); } catch { /* no storage */ } });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/status of 429/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const pc = (fn, a) => page.evaluate(fn, a);
const settle = async (ms = 350) => { await pc(() => window.partcraft.built()); await page.waitForTimeout(ms); };
const shot = async (n) => { await page.screenshot({ path: path.join(OUT, n + '.png') }); };
const TA = '[data-code-panel] textarea';
const text = () => page.inputValue(TA);
const note = () => page.textContent('[data-code-note]');
const part = () => pc(() => { const p = window.partcraft.part; return { names: p.features.map((f) => f.name), ids: p.features.map((f) => f.id), depth: p.features.find((f) => f.name === 'Extrude1')?.depth, types: p.features.map((f) => f.type) }; });
const volume = () => pc(() => { const b = window.partcraft.exportBytes('stl'); const u = new Uint8Array(b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b); const d = new DataView(u.buffer); let v = 0; for (let i = 0, n = d.getUint32(80, true); i < n; i++) { const [a, c, e] = [0, 1, 2].map((k) => [0, 1, 2].map((x) => d.getFloat32(84 + i * 50 + 12 + k * 12 + x * 4, true))); v += (a[0] * (c[1] * e[2] - c[2] * e[1]) - a[1] * (c[0] * e[2] - c[2] * e[0]) + a[2] * (c[0] * e[1] - c[1] * e[0])) / 6; } return v; });
/** Select `find` in the text (after `after`) with the keyboard's selection, then type over it. */
const retype = async (after, find, put) => {
  await page.click(TA);
  await pc(([sel, after, find]) => { const ta = document.querySelector(sel); const a = ta.value.indexOf(after), i = ta.value.indexOf(find, a); ta.setSelectionRange(i, i + find.length); }, [TA, after, find]);
  if (put) await page.keyboard.type(put); else await page.keyboard.press('Delete');
};
const marked = (cls) => pc((cls) => [...document.querySelectorAll('[data-code-panel] .cs-line.' + cls)].map((x) => x.textContent), cls);
const toPage = (w) => pc((w) => { const v = window.partcraft.view, r = v.canvas.getBoundingClientRect(), p = new v.camera.position.constructor(...w).project(v.camera); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height]; }, w);
/** The depth box of the Properties panel: clicked and typed, as a person does. */
const depthByMouse = async (value) => {
  await page.locator('.pc-node', { hasText: 'Extrude1' }).first().click(); await settle();
  await page.getByRole('tab', { name: 'Properties' }).click().catch(() => {});
  const box = page.locator('[data-props] input').filter({ visible: true });
  const n = await box.count();
  for (let i = 0; i < n; i++) {
    const v = await box.nth(i).inputValue();
    if (Number.parseFloat(v) === (await part()).depth) { await box.nth(i).click(); await box.nth(i).fill(String(value)); await box.nth(i).press('Enter'); await settle(500); return true; }
  }
  return false;
};

try {
  await page.goto(BASE + '/lab/partcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 });
  await settle();
  console.log('machine: ' + await machine(page));
  await page.click('[data-hint-sample]'); await settle(1500);
  ok((await part()).depth === 25, 'the sample part is open: Extrude1 is 25 deep');

  // ---- 1: both ways
  await page.click('.pc-tools [data-cmd="code-view"]'); await settle();
  await page.selectOption('[data-code-dock]', 'right'); await settle();
  ok(await page.isVisible('[data-code-panel]') && /extrude Extrude1\n(  .*\n)*?  depth 25\n/.test(await text()), 'the Code view shows the part with depth 25');
  await shot('1-open');
  ok(await depthByMouse(30), 'the depth box in Properties takes 30');
  ok((await part()).depth === 30 && /  depth 30\n/.test(await text()), 'the number in the text is 30');
  const newLines = await marked('is-new');
  ok(newLines.length === 1 && /depth 30/.test(newLines[0]), 'the changed line is marked: ' + newLines.join('|'));
  const sel = await marked('is-sel');
  ok(sel.some((l) => /extrude Extrude1/.test(l)), 'the selected step is marked in the text');
  await shot('2-mouse-depth');
  const v30 = await volume();
  await retype('extrude Extrude1', '30', '40'); await page.waitForTimeout(1600); await settle();
  ok((await part()).depth === 40 && await volume() > v30 * 1.2, `typing 40 rebuilds the part (volume ${v30.toFixed(0)} → ${(await volume()).toFixed(0)})`);
  ok(/Applied/.test(await note()), 'the panel says it applied');
  ok(await pc((s) => document.activeElement === document.querySelector(s), TA), 'the caret stays in the text');
  await page.click('.pc-tools [data-cmd="undo"]'); await settle(500);
  ok((await part()).depth === 30 && /  depth 30\n/.test(await text()), 'Undo once: 30 in both');
  await page.click('.pc-tools [data-cmd="undo"]'); await settle(500);
  ok((await part()).depth === 25 && /  depth 25\n/.test(await text()), 'Undo twice: 25 in both');

  // ---- 2: a hole by mouse, then its lines deleted
  const before = await part(), textBefore = await text(), v25 = await volume();
  /** A click on a flat face of the model, then "Hole here" in Properties. */
  const holeAt = async (x) => {
    await page.click('.pc-gl', { position: { x: 300, y: 40 } }); await page.keyboard.press('Escape'); await settle();
    let at = null;   // a point of the plate's top face that the panel does not cover
    for (const u of [x, x - 10, x - 20, 40, 30, 20]) { const [px, py] = await toPage([u, 5, 12.5]); if (await pc(([a, b]) => !!document.elementFromPoint(a, b)?.matches('.pc-gl'), [px, py])) { at = [px, py]; break; } }
    await page.mouse.click(at[0], at[1]); await settle();
    await shot('3a-face-picked');
    await page.getByRole('tab', { name: 'Properties' }).click().catch(() => {});
    await page.locator('[data-props] button', { hasText: 'Hole here' }).click(); await settle(900);
    await page.keyboard.press('Escape'); await settle(600);
  };
  await holeAt(50);
  let s = await part();
  ok(s.types.includes('hole'), 'a hole is added by mouse: ' + s.names.join(', ') + ' · ' + await page.textContent('[data-status]'));
  const withHole = await text(), fresh = await marked('is-new');
  ok(/\nhole /.test(withHole) && await volume() < v25, 'the text has the hole and the volume is less');
  await shot('3-hole-marked');
  ok(fresh.some((l) => /^hole /.test(l)), `the new block is marked (${fresh.length} lines: ${fresh.slice(0, 4).join(' | ')})`);
  // delete the two hole blocks (and what came with them) by selecting their lines
  for (let i = 0; i < 4 && (await part()).types.includes('hole'); i++) {
    await page.click(TA);
    await pc((sel) => { const ta = document.querySelector(sel), v = ta.value; const m = /\nhole [^\n]*\n(?:[ \t]+[^\n]*\n)*/.exec(v); ta.setSelectionRange(m.index, m.index + m[0].length); }, TA);
    await page.keyboard.press('Delete'); await page.waitForTimeout(1600); await settle();
  }
  s = await part();
  ok(!s.types.includes('hole') && s.ids.slice(0, before.ids.length).join() === before.ids.join() && Math.abs(await volume() - v25) < 1, `the lines deleted: the holes are gone (${s.names.join(', ')}); ` + await note());

  // ---- 3: a comment kept through a mouse edit, save and reopen
  await page.click(TA);
  await pc((sel) => { const ta = document.querySelector(sel); const i = ta.value.indexOf('extrude Extrude1'); ta.setSelectionRange(i, i); }, TA);
  await page.keyboard.type('# the upright, do not thin');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1600); await settle();
  ok((await text()).includes('# the upright, do not thin\nextrude Extrude1'), 'the comment is typed above the step');
  console.log('    note: ' + await note() + ' · mode ' + await pc(() => document.querySelector('[data-code-panel] textarea').readOnly) + ' · ' + JSON.stringify((await text()).slice(-260)));
  await page.click('.pc-gl', { position: { x: 300, y: 60 } }); await settle();
  ok(await depthByMouse(28), 'depth changed by mouse again');
  ok((await text()).includes('# the upright, do not thin\nextrude Extrude1') && /  depth 28\n/.test(await text()), 'the comment survives the mouse edit');
  const saved = await pc(() => JSON.stringify(window.partcraft.part));
  await pc(() => window.partcraft.openText(JSON.stringify({ format: window.partcraft.part.format, version: window.partcraft.part.version, name: 'Empty', features: [] }), 'empty.partcraft.json'));
  await page.waitForTimeout(500);
  for (const b of await page.$$('dialog[open] .pc-btn.is-primary, .modal.show .btn-plot')) await b.click();
  await settle(600);
  ok(!(await text()).includes('the upright'), 'another part: its own text');
  await pc((t) => window.partcraft.openText(t, 'bracket.partcraft.json'), saved);
  await page.waitForTimeout(500);
  for (const b of await page.$$('dialog[open] .pc-btn.is-primary, .modal.show .btn-plot')) await b.click();
  await settle(800);
  ok((await part()).depth === 28 && (await text()).includes('# the upright, do not thin\nextrude Extrude1'), 'saved and opened again: the comment is there');
  await shot('4-comment');

  // ---- mistakes
  const depthBefore = (await part()).depth, undoBefore = await pc(() => window.partcraft.undoDepth);
  await retype('extrude Extrude1', '28', 'banana('); await page.waitForTimeout(1600); await settle();
  ok((await part()).depth === depthBefore && await pc(() => window.partcraft.undoDepth) === undoBefore, 'a mistake: nothing is applied');
  ok(await page.locator('[data-code-panel] [data-cs-squig]').count() > 0 && await page.isVisible('[data-code-panel] [data-cs-diags]') && /mistake/.test(await note()), 'the line is underlined and said: ' + await note());
  await shot('5-mistake');
  await retype('extrude Extrude1', 'banana(', '33'); await page.waitForTimeout(1600); await settle();
  ok((await part()).depth === 33 && await page.locator('[data-code-panel] [data-cs-squig]').count() === 0, 'put right: applied');

  // ---- selection both ways
  await page.click('.pc-gl', { position: { x: 300, y: 60 } }); await settle();
  await page.click(TA);
  await pc((sel) => { const ta = document.querySelector(sel); const i = ta.value.indexOf('extrude Extrude2'); ta.setSelectionRange(i + 3, i + 3); }, TA);
  await page.keyboard.press('ArrowRight'); await settle();
  ok(await pc(() => window.partcraft.part.features.find((f) => f.id === window.partcraft.sel?.id)?.name) === 'Extrude2' || /Extrude2/.test(await page.textContent('[data-props-h]')), 'the caret on a step selects it: ' + await page.textContent('[data-props-h]'));
  await page.locator('.pc-node', { hasText: 'Sketch2' }).first().click(); await settle(500);
  ok((await marked('is-sel'))[0] === 'sketch Sketch2', 'a step picked in the history is marked in the text');

  // ---- pause setting, dock side
  await page.selectOption('[data-code-pause]', '0'); await settle();
  await retype('extrude Extrude1', '33', '35'); await page.waitForTimeout(1500);
  ok((await part()).depth === 33 && await page.isVisible('[data-code-apply]') && /Ctrl\+Enter/.test(await note()), 'manual: nothing is applied by itself');
  await page.keyboard.press('Control+Enter'); await settle();
  ok((await part()).depth === 35, 'Ctrl+Enter applies');
  await page.selectOption('[data-code-dock]', 'bottom'); await settle();
  await page.selectOption('[data-code-dock]', 'right'); await settle();
  ok(await page.getAttribute('[data-code-panel]', 'data-dock') === 'right', 'docked on the right');
  await shot('6-right');
  ok(await pc(() => { const v = JSON.parse(localStorage.getItem('partcraft.settings')); return v.codePause === 0 && v.codeDock === 'right'; }), 'both settings are remembered');
  // ---- the ribbon layout: the button is on its View tab
  await page.goto(BASE + '/lab/partcraft?workspace=pro-cad1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.partcraft && window.partcraft.regen, null, { timeout: 60000 }); await settle(1500);
  for (const b of await page.locator('button:visible', { hasText: /^\s*Discard all\s*$/ }).all()) await b.click();
  await page.keyboard.press('Escape'); await settle(400);
  await page.getByText('View', { exact: true }).first().click(); await settle(600);
  await shot('7-ribbon-view-tab');
  const btn = page.locator('button:visible', { hasText: /^\s*Code( view)?\s*$/ }).first();
  ok(await btn.count() > 0, 'ribbon layout: the View tab has Code');
  if (await btn.count()) { await btn.click(); await settle(600); ok(await page.isVisible('[data-code-panel]'), 'and it opens the panel'); await shot('8-ribbon-open'); }
  ok(!problems.length, 'no console errors' + (problems.length ? ': ' + problems.join(' | ') : ''));
} catch (e) {
  ok(false, e.stack || String(e));
  if (problems.length) console.log('    ' + problems.join('\n    '));
  await shot('zz-failure').catch(() => {});
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
