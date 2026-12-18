#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.961: review links on the lab page and the public review page: a link for Layout1, two private reviewers, the markups back in
 *  CadCraft, close, save, revoke.
 *  flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw961 --lab --timeout 600 -- tools/cadcraft-test/browser-review-link.mjs */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';
let pass = 0, fail = 0; const problems = [];
const ok = (c, m, x = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== '' ? ' - ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); } };
const SHOTS = 'tmp/shots/mw961';
fs.mkdirSync(SHOTS, { recursive: true });
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { for (const [k, v] of [['cadcraft.tour', 'skipped'], ['cc-newhere', 'skipped'], ['cc-tours', 'off'], ['cc-autofocus', 'off']]) localStorage.setItem(k, v); } catch {} });
const watch = (p, who) => {
  p.on('console', (m) => { if (m.type() === 'error' && !/api\/(library|account\/library-session)/.test(m.location()?.url || '')) problems.push(who + ' console: ' + m.text() + ' ' + (m.location()?.url || '')); });
  p.on('pageerror', (e) => problems.push(who + ' pageerror: ' + e.message));
  p.on('response', async (r) => { if ((r.status() >= 400 && !/api\/(library|account\/library)/.test(r.url())) || /\/api\/review-markup/.test(r.url())) console.log('    ' + who + ' ' + r.status() + ' ' + r.url().replace(/t=[\w-]+/, 't=…') + (/review-markup/.test(r.url()) ? ' ' + (await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200) : '')); });
};
const wait = (p, ms = 350) => p.waitForTimeout(ms);
const main = await ctx.newPage();
watch(main, 'owner');
const cmd = async (...words) => { await main.click('[data-cmd-input]'); for (const w of words) { await main.keyboard.type(w); await main.keyboard.press('Enter'); await wait(main, 200); } };
const esc = async () => { await main.keyboard.press('Escape'); await main.keyboard.press('Escape'); await wait(main, 150); };
const status = () => main.locator('[data-rlink-status]').textContent();

async function reviewer(who, url, opts = {}) {
  const c = await browser.newContext({ viewport: { width: 1200, height: 1300 }, ...opts });
  const p = await c.newPage(); watch(p, who);
  const res = await p.goto(url, { waitUntil: 'load', timeout: 60000 });
  return { c, p, status: res.status() };
}
/** Draw with the mouse on the first sheet, from/to as fractions of its width and height; the page reloads after a save. */
async function draw(p, tool, a, b, text) {
  await p.click(`[data-markup-tool="${tool}"]`);
  const svg = p.locator('[data-markup-sheet]').first();
  await svg.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await wait(p, 600);
  if (text) await p.fill('#review-mk-text', text);
  console.log('    scroll ' + await p.evaluate(() => scrollY + ' of ' + document.documentElement.scrollHeight));
  const box = await svg.boundingBox();
  const reloaded = p.waitForEvent('load', { timeout: 30000 });
  await p.mouse.move(box.x + box.width * a[0], box.y + box.height * a[1]);
  await p.mouse.down();
  if (b) await p.mouse.move(box.x + box.width * b[0], box.y + box.height * b[1], { steps: 6 });
  await p.mouse.up();
  await reloaded.catch(async (e) => { throw new Error(tool + ' not saved; status: "' + await p.locator('[data-markup-status]').textContent() + '" box ' + JSON.stringify(box) + ' ' + e.message.split('\n')[0]); });
  await p.locator('[data-markup-tools]:not([hidden])').waitFor();
}
const rows = (p) => p.evaluate(() => [...document.querySelectorAll('[data-markup-row]')].map((r) => ({ text: r.textContent.replace(/\s+/g, ' ').trim(), state: r.dataset.state, mine: !r.querySelector('[data-markup-delete]').hidden, id: r.dataset.markupRow, color: r.querySelector('rect').getAttribute('fill') })));

