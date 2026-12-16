// SPDX-License-Identifier: Apache-2.0
// 2026-12-15 lane scn (FX.1295 / FX.1296 / FX.1297) in a real browser: SuperCad Studio's lab page, the real CadCraft, BimCraft, ModelCraft and MarkupCraft panels.
//   FX.1295: walls drawn in the 2D drawing (WALLRECT) -> Links and changes > Walls from the drawing > Make building walls: 4 walls in the Building view, linked; the drawing
//            changes (a wall moved) -> the tab says so -> Update moves the building wall.
//   node tools/super-test/browser-scn-1215.mjs [--only 2909|2912|2910] [--shots <dir>]      (one Chromium at a time: flock /var/lock/cmp-browser.lock)
import fs from 'node:fs'; import path from 'node:path';
import { ROOT, OUT, start, launch } from './serve.mjs';
const arg = n => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : null);
const only = arg('--only'), shots = arg('--shots') || path.join(ROOT, 'tmp/shots/msg1215-scn'); fs.mkdirSync(shots, { recursive: true });
const t0 = Date.now();
const { url: URL0, close } = await start({ langs: [''] });
let pass = 0, fail = 0;
const ok = (c, m, extra) => { if (c) { pass++; console.log('  ok  ', m); } else { fail++; console.log('FAIL', m, extra === undefined ? '' : JSON.stringify(extra).slice(0, 500)); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: +(process.env.W || 1440), height: +(process.env.H || 900) }, acceptDownloads: true });
// 2026-12-15: who asks Markup's Save prompt? every dialog opened in any frame logs its text and the call stack (printed as DLGTRACE)
await ctx.addInitScript(() => { const o = HTMLDialogElement.prototype.showModal; HTMLDialogElement.prototype.showModal = function () { try { Error.stackTraceLimit = 40; console.log('DLGTRACE ' + (this.textContent || '').replace(/\s+/g, ' ').slice(0, 60) + ' || ' + new Error().stack.split('\n').slice(2, 24).map(x => x.trim().replace(/https?:\/\/[^/]+/, '')).join(' < ')); } catch {} return o.apply(this, arguments); }; });
const page = await ctx.newPage();
page.on('console', m => { if (m.text().startsWith('DLGTRACE')) console.log('  ' + m.text().slice(0, 2600)); });
const errors = [];
page.on('pageerror', e => errors.push(String(e.message)));
page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource|bad HTTP response code/.test(m.text())) errors.push(m.text()); });
// the harness serves the payload route under its old name (/lab/supercadcraft-app); the page now asks /lab/supercadstudio-app
await ctx.route('**/lab/supercadstudio-app*', r => r.continue({ url: r.request().url().replace('/lab/supercadstudio-app', '/lab/supercadcraft-app') }));
const shot = async n => { await page.screenshot({ path: path.join(shots, n + '.png') }); };
const give = async file => { await page.setInputFiles('[data-sc-open-input]', file); };
const D = '[data-sclink-dialog]';
// the Links button; at a tablet width the bar keeps it in its More menu, which a person opens first
const openLinks = async () => { if (await page.isVisible('[data-act="links"]')) { await page.click('[data-act="links"]'); return; } await page.click('[data-act="compact-more"]'); await page.click('[data-compact-press=\'[data-act="links"]\']'); };
const g = (c, v) => `${c}\n${v}\n`;
const EMPTY = path.join(OUT, 'scn-empty.dxf');
fs.writeFileSync(EMPTY, g(0, 'SECTION') + g(2, 'HEADER') + g(9, '$INSUNITS') + g(70, 4) + g(0, 'ENDSEC') + g(0, 'SECTION') + g(2, 'ENTITIES') + g(0, 'LINE') + g(8, '0') + g(10, 0) + g(20, 0) + g(30, 0) + g(11, 10) + g(21, 0) + g(31, 0) + g(0, 'ENDSEC') + g(0, 'EOF'));

