#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-attio-dwg-1108.mjs — MW.1108 acceptance 7 in the real page (/lab/cadcraft): a DWG with attributed blocks opens, ATTOUT, one value
 * edited, ATTIN, DXFOUT, the DXF opens again: the new value and the same handles are there.
 *   tools/gpu-remote/run.sh --session mw1108b --lab --timeout 600 -- tools/cadcraft-test/browser-attio-dwg-1108.mjs
 */
import { launch, labCookie, BASE, machine } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const browser = await launch({});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-fit', 'never'); } catch {} });
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/429|favicon|ERR_|Failed to load resource/.test(m.text())) problems.push(m.text()); });
try {
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands, null, { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  console.log('machine: ' + await machine(page));
  const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await page.waitForTimeout(300); };
  const history = () => page.evaluate(() => document.querySelector('.cc-history')?.textContent || '');
  async function openBytes(buf, name) { await page.setInputFiles('[data-file]', { name, mimeType: 'application/octet-stream', buffer: buf }); await page.waitForFunction(() => window.cadcraft.doc.count() > 0, null, { timeout: 60000 }); await page.waitForTimeout(1500); }
  const dwg = Buffer.from(await (await fetch(BASE + '/assets/apps/cadcraft/dev/samples/sample-house.dwg', { headers: { Cookie: labCookie().map((c) => c.name + '=' + c.value).join('; ') } })).arrayBuffer());
  await openBytes(dwg, 'sample-house.dwg');
  const refsNow = () => page.evaluate(() => { const d = window.cadcraft.doc; return [...d.model.values(), ...d.layouts.flatMap((l) => [...l.entities.values()])]; }).then((l) => l.filter((e) => e.type === 'insert' && e.attrs && Object.keys(e.attrs).length).map((e) => ({ handle: e.handle || null, block: e.block, attrs: e.attrs })));
  const before = await refsNow();
  ok(before.length > 0, 'the DWG has block references with attributes: ' + before.length);
  await page.evaluate(() => { const { doc, view } = window.cadcraft; doc.setSpace(doc.layouts[0]); view.invalidate(true); });
  await page.waitForTimeout(500);
  let dl = page.waitForEvent('download', { timeout: 20000 });
  await typeCmd('ATTOUT'); await typeCmd('');
  let d = await dl; const chunks = []; for await (const c of await d.createReadStream()) chunks.push(c);
  const text = Buffer.concat(chunks).toString('utf8').replace(/^﻿/, '');
  const lines = text.split('\r\n').filter(Boolean);
  ok(lines.length > 1 && lines[0].startsWith('HANDLE\tBLOCKNAME\t'), 'ATTOUT: ' + (lines.length - 1) + ' lines, tags ' + lines[0].split('\t').slice(2).join(','));
  const mid = await refsNow();
  const outH = lines.slice(1).map((l) => l.split('\t')[0]);
  ok(outH.every((h) => /^[0-9A-F]+$/.test(h)) && new Set(mid.map((r) => r.handle).filter(Boolean)).size === mid.filter((r) => r.handle).length, 'every block written has its own handle: ' + outH.join(','));
  const cols = lines[0].split('\t'), row = lines[1].split('\t'), tc = cols.findIndex((c, i) => i >= 2 && row[i] !== '<>');
  const hdl = row[0], tag = cols[tc];
  row[tc] = 'NEW-1108';
  const edited = [lines[0], row.join('\t'), ...lines.slice(2)].join('\r\n') + '\r\n';
  const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 15000 }), typeCmd('ATTIN')]);
  await fc.setFiles({ name: 'e.txt', mimeType: 'text/plain', buffer: Buffer.from(edited) });
  await page.waitForTimeout(600);
  ok(/1 values changed on 1 blocks/.test(await history()), 'ATTIN: 1 values changed on 1 blocks');
  dl = page.waitForEvent('download', { timeout: 20000 });
  await page.evaluate(() => { window.cadcraft.host.saveFile('dxf2000', false); });   // DXF 2000 keeps the objects' handles; DXFOUT is the R12 file, which has none
  d = await dl; const ch2 = []; for await (const c of await d.createReadStream()) ch2.push(c);
  const dxf = Buffer.concat(ch2);
  ok(dxf.length > 1000, 'DXF saved: ' + dxf.length + ' bytes');
  await openBytes(dxf, 'back.dxf');
  const after = await refsNow();
  const hit = after.find((r) => r.handle === hdl);
  ok(hit && hit.attrs[tag] === 'NEW-1108', 'reopened: handle ' + hdl + ' holds ' + tag + ' = NEW-1108', JSON.stringify(hit));
  const hs = new Set(after.map((r) => r.handle)); 
  ok(outH.every((h) => hs.has(h)), 'the same handles are there (' + outH.length + ')', JSON.stringify([...hs].slice(0, 6)));
  ok(problems.length === 0, 'no console errors', problems.join(' | '));
} catch (err) {
  fail++; console.log('  FAIL script error — ' + (err.stack || err.message));
} finally {
  await browser.close();
}
console.log('\n' + pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