try {
  await main.goto(BASE + '/lab/cadcraft', { waitUntil: 'load', timeout: 90000 });
  await main.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands, null, { timeout: 90000 });
  await wait(main, 1500);
  await main.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  console.log(await machine(main));

  await cmd('RECTANG', '0,0', '200,120'); await esc();
  await cmd('CIRCLE', '100,60', '30'); await esc();
  if (!(await main.evaluate(() => window.cadcraft.doc.layouts.length))) { await cmd('NEWLAYOUT', ''); await esc(); }
  const name = await main.evaluate(() => window.cadcraft.doc.layouts[0].name);
  if ((await main.evaluate(() => window.cadcraft.doc.layout?.name)) !== name) await main.locator('[data-tabs] .cc-tab', { hasText: name }).first().click();
  await wait(main, 500);
  if (!(await main.evaluate(() => [...window.cadcraft.doc.layouts[0].entities.values()].some((e) => e.type === 'viewport')))) { await cmd('MVIEW', '20,20', '250,180'); await esc(); }
  ok((await main.evaluate(() => window.cadcraft.doc.layout?.name)) === name, 'on the layout ' + name);

  console.log('== make the link');
  await cmd('REVIEWLINK');
  await main.locator('dialog[data-rlink]').waitFor();
  await wait(main, 1500);
  await main.fill('#cc-rlink-project', 'MW961 browser run');
  await main.click('[data-rlink-make]');
  await main.waitForFunction(() => !!document.querySelector('[data-rlink-url]')?.value && /Link made|over 3 MB|website|reached|open for/.test(document.querySelector('[data-rlink-status]').textContent), null, { timeout: 90000 }).catch(() => {});
  const url = await main.locator('[data-rlink-url]').inputValue().catch(() => '');
  ok(/\/review\?t=[\w-]{43}$/.test(url), 'a link for ' + name + ' is made', await status());
  await main.screenshot({ path: SHOTS + '/1-dialog.png' });

  console.log('== two private reviewers');
  const A = await reviewer('anna', url), B = await reviewer('ben', url);
  ok(A.status === 200 && (await A.p.locator('[data-markup-sheet]').count()) === 1, 'the page shows the sheet', String(A.status));
  await A.p.locator('[data-markup-tools]:not([hidden])').waitFor();
  const loaded = await A.p.evaluate(async () => { const i = new Image(); i.src = document.querySelector('[data-markup-sheet] image').getAttribute('href'); await i.decode(); return i.naturalWidth; });
  ok(loaded > 800, 'the sheet picture loads', String(loaded));
  await A.p.fill('#review-mk-name', 'Anna');
  await draw(A.p, 'cloud', [0.15, 0.2], [0.35, 0.4]);
  await draw(A.p, 'note', [0.4, 0.3], null, 'Anna: move the circle');
  await B.p.reload();
  await B.p.locator('[data-markup-tools]:not([hidden])').waitFor();
  await B.p.fill('#review-mk-name', 'Ben');
  await draw(B.p, 'cloud', [0.55, 0.55], [0.8, 0.75]);
  await draw(B.p, 'note', [0.6, 0.82], null, 'Ben: check this edge');
  await A.p.reload(); await A.p.locator('[data-markup-tools]:not([hidden])').waitFor();
  const ra = await rows(A.p), rb = await rows(B.p);
  ok(ra.length === 4 && rb.length === 4, 'each sees all four within a reload', [ra.length, rb.length]);
  ok(ra.filter((r) => r.mine).every((r) => r.text.startsWith('Anna')) && ra.filter((r) => r.mine).length === 2 && rb.filter((r) => r.mine).length === 2 && rb.filter((r) => r.mine).every((r) => r.text.startsWith('Ben')), 'Delete shows only on one\'s own', ra);
  ok(new Set(ra.map((r) => r.color)).size === 2, 'two colors', ra.map((r) => r.color));
  const forced = await A.p.evaluate(async (id) => {
    const f = new FormData(); const form = document.querySelector('[data-review-form]');
    for (const [k, v] of Object.entries({ _csrf: form.querySelector('[name=_csrf]').value, t: form.querySelector('[name=t]').value, editor: localStorage.getItem('cc-review-editor'), op: 'delete', markup: id })) f.append(k, v);
    return (await fetch('/api/review-markup', { method: 'POST', body: f })).status;
  }, ra.find((r) => !r.mine).id);
  ok(forced === 403, 'a forced delete of the other\'s markup is refused', String(forced));
  problems.splice(0, problems.length, ...problems.filter((p) => !/anna console: .*403/.test(p)));
  await B.p.click('[data-markup-tool="rect"]');
  await draw(B.p, 'arrow', [0.2, 0.7], [0.3, 0.55]);
  const mine = (await rows(B.p)).filter((r) => r.mine);
  const gone = B.p.waitForEvent('load');
  await B.p.click(`[data-markup-delete="${mine[mine.length - 1].id}"]`); await gone;
  ok((await rows(B.p)).length === 4, 'Ben draws an arrow and deletes it again');
  await A.p.reload(); await A.p.screenshot({ path: SHOTS + '/2-review.png', fullPage: true });
  const nojs = await reviewer('nojs', url, { javaScriptEnabled: false });
  ok((await nojs.p.locator('[data-markup-tools]').isHidden()) && (await nojs.p.locator('[data-review-form]').isVisible()) && (await nojs.p.locator('[data-markup-row]').count()) === 4, 'without JavaScript: no tools, markups listed, comment form there');

  console.log('== back in CadCraft');
  await main.locator('[data-rlink-link]').first().locator('[data-rlink-show]').click();
  await main.locator('[data-rlink-markup]').nth(3).waitFor({ timeout: 30000 });
  ok((await main.locator('[data-rlink-markup]').count()) === 4, 'the window lists the four markups');
  const inkColors = () => main.evaluate(() => {
    const c = document.querySelector('[data-over]'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, n = {};
    for (const [key, r, g, b] of [['red', 200, 30, 30], ['blue', 29, 78, 216]]) { let k = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && Math.abs(d[i] - r) < 12 && Math.abs(d[i + 1] - g) < 12 && Math.abs(d[i + 2] - b) < 12) k++; n[key] = k; }
    return n;
  });
  await main.locator('dialog[data-rlink] .dlg-head-cc button').click();
  await wait(main, 800);
  const ink = await inkColors();
  ok(ink.red > 100 && ink.blue > 100, 'both reviewers\' colors are drawn over the layout', ink);
  await main.screenshot({ path: SHOTS + '/3-overlay.png' });
  await cmd('REVIEWLINK'); await main.locator('[data-rlink-markup]').nth(3).waitFor();
  const annaCloud = main.locator('[data-rlink-markup]', { hasText: 'Anna' }).filter({ hasText: 'Cloud' });
  await annaCloud.locator('[data-rlink-state]').click();
  await main.locator('[data-rlink-markup][data-state="closed"]').waitFor({ timeout: 30000 });
  await A.p.reload();
  const after = await rows(A.p);
  ok(after.filter((r) => r.state === 'closed').length === 1 && after.find((r) => r.state === 'closed').text.includes('Closed'), 'closed in CadCraft shows closed on the review page', after);
  await annaCloud.locator('[data-rlink-answer]').click();
  await annaCloud.locator('[data-rlink-reply]').fill('Moved in the next issue');
  await annaCloud.locator('[data-rlink-reply-send]').click();
  await main.locator('[data-rlink-markup] .cc-muted', { hasText: 'Moved in the next issue' }).waitFor({ timeout: 30000 });
  await A.p.reload();
  ok(/Answer from the sender: Moved in the next issue/.test(await A.p.textContent('[data-review-markups]')), 'the owner\'s answer shows on the review page');
  await main.locator('[data-rlink-person="Ben"]').uncheck();
  await main.locator('dialog[data-rlink] .dlg-head-cc button').click(); await wait(main, 800);
  const hid = await inkColors();
  ok(hid.red > 50 && hid.blue < 20, 'Ben hidden: only Anna\'s color is drawn', hid);
  await cmd('REVIEWLINK'); await main.locator('[data-rlink-markup]').nth(3).waitFor();
  const [dl] = await Promise.all([main.waitForEvent('download', { timeout: 60000 }), main.click('[data-rlink-save]')]);
  const file = SHOTS + '/' + dl.suggestedFilename(); await dl.saveAs(file);
  const pdf = fs.readFileSync(file).toString('latin1');
  ok(pdf.startsWith('%PDF') && (pdf.match(/\/Type \/Annot/g) || []).length === 4, 'Save as markup file: a PDF with four annotations', dl.suggestedFilename());

  console.log('== send again, then revoke');
  await main.locator('[data-rlink-again]').first().click();
  await main.waitForFunction(() => /now shows/.test(document.querySelector('[data-rlink-status]').textContent), null, { timeout: 60000 }).catch(() => {});
  await A.p.reload();
  ok(/now shows/.test(await status()) && (await rows(A.p)).length === 4 && (await A.p.locator('[data-markup-sheet]').count()) === 1, 'sending the sheet again keeps the markups', await status());
  await main.locator('[data-rlink-link]').first().locator('[data-rlink-revoke]').click();
  await main.waitForFunction(() => /revoked/.test(document.querySelector('[data-rlink-status]').textContent), null, { timeout: 30000 }).catch(() => {});
  const res = await A.p.reload();
  ok(res.status() === 404 && /not open/.test(await A.p.textContent('h1')), 'revoked: the normal not found', String(res.status()));
  problems.splice(0, problems.length, ...problems.filter((p) => !/anna console: .*404/.test(p)));

  console.log('== the model view');
  await main.locator('dialog[data-rlink] .dlg-head-cc button').click();
  await main.locator('[data-tabs] .cc-tab').first().click(); await wait(main, 800);
  if (!(await main.evaluate(() => window.cadcraft.doc.model.size))) { await cmd('RECTANG', '0,0', '300,200'); await esc(); }
  await cmd('ZOOM', 'E'); await cmd('REVIEWLINK');
  await main.locator('[data-rlink-make]', { hasText: 'Model' }).waitFor();
  await wait(main, 1500);
  await main.fill('#cc-rlink-project', 'MW961 browser run');
  await main.click('[data-rlink-make]');
  await main.waitForFunction((old) => { const v = document.querySelector('[data-rlink-url]')?.value; return v && v !== old && /Link made/.test(document.querySelector('[data-rlink-status]').textContent); }, url, { timeout: 90000 });
  const url2 = await main.locator('[data-rlink-url]').inputValue();
  const C = await reviewer('cleo', url2);
  await C.p.locator('[data-markup-tools]:not([hidden])').waitFor();
  await C.p.fill('#review-mk-name', 'Cleo');
  await draw(C.p, 'rect', [0.3, 0.3], [0.7, 0.6]);
  const first = main.locator('[data-rlink-link]').first();
  await first.locator('[data-rlink-show]').click();
  await main.locator('[data-rlink-markup]').first().waitFor({ timeout: 30000 });
  await main.locator('dialog[data-rlink] .dlg-head-cc button').click(); await wait(main, 800);
  const m = await inkColors();
  ok((await rows(C.p)).length === 1 && m.red > 100, 'a model-view link: the reviewer\'s rectangle is drawn over the model', m);
  await main.screenshot({ path: SHOTS + '/4-model.png' });
  await cmd('REVIEWLINK'); await first.locator('[data-rlink-revoke]').click();
  await main.waitForFunction(() => /revoked/.test(document.querySelector('[data-rlink-status]').textContent), null, { timeout: 30000 });
} catch (e) {
  fail++; console.log('  FAIL threw: ' + e.message.split('\n').slice(0, 6).join(' | '));
  await main.screenshot({ path: SHOTS + '/error.png' }).catch(() => {});
}
ok(problems.length === 0, 'no console errors', problems.slice(0, 8).join(' || '));
console.log(`\n${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
