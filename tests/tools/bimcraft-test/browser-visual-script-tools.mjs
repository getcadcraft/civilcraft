#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-visual-script-tools.mjs: 0.16 MW.910 and MW.969 in /lab/bimcraft, real clicks: a node for every Draw tool in the Visual script add-on.
 * The add-on is not in the app's built-in list, so the lab's list is served with it for this test only (as an account that chose it would get).
 * Add node › Tool…, "col", the columns node's ports; two points wired in, Run, a changed point run again, Undo; result, made, a choice list, a
 * refusal; the graph back after a reload; a file naming a tool that does not exist.
 *   flock -w 1500 /var/lock/cmp-browser.lock tools/gpu-remote/run.sh --session mw910 --lab -- tools/bimcraft-test/browser-visual-script-tools.mjs --shots tmp/mw910
 */
import fs from 'node:fs';
import path from 'node:path';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? process.argv[si + 1] : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); } };
const browser = await launch({ webgl: true });
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
await ctx.route(/\/bimcraft\/dev\/addons\/index\.json/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ addons: ['visual-script'], chosen: true }) }));
// MW.969: the browser's save dialog cannot be answered by a test: this stand-in records what was asked for and written (and whether the click still counted)
await ctx.addInitScript(() => {
  window.__files = [];
  window.showSaveFilePicker = async (o) => {
    const f = { name: o.suggestedName, active: navigator.userActivation.isActive, writes: [] };
    window.__files.push(f);
    return { name: f.name, createWritable: async () => { let blob = null; return { write: async (b) => { blob = b; }, close: async () => { const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); f.writes.push(btoa(s)); } }; } };
  };
});
const page = await ctx.newPage();
page.setDefaultTimeout(45000);
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text() + ' ' + (m.location()?.url || '')); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

const active = () => page.waitForFunction(() => window.ccAddons?.list().find((a) => a.id === 'visual-script')?.state === 'active', null, { timeout: 60000 });
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const newBuilding = async () => {
  await page.click('[data-empty] [data-new]');
  await page.waitForSelector('dialog.bc-new');
  await page.fill('[data-new-name]', 'Nodes'); await page.fill('[data-new-levels]', '2'); await page.fill('[data-new-height]', '3000 mm');
  await page.click('[data-new-ok]');
  await page.waitForSelector('[data-plan-wrap]:not([hidden])'); await settled();
};
const openTab = async () => { await page.click('button[role="tab"][data-addon="visual-script"]'); await page.waitForSelector('.vs-root'); };
const bar = (name) => page.click(`.vs-bar button:text-is("${name}")`);
const node = (type, k = 0) => page.locator(`.vs-node[data-type="${type}"]`).nth(k);
const add = async (value) => { await page.selectOption('.vs-bar select', value); };
/** Drag a node by its title to (x, y) inside the canvas. */
const place = async (loc, x, y) => {
  await page.mouse.move(5, 5);   // a tooltip still open under the pointer would cover the node to drag
  await page.waitForFunction(() => !document.querySelector('.tooltip'));
  const c = await page.locator('.vs-canvas').boundingBox(), h = await loc.locator('.vs-head span').boundingBox();
  await page.mouse.move(h.x + 5, h.y + 5); await page.mouse.down(); await page.mouse.move(c.x + x + 5, c.y + y + 5, { steps: 5 }); await page.mouse.up();
};
const wire = async (from, out, to, inKey) => {
  const a = await from.locator(`[data-out="${out}"]`).boundingBox(), b = await to.locator(`[data-in="${inKey}"]`).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 }); await page.mouse.up();
};
const typeIn = async (loc, port, value) => { const x = loc.locator(`.vs-row.vs-in:has([data-in="${port}"]) input`).first(); await x.fill(String(value)); await x.press('Tab'); };
const run = async () => { await page.click('.vs-run'); await page.waitForFunction(() => { const s = document.querySelector('.vs-status')?.textContent || ''; return !document.querySelector('.vs-run').disabled && /^(Ran|Finished)/.test(s); }); await settled(); await page.waitForTimeout(300); };
const columns = () => page.evaluate(() => { const e = window.bimcraftLive.editor, v = e.api.GetLineIDsWithType(e.mid, e.api.GetTypeCodeFromName('IFCCOLUMN')); return Array.from({ length: v.size() }, (_, k) => e.api.GetLine(e.mid, v.get(k), false).GlobalId.value).sort(); });
const status = () => page.textContent('.vs-status');
const key = async (k) => { await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press(k); await settled(); await page.waitForTimeout(400); };

