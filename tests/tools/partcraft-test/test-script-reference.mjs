#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-script-reference.mjs — the script function reference and guides (script-ref-tools.js): every name in the library
 * registry has a line, the methods on `part` are listed, a long answer pages under the tool result limit, and every guide's
 * script runs. The tools are called through the app's own tool dispatcher (host.js createDispatcher).
 *   node tools/partcraft-test/test-script-reference.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DEV = path.join(ROOT, 'public_html/assets/apps/partcraft/dev/');
const imp = (f) => import(pathToFileURL(DEV + f).href);
const I18N = await imp('i18n.js');
I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
const CS = await imp('cs-all.js'), R = await imp('script-ref-tools.js'), H = await imp('host.js');
const { PART_PY } = await imp('addons/python/partpy.js');

let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) pass++; else { fail++; console.log('  FAIL ' + msg + (extra !== undefined ? ' — ' + JSON.stringify(extra).slice(0, 600) : '')); } };
const d = H.createDispatcher({});
for (const def of R.SCRIPT_REF_TOOL_DEFS) d.tool({ ...def, run: (a) => def.exec(null, a) });
const call = async (name, args = {}) => { const r = await d.call(name, args); return { err: !!r.isError, text: r.content.map((c) => c.text).join('\n'), data: r.structuredContent }; };

// every registry name has a line
const reg = CS.builtinList().map((b) => b.name), entries = await R.referenceEntries(), byName = new Map(entries.map((e) => [e.name, e]));
const missing = reg.filter((n) => !byName.has(n));
ok(reg.length > 300 && !missing.length, 'every registry name has a line (' + reg.length + ')', missing);
const bad = entries.filter((e) => /\n/.test(e.line) || !/ — \S/.test(e.line) || !new RegExp('(^|[^A-Za-z0-9_])' + e.name.split('.').pop() + '($|[^A-Za-z0-9_])').test(e.line.split(' — ')[0]));
ok(!bad.length, 'each line is "signature — meaning" and names its function', bad.slice(0, 5));
for (const n of ['part.add', 'part.edit', 'part.sketch', 'part.features', 'part.param', 'part.rebuild', 'part.volume', 'part.sketch.circle', 'part.sketch.finish']) ok(byName.has(n), n + ' is listed');
const methods = R.partMethods(PART_PY);
ok(methods.length === entries.length - reg.length && methods.every((m) => m.doc), 'every method on part has its meaning', methods.length);

// paging
let off = 0, got = [], pages = 0, total = 0;
for (;;) {
  const r = await call('script_reference', { offset: off, limit: 1000 });
  ok(!r.err && r.text.length < H.MAX_RESULT_BYTES, 'a page is under the result limit', r.text.length);
  if (r.err) break;
  pages++; total = r.data.total; got.push(...r.data.lines);
  if (r.data.next === undefined) break;
  off = r.data.next;
}
const lines = await R.referenceLines();
ok(got.length === total && total === lines.length && got.join('\n') === lines.join('\n'), 'the pages give every line once, the same as the saved file (' + total + ' lines, ' + pages + ' pages)');

const first = await call('script_reference');
ok(!first.err && first.data.count === 200 && first.data.next === 200, 'the default answer is a page of 200 with the next offset', first.data && [first.data.count, first.data.next]);
const cyl = await call('script_reference', { match: 'cylinder' });
ok(!cyl.err && cyl.data.total >= 3 && cyl.data.names.every((n) => byName.has(n)) && cyl.data.lines.every((l) => /cylinder/i.test(l)), "match 'cylinder' returns signature lines of the library", cyl.data?.names);
const grp = await call('script_reference', { group: 'part' });
ok(!grp.err && grp.data.total === methods.length, 'group "part"', grp.text.slice(0, 200));
ok((await call('script_reference', { group: 'nope' })).err, 'an unknown group is refused');

// guides
const list = await call('script_guide');
ok(!list.err && list.data.guides.length >= 4, 'script_guide with no name lists the guides');
for (const g of list.data?.guides || []) {
  const r = await call('script_guide', { name: g.name });
  ok(!r.err && r.data.script && r.data.text, g.name + ' has advice and a script');
  let out = '';
  const rt = CS.makeRuntime({ onPrint: (s) => { out += s; }, onDisplay: () => {} });
  const run = await rt.run(r.data.script, { lang: r.data.language });
  ok(run.ok && out.trim(), g.name + ' script runs', run.error || out);
}
ok((await call('script_guide', { name: 'nope' })).err, 'an unknown guide is refused');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
