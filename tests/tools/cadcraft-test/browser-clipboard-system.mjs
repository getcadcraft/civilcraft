// SPDX-License-Identifier: Apache-2.0
// lane: browser
// gpu-with:
/**
 * browser-clipboard-system.mjs — MW.1206 in the real page (/lab/cadcraft), real Ctrl+C / Ctrl+V, two browser contexts (two profiles: no shared storage).
 *   Lane 1: objects travel on the system clipboard (a line, a circle, a block with an attribute, a dimension, two layers) and arrive as objects in the
 *           second profile; the same profile pastes its own; COPYBASE and PASTEORIG work across; the SVG has one group per layer; a browser that refuses
 *           the custom form still carries them inside the SVG; a copy over the limit keeps its objects at home.
 *   Lane 2: an SVG (as image/svg+xml and as text), DXF text (ENTITIES only, and a full one), three lines of text, PASTESPEC, cells and a PNG as before,
 *           and hostile input (script, outside links, 200,000 paths, <use> loops, a billion-entity DXF, a clip with a self-referring block).
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw1206 --lab --timeout 600 -- tools/cadcraft-test/browser-clipboard-system.mjs
 */
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : 'tmp/shots/mw1206';
fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
const CUSTOM = 'web application/x-cadcraft-clip+json';
const problems = [], outside = [];
const browser = await launch();

