/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-sheets-notes.mjs: the part of browser-sheets.mjs about what explains a view (0.16): a section mark that names the sheet of
 * its section view and follows a rename; a chain of four dimensions along a wall at 1:50 that follows a moved wall; a detail callout
 * with its 1:10 view; a note; saved and reopened. Called by browser-sheets.mjs with its page and helpers.
 */
import fs from 'node:fs';
import path from 'node:path';

export async function notesChecks({ page, ok, shot, settled, ready, OUT }) {
  const ev = (fn, a) => page.evaluate(fn, a);
  await ready();
  // four wall pieces in a row along red (1, 2, 1.5, 0.5 m long), a plan scene cut at 1.2 m and a cross section by the plane "A"
  const made = await ev(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const base = (Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))?.[1] || '/assets/apps/modelcraft/dev/model.js').replace(/model\.js.*$/, '');
    const P = await import(base + 'mesh/primitives.js');
    window.__notes = await import(base + 'sheet-notes.js');
    const mc = window.modelcraft, m = mc.model, ids = [];
    m.change('wall', (x) => {
      let at = 0;
      for (const len of [1, 2, 1.5, 0.5]) {
        const d = x.newMeshDef(P.makePrimitive('cube', { size: 1 }), 'Wall');
        const id = x.place(x.root, d.id, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
        x.root.insts.get(id).m = [len, 0, 0, 0, 0, 0.2, 0, 0, 0, 0, 3, 0, at + len / 2, 0, 0, 1];
        ids.push(id); at += len;
      }
    });
    m.units = 'm';
    window.__wall = ids;
    const style = () => structuredClone(mc.view.style);
    m.change('plan cut', (x) => { x.addSection([0, 0, 1.2], [0, 0, 1], 'P'); });
    const plan = { name: 'Plan', cam: { eye: [2.5, 0, 30], target: [2.5, 0, 0], fov: 35, persp: false, up: [0, 1, 0] }, style: style(), vis: m.captureVis() };
    let cut;
    m.change('cross cut', (x) => { cut = x.addSection([2, 0, 0], [1, 0, 0], 'A'); });
    const cross = { name: 'Cross', cam: { eye: [30, 0, 1.5], target: [0, 0, 1.5], fov: 35, persp: false }, style: style(), vis: m.captureVis() };
    m.change('scenes', (x) => { x.scenes = [plan, cross]; x.activeSection = null; }, []);
    mc.afterHistory(); mc.host.setSel([]); mc.host.changed(); mc.view.invalidate();
    return { cut };
  });
  await page.selectOption('[data-workspace]', 'sheets'); await settled();
  const addView = async (src, scale) => {
    await page.selectOption('[data-sh="add-src"]', src);
    await page.selectOption('[data-sh="add-style"]', 'hidden');
    await page.fill('[data-sh="add-scale"]', String(scale)); await page.press('[data-sh="add-scale"]', 'Enter');
    await page.click('[data-sh="add"]'); await settled();
  };
  await page.click('[data-sh="new"]'); await settled();
  await addView('scene:Plan', 50);
  await page.click('[data-sh="new"]'); await settled();
  await addView('scene:Cross', 50);
  // the sheet list is windowed: scroll the panel back to it
  const onSheet = async (id) => { await ev(() => document.querySelector('[data-sh="new"]').scrollIntoView()); await page.click('[data-sh-sheet="' + id + '"]'); await settled(); };
  const first = () => onSheet('s1');
  const captions = () => ev(() => [...document.querySelectorAll('.mc-sheets-page [data-caption]')].map((c) => c.textContent));
  const mark = () => ev(() => { const g = document.querySelector('.mc-sheets-page [data-section]'); return g && { code: [...g.querySelectorAll('[data-mark="code"]')].map((x) => x.textContent).join(), sheet: [...g.querySelectorAll('[data-mark="sheet"]')].map((x) => x.textContent).join() }; });
  ok((await captions())[0] === 'Section A–A, 1:50', 'the section view is captioned by its letter', (await captions()).join(' | '));
  await first();
  let mk = await mark();
  ok(mk?.code === 'A,A' && mk?.sheet === 'S-02,S-02', 'the plan shows the mark A–A with the sheet of the section view', JSON.stringify(mk));
  await shot('n1-mark');
  await ev((id) => { const mc = window.modelcraft; mc.model.change('rename', (x) => { x.sections.get(id).name = 'B'; }, []); mc.afterHistory(); mc.host.changed(); }, made.cut);
  await page.click('[data-sh-view="v1"]'); await settled();
  mk = await mark();
  ok(mk?.code === 'B,B', 'renamed: the mark reads B', JSON.stringify(mk));
  await onSheet('s2');
  ok((await captions())[0] === 'Section B–B, 1:50', 'renamed: the section view\'s caption too', (await captions())[0]);
  await first();

  // screen position of a model point on a view of the shown sheet
  const at = (viewId, p) => ev(([viewId, p]) => {
    const m = window.modelcraft.model, sheet = m.sheets.list[0], view = sheet.views.find((v) => v.id === viewId);
    const [x, y] = window.__notes.viewMap(m, m.sheets, sheet, view).toPage(p);
    const svg = document.querySelector('.mc-sheets-page > svg'), b = svg.getBoundingClientRect(), k = b.width / svg.viewBox.baseVal.width;
    return [b.left + x * k, b.top + y * k];
  }, [viewId, p]);
  const click = async (viewId, p, off = [0, 0]) => { const [x, y] = await at(viewId, p); await page.mouse.click(x + off[0], y + off[1]); await page.waitForTimeout(120); };
  const lengths = () => ev(() => [...document.querySelectorAll('.mc-sheets-page [data-kind="chain"] [data-length]')].map((g) => g.textContent));
  await page.click('[data-sh-view="v1"]'); await settled();
  await page.click('[data-sh="add-chain"]'); await page.waitForTimeout(200);
  for (const x of [0, 1, 3, 4.5, 5]) await click('v1', [x, -0.1, 0], [2, 2]);
  await shot('n2-placing');
  await page.click('[data-sh="note-finish"]'); await settled();
  ok((await lengths()).join() === '1 m,2 m,1.5 m,0.5 m', 'a chain of four reads the wall at 1:50', (await lengths()).join());
  const kept = await ev(() => window.modelcraft.model.sheets.list[0].notes[0].pts.filter((p) => p.path).length);
  ok(kept === 5, 'all five points sit on corners of the model', kept);
  await ev(() => { const mc = window.modelcraft; mc.model.change('move', (x) => { x.root.insts.get(window.__wall[3]).m = [0.5, 0, 0, 0, 0, 0.2, 0, 0, 0, 0, 3, 0, 5.5, 0, 0, 1]; }, []); mc.afterHistory(); mc.host.changed(); });
  await page.click('[data-sh-view="v1"]'); await settled();
  ok((await lengths()).join() === '1 m,2 m,1.5 m,1.25 m', 'the wall moved: the chain follows', (await lengths()).join());

  // detail callout
  await page.click('[data-sh="add-callout"]'); await page.waitForTimeout(200);
  await click('v1', [1, -0.1, 0], [2, 2]);
  await click('v1', [1.4, -0.1, 0]);
  await settled();
  const det = await ev(() => {
    const g = document.querySelector('.mc-sheets-page [data-kind="callout"]'), views = window.modelcraft.model.sheets.list[0].views;
    const s = document.querySelector('.mc-sheets-page [data-view="v2"] > svg');
    return { code: g?.querySelector('[data-mark="code"]')?.textContent, sheet: g?.querySelector('[data-mark="sheet"]')?.textContent, scale: views[1]?.scale, w: +s?.getAttribute('width'), paths: s?.querySelectorAll('path').length };
  });
  ok((await captions())[1] === 'Detail 1, 1:10' && det.code === '1' && det.sheet === 'S-01' && det.scale === 10, 'a callout makes a 1:10 view; caption and callout number match', JSON.stringify(det) + ' ' + (await captions()).join(' | '));
  ok(det.w > 60 && det.w < 100 && det.paths > 0, 'the detail view shows the wall close up', det.w + ' mm, ' + det.paths + ' paths');

  // a note
  await page.click('[data-sh-view="v1"]'); await settled();
  await page.fill('[data-sh="note-new-text"]', 'Block wall'); await page.press('[data-sh="note-new-text"]', 'Enter');
  await page.click('[data-sh="add-note"]'); await page.waitForTimeout(200);
  await click('v1', [3, -0.1, 0], [2, 2]);
  await click('v1', [3.6, -0.9, 0]);
  await settled();
  ok(await ev(() => document.querySelector('.mc-sheets-page [data-kind="note"] text')?.textContent === 'Block wall'), 'a note with a leader');
  await page.selectOption('[data-sh="style-end"]', 'arrow'); await settled();
  await set(page, 'style-text', '3.5', settled);
  ok(await ev(() => document.querySelector('.mc-sheets-page [data-kind="chain"] polygon') !== null && window.modelcraft.model.sheets.style.text === 3.5), 'the note style applies to the set');
  await shot('n3-notes');

  // saved and reopened
  const before = await ev(() => JSON.stringify(window.modelcraft.model.sheets));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.keyboard.press('Control+s')]);
  const file = path.join(OUT, 'notes.modelcraft');
  await dl.saveAs(file);
  ok(JSON.parse(fs.readFileSync(file, 'utf8')).sheets?.list[0].notes?.length === 3, 'the file holds the chain, the callout and the note');
  await ready();
  const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 30000 }), page.keyboard.press('Control+o')]);
  await fc.setFiles(file);
  await page.waitForFunction(() => window.modelcraft.model.sheets.list.length === 2, null, { timeout: 30000 });
  ok(await ev((k) => JSON.stringify(window.modelcraft.model.sheets) === k, before), 'reopened: the same');
  await page.selectOption('[data-workspace]', 'sheets'); await settled();
  ok((await lengths()).join() === '1 m,2 m,1.5 m,1.25 m' && (await captions())[1] === 'Detail 1, 1:10', 'and drawn again', (await lengths()).join());
  // the callout goes: its view goes with it
  await page.click('[data-sh-view="v1"]'); await settled();
  await page.click('[data-sh="notes"] [data-kind="callout"] [data-sh="note-remove"]'); await settled();
  ok((await captions()).length === 1 && await ev(() => !document.querySelector('.mc-sheets-page [data-kind="callout"]')), 'removing a callout removes its view');
  await page.keyboard.press('Control+z'); await settled();
  ok((await captions()).length === 2, 'Undo brings both back');
}
async function set(page, key, value, settled) { await page.fill('[data-sh="' + key + '"]', value); await page.press('[data-sh="' + key + '"]', 'Enter'); await settled(); }