async function boot() {
  await page.goto(URL0 + (process.env.WS ? (URL0.includes('?') ? '&' : '?') + 'workspace=' + process.env.WS : '')); await page.waitForSelector('[data-sc-ready]'); await page.evaluate(() => window.superWindow.ready);
  await page.evaluate(() => window.superWindow.home.leave()); await page.waitForTimeout(300);
}
const walls2d = () => page.evaluate(() => [...window.cadcraft.doc.model.values()].filter(e => e.type === 'insert' && e.xd?.CADCRAFT_WALL).map(e => ({ id: e.id, d: JSON.parse(e.xd.CADCRAFT_WALL.map(r => r[1]).join('')), x: e.x, y: e.y })));
const bimWalls = () => page.evaluate(async () => {
  const cur = window.bimcraftModels.current(); const WR = await import('/assets/apps/bimcraft/dev/model-write.js'), MW = await import('/assets/apps/bimcraft/dev/model-walls.js');
  const w = new WR.ModelWriter(cur.editor.W, cur.editor.api, cur.editor.mid); return MW.readWalls(w, null).map(x => ({ guid: x.guid, a: x.a, b: x.b, t: x.t, height: x.height, typeKey: x.typeKey }));
});

try {
  await boot();
  if (!only || only === '2909') {
    console.log('FX.1295 / s-2909: building walls from the 2D drawing');
    if (await page.isVisible('.sc-wstab[data-ws="build"]')) await page.click('.sc-wstab[data-ws="build"]');
    await give(EMPTY);
    // the opened drawing lands on the Building tab; a person clicks the 2D drawing tab so the CadCraft panel mounts
    await page.evaluate(() => { const sw = window.superWindow; sw.M.showPanel(sw.state, 'cad'); sw.M.setActiveTab(sw.state, 'cad'); sw.render(); });
    await page.waitForFunction(() => document.querySelector('[data-panel="cad"]')?.dataset.mount === 'ready' && window.cadcraft?.doc?.all().length >= 1, null, { timeout: 90000 });
    await page.evaluate(async () => { const e = window.cadcraft.engine; for (const s of ['WALLRECT', '0,0', '5000,4000']) { e.text(s); await new Promise(r => setTimeout(r, 80)); } });
    await page.waitForTimeout(500);
    let w2 = await walls2d();
    ok(w2.length === 4, 'WALLRECT drew four smart walls in the 2D drawing', w2.length);
    await shot('2909-01-drawing');
    await openLinks(); await page.waitForSelector(D + '[open]');
    await page.click(D + ' [data-sclink-tab="planwalls"]');
    ok(await page.isVisible(D + ' [data-scpw-make]'), 'the tab Walls from the drawing has the Make building walls button');
    await page.selectOption(D + ' [data-scpw-mode]', 'all'); await page.selectOption(D + ' [data-scpw-type]', 'ext-2x4');
    // the field is in the project's length unit (as a person sees it): type 2700 mm in that unit
    const lu = await page.evaluate(() => window.superWindow.project.units.length), h2700 = { mm: 2700, m: 2.7, cm: 270, ft: 8.8583, in: 106.3 }[lu] ?? 2700;
    console.log('  (project length unit: ' + lu + ')');
    await page.fill(D + ' [data-scpw-height]', String(h2700));
    await shot('2909-02-tab');
    await page.click(D + ' [data-scpw-make]');
    await page.waitForFunction(() => Object.values(window.superWindow.links.store().all('sc_planwall')).length >= 4, null, { timeout: 120000 }).catch(() => {});
    console.log('  (page says: ' + (await page.evaluate(() => (document.body.innerText.match(/The walls were not made[^\n]*|Made \d[^\n]*|[^\n]*building walls[^\n]*/g) || []).join(' | '))).slice(0, 400) + ')');
    console.log('  (dialog: ' + (await page.$eval(D, n => n.textContent.replace(/\s+/g, ' ')).catch(() => '')).slice(-400) + ')');
    const rows = await page.evaluate(() => Object.values(window.superWindow.links.store().all('sc_planwall')));
    ok(rows.length === 4, 'sc_planwall holds four rows', rows.length);
    const bw = await bimWalls().catch(e => ({ err: String(e) }));
    ok(Array.isArray(bw) && bw.length === 4 && bw.every(x => /^ext-2x4/.test(x.typeKey) && Math.abs(x.height - 2700) < 1), 'the Building view holds four walls of the chosen type and height 2700', bw);
    const lk = await page.evaluate(() => window.superWindow.project.links.filter(l => l.kind === 'plan-wall').map(l => [l.role, l.from.app, l.to.app]));
    ok(lk.length === 4 && lk.every(l => l[0] === 'derives-from' && l[1] === 'bimcraft' && l[2] === 'cadcraft'), 'four plan-wall links: each building wall derives-from its drawing wall', lk);
    const span = bw.length ? [Math.min(...bw.flatMap(x => [x.a[0], x.b[0]])), Math.max(...bw.flatMap(x => [x.a[0], x.b[0]]))] : null;
    ok(span && Math.abs(span[1] - span[0] - 5000) < 5, 'the building walls span the same 5000 mm as the drawing', span);
    await shot('2909-03-made');
    // the same walls again: nothing doubles
    await page.click(D + ' [data-scpw-make]'); await page.waitForTimeout(1500);
    ok((await bimWalls()).length === 4, 'pressing Make again does not double the walls');
    // move one drawing wall (MOVE of the top wall is joined-wall logic: use a plain grip-free move of the drawing's data) and update
    await page.evaluate(async () => { const e = window.cadcraft.engine, d = window.cadcraft.doc; const top = [...d.model.values()].filter(x => x.xd?.CADCRAFT_WALL).sort((a, b) => b.y - a.y)[0]; window.cadcraft.host.setSelection(new Set([top.id])); for (const s of ['MOVE', '0,0', '0,500']) { e.text(s); await new Promise(r => setTimeout(r, 80)); } });
    await page.waitForTimeout(600);
    console.log('  (drawing walls after MOVE: ' + JSON.stringify((await walls2d()).map(w => [w.id, w.x, w.y, w.d && w.d.a, w.d && w.d.b])) + ' rows: ' + JSON.stringify(await page.evaluate(() => Object.values(window.superWindow.links.store().all('sc_planwall')).map(r => [r.key, r.a, r.b]))) + ')');
    console.log('  (compare: ' + JSON.stringify(await page.evaluate(async () => { const r = await window.superWindow.links.planWalls.compare(); return r && { member: r.member, keep: r.plan.keep.length, move: r.plan.move.map(m => [m.row.key, m.item.a, m.item.b]), gone: r.plan.gone.length, fresh: r.plan.fresh.map(i => i.key), rows: window.superWindow.links.planWalls.rows().map(x => [x.cad_member, x.key]) }; })) + ')');
    await page.click(D + ' [data-sclink-tab="massing"]'); await page.click(D + ' [data-sclink-tab="planwalls"]');
    await page.waitForSelector(D + ' [data-scpw-drift]', { timeout: 10000 }).catch(() => {});
    const drift = await page.$eval(D + ' [data-scpw-drift]', n => n.textContent).catch(() => null);
    ok(drift && !/^Since they were made: 0 moved/.test(drift), 'the tab says the drawing moved: ' + drift);
    await page.click(D + ' [data-scpw-update]'); await page.waitForTimeout(2500);
    const bw2 = await bimWalls();
    const ys = bw2.flatMap(x => [x.a[1], x.b[1]]);
    ok(Math.max(...ys) - Math.min(...ys) > 4400 && Math.max(...ys) - Math.min(...ys) < 4600, 'Update moved the building walls to the drawing (4500 mm deep now)', [Math.min(...ys), Math.max(...ys)]);
    await shot('2909-04-updated');
    await page.evaluate(() => document.querySelector('[data-sclink-close]')?.click());
  }

  // ---------------------------------------------------------------- FX.1297 / s-2912: Review in Markup
  if (!only || only === '2912') {
    console.log('FX.1297 / s-2912: the model\'s sheets to Sheets and markup');
    await page.evaluate(() => document.querySelector('[data-res-sheetsopen]')?.click());
    await page.waitForSelector('[data-res-sheets-dlg][open] [data-res-shlist] button', { timeout: 120000 }).catch(() => {});
    const nsheets = await page.$$eval('[data-res-shlist] button', b => b.length);
    ok(nsheets >= 1, 'the Sheets window lists the sheets made from the model: ' + nsheets);
    ok(await page.isVisible('[data-res-sheets-dlg] [data-res-shmarkup]'), 'the Sheets window has the Review in Markup button (beside PDF, CAD set and Sets)');
    await shot('2912-01-sheets-window');
    await page.click('[data-res-sheets-dlg] [data-res-shmarkup]');
    await page.waitForFunction(() => (window.markupcraft?.files?.length || 0) >= 1 && (window.markupcraft?.sheets?.length || 0) >= 1, null, { timeout: 90000 }).catch(() => {});
    const mk = await page.evaluate(() => ({ files: window.markupcraft.files.map(f => f.name), sheets: window.markupcraft.sheets.length }));
    ok(mk.files.length === 1 && mk.sheets === nsheets, 'the set is open in Sheets and markup: one file, ' + nsheets + ' sheets', mk);
    ok(await page.evaluate(() => window.superWindow.project.members.some(m => m.app === 'markupcraft' && /drawing set/.test(m.name))), 'the set is a member of the project');
    await shot('2912-02-in-markup');
    // a markup on sheet 1 (the reviewer's work)
    const key0 = await page.evaluate(async () => { const M = await import('/assets/apps/markupcraft/dev/model.js'); const mc = window.markupcraft, k = mc.sheets[0].page.key; mc.store.change('test markup', tx => tx.add(M.makeMarkup({ type: 'cloud', sheet: k, pts: [[100, 100], [300, 100], [300, 260], [100, 260]], text: 'check this wall', style: {} }))); return k; });
    ok(await page.evaluate(k => window.markupcraft.store.onSheet(k).length >= 1, key0), 'a markup was made on the first sheet');
    // the building changes: one more wall
    await page.evaluate(async () => {
      const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), WR = await import('/assets/apps/bimcraft/dev/model-write.js'), LV = await import('/assets/apps/bimcraft/dev/model-levels.js');
      const ed = window.bimcraftModels.current().editor, lv = LV.readLevels(new WR.ModelWriter(ed.W, ed.api, ed.mid))[0];
      await window.bimcraftApply(OPS.drawWalls({ storey: lv.guid, segs: [{ a: [2500, 0], b: [2500, 4000], typeKey: 'int-2x4' }], typeKey: 'int-2x4', height: 2700 }), 'test wall');
      await window.superWindow.syncQuantities(true);
    });
    await page.waitForTimeout(1500);
    await openLinks(); await page.waitForSelector(D + '[open]');
    await page.click(D + ' [data-sclink-tab="sheets"]');
    ok(await page.$eval(D + ' [data-scsr-state]', n => n.dataset.scsrState).catch(() => '') === 'stale', 'Links and changes > Sheets in Markup says the building changed since the set was sent');
    await shot('2912-03-stale');
    await page.click(D + ' [data-scsr-update]');
    await page.waitForSelector('button[data-key="carry"]', { timeout: 90000 }).catch(() => {});
    const dlgText = await page.evaluate(() => (document.querySelector('button[data-key="carry"]')?.closest('.mc-dlg, dialog, [role=dialog]')?.textContent || document.querySelector('.mc-dlg-body')?.textContent || '').replace(/\s+/g, ' ').slice(0, 200));
    ok(/Slip|carry|markups/i.test(dlgText), 'Markup\'s own slip-sheet asks which markups to carry over: ' + dlgText.slice(0, 90));
    await shot('2912-04-slip-dialog');
    await page.click('button[data-key="carry"]');
    // Markup asks once for the reviewer's name before carrying markups (as it does for a person's first markup): give it
    if (await page.waitForSelector('dialog[open] input', { timeout: 8000 }).then(() => true).catch(() => false)) { await page.fill('dialog[open] input', 'Test Reviewer'); await page.click('dialog[open] button.btn-plot'); }
    await page.waitForFunction(() => window.markupcraft.files.length === 2, null, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const carried = await page.evaluate(() => { const mc = window.markupcraft; const nf = mc.files[1]; const ns = mc.sheets.filter(s => s.file === nf); const k = ns.length ? ns.find(x => x.page.sheetNo === mc.sheets[0].page.sheetNo)?.page.key : null; return { files: mc.files.map(f => f.name), onNew: ns.reduce((a, s) => a + mc.store.onSheet(s.page.key).filter(m => m.type === 'cloud' && m.text === 'check this wall').length, 0) }; });
    ok(carried.files.length === 2 && carried.onNew >= 1, 'the markup was carried onto the new set\'s sheet (and the old set stays open)', carried);
    await shot('2912-05-carried');
    await page.click(D + ' [data-scsr-compare]'); await page.waitForTimeout(3000);
    const cmpSel = await page.evaluate(() => { const o = document.querySelector('[data-set-old]'), n = document.querySelector('[data-set-new]'); return [o?.selectedOptions[0]?.textContent, n?.selectedOptions[0]?.textContent, document.querySelector('.mc-set-cmp')?.open, (document.querySelector('.mc-set-cmp')?.textContent || '').replace(/\s+/g, ' ').slice(-160)]; });
    ok(cmpSel[0] && cmpSel[1] && cmpSel[0] !== cmpSel[1] && cmpSel[2] === true, 'Compare sets in Markup is opened on the old and the new set: ' + JSON.stringify(cmpSel));
    await shot('2912-06-compare');
    await page.evaluate(() => document.querySelector('[data-sclink-close]')?.click());
  }

  // ---------------------------------------------------------------- FX.1296 / s-2910: the whole building in the 3D model view
  if (!only || only === '2910') {
    console.log('FX.1296 / s-2910: the whole building in the 3D model view');
    // a person closes the Links dialog and answers Markup's Save prompt (Cancel) before going to the model view
    await page.evaluate(() => document.querySelector('[data-sclink-close]')?.click());
    if (await page.isVisible('dialog[open] button[data-key="cancel"]').catch(() => false)) await page.click('dialog[open] button[data-key="cancel"]');
    await page.evaluate(() => { const sw = window.superWindow; sw.M.showPanel(sw.state, 'model'); sw.M.setActiveTab(sw.state, 'model'); sw.render(); });
    // leaving Sheets and markup with a marked-up set open makes Markup ask to save its copies: a person answers Cancel
    { const asked = await page.waitForSelector('dialog[open]', { timeout: 6000 }).then(d => d.evaluate(n => /Save marked-up copies/.test(n.textContent))).catch(() => false); ok(!asked, 'opening the model view with a marked-up set open does not ask Markup\'s Save question (Studio collects only the files with changes)'); if (asked) await page.click('dialog[open] button[data-key="cancel"]'); }
    const markupAsks = async () => { if (await page.waitForSelector('dialog[open] button[data-key="cancel"]', { timeout: 6000 }).then(() => true).catch(() => false)) { console.log('  (Markup asked to save its marked-up copies: answered Cancel)'); await page.click('dialog[open] button[data-key="cancel"]'); } };
    const frameOf = async () => { for (const f of page.frames()) { if (await f.evaluate(() => !!(window.modelcraft && window.modelcraft.model && window.modelcraft.buildingRef)).catch(() => false)) return f; } return null; };
    let mf = null; for (let i = 0; i < 120 && !mf; i++) { mf = await frameOf(); if (!mf) await page.waitForTimeout(500); }
    ok(!!mf, 'the 3D model view is up (ModelCraft) and has the reference hook');
    let st = null; for (let i = 0; i < 40; i++) { st = mf ? await mf.evaluate(() => window.modelcraft.buildingRef.state()) : null; if (st && st.shown) break; await page.waitForTimeout(500); }
    ok(st && st.shown && st.triangles >= 48 && st.triangles <= 120, 'the building is shown in the 3D model view as a reference: ' + JSON.stringify(st));
    const box = await mf.evaluate(() => { const g = window.modelcraft.view.scene.getObjectByName('building-reference'); const m = g && g.children[0]; if (!m) return null; m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; return { min: b.min.toArray().map(v => Math.round(v * 100) / 100), max: b.max.toArray().map(v => Math.round(v * 100) / 100), readOnly: g.userData.readOnly === true && m.userData.readOnly === true }; });
    ok(box && box.readOnly && Math.abs((box.max[0] - box.min[0]) - 5.134) < 0.02 && Math.abs((box.max[1] - box.min[1]) - 4.634) < 0.02 && box.max[2] > 2.5 && box.max[2] < 3.2 && box.min[2] > -0.3, 'it is the building (walls 5 m x 4.5 m on their center lines after the 2909 update, plus the 0.133 m wall thickness) about 2.7 m high, Z up, read only: ' + JSON.stringify(box));
    const own = await mf.evaluate(() => ({ faces: window.modelcraft.model.root ? window.modelcraft.model.root.faces.size : -1, saved: JSON.stringify(window.modelcraft.file()).includes('building-reference') }));
    ok(own.faces === 0 && !own.saved, 'the model itself is still empty and the file does not hold the reference', own);
    await shot('2910-01-model-view');
    const before = st.triangles;
    await page.evaluate(async () => {
      const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), WR = await import('/assets/apps/bimcraft/dev/model-write.js'), LV = await import('/assets/apps/bimcraft/dev/model-levels.js');
      const ed = window.bimcraftModels.current().editor, lv = LV.readLevels(new WR.ModelWriter(ed.W, ed.api, ed.mid))[0];
      await window.bimcraftApply(OPS.drawWalls({ storey: lv.guid, segs: [{ a: [1000, 0], b: [1000, 4000], typeKey: 'int-2x4' }], typeKey: 'int-2x4', height: 2700 }), 'test wall 2');
    });
    let after = before; for (let i = 0; i < 20 && after === before; i++) { await page.waitForTimeout(500); after = (await mf.evaluate(() => window.modelcraft.buildingRef.state())).triangles; }
    ok(after > before, 'the reference follows the building: a new wall in the Building view adds triangles (' + before + ' -> ' + after + ')');
    await markupAsks();
    await openLinks(); await page.waitForSelector(D + '[open]'); await page.click(D + ' [data-sclink-tab="model"]');
    ok(await page.isVisible(D + ' [data-scbref-toggle]'), 'Links and changes > In the model has the switch');
    await page.click(D + ' [data-scbref-toggle]'); await page.waitForTimeout(600);
    ok(!(await mf.evaluate(() => window.modelcraft.buildingRef.state())).shown, 'switched off: the building leaves the 3D model view');
    await page.click(D + ' [data-scbref-toggle]'); await page.waitForTimeout(2500);
    ok((await mf.evaluate(() => window.modelcraft.buildingRef.state())).shown, 'switched on again: it is back');
    await page.evaluate(() => document.querySelector('[data-sclink-close]')?.click());
  }
} catch (e) { fail++; console.log('FAIL exception', String(e && e.stack || e).slice(0, 800)); await shot('error').catch(() => {}); }
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close(); await close();
console.log(`\n${pass} passed, ${fail} failed, ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(fail ? 1 : 0);
