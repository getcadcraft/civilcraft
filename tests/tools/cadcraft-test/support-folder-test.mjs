#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * support-folder-test.mjs — a sheet set's support folder (MW.592), no browser: the set file round trip with the folder (and a
 * path outside the set refused), what the scan finds and the order each kind loads in, the folder-wins line, scripts left out
 * until the question is answered yes (and not asked when the folder holds none), and the changed-file check by hash.
 *   node tools/cadcraft-test/support-folder-test.mjs
 * The panel: tools/cadcraft-test/browser-supportfolder.mjs.
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = path.join(ROOT, 'public_html/assets/apps/cadcraft/dev');
const load = (f) => import(pathToFileURL(path.join(APP, f)).href);
const I18n = await load('i18n.js');
I18n.init({ strings: JSON.parse(fs.readFileSync(path.join(APP, 'lang/en.json'), 'utf8')) });
const SS = await load('sheetset.js');
const SF = await load('supportfolder.js');
const { readLin } = await load('lin-file.js');
const { parsePat } = await load('patfile.js');
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) pass++; else { fail++; console.log('FAIL', m, extra); } };
const enc = (s) => new TextEncoder().encode(s);

// ---- the set file
let set = SS.newSheetSet('Clinic');
ok(!('supportFolder' in set), 'a new set has no support folder');
set = SS.setSupportFolder(set, 'shared\\cad/');
ok(set.supportFolder === 'shared/cad', 'path cleaned', set.supportFolder);
const back = SS.readSheetSet(SS.writeSheetSet(set)).set;
ok(back.supportFolder === 'shared/cad', 'round trip keeps supportFolder');
ok(!JSON.parse(SS.writeSheetSet(SS.newSheetSet('x'))).supportFolder, 'no key written when none');
for (const bad of ['/etc', 'C:\\x', '../up', 'a/../../b', 'https://x/y']) ok(SS.setSupportFolder(set, bad).supportFolder === undefined, 'refused: ' + bad);
const hand = JSON.stringify({ format: SS.FORMAT, version: 1, name: 'n', supportFolder: '../out', sheets: [] });
ok(SS.readSheetSet(hand).set.supportFolder === undefined, 'a hand-written path outside the set is dropped');
ok(SS.setSupportFolder(set, '').supportFolder === undefined, 'empty takes it off');

// ---- kinds and a folder
ok(SF.kindOf('A.SHX') === 'font' && SF.kindOf('a.ttf') === 'font' && SF.kindOf('x.lin') === 'linetype' && SF.kindOf('x.pat') === 'pattern'
  && SF.kindOf('x.ctb') === 'plotstyle' && SF.kindOf('x.stb') === 'plotstyle' && SF.kindOf('x.cctoolpalette') === 'palette' && SF.kindOf('x.pgp') === 'alias'
  && SF.kindOf('x.lsp') === 'script' && SF.kindOf('x.dwg') === null && SF.kindOf('x.fas') === null, 'kinds by extension');
const files = {
  'support/zz.lsp': enc('(princ "hi")'), 'support/b.pgp': enc('LL, *LINE\n'), 'support/a.cctoolpalette': enc('{}'), 'support/p.pat': enc('*BOXES, test\n0,0,0,5,5\n'),
  'support/w.lin': enc('*WAVY,wavy\nA,5,-5\n'), 'support/f.shx': enc('SHX'), 'support/c.ctb': enc('X'), 'support/readme.txt': enc('x'), 'support/sub/deep.lin': enc('*D,d\nA,1,-1\n'),
  'other/o.lin': enc('*O,o\nA,1,-1\n'), 'Clinic.ccsheets': enc('{}'),
};
const folder = { name: 'Clinic', list: async () => Object.keys(files).sort(), read: async (p) => files[p] };
const sc = await SF.scan(folder, 'support');
ok(sc.ok && sc.entries.map((e) => e.name).join() === 'f.shx,w.lin,p.pat,c.ctb,a.cctoolpalette,b.pgp,zz.lsp', 'scan: only the folder, one level, in load order', sc.entries.map((e) => e.name).join());
ok(SF.summary(sc.entries).font === 1 && SF.summary(sc.entries).script === 1, 'summary by kind');

