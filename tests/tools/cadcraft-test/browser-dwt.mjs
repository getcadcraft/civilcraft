#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** CVT.3 (owner 2026-12-10, "do the .dwt fix too"): a drawing template (.dwt) opens in the lab app as a new, unsaved drawing; a .dwt that is not a drawing is refused.
 *  flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-dwt.mjs   (uses a public sample from testfiles/dwg-corpus) */
import fs from 'node:fs';
import { start, ok } from './msg1206-harness.mjs';
const SRC = '/var/www/CADCRAFT/testfiles/dwg-corpus/AC1032/base-plan.dwg';
const H = await start('msg1206cada', 'dwt');
try {
  const T = await H.open({});
  const pick = (name, bytes) => T.page.locator('input[type=file]').first().setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await pick('office-template.dwt', fs.readFileSync(SRC));
  await T.page.waitForFunction(() => window.cadcraft?.doc?.meta?.source === 'office-template.dwt', null, { timeout: 30000 }).catch(() => {});
  const s = await T.cc(() => { const d = window.cadcraft.doc; return { source: d.meta.source, name: d.meta.name, n: d.count(), unsaved: d.savedVersion === -1, askName: !!d.meta.askName }; });
  ok(s.source === 'office-template.dwt' && s.n > 0, 'a .dwt opens with its objects', JSON.stringify(s));
  ok(s.name === 'office-template' && s.unsaved && s.askName, 'it opens as the unsaved drawing named after the template (Save asks for a name)', JSON.stringify(s));
  const said = await T.history();
  ok(/template/i.test(String(said)), 'the command line says it opened a template', String(said).slice(-300));
  await pick('not-a-drawing.dwt', new TextEncoder().encode('hello, this is not a drawing'));
  await T.page.waitForTimeout(800);
  const said2 = String(await T.history());
  ok(/not a drawing/i.test(said2), 'a .dwt that is not a drawing is refused with a message', said2.slice(-200));
  await T.shot('dwt-open');
  await T.ctx.close();
} catch (e) { console.log('  FAIL threw: ' + (e.stack || e)); process.exitCode = 1; }
await H.done();
