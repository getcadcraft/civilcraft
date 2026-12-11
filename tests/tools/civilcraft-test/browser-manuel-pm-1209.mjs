#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-manuel-pm-1209.mjs — request #2593 lane 1 (2026-12-09). A packed page (browser edition / Studio) translates the toolbar groups' aria-label in
 * place (app-lang-boot.js), which broke every command selector that named a group by it. Here the lab page and the released page are opened (PRO-cad1),
 * the group labels are then changed to Spanish words exactly as the packed page does, and every ribbon tab is read: the lab must show no "not built"
 * button and Pad / Corridors / Corridor templates must run; the released 0.13 page (/use) is the control and must show the fault.
 *   Run as root: flock /var/lock/cmp-browser.lock timeout 280 node tools/civilcraft-test/browser-manuel-pm-1209.mjs
 * Shots in tmp/shots/msg1209-civ-manuel-pm/.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const SHOTS = path.join(REPO, 'tmp/shots/msg1209-civ-manuel-pm'); fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 500) : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const admin = (cmd) => JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), cmd, 'civmpm1209'], { encoding: 'utf8' }) || '{}');
const t0 = Date.now();
admin('up'); const sess = admin('session');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-blink-features=AutomationControlled', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ES = { File: 'Archivo', Edit: 'Edición', View: 'Vista', Export: 'Exportar', Surface: 'Superficie', Design: 'Diseño', GIS: 'SIG' };
const problems = [];
async function visit(label, url) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'es-ES' });
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); } catch { /* */ } });
  await ctx.addCookies([{ name: sess.name, value: sess.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true }]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(label + ' pageerror: ' + e.message));
  await page.goto(BASE + url, { waitUntil: 'networkidle' });
  while (await page.$('[data-autosave-dialog][open] [data-autosave-discard]')) { await page.click('[data-autosave-dialog][open] [data-autosave-discard]').catch(() => {}); await page.waitForTimeout(150); }
  await page.waitForFunction(() => window.civilcraft?.project); await page.waitForTimeout(1500);
  // what app-lang-boot.js does to the printed markup of a packed page
  const changed = await page.evaluate((es) => { let n = 0; for (const g of document.querySelectorAll('.cv-tools .cv-tool-group')) { const k = g.getAttribute('aria-label'); if (es[k]) { g.setAttribute('aria-label', es[k]); n++; } } return n; }, ES);
  await page.waitForTimeout(800);
  return { page, ctx, changed };
}
const tabsRead = async (page, shotName) => {
  const tabs = await page.$$eval('[data-ws-tab]', (e) => e.map((x) => x.dataset.wsTab));
  const nb = []; const seen = {};
  for (const tb of tabs) {
    await page.click('[data-ws-tab="' + tb + '"]'); await page.waitForTimeout(450);
    const r = await page.evaluate(() => [...document.querySelectorAll('[data-ws-command]')].map((b) => [b.dataset.wsCommand, b.classList.contains('ws-notbuilt'), b.getAttribute('aria-disabled') === 'true']));
    if (process.env.DBG) console.log('      tab', tb, r.length, r.filter((x) => /pad|corr/.test(x[0])).map((x) => x.join('/')).join(' '));
    for (const [id, notbuilt] of r) { seen[id] = true; if (notbuilt) nb.push(id); }
    if (shotName && tb === 't2') await page.screenshot({ path: path.join(SHOTS, shotName) });
  }
  return { nb: [...new Set(nb)], seen, tabs };
};
try {
  console.log('\nControl: released 0.13 page (/use/civilcraft), group labels in Spanish');
  { const { page, ctx, changed } = await visit('use', '/use/civilcraft?workspace=pro-cad1');
    ok(changed >= 5, 'group labels changed to Spanish: ' + changed);
    const r = await tabsRead(page, '01-use-spanish-labels.png');
    ok(r.nb.length >= 15 && r.nb.includes('surface.breakline'), 'released page: the fault shows (' + r.nb.length + ' not built, incl. breakline)', r.nb);
    ok(r.tabs.length <= 6 && !r.seen['design.pad'] && !r.seen['surface.corridors'], 'released page: the Site and Corridors tabs are gone, so Pad and Corridors have no button (tabs left: ' + r.tabs.length + ')', r.tabs);
    console.log('       on the released page: seen ' + Object.keys(r.seen).filter((x) => /pad|corridor/.test(x)).join(', ') + '; not built ' + r.nb.filter((x) => /pad|corridor/.test(x)).join(', '));
    await ctx.close(); }
  console.log('\nLab page, same Spanish labels');
  { const { page, ctx, changed } = await visit('lab', '/lab/civilcraft?workspace=pro-cad1');
    ok(changed >= 5, 'group labels changed to Spanish: ' + changed);
    const r = await tabsRead(page, '02-lab-spanish-labels.png');
    ok(r.nb.filter((x) => x !== 'surface.create-points').length === 0, 'lab: no ribbon button is "not built" in any tab (Create points has no toolbar button in the lab yet: another lane, MW.485)', r.nb);
    ok(r.tabs.length >= 10, 'lab: all ' + r.tabs.length + ' ribbon tabs are there (Site, Corridors, Drainage ... included)', r.tabs);
    ok(['design.pad', 'surface.corridors', 'surface.corridor-templates', 'surface.breakline', 'surface.terrains'].every((id) => r.seen[id]), 'Pad, Corridors, Corridor templates, Breakline and Terrains all have a button');
    const q = await page.evaluate(() => { const w = window.civilcraftWorkspace; return w ? Object.keys(w).slice(0, 5) : null; });
    // can() for the design commands through the ribbon's own buttons: reasons are about state, never "not in this version"
    const reasons = await page.evaluate(() => [...document.querySelectorAll('[data-ws-command]')].map((b) => b.title).filter((t) => /no est[aá] en esta versi|Aún no está/.test(t)));
    ok(reasons.length === 0, 'no tooltip says "not in this version"', reasons);
    // Pad: the ribbon button starts the Pad tool; Corridors opens the panel; Corridor templates opens its dialog
    await page.evaluate(() => window.civilcraft.project.addPoint && 0);
    const tabOf = async (id) => { for (const tb of await page.$$eval('[data-ws-tab]', (e) => e.map((x) => x.dataset.wsTab))) { await page.click('[data-ws-tab="' + tb + '"]'); await page.waitForTimeout(250); if (await page.$('[data-ws-command="' + id + '"]')) return tb; } return null; };
    const padBtn = async () => { await tabOf('design.pad'); return page.$('[data-ws-command="design.pad"]'); };
    // the Pad needs surface points to be enabled in some builds: load a few
    await page.evaluate(async () => { const pts = []; let n = 1; for (let x = 0; x <= 100; x += 25) for (let y = 0; y <= 100; y += 25) pts.push([String(n++), x, y, 100 + x * 0.05, 'G']); await window.civilcraft.openText(JSON.stringify({ format: 'civilcraft-project', version: 1, name: 'mpm', units: 'ft', points: pts, seq: 100, alignments: [{ id: 'a1', name: 'Main', start: 0, pis: [{ x: 0, y: 50, r: 0 }, { x: 100, y: 50, r: 0 }], pvis: [{ sta: 0, z: 101, L: 0 }, { sta: 100, z: 101, L: 0 }], sampling: null, corridor: null }], pads: [], features: [] }), 'mpm.civilcraft.json'); });
    await page.waitForTimeout(1200);
    const b = await padBtn();
    ok(!!b && (await b.getAttribute('aria-disabled')) !== 'true', 'Pad button is enabled once there is a surface');
    await b.click(); await page.waitForTimeout(400);
    ok((await page.evaluate(() => window.civilcraft.tool)) === 'pad', 'clicking Pad starts the Pad tool: ' + (await page.evaluate(() => window.civilcraft.tool)));
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await tabOf('surface.corridors');
    const cb = await page.$('[data-ws-command="surface.corridors"]');
    ok(!!cb && (await cb.getAttribute('aria-disabled')) !== 'true', 'Corridors button is enabled');
    await page.evaluate(() => window.civilcraft.select({ kind: 'alignment', id: 'a1' })); await page.waitForTimeout(300);
    await cb.click(); await page.waitForTimeout(700);
    const co = await page.evaluate(() => { const e = document.querySelector('[data-co-explorer]'); return { exists: !!e, open: !!e && (e.hasAttribute('open') || !e.hidden), pressed: document.querySelector('[data-ws-command="surface.corridors"]')?.getAttribute('aria-pressed'), r: e ? Math.round(e.getBoundingClientRect().width) : 0 }; });
    ok(co.exists && co.r > 100, 'clicking Corridors opens the Corridors panel', co);
    await page.screenshot({ path: path.join(SHOTS, '03-lab-pad-corridors.png') });
    await tabOf('surface.corridor-templates');
    const tb = await page.$('[data-ws-command="surface.corridor-templates"]');
    ok(!!tb && (await tb.getAttribute('aria-disabled')) !== 'true', 'Corridor templates button is enabled');
    await tb.click(); await page.waitForTimeout(600);
    ok(await page.evaluate(() => [...document.querySelectorAll('dialog[open], [data-tpl-dialog]:not([hidden])')].length > 0 || !!document.querySelector('[data-tpl-explorer]')), 'clicking Corridor templates opens the templates window');
    await page.screenshot({ path: path.join(SHOTS, '04-lab-templates.png') });
    await page.keyboard.press('Escape');
    // the Landscape workspace still hides and shows its groups with the new key (groups Surface / Design / GIS hide while it is on)
    await page.evaluate(() => { const s = document.querySelector('[data-ls-workspace]'); s.value = 'landscape'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForTimeout(500);
    const hidden = await page.evaluate(() => ['Surface', 'Design', 'GIS'].map((k) => document.querySelector('.cv-tools [data-tb-key="' + k + '"]')?.hidden));
    ok(hidden.every((x) => x === true), 'Landscape on hides Surface, Design and GIS groups by key', hidden);
    const lsShown = await page.evaluate(() => { const g = document.querySelector('.cv-tools [data-tb-key="Landscape"]'); return g && !g.hidden; });
    ok(lsShown, 'the Landscape group shows');
    await page.evaluate(() => { const s = document.querySelector('[data-ls-workspace]'); s.value = 'civil'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForTimeout(400);
    const back = await page.evaluate(() => ['Surface', 'Design', 'GIS'].map((k) => document.querySelector('.cv-tools [data-tb-key="' + k + '"]')?.hidden));
    ok(back.every((x) => x === false), 'back to Civil: the groups show again', back);
    await ctx.close(); }
  ok(problems.length === 0, 'no page errors', problems);
} finally { await browser.close(); admin('down'); }
console.log(`\n${pass} passed, ${fail} failed, ${(Date.now() - t0) / 1000}s`);
process.exit(fail ? 1 : 0);
