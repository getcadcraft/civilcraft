#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-fontpicker.mjs — the font dropdown (0.13 FX.831; font-picker.js) in the Text style dialog and the MTEXT editor, in the lab, headless.
 *
 *   node tools/cadcraft-test/browser-fontpicker.mjs [--shots <dir>]
 *
 * Run as root (test admin). The computer's fonts are faked (queryLocalFonts stub, and a fake Studio bridge); a real Studio window is not run.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const args = process.argv.slice(2);
const si = args.indexOf('--shots');
const SHOTS = si >= 0 ? args[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra !== '' ? ' — ' + extra : '')); } };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const problems = [];

async function newPage(initScript) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await ctx.addCookies([{ name: admin.name, value: admin.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  await ctx.addInitScript(() => { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cadcraft.tour', 'skipped'); });
  if (initScript) await ctx.addInitScript(initScript);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraft);
  return page;
}
const typeCmd = async (page, s) => { await page.click('[data-cmd-input]'); await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(200); };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const opts = (page) => page.$$eval('[data-fp-list] [role=option]', (o) => o.map((x) => (x.querySelector('.cc-fp-name') || x).textContent.replace(/\s*✓$/, '')));
const heads = (page) => page.$$eval('[data-fp-list] .cc-fp-head', (o) => o.map((x) => x.textContent));
const shown = (page) => page.$$eval('[data-fp-list] [role=option]', (o) => o.filter((x) => x.offsetParent).map((x) => (x.querySelector('.cc-fp-name') || x).textContent));
// MW.702: every row that can write words, after scrolling to it (words are drawn as rows come into view)
const sampled = (page) => page.evaluate(async () => {
  const list = document.querySelector('[data-fp-list]'), rows = [...list.querySelectorAll('[data-fp-value]')], top = list.scrollTop;
  for (const o of rows) { o.scrollIntoView({ block: 'nearest' }); await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30))); }
  list.scrollTop = top;
  return rows.map((o) => { const w = o.querySelector('.cc-fp-sample'); return { value: o.dataset.fpValue, name: (o.querySelector('.cc-fp-name') || o).textContent, sample: w ? w.textContent : null, face: (w || o).style.fontFamily }; });
});
const shownHeads = (page) => page.$$eval('[data-fp-list] .cc-fp-head', (o) => o.filter((x) => x.offsetParent).map((x) => x.textContent));
const style = (page, n) => page.evaluate((n) => window.cadcraft.doc.textStyles.get(n), n);
const pickBy = async (page, hookSel, label) => { await page.click(hookSel); await page.waitForSelector('[data-fp-list]:not([hidden])'); await page.click(`[data-fp-list] [role=option]:text-is("${label}")`); await page.waitForTimeout(150); };

