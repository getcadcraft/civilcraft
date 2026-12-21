#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-mleaderstyle.mjs — MW.1204 at /lab/cadcraft with real clicks and typed commands: LEADER (three clicks, the note typed,
 * grips, the Properties panel, save as DWG and DXF and open again), then MLEADERSTYLE (the manager with its list and preview,
 * New, Modify with the fields, Set current), a multileader in "Big", the panel's Style row, a style change redrawing every
 * multileader of the style in one undo step, a hand-set size kept as an override, files, an old drawing unchanged (picture).
 *
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1204 --lab --timeout 600 -- tools/cadcraft-test/browser-mleaderstyle.mjs
 * Screenshots in tmp/shots/mleaderstyle. Ends with one line "N passed, M failed".
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'tmp/shots/mleaderstyle');
fs.mkdirSync(OUT, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' — ' + d : '')); } };

const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.addInitScript(() => { try { localStorage.setItem('cadcraft.tour', 'skipped'); } catch {} });
const page = await ctx.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/\b429\b/.test(m.text()) && !/\/api\/library\/connect-auto/.test(m.location()?.url || '')) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => { problems.push('pageerror: ' + e.message); console.log('  pageerror stack: ' + String(e.stack || '').split('\n').slice(0, 4).join(' | ')); });

const T = (ms) => page.waitForTimeout(ms);
const typeCmd = async (s) => { await page.click('[data-cmd-input]'); if (s) await page.keyboard.type(s); await page.keyboard.press('Enter'); await T(120); };
const shot = (n) => page.screenshot({ path: path.join(OUT, n + '.png') });
const ev = (f, a) => page.evaluate(f, a);
const ents = () => ev(() => [...window.cadcraft.doc.everyEntity()].filter((e) => e.type === 'mleader').map((e) => JSON.parse(JSON.stringify(e))));
const screen = (x, y) => ev(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
const clickAt = async (x, y) => { const p = await screen(x, y); await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y); await T(100); };
const undoSteps = () => ev(() => window.cadcraft.doc.undoStack.length);
const sel = (ids) => ev((ids) => window.cadcraft.host.setSelection(new Set(ids)), ids);
const canvasPicture = async () => { const b = await page.locator('[data-over]').screenshot(); return b.toString('base64'); };
const noteText = async (s) => { await page.waitForSelector('[data-text-edit]', { state: 'attached', timeout: 4000 }); await T(150); await page.keyboard.type(s); await page.keyboard.press('Control+Enter'); await T(150); };
const roundTrip = (fmt) => ev(async (fmt) => {
  const D = await import('/assets/apps/cadcraft/dev/doc.js');
  const d0 = window.cadcraft.doc;
  let imported;
  if (fmt === 'DWG') {
    const S = await import('/assets/apps/cadcraft/dev/dwg-save.js'), R = await import('/assets/apps/cadcraft/dev/dwg/read.js'), I = await import('/assets/apps/cadcraft/dev/dwg-import.js');
    imported = I.importDwg(R.readDwg(S.saveDwg(d0, { version: '2018' }).bytes), { versionTag: 'AC1032' });
  } else {
    const X = await import('/assets/apps/cadcraft/dev/dxf.js'), X2 = await import('/assets/apps/cadcraft/dev/dxf2000.js');
    imported = X.readDxf(X2.writeDxf2000(d0).text);
  }
  const d = new D.Doc(); d.load(imported);
  return { meta: d.meta.mleaderStyles || null, ml: [...d.everyEntity()].filter((e) => e.type === 'mleader').map((e) => ({ mls: e.mls || '', s: e.s, asz: e.st?.asz, h: e.h, dogleg: e.st?.dogleg })), types: [...d.everyEntity()].map((e) => e.type) };
}, fmt);

