/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-issues-fields.mjs: MW.235 in the real page (/lab/bimcraft): the part of browser-issues.mjs for issue fields, several views,
 * BCF 2.1 and 3.0, Make issues from Check against IDS and from a clash result. Called by browser-issues.mjs (--fields runs it alone).
 */
import fs from 'node:fs';
import path from 'node:path';
import { clashSmallIfc } from './make-clash-small.mjs';

const IDS = `<?xml version="1.0" encoding="UTF-8"?>
<ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema">
 <ids:info><ids:title>Client rules</ids:title></ids:info>
 <ids:specifications>
  <ids:specification name="Walls have a fire rating" ifcVersion="IFC4"><ids:applicability minOccurs="1" maxOccurs="unbounded"><ids:entity><ids:name><ids:simpleValue>IFCWALL</ids:simpleValue></ids:name></ids:entity></ids:applicability>
   <ids:requirements><ids:property dataType="IFCLABEL"><ids:propertySet><ids:simpleValue>Pset_WallCommon</ids:simpleValue></ids:propertySet><ids:baseName><ids:simpleValue>FireRating</ids:simpleValue></ids:baseName></ids:property></ids:requirements></ids:specification>
  <ids:specification name="Walls are named Core" ifcVersion="IFC4"><ids:applicability minOccurs="1" maxOccurs="unbounded"><ids:entity><ids:name><ids:simpleValue>IFCWALL</ids:simpleValue></ids:name></ids:entity></ids:applicability>
   <ids:requirements><ids:attribute><ids:name><ids:simpleValue>Name</ids:simpleValue></ids:name><ids:value><ids:simpleValue>Core</ids:simpleValue></ids:value></ids:attribute></ids:requirements></ids:specification>
  <ids:specification name="Walls have a name" ifcVersion="IFC4"><ids:applicability minOccurs="1" maxOccurs="unbounded"><ids:entity><ids:name><ids:simpleValue>IFCWALL</ids:simpleValue></ids:name></ids:entity></ids:applicability>
   <ids:requirements><ids:attribute><ids:name><ids:simpleValue>Name</ids:simpleValue></ids:name></ids:attribute></ids:requirements></ids:specification>
 </ids:specifications>
</ids:ids>`;

