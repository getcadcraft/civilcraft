/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-issue-package.mjs: the issue package (MW.888) in the real lab page. Part of browser-revisions.mjs:
 *   tools/gpu-remote/run.sh --session mw888 --lab -- tools/bimcraft-test/browser-revisions.mjs --package
 * Two sheets, issue A with "Build the issue package", a wall moved / a door deleted / a window added, issue B, the package of
 * A built again, an issue without sheets, an issue whose model was not kept, and the model of A opened again.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export async function packagePart({ page, ok, BASE, shot }) {
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bim-pkg-'));
  const T = (ms) => page.waitForTimeout(ms);
  const noOffer = () => page.evaluate(() => document.querySelector('.nh-offer [data-k="no"]')?.click());
  await page.context().addCookies([{ name: 'cc_lang', value: 'en', domain: 'getcadcraft.com', path: '/', secure: true, sameSite: 'Lax' }]);   // the checks read English words
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 90000 });
  await T(3000);
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Package house'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])');
  await T(1500); await noOffer();
  const info = await page.evaluate(async () => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), V = await import('/assets/apps/bimcraft/dev/views-model.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
    const A = window.bimcraftRes.api, L = OPS.snapshotModel(A.ed()).levels[0];
    await A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [0, 4000], b: [6000, 4000] }, { a: [0, 8000], b: [6000, 8000] }], typeKey: 'ext-2x6', height: 2700 }), { label: 'Walls' });
    const walls = OPS.snapshotModel(A.ed()).walls, at = (y) => walls.find((w) => Math.abs(w.a[1] - y) < 1).guid;
    const g = { a: at(0), b: at(4000), c: at(8000) };
    await A.commit(OPS.placeOpening({ wall: g.a, typeKey: 'door-single', offset: 1000, face: 'left' }), { label: 'Door' });
    for (const s of V.readSheets(new ModelWriter(A.ed().W, A.ed().api, A.ed().mid))) await A.commit(V.deleteSheet(s.id), { label: 'Sheet' });
    await A.commit(V.saveSheet({ number: 'A-101', title: 'Plan', paper: 'a3', views: [{ kind: 'plan', ref: L.guid, x: 200, y: 150, ratio: 100 }] }), { label: 'Sheet' });
    await A.commit(V.saveSheet({ number: 'A-201', title: 'North elevation', paper: 'a3', views: [{ kind: 'elevation', ref: 'north', x: 200, y: 150, ratio: 100 }] }), { label: 'Sheet' });
    return { walls: g };
  });
  await T(2000);
  info.sheets = await page.evaluate(async () => { const V = await import('/assets/apps/bimcraft/dev/views-model.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'); const e = window.bimcraftRes.api.ed(); return V.readSheets(new ModelWriter(e.W, e.api, e.mid)).length; });
  ok(info.sheets === 2, 'a sample model: three walls, a door, two sheets', JSON.stringify(info));
  await T(2000);

  await page.evaluate(() => { const d = document.querySelector('[data-qto-details]'); d.open = false; d.open = true; });
  await page.waitForSelector('[data-qto-table]', { timeout: 30000 }).catch(() => {});
  const panel = () => page.evaluate(() => { const t = document.querySelector('[data-qto-table]'); return t ? [...t.querySelectorAll('tbody tr, tfoot tr')].map((r) => [...r.children].map((c) => c.textContent.trim())) : null; });
  const qtoA = await panel();
  ok(qtoA && qtoA.length >= 3, 'the Quantity totals panel shows totals', qtoA);

  const openIssues = async () => { await page.evaluate(() => { const d = document.querySelector('[data-issues-details]'); d.open = true; d.scrollIntoView({ block: 'start' }); }); await page.waitForSelector('[data-il]'); };
  const unz = async (file) => {
    const b64 = fs.readFileSync(file).toString('base64');
    const list = await page.evaluate(async (b64) => {
      const { unzip } = await import('/assets/apps/bimcraft/dev/bcf.js');
      const m = await unzip(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      const entries = m instanceof Map ? [...m] : Object.entries(m);
      return entries.map(([n, d]) => { let s = ''; const u = d.data || d; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return [d.name || n, btoa(s)]; });
    }, b64);
    return new Map(list.map(([n, d]) => [n, Buffer.from(d, 'base64')]));
  };
  const download = async (click, name) => {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), click()]);
    const f = path.join(TMP, name); await dl.saveAs(f);
    return { name: dl.suggestedFilename(), files: await unz(f) };
  };
  const record = async (code, { pack = true, to = 'Council' } = {}) => {
    await openIssues();
    if (!(await page.$('[data-il-form]'))) await page.click('[data-il-issue]');
    await page.waitForSelector('[data-il-form]');
    await page.fill('[data-il-code]', code); await page.fill('[data-il-name]', to);
    const state = await page.evaluate((pack) => {
      const s = document.querySelector('[data-il-snapshot]'); if (s?.checked) s.click();
      const p = document.querySelector('[data-il-pack]'); const was = p?.checked; if (p && p.checked !== pack) p.click();
      return { was, note: document.querySelector('[data-il-pack-note]')?.textContent || '', disabled: document.querySelector('[data-il-issue-go]').disabled };
    }, pack);
    return state;
  };
  const text = (files, n) => (files.get(n) || Buffer.alloc(0)).toString('utf8');
  const lines = (files, n) => text(files, n).replace(/^﻿/, '').trim().split('\r\n');
  const SEVEN = '00-cover.txt,01-model.ifc,02-sheets.pdf,03-elements.csv,04-quantities.csv,05-changes.csv,05-changes.txt';

  console.log('== issue A with the package');
  const formA = await record('A');
  ok(formA.was === false && /kept inside this file/.test(formA.note) && !formA.disabled, 'the tick is off by default and says how the file grows', formA);
  await page.locator('[data-il-pack]').scrollIntoViewIfNeeded(); await shot('pkg-0-form');
  const before = await page.evaluate(() => window.bimcraftRes.api.ed().save().length);
  const A = await download(() => page.click('[data-il-issue-go]'), 'a.zip');
  ok(/-issue-A-package\.zip$/.test(A.name) && [...A.files.keys()].join() === SEVEN, 'a zip with the seven files: ' + A.name, [...A.files.keys()]);
  await T(1500);
  const after = await page.evaluate(() => window.bimcraftRes.api.ed().save().length);
  console.log('   model file ' + before + ' B before, ' + after + ' B after issue A with its kept copy (+' + Math.round(100 * (after - before) / before) + ' %)');
  const pdf = text(A.files, '02-sheets.pdf');
  ok(pdf.startsWith('%PDF') && (pdf.match(/\/Type \/Page\b(?!s)/g) || []).length === 2, 'the PDF has two pages', (pdf.match(/\/Type \/Page\b(?!s)/g) || []).length);
  const nEls = await page.evaluate(() => window.bimcraftModels.list().find((m) => m.active).elements);
  ok(lines(A.files, '03-elements.csv').length - 1 === nEls, 'the element list has as many rows as the model has elements: ' + nEls, lines(A.files, '03-elements.csv'));
  const q = lines(A.files, '04-quantities.csv');
  const num = (s) => (s === '' || Number.isNaN(Number(s)) ? s.replace(/^Ifc(?=[A-Z])/, '') : String(Number(Number(s).toFixed(4))));
  const csvRows = q.slice(1).map((r) => r.split(',').map(num));
  ok(qtoA && csvRows.length === qtoA.length && csvRows.every((r, i) => qtoA[i].every((c, k) => r.includes(c) || (c === 'Total' && r[0] === 'Total'))), '04-quantities.csv holds the numbers of the Quantity totals panel', { csvRows, qtoA });
  ok(text(A.files, '05-changes.txt') === 'There is no issue before this one.\n', 'the first issue says there is none before', text(A.files, '05-changes.txt'));
  ok(/Revision: A/.test(text(A.files, '00-cover.txt')) && /To: Council/.test(text(A.files, '00-cover.txt')) && text(A.files, '00-cover.txt').includes('Elements: ' + nEls), 'the cover: revision, to whom, counts', text(A.files, '00-cover.txt'));
  ok(!text(A.files, '01-model.ifc').match(/ccissuemodel:[A-Za-z0-9+/]/), 'the model in the package holds no kept copy');
  console.log('   status: ' + await page.textContent('[data-status]'));
  await shot('pkg-1-issue-a');

  console.log('== a wall moved, the door deleted, a window added; issue B');
  await page.evaluate(async (g) => {
    const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'), MOD = await import('/assets/apps/bimcraft/dev/model-modify.js');
    const A = window.bimcraftRes.api;
    await A.commit(OPS.removeOpenings([OPS.snapshotModel(A.ed()).openings[0].guid]), { label: 'Delete door' });
    await A.commit(OPS.placeOpening({ wall: g.b, typeKey: 'win-casement', offset: 2000, face: 'left' }), { label: 'Window' });
    await A.commit(MOD.moveElements([{ guid: g.c, dx: 0, dy: 500 }]), { label: 'Move' });
  }, info.walls);
  await T(2500);
  await record('B');
  const B = await download(() => page.click('[data-il-issue-go]'), 'b.zip');
  const ch = lines(B.files, '05-changes.csv').slice(1).map((r) => r.split(','));
  const of = (k) => ch.filter((r) => r[0] === k);
  ok(of('Added').length === 1 && /window/i.test(of('Added')[0][2]) && of('Removed').length === 1 && /door/i.test(of('Removed')[0][2]) && of('Moved').length === 1 && of('Moved')[0][1] === info.walls.c, '05-changes.csv: the window added, the door removed, the wall moved', ch);
  ok(of('Changed').concat(of('Shape changed')).every((r) => [info.walls.a, info.walls.b].includes(r[1])), 'the other rows are only the two walls whose openings changed', ch);
  const said = text(B.files, '05-changes.txt');
  ok(/added/i.test(said) && /removed/i.test(said) && /moved/i.test(said), 'the text file says it in words', said);

  console.log('== build A again from its row');
  await openIssues();
  const again = await download(() => page.locator('[data-il-issue-row]').first().locator('[data-il-pack-build]').click(), 'a2.zip');
  const same = (n) => !!A.files.get(n) && !!again.files.get(n) && A.files.get(n).equals(again.files.get(n));
  ok([...again.files.keys()].join() === SEVEN, 'seven files again', [...again.files.keys()]);
  ok(same('01-model.ifc') && same('03-elements.csv') && same('04-quantities.csv') && same('02-sheets.pdf'), 'the same model, elements, quantities and sheets as the first time', ['01-model.ifc', '02-sheets.pdf', '03-elements.csv', '04-quantities.csv'].map((n) => [n, same(n)]));

  await page.locator('[data-il-issues]').scrollIntoViewIfNeeded(); await shot('pkg-1b-rows');
  console.log('== an issue without sheets, and one whose model was not kept');
  await record('C', { pack: false });
  await page.click('[data-il-issue-go]');
  await page.waitForFunction(() => document.querySelectorAll('[data-il-issue-row]').length === 3, null, { timeout: 60000 });
  await openIssues();
  await page.locator('[data-il-issue-row]').nth(2).locator('[data-il-pack-build]').click();
  await T(1500);
  ok(/was not kept with issue C/.test(await page.textContent('[data-il-msg="error"]').catch(() => '')), 'an issue recorded without the tick says its package cannot be built again');
  await page.evaluate(async () => {
    const V = await import('/assets/apps/bimcraft/dev/views-model.js'), { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js');
    const A = window.bimcraftRes.api;
    for (const s of V.readSheets(new ModelWriter(A.ed().W, A.ed().api, A.ed().mid))) await A.commit(V.deleteSheet(s.id), { label: 'Sheet' });
  });
  await T(2000);
  const formD = await record('D');
  ok(!formD.disabled, 'with no sheets the issue can still be recorded with the package', formD);
  const D = await download(() => page.click('[data-il-issue-go]'), 'd.zip');
  ok([...D.files.keys()].join() === SEVEN.replace(',02-sheets.pdf', '') && /has no sheets/.test(text(D.files, '00-cover.txt')), 'no sheets: the package has no 02 and the cover says so', [...D.files.keys()]);
  ok(/model of issue C was not kept/.test(text(D.files, '05-changes.txt')), 'the changes say the model of C was not kept', text(D.files, '05-changes.txt'));
  await shot('pkg-2-rows');

  console.log('== the model of issue A opens in BimCraft');
  const ifc = path.join(TMP, '01-model.ifc'); fs.writeFileSync(ifc, A.files.get('01-model.ifc'));
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load', timeout: 90000 });
  await T(3000); await noOffer();
  await page.setInputFiles('[data-file]', ifc);
  await page.waitForFunction(() => window.bimcraftModels?.list()?.[0]?.elements > 0, null, { timeout: 90000 });
  await T(1500);
  const opened = await page.evaluate(() => window.bimcraftModels.list()[0].elements);
  const src = A.files.get('01-model.ifc').toString('latin1'), count = (re) => (src.match(re) || []).length;
  ok(opened === nEls && count(/=IFCDOOR\(/g) === 1 && count(/=IFCWINDOW\(/g) === 0, '01-model.ifc opens: the model as issued at A (' + nEls + ' elements, the door, no window)', JSON.stringify({ opened, nEls }));
  await shot('pkg-3-model-a');
  fs.rmSync(TMP, { recursive: true, force: true });
}
