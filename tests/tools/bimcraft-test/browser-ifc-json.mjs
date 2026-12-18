#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ifc-json.mjs — IFC as JSON out and in, in BimCraft in the lab.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw964 --lab --timeout 600 -- tools/bimcraft-test/browser-ifc-json.mjs
 * The sample house: saved as JSON, the JSON opened, counts, levels, triangles and a wall's properties compared; then the reopened
 * model written back as IFC and its instances counted by type against the original file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanStep } from '../../public_html/assets/apps/bimcraft/dev/ifc/step.js';
import { unpackIfcZip } from '../../public_html/assets/apps/bimcraft/dev/ifc-pack.js';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw964');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d).slice(0, 600) + ')' : '')); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const status = async () => ((await page.textContent('[data-status]')) || '').trim();
const waitStatus = async (re, timeout = 90000) => {
  try { await page.waitForFunction((src) => new RegExp(src).test(document.querySelector('[data-status]')?.textContent || ''), re.source, { timeout }); }
  catch (e) { throw new Error('waited for ' + re + ', the status says: ' + await status()); }
};

/** What the page shows of the open model, and of its wall called `wall` (the first wall when not given). */
async function facts(wall) {
  await page.waitForFunction(() => window.bimcraftTree?.().tree && document.querySelector('[data-storey-list] li'), null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const r = await page.evaluate((want) => {
    const dl = [...document.querySelectorAll('[data-file-dl] dt')].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
    const { tree, view } = window.bimcraftTree();
    const walls = [];
    const walk = (n) => { if (!n) return; if (n.kind === 'element' && /wall/i.test(String(n.cls)) && !/curtain/i.test(String(n.cls))) walls.push(n); for (const k of n.kids || []) walk(k); };
    walk(tree.root); walk(tree.loose);
    const node = walls.find((n) => view.o.label('name', n) === want) || (want ? null : walls[0]);
    if (node) view.o.onInfo(node);
    return { dl: Object.fromEntries(dl), storeys: [...document.querySelectorAll('[data-storey-list] li')].map((l) => l.textContent.trim()), classes: [...document.querySelectorAll('[data-class-list] li')].map((l) => l.textContent.trim()), walls: walls.length, wall: node ? view.o.label('name', node) : null };
  }, wall || null);
  await page.waitForTimeout(1200);
  r.props = (await page.textContent('[data-props]')).replace(/\s+/g, ' ').replace(/#\d+/g, '#').trim();
  return r;
}
const pickKeys = (dl) => ['Elements', 'Triangles', 'Schema', 'Project'].map((k) => dl[k]);
const compare = (a, b, what) => {
  ok(b.dl.Elements === a.dl.Elements && !!a.dl.Elements, what + ': same element count ' + a.dl.Elements, [a.dl, b.dl]);
  ok(JSON.stringify(a.storeys) === JSON.stringify(b.storeys), what + ': same levels ' + a.storeys.join(', '), [a.storeys, b.storeys]);
  ok(JSON.stringify(a.classes) === JSON.stringify(b.classes), what + ': same classes', [a.classes, b.classes]);
  ok(JSON.stringify(pickKeys(a.dl)) === JSON.stringify(pickKeys(b.dl)), what + ': same triangles, schema and project', [pickKeys(a.dl), pickKeys(b.dl)]);
  ok(b.wall === a.wall && !!a.wall && b.props === a.props && a.props.length > 80, what + ': the wall "' + a.wall + '" has the same properties and property sets', [a.props, b.props]);
};

/** As a person does it: the list opened, the line clicked (the shell draws its own list over a select). */
async function pick(kind) {
  if (await page.isVisible('select[data-ifc-pack]')) return page.selectOption('select[data-ifc-pack]', kind);
  await page.screenshot({ path: path.join(OUT, 'list.png') });
  console.log('       the list is drawn by the shell: ' + await page.evaluate(() => document.querySelector('[data-ifc-pack]').parentElement.outerHTML.slice(0, 700)));
  return page.selectOption('select[data-ifc-pack]', kind, { force: true });
}

async function saveCopy(kind) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), pick(kind)]);
  const file = path.join(OUT, dl.suggestedFilename());
  await dl.saveAs(file);
  await waitStatus(/Saved a copy/);
  console.log('       ' + await status());
  return file;
}

