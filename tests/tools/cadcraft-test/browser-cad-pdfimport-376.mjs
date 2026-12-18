#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** MW.376: PDFIMPORT in the lab — pictures, dashed lines as linetypes, lineweights, repeated shapes, a scan. PDFs: PDF_MAIN / PDF_SCAN (made by our Plot to PDF).
 *  Run: flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-cad-pdfimport-376.mjs */
import fs from 'node:fs';
import { start, ok, finish } from './msg1206-harness.mjs';
// without PDF_MAIN …: the PDFs beside this test (node make-pdfimport-376-pdfs.mjs tools/cadcraft-test/_pdf376)
for (const [k, f] of [['PDF_MAIN', 'main'], ['PDF_SCAN', 'scan'], ['PDF_HATCH', 'hatch']]) process.env[k] ||= new URL('./_pdf376/' + f + '.pdf', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const H = await start('msg1206cadpdf', 'cad-pdfimport');
const b64 = (f) => fs.readFileSync(f).toString('base64');
try {
  const T = await H.open({});
  const load = (name, data) => T.cc(([n, d]) => { const b = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)); window.cadcraft.host.pickPdfs = async () => [{ name: n, bytes: b }]; }, [name, data]);
  const wait = async () => { for (let i = 0; i < 80; i++) { await T.page.waitForTimeout(250); const p = await T.prompt(); if (!/Pick|wait/i.test(p) || i > 6) { const idle = await T.cc(() => !window.cadcraft.engine.running); if (idle) return; } } };
  const ents = () => T.cc(() => window.cadcraft.doc.all().map((e) => ({ type: e.type, lt: e.lt, lts: e.lts, lw: e.lw, block: e.block, layer: e.layer })));
  const hist = () => T.history();
  console.log('== defaults');
  await load('plan.pdf', b64(process.env.PDF_MAIN));
  await T.typeCmd('PDFIMPORT'); await T.page.waitForTimeout(2500); await T.typeCmd('0,0'); await T.typeCmd(''); await T.page.waitForTimeout(3000);
  let e = await ents(), h = await hist();
  ok(e.some((x) => x.type === 'insert' && /^\*I/.test(x.block)), 'the picture is there as a picture reference');
  ok(e.filter((x) => x.lt).length === 1 && /DASHED|HIDDEN/.test(e.find((x) => x.lt).lt), 'the dashed line is ONE object with a dashed linetype', JSON.stringify(e.filter((x) => x.lt)));
  ok(e.some((x) => x.lw === 1), 'the thick line has a heavier lineweight');
  ok(/1 pictures/.test(h) && /Imported plan/.test(h), 'the count line says what came in', h.slice(-300));
  await T.shot('defaults');
  await T.typeCmd('U'); await T.page.waitForTimeout(400);
  ok((await ents()).length === 0, 'one Undo removes everything', String((await ents()).length));
  console.log('== find repeated shapes');
  await load('plan.pdf', b64(process.env.PDF_MAIN));
  await T.typeCmd('PDFIMPORT'); await T.page.waitForTimeout(2500); await T.typeCmd('0,0'); await T.typeCmd('O'); await T.typeCmd('R'); await T.typeCmd('X'); await T.typeCmd(''); await T.page.waitForTimeout(3000);
  e = await ents(); h = await hist();
  const refs = e.filter((x) => x.type === 'insert' && /^PDF-B/.test(x.block));
  ok(refs.length === 10 && new Set(refs.map((x) => x.block)).size === 1, 'one block for the door with ten references', String(refs.length));
  await T.shot('repeats');
  console.log('== explode one');
  const pt = await T.cc(() => {
    const d = window.cadcraft.doc, r = d.all().find((x) => x.type === 'insert' && /^PDF-B/.test(x.block)), b = d.blocks.get(r.block);
    const l = b.entities.find((x) => x.type === 'line'), c = Math.cos(r.rot || 0), s = Math.sin(r.rot || 0), mx = (l.x1 + l.x2) / 2, my = (l.y1 + l.y2) / 2;
    return { x: r.x + c * mx - s * my, y: r.y + s * mx + c * my, id: r.id, n: b.entities.length };
  });
  await T.cc(({ x, y }) => { window.cadcraft.host.zoomWindow({ x: x - 60, y: y - 60 }, { x: x + 60, y: y + 60 }); }, pt);
  await T.page.waitForTimeout(400);
  const before = (await ents()).length;
  await T.typeCmd('EXPLODE'); await T.clickAt(pt.x, pt.y); await T.key('Enter'); await T.page.waitForTimeout(500);
  e = await ents();
  ok(e.length === before - 1 + pt.n && e.filter((x) => x.type === 'insert' && /^PDF-B/.test(x.block)).length === 9, 'exploding one gives its lines back and leaves nine references', before + ' -> ' + e.length + ' (block has ' + pt.n + ')');
  console.log('== a scan');
  await T.typeCmd('U'); await T.typeCmd('U'); await T.page.waitForTimeout(300);
  await load('scan.pdf', b64(process.env.PDF_SCAN));
  await T.typeCmd('PDFIMPORT'); await T.page.waitForTimeout(2500); await T.typeCmd('0,0'); await T.typeCmd(''); await T.page.waitForTimeout(3000);
  e = await ents(); h = await hist();
  ok(e.some((x) => x.type === 'insert' && /^\*I/.test(x.block)) && /No vector objects were found/.test(h), 'a scanned page: the picture comes in and the line says no vector objects were found', h.slice(-250));
  await T.shot('scan');
  console.log('== line hatch, center line, calibrate');
  await T.typeCmd('U'); await T.page.waitForTimeout(300);
  const full = () => T.cc(() => window.cadcraft.doc.all().map((x) => ({ type: x.type, lt: x.lt, pattern: x.pattern, pangle: x.pangle, pscale: x.pscale, solid: x.solid, x1: x.x1, y1: x.y1, x2: x.x2, y2: x.y2, pts: x.pts })));
  await load('hatch.pdf', b64(process.env.PDF_HATCH));
  await T.typeCmd('PDFIMPORT'); await T.page.waitForTimeout(2500); await T.typeCmd('0,0'); await T.typeCmd(''); await T.page.waitForTimeout(3000);
  e = await full(); h = await hist();
  const hs = e.filter((x) => x.type === 'hatch');
  ok(hs.length === 1 && hs[0].pattern === 'ANSI31' && !hs[0].solid, 'the 45 degree line-hatched box is ONE patterned hatch (ANSI31)', JSON.stringify(hs));
  ok(!e.some((x) => x.type === 'line' && Math.abs(Math.abs(x.x2 - x.x1) - Math.abs(x.y2 - x.y1)) < 0.5 && Math.abs(x.x2 - x.x1) > 1), 'no loose hatch lines are left');
  const cen = e.filter((x) => x.type === 'line' && x.lt);
  ok(cen.length === 1 && cen[0].lt === 'CENTER', 'the center line drawn as pieces is ONE line with CENTER', JSON.stringify(cen));
  ok(/1 hatches made from evenly spaced line patterns/.test(h), 'the count line names the hatches', h.slice(-300));
  await T.shot('hatch');
  await T.typeCmd('U'); await T.page.waitForTimeout(300);
  ok((await ents()).length === 0, 'one Undo removes the hatch import');
  console.log('== calibrate: two points and a true distance');
  await load('hatch.pdf', b64(process.env.PDF_HATCH));
  await T.typeCmd('PDFIMPORT'); await T.page.waitForTimeout(2500); await T.typeCmd('0,0'); await T.typeCmd('P'); await T.page.waitForTimeout(3000);
  const dim = await T.cc(() => { const l = window.cadcraft.doc.all().filter((x) => x.type === 'line' && !x.lt && Math.abs(x.y1 - x.y2) < 1e-6 && x.y1 > 0).sort((p, q) => q.y1 - p.y1)[0]; return l ? { x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2 } : null; });
  await T.typeCmd(dim.x1 + ',' + dim.y1); await T.typeCmd('@' + (dim.x2 - dim.x1) + ',' + (dim.y2 - dim.y1)); await T.typeCmd('1000'); await T.page.waitForTimeout(1500);
  const after = await T.cc(() => { const l = window.cadcraft.doc.all().filter((x) => x.type === 'line' && !x.lt && Math.abs(x.y1 - x.y2) < 1e-6).sort((p, q) => q.y1 - p.y1)[0]; return Math.hypot(l.x2 - l.x1, l.y2 - l.y1); });
  if (Math.abs(after - 1000) >= 0.5) console.log('   dim', JSON.stringify(dim), (await hist()).slice(-400));
  ok(Math.abs(after - 1000) < 0.5, 'calibrated: the picked 1000 distance measures 1000', String(after));
  await T.typeCmd('U'); await T.page.waitForTimeout(300);
  ok((await ents()).length === 0, 'one Undo removes the calibrated import', String((await ents()).length));
  finish();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
