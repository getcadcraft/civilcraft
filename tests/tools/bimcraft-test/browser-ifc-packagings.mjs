#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ifc-packagings.mjs — .ifczip in and out and .ifcxml out, in BimCraft in the lab (MW.926).
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw926 --lab --timeout 600 -- tools/bimcraft-test/browser-ifc-packagings.mjs
 * The sample house: saved as a copy in both forms, each copy opened again, the counts, levels, triangles and a wall's properties compared.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/mw926');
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
  ok(await page.evaluate(() => { const s = document.querySelector('[data-ifc-pack]'); return !!s && !!(s.offsetParent || s.parentElement.offsetParent) && s.previousElementSibling !== null; }), 'the "Save a copy as" list shows under Close in the File panel');
  const zip = await saveCopy('ifczip');
  const xml = await saveCopy('ifcxml');
  ok(/\.ifczip$/.test(zip) && fs.readFileSync(zip).subarray(0, 2).toString() === 'PK', 'a zip named .ifczip: ' + path.basename(zip) + ', ' + fs.statSync(zip).size + ' bytes');
  ok(/\.ifcxml$/.test(xml) && /<ifcXML /.test(fs.readFileSync(xml, 'utf8').slice(0, 200)), 'XML named .ifcxml: ' + path.basename(xml) + ', ' + fs.statSync(xml).size + ' bytes');
  await page.screenshot({ path: path.join(OUT, '1-sample.png') });
  for (const [file, what, n] of [[zip, '.ifczip', 2], [xml, '.ifcxml', 3]]) {
    await page.reload({ waitUntil: 'networkidle' });
    await page.setInputFiles('[data-file]', file);
    await waitStatus(/Opened/);
    console.log('       ' + await status());
    compare(a, await facts(a.wall), what);
    await page.screenshot({ path: path.join(OUT, n + '-' + what.slice(1) + '.png') });
  }
  // a zip with no model in it is refused in words
  const bad = path.join(OUT, 'empty.ifczip');
  fs.writeFileSync(bad, Buffer.concat([Buffer.from([0x50, 0x4b, 0x05, 0x06]), Buffer.alloc(18)]));
  await page.setInputFiles('[data-file]', bad);
  await waitStatus(/holds no \.ifc/);
  ok(true, 'an empty zip is refused: ' + await status());
} catch (e) { ok(false, 'the run stopped', e.message); await page.screenshot({ path: path.join(OUT, 'stopped.png') }).catch(() => {}); }
const own = problems.filter((p) => !/favicon|404|Failed to load resource/.test(p));
ok(!own.length, 'no console errors', own.slice(0, 5));
console.log(pass + ' passed, ' + fail + ' failed');
await browser.close();
process.exit(fail ? 1 : 0);
