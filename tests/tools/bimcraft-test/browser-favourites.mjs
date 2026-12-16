#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.687 in the real /lab/bimcraft page: star a material in project A, a new project B lists it first,
 * paint a wall with it, save B and open it in a clean browser; save the favourites to a file, remove all, read it back.
 *   tools/gpu-remote/run.sh --session mw687 --lab -- tools/bimcraft-test/browser-favourites.mjs */
import fs from 'node:fs';
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

fs.mkdirSync('tmp/shots/mw687', { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
async function session(label) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); } catch { /* another origin */ } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(90000);
  page.on('console', (m) => { if (m.type() === 'error' && !/status of 429|Failed to load resource/.test(m.text())) problems.push(label + ' console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push(label + ' pageerror: ' + e.message));
  return { ctx, page };
}
const shot = (page, n) => page.screenshot({ path: 'tmp/shots/mw687/' + n + '.png' });
const settled = (page) => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 }).then(() => page.waitForTimeout(300));
async function newProject(page) {
  await page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await page.waitForSelector('[data-empty] [data-new]', { timeout: 60000 }).catch(() => {});
  if (await page.isVisible('[data-empty] [data-new]')) { await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new'); await page.click('[data-new-ok]'); }
  await page.waitForFunction(() => window.bimcraftPlan?.state?.data && window.bimcraftPlan.view && window.bimcraftLive?.editor, null, { timeout: 90000 });
  await settled(page);
}
const openLibrary = async (page) => { await page.evaluate(() => document.querySelector('[data-materials-menu]').click()); await page.waitForSelector('dialog[data-material-library]'); await page.waitForTimeout(500); };
const closeLibrary = (page) => page.evaluate(() => document.querySelector('dialog[data-material-library]')?.close()).then(() => page.waitForTimeout(200));
const options = (page) => page.$$eval('dialog[data-material-library] select[aria-label="Project material"] option', (o) => o.map((x) => x.textContent));
const fileSays = (page) => page.evaluate(async () => {
  const P = await import('/assets/apps/bimcraft/dev/project-materials.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), B = await import('/assets/apps/bimcraft/dev/paint-bim.js'), H = await import('/assets/apps/bimcraft/dev/photo-materials.js');
  const ed = window.bimcraftLive.editor, mats = P.readMaterials(new W.ModelWriter(ed.W, ed.api, ed.mid));
  return { oak: mats.find((m) => m.name === 'Office oak') || null, names: mats.map((m) => m.name), painted: [...B.readPaint(ed.api, ed.mid).values()].map((p) => p.all), photos: H.readRecords(ed.api, ed.mid).records.map((r) => ({ name: r.name, png: r.png.length })) };
});
const drawWall = async (page) => {
  await page.evaluate(() => document.querySelector('[data-mtool="wall"]').click()); await page.waitForTimeout(400);
  for (const [x, y] of [[0, 0], [5000, 0]]) {
    const [px, py] = await page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
    await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await page.waitForTimeout(250);
  }
  await settled(page); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(1500);
};
const pickWall = (page) => page.evaluate(() => { const S = window.bimcraftPlan.state.data; window.bimcraftVis.pick([window.bimcraftRes.api.kb() + S.walls[0].id]); }).then(() => page.waitForTimeout(700));
const openPaint = async (page) => {
  await page.evaluate(() => document.querySelector('[data-paint-open]').click());
  await page.waitForSelector('[data-paint-panel]', { timeout: 30000 }).catch(async () => { throw new Error('no paint panel; status: ' + await page.evaluate(() => document.querySelector('[data-status]')?.textContent)); });
};
/** Each section reports by itself: one failure does not hide the rest. */
const only = process.argv.includes('--families');   // MW.750: just the favourite-family steps
const step = async (title, page, fn) => {
  if (only && !title.startsWith('families')) return;
  console.log('== ' + title);
  try { await fn(); } catch (e) { ok(false, title + ': script error', String(e.stack || e).slice(0, 500)); await shot(page, 'fail-' + title.replace(/[^a-z]+/gi, '-').slice(0, 30)).catch(() => {}); await page.keyboard.press('Escape').catch(() => {}); await page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); document.querySelector('[data-paint-close]')?.click(); }).catch(() => {}); }
};

