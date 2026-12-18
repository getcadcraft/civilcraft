// SPDX-License-Identifier: Apache-2.0
// gpu-with: fixtures/showcase/cadcraft-hvac-office.dwg
// Step pictures for /tutorials/cadcraft/review-links (MW.961), from the lab build on the workstation. Revokes its link at the end.
//   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw961-shots --lab --timeout 600 -- tools/cadcraft-test/shots-review-link.mjs
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const OUT = 'tmp/shots/mw961-help', F = 'cadcraft-hvac-office.dwg';
fs.mkdirSync(OUT, { recursive: true });
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { for (const [k, v] of [['cadcraft.tour', 'skipped'], ['cc-newhere', 'skipped'], ['cc-tours', 'off'], ['cc-autofocus', 'off']]) localStorage.setItem(k, v); } catch {} });
const main = await ctx.newPage();
const wait = (ms = 400) => main.waitForTimeout(ms);
const cmd = async (...words) => { await main.click('[data-cmd-input]'); for (const w of words) { await main.keyboard.type(w); await main.keyboard.press('Enter'); await wait(300); } };
const closeDlg = async () => { await main.locator('dialog[data-rlink] .dlg-head-cc button').click(); await wait(800); };
/** The orange ring and numbered disc of the tutorial pictures. */
const ring = async (loc, n) => {
  const r = await loc.boundingBox();
  await main.evaluate(({ r, n }) => {
    const add = (css, text = '') => { const d = document.createElement('div'); d.setAttribute('data-hw-ring', ''); d.textContent = text; d.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;' + css; document.body.appendChild(d); };
    add(`border:3px solid #e8590c;border-radius:6px;box-shadow:0 0 0 2px rgba(255,255,255,.85);left:${r.x - 4}px;top:${r.y - 4}px;width:${r.width + 8}px;height:${r.height + 8}px`);
    add(`width:46px;height:46px;border-radius:50%;background:#e8590c;color:#fff;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.45);font:700 26px/40px Arial,sans-serif;text-align:center;left:${Math.max(4, r.x + r.width - 8)}px;top:${r.y + r.height - 8}px`, String(n));
  }, { r, n });
};
const clear = () => main.evaluate(() => document.querySelectorAll('[data-hw-ring]').forEach((d) => d.remove()));
let made = false;
try {
  await main.goto(BASE + '/lab/cadcraft?workspace=pro-cad1', { waitUntil: 'load', timeout: 90000 });
  await main.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands, null, { timeout: 90000 });
  await wait(1500);
  await main.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  const no = main.getByText('No thanks', { exact: true }); if (await no.count()) await no.first().click().catch(() => {});
  await main.setInputFiles('[data-file]', 'fixtures/showcase/' + F);
  await main.waitForFunction((n) => window.cadcraft.doc.meta.source === n && window.cadcraft.doc.model.size > 0, F, { timeout: 60000 });
  await wait(2000);
  console.log('layouts', await main.evaluate(() => window.cadcraft.doc.layouts.map((l) => l.name + ':' + l.entities.size)));
  await cmd('ZOOM', 'E'); await wait(800);
  await main.getByRole('tab', { name: 'Annotate', exact: true }).first().click();
  await wait(800);
  const button = main.getByRole('button', { name: /Review link/ }).locator('visible=true').first();
  await ring(button, 1);
  await main.screenshot({ path: OUT + '/1.png' });
  await clear();

  await cmd('REVIEWLINK');
  await main.locator('dialog[data-rlink]').waitFor(); await wait(1500);
  await main.fill('#cc-rlink-project', 'Office HVAC, floor plan');
  await main.click('[data-rlink-make]');
  await main.waitForFunction(() => !!document.querySelector('[data-rlink-url]')?.value && /Link made/.test(document.querySelector('[data-rlink-status]').textContent), null, { timeout: 90000 });
  made = true;
  const url = await main.locator('[data-rlink-url]').inputValue();

  const rc = await browser.newContext({ viewport: { width: 1440, height: 1200 } });
  const p = await rc.newPage();
  await p.goto(url, { waitUntil: 'load', timeout: 60000 });
  const draw = async (tool, a, b, text) => {
    await p.click(`[data-markup-tool="${tool}"]`);
    const svg = p.locator('[data-markup-sheet]').first();
    await svg.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await p.waitForTimeout(600);
    if (text) await p.fill('#review-mk-text', text);
    const box = await svg.boundingBox(), loaded = p.waitForEvent('load', { timeout: 30000 });
    await p.mouse.move(box.x + box.width * a[0], box.y + box.height * a[1]); await p.mouse.down();
    if (b) await p.mouse.move(box.x + box.width * b[0], box.y + box.height * b[1], { steps: 8 });
    await p.mouse.up(); await loaded;
    await p.locator('[data-markup-tools]:not([hidden])').waitFor();
  };
  await p.locator('[data-markup-tools]:not([hidden])').waitFor();
  await p.fill('#review-mk-name', 'Anna');
  await draw('cloud', [0.16, 0.22], [0.36, 0.44]);
  await draw('note', [0.18, 0.5], null, 'Move this diffuser off the beam');
  await p.fill('#review-mk-name', 'Ben');
  await draw('cloud', [0.58, 0.52], [0.78, 0.74]);
  await draw('arrow', [0.5, 0.2], [0.62, 0.36]);
  await draw('note', [0.45, 0.17], null, 'Check this duct size');
  await p.locator('[data-markup-sheet]').first().evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await p.waitForTimeout(900);
  await p.locator('[data-markup-sheet]').first().screenshot({ path: OUT + '/2.png' });

  await main.locator('[data-rlink-link]').first().locator('[data-rlink-show]').click();
  await main.locator('[data-rlink-markup]').nth(4).waitFor({ timeout: 30000 });
  await closeDlg();
  await main.mouse.move(700, 600); await wait(800);
  await main.screenshot({ path: OUT + '/3.png' });
} catch (e) {
  console.log('FAILED: ' + e.message.split('\n').slice(0, 8).join(' | '));
  process.exitCode = 1;
} finally {
  // revoke every link this script made, including one left by an earlier run
  if (made) {
    await main.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    await cmd('REVIEWLINK'); await wait(2500);
    const mine = main.locator('[data-rlink-link]', { hasText: 'Office HVAC, floor plan' });
    for (let i = 0; i < 5 && await mine.count(); i++) { await mine.first().locator('[data-rlink-revoke]').click(); await wait(3000); }
    console.log('links of this script still open: ' + await mine.count());
  }
  await browser.close();
}
