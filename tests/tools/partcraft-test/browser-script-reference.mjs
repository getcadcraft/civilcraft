#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-script-reference.mjs — script_reference, script_guide and Save function reference in headless Chromium at
 * /lab/partcraft. The assistant's calls go as MCP messages through the window's own assistant channel (host.js
 * control.handle), as a connected assistant's do; the button is clicked like a person does.
 *   PC_EXACT=0 node tools/partcraft-test/browser-script-reference.mjs [--state file] [--out dir]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function run(h) {
  const { page, ok, pc, built, shot } = h;
  const call = (name, args = {}) => pc(async ([name, args]) => {
    const r = await window.partcraft.control.handle({ jsonrpc: '2.0', id: Math.floor(performance.now() * 1000), method: 'tools/call', params: { name, arguments: args } }, 'ref', { name: 'Helper', version: '1' });
    return r.error ? { isError: true, text: r.error.message } : { isError: !!r.result.isError, text: r.result.content.map((c) => c.text).join('\n'), data: r.result.structuredContent };
  }, [name, args]);
  const openPart = async (solid) => {
    await pc(async (solid) => {
      const { P, S } = window.partcraft, part = P.newPart('Ref');
      if (solid) { const a = S.newSketch(); S.addRect(a, [0, 0], [40, 30]); const s = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: a }); P.addFeature(part, 'extrude', { sketch: s.id, depth: 10 }); }
      await window.partcraft.openText(P.toJSON(part), 'Ref.partcraft.json');
    }, solid);
    await built();
  };
  await openPart(false);
  await pc(() => window.partcraft.control.configure({ enabled: true, groups: ['read', 'edit'] }));

  console.log('\n== 1. script_reference');
  const cyl = await call('script_reference', { match: 'cylinder' });
  ok(!cyl.isError && cyl.data.total >= 3 && cyl.data.lines.every((l) => / — /.test(l)), 'match cylinder: ' + (cyl.data ? cyl.data.total + ' lines, first: ' + cyl.data.lines[0] : cyl.text));
  // every name exists in the library: the Script workspace's own registry answers
  const all = await call('script_reference', { limit: 1000 });
  ok(!all.isError && all.data.total > 400, 'the whole list: ' + all.data?.total + ' lines, ' + all.data?.count + ' on the first page' + (all.data?.next ? ', next ' + all.data.next : ''));
  const total = all.data.total;
  let got = all.data.names.slice(), off = all.data.next;
  while (off !== undefined) { const r = await call('script_reference', { offset: off, limit: 1000 }); got = got.concat(r.data.names); off = r.data.next; }
  ok(got.length === total && (cyl.data.names || []).every((n) => got.includes(n)), 'the pages give ' + got.length + ' names; the cylinder names are among them');
  const lib = cyl.data.names.filter((n) => !n.startsWith('part.'));
  await openPart(false);
  const exists = await call('script_run', { source: lib.map((n) => `f = @${n};`).join('\n') + "\ndisp('ok')" });
  const known = await call('script_run', { source: `c = {${lib.map((n) => `@${n}`).join(', ')}}; fprintf('%d handles\\n', numel(c))` });
  ok(!exists.isError && exists.data.ok && known.data.ok, 'the library takes a handle to each of the ' + lib.length + ' cylinder names (' + lib.join(' ') + ')' + (known.data?.ok ? '' : ': ' + known.text));

  console.log('== 2. script_guide, each script with script_run');
  const list = await call('script_guide');
  ok(!list.isError && list.data.guides.length >= 4, 'guides: ' + list.data?.guides.map((g) => g.name).join(', '));
  for (const solid of [false, true]) {
    await openPart(solid);
    for (const g of list.data.guides) {
      const r = await call('script_guide', { name: g.name });
      const run = await call('script_run', { source: r.data.script, language: r.data.language });
      ok(!run.isError && run.data.ok, `${g.name} runs (${solid ? 'part with a solid' : 'empty part'}): ` + (run.data?.ok ? run.data.printed.filter(Boolean).join(' | ').slice(0, 160) : run.text.slice(0, 400)));
      if (g.name === 'check-the-result' && run.data?.ok) ok(solid ? /open part: 40\.00 x 30\.00 x 10\.00/.test(run.data.printed.join('\n')) : /open part not checked/.test(run.data.printed.join('\n')), 'the check guide reads the open part as it is');
    }
  }

  console.log('== 3. Save function reference');
  await page.selectOption('[data-workspace]', 'script');
  await page.waitForSelector('[data-cs-pane="lib"]');
  await page.click('[data-cs-pane="lib"]');
  await page.waitForSelector('[data-cs-ref-save]', { state: 'visible' });
  await shot('script-ref-1-library');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-cs-ref-save]')]);
  const file = await dl.path(), text = fs.readFileSync(file, 'utf8'), lines = text.replace(/\n$/, '').split('\n');
  ok(dl.suggestedFilename() === 'script-functions.txt', 'saved as ' + dl.suggestedFilename());
  ok(lines.length === total && lines.every((l) => / — \S/.test(l)), `the file has ${lines.length} lines, the tool's total is ${total}`);
  ok(lines.some((l) => /^part\.sketch\(plane\)\.circle/.test(l)) && lines.some((l) => /meshCylinder/.test(l)), 'with the library and the part methods');
  await page.waitForFunction(() => /script-functions\.txt/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
  ok(/script-functions\.txt: \d+ lines/.test(await h.statusText()), 'status: ' + (await h.statusText()));
  await shot('script-ref-2-saved');
  ok(h.problems.length === 0, 'no console errors' + (h.problems.length ? ': ' + h.problems.join(' | ') : ''));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { startHarness, cliArgs } = await import('./browser-harness.mjs');
  const h = await startHarness(cliArgs());
  try { await run(h); } catch (err) { await h.failed(err); }
  await h.finish();
}