try {
  const A = await session('A');
  const page = A.page;
  let list;
  await step('project A: make a material and star it', page, async () => {
  await newProject(page);
  await openLibrary(page);
  await page.click('dialog[data-material-library] button:has-text("New material")');
  const dlg = page.locator('dialog[data-material-library]');
  await dlg.locator('input[aria-label="Name"]').fill('Office oak');
  await dlg.locator('input[aria-label="Display color"]').evaluate((i) => { i.value = '#8a5a3b'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await dlg.locator('input[aria-label="Default thickness"]').fill('19');
  await page.click('[data-material-save]');
  await page.waitForSelector('dialog[data-material-library]', { state: 'detached' }); await settled(page);
  await openLibrary(page);
  await dlg.locator('select[aria-label="Project material"]').selectOption({ label: 'Office oak' });
  await page.click('[data-matfav-star]'); await page.waitForTimeout(600);
  list = await options(page);
  ok(list[0] === '★ Office oak', 'starred: first in the list of project A, with a star', list.slice(0, 3));
  ok(await page.getAttribute('[data-matfav-star]', 'aria-pressed') === 'true', 'the star is pressed');
  await shot(page, '01-starred-A');
  await closeLibrary(page);

  });
  let saved = null;
  const sw = page.locator('[data-paint-favourites] [data-paint-mat^="fav:"]');
  let f;
  await step('project B: a new project lists it first', page, async () => {
  await newProject(page);
  ok(!(await fileSays(page)).oak, 'the new project does not hold the material yet');
  await openLibrary(page);
  list = await options(page);
  ok(list[0] === '★ Office oak', 'first in the material list of a new project', list.slice(0, 3));
  ok(await page.locator('[data-matfav-not-here]').count() === 1, 'it says it is not in this project yet');
  await shot(page, '02-library-B');
  await closeLibrary(page);

  });
  await step('paint a wall with it', page, async () => {
  await drawWall(page);
  await openPaint(page);
  ok(await sw.count() === 1 && await sw.first().getAttribute('aria-label') === 'Office oak', 'Paint lists the favourite first', await sw.count());
  await pickWall(page);
  await sw.first().click(); await settled(page); await page.waitForTimeout(1500);
  f = await fileSays(page);
  ok(f.oak && f.oak.color === '#8a5a3b' && f.oak.defaultThickness === 19, 'the material was copied into project B', f.oak);
  ok(f.painted.includes(f.oak?.id), 'the wall is painted with it', f.painted);
  console.log('   status: ' + await page.evaluate(() => document.querySelector('[data-status]')?.textContent));
  await shot(page, '03-painted-B');

  });
  await step('a photo material, starred, texture carried', page, async () => {
  if (!(await page.locator('[data-paint-panel]').count())) await openPaint(page);
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); for (let y = 0; y < 128; y += 16) for (let x = 0; x < 128; x += 16) { g.fillStyle = ((x + y) / 16) % 2 ? '#a04030' : '#d0a080'; g.fillRect(x, y, 16, 16); } return c.toDataURL('image/png').split(',')[1]; });
  await page.setInputFiles('[data-paint-photo-file]', { name: 'check-tiles.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.waitForSelector('[data-matfav-star-photo]'); await page.waitForTimeout(800);
  await page.click('[data-matfav-star-photo]'); await page.waitForTimeout(1000);
  ok(await sw.count() === 2, 'the photo material is a favourite too', await sw.count());
  await shot(page, '04-photo-star');
  saved = await page.evaluate(() => Array.from(window.bimcraftLive.editor.save()));
  ok(saved.length > 1000, 'project B saved', saved.length);
  await page.evaluate(() => document.querySelector('[data-paint-close]').click());

  });
  await step('project C: the photo favourite is copied in by painting', page, async () => {
  await newProject(page);
  await drawWall(page);
  await openPaint(page);
  await pickWall(page);
  await page.locator('[data-paint-favourites] [data-paint-mat^="fav:photo-"]').click(); await settled(page); await page.waitForTimeout(1500);
  f = await fileSays(page);
  ok(f.photos.length === 1 && f.photos[0].png > 1000 && /^photo-/.test(f.painted[0] || ''), 'the photo and its picture are in project C and painted', { photos: f.photos, painted: f.painted });
  await page.evaluate(() => document.querySelector('[data-paint-close]').click());

  });
  await step('wall layers and Level and material list it first', page, async () => {
  await page.evaluate(() => document.querySelector('[data-wall-assemblies-menu]').click());
  await page.waitForSelector('[data-assembly-layers]'); await page.waitForTimeout(400);
  const layerOpts = await page.$$eval('[data-assembly-layers] tbody select.bc-input', (s) => [...s[0].options].map((o) => o.textContent));
  ok(layerOpts[0] === '★ Office oak', 'the wall layer list has it first', layerOpts.slice(0, 3));
  const sel = page.locator('[data-assembly-layers] tbody select.bc-input').first();
  await sel.selectOption({ label: '★ Office oak' }); await settled(page); await page.waitForTimeout(800);
  f = await fileSays(page);
  ok(!!f.oak, 'choosing it in a layer copied it into the project', f.names);
  ok(await page.locator('[data-assembly-layers]').count() === 1 && await sel.evaluate((s) => s.options[s.selectedIndex].textContent) === '★ Office oak', 'the layer now uses it and the dialog stayed open');
  await shot(page, '05-layers');
  await page.evaluate(() => document.querySelector('[data-assembly-editor], dialog[open]')?.close()); await page.waitForTimeout(300);
  await pickWall(page);
  await page.waitForSelector('[data-relevel-material]', { state: 'attached', timeout: 30000 });
  const lm = await page.$$eval('[data-relevel-material] option', (o) => o.map((x) => x.textContent));
  ok(lm[1] === '★ Office oak', 'Level and material lists it first', lm.slice(0, 3));

  });
  await step('save B, open it in a clean browser profile', page, async () => {
  if (!saved) throw new Error('project B was not saved');
  const C = await session('clean');
  await C.page.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' });
  await C.page.waitForSelector('[data-file]', { state: 'attached' });
  await C.page.setInputFiles('[data-file]', { name: 'b.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(saved) });
  await C.page.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 }); await C.page.waitForTimeout(2500);
  await C.page.evaluate(() => document.querySelector('[data-rcpt-close]')?.click());
  f = await fileSays(C.page);
  ok(f.oak && f.oak.color === '#8a5a3b' && f.painted.includes(f.oak.id), 'the material and the paint are in the file', { oak: f.oak, painted: f.painted });
  ok(f.photos.length === 1 && f.photos[0].name === 'check tiles', 'so is the photo material added in B', f.photos);
  await openLibrary(C.page);
  list = await options(C.page);
  ok(list.includes('Office oak') && !list.some((x) => x.startsWith('★')), 'listed as a project material; the clean profile has no favourites', list.slice(0, 3));
  await shot(C.page, '06-clean-profile');
  await C.ctx.close();

  });
  await step('save the favourites, remove all, read the file back', page, async () => {
  await openLibrary(page);
  await page.click('[data-matfav-open]'); await page.waitForSelector('dialog[data-matfav]');
  ok(await page.locator('[data-matfav-row]').count() === 2, 'two favourites in the list');
  await shot(page, '07-manage');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-matfav-export]')]);
  const text = fs.readFileSync(await dl.path(), 'utf8');
  ok(JSON.parse(text).materials.length === 2 && /"png"/.test(text), 'the saved file holds both, the picture inline', dl.suggestedFilename());
  await page.click('[data-matfav-clear]'); await page.click('[data-matfav-clear]'); await page.waitForTimeout(800);
  ok(await page.locator('[data-matfav-row]').count() === 0 && await page.locator('[data-matfav-empty]').count() === 1, 'removed all');
  await page.setInputFiles('[data-matfav-file]', { name: 'favourite-materials.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await page.waitForTimeout(1200);
  ok(await page.locator('[data-matfav-row]').count() === 2, 'read back: two favourites again');
  const name = page.locator('[data-matfav-row] input').first();
  await name.fill('Office oak floor'); await name.press('Tab'); await page.waitForTimeout(800);
  ok(await name.inputValue() === 'Office oak floor', 'rename');
  await name.fill('Office oak'); await name.press('Tab'); await page.waitForTimeout(800);
  await page.click('[data-matfav-remove] >> nth=1'); await page.waitForTimeout(800);
  ok(await page.locator('[data-matfav-row]').count() === 1, 'remove one');
  await page.click('[data-matfav-done]'); await page.waitForTimeout(400);
  list = await options(page);
  ok(list[0] === '★ Office oak', 'the library list follows the favourites', list.slice(0, 3));
  await shot(page, '08-after-import');
  });
  // ---- MW.750: favourite families, in a clean profile of its own ----
  const F = await session('families'), fp = F.page;
  const fams = () => fp.evaluate(async () => {
    const O = await import('/assets/apps/bimcraft/dev/family-ops.js'), W = await import('/assets/apps/bimcraft/dev/model-write.js'), M = await import('/assets/apps/bimcraft/dev/model-openings.js');
    const ed = window.bimcraftLive.editor, w = new W.ModelWriter(ed.W, ed.api, ed.mid); O.familyWriter(w);
    return { fams: O.readFamilies(w).map((f) => ({ key: f.key, name: f.name, source: f.source, widths: f.sizes.map((z) => z.values.Width).sort((a, b) => a - b) })), elements: O.readFamilyElements(w).map((e) => ({ family: e.family, width: e.values.Width })), doors: M.readOpenings(w).map((o) => o.family) };
  });
  const closeAll = () => fp.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())).then(() => fp.waitForTimeout(300));
  const openList = async () => { await closeAll(); await fp.evaluate(() => document.querySelector('[data-fam-list]').click()); await fp.waitForSelector('dialog[data-famlist-dialog]'); await fp.waitForTimeout(600); };
  const rowsText = () => fp.$$eval('[data-famlist] tbody tr', (r) => r.map((x) => x.cells[0].textContent));
  const clickPlan = async (x, y) => { const [px, py] = await fp.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]); await fp.mouse.move(px, py, { steps: 3 }); await fp.mouse.click(px, py); await fp.waitForTimeout(400); await settled(fp); await fp.waitForTimeout(800); };
  const save = () => fp.evaluate(() => Array.from(window.bimcraftLive.editor.save()));
  const openFile = async (bytes) => { await fp.goto(BASE + '/lab/bimcraft', { waitUntil: 'load' }); await fp.waitForSelector('[data-file]', { state: 'attached' }); await fp.setInputFiles('[data-file]', { name: 'b.ifc', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) }); await fp.waitForFunction(() => !!window.bimcraftLive?.editor, null, { timeout: 90000 }); await fp.waitForTimeout(2500); await fp.evaluate(() => document.querySelector('[data-rcpt-close]')?.click()); };
  let projectB = null;
  await step('families: star an edited starter', fp, async () => {
    await newProject(fp);
    await openList();
    await fp.click('[data-famlist-starters] summary');
    await fp.click('[data-famlist-starter="fam-table"]');
    await fp.waitForSelector('dialog[data-fam-dialog="fam-table"]');
    await fp.click('[data-fam-edit]');
    await fp.waitForSelector('dialog[data-fam-editor]');
    const width = fp.locator('[data-fe-pval="Width"]');
    await width.fill('2222'); await width.press('Tab'); await fp.waitForTimeout(600);
    await fp.click('[data-fe-save]'); await fp.waitForSelector('dialog[data-fam-editor]', { state: 'detached' }); await settled(fp);
    await openList();
    await fp.click('[data-famlist-open="fam-table"]');
    await fp.waitForSelector('dialog[data-fam-dialog="fam-table"]');
    await fp.fill('[data-fam-nv="Width"]', '3333'); await fp.fill('[data-fam-nvname]', 'Long'); await fp.click('[data-fam-newsize]'); await settled(fp); await fp.waitForTimeout(800);
    await fp.click('[data-fam-star]'); await fp.waitForTimeout(1200);
    ok(await fp.getAttribute('[data-fam-star]', 'aria-pressed') === 'true', 'the star in the family dialog is pressed');
    await shot(fp, '10-family-starred');
    await openList();
    const r = await rowsText();
    ok(r[0].startsWith('★'), 'the starred family is first in the list', r.slice(0, 3));
    ok(await fp.locator('[data-pb-favs]').count() === 1, 'the project browser has a Favourites heading');
    ok(await fp.locator('[data-pb-group="families"]').count() === 1 && await fp.locator('[data-pb-group="scopeboxes"]').count() === 1, 'the project browser shows Families and Scope boxes');
    await shot(fp, '10b-browser');
    await closeAll();
  });
  await step('families: a new project lists it first and places it with its sizes', fp, async () => {
    await newProject(fp); await fp.waitForTimeout(800);
    ok((await fams()).fams.length === 0, 'the new project holds no family yet');
    await openList();
    const r = await rowsText();
    ok(r[0].startsWith('★') && /not in this model/.test(r[0]), 'first in the list of a new project', r.slice(0, 3));
    ok(await fp.locator('[data-pb-favfam="fam-table"]').count() === 1, 'and in the project browser');
    await shot(fp, '11-family-new-project');
    await fp.click('[data-famlist-favplace="fam-table"]'); await fp.waitForTimeout(800);
    const opts = await fp.$$eval('[data-fam-pfam] option', (o) => o.map((x) => [x.value, x.textContent]));
    ok(opts[0][0] === 'fav:fam-table' && opts[0][1].startsWith('★'), 'Place family lists it first', opts.slice(0, 2));
    await fp.selectOption('[data-fam-psize]', { label: 'Long' });
    await clickPlan(1500, 1500);
    const f = await fams();
    ok(f.elements.length === 1 && f.elements[0].family === 'fam-table' && f.elements[0].width === 3333, 'placed at the chosen size', f);
    ok(f.fams.length === 1 && f.fams[0].widths.join() === '3333', 'with its sizes copied into the project', f.fams);
    const after = await fp.$$eval('[data-fam-pfam] option', (o) => o.filter((x) => x.selected).map((x) => [x.value, x.textContent]));
    ok(after[0]?.[0] === 'fam-table', 'the tool now holds the project family', after);
    await shot(fp, '12-family-placed');
    await fp.keyboard.press('Escape');
    projectB = await save();
  });
  await step('families: unstar; gone from new projects, still in the old one', fp, async () => {
    await openList();
    await fp.click('[data-famlist-star="fam-table"]'); await fp.waitForTimeout(1200);
    ok((await fp.getAttribute('[data-famlist-star="fam-table"]', 'aria-pressed')) === 'false', 'unstarred');
    ok((await fams()).elements.length === 1, 'the old project keeps the family and the element');
    await newProject(fp); await openList();
    ok(!(await rowsText()).some((x) => x.startsWith('★')) && await fp.locator('[data-pb-favs]').count() === 0, 'a new project has no favourite');
    await closeAll();
    await openFile(projectB);
    const f = await fams();
    ok(f.elements.length === 1 && f.fams[0]?.widths.includes(3333), 'the saved project opens with its family', f);
  });
  await step('families: save the list to a file, clear it, read it back', fp, async () => {
    await openList();
    await fp.click('[data-famlist-star="fam-table"]'); await fp.waitForTimeout(1200);
    await fp.click('[data-famlist-favs]'); await fp.waitForSelector('dialog[data-famfav]'); await fp.waitForTimeout(600);
    ok(await fp.locator('[data-famfav-row]').count() === 1, 'one favourite in the list');
    await shot(fp, '13-family-manage');
    const [dl] = await Promise.all([fp.waitForEvent('download'), fp.click('[data-famfav-export]')]);
    const text = fs.readFileSync(await dl.path(), 'utf8');
    ok(JSON.parse(text).families.length === 1 && dl.suggestedFilename() === 'favorite-families.json', 'saved to a file', dl.suggestedFilename());
    await fp.click('[data-famfav-clear]'); await fp.click('[data-famfav-clear]'); await fp.waitForTimeout(900);
    ok(await fp.locator('[data-famfav-empty]').count() === 1, 'cleared');
    await fp.setInputFiles('[data-famfav-file]', { name: 'favorite-families.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await fp.waitForTimeout(1500);
    ok(await fp.locator('[data-famfav-row]').count() === 1, 'read back');
    await fp.click('[data-famfav-done]');
    await newProject(fp); await openList();
    ok((await rowsText())[0].startsWith('★'), 'listed first again in a new project');
  });
  await step('families: a different family of the same name stays and is named', fp, async () => {
    await openList();
    await fp.click('[data-famlist-starters] summary').catch(() => {});
    await newProject(fp);
    await fp.evaluate(async () => {
      const O = await import('/assets/apps/bimcraft/dev/family-ops.js'), S = await import('/assets/apps/bimcraft/dev/family-starters.js');
      const r = structuredClone(S.starterRecipe('fam-table')); delete r.starter; r.params.find((p) => p.key === 'Width').value = 999;
      window.bimcraftLive.editor.modelChange(O.saveFamily(r));
    });
    await openList();
    await fp.click('[data-famlist-favadd="fam-table"]'); await settled(fp); await fp.waitForTimeout(1500);
    const f = await fams(), said = await fp.evaluate(() => document.querySelector('[data-status]')?.textContent);
    ok(f.fams.length === 2 && f.fams.some((x) => /\(favorite\)/.test(x.name)) && f.fams.some((x) => x.key === 'fam-table'), 'both are there', f.fams);
    ok(/stays/.test(said || ''), 'the app says so', said);
    await shot(fp, '14-family-clash');
  });
  await step('families: a door family favourite in the Door tool', fp, async () => {
    await openList();
    await fp.click('[data-famlist-new]'); await fp.waitForSelector('dialog[data-fam-newdlg]');
    await fp.fill('[data-fam-newnm]', 'Barn door'); await fp.selectOption('[data-fam-newkind]', 'door'); await fp.click('[data-fam-newok]');
    await fp.waitForSelector('dialog[data-fam-editor]'); await fp.click('[data-fe-save]'); await fp.waitForSelector('dialog[data-fam-editor]', { state: 'detached' }); await settled(fp);
    await openList();
    const key = (await fams()).fams.find((x) => x.name === 'Barn door').key;
    await fp.click(`[data-famlist-star="${key}"]`); await fp.waitForTimeout(1200);
    await closeAll(); await newProject(fp); await drawWall(fp);
    await fp.evaluate(() => document.querySelector('[data-mtool="door"]').click()); await fp.waitForTimeout(800);
    const opts = await fp.$$eval('[data-model-otype="door"] option', (o) => o.map((x) => [x.value, x.textContent]));
    ok(opts[0][0] === 'fav:' + key && opts[0][1] === '★ Barn door', 'the Door tool lists it first', opts.slice(0, 2));
    await fp.selectOption('[data-model-otype="door"]', opts[0][0]); await fp.waitForTimeout(500);
    await clickPlan(2500, 0);
    const f = await fams();
    ok(f.doors.length === 1 && f.doors[0] === key && f.fams.some((x) => x.name === 'Barn door'), 'the door is that family, copied into the project', f);
    await shot(fp, '15-door');
  });
  await step('families: a placed door changes to the favourite from Properties', fp, async () => {
    const key = (await fp.evaluate(async () => (await (await import('/assets/apps/bimcraft/dev/favourite-families.js')).load()).find((r) => r.family.name === 'Barn door').family.key));
    await newProject(fp); await drawWall(fp);
    await fp.evaluate(() => document.querySelector('[data-mtool="door"]').click()); await fp.waitForTimeout(800);
    const starter = await fp.$$eval('[data-model-otype="door"] option', (o) => o.map((x) => x.value).find((v) => !v.startsWith('fav:')));
    await fp.selectOption('[data-model-otype="door"]', starter); await clickPlan(2500, 0); await fp.keyboard.press('Escape'); await fp.waitForTimeout(600);
    await fp.evaluate(() => { const S = window.bimcraftPlan.state.data; window.bimcraftVis.pick([window.bimcraftRes.api.kb() + S.openings[0].id]); }); await fp.waitForTimeout(900);
    await fp.locator('[data-mp-otype]').first().selectOption('fav:' + key, { force: true }); await settled(fp); await fp.waitForTimeout(1500);
    const f = await fams();
    ok(f.doors.length === 1 && f.doors[0] === key && f.fams.some((x) => x.name === 'Barn door'), 'Properties gives the placed door the favourite family', f);
    await shot(fp, '16-door-properties');
  });
  await F.ctx.close();
  console.log('machine: ' + await machine(page));
} catch (e) { ok(false, 'script error', String(e.stack || e).slice(0, 700)); }
ok(problems.length === 0, 'no console errors or page errors', problems.slice(0, 5));
console.log(`\n${pass} ok, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