try {
  await ctx.addCookies(labCookie());
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  console.log('machine: ' + await machine(page));
  await page.evaluate(() => document.querySelector('[data-sample-open]').click());
  await waitStatus(/Opened/);
  const a = await facts();
  console.log('       sample: ' + JSON.stringify(a.dl) + ' walls ' + a.walls + '\n       wall props: ' + a.props.slice(0, 400));
  const before = await saveCopy('ifczip');
  fs.renameSync(before, path.join(OUT, 'before.ifczip'));
  const json = await saveCopy('ifcjson');
  const doc = JSON.parse(fs.readFileSync(json, 'utf8'));
  const wall = doc.data.find((o) => /^IfcWall(StandardCase)?$/.test(o.type) && o.name);
  ok(/\.json$/.test(json) && doc.type === 'ifcJSON' && !!wall?.globalId && !!wall.name, 'JSON.parse reads ' + path.basename(json) + ' (' + fs.statSync(json).size + ' bytes, ' + doc.data.length + ' items); a wall: ' + JSON.stringify({ type: wall?.type, globalId: wall?.globalId, name: wall?.name }));
  await page.screenshot({ path: path.join(OUT, '1-sample.png') });
  await page.reload({ waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', json);
  await waitStatus(/Opened|written as JSON/);
  console.log('       ' + await status());
  compare(a, await facts(a.wall), '.json');
  await page.screenshot({ path: path.join(OUT, '2-json.png') });
  // JSON -> IFC in the app: the reopened model written out as a zipped IFC, then counted by type
  const zip = await saveCopy('ifczip');
  const ifc = (await unpackIfcZip(new Uint8Array(fs.readFileSync(zip)))).data;
  const count = (bytes) => { const ix = scanStep(bytes), c = {}; for (let i = 0; i < ix.count; i++) { const n = ix.names[ix.types[i]]; c[n] = (c[n] || 0) + 1; } return Object.fromEntries(Object.entries(c).sort()); };
  const first = count((await unpackIfcZip(new Uint8Array(fs.readFileSync(path.join(OUT, 'before.ifczip'))))).data);
  const orig = count(new Uint8Array(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc')))), back = count(ifc);
  const total = (c) => Object.values(c).reduce((s, n) => s + n, 0);
  ok(JSON.stringify(first) === JSON.stringify(back), 'JSON to IFC: instance counts by type equal those of the same model saved before the JSON (' + Object.keys(back).length + ' types, ' + total(back) + ' instances)', [first, back]);
  const diff = Object.keys({ ...orig, ...back }).filter((k) => orig[k] !== back[k]).sort();
  // BimCraft writes element numbers into a model it saves: one property set, value and relationship per numbered element
  ok(diff.join() === 'IFCPROPERTYSET,IFCPROPERTYSINGLEVALUE,IFCRELDEFINESBYPROPERTIES' && new Set(diff.map((k) => back[k] - orig[k])).size === 1, 'against the sample file on disk (' + total(orig) + ' instances) only the element numbers BimCraft adds on saving differ: ' + diff.map((k) => k + ' +' + (back[k] - orig[k])).join(', '));
  // a .json that is not IFC is not taken for one
  const other = path.join(OUT, 'other.json');
  fs.writeFileSync(other, '{"hello": 1}');
  await page.setInputFiles('[data-file]', other);
  await page.waitForTimeout(3000);
  const said = await status();
  ok(!/written as JSON/.test(said), 'another .json is not read as IFC: ' + said);
  // a broken ifcJSON is refused in words
  const bad = path.join(OUT, 'broken.json');
  fs.writeFileSync(bad, '{"type": "ifcJSON", "data": [');
  await page.setInputFiles('[data-file]', bad);
  await waitStatus(/JSON could not be read/);
  ok(true, 'broken JSON is refused: ' + await status());
} catch (e) { ok(false, 'the run stopped', e.message); await page.screenshot({ path: path.join(OUT, 'stopped.png') }).catch(() => {}); }
const own = problems.filter((p) => !/favicon|404|Failed to load resource|other\.json is not|JSON could not be read/.test(p));   // the two refusals this run asks for
ok(!own.length, 'no console errors', own.slice(0, 5));
console.log(pass + ' passed, ' + fail + ' failed');
await browser.close();
process.exit(fail ? 1 : 0);
