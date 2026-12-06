/* SPDX-License-Identifier: Apache-2.0 */
/**
 * `node tools/bimcraft-test/plotstyle-sync.mjs [--check]` (0.9 D8.12-B, session bim-views-09; widened 0.12 FX.649): BimCraft prints
 * through a pen table in CadCraft's plot-style format (0.6 DC.14), never a second format. CadCraft stays canonical. This copies
 * cadcraft/dev/{plotstyle,stb,ctb,pagesetup}.js byte for byte into `bimcraft/dev/plotstyle/` (0.12 ORS3.1 / ORS3.2 made plotstyle.js
 * import pagesetup.js and stb.js, and stb.js imports ctb.js) and writes two cuts there, taken from CadCraft unchanged:
 *   - plotstyle/doc.js: the colour functions of cadcraft/dev/doc.js (the block from "// Colours (AutoCAD Color Index)" to the next
 *     export after nearestAci);
 *   - plotstyle/sheets.js: the paper block of cadcraft/dev/sheets.js (from "export const PAPERS" up to "const METRIC"); its three
 *     translated labels use BimCraft's t() and fall back to CadCraft's English text.
 * The script stops, writing nothing, when a copied file imports a local file it does not handle or a name the cuts do not hold.
 * `--check` fails when any file differs. Never edit the copies.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APPS = path.join(ROOT, 'public_html/assets/apps');
const FROM = path.join(APPS, 'cadcraft/dev'), TO = path.join(APPS, 'bimcraft/dev/plotstyle');
const check = process.argv.includes('--check');
const COPY = ['plotstyle.js', 'stb.js', 'ctb.js', 'pagesetup.js'];
const read = (f) => fs.readFileSync(path.join(FROM, f), 'utf8');
const stop = (msg) => { console.error(msg + ': update this script first'); process.exit(1); };

// doc.js cut: the ACI colour functions.
const doc = read('doc.js');
const a = doc.indexOf('// Colours (AutoCAD Color Index)');
const n = doc.indexOf('export function nearestAci');
const b = n < 0 ? -1 : doc.indexOf('\n/**', n);
if (a < 0 || n < 0 || b < 0) stop('cadcraft/dev/doc.js: the colour block was not found');
const docCut = doc.slice(a, b).trimEnd();

// sheets.js cut: the standard papers and the unit/scale helpers right after them.
const sheets = read('sheets.js');
const sa = sheets.indexOf('/** Landscape sizes'), sb = sheets.indexOf('\nconst METRIC');
if (sa < 0 || sb < 0 || sb < sa) stop('cadcraft/dev/sheets.js: the paper block was not found');
const sheetsCut = sheets.slice(sa, sb).trimEnd();
const en = JSON.parse(read('lang/en.json'));
const keys = [...sheetsCut.matchAll(/\bt\('([^']+)'\)/g)].map((m) => m[1]);
const fallback = {};
for (const k of keys) { if (typeof en[k] !== 'string') stop(`cadcraft/dev/lang/en.json has no "${k}"`); fallback[k] = en[k]; }

const exportsOf = (text) => new Set([...text.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]));
const CUTS = { './doc.js': exportsOf(docCut), './sheets.js': exportsOf(sheetsCut) };

// Every local import of a copied file must be another copied file or a name a cut holds.
for (const f of COPY) {
  for (const m of read(f).matchAll(/^\s*import\s+\{([^}]*)\}\s*from\s+['"](\.[^'"]+)['"]/gm)) {
    const names = m[1].split(',').map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean);
    if (COPY.includes(m[2].replace(/^\.\//, ''))) continue;
    const cut = CUTS[m[2]];
    if (!cut) stop(`cadcraft/dev/${f} imports ${m[2]}, which this script does not copy`);
    const missing = names.filter((x) => !cut.has(x));
    if (missing.length) stop(`cadcraft/dev/${f} imports { ${missing.join(', ')} } from ${m[2]}, outside the cut block`);
  }
  if (/^\s*import\s+(?![{(])[^'"]*['"]\./m.test(read(f))) stop(`cadcraft/dev/${f} has a local import this script cannot read`);
}

const HEAD = (name, from, how) => `/* SPDX-License-Identifier: Apache-2.0 */\n// plotstyle/${name} — ${how} of cadcraft/dev/${from}, cut unchanged by tools/bimcraft-test/plotstyle-sync.mjs. Never edit.\n\n`;
const want = {};
for (const f of COPY) want[f] = read(f);
want['doc.js'] = HEAD('doc.js', 'doc.js', 'the ACI colour functions') + docCut + '\n';
want['sheets.js'] = HEAD('sheets.js', 'sheets.js', 'the standard papers and unit helpers')
  + "import { t as tr } from '../i18n.js';\n"
  + `const EN = ${JSON.stringify(fallback)}; // i18n-ignore: standard paper size names\n`
  + 'const t = (k) => { const s = tr(k); return s === k && EN[k] ? EN[k] : s; };\n\n'
  + sheetsCut + '\n';

let bad = 0;
if (!check) fs.mkdirSync(TO, { recursive: true });
for (const [name, text] of Object.entries(want)) {
  const f = path.join(TO, name), have = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
  if (have === text) { console.log('same   plotstyle/' + name); continue; }
  if (check) { console.error('DIFFERS bimcraft/dev/plotstyle/' + name + ': run node tools/bimcraft-test/plotstyle-sync.mjs'); bad++; continue; }
  fs.writeFileSync(f, text);
  console.log('wrote  plotstyle/' + name);
}
process.exit(bad ? 1 : 0);
