#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/bimcraft/dev/ifc-sqlite.js public_html/assets/apps/bimcraft/dev/ifc-hdf5.js public_html/assets/apps/bimcraft/dev/ifc-rows.js public_html/assets/apps/bimcraft/dev/ifc public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc public_html/assets/vendor/sql.js/current public_html/assets/vendor/h5wasm/current lib/ifc/step.js
/**
 * browser-ifc-db.mjs — IFC in SQLite and in HDF5, out and in, in BimCraft in the lab.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw965 --lab --timeout 600 -- tools/bimcraft-test/browser-ifc-db.mjs
 * The sample house: saved as .sqlite and as .h5, each opened, counts, levels, triangles and a wall's properties compared; the wall
 * table counted with sql.js; a database and an HDF5 file holding no IFC refused in one sentence.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanStep } from '../../public_html/assets/apps/bimcraft/dev/ifc/step.js';
import { loadSql } from '../../public_html/assets/apps/bimcraft/dev/ifc-sqlite.js';
import { loadH5 } from '../../public_html/assets/apps/bimcraft/dev/ifc-hdf5.js';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw965');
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
  await page.screenshot({ path: path.join(OUT, '1-sample.png') });
  const sqlite = await saveCopy('sqlite');
  const orig = scanStep(new Uint8Array(fs.readFileSync(path.join(REPO, 'public_html/assets/apps/bimcraft/dev/samples/sample-house.ifc'))));
  const types = {};
  for (let i = 0; i < orig.count; i++) { const n = orig.names[orig.types[i]]; types[n] = (types[n] || 0) + 1; }
  const SQL = await loadSql(), db = new SQL.Database(new Uint8Array(fs.readFileSync(sqlite)));
  for (const [up, name] of [['IFCWALL', 'IfcWall'], ['IFCWALLSTANDARDCASE', 'IfcWallStandardCase']]) {
    if (!types[up]) continue;
    const n = db.exec('SELECT COUNT(*) FROM "' + name + '"')[0].values[0][0];
    ok(n === types[up], path.basename(sqlite) + ': SELECT COUNT(*) FROM ' + name + ' = ' + n + ', walls of that type in the model = ' + types[up]);
  }
  db.close();
  const h5file = await saveCopy('hdf5');
  const h5 = await loadH5();
  h5.FS.writeFile('b.h5', new Uint8Array(fs.readFileSync(h5file)));
  const f = new h5.File('b.h5', 'r'), group = f.get('population');
  const set = group.get(group.keys().includes('IfcWall_instances') ? 'IfcWall_instances' : 'IfcWallStandardCase_instances');
  const nameAt = set.metadata.compound_type.members.findIndex((m) => m.name === 'Name'), names = set.value.map((r) => r[nameAt]);
  ok(names.length > 0 && names.every(Boolean), path.basename(h5file) + ' (' + fs.statSync(h5file).size + ' bytes): wall names read from the dataset: ' + names.slice(0, 3).join(', '));
  f.close();
  for (const [file, label] of [[sqlite, '.sqlite'], [h5file, '.h5']]) {
    await page.reload({ waitUntil: 'networkidle' });
    await page.setInputFiles('[data-file]', file);
    await waitStatus(/Opened|held in/);
    console.log('       ' + await status());
    compare(a, await facts(a.wall), label);
    await page.screenshot({ path: path.join(OUT, label.slice(1) + '.png') });
  }
  // a database and an HDF5 file holding no IFC: one sentence each, and the open model stays
  const other = path.join(OUT, 'other.sqlite'), o = new SQL.Database();
  o.run('CREATE TABLE parts (name TEXT)');
  fs.writeFileSync(other, o.export());
  o.close();
  await page.setInputFiles('[data-file]', other);
  await waitStatus(/not one that holds an IFC model/);
  const said = await status();
  ok(said === 'other.sqlite could not be opened: it is a database, but not one that holds an IFC model in the layout BimCraft reads', 'a non-IFC database: ' + said);
  await page.screenshot({ path: path.join(OUT, 'refused.png') });
  const h = new h5.File('o.h5', 'w');
  h.create_dataset({ name: 'x', data: [1, 2], dtype: '<i', shape: [2] });
  h.close();
  fs.writeFileSync(path.join(OUT, 'other.h5'), h5.FS.readFile('o.h5'));
  await page.setInputFiles('[data-file]', path.join(OUT, 'other.h5'));
  await waitStatus(/HDF5 file, but not one/);
  ok(true, 'a non-IFC HDF5 file: ' + await status());
} catch (e) { ok(false, 'the run stopped', e.message); await page.screenshot({ path: path.join(OUT, 'stopped.png') }).catch(() => {}); }
const own = problems.filter((p) => !/favicon|404|Failed to load resource/.test(p));
ok(!own.length, 'no console errors', own.slice(0, 5));
console.log(pass + ' passed, ' + fail + ' failed');
await browser.close();
process.exit(fail ? 1 : 0);