try {
  const res = await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'networkidle' });
  ok(res.status() === 200, 'the lab page loads');
  await page.waitForSelector('[data-cmd-input]');
  await page.waitForFunction(() => !!window.cadcraft?.host?.content || !!window.cadcraft?.doc, null, { timeout: 20000 });

  console.log('\n== 1. an old-style multileader first (picture for later)');
  await typeCmd('REC'); await typeCmd('0,0'); await typeCmd('200,120'); await typeCmd('ZOOM'); await typeCmd('E');
  await page.click('[data-cmd="MLEADER"]'); await T(80);
  await clickAt(150, 20); await clickAt(120, 50);
  await noteText('OLD NOTE');
  const oldE = (await ents())[0];
  ok(oldE && oldE.s === 'OLD NOTE' && !oldE.mls && oldE.st.asz > 0, 'an MLEADER with no style made: no style name, its own sizes', JSON.stringify(oldE));
  await sel([]); await page.mouse.move(5, 5); await T(200);
  const pictureBefore = await canvasPicture();
  await shot('01-old');

  console.log('\n== 2. LEADER: three clicks, Enter, the note');
  const n0 = await undoSteps();
  ok(await page.$('[data-cmd="LEADER"]') !== null, 'a LEADER button sits in the toolbar next to Multileader');
  await page.click('[data-cmd="LEADER"]'); await T(80);
  await clickAt(20, 100); await clickAt(45, 85); await clickAt(70, 85);
  await page.keyboard.press('Enter'); await T(150);
  await noteText('WELD ALL ROUND');
  const L = (await ents()).find((e) => e.legacy);
  ok(L && L.pts.length === 3 && L.s === 'WELD ALL ROUND' && L.dir === 1 && L.st.dogleg === 0 && !L.mls, 'a leader with three points and the note, no landing, no style', JSON.stringify(L));
  ok((await undoSteps()) === n0 + 1, 'the LEADER command is one undo step');
  await shot('02-leader');
  // the picture: arrowhead at the first point, the note right of the last point
  const geo = await ev((id) => { const g = window.cadcraft.doc.get(id); return { x: g.pts[2].x, y: g.pts[2].y }; }, L.id);
  console.log('  last point', JSON.stringify(geo));

  console.log('\n== 3. select it: grips and the panel');
  const ptScreen = await screen(L.pts[1].x, L.pts[1].y);
  const mid = await screen((L.pts[0].x + L.pts[1].x) / 2, (L.pts[0].y + L.pts[1].y) / 2);
  await page.mouse.move(mid.x, mid.y); await page.mouse.click(mid.x, mid.y); await T(200);
  ok((await ev(() => window.cadcraft.host.selection.size)) === 1, 'a click on the leader line selects it');
  const panel = await page.textContent('[data-props]');
  ok(/Arrowhead size/i.test(panel) && /Text|Height|height/.test(panel), 'the panel shows its arrow size and the note height', panel.replace(/\s+/g, ' ').slice(0, 160));
  ok(!(await page.$('[data-props] [data-pg-id="mls"]')), 'a LEADER has no Style row (it has no style)');
  // drag the last grip: the note goes with it
  const last = await screen(L.pts[2].x, L.pts[2].y);
  await page.mouse.move(last.x, last.y); await page.mouse.down();
  await page.mouse.move(last.x + 20, last.y - 15, { steps: 4 }); await page.mouse.up(); await T(200);
  const L2 = (await ents()).find((e) => e.legacy);
  ok(L2 && Math.abs(L2.pts[2].x - L.pts[2].x) > 1 && L2.pts[2].y !== L.pts[2].y && L2.pts[0].x === L.pts[0].x, 'dragging the last grip moves the last point (and with it the note)', JSON.stringify(L2?.pts));
  await shot('03-leader-moved');

  console.log('\n== 4. LEADER files: DWG and DXF');
  const dwg = await roundTrip('DWG');
  ok(dwg.ml.some((m) => m.s === 'WELD ALL ROUND' && m.dogleg === 0), 'DWG: the leader and its note come back as one object', JSON.stringify(dwg.ml));
  const dxf = await roundTrip('DXF');
  ok(dxf.types.includes('text') || dxf.types.includes('poly'), 'DXF: written as what it draws (lines, arrowhead, note text); R2000 has no multileader object', JSON.stringify(dxf.types));

  console.log('\n== 5. MLEADERSTYLE: the manager');
  await typeCmd('MLEADERSTYLE'); await T(500);
  const names0 = await ev(() => [...document.querySelectorAll('[data-mls-name]')].map((n) => n.dataset.mlsName));
  ok(names0.join() === 'Standard', 'the manager lists Standard', names0.join());
  ok(await page.$('[data-mls-name="Standard"] [data-mls-current]') !== null, 'the current style is marked');
  ok(await page.$('[data-mls-preview] svg polyline') !== null && await page.$('[data-mls-preview] svg polygon') !== null && await page.$('[data-mls-preview] svg text') !== null, 'the preview draws a sample multileader (line, arrowhead, note)');
  await page.click('[data-mls-act="delete"]'); await T(150);
  ok(/cannot be changed, renamed or deleted/.test(await page.textContent('[data-mls-note]')), 'Delete on Standard is refused in words', await page.textContent('[data-mls-note]'));
  await page.click('[data-mls-act="new"]'); await page.fill('[data-mls-input]', 'Big'); await page.click('[data-mls-ok]'); await T(250);
  ok((await ev(() => [...document.querySelectorAll('[data-mls-name]')].map((n) => n.dataset.mlsName))).join() === 'Standard,Big', 'New… made "Big" from Standard, and it is highlighted');
  await page.click('[data-mls-act="modify"]'); await T(250);
  ok(await page.$('[data-mls-pane="modify"]:not([hidden])') !== null && await page.$('[data-mls-pane="list"][hidden]') !== null, 'Modify opens the fields in a second pane of the same dialog');
  const fieldKeys = await ev(() => [...document.querySelectorAll('[data-mls-field]')].map((n) => n.dataset.mlsField));
  ok(['arrow', 'asz', 'land', 'dogleg', 'gap', 'tstyle', 'h', 'content', 'block', 'maxpts', 'color', 'lt', 'lw'].every((k) => fieldKeys.includes(k)), 'the pane has every field', fieldKeys.join());
  await page.fill('#cc-mls-f-asz', '5'); await page.fill('#cc-mls-f-h', '5');
  const sB = await undoSteps();
  await page.click('[data-mls-form-ok]'); await T(250);
  ok((await undoSteps()) === sB + 1, 'OK on the fields is one undo step');
  await shot('04-manager');
  await page.click('[data-mls-act="current"]'); await T(150);
  ok(await page.$('[data-mls-name="Big"] [data-mls-current]') !== null, 'Set current marks Big');
  await page.click('[data-mls-close]'); await T(250);

  console.log('\n== 6. a multileader in Big, the Style row');
  await page.click('[data-cmd="MLEADER"]'); await T(80);
  await clickAt(30, 20); await clickAt(60, 60);
  await noteText('IN BIG');
  const big = (await ents()).find((e) => e.s === 'IN BIG');
  ok(big && big.mls === 'Big' && big.st.asz === 5 && big.h === 5, 'drawn with the style\'s sizes and carrying its name', JSON.stringify(big));
  await sel([big.id]); await T(250);
  const row = '[data-props] [data-pg-id="mls"] select';
  ok(await page.$(row) !== null && (await page.$eval(row, (s) => s.selectedOptions[0].textContent.trim())) === 'Big', 'the panel shows a Style row with Big');
  await page.selectOption(row, 'Standard'); await T(250);
  let b2 = (await ents()).find((e) => e.id === big.id);
  ok(!b2.mls && b2.st.asz === oldE.st.asz && b2.h === (await ev(() => window.cadcraft.doc.current.dim.txt * (window.cadcraft.doc.current.dim.scale || 1))), 'changed to Standard: redrawn in Standard\'s sizes', JSON.stringify(b2));
  await page.selectOption(row, 'Big'); await T(250);
  b2 = (await ents()).find((e) => e.id === big.id);
  ok(b2.mls === 'Big' && b2.st.asz === 5, 'and back to Big');
  await shot('05-big');

  console.log('\n== 7. modify Big: arrow size 8, every multileader follows, one undo step');
  await typeCmd('MLEADER'); await clickAt(100, 30); await clickAt(140, 70); await noteText('SECOND BIG');
  const steps = await undoSteps();
  await typeCmd('MLS'); await T(400);
  await page.click('[data-mls-name="Big"]'); await page.click('[data-mls-act="modify"]'); await T(250);
  await page.fill('#cc-mls-f-asz', '8'); await page.click('[data-mls-form-ok]'); await T(250);
  ok(/2 multileaders follow/.test(await page.textContent('[data-mls-note]')), 'the dialog says how many follow', await page.textContent('[data-mls-note]'));
  await page.click('[data-mls-close]'); await T(250);
  const bigs = (await ents()).filter((e) => e.mls === 'Big');
  ok(bigs.length === 2 && bigs.every((e) => e.st.asz === 8), 'both multileaders of Big are redrawn with arrow size 8', JSON.stringify(bigs.map((e) => e.st)));
  ok((await undoSteps()) === steps + 1, 'one undo step for the style change');
  await ev(() => window.cadcraft.doc.undo()); await T(150);
  ok((await ents()).filter((e) => e.mls === 'Big').every((e) => e.st.asz === 5), 'undo: both back to 5');
  await ev(() => window.cadcraft.doc.redo()); await T(150);

  console.log('\n== 8. a hand-set size is an override');
  await sel([big.id]); await T(250);
  await page.fill('[data-props] [data-pg-id="masz"] input', '3'); await page.press('[data-props] [data-pg-id="masz"] input', 'Enter'); await T(250);
  const own = (await ents()).find((e) => e.id === big.id);
  ok(own.st.asz === 3 && Array.isArray(own.ov) && own.ov.includes('st.asz'), 'the size typed in the panel is kept as this multileader\'s own', JSON.stringify([own.st, own.ov]));
  await typeCmd('MLS'); await T(400);
  await page.click('[data-mls-name="Big"]'); await page.click('[data-mls-act="modify"]'); await T(250);
  await page.fill('#cc-mls-f-asz', '9'); await page.click('[data-mls-form-ok]'); await T(250);
  await page.click('[data-mls-close]'); await T(250);
  const after = await ents();
  ok(after.find((e) => e.id === big.id).st.asz === 3 && after.filter((e) => e.mls === 'Big' && e.id !== big.id).every((e) => e.st.asz === 9), 'a style change leaves the override alone and moves the others', JSON.stringify(after.map((e) => [e.mls, e.st.asz])));
  await typeCmd('MLS'); await T(400);
  await page.click('[data-mls-name="Big"]'); await page.click('[data-mls-act="delete"]'); await T(150);
  ok(/multileaders use that style|current one/.test(await page.textContent('[data-mls-note]')) && (await ev(() => window.cadcraft.doc.meta.mleaderStyles.list.Big)) !== undefined, 'Delete of a style in use is refused in words', await page.textContent('[data-mls-note]'));
  await page.click('[data-mls-close]'); await T(250);

  console.log('\n== 9. files: DWG and DXF');
  const dwg2 = await roundTrip('DWG');
  ok(dwg2.meta && dwg2.meta.list.Big && dwg2.meta.cur === 'Big', 'DWG: the styles and the current style come back', JSON.stringify(dwg2.meta));
  ok(dwg2.ml.filter((m) => m.mls === 'Big').length === 2 && dwg2.ml.find((m) => m.s === 'IN BIG').asz === 3 && dwg2.ml.find((m) => m.s === 'SECOND BIG').asz === 9, 'DWG: each multileader keeps its style and its sizes', JSON.stringify(dwg2.ml));
  const dxf2 = await roundTrip('DXF');
  ok(dxf2.meta && dxf2.meta.list.Big && dxf2.meta.cur === 'Big', 'DXF: the styles and the current style come back (multileaders are written as what they draw)', JSON.stringify(dxf2.meta));

  console.log('\n== 10. an old drawing is unchanged');
  await ev(() => { const c = window.cadcraft; const d = c.doc; for (const e of [...d.everyEntity()]) if (e.type === 'mleader' && e.id !== window.__oldId) {} });
  const oldNow = (await ents()).find((e) => e.s === 'OLD NOTE');
  ok(JSON.stringify(oldNow.st) === JSON.stringify(oldE.st) && oldNow.h === oldE.h && !oldNow.mls, 'the old multileader still has exactly its own sizes after all the style work', JSON.stringify(oldNow));
  await sel([]); await page.mouse.move(5, 5); await T(200);
  // the same drawing, no styles: the old drawing alone draws the same picture
  const oldOnly = await ev(async () => {
    const D = await import('/assets/apps/cadcraft/dev/doc.js'), L = await import('/assets/apps/cadcraft/dev/leader.js');
    const e = [...window.cadcraft.doc.everyEntity()].find((x) => x.s === 'OLD NOTE');
    const d = new D.Doc(); let id; d.change('t', () => { id = d.add({ ...e, id: undefined }).id; });
    return [JSON.stringify(L.leaderGeometry(e)), JSON.stringify(L.leaderGeometry(d.get(id)))];
  });
  ok(oldOnly[0] === oldOnly[1], 'its drawn parts are the same in a drawing that has no styles');
  await ev(() => { const d = window.cadcraft.doc; d.change('t', () => { for (const e of [...d.everyEntity()]) if (e.type === 'mleader' && e.s !== 'OLD NOTE') d.remove(e.id); }); });
  await ev(() => { window.cadcraft.host.setSelection(new Set()); }); await page.mouse.move(5, 5); await T(300);
  const pictureAfter = await canvasPicture();
  await shot('05b-old-after');
  ok(pictureAfter === pictureBefore, 'the old drawing\'s picture is byte for byte the one taken before any style existed (' + pictureAfter.length + ' bytes base64)');
  ok(pictureBefore.length > 100, 'the picture of the old drawing was taken (' + pictureBefore.length + ' bytes base64)');

  console.log('\n== 11. Content from a drawing lists multileader styles and brings one in');
  const step11 = async () => {
    const bytes = await ev(async () => { const S = await import('/assets/apps/cadcraft/dev/dwg-save.js'); return Array.from(S.saveDwg(window.cadcraft.doc, { version: '2018' }).bytes); });
    console.log('  dwg bytes ' + bytes.length);
    await ev(() => { const d = window.cadcraft.doc; d.change('t', () => { for (const e of [...d.everyEntity()]) if (e.type === 'mleader') d.remove(e.id); d.setMeta({ mleaderStyles: undefined }); }); });
    await ev(() => { delete window.showOpenFilePicker; });   // the plain file input, a chooser the test can answer (Chrome's own picker never raises one)
    const dlg = page.locator('dialog[data-content]');
    await typeCmd('CONTENT'); await T(500);
    console.log('  content dialog visible: ' + await dlg.isVisible());
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 15000 }), dlg.locator('[data-content-choose]').click({ timeout: 10000 })]);
    await chooser.setFiles({ name: 'styles.dwg', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
    const mrow = dlg.locator('[data-content-kind="mleaderStyles"] li[data-content-row="Big"]');
    await mrow.waitFor({ timeout: 30000 });
    ok(true, 'the Content dialog has a Multileader styles section listing Big from the other drawing');
    await mrow.locator('input').check({ timeout: 10000 });
    await dlg.locator('[data-content-bring]').click({ timeout: 10000 }); await T(300);
    const got = await ev(() => window.cadcraft.doc.meta.mleaderStyles);
    ok(!!got?.list?.Big && got.list.Big.h === 5, 'Bring in adds the ticked style to this drawing', JSON.stringify(got));
    ok((await mrow.textContent()).includes('here'), 'the row now says it is here');
    await dlg.locator('[data-content-close]').click({ timeout: 10000 }); await T(200);
    await typeCmd('U'); await T(200);
    ok(!(await ev(() => window.cadcraft.doc.meta.mleaderStyles))?.list?.Big, 'one Undo takes it out again');
  };
  await Promise.race([step11(), new Promise((_, rej) => setTimeout(() => rej(new Error('step 11 took over 120 s')), 120000))]);
  await shot('06-end');
} catch (e) {
  fail++; console.log('  FAIL script error — ' + (e.stack || e));
  try { await shot('error'); } catch {}
}
ok(problems.length === 0, 'no console errors or page errors', problems.slice(0, 3).join(' | '));
await browser.close();
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