export async function fieldsPart({ page, ok, TMP, BASE, REPO, shot, noOffer }) {
  // the floating "What can I do here?" bubble is a draggable helper that can sit over a button: these clicks go straight to the button
  const press = (sel) => page.evaluate((q) => document.querySelector(q).click(), sel);
  const list = () => page.evaluate(() => window.bimcraftIssues.list());
  const unzipped = async (file) => page.evaluate(async (b64) => { const B = await import('/assets/apps/bimcraft/dev/bcf.js'); const files = await B.unzip(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))); const dec = new TextDecoder(); return Object.fromEntries([...files].filter(([n]) => !/\.(png|jpg)$/.test(n)).map(([n, d]) => [n, dec.decode(d)])); }, fs.readFileSync(file).toString('base64'));
  const selected = () => page.evaluate(() => [...(window.bimcraftRes.api.host.viewer()?.selection || [])].length);
  const camera = () => page.evaluate(() => window.bimcraftRes.api.host.viewer().camera.position.toArray().map((v) => Math.round(v * 100) / 100).join());
  const noRecover = () => page.evaluate(() => document.querySelector('dialog[data-autosave-dialog][open]')?.close());   // work from the run before, offered back
  const house = async () => {
    await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
    await page.click('[data-empty] [data-new]');
    await page.waitForSelector('dialog.bc-new');
    await page.fill('[data-new-name]', 'Issue house'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm');
    await page.click('[data-new-ok]');
    await page.waitForSelector('[data-plan-wrap]:not([hidden])');
    await page.waitForTimeout(1200); await noOffer(); await noRecover();
    await page.evaluate(async () => { const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'); const A = window.bimcraftRes.api; const L = OPS.snapshotModel(A.ed()).levels[0]; A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [0, 0], b: [6000, 0] }, { a: [6000, 0], b: [6000, 4000] }, { a: [6000, 4000], b: [0, 4000] }], typeKey: 'ext-2x6', height: 2700 }), { label: 'Walls' }); });
    await page.waitForTimeout(1500);
  };
  const tab = async () => { await noRecover(); await page.evaluate(() => document.querySelector('[data-rtab="issues"]').click()); await page.waitForSelector('[data-bcf-new]'); };
  const view = async (name) => { await page.evaluate((n) => document.querySelector('[data-view="' + n + '"]')?.click(), name); await page.waitForTimeout(500); };
  const save = async (version, name) => { await page.selectOption('[data-bcf-version]', version); const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-bcf-save]')]); const f = path.join(TMP, name); await dl.saveAs(f); return f; };

  console.log('== MW.235 1: write an issue, assign it, a past due date, two labels');
  await house();
  await tab();
  await view('iso');
  await page.click('[data-bcf-new]');
  await page.fill('[data-bcf-form] [data-bcf-f-title]', 'North wall too low');
  await page.fill('[data-bcf-form] [data-bcf-f-comment]', 'Raise it');
  await page.fill('[data-bcf-form] [data-bcf-f-author]', 'Ann');
  await page.click('[data-bcf-form] button[type="submit"]');
  const g1 = (await list())[0].guid;
  await page.click('[data-issue-edit="' + g1 + '"]');
  const form = '[data-bcf-edit-form] ';
  await page.fill(form + '[data-bcf-f-assigned]', 'Carl');
  await page.fill(form + '[data-bcf-f-due]', '2026-01-15');
  await page.selectOption(form + '[data-bcf-f-priority]', 'High');
  await page.fill(form + '[data-bcf-f-label]', 'Fire'); await page.press(form + '[data-bcf-f-label]', 'Enter');
  await page.fill(form + '[data-bcf-f-label]', 'Level 1'); await page.click(form + '[data-bcf-label-add]');
  await page.click(form + '[data-bcf-edit-save]');
  let it = (await list())[0];
  ok(it.assignedTo === 'Carl' && it.due === '2026-01-15' && it.labels.join() === 'Fire,Level 1' && it.priority === 'High' && !!it.modified && !!it.modifiedAuthor, 'assigned to Carl, due 2026-01-15, High, labels Fire and Level 1; modified date and author set', it);
  ok(!!(await page.$('[data-issue-late]')) && (await page.textContent('[data-issue-late]')) === 'Late' && /For Carl/.test(await page.textContent('[data-issue="' + g1 + '"]')), 'the list marks it Late and says whose it is');
  await page.click('[data-bcf-new]');
  await page.fill('[data-bcf-form] [data-bcf-f-title]', 'Second issue');
  await page.click('[data-bcf-form] button[type="submit"]');
  await page.selectOption('[data-bcf-filter="label"]', 'Fire');
  ok((await page.$$('[data-issue]')).length === 1 && /Showing 1 of 2/.test(await page.textContent('[data-bcf-filtered]')), 'filtering by the label Fire leaves the one issue');
  await page.selectOption('[data-bcf-filter="label"]', '');
  await page.selectOption('[data-bcf-filter="sort"]', 'due');
  const order = await page.$$eval('[data-issue-title]', (b) => b.map((x) => x.textContent));
  await page.selectOption('[data-bcf-filter="sort"]', 'title');
  const order2 = await page.$$eval('[data-issue-title]', (b) => b.map((x) => x.textContent));
  ok(order[0] === 'North wall too low' && order2[0] === 'North wall too low' && order2[1] === 'Second issue', 'sorted by due date (no date last) and by title', [order, order2]);
  await page.selectOption('[data-bcf-filter="due"]', 'late');
  ok((await page.$$('[data-issue]')).length === 1, 'filter Late');
  await page.selectOption('[data-bcf-filter="due"]', ''); await page.selectOption('[data-bcf-filter="person"]', 'Carl');
  ok((await page.$$('[data-issue]')).length === 1, 'filter by person');
  await page.selectOption('[data-bcf-filter="person"]', ''); await page.selectOption('[data-bcf-filter="sort"]', '');
  await page.evaluate(() => { document.querySelectorAll('[data-issue] > button.bc-forget')[1].click(); });
  await shot('f-1-fields');

  console.log('== MW.235 2: two more views, step through them, BCF 3.0 and 2.1 and back');
  await page.click('[data-issue-edit="' + g1 + '"]');
  await view('front'); await page.click('[data-bcf-view-add]');
  await view('top'); await page.click('[data-bcf-view-add]');
  ok((await list())[0].viewpoints === 3 && (await page.$$('[data-bcf-views] li')).length === 3, 'three views');
  await page.click('[data-bcf-edit-close]');
  const cams = [];
  await page.click('[data-issue-show="' + g1 + '"]'); await page.waitForTimeout(300); cams.push(await camera());
  for (let i = 1; i < 3; i++) { await press('[data-view-next]'); await page.waitForTimeout(300); cams.push(await camera()); }
  ok(new Set(cams).size === 3 && /View 3 of 3/.test(await page.textContent('[data-issue-step]')), 'stepping through: three different cameras', cams);
  await press('[data-view-prev]'); await page.waitForTimeout(300);
  ok((await camera()) === cams[1], 'back one step: the second camera again');
  await page.click('[data-issue-edit="' + g1 + '"]');
  await page.click('[data-bcf-view-up="2"]');
  await page.click('[data-bcf-view-show="1"]'); await page.waitForTimeout(300);
  ok((await camera()) === cams[2], 'move view 3 earlier: it is now view 2');
  await page.click('[data-bcf-view-down="1"]');
  await view('left'); await page.click('[data-bcf-view-add]');
  await page.click('[data-bcf-view-remove="3"]');
  ok((await list())[0].viewpoints === 3, 'a fourth view added and deleted');
  await shot('f-2-views');
  const f3 = await save('3.0', 'v30.bcf'), f2 = await save('2.1', 'v21.bcf');
  const x3 = await unzipped(f3), x2 = await unzipped(f2);
  ok(/VersionId="3.0"/.test(x3['bcf.version']) && /VersionId="2.1"/.test(x2['bcf.version']) && /<AssignedTo>Carl<\/AssignedTo>/.test(x3[g1 + '/markup.bcf']) && /<DueDate>2026-01-15T12:00:00Z<\/DueDate>/.test(x2[g1 + '/markup.bcf']) && /<ModifiedAuthor>[^<]+<\/ModifiedAuthor>/.test(x2[g1 + '/markup.bcf']), 'the two files carry their version, the person, the due date and the modified author');
  for (const [file, label] of [[f3, 'BCF 3.0'], [f2, 'BCF 2.1']]) {
    await house(); await tab();
    ok((await list()).length === 0, label + ': an empty project has no issues');
    await page.setInputFiles('[data-bcf-input]', file);
    await page.waitForSelector('[data-issue]');
    const r = (await list())[0];
    ok(r.assignedTo === 'Carl' && r.due === '2026-01-15' && r.labels.join() === 'Fire,Level 1' && r.priority === 'High' && r.viewpoints === 3 && r.title === 'North wall too low', label + ' read back: the fields and three views', r);
  }

  console.log('== MW.235 5: edit a title and a status');
  const before = (await list())[0];
  await page.waitForTimeout(1100);
  await page.evaluate(() => { localStorage.setItem('bimcraft.author', 'Zoe'); });
  await page.click('[data-issue-edit="' + g1 + '"]');
  await page.fill('[data-bcf-edit-form] [data-bcf-f-title]', 'North wall raised');
  await page.selectOption('[data-bcf-edit-form] [data-bcf-f-status]', 'Closed');
  await page.click('[data-bcf-edit-save]');
  const x5 = await unzipped(await save('3.0', 'edit.bcf'));
  const mk = x5[g1 + '/markup.bcf'];
  ok(/<Title>North wall raised<\/Title>/.test(mk) && /TopicStatus="Closed"/.test(mk) && /<ModifiedAuthor>Zoe<\/ModifiedAuthor>/.test(mk) && /<ModifiedDate>([^<]+)</.exec(mk)[1] > before.modified && !(await page.$('[data-issue-late]')), 'the saved file has the new title and status, a newer ModifiedDate and the editor as ModifiedAuthor; a closed issue is not late');
  await page.evaluate(() => { localStorage.removeItem('bimcraft.author'); });

  console.log('== MW.235 3: Check against IDS, Make issues');
  await house(); await tab();
  const idsFile = path.join(TMP, 'client.ids'); fs.writeFileSync(idsFile, IDS);
  await page.evaluate(() => { const d = document.querySelector('[data-ids-details]'); d.open = true; d.scrollIntoView(); });
  await page.waitForSelector('[data-ids-load]');
  await page.setInputFiles('[data-ids-input]', idsFile);
  await page.waitForSelector('[data-ids-make]', { timeout: 30000 });
  await view('iso');
  const camBefore = await camera();
  await page.click('[data-ids-make]');
  await page.waitForTimeout(600);
  let l = await list();
  ok(l.length === 2 && l.map((x) => x.title).sort().join() === 'Walls are named Core,Walls have a fire rating' && l.every((x) => x.selection.length === 3 && x.viewpoints === 1 && /3 of 3 elements fail/.test(x.description)), 'one issue per failing rule (two of three rules), each with the three walls and a view', l);
  ok((await camera()) === camBefore && (await selected()) === 0, 'the view on screen is as it was');
  await page.click('[data-issue-title="' + l[0].guid + '"]');
  await page.waitForTimeout(400);
  ok((await selected()) === 3, 'clicking the issue selects the three failing walls', await selected());
  ok(!!(await page.$('[data-issue] img')), 'the issue has a picture');
  await shot('f-3-ids');
  await page.click('[data-ids-make]');
  await page.waitForTimeout(500);
  l = await list();
  ok(l.length === 2 && /0 new, 0 updated, 2 unchanged/.test(await page.textContent('[data-status]')), 'run again: no duplicates', await page.textContent('[data-status]'));
  await page.click('[data-issue-edit="' + l[0].guid + '"]');
  await page.fill('[data-bcf-edit-form] [data-bcf-f-assigned]', 'Dee');
  await page.click('[data-bcf-edit-save]');
  await page.evaluate(async () => { const OPS = await import('/assets/apps/bimcraft/dev/model-ops.js'); const A = window.bimcraftRes.api; const L = OPS.snapshotModel(A.ed()).levels[0]; A.commit(OPS.drawWalls({ storey: L.guid, segs: [{ a: [0, 4000], b: [0, 0] }], typeKey: 'ext-2x6', height: 2700 }), { label: 'Wall' }); });
  await page.waitForTimeout(2000);
  await page.click('[data-ids-run]'); await page.waitForTimeout(1500);
  await page.click('[data-ids-make]'); await page.waitForTimeout(600);
  l = await list();
  ok(l.length === 2 && l.every((x) => x.selection.length === 4) && l[0].assignedTo === 'Dee', 'a fourth wall: the same two issues now hold four walls and keep the person', l);
  await page.click('[data-bcf-made-undo]');
  l = await list();
  ok(l.length === 2 && l.every((x) => x.selection.length === 3) && l[0].assignedTo === 'Dee', 'Take back: the issues are as before that run', l);

  console.log('== MW.235 4: the same from a saved clash result');
  const SMALL = path.join(TMP, 'clash-small.ifc'); fs.writeFileSync(SMALL, clashSmallIfc());   // two walls crossed by two walls: 4 clashes
  await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'networkidle' });
  await page.setInputFiles('[data-file]', SMALL);
  await page.waitForFunction(() => /^Opened /.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 60000 });
  await noRecover(); await view('iso'); await tab();
  await page.$eval('[data-clash-details]', (d) => { d.open = true; });
  await page.waitForSelector('[data-clash-rules]');
  await page.click('[data-rs-details] > summary');
  await page.click('[data-rs-new]');
  await page.fill('[data-rs-name]', 'Walls'); await page.click('[data-rs-addpair]');
  await page.selectOption('[data-rs-a]', 'cls:IfcWall'); await page.selectOption('[data-rs-b]', 'cls:IfcWall');
  await page.fill('[data-rs-tol]', '0.01'); await page.click('[data-rs-save]');
  await page.click('[data-clash-run]');
  await page.waitForSelector('[data-cr-make]', { timeout: 120000 });
  await page.click('[data-cr-make]'); await page.waitForTimeout(800);
  l = await list();
  ok(l.length === 4 && l.every((x) => /^Clash:/.test(x.title) && x.selection.length === 2 && x.viewpoints === 1), 'four clashes, no groups: four issues with their two elements each', l.map((x) => [x.title, x.selection.length]));
  await page.click('[data-cr-make]'); await page.waitForTimeout(500);
  ok((await list()).length === 4 && /0 new, 0 updated, 4 unchanged/.test(await page.textContent('[data-status]')), 'run again: no duplicates', await page.textContent('[data-status]'));
  await page.click('[data-issue-show="' + l[0].guid + '"]'); await page.waitForTimeout(400);
  ok((await selected()) === 2, 'showing a clash issue selects its two elements', await selected());
  await page.click('[data-issue-edit="' + l[1].guid + '"]');
  await page.fill('[data-bcf-edit-form] [data-bcf-f-assigned]', 'Eve');
  await page.click('[data-bcf-edit-save]');
  await page.click('[data-cr-by="level"]');
  await page.click('[data-cr-make]'); await page.waitForTimeout(800);
  l = await list();
  ok(l.length === 2 && l.filter((x) => /^Clash group:/.test(x.title) && x.selection.length >= 3).length === 1 && l.some((x) => x.assignedTo === 'Eve') && /0 new, 1 updated, 0 unchanged. Removed.*: 2\./.test(await page.textContent('[data-status]')), 'grouped afterwards: one issue takes the group, the two untouched ones go, the assigned one stays', [l.map((x) => x.title), await page.textContent('[data-status]')]);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('[data-cr-bcf]')]);
  ok(/clash groups\.bcf$/.test(dl.suggestedFilename()) && (await list()).length === 2, 'saving the clash groups as BCF adds no twins');
  await page.$eval('[data-ids-details]', (d) => { d.open = false; });
  await shot('f-4-clash');
}
