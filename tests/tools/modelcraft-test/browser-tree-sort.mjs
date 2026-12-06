#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-tree-sort.mjs: 0.13 MW.74, the Outliner's Sort choice, on the real /lab page (steps 1, 3, 4, 5, 6 of the brief's acceptance).
 *   flock tmp/pf11-browser.lock nice -n 10 node tools/modelcraft-test/browser-tree-sort.mjs
 */
import { launch, labCookie, machine, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (extra ? ' - ' + extra : '')); } };
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
const act = (a) => page.evaluate((x) => document.querySelector('[data-act="' + x + '"]').click(), a);
const rows = () => page.evaluate(() => [...document.querySelectorAll('[data-tree] li')].filter((li) => li.matches('.mc-tree-head') || li.querySelector(':scope > .mc-node-row .mc-node')).map((li) => li.matches('.mc-tree-head') ? '#' + li.querySelector('.nm').textContent + ':' + li.querySelector('.n').textContent + (li.classList.contains('is-off') ? ':off' : '') : li.querySelector(':scope > .mc-node-row .nm').textContent));
const setSort = async (v) => { await page.selectOption('[data-tree-sort]', v); await page.waitForTimeout(250); };
const centre = (sel) => page.$eval(sel, (n) => { const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });

try {
  console.log('machine: ' + await machine(page));
  await page.goto(BASE + '/lab/modelcraft?space=paper', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft && window.modelcraft.model, null, { timeout: 40000 });
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
  await page.evaluate(() => { try { localStorage.removeItem('modelcraft.treeSort'); } catch { /* none */ } });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft && window.modelcraft.model);
  await page.click('[data-autosave-discard-all]', { timeout: 1500 }).catch(() => {});
  // seven groups, three tags (Floor hidden), two untagged
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft, m = mc.model;
    const names = ['Chair 10', 'Chair 2', 'Table', 'Lamp', 'Rug', 'Shelf', 'Stool'], ids = [];
    names.forEach((nm, i) => ids.push(m.change('box', (mm) => {
      M.addPolygon(mm.root, [[i * 3, 0, 0], [i * 3 + 1, 0, 0], [i * 3 + 1, 1, 0], [i * 3, 1, 0]], [0, 0, 1]);
      const f = [...mm.root.faces.keys()].at(-1); M.pushPull(mm.root, f, 1);
      const iid = mm.makeGroup(mm.root, [...mm.root.faces.keys()].map((id) => ({ t: 'f', id })).concat([...mm.root.edges.keys()].map((id) => ({ t: 'e', id }))), 'group');
      mm.def(mm.root.insts.get(iid).def).name = nm; return iid;
    })));
    m.change('t', (mm) => { for (const n of ['Furniture', 'Light', 'Floor']) mm.addTag(n); });
    m.change('t', (mm) => { mm.setTag(mm.root, [ids[0], ids[1], ids[2]], 'Furniture'); mm.setTag(mm.root, [ids[3]], 'Light'); mm.setTag(mm.root, [ids[4]], 'Floor'); mm.setTagHidden('Floor', true); });
    mc.afterHistory();
  });
  await page.waitForTimeout(500);
  ok(await page.locator('[data-tree-sort]').isVisible(), 'the Sort choice shows above the tree');
  ok((await page.inputValue('[data-tree-sort]')) === 'built', 'it starts As built');
  const built = await rows();
  ok(built.join('|') === 'Chair 10|Chair 2|Table|Lamp|Rug|Shelf|Stool', 'As built lists the groups in order, no headings', built.join('|'));

  // 1 + 2
  await setSort('tag');
  const tagRows = await rows();
  ok(tagRows.join('|') === '#Furniture:3|Chair 2|Chair 10|Table|#Light:1|Lamp|#Floor:1:off|Rug|#Untagged:2|Shelf|Stool', 'Tag: headings in the Tags panel order with counts, hidden one greyed, objects listed, Untagged last', tagRows.join('|'));
  const panel = await page.evaluate(() => [...document.querySelectorAll('[data-tags] li')].map((li) => li.querySelector('.n').textContent));
  ok(panel.join(',') === '2,3,1,1', 'counts match the Tags panel (Untagged, Furniture, Light, Floor)', panel.join(','));
  const aria = await page.$eval('.mc-head', (n) => n.getAttribute('aria-label'));
  ok(aria === 'Furniture, 3 objects', 'a heading is named for a screen reader: ' + aria);
  await page.click('li.mc-tree-head[data-tag="Floor"] .mc-eye');
  await page.waitForTimeout(300);
  ok((await rows()).includes('#Floor:1') && await page.evaluate(() => !window.modelcraft.model.tag('Floor').hidden), 'the hidden tag\'s eye shows it again in the model, heading no longer greyed');
  await page.click('li.mc-tree-head[data-tag="Floor"] .mc-eye');
  await page.waitForTimeout(300);

  // 3: click a heading
  await page.click('li.mc-tree-head[data-tag="Furniture"] .mc-head');
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => window.modelcraft.host.sel.length === 3 && window.modelcraft.host.sel.every((s) => s.t === 'i')), 'clicking Furniture selects its three objects in the model');
  // keyboard: arrows and Enter
  await page.focus('li.mc-tree-head[data-tag="Light"] .mc-head');
  await page.keyboard.press('ArrowDown');
  ok(await page.evaluate(() => document.activeElement.classList.contains('mc-node') && document.activeElement.textContent.includes('Lamp')), 'ArrowDown moves from a heading to its first row');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  ok(await page.evaluate(() => window.modelcraft.host.sel.length === 1), 'Enter on the Light heading selects its group');

  // 4: drag Stool (Untagged) onto the Furniture heading
  const from = await centre('[data-tree] .mc-node[data-path]:has(.nm:text-is("Stool"))');
  const to = await centre('li.mc-tree-head[data-tag="Furniture"] .mc-head');
  await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x, from.y - 20, { steps: 4 }); await page.mouse.move(to.x, to.y, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(400);
  const after = await rows();
  ok(after.join('|').startsWith('#Furniture:4|Chair 2|Chair 10|Stool|Table') && after.includes('#Untagged:1'), 'a dropped group takes the tag and moves under the heading', after.join('|'));
  await act('undo'); await page.waitForTimeout(400);
  ok((await rows()).join('|') === tagRows.join('|'), 'one Undo puts it back');
  // drag onto Untagged clears a tag
  const f2 = await centre('[data-tree] .mc-node[data-path]:has(.nm:text-is("Lamp"))');
  const t2 = await centre('li.mc-tree-head[data-tag=""] .mc-head');
  await page.mouse.move(f2.x, f2.y); await page.mouse.down(); await page.mouse.move(f2.x, f2.y + 20, { steps: 4 }); await page.mouse.move(t2.x, t2.y, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(400);
  ok((await rows()).join('|').includes('#Untagged:3|Lamp'), 'a drop on Untagged clears the tag');
  await act('undo'); await page.waitForTimeout(300);

  // 5
  await setSort('name');
  const byName = await rows();
  ok(byName.join('|') === 'Chair 2|Chair 10|Lamp|Rug|Shelf|Stool|Table', 'Name: one list, Chair 2 before Chair 10', byName.join('|'));
  await setSort('built');
  ok((await rows()).join('|') === built.join('|'), 'As built: exactly as before');

  // 7: inside a group the open level is grouped the same way
  await setSort('tag');
  await page.evaluate(async () => {
    const map = JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports;
    const M = await import(Object.entries(map).find(([k]) => /\/modelcraft\/dev\/model\.js/.test(k))[1]);
    const mc = window.modelcraft, m = mc.model;
    const tid = [...m.root.insts].find(([, i]) => m.def(i.def).name === 'Table')[0];
    const inner = [];
    ['Leg 2', 'Leg 10', 'Top'].forEach((nm, i) => inner.push(m.change('in', (mm) => {
      const d = mm.context([tid]).def;
      M.addPolygon(d, [[i * 3, 5, 0], [i * 3 + 1, 5, 0], [i * 3 + 1, 6, 0], [i * 3, 6, 0]], [0, 0, 1]);
      const f = [...d.faces.keys()].at(-1); M.pushPull(d, f, 1);
      const iid = mm.makeGroup(d, [{ t: 'f', id: f }], 'group'); mm.def(d.insts.get(iid).def).name = nm; return iid;
    })));
    m.change('t', (mm) => { mm.setTag(mm.context([tid]).def, [inner[0], inner[1]], 'Light'); });
    mc.host.openContext([tid]); mc.afterHistory();
  });
  await page.waitForTimeout(500);
  const inside = await rows();
  ok(inside.join('|').includes('#Light:2|Leg 2|Leg 10|#Untagged:1|Top'), 'inside a group the open level is grouped the same way', inside.join('|'));
  await page.evaluate(() => { while (window.modelcraft.host.path.length) window.modelcraft.host.closeContext(); });

  // 6: reload keeps it
  await setSort('tag');
  const saved = await page.evaluate(() => localStorage.getItem('modelcraft.treeSort'));
  ok(saved === 'tag', 'the choice is kept in this browser (localStorage)');
  ok(await page.evaluate(() => !JSON.stringify(window.modelcraft.model.toJSON()).includes('treeSort')), 'and is not in the file');
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.modelcraft && window.modelcraft.model);
  ok((await page.inputValue('[data-tree-sort]')) === 'tag', 'after a reload the Sort choice is still Tag');
  await page.evaluate(() => localStorage.removeItem('modelcraft.treeSort'));

  ok(problems.length === 0, 'no console or page errors', problems.slice(0, 3).join(' | '));
} catch (e) { fail++; console.log('  FAIL threw: ' + e.message); }
await browser.close();
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