async function newCtx(init = '') {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
  await ctx.addCookies(labCookie());
  await ctx.addInitScript(() => { try { for (const [k, v] of [['cadcraft.tour', 'skipped'], ['cc-newhere', 'skipped'], ['cc-tours', 'off'], ['cc-autofocus', 'off'], ['cc-fit', 'never']]) localStorage.setItem(k, v); } catch { /* none */ } });
  if (init) await ctx.addInitScript(init);
  return ctx;
}
async function openTab(ctx) {
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text())) problems.push('console: ' + m.text()); });
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('request', (r) => { const u = r.url(); if (!/^(https:\/\/getcadcraft\.com|data:|blob:|about:)/.test(u)) outside.push(u); });
  await page.goto(BASE + '/lab/cadcraft', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.cadcraft && !!window.cadcraft.commands, null, { timeout: 90000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await page.evaluate(() => { const { host } = window.cadcraft; host.zoomWindow({ x: -20, y: -20 }, { x: 200, y: 140 }); });
  return page;
}
const over = (page, x, y) => page.evaluate(([x, y]) => { const r = document.querySelector('[data-over]').getBoundingClientRect(); const s = window.cadcraft.view.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; }, [x, y]);
async function pointAt(page, x, y) { const p = await over(page, x, y); await page.mouse.move(p.x - 4, p.y - 3); await page.mouse.move(p.x, p.y); await page.waitForTimeout(150); return p; }
const count = (page) => page.evaluate(() => window.cadcraft.doc.all().length);
const running = (page) => page.evaluate(() => window.cadcraft.engine.running || '');
const history = (page) => page.evaluate(() => document.querySelector('[data-history]')?.textContent || '');
const readTypes = (page) => page.evaluate(async () => { try { return (await navigator.clipboard.read()).flatMap((i) => i.types); } catch (e) { return ['!' + e.message]; } });
const readAll = (page) => page.evaluate(async () => {
  const out = {};
  for (const item of await navigator.clipboard.read()) for (const ty of item.types) { const b = await item.getType(ty); out[ty] = ty === 'image/png' ? btoa(String.fromCharCode(...new Uint8Array(await b.arrayBuffer()))) : await b.text(); }
  return out;
});
const writeAll = (page, forms) => page.evaluate(async (forms) => {
  const items = {};
  for (const [ty, v] of Object.entries(forms)) items[ty] = new Blob([ty === 'image/png' ? Uint8Array.from(atob(v), (c) => c.charCodeAt(0)) : v], { type: ty });
  await navigator.clipboard.write([new ClipboardItem(items)]);
}, forms);
/** The clipboard as the second profile sees it: when the browser keeps one clipboard for both, nothing moves; else the forms are carried. */
async function carry(from, to) {
  const forms = await readAll(from);
  await writeAll(to, forms);
  return Object.keys(forms);
}
async function place(page, x, y) {
  await pointAt(page, x, y);
  await page.keyboard.press('Control+v');
  await page.waitForFunction(() => window.cadcraft.engine.expects === 'point', null, { timeout: 12000 }).catch(() => {});   // the paste is following the pointer (a DXF is read first)
  await page.waitForTimeout(300);
  const run = await running(page);
  const hp = await pointAt(page, x, y);
  await page.mouse.click(hp.x, hp.y);
  await page.waitForTimeout(600);
  return run;
}
async function idle(page) {
  for (let i = 0; i < 4 && (await running(page)); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(250); }
  for (const d of await page.locator('dialog[open]').all()) await d.evaluate((el) => el.close()).catch(() => {});
}
async function blank(page) {
  await page.evaluate(() => { const d = window.cadcraft.doc; d.change('clean', () => d.all().forEach((e) => d.remove(e.id))); });
}

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" viewBox="0 0 100 50"><path d="M0 0L100 0L100 50L0 50Z" fill="none" stroke="#000"/><circle cx="50" cy="25" r="10" fill="none" stroke="#000"/></svg>';
const DXF_ENT = '0\nLINE\n8\nWalls\n10\n0\n20\n0\n30\n0\n11\n30\n21\n10\n31\n0\n0\nCIRCLE\n8\nWalls\n10\n10\n20\n10\n30\n0\n40\n5\n';
const DXF_FULL = '0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n1\n0\nLAYER\n2\nDXFLAY\n70\n0\n62\n5\n6\nCONTINUOUS\n0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLINE\n8\nDXFLAY\n10\n0\n20\n0\n30\n0\n11\n30\n21\n10\n31\n0\n0\nENDSEC\n0\nEOF\n';

try {
  // ======================= Lane 1 =======================
  console.log('== 1. objects on the system clipboard, pasted in a second profile');
  const ctxA = await newCtx();
  const A = await openTab(ctxA);
  await A.evaluate(() => { localStorage.removeItem('cadcraft.clipboard'); localStorage.removeItem('cadcraft.sysclip'); });
  await A.evaluate(() => {
    const { doc, host } = window.cadcraft;
    doc.change('setup', () => {
      doc.setLayer('Walls', { color: 1 }); doc.setLayer('Notes', { color: 3 });
      doc.defineBlock({ name: 'TAG', base: { x: 0, y: 0 }, entities: [{ type: 'circle', layer: '0', cx: 0, cy: 0, r: 4 }],
        attdefs: [{ tag: 'DESC', prompt: 'Description', def: 'X', x: 6, y: 0, h: 3, rot: 0, ha: 'left', va: 'baseline', wf: 1, layer: '0', color: null }] });
      const a = doc.add({ type: 'line', layer: 'Walls', x1: 0, y1: 0, x2: 40, y2: 0 });
      const b = doc.add({ type: 'circle', layer: 'Walls', cx: 20, cy: 25, r: 10 });
      const c = doc.add({ type: 'insert', layer: 'Notes', block: 'TAG', x: 60, y: 20, sx: 1, sy: 1, rot: 0, attrs: { DESC: 'ROOM 12' } });
      const d = doc.add({ type: 'dim', layer: 'Notes', kind: 'aligned', p1: { x: 0, y: 0 }, p2: { x: 40, y: 0 }, loc: { x: 20, y: -10 }, rot: 0, text: '' });
      window.__ids = [a.id, b.id, c.id, d.id];
    });
  });
  const ids = await A.evaluate(() => window.__ids);
  const n0A = await count(A);
  await A.evaluate((ids) => { window.cadcraft.host.setSelection(new Set(ids)); }, ids);
  await A.mouse.move(600, 400);
  await A.keyboard.press('Control+c');
  await A.waitForFunction(() => !!window.cadcraft.host.systemCopied, null, { timeout: 20000 }).catch(() => {});
  await A.waitForTimeout(600);
  const sc = await A.evaluate(() => window.cadcraft.host.systemCopied);
  console.log('     copied as: ' + JSON.stringify(sc?.types));
  ok(!!sc && sc.types.includes(CUSTOM), 'Copy wrote the custom form first (' + (sc ? sc.types.join(', ') : 'nothing') + ')');
  ok(!!sc && sc.types.includes('image/svg+xml') && sc.types.includes('image/png'), 'and the SVG and the PNG');
  const forms = await readAll(A);
  ok(/data-layer="Walls"/.test(forms['image/svg+xml'] || '') && /data-layer="Notes"/.test(forms['image/svg+xml'] || ''), 'the SVG has one group per layer');
  ok(/<metadata><cc:clip/.test(forms['image/svg+xml'] || ''), 'the objects ride inside the SVG as metadata');
  ok(!/cc:clip|<metadata/.test(forms['text/plain'] || ''), 'the text form is what it was (no objects in it)', JSON.stringify((forms['text/plain'] || '').slice(0, 60)));
  ok(Object.keys(forms).some((k) => k.includes('cadcraft-clip')) || !sc?.types.includes(CUSTOM), 'the browser lists the custom form on read: ' + Object.keys(forms).join(', '));

  // the second profile
  const ctxB = await newCtx();
  const B = await openTab(ctxB);
  await blank(B);
  const b0 = await count(B);
  const have = await readTypes(B);
  if (!have.includes('image/svg+xml') && !have.some((x) => x.includes('cadcraft'))) console.log('     (clipboard not shared between contexts here: carried: ' + (await carry(A, B)).join(', ') + ')');
  await pointAt(B, 100, 60);
  await B.keyboard.press('Control+v');
  await B.waitForTimeout(1500);
  ok((await running(B)) === 'PASTECLIP' && (await count(B)) === b0, 'second profile: Ctrl+V starts a paste that follows the pointer, nothing placed yet', await running(B) + ' ' + await count(B));
  await B.screenshot({ path: SHOTS + '/1-following.png' });
  const hp = await pointAt(B, 100, 60);
  await B.mouse.click(hp.x, hp.y);
  await B.waitForTimeout(800);
  const got = await B.evaluate(() => {
    const { doc } = window.cadcraft;
    const all = doc.all(); const ins = all.find((e) => e.type === 'insert');
    return { n: all.length, types: all.map((e) => e.type).sort().join(','), attr: ins?.attrs?.DESC, block: ins && doc.blocks.has(ins.block), blockName: ins?.block,
      walls: doc.layers.get('Walls')?.color, notes: doc.layers.get('Notes')?.color, dimBlock: all.find((e) => e.type === 'dim')?.kind };
  });
  ok(got.n === b0 + 4 && got.types === 'circle,dim,insert,line', 'a click places the four objects as objects: ' + got.types);
  ok(got.attr === 'ROOM 12' && got.block, 'the block came with its definition and the attribute value (' + got.attr + ', ' + got.blockName + ')');
  ok(got.walls === 1 && got.notes === 3, 'the layers came with their colors (' + got.walls + ', ' + got.notes + ')');
  ok(got.dimBlock === 'aligned', 'the dimension is still a dimension');
  ok(/system clipboard/i.test(await history(B)), 'the command line says where the copy came from');
  await B.screenshot({ path: SHOTS + '/1-placed.png' });

  console.log('== 2. same profile: its own clipboard; COPYBASE and PASTEORIG across profiles');
  await pointAt(A, 100, 60);
  await A.keyboard.press('Control+v');
  await A.waitForTimeout(1200);
  ok((await running(A)) === 'PASTECLIP', 'profile A: Ctrl+V pastes from its own clipboard');
  ok(!/from the system clipboard/i.test(await history(A)), 'profile A: not announced as from the system clipboard');
  await A.keyboard.press('Escape'); await A.waitForTimeout(300);
  // COPYBASE with a base point, then paste in B in place and following
  await A.evaluate((ids) => { window.cadcraft.host.setSelection(new Set(ids)); }, ids);
  await A.evaluate(() => { window.cadcraft.engine.run('COPYBASE'); });
  await A.waitForTimeout(300);
  const bp = await pointAt(A, 10, 0);
  await A.mouse.click(bp.x, bp.y);
  await A.waitForTimeout(500);
  await A.keyboard.press('Enter'); await A.waitForTimeout(500);
  await A.waitForFunction(() => !!window.cadcraft.host.systemCopied && Date.now() - window.cadcraft.host.systemCopied.at < 8000, null, { timeout: 15000 }).catch(() => {});
  await A.waitForTimeout(500);
  const base = await A.evaluate(() => JSON.parse(localStorage.getItem('cadcraft.clipboard') || 'null')?.base);
  ok(!!base && Math.abs(base.x - 10) < 1 && Math.abs(base.y) < 1, 'COPYBASE kept its base point (' + JSON.stringify(base) + ')');
  await blank(B);
  if (!(await readTypes(B)).includes('image/svg+xml')) await carry(A, B);
  await B.bringToFront();
  await B.keyboard.press('Control+Shift+v');
  await B.waitForTimeout(1500);
  const orig = await B.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'line').map((e) => [e.x1, e.y1, e.x2, e.y2]));
  ok(orig.length === 1 && Math.abs(orig[0][0]) < 1e-6 && Math.abs(orig[0][2] - 40) < 1e-6, 'PASTEORIG in the second profile puts the objects at their own place', JSON.stringify(orig));
  ok(/system clipboard/i.test(await history(B)), 'PASTEORIG says it came from the system clipboard');
  await blank(B);
  await pointAt(B, 90, 70);
  await B.keyboard.press('Control+v'); await B.waitForTimeout(1200);
  const hb = await pointAt(B, 90, 70);
  await B.mouse.click(hb.x, hb.y); await B.waitForTimeout(700);
  const ln = await B.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'line').map((e) => [e.x1, e.y1]));
  ok(ln.length === 1 && Math.abs(ln[0][0] - 80) < 1.5 && Math.abs(ln[0][1] - 70) < 1.5, 'Ctrl+V hangs the copy from the COPYBASE point (line start ' + JSON.stringify(ln[0]) + ', expected near 80,70)');

  console.log('== 4. a browser that refuses the custom form: the objects ride in the SVG');
  const ctxC = await newCtx(`(() => { const o = window.ClipboardItem && ClipboardItem.supports ? ClipboardItem.supports.bind(ClipboardItem) : null; if (window.ClipboardItem) ClipboardItem.supports = (t) => (/^web /.test(t) ? false : o ? o(t) : true); })()`);
  const C = await openTab(ctxC);
  await C.evaluate(() => { const { doc, host } = window.cadcraft; doc.change('s', () => { doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 30, y2: 30 }); doc.add({ type: 'circle', layer: '0', cx: 10, cy: 10, r: 6 }); }); host.setSelection(new Set(doc.all().map((e) => e.id))); });
  await C.mouse.move(600, 400);
  await C.keyboard.press('Control+c');
  await C.waitForFunction(() => !!window.cadcraft.host.systemCopied, null, { timeout: 20000 }).catch(() => {});
  const cTypes = await C.evaluate(() => window.cadcraft.host.systemCopied?.types);
  ok(!!cTypes && !cTypes.includes(CUSTOM) && cTypes.includes('image/svg+xml'), 'the copy went out without the custom form (' + cTypes + ')');
  const ctxD = await newCtx();
  const D = await openTab(ctxD);
  if (!(await readTypes(D)).includes('image/svg+xml')) await carry(C, D);
  const d0 = await count(D);
  await place(D, 60, 60);
  const dTypes = await D.evaluate(() => window.cadcraft.doc.all().map((e) => e.type).sort().join());
  ok((await count(D)) === d0 + 2 && dTypes === 'circle,line', 'the second profile still gets two objects from the SVG metadata', dTypes + ' | ' + (await history(D)).slice(-160) + ' | svg: ' + ((await readAll(D).catch(() => ({})))['image/svg+xml'] || '').slice(0, 420));
  // neither form: only the picture
  const ctxE = await newCtx(`(() => { if (window.ClipboardItem) ClipboardItem.supports = (t) => t === 'image/png' || t === 'text/plain'; })()`);
  const E = await openTab(ctxE);
  await E.evaluate(() => { const { doc, host } = window.cadcraft; doc.change('s', () => { doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 30, y2: 30 }); }); host.setSelection(new Set(doc.all().map((e) => e.id))); });
  await E.mouse.move(600, 400);
  await E.keyboard.press('Control+c');
  await E.waitForFunction(() => !!window.cadcraft.host.systemCopied, null, { timeout: 20000 }).catch(() => {});
  await E.waitForTimeout(500);
  ok(/would not take the objects/i.test(await history(E)), 'when neither form is taken, the command line says the objects could not travel');
  const ctxF = await newCtx();
  const F = await openTab(ctxF);
  if (!(await readTypes(F)).includes('image/png')) await carry(E, F);
  const f0 = await count(F);
  await place(F, 60, 60);
  ok((await count(F)) === f0 + 1 && !/line/.test(await F.evaluate(() => window.cadcraft.doc.all().map((e) => e.type).join())), 'paste is the picture, as today');

  console.log('== 5. a copy over the limit');
  const ctxG = await newCtx();
  const G = await openTab(ctxG);
  await G.evaluate(() => { const { doc, host } = window.cadcraft; doc.change('big', () => { for (let i = 0; i < 26000; i++) doc.add({ type: 'line', layer: '0', x1: i * 0.37, y1: i * 0.11, x2: i * 0.37 + 5.123456, y2: i * 0.11 + 7.654321 }); }); host.setSelection(new Set(doc.all().map((e) => e.id))); });
  await G.mouse.move(600, 400);
  await G.keyboard.press('Control+c');
  await G.waitForFunction(() => !!window.cadcraft.host.systemCopied, null, { timeout: 60000 }).catch(() => {});
  await G.waitForTimeout(800);
  const gTypes = await G.evaluate(() => window.cadcraft.host.systemCopied?.types);
  ok(!!gTypes && !gTypes.includes(CUSTOM) && gTypes.includes('image/png'), 'over 2 MB: the picture and text went out, not the objects (' + gTypes + ')');
  ok(/stay on CadCraft's own clipboard/i.test(await history(G)), 'one line says the objects stayed on CadCraft\'s own clipboard');
  await G.evaluate(() => { const d = window.cadcraft.doc; d.change('clean', () => d.all().forEach((e) => d.remove(e.id))); });
  await G.close();

  // ======================= Lane 2 =======================
  console.log('== 6. a vector drawing from another program');
  const H = await openTab(await newCtx());
  for (const [label, forms] of [['image/svg+xml', { 'image/svg+xml': SVG }], ['plain text starting <svg', { 'text/plain': SVG }]]) {
    await blank(H);
    await writeAll(H, forms);
    await pointAt(H, 60, 60);
    await H.keyboard.press('Control+v');
    await H.locator('dialog[data-svgin]').waitFor({ timeout: 15000 }).catch(() => {});
    const dlg = await H.locator('dialog[data-svgin]').count();
    ok(dlg === 1, label + ': the SVG dialog opens');
    if (label === 'image/svg+xml') await H.screenshot({ path: SHOTS + '/6-svg-dialog.png' });
    await H.locator('dialog[data-svgin] [data-svg="ok"]').click().catch(() => {});
    await H.waitForTimeout(600);
    const hq = await pointAt(H, 60, 60);
    await H.mouse.click(hq.x, hq.y); await H.waitForTimeout(700);
    ok((await count(H)) >= 2, label + ': curves placed at the pointer (' + await count(H) + ' objects)');
  }

  console.log('== 7. DXF text');
  for (const [label, text, lay] of [['ENTITIES only', DXF_ENT, 'Walls'], ['full', DXF_FULL, 'DXFLAY']]) {
    await blank(H);
    await writeAll(H, { 'text/plain': text });
    const run = await place(H, 60, 60);
    const c = await count(H);
    ok(run === 'PASTECLIP' && c >= 1, label + ' DXF: follows the pointer, then placed (' + c + ' objects, ' + run + ')', await history(H).then((h) => h.slice(-200)));
    ok(await H.evaluate((l) => window.cadcraft.doc.layers.has(l), lay), label + ' DXF: layer ' + lay + ' is in the drawing');
  }

  console.log('== 8. plain text');
  await blank(H);
  await writeAll(H, { 'text/plain': 'one\ntwo\nthree' });
  const runT = await place(H, 70, 50);
  const tx = await H.evaluate(() => window.cadcraft.doc.all().filter((e) => e.type === 'text').map((e) => ({ s: e.s, x: e.x, y: e.y, h: e.h })));
  ok(runT === 'PASTECLIP' && tx.length === 1 && tx[0].s === 'one\ntwo\nthree' && Math.abs(tx[0].x - 70) < 1.5, 'three lines: one paragraph text object placed at the pointer', JSON.stringify(tx));
  await H.screenshot({ path: SHOTS + '/8-text.png' });
  await writeAll(H, { 'text/plain': 'single line' });
  await H.click('[data-cmd-input]');
  await H.keyboard.press('Control+v');
  await H.waitForTimeout(500);
  ok((await H.inputValue('[data-cmd-input]')) === 'single line', 'one line with the command line focused still goes into the command line');
  await H.fill('[data-cmd-input]', '');

  console.log('== 9. PASTESPEC');
  await blank(H);
  await H.click('[data-cmd-input]');
  await writeAll(H, { 'text/plain': 'just a\nnote' });
  await H.keyboard.type('PA'); await H.keyboard.press('Enter');
  await H.waitForTimeout(1500);
  ok((await H.locator('dialog[data-pastespec]').count()) === 0 && /one form: Text/i.test(await history(H)), 'one form only: it says which and pastes it');
  await idle(H);
  // several forms: ours + svg + picture
  await idle(H);
  await H.evaluate(() => { const { doc, host } = window.cadcraft; doc.change('s', () => { doc.add({ type: 'line', layer: '0', x1: 0, y1: 0, x2: 30, y2: 30 }); }); host.setSelection(new Set(doc.all().map((e) => e.id))); });
  await H.mouse.move(600, 400);
  await H.keyboard.press('Control+c');
  await H.waitForFunction(() => !!window.cadcraft.host.systemCopied, null, { timeout: 20000 }).catch(() => {});
  await H.waitForTimeout(800);
  await H.evaluate(() => { window.cadcraft.engine.run('PASTESPEC'); });
  await H.locator('dialog[data-pastespec]').waitFor({ timeout: 15000 }).catch(() => {});
  const rows = await H.evaluate(() => [...document.querySelectorAll('dialog[data-pastespec] label')].map((l) => l.textContent.trim()));
  ok(rows.length >= 3 && rows[0] === 'CadCraft objects' && rows.includes('Vector drawing') && rows.includes('Picture'), 'the dialog lists the forms, best first: ' + rows.join(' | '));
  await H.screenshot({ path: SHOTS + '/9-pastespec.png' });
  await H.locator('dialog[data-pastespec] input[data-pastespec="row-svg"]').check().catch(() => {});
  await H.locator('dialog[data-pastespec] [data-pastespec="ok"]').click().catch(() => {});
  await H.locator('dialog[data-svgin]').waitFor({ timeout: 15000 }).catch(() => {});
  ok((await H.locator('dialog[data-svgin]').count()) === 1, 'choosing "Vector drawing" pastes that form (the SVG dialog opens)');
  await H.locator('dialog[data-svgin] [data-svg="cancel"]').click().catch(() => {});
  await H.waitForTimeout(400);
  await idle(H);

  console.log('== 10. cells and a PNG still paste as before');
  await idle(H);
  await blank(H);
  await writeAll(H, { 'text/plain': 'a\tb\nc\td' });
  await pointAt(H, 60, 60);
  const t0 = await count(H);
  await H.keyboard.press('Control+v'); await H.waitForTimeout(1200);
  ok((await count(H)) === t0 && !(await H.evaluate(() => window.cadcraft.doc.all().some((e) => e.type === 'text'))), 'cells are not turned into a text object (the table path or its hint takes them)');
  await H.keyboard.press('Escape'); await H.waitForTimeout(300);
  await H.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 37; c.height = 23; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 37, 23);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  });
  const p0 = await count(H);
  await pointAt(H, 90, 90);
  await H.keyboard.press('Control+v'); await H.waitForTimeout(1500);
  ok((await count(H)) === p0 + 1, 'a foreign PNG still pastes as a picture');

  console.log('== 11. hostile input');
  const base0 = outside.length;
  const hostile = [
    ['SVG with a script, an outside link and use loops', { 'image/svg+xml': '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="10" height="10"><script>window.__pwned=1</script><image xlink:href="https://evil.example/x.png" width="5" height="5"/><defs><g id="a"><use xlink:href="#b"/></g><g id="b"><use xlink:href="#a"/></g></defs><use xlink:href="#a"/><path d="M0 0L9 9"/></svg>' }],
    ['200,000 paths', { 'image/svg+xml': '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100">' + '<path d="M0 0L1 1"/>'.repeat(200000) + '</svg>' }],
    ['a billion-entity DXF', { 'text/plain': '0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n8\n0\n90\n1000000000\n70\n0\n10\n0\n20\n0\n10\n5\n20\n5\n0\nENDSEC\n0\nEOF\n' }],
    ['a clip whose block refers to itself', (() => { const clip = { format: 'cadcraft-clipboard', version: 1, id: 'x', time: Date.now() + 1e6, base: { x: 0, y: 0 }, layers: [], blocks: [{ name: 'LOOP', base: { x: 0, y: 0 }, entities: [{ type: 'insert', block: 'LOOP', x: 0, y: 0, sx: 1, sy: 1, rot: 0, layer: '0' }] }], entities: [{ type: 'insert', block: 'LOOP', x: 0, y: 0, sx: 1, sy: 1, rot: 0, layer: '0' }] }; const j = JSON.stringify(clip); return { 'image/svg+xml': '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><metadata><cc:clip xmlns:cc="urn:cadcraft:clip" format="cadcraft-clipboard" version="1" id="x" time="' + clip.time + '" length="' + j.length + '">' + j + '</cc:clip></metadata><path d="M0 0L9 9"/></svg>' }; })()],
  ];
  for (const [label, forms] of hostile) {
    await idle(H);
    await blank(H);
    await writeAll(H, forms);
    await pointAt(H, 60, 60);
    const n1 = await count(H);
    await H.keyboard.press('Control+v');
    await H.waitForTimeout(3500);
    const alive = await Promise.race([count(H).then(() => true), new Promise((r) => setTimeout(() => r(false), 20000))]);
    const dlgOpen = await H.locator('dialog[data-svgin]').count();
    if (dlgOpen) await H.locator('dialog[data-svgin] [data-svg="cancel"]').click().catch(() => {});
    await H.keyboard.press('Escape'); await H.waitForTimeout(400);
    const pwned = await H.evaluate(() => !!window.__pwned);
    const nAfter = await count(H);
    ok(alive && !pwned && nAfter <= n1 + 2, label + ': refused or cut, page alive, nothing run (' + (dlgOpen ? 'dialog' : 'no dialog') + ', objects ' + nAfter + ')');
  }
  ok(outside.length === base0, 'nothing was fetched from outside (' + outside.slice(base0).join(' ') + ')');

  console.log('\nproblems: ' + (problems.length ? '\n' + problems.join('\n') : 'none'));
  ok(problems.length === 0, 'no console errors');
} catch (e) {
  fail++; console.log('  FAIL test stopped: ' + e.message);
} finally {
  await browser.close();
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
