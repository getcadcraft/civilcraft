#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-calcdoc.mjs — FX.615: a calculation block in Documents from the model, in the lab: headless, real clicks.
 *   node tools/bimcraft-test/browser-calcdoc.mjs [--shots <dir>]
 * Run as root: a session minted for its own test admin (tools/cadcraft-test/admin.php session sxtags), so the shared admin-login
 * throttle is never touched. Fails on any console error. Opens the showcase house (fixtures/showcase/bimcraft-house.ifc).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE = 'https://getcadcraft.com';
const HOUSE = path.join(REPO, 'fixtures/showcase/bimcraft-house.ifc');
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'calcdoc'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const waitStatus = (re, timeout = 60000) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout });
const status = () => page.textContent('[data-status]');
const download = async (fn) => { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), fn()]); return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) }; };

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', HOUSE);
  await waitStatus(/^Opened /, 90000);
  await page.click('[data-sx-docs-details] summary');
  const names = await page.$$eval('[data-sx-docs-pick] option', (o) => o.map((x) => x.value + '=' + x.textContent));
  ok(names.some((n) => n.startsWith('tpl:calcexample=') && n.includes('Calculation example')), 'the template list has "Calculation example"', names.join('|'));
  await page.selectOption('[data-sx-docs-pick]', 'tpl:calcexample');
  await page.waitForFunction(() => /#calc/.test(document.querySelector('[data-sx-docs-text]')?.value || ''));
  await page.click('[data-sx-docs-preview]');
  await page.waitForSelector('[data-sx-docs-out] table');
  const rows = async () => page.$$eval('[data-sx-docs-out] table', (ts) => ts.flatMap((t) => [...t.querySelectorAll('tbody tr')].map((r) => [...r.cells].map((c) => c.textContent))));
  let R = await rows();
  const by = (n) => R.find((r) => r[0] === n);
  const area = by('wall_area'), litres = by('litres'), tins = by('tins');
  const num = (t) => Number(/-?\d+(\.\d+)?/.exec(t || '')?.[0]);
  ok(area && /m²$/.test(area[2].trim()) && num(area[2]) > 0, 'wall_area reads the walls from the model, in m²: ' + (area && area[2]));
  ok(area && area[1] === '[sum IfcWall NetSideArea]' && by('coats')[2] === '2' && by('coverage')[2].includes('m²/L'), 'the formula is shown as written; the assumptions keep their units');
  ok(litres && /L$/.test(litres[2].trim()) && Math.abs(num(litres[2]) - num(area[2]) * 2 * 1.1 / 10) < 0.01 * num(litres[2]) + 0.01, 'litres = area × 2 × 1.1 ÷ 10 m²/L, in L: ' + (litres && litres[2]));
  ok(tins && num(tins[2]) === Math.ceil(num(litres[2]) / 5 - 1e-9), 'tins rounds up with ceil: ' + (tins && tins[2]));
  const door = by('doors');
  const doorCount = await page.evaluate(() => window.bimcraftFind.run([{ field: 'cls', op: 'is', value: 'IfcDoor' }]).length);
  ok(door && num(door[2]) === doorCount && num(by('hinges')[2]) === doorCount * 3, 'doors = the model\'s door count (' + doorCount + '), hinges = doors × 3');
  ok(!(await page.isVisible('[data-sx-docs-warnings]')), 'no warnings');
  await shot(page, 'calc-doc-preview');
  // change an assumption in the template text: the result follows
  const before = num(litres[2]);
  await page.evaluate(() => { const a = document.querySelector('[data-sx-docs-text]'); a.value = a.value.replace('coats = 2', 'coats = 3'); a.dispatchEvent(new Event('input', { bubbles: true })); a.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.click('[data-sx-docs-preview]');
  await page.waitForFunction((b) => { const t = [...document.querySelectorAll('[data-sx-docs-out] table tbody tr')].find((r) => r.cells[0]?.textContent === 'litres'); return t && Math.abs(parseFloat(t.cells[2].textContent) - b * 1.5) < 0.01 * b + 0.01; }, before, { timeout: 15000 });
  ok(true, 'coats = 3: litres follows (x 1.5)');
  // a bad line warns, never breaks the document
  await page.evaluate(() => { const a = document.querySelector('[data-sx-docs-text]'); a.value = a.value.replace('waste = 1.1', 'waste = 1.1 + 2 kN'); a.dispatchEvent(new Event('input', { bubbles: true })); a.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.click('[data-sx-docs-preview]');
  await page.waitForSelector('[data-sx-docs-warnings]');
  ok(/could not be worked out/.test(await page.textContent('[data-sx-docs-warnings]')) && (await rows()).some((r) => r[0] === 'litres' && /^\[\?/.test(r[2])), 'a unit mistake (1.1 + 2 kN) is a warning and a [?…] in the rows that use it');
  await page.evaluate(() => { const a = document.querySelector('[data-sx-docs-text]'); a.value = a.value.replace('waste = 1.1 + 2 kN', 'waste = 1.1'); a.dispatchEvent(new Event('input', { bubbles: true })); a.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.click('[data-sx-docs-preview]');
  await page.waitForFunction(() => !document.querySelector('[data-sx-docs-warnings]'));
  // exports
  const pdf = await download(() => page.click('[data-sx-docs-pdf]'));
  ok(pdf.name.endsWith('.pdf') && pdf.bytes.subarray(0, 8).toString() === '%PDF-1.4', 'PDF download: ' + pdf.name + ' ' + pdf.bytes.length + ' bytes');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'calcdoc-'));
  try {
    fs.writeFileSync(path.join(tmp, 'd.pdf'), pdf.bytes);
    const txt = spawnSync('pdftotext', ['-layout', path.join(tmp, 'd.pdf'), '-'], { encoding: 'utf8' }).stdout || '';
    if (txt) ok(/litres[^\n]*\d+\.?\d* L/.test(txt) && /wall_area[^\n]*m²/.test(txt), 'the PDF has the calculation table with its units (pdftotext)', txt.slice(0, 300));
    else console.log('  skip  poppler not installed');
    const docx = await download(() => page.click('[data-sx-docs-docx]'));
    fs.writeFileSync(path.join(tmp, 'd.docx'), docx.bytes);
    const py = spawnSync('python3', ['-I', '-c', 'import sys,zipfile;print(zipfile.ZipFile(sys.argv[1]).read("word/document.xml").decode())', path.join(tmp, 'd.docx')], { encoding: 'utf8' });
    ok(docx.name.endsWith('.docx') && py.stdout.includes('wall_area') && /<w:t[^>]*>[\d.]+ L<\/w:t>/.test(py.stdout) && /<w:t[^>]*>[\d.]+ m²<\/w:t>/.test(py.stdout), 'the Word file has the same results with their units: ' + docx.name);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
} catch (e) {
  ok(false, 'ran to the end', e.message);
}
ok(problems.filter((p) => !/status of 429/.test(p)).length === 0, 'no console errors', problems.slice(0, 5).join(' | '));
await browser.close();
console.log(fail ? `\n${pass} ok, ${fail} FAILED` : `\nall ok (${pass})`);
process.exit(fail ? 1 : 0);
