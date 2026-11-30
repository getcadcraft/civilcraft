#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-save-ranges.mjs — 0.11 PERF.23: IfcFile.save() by coalesced byte ranges (saveParts / saveTo) gives the SAME bytes as the line-by-line save
 * it replaced (kept here as `oldSave`, copied from lib/ifc/model.js before the change), on every IFC fixture, on files written in other ways
 * (CR LF, spaces, lower case keywords, comments, several lines on one line) and after random edits (set, remove, add, retype).
 *
 *   node tools/ifc-test/test-save-ranges.mjs [--big file.ifc …]     --big: also time old and new save on those files (heavy: workstation11a)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IfcFile } from '../../lib/ifc/model.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const enc = new TextEncoder();
const TS = { timeStamp: '2026-01-01T00:00:00' };

function oldSave(f, { timeStamp = new Date().toISOString().slice(0, 19) } = {}) {
  const chunks = [];
  let size = 0;
  const put = (x) => { const u = typeof x === 'string' ? enc.encode(x) : x; chunks.push(u); size += u.length; };
  put('ISO-10303-21;\nHEADER;\n');
  put(f.headerText(timeStamp));
  put('ENDSEC;\nDATA;\n');
  const ix = f.ix, b = f.bytes, NL = new Uint8Array([10]);
  for (let i = 0; i < ix.count; i++) {
    const id = ix.ids[i];
    if (f.gone.has(id)) continue;
    const e = f.edits.get(id);
    if (e) { if (f.rec(id) === i) put(f.formatLine(id, e.type, e.params) + '\n'); continue; }
    const t = ix.names[ix.types[i]];
    put('#' + id + '=' + t);
    put(b.subarray(ix.starts[i], ix.ends[i] + 1));
    put(NL);
  }
  for (const id of f.newIds()) { const e = f.edits.get(id); put(f.formatLine(id, e.type, e.params) + '\n'); }
  put('ENDSEC;\nEND-ISO-10303-21;\n');
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
const same = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.length), Buffer.from(b.buffer, b.byteOffset, b.length)) === 0;

async function check(name, bytes, { edits = true } = {}) {
  const f = IfcFile.open(bytes);
  const a = oldSave(f, TS), b = f.save(TS);
  ok(same(a, b), name + ': unchanged file, same bytes (' + a.length + ')');
  const parts = []; await f.saveTo((u) => { parts.push(u); }, { ...TS, chunk: 1 << 16 });
  ok(same(a, Buffer.concat(parts)), name + ': saveTo gives the same bytes');
  if (!edits) return;
  // random edits, seeded
  let s = 12345 + bytes.length;
  const rnd = (n) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n; };
  const ids = [...f.ids()];
  for (let k = 0; k < Math.min(60, ids.length); k++) {
    const id = ids[rnd(ids.length)];
    const kind = rnd(4), p = f.params(id);
    if (kind === 0 && p) f.set(id, f.type(id), p.slice());                       // rewritten as it was (written anew)
    else if (kind === 1) f.remove(id);
    else if (kind === 2 && p) f.set(id, f.type(id), p.map((v) => (typeof v === 'number' ? v + 1 : v)));
    else f.add('IFCCARTESIANPOINT', [[rnd(1000) / 7, 2.5, 0]]);
  }
  const c = oldSave(f, TS), d = f.save(TS);
  ok(same(c, d), name + ': after 60 random edits, same bytes (' + c.length + ')');
  const parts2 = []; await f.saveTo((u) => { parts2.push(u); }, TS);
  ok(same(c, Buffer.concat(parts2)), name + ': saveTo after edits');
}

const files = [];
for (const dir of ['fixtures/showcase', 'fixtures/f01', 'fixtures/f02', 'fixtures/f04', 'fixtures/f05', 'fixtures/f06', 'fixtures/ifc', 'fixtures/bimcraft']) {
  const d = path.join(ROOT, dir);
  if (!fs.existsSync(d)) continue;
  for (const n of fs.readdirSync(d)) if (/\.ifc$/i.test(n) && fs.statSync(path.join(d, n)).size < 30e6) files.push(path.join(d, n));
}
for (const p of files) await check(path.relative(ROOT, p), new Uint8Array(fs.readFileSync(p)));

// the same model written in other ways: the new save must normalise them exactly as the old one did
const base = fs.readFileSync(path.join(ROOT, 'fixtures/f01/house.ifc'), 'latin1');
const variants = {
  crlf: base.replace(/\n/g, '\r\n'),
  spaces: base.replace(/^#(\d+)=/gm, '#$1 = '),
  lower: base.replace(/=IFCCARTESIANPOINT\(/g, '=ifcCartesianPoint('),
  comments: base.replace(/\n#1(\d)=/g, '\n/* c */#1$1='),
  joined: base.replace(/;\n#2/g, ';#2'),
  noFinalNl: base.replace(/\nENDSEC;\nEND-ISO/, 'ENDSEC;\nEND-ISO'),
  blankLines: base.replace(/;\n#3/g, ';\n\n#3'),
  idTail: base.replace(/^#5=/m, '#5=').replace(/^#15=/m, '#015='),
};
for (const [k, txt] of Object.entries(variants)) await check('house.ifc ' + k, new Uint8Array(Buffer.from(txt, 'latin1')));

// timing on big files (old vs new, best of 2)
const bi = process.argv.indexOf('--big');
if (bi > 0) for (const p of process.argv.slice(bi + 1).filter((a) => !a.startsWith('--'))) {
  const f = IfcFile.open(new Uint8Array(fs.readFileSync(p)));
  const time = (fn) => { let best = Infinity, out; for (let r = 0; r < 2; r++) { const t0 = performance.now(); out = fn(); best = Math.min(best, performance.now() - t0); } return [best, out]; };
  const [tOld, a] = time(() => oldSave(f, TS)), [tNew, b] = time(() => f.save(TS));
  let parts = 0; const t0 = performance.now(); for (const _ of f.saveParts(TS)) parts++; const tParts = performance.now() - t0;
  ok(same(a, b), path.basename(p) + ': big file, same bytes');
  console.log(`${path.basename(p)} ${(f.bytes.length / 1048576).toFixed(0)} MB, ${f.ix.count} lines: old save ${Math.round(tOld)} ms, new save ${Math.round(tNew)} ms, saveParts alone ${Math.round(tParts)} ms in ${parts} ranges`);
  f.set(f.ix.ids[Math.floor(f.ix.count / 2)], f.type(f.ix.ids[Math.floor(f.ix.count / 2)]), f.params(f.ix.ids[Math.floor(f.ix.count / 2)]).slice());
  const [tOld2, c] = time(() => oldSave(f, TS)), [tNew2, d] = time(() => f.save(TS));
  ok(same(c, d), path.basename(p) + ': big file after one edit, same bytes');
  console.log(`   after one edit: old ${Math.round(tOld2)} ms, new ${Math.round(tNew2)} ms`);
}
console.log(`save ranges: ${pass} passed, ${fail} failed (${files.length} fixtures + ${Object.keys(variants).length} variants)`);
process.exit(fail ? 1 : 0);