try {
  const LOCAL = () => { window.queryLocalFonts = async () => [{ family: 'Zzz Local Serif', style: 'Regular' }, { family: 'Zzz Local Serif', style: 'Bold' }, { family: 'Arial', style: 'Regular' }, { family: 'Alpha Mono', style: 'Regular' }]; };
  const page = await newPage(LOCAL);

  console.log('\n== Text style dialog: the dropdown');
  await typeCmd(page, 'STYLE');
  await page.waitForSelector('[data-text-style]');
  await page.click('[data-ts-act="new"]'); await page.fill('[data-ts-input]', 'Notes'); await page.click('[data-ts-ok]');
  await page.click('[data-ts-font]');
  await page.waitForSelector('[data-fp-list]:not([hidden])');
  const o1 = await opts(page);
  ok(o1.includes('Arial') && o1.includes('Impact') && o1.includes('Comic Sans MS') && o1.length >= 14, 'the dropdown shows the whole common list', o1.join('|'));
  ok(JSON.stringify(await heads(page)).includes('Built-in') && JSON.stringify(await heads(page)).includes('Common fonts'), 'groups Built-in and Common fonts', JSON.stringify(await heads(page)));
  ok(!JSON.stringify(await heads(page)).includes('SHX'), 'no SHX group when no SHX font is loaded');
  const faces = await page.$$eval('[data-fp-list] [data-fp-value="Georgia"], [data-fp-list] [data-fp-value="Courier New"]', (o) => o.map((x) => x.style.fontFamily));
  ok(faces.length === 2 && /serif/.test(faces[0]) && /monospace/.test(faces[1]), 'each font is drawn in its own face', faces.join(' | '));
  ok(!(await page.$('[data-fp-list] .cc-fp-sample')), 'MW.702: the Text style dialog keeps names (no words to show)');
  ok(await page.getAttribute('[data-ts-font]', 'aria-haspopup') === 'listbox' && await page.$('[data-fp-list][role=listbox] [role=option][aria-selected]'), 'listbox and option roles, aria-haspopup');
  await shot(page, 'fx831-dropdown-first');

  console.log('\n== pick a common font; the style, sample follow');
  await page.click('[data-fp-list] [role=option]:text-is("Courier New")');
  await page.waitForTimeout(200);
  ok((await style(page, 'Notes')).font === 'Courier New', 'picking Courier New sets the style font');
  ok(/Courier New/.test(await page.$eval('[data-ts-sample]', (e) => e.style.fontFamily)), 'the sample line is drawn in it');
  ok(/Courier New/.test(await page.$eval('[data-ts-font] .cc-fp-face', (e) => e.style.fontFamily)) && (await page.textContent('[data-ts-font]')).includes('Courier New'), 'the closed control shows the font in its face');
  ok(/Notes/.test(await page.textContent('[data-ts-note]')), 'the status line says the style changed', await page.textContent('[data-ts-note]'));

  console.log('\n== with a font already set the list is still whole');
  await page.click('[data-ts-font]');
  await page.waitForSelector('[data-fp-list]:not([hidden])');
  const o2 = await opts(page);
  ok(o2.length === o1.length && o2.includes('Verdana'), 'the whole list shows with Courier New set', o2.length + ' vs ' + o1.length);
  ok(await page.$eval('[data-fp-list] [data-fp-value="Courier New"]', (e) => e.getAttribute('aria-selected') === 'true'), 'the current font is marked');
  console.log('\n== keyboard');
  await page.keyboard.press('ArrowDown');   // from the search box into the list: letters jump there
  await page.keyboard.type('ge');
  ok(await page.$eval('[data-fp-list] .is-active', (e) => e.textContent.startsWith('Georgia')), 'type-ahead "ge" lands on Georgia');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Escape');
  ok(await page.$eval('[data-fp-pop]', (e) => e.hidden) && await page.isVisible('[data-text-style]'), 'Escape closes the list and leaves the dialog open');
  ok((await style(page, 'Notes')).font === 'Courier New', 'Escape changed nothing');
  await page.focus('[data-ts-font]'); await page.keyboard.press('ArrowDown');
  await page.waitForSelector('[data-fp-list]');
  await page.keyboard.press('ArrowDown'); await page.keyboard.type('ge'); await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  ok((await style(page, 'Notes')).font === 'Georgia', 'keyboard: open, type-ahead, Enter picks Georgia', (await style(page, 'Notes')).font);
  ok(await page.evaluate(() => document.activeElement?.matches('[data-ts-font]')), 'focus returns to the button');

  console.log('\n== search box (MW.209)');
  await page.click('[data-ts-font]');
  await page.waitForSelector('[data-fp-search]');
  const all = await shown(page);
  ok(await page.evaluate(() => document.activeElement?.matches('[data-fp-search]')), 'the list opens with the cursor in the search box');
  ok((await page.$eval('[data-fp-search]', (e) => e.type === 'search' && !!e.getAttribute('aria-label') && !!e.placeholder && e.getBoundingClientRect().bottom <= document.querySelector('[data-fp-list]').getBoundingClientRect().top + 1)), 'a labelled search box with a hint sits above the fonts');
  await page.keyboard.type('rom');
  ok(JSON.stringify(await shown(page)) === JSON.stringify(['Times New Roman', 'Other...']) && JSON.stringify(await shownHeads(page)) === JSON.stringify(['Common fonts']), 'typing "rom" leaves only matching fonts and their heading', JSON.stringify([await shown(page), await shownHeads(page)]));
  await shot(page, 'mw209-rom');
  await page.keyboard.press('ArrowDown');
  ok(await page.evaluate(() => document.activeElement?.matches('[data-fp-list]')), 'Down moves into the list');
  await page.keyboard.press('ArrowUp');
  ok(await page.evaluate(() => document.activeElement?.matches('[data-fp-search]')), 'Up from the first row goes back to the box');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  ok((await style(page, 'Notes')).font === 'Times New Roman' && await page.$eval('[data-fp-pop]', (e) => e.hidden), 'Down then Enter sets the font and closes the list', (await style(page, 'Notes')).font);

  await page.click('[data-ts-font]');
  ok(await page.inputValue('[data-fp-search]') === '' && (await shown(page)).length === all.length, 'opening again: the box is empty and the whole list is back');
  await page.keyboard.type('zzzz');
  ok(await page.isVisible('[data-fp-none]') && /No font name matches/.test(await page.textContent('[data-fp-none]')) && JSON.stringify(await shown(page)) === '["Other..."]' && await page.isVisible('[data-fp-other-opt]'), 'no match: a line says so and Other... is still there', JSON.stringify(await shown(page)));
  await shot(page, 'mw209-none');
  await page.keyboard.press('Escape');
  ok(await page.inputValue('[data-fp-search]') === '' && await page.isVisible('[data-fp-pop]') && !(await page.isVisible('[data-fp-none]')), 'the first Escape empties the box');
  await page.keyboard.press('Escape');
  ok(!(await page.isVisible('[data-fp-pop]')) && await page.isVisible('[data-text-style]') && (await style(page, 'Notes')).font === 'Times New Roman', 'the second Escape closes the list, the dialog stays, nothing changed');
  await page.click('[data-ts-font]'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  ok((await style(page, 'Notes')).font === 'Times New Roman', 'Enter in the empty box keeps the font in use', (await style(page, 'Notes')).font);
  await page.click('[data-ts-font]'); await page.keyboard.type('VERD'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  ok((await style(page, 'Notes')).font === 'Verdana', 'Enter in the box picks the first font left, whatever the capitals', (await style(page, 'Notes')).font);
  await page.click('[data-ts-font]'); await page.keyboard.type('My Own Face'); await page.keyboard.press('Enter');
  await page.waitForSelector('[data-fp-other]:not([hidden])');
  ok(await page.inputValue('[data-fp-other]') === 'My Own Face', 'with no match, Enter puts the typed name into Other...');
  await page.press('[data-fp-other]', 'Escape');

  console.log('\n== Other…');
  await page.click('[data-ts-font]'); await page.click('[data-fp-other-opt]');
  await page.waitForSelector('[data-fp-other]:not([hidden])');
  await page.fill('[data-fp-other]', '  My "Odd"{Font}  '); await page.press('[data-fp-other]', 'Enter');
  await page.waitForTimeout(150);
  ok((await style(page, 'Notes')).font === 'My OddFont', 'a typed name is sanitised and stored', (await style(page, 'Notes')).font);
  ok((await page.textContent('[data-ts-font]')).includes('My OddFont'), 'a font in no list still shows in the closed control');

  console.log('\n== text that uses the style follows');
  await page.click('[data-ts-close]');
  await typeCmd(page, 'TEXT'); await typeCmd(page, '0,0'); await typeCmd(page, '2.5'); await typeCmd(page, '0'); await typeCmd(page, 'Hello'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  await typeCmd(page, 'STYLE'); await page.waitForSelector('[data-text-style]');
  await pickBy(page, '[data-ts-font]', 'Georgia');
  ok(/1/.test(await page.textContent('[data-ts-note]')) && /Georgia/.test(JSON.stringify(await style(page, 'Notes'))), 'the one text that uses Notes followed', await page.textContent('[data-ts-note]'));

  console.log('\n== SHX fonts and the computer\'s fonts');
  const bytes = [...fs.readFileSync(path.join(REPO, 'fixtures/shx/cc-block.shx'))];
  await page.evaluate(async (bytes) => {
    const m = await import('/assets/apps/cadcraft/dev/shx-text.js');   // the page's import map gives the module the app itself uses
    if (!m.LIB.add('cc-block.shx', new Uint8Array(bytes)).ok) throw new Error('SHX fixture not loaded');
  }, bytes);
  await page.click('[data-ts-font]');
  await page.waitForSelector('[data-fp-list]:not([hidden])');
  ok((await heads(page)).includes('SHX fonts in this drawing') && (await opts(page)).includes('cc-block.shx'), 'a loaded SHX font shows in its group', (await heads(page)).join('|'));
  ok(await page.isVisible('[data-fp-local]'), 'Chromium: a "Show my computer\'s fonts" button');
  await page.click('[data-fp-local]');
  await page.waitForSelector('[data-fp-list] [data-fp-value="Zzz Local Serif"]');
  const o3 = await opts(page);
  ok((await heads(page)).includes('This computer') && o3.filter((x) => x === 'Zzz Local Serif').length === 1 && o3.filter((x) => x === 'Arial').length === 1, 'the computer\'s fonts fill in, deduped (Arial once, Zzz once)', o3.join('|'));
  ok(!(await page.isVisible('[data-fp-local]')), 'the button goes once the fonts are shown');
  ok(await page.evaluate(() => document.activeElement?.matches('[data-fp-list]')), 'the list keeps the keyboard focus');
  await shot(page, 'fx831-dropdown');
  await page.click('[data-fp-list] [role=option]:text-is("cc-block.shx")');
  await page.waitForTimeout(150);
  ok((await style(page, 'Notes')).font === 'cc-block.shx', 'picking the SHX font sets it on the style');
  await page.click('[data-ts-close]');

  console.log('\n== the MTEXT editor uses the same dropdown');
  await page.evaluate(() => { window.cadcraft.doc.current.textStyle = 'Standard'; });
  await typeCmd(page, 'MTEXT'); await typeCmd(page, '0,-20'); await typeCmd(page, '60,-40');
  await page.waitForSelector('[data-text-edit]');
  await page.keyboard.type('Some words');
  await page.keyboard.press('Control+a');
  await page.click('[data-te-font]');
  await page.waitForSelector('[data-fp-list]:not([hidden])');
  const o4 = await opts(page);
  ok(o4.includes('Courier New') && o4.includes('cc-block.shx') && o4.includes('Zzz Local Serif') && (await heads(page)).includes('Built-in'), 'the editor lists Built-in, SHX, Common and computer fonts', o4.join('|'));
  ok(o4[0] === 'Style font', 'the default entry is called Style font', o4[0]);
  await shot(page, 'fx831-mtext');
  ok(await page.evaluate(() => document.activeElement?.matches('[data-fp-search]')), 'editor: the cursor is in the search box');
  await page.keyboard.type('zzzz');
  ok(await page.isVisible('[data-fp-none]') && JSON.stringify(await shown(page)) === '["Other..."]', 'editor: no match says so and keeps Other...', JSON.stringify(await shown(page)));
  await page.keyboard.press('Escape');
  await page.keyboard.type('cour'); await shot(page, 'mw209-mtext');
  ok(JSON.stringify(await shown(page)) === JSON.stringify(['Courier New', 'Other...']), 'editor: "cour" leaves Courier New', JSON.stringify(await shown(page)));
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  ok(await page.isVisible('[data-text-edit]'), 'editor: it stays open after the pick');
  await page.waitForTimeout(150);
  await page.keyboard.press('Control+Enter'); await page.waitForTimeout(250);
  const m = await page.evaluate(() => [...window.cadcraft.doc.all()].filter((e) => e.type === 'text' && e.s && e.s.includes('Some words')).map((e) => e.mt));
  ok(m.length === 1 && /Courier New/.test(m[0] || ''), 'the picked font is written into the MTEXT', JSON.stringify(m));

  console.log('\n== MTEXT: each row writes the text being edited (MW.702)');
  await typeCmd(page, 'MTEXT'); await typeCmd(page, '0,-60'); await typeCmd(page, '60,-80');
  await page.waitForSelector('[data-text-edit]');
  await page.click('[data-te-font]'); await page.waitForSelector('[data-fp-list]:not([hidden])');
  ok(!(await page.$('[data-fp-list] .cc-fp-sample')) && (await opts(page)).includes('Georgia'), 'an empty box: the rows show names only');
  await page.keyboard.press('Escape');
  await page.click('[data-text-edit]'); await page.keyboard.type('Room 101');
  await page.click('[data-te-font]'); await page.waitForSelector('[data-fp-list]:not([hidden])');
  const rs = await sampled(page), faced = rs.filter((r) => r.value !== 'cc-block.shx');
  ok(faced.length >= 14 && faced.every((r) => r.sample === 'Room 101' && r.face && r.name), 'every row writes "Room 101" in its font, the name beside', JSON.stringify(faced.filter((r) => r.sample !== 'Room 101' || !r.face).slice(0, 4)));
  ok(rs.find((r) => r.value === 'cc-block.shx')?.sample === null, 'an SHX font, which the page cannot draw, shows its name only');
  ok(rs.some((r) => r.value === 'Zzz Local Serif' && r.sample === 'Room 101') && /Georgia/.test(rs.find((r) => r.value === 'Georgia')?.face || ''), 'computer fonts write the words too');
  await shot(page, 'mw702-mtext');
  await page.keyboard.type('georg');
  ok(JSON.stringify(await shown(page)) === JSON.stringify(['Georgia', 'Other...']), 'search still matches the name', JSON.stringify(await shown(page)));
  await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  await page.keyboard.press('Control+Enter'); await page.waitForTimeout(250);

  console.log('\n== a fake Studio bridge (no permission question, no button)');
  await page.evaluate(async () => {
    const m = await import('/assets/apps/cadcraft/dev/font-picker.js');
    m.setFontSources({ desktop: { systemFonts: async () => [{ id: 1, family: 'Bridge Sans', style: 'Regular' }, { id: 2, family: 'Bridge Sans', style: 'Bold' }, { id: 3, family: 'Aaa Bridge', style: 'Regular' }] } });
  });
  await typeCmd(page, 'STYLE'); await page.waitForSelector('[data-text-style]');
  await page.click('[data-ts-font]'); await page.waitForSelector('[data-fp-list]:not([hidden])');
  const o5 = await opts(page);
  ok(o5.includes('Bridge Sans') && o5.indexOf('Aaa Bridge') < o5.indexOf('Bridge Sans') && o5.filter((x) => x === 'Bridge Sans').length === 1 && !o5.includes('Zzz Local Serif'), 'bridge families: deduped and sorted, from the bridge only', o5.slice(-6).join('|'));
  ok(!(await page.isVisible('[data-fp-local]')), 'no "Show my computer\'s fonts" button in Studio');
  await page.keyboard.press('Escape'); await page.click('[data-ts-close]');
  await page.context().close();

  console.log('\n== permission refused');
  const p2 = await newPage(() => { window.queryLocalFonts = async () => { throw new DOMException('no', 'NotAllowedError'); }; });
  await typeCmd(p2, 'STYLE'); await p2.waitForSelector('[data-text-style]');
  await p2.click('[data-ts-font]'); await p2.waitForSelector('[data-fp-list]:not([hidden])');
  await p2.click('[data-fp-local]');
  await p2.waitForSelector('[data-fp-refused]');
  ok((await opts(p2)).includes('Verdana') && /not shared/.test(await p2.textContent('[data-fp-refused]')), 'a refusal leaves the common list and shows a short note');
  await p2.context().close();

  console.log('\n== no queryLocalFonts (Firefox, Safari)');
  const p3 = await newPage(() => { delete window.queryLocalFonts; Object.defineProperty(window, 'queryLocalFonts', { value: undefined, configurable: true }); });
  await typeCmd(p3, 'STYLE'); await p3.waitForSelector('[data-text-style]');
  await p3.click('[data-ts-font]'); await p3.waitForSelector('[data-fp-list]:not([hidden])');
  ok(!(await p3.$('[data-fp-local]')) && !(await heads(p3)).includes('This computer') && (await opts(p3)).includes('Georgia'), 'the computer group is absent, the rest works');
  await p3.context().close();
} catch (e) {
  fail++; console.log('  FAIL script error: ' + (e.stack || e));
}
const real = problems.filter((p) => !/favicon|Failed to load resource.*(404|403)/.test(p));
ok(real.length === 0, 'no console errors', real.join(' / '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
