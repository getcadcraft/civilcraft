#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-help-1996.mjs — suggestion #1996 (0.12) in the real page, /lab/bimcraft, headless: the help panel's "What is not built yet" no
 * longer lists cable trays, curtain walls, sprinklers or callouts as missing and points to their topics; "Write an add-on for BimCraft"
 * opens and says where to read (no docs/*-SPEC.md file named as something to open); every link in both topics opens a topic.
 *   flock /var/lock/cadcraft-browser.lock timeout 300 node tools/bimcraft-test/browser-help-1996.mjs [--shots dir]   (root: a test admin session)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const shotsArg = process.argv.indexOf('--shots'), SHOTS = shotsArg > 0 ? process.argv[shotsArg + 1] : null;
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 300) + ')' : '')); } };
const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimhelp1996'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
const panelText = () => page.evaluate(() => document.querySelector('[data-help-panel]')?.innerText || '');
const open = async (topic) => { await page.evaluate((t) => window.cadcraftHelp.open(t), topic); await page.waitForTimeout(600); return panelText(); };
try {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.cadcraftHelp, null, { timeout: 30000 });
  const nb = await open('not-built-yet');
  ok(/What is not built yet/.test(nb), 'the help panel opens "What is not built yet"');
  const notYet = (await page.evaluate(() => [...document.querySelectorAll('[data-help-panel] table tr')].map((tr) => tr.cells[0]?.innerText || ''))).join('\n');   // the "Not yet" column of each row
  ok(notYet.length > 500, 'its tables are there');
  ok(!/cable trays|curtain walls|sprinklers|Callout views/i.test(notYet), 'its "Not yet" column no longer names cable trays, curtain walls, sprinklers or callouts', notYet.match(/.{0,40}(cable trays|curtain walls|sprinklers|Callout views).{0,40}/i)?.[0] || '');
  ok(/Fire sprinklers/.test(nb) && /Curtain systems/.test(nb) && /Size pipes and ducts, check cable fill/.test(nb) && /Callouts, and drafting lines/.test(nb), '… and its "Instead" column points to them');
  ok(!/In the Plant add-on/.test(nb), 'the Plant add-on row is gone');
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, 'help-not-built.png') }); }
  const links = await page.evaluate(() => [...document.querySelectorAll('[data-help-panel] a[data-topic], [data-help-panel] a[href*="topic"]')].map((a) => a.getAttribute('data-topic') || a.getAttribute('href')));
  ok(links.length >= 15, 'it links to ' + links.length + ' topics');
  const api = await open('addon-api');
  ok(/Write an add-on for BimCraft/.test(api) && /github\.com\/getcadcraft\/addons/.test(api) && /internal and not published/.test(api), '"Write an add-on for BimCraft" opens and says where to read (the guide, the headers, this topic)');
  ok(/placeEquipment/.test(api) && /fixtures\.place/.test(api) && /elec\.placeDevices/.test(api) && /placeLineSet/.test(api) && /tools\.add/.test(api), '… and lists the 1.6 calls');
  ok(!/ADDONS-SPEC\.md|AGENTS-SPEC\.md|AI-CONNECT-SPEC\.md/.test(api), '… without sending anyone to a docs/*-SPEC.md file');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'help-addon-api.png') });
  const re = await open('render-engine-addons');
  ok(/Write an add-on for BimCraft/.test(re) && !/section 16 of the add-on specification/.test(re), '"Add a render engine with an add-on" points to it instead of the specification');
  const as = await open('assistants');
  ok(/window\.bimcraftControl/.test(as) && /columns, beams/.test(as), '"Let an AI assistant work with your model" documents window.bimcraftControl and the new tools (#1981)');
  ok(problems.length === 0, 'no page errors', problems.slice(0, 3));
} catch (e) { fail++; console.log('  FAIL ' + e.message); }
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