// ---- order, folder wins, scripts
const order = [], seenScript = [];
const mk = (asked) => ({
  hooks: { font: (n) => { order.push('font:' + n); return 1; }, linetype: (l) => { order.push('lin:' + l.map((x) => x.name)); return l.length; }, pattern: (m) => { order.push('pat:' + [...m.keys()]); return m.size; },
    plotstyle: async (n) => { order.push('ctb:' + n); return 'c'; }, palette: () => { order.push('palette'); return 2; }, alias: () => { order.push('alias'); return 1; }, script: (f) => { order.push('script'); seenScript.push(...f.map((x) => x.name)); } },
  askScripts: async (names) => { asked.n++; asked.names = names; return asked.answer; },
});
const asked = { n: 0, answer: false };
const owns = { has: (kind, name) => kind === 'linetype' && name === 'WAVY' };
const m = mk(asked);
let r = await SF.loadSupport(sc, m.hooks, { own: owns, askScripts: m.askScripts, readLin, parsePat });
ok(order.join('|') === 'font:f.shx|lin:WAVY|pat:BOXES|ctb:c.ctb|palette|alias', 'order: fonts, line types, patterns, plot styles, palettes, aliases; no script', order.join('|'));
ok(asked.n === 1 && asked.names.join() === 'zz.lsp', 'scripts: asked once, with the names');
ok(seenScript.length === 0 && r.scripts === 'no', 'No leaves the script out');
ok(r.loaded.find((x) => x.name === 'w.lin').wins === true && /instead of your own for WAVY/.test(r.lines.join('\n')), 'same name in both: the folder wins and the line says so', r.lines.join(' / '));
ok(/left out/.test(r.lines.join('\n')) , 'a line says the script was left out');
order.length = 0; asked.answer = true;
r = await SF.loadSupport(sc, m.hooks, { own: owns, askScripts: m.askScripts, readLin, parsePat });
ok(order.at(-1) === 'script' && seenScript.join() === 'zz.lsp' && r.scripts === 'yes', 'Yes: scripts run last');
// no script in the folder: not asked
asked.n = 0;
const noScripts = { ...sc, entries: sc.entries.filter((e) => e.kind !== 'script') };
r = await SF.loadSupport(noScripts, m.hooks, { askScripts: m.askScripts, readLin, parsePat });
ok(asked.n === 0 && r.scripts === 'none', 'no script file: no question');
// a hook the page lacks, and bad files
r = await SF.loadSupport(sc, { font: () => 0 }, { readLin, parsePat, askScripts: async () => false });
ok(r.loaded.length === 0 && r.lines.some((l) => /not a font/.test(l)) && r.lines.some((l) => /not loaded here/.test(l)), 'a file nothing can use is left out, with its line');
// scripts never run without askScripts
seenScript.length = 0;
await SF.loadSupport(sc, m.hooks, { readLin, parsePat });
ok(seenScript.length === 0, 'no question function: scripts stay out');

// ---- changed on disk
files['support/w.lin'] = enc('*WAVY,wavy\nA,6,-6\n');
files['support/new.pat'] = enc('*N\n0,0,0,1,1\n');
delete files['support/b.pgp'];
const sc2 = await SF.scan(folder, 'support');
const ch = SF.changes(sc, sc2);
ok(ch.changed.join() === 'w.lin' && ch.added.join() === 'new.pat' && ch.removed.join() === 'b.pgp' && ch.any, 'changes: changed, added, removed', JSON.stringify(ch));
ok(!SF.changes(sc2, await SF.scan(folder, 'support')).any, 'nothing changed: no note');
const big = { list: async () => ['support/x.lin'], read: async () => new Uint8Array(SF.MAX_FILE + 1) };
ok((await SF.scan(big, 'support')).skipped[0]?.why === 'size', 'a file over the limit is skipped');

console.log(`support-folder-test: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
