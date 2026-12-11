#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-spelling.mjs — MW.404 in the real page (/lab/bimcraft, headless): the "Check spelling as I type" switch and the spellcheck / lang
 * attributes of the text boxes: a text note, a sheet note, Properties (a free-text box and a mark / number box), a room name, a room number.
 * The red underline cannot be read from a page (a headless browser often has no dictionary): the attributes are asserted, and one screenshot of the note box is kept.
 *   nice -n 10 timeout 600 node tools/bimcraft-test/browser-spelling.mjs [--shots <dir>]      run as root (a test admin session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimspell'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
await ctx.addCookies([{ name: 'cc_lang', value: 'en', domain: 'getcadcraft.com', path: '/' }]);   // the test account may remember an earlier German run
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const throttled = new Set();
page.on('response', (r) => { if (r.status() === 429) throttled.add(r.url()); });
const attrs = (sel) => page.$eval(sel, (e) => ({ spellcheck: e.spellcheck, attr: e.getAttribute('spellcheck'), lang: e.getAttribute('lang') })).catch((e) => ({ missing: String(e.message).slice(0, 60) }));
const quiet = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const settled = async () => { await quiet(); await page.waitForTimeout(350); await quiet(); };
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y, o) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py, o); };
const tool = (n) => page.evaluate((n) => document.querySelector(`[data-mtool="${n}"]`)?.click(), n);   // a tool inside a menu: the page's own click
const openSettings = async () => { await page.keyboard.press('Control+,'); await page.waitForSelector('[data-app-settings][open]'); };
const closeSettings = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(200); };
const switchBox = () => page.locator('[data-app-settings] input[name="bcSpelling"]');
const setSwitch = (on) => page.evaluate((on) => { const i = document.querySelector('[data-app-settings] input[name="bcSpelling"]'); if (i.checked !== on) i.click(); }, on);   // the group tab may be closed: the page's own click
try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.removeItem('bimcraft.spelling'); localStorage.setItem('bimcraft.model.units', 'mm'); localStorage.removeItem('bimcraft.walls'); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Spelling'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
  await page.click('[data-model-layout="plan"]'); await page.waitForTimeout(300);
  // a wall to select, and a room to name
  await tool('wall'); await settled();
  await planClick(0, 0); await planClick(4000, 0); await settled();
  await page.keyboard.press('Escape');

  console.log('== 1 A text note on the plan');
  await tool('noteText'); await settled();
  await planClick(1000, 1500);
  await page.waitForSelector('[data-anno-text]');
  await page.fill('[data-anno-text]', 'Recieve steel lintel');
  let a = await attrs('[data-anno-text]');
  ok(a.spellcheck === true && a.lang === 'en', 'the text note box is checked (spellcheck true, lang en)', a);
  await shot('1-text-note');
  await page.click('[data-anno-text-ok]'); await settled();

  console.log('== 2 Properties of the note, the wall, and a room name');
  await tool('select'); await settled();
  await planClick(1000, 1500); await settled();
  const noteBox = '[data-pa-text]';
  if (await page.$(noteBox)) { a = await attrs(noteBox); ok(a.spellcheck === true && a.lang === 'en', 'the note\'s Text box in Properties is checked', a); }
  else ok(false, 'the note\'s Text box shows in Properties');
  await planClick(2000, 0); await settled();
  await page.waitForSelector('[data-bc-propgrid] [data-pg-row]', { timeout: 20000 }).catch(() => {});
  const rows = await page.$$eval('[data-bc-propgrid] [data-pg-row]', (els) => els.map((e) => ({ id: e.getAttribute('data-pg-row'), type: e.type || e.tagName, spellcheck: e.spellcheck, lang: e.getAttribute('lang') })));
  const text = rows.filter((r) => r.type === 'text');
  const nameRow = text.find((r) => r.id === 'a:Name'), descRow = text.find((r) => r.id === 'a:Description'), tagRow = text.find((r) => r.id === 'a:Tag');
  ok(nameRow && nameRow.spellcheck === true && nameRow.lang === 'en', 'Properties: Name (words) is checked', nameRow);
  ok(descRow && descRow.spellcheck === true, 'Properties: Description (words) is checked', descRow);
  ok(tagRow && tagRow.spellcheck === false && tagRow.lang === 'en', 'Properties: Tag / mark (code) is never checked', tagRow);
  const labelOf = (id) => page.$eval(`[data-bc-propgrid] [data-pg-row="${id}"]`, (e) => (e.getAttribute('aria-label') || e.closest('[role="row"], .pg-row')?.textContent || '').trim().slice(0, 40));
  const props = text.filter((r) => /^p:/.test(r.id));
  const checked = [];
  for (const r of props) if (r.spellcheck) checked.push(await labelOf(r.id));
  ok(props.length > 0 && props.length - checked.length > 0, 'Properties: ' + props.length + ' property text boxes, ' + checked.length + ' checked (' + JSON.stringify(checked) + '), the rest (marks, references, codes) not', props.map((r) => r.id + ':' + r.spellcheck).join(' '));
  ok(checked.every((l) => !/mark|reference|tag|code|class|number/i.test(l)), 'Properties: no mark, reference, code or number box is among the checked ones', checked);
  const nums = await page.$$eval('[data-bc-propgrid] input[data-pg-row]:not([type="text"]):not([type="checkbox"])', (els) => els.map((e) => e.spellcheck));
  console.log('  info: ' + nums.length + ' number boxes, all unchecked: ' + nums.every((x) => x === false));
  await shot('2-properties');

  console.log('== 4 The switch: off, open boxes change; on again');
  await openSettings();
  ok(await switchBox().evaluate((i) => i.checked), 'Settings: Check spelling as I type is on to start');
  const labelled = await page.$eval('[data-app-settings] input[name="bcSpelling"]', (e) => ({ label: e.closest('label')?.textContent.trim(), desc: document.getElementById(e.getAttribute('aria-describedby'))?.textContent.length > 10 }));
  ok(labelled.label === 'Check spelling as I type' && labelled.desc, 'the switch has a label and a description (read with its state)', labelled);
  await setSwitch(false);
  a = await attrs('[data-bc-propgrid] [data-pg-row="a:Name"]');
  ok(a.spellcheck === false && a.attr === 'false', 'off: the open Name box changed without a reload', a);
  ok(await page.evaluate(() => localStorage.getItem('bimcraft.spelling')) === 'off', 'off is kept on this computer');
  await closeSettings();
  await tool('noteText'); await settled(); await planClick(1000, 2500);
  await page.waitForSelector('[data-anno-text]');
  a = await attrs('[data-anno-text]');
  ok(a.spellcheck === false, 'off: a new text note box is not checked', a);
  await page.click('[data-anno-text-ok]').catch(() => {});
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);

  console.log('== 5 Reload: the switch stays as left');
  await page.reload({ waitUntil: 'networkidle' });
  await openSettings();
  ok(!(await switchBox().evaluate((i) => i.checked)), 'after a reload the switch is still off');
  await setSwitch(true);
  ok(await page.evaluate(() => localStorage.getItem('bimcraft.spelling')) === null, 'on again: the entry is removed (on is the start)');
  await closeSettings();

  console.log('== 2b The Spaces room name box (code vs words)');
  await tool('room'); await page.waitForTimeout(400);
  if (await page.$('[data-sp-rname]')) {
    a = await attrs('[data-sp-rname]'); ok(a.spellcheck === true && a.lang === 'en', 'room name box is checked', a);
    a = await attrs('[data-sp-rnum]'); ok(a.spellcheck === false, 'room number box is never checked', a);
  } else ok(false, 'the room options row shows a name box');


  console.log('== 2c A sheet note box (Sheets: Note sets)');
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelector('[data-new]')?.click());   // the reload in step 5 closed the model: a new one
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Spelling 2'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data, null, { timeout: 90000 }); await settled();
  await page.evaluate(() => window.bimcraftViews.api.openSheet(null));
  await page.waitForSelector('[data-sh-dialog]', { timeout: 15000 }).catch(async () => { console.log('  info: no sheet dialog; status: ' + await page.evaluate(() => document.querySelector('[data-status]')?.textContent || document.body.innerText.slice(-200))); });
  await page.waitForSelector('[data-sh-dialog]', { timeout: 1000 });
  await page.click('[data-sh-dialog] [data-sh-own]');
  await page.click('[data-sh-dialog] [data-ns-open]'); await page.waitForSelector('[data-ns-dialog]');
  await page.click('[data-ns-dialog] [data-ns-new]'); await page.waitForTimeout(700);
  await page.fill('[data-ns-dialog] [data-ns-text]', 'Recieve steel lintel');
  a = await attrs('[data-ns-dialog] [data-ns-text]'); ok(a.spellcheck === true && a.lang === 'en', 'the sheet note text box is checked', a);
  a = await attrs('[data-ns-dialog] [data-ns-name]'); ok(a.spellcheck === true && a.lang === 'en', 'the sheet note name box is checked', a);
  await shot('2c-sheet-note');
  await page.evaluate(() => { const i = document.querySelector('input[name="bcSpelling"]'); i.click(); });
  a = await attrs('[data-ns-dialog] [data-ns-text]'); ok(a.spellcheck === false, 'off: the open sheet note box changes without a reload', a);
  await page.evaluate(() => { const i = document.querySelector('input[name="bcSpelling"]'); i.click(); });
  a = await attrs('[data-ns-dialog] [data-ns-text]'); ok(a.spellcheck === true, 'on again: the open sheet note box is checked again', a);
  await page.click('[data-ns-dialog] [data-ns-close]'); await page.waitForSelector('[data-ns-dialog]', { state: 'detached' });
  await page.click('[data-sh-dialog] button[value="cancel"]').catch(() => {}); await page.waitForTimeout(300);

  console.log('== 2d A Comments property in Properties (a file whose wall carries one)');
  const withComments = path.join(os.tmpdir(), 'spelling-comments.ifc');
  const house = fs.readFileSync(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc'), 'utf8');
  let nid = 90001; const extra = [];
  const patched = house.replace(/^(#\d+=IFCPROPERTYSET\('[^']*',#\d+,'CadCraft_Wall',\$,\()([^)]*)\)\);$/gm, (m, head, list) => {   // every wall's set gets a Comments and a Reference
    const c = nid++, r = nid++;
    extra.push("#" + c + "=IFCPROPERTYSINGLEVALUE('Comments',$,IFCTEXT('Recieve steel lintel'),$);", "#" + r + "=IFCPROPERTYSINGLEVALUE('Reference',$,IFCTEXT('W-01'),$);");
    return head + list + ',#' + c + ',#' + r + '));';
  });
  fs.writeFileSync(withComments, patched.replace(/^(#\d+=IFCPROPERTYSET\('[^']*',#\d+,'CadCraft_Level')/m, extra.join('\n') + '\n$1'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('#bc-file', withComments);
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data || document.querySelector('[data-viewer] canvas'), null, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await page.evaluate(() => { for (const b of document.querySelectorAll('button')) if (/^\s*Not now\s*$/i.test(b.textContent) && b.offsetParent) b.click(); });
  await page.waitForTimeout(500);
  // pick walls in the 3D view until Properties shows a Comments row (the house is small in the view: scan its box)
  const box = await page.evaluate(() => { const r = document.querySelector('[data-viewer] canvas, canvas')?.getBoundingClientRect(); return r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null; });
  await page.keyboard.press('Escape');
  await page.evaluate(() => { const m = document.querySelector('[data-model-toggle][aria-pressed="true"]'); if (m) m.click(); });   // Draw off: a click picks
  await page.evaluate(() => { const h = [...document.querySelectorAll('button')].find((b) => /home|fit|zoom to/i.test((b.getAttribute('title') || '') + (b.getAttribute('aria-label') || '')) && b.closest('[data-viewer], .bc-stage, main')); h?.click(); });
  await page.waitForTimeout(500);
  await page.mouse.move(680, 465); for (let k = 0; k < 14; k++) { await page.mouse.wheel(0, -400); await page.waitForTimeout(80); }
  await page.waitForTimeout(800); await shot('2d-zoomed');
  const seen = new Set();
  let comments = null;
  for (let py = 0.45; py < 0.95 && !comments; py += 0.05) {
    for (let px = 0.02; px < 0.45 && !comments; px += 0.05) {
      await page.mouse.click(box.x + box.w * px, box.y + box.h * py);
      await page.waitForTimeout(350);
      const dump = await page.evaluate(() => [...document.querySelectorAll('[data-bc-propgrid] [data-pg-row]')].map((i) => i.getAttribute('data-pg-row') + '=' + ((i.closest('[role="row"]') || i.parentElement?.parentElement || i).textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40)).join(' | '));
      if (dump && !seen.has(dump)) { seen.add(dump); console.log('  info: picked ' + dump.slice(0, 500)); }
      comments = await page.evaluate(() => {
        for (const i of document.querySelectorAll('[data-bc-propgrid] [data-pg-row^="p:"]')) {
          if (/^Comments\b/.test(((i.closest('[role="row"]') || i.parentElement?.parentElement || i).textContent || '').trim())) return i.getAttribute('data-pg-row');
        }
        return null;
      });
    }
  }
  console.log('  info: rows ' + JSON.stringify(await page.$$eval('[data-bc-propgrid] [data-pg-row]', (e) => e.map((x) => x.getAttribute('data-pg-row')).slice(0, 20))) + ' box ' + JSON.stringify(box)); await shot('2d-scan');
  ok(!!comments, 'a wall with a Comments property is selected (row ' + comments + ')');
  if (comments) {
    a = await attrs('[data-bc-propgrid] [data-pg-row="' + comments + '"]');
    ok(a.spellcheck === true && a.lang === 'en', 'Properties: the Comments box is checked (words)', a);
    const ref = await page.$$eval('[data-bc-propgrid] [data-pg-row^="p:"]', (els) => els.filter((e) => /^Reference\b/.test(((e.closest('[role="row"]') || e.parentElement?.parentElement || e).textContent || '').trim()) && e.type === 'text').map((e) => e.spellcheck));
    ok(ref.length > 0 && ref.every((x) => x === false), 'Properties: the Reference box of the same set is never checked', ref);
    await shot('2d-comments');
  }

  console.log('== 6 Language: German');
  await ctx.addCookies([{ name: 'cc_lang', value: 'de', domain: 'getcadcraft.com', path: '/' }]);
  await page.reload({ waitUntil: 'networkidle' });
  const lang = await page.evaluate(async () => {
    const S = await import(new URL('./spelling.js', [...document.scripts].map((s) => s.src).find((s) => /\/bimcraft\.js/.test(s)) || location.href));
    const i = document.createElement('input'); S.spellable(i, 'words'); return { lang: i.getAttribute('lang'), html: document.documentElement.lang };
  });
  ok(lang.lang === 'de', 'with the app in German a words box carries lang="de" (page lang ' + lang.html + ')', lang);
  await ctx.addCookies([{ name: 'cc_lang', value: 'en', domain: 'getcadcraft.com', path: '/' }]);
  console.log('  info: the underline itself needs a dictionary; this headless browser: ' + await page.evaluate(() => navigator.language));
} catch (e) { fail++; console.log('  FAIL ' + (e.stack || e).toString().slice(0, 600)); await shot('error').catch(() => {}); }
const real = problems.filter((p) => !/429|Failed to load resource/.test(p));
ok(real.length === 0, 'no page errors', real.slice(0, 5));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