try {
  await page.goto(BASE + '/lab/bimcraft?space=paper&workspace=standard', { waitUntil: 'load', timeout: 120000 });
  await active();
  ok(true, 'the add-on is on');
  await newBuilding();
  await openTab();
  await bar('Expand');
  await bar('Clear');

  // 1. Add node › Tool…
  await add('@tool');
  await page.fill('.vs-find-q', 'col');
  const listed = await page.$$eval('.vs-find-list button', (b) => b.map((x) => x.dataset.tool));
  ok(listed[0] === 'columns_add', '"col" lists the columns tool first', listed.slice(0, 5));
  await shot('01-find');
  await page.press('.vs-find-q', 'Enter');
  const col = node('tool:columns_add');
  await col.waitFor();
  const ports = await col.locator('.vs-row.vs-in label').allTextContents();
  ok(['Level', 'Points *', 'Shape', 'Width', 'Depth', 'Section', 'Material', 'Base offset', 'Angle', 'Height', 'Top offset'].every((p) => ports.includes(p)) && ports.length === 11, 'a port per thing the tool takes; points marked required', ports);
  ok((await col.locator('.vs-row label[data-bs-title]').count()) >= 10, 'ports carry the schema description as a tooltip');
  const shapes = await col.locator('.vs-row:has([data-in="shape"]) option').allTextContents();
  ok(['rect', 'round', 'steel'].every((s) => shapes.includes(s)), 'a choice port lists its choices', shapes);
  await place(col, 560, 20);
  await col.locator('.vs-head span').hover();
  await page.waitForTimeout(400);
  await shot('02-node');

  // 2. two Point nodes → Line → columns
  await add('point'); await place(node('point', 0), 20, 20);
  await add('point'); await place(node('point', 1), 20, 200);
  await add('line'); await place(node('line'), 290, 60);
  await typeIn(node('point', 0), 'x', 1000); await typeIn(node('point', 0), 'y', 1000);
  await typeIn(node('point', 1), 'x', 5000); await typeIn(node('point', 1), 'y', 1000);
  await wire(node('point', 0), 'point', node('line'), 'start');
  await wire(node('point', 1), 'point', node('line'), 'end');
  await wire(node('line'), 'points', col, 'points');
  await run();
  const first = await columns();
  ok(first.length === 2, 'Run: two columns in the model', { first, status: await status(), val: await col.locator('.vs-val').textContent() });
  await key('Control+z');
  ok((await columns()).length === 0, 'one Undo takes the run back');
  await key('Control+y');
  ok((await columns()).length === 2, 'Redo');
  await typeIn(node('point', 1), 'x', 8000);
  await run();
  const second = await columns();
  ok(second.length === 2 && !second.some((g) => first.includes(g)), 'a point changed, run again: the old columns are gone, two new ones stand', { first, second });

  // 3. result → Watch, made → List item → Model summary
  await add('watch'); await place(node('watch'), 900, 20);
  await add('item'); await place(node('item'), 900, 240);
  await add('describe'); await place(node('describe'), 900, 420);
  await wire(col, 'result', node('watch'), 'value');
  await wire(col, 'made', node('item'), 'list');
  await wire(node('item'), 'item', node('describe'), 'after');
  await run();
  const now = await columns();
  const watch = await node('watch').locator('.vs-val').textContent(), item = await node('item').locator('.vs-val').textContent(), sum = await node('describe').locator('.vs-val').textContent();
  ok(/"columns":\[/.test(watch) && now.every((g) => watch.includes(g)), 'Watch shows the answer', watch);
  ok(/item: \S{10,}/.test(item) && /count: 2/.test(item) && /Level 1/.test(sum), 'List item gives one GlobalId; Model summary takes it', { item, sum });
  await shot('03-run');
  await bar('Shrink');
  await page.click('[data-model-layout="3d"]').catch(() => {});
  await page.waitForTimeout(1500);
  await shot('04-3d');
  await page.click('[data-model-layout="plan"]').catch(() => {});
  await page.waitForTimeout(800);
  await shot('05-plan');
  await openTab();
  await bar('Expand');

  // 5. a second columns node with nothing wired
  await add('@tool'); await page.fill('.vs-find-q', 'add columns'); await page.press('.vs-find-q', 'Enter');
  await place(node('tool:columns_add', 1), 560, 520);
  await run();
  const refusal = await node('tool:columns_add', 1).locator('.vs-val').textContent();
  ok(refusal === 'columns_add.points is required.' && (await columns()).length === 2 && /Finished with 1 node in error/.test(await status()), 'an empty required port: the node shows the refusal, the others ran, nothing half-made', { refusal, status: await status() });
  await shot('06-refusal');
  await node('tool:columns_add', 1).locator('.vs-head button').click();

  // 4 + 6. typed values, then a reload
  await typeIn(col, 'width', 400);
  await col.locator('.vs-row:has([data-in="shape"]) select').selectOption({ label: 'round' });
  await page.waitForTimeout(800);
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await active();
  // before a model is open the tool list says what to do
  if (await page.$('button[role="tab"][data-addon="visual-script"]:visible')) {
    await openTab();
    await add('@tool');
    ok(/Open or start a model first/.test(await page.textContent('.vs-find')), 'no model: the tool list says to open or start one');
    await page.click('.vs-find-head button');
  } else console.log('  note: the Script tab is not shown before a model is open');
  await newBuilding();
  await openTab();
  const back = node('tool:columns_add');
  await back.waitFor();
  ok((await back.locator('.vs-row:has([data-in="width"]) input').inputValue()) === '400' && (await back.locator('.vs-row:has([data-in="shape"]) select option:checked').textContent()) === 'round' && (await back.locator('.vs-port.vs-wired').count()) === 1,
    'after a reload the graph is back with the tool node, its values and wire');
  await run();
  ok((await columns()).length === 2, 'and it runs');

  const file = { format: 'bimcraft-visual-script', version: 1, nodes: [{ id: 'n1', type: 'tool:no_such_tool', x: 30, y: 30, v: { depth: 7 } }, { id: 'n2', type: 'number', x: 320, y: 30, v: { value: 5 } }], links: [] };
  await page.setInputFiles('.vs-bar input[type=file]', { name: 'g.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  const gone = node('tool:no_such_tool');
  await gone.waitFor();
  ok((await gone.locator('.vs-val').textContent()) === 'unknown tool no_such_tool' && (await gone.textContent()).includes('7'), 'a file naming a tool that does not exist opens; the node says unknown tool and keeps its value');
  await run();
  ok((await status()).split('unknown tool no_such_tool').length === 2, 'Run reports it once', await status());
  await shot('07-unknown');
  // 8. MW.969: from numbers to drawings on a sheet to a PDF; a wall schedule as CSV
  const sheets = () => page.evaluate(async () => {
    const at = '/assets/apps/bimcraft/dev/', e = window.bimcraftLive.editor;
    const [{ readSheets }, { ModelWriter }] = await Promise.all([import(at + 'views-model.js'), import(at + 'model-write.js')]);
    return readSheets(new ModelWriter(e.W, e.api, e.mid));
  });
  const files = () => page.evaluate(() => window.__files);
  const n = (id, type, x, y, v = {}) => ({ id, type, x, y, v });
  const l = (from, out, to, inKey) => ({ from, out, to, in: inKey });
  const load = async (nodes, links) => {
    await page.setInputFiles('.vs-bar input[type=file]', { name: 'g.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'bimcraft-visual-script', version: 1, nodes, links })) });
    await node(nodes[0].type).waitFor();
  };
  const groups = await page.$$eval('.vs-bar select optgroup', (g) => g.map((x) => x.label + ': ' + [...x.children].map((o) => o.textContent).join(', ')));
  ok(['View', 'Sheet', 'Schedule', 'Export'].every((c) => groups.some((g) => g.startsWith(c + ': '))) && /Make sheet/.test(groups.join()) && /Export PDF/.test(groups.join()), 'Add node lists View, Sheet, Schedule and Export groups', groups);
  const drawing = [
    n('lv', 'levels', 20, 20, { count: 3, height: 3000 }), n('rc', 'rectangle', 20, 180), n('wa', 'walls', 270, 20),
    n('pv', 'tool:plan_view_set', 520, 20, { scale: 50 }), n('sh', 'tool:sheet_add', 520, 260, { number: 'A-201', title: 'Ground floor' }),
    n('pl', 'tool:sheet_view_place', 820, 20), n('pdf', 'tool:sheets_export_pdf', 1100, 20),
  ];
  const wires = [l('rc', 'points', 'wa', 'points'), l('wa', 'walls', 'pv', 'after'), l('pv', 'view', 'pl', 'view'), l('sh', 'sheet', 'pl', 'sheet'), l('pl', 'sheet', 'pdf', 'sheets')];
  await load(drawing, wires);
  const had = (await sheets()).length;   // a new building may come with a sheet of its own
  const ours = (all) => all.filter((x) => x.title === 'Ground floor');
  await run();
  let f = await files(), made = await sheets();
  const pdf = () => Buffer.from(f[0].writes.at(-1), 'base64');
  ok(/Saved sheets\.pdf/.test(await status()) && !/error/.test(await status()), 'Run: the graph ran and saved the PDF', { status: await status(), vals: await page.$$eval('.vs-val', (v) => v.map((x) => x.textContent)) });
  ok(f.length === 1 && f[0].active && f[0].writes.length === 1, 'one file was asked for, at the click, and written once', f.map((x) => [x.name, x.active, x.writes.length]));
  ok(made.length === had + 1 && ours(made).length === 1 && ours(made)[0].number === 'A-201' && ours(made)[0].views.length === 1 && ours(made)[0].views[0].kind === 'plan', 'one new sheet A-201 with the plan on it', made);
  const text = pdf().toString('latin1');
  ok(text.startsWith('%PDF') && (text.match(/\/Type \/Page\b/g) || []).length === 1 && /A-201/.test(text) && /Ground floor/.test(text) && /1:50/.test(text), 'the PDF has one page: the sheet with its number, title and the plan at 1:50', text.length);
  if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'sheet.pdf'), pdf());
  await bar('Expand').catch(() => {});
  await shot('08-drawing');
  await run();
  f = await files(); made = await sheets();
  ok(f.length === 1 && f[0].writes.length === 2 && made.length === had + 1 && ours(made).length === 1 && ours(made)[0].views.length === 1 && !/error/.test(await status()), 'run again: no new question, the same file replaced, still one sheet', { files: f.map((x) => x.writes.length), made: made.length, status: await status() });

  // 9. a wall schedule as CSV
  // the schedule in the same graph, after the walls (with Replace on, a graph without them would take the last run's walls away first)
  await load([...drawing, n('sc', 'tool:schedule_export', 520, 560, { source: 'walls', format: 'csv' })], [...wires, l('wa', 'walls', 'sc', 'after')]);
  await run();
  f = await files();
  const at = () => f.findIndex((x) => x.name === 'walls.csv');
  const csv = () => Buffer.from(f[at()].writes.at(-1), 'base64').toString('utf8');
  const first2 = at() >= 0 ? csv() : '';
  const total = /^Total,[^,]*,(\d+),/m.exec(first2);
  ok(!!total && Number(total[1]) === 4 && /Saved walls\.csv/.test(await status()), 'Schedule node: the wall schedule (4 walls) is saved as walls.csv', { status: await status(), csv: first2.slice(0, 400), val: await node('tool:schedule_export').locator('.vs-val').textContent() });
  await run();
  f = await files();
  // the walls are made anew by the second run, so only their element numbers differ
  const flat = (t) => t.replace(/"\d{6}(?:, \d{6})*"/g, '"numbers"');
  ok(f.filter((x) => x.name === 'walls.csv').length === 1 && f[at()].writes.length === 2 && flat(csv()) === flat(first2), 'run again replaces the file with the schedule of the new walls, not a longer one', { files: f.map((x) => [x.name, x.writes.length]), status: await status() });
  if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'walls.csv'), first2);
  await shot('09-schedule');

  // 429 = the site throttling this test machine's sign-in polls, not the page (the same rule as bin/test-help.mjs)
  const real = problems.filter((p) => !/status of 429/.test(p));
  ok(!real.length, 'no console errors', real.slice(0, 6));
} catch (e) {
  ok(false, 'stopped: ' + e.message.split('\n').slice(0, 4).join(' | '), problems.slice(0, 6));
  await shot('99-stopped');
} finally {
  await browser.close();
}
console.log(`${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
