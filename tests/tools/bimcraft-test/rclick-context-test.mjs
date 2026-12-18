/* SPDX-License-Identifier: Apache-2.0 */
/**
 * rclick-context-test.mjs: the right-click menu built from what is picked (0.16 FX.1326), DOM-free:   node bin/test-bimcraft.mjs --rclick-context
 * Kinds, group order, a provider that throws, mixed picks, the groups the menu lists.
 */
import path from 'node:path';

export async function rclickContextMode({ APP }) {
  let bad = 0, n = 0;
  const ok = (cond, label, detail = '') => { n++; if (!cond) bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const RC = await import(path.join(APP, 'rclick-context.js'));
  const kinds = { d1: { kind: 'door', id: 1, guid: 'G1' }, w1: { kind: 'window', id: 2, guid: 'G2' }, wl: 'wall', f1: 'furniture', o: 'other', h: 'wallopening' };
  const data = { classify: (k) => kinds[k] };
  const cx = (keys) => RC.contextOf({ keys, where: 'plan', key: keys[0] ?? null, data });

  console.log('== kinds of the pick');
  let c = cx(['d1']);
  ok(c.count === 1 && c.kinds.has('door') && c.kinds.size === 1 && c.one.kind === 'door' && c.one.id === 1 && c.one.guid === 'G1' && !c.empty && !c.mixed, 'one door: kinds {door}, one = { door, 1, G1 }');
  c = cx([]);
  ok(c.empty && c.count === 0 && c.kinds.has('empty') && c.kinds.size === 1 && c.one === null, 'no pick: kinds {empty}, one null');
  c = cx(['d1', 'w1']);
  ok(c.count === 2 && c.kinds.size === 2 && c.mixed && c.one === null, 'a door and a window: two kinds, mixed, no single one');
  c = cx(['wl', 'f1', 'o', 'h']);
  ok(['wall', 'furniture', 'other', 'wallopening'].every((k) => c.kinds.has(k)), 'wall, furniture, other and wallopening are all named');
  c = RC.contextOf({ keys: ['zz'], data: { classify: () => { throw new Error('boom'); } } });
  ok(c.kinds.has('other'), 'a classifier that throws makes the element "other", never an error');
  c = RC.contextOf({ keys: ['x'] });
  ok(c.kinds.has('other') && c.where === 'plan', 'with no data at all: other, where defaults to plan');

  console.log('== providers, groups and their order');
  RC.clearRclick();
  RC.registerRclick('late', () => ['c.late'], { order: 50 });
  RC.registerRclick('first', () => ({ group: 'ctx', ids: ['c.a'] }), { order: 10 });
  RC.registerRclick('second', () => ({ group: 'ctx', ids: ['c.b', 'c.a'] }), { order: 10 });
  RC.registerRclick('multi', () => [{ group: 'x', ids: ['c.x'] }, { group: 'y', ids: [] }], { order: 20 });
  let g = RC.collect(cx(['d1']));
  ok(JSON.stringify(g) === JSON.stringify([{ name: 'ctx', ids: ['c.a', 'c.b'] }, { name: 'x', ids: ['c.x'] }, { name: 'late', ids: ['c.late'] }]), 'by order then registration; one group name joins; an id shows once; an empty group is dropped', g);
  RC.registerRclick('first', () => ['c.new'], { order: 10 });
  ok(JSON.stringify(RC.collect(cx(['d1'])).slice(0, 2)) === JSON.stringify([{ name: 'first', ids: ['c.new'] }, { name: 'ctx', ids: ['c.b', 'c.a'] }]), 'registering a name again replaces it (a plain list makes a group of its own name, same place in the order)', RC.collect(cx(['d1'])));

  console.log('== a provider that throws is skipped');
  RC.registerRclick('bad', () => { throw new Error('nope'); }, { order: 1 });
  RC.registerRclick('bad2', () => 7, { order: 2 });
  RC.registerRclick('bad3', () => [null, 5, {}], { order: 3 });
  g = RC.collect(cx(['d1']));
  ok(g.length === 4 && g[0].ids.join() === 'c.new' && g[1].ids.join() === 'c.b,c.a', 'the menu still builds from the others', g);
  ok(RC.registerRclick('', () => []) === false && RC.registerRclick('z', 'no') === false, 'a bad registration is refused');

  console.log('== providers read the pick (Replace, Change to ...)');
  RC.clearRclick();
  RC.registerRclick('replace', (x) => (!x.empty && (RC.allOf(x, ['door', 'window']) || RC.allOf(x, ['wall']) || RC.allOf(x, ['furniture'])) ? { group: 'replace', ids: ['modify.replace'] } : []), { order: 10 });
  const has = (keys) => RC.collect(cx(keys)).some((x) => x.ids.includes('modify.replace'));
  ok(has(['d1']) && has(['w1']) && has(['d1', 'w1']) && has(['wl']) && has(['f1']), 'Replace… for a door, a window, both, a wall, furniture');
  ok(!has([]) && !has(['o']) && !has(['d1', 'wl']) && !has(['f1', 'wl']), 'not on empty space, not on other, not on a mixed pick (door + wall, furniture + wall)');
  ok(RC.rclickProviders().join() === 'replace', 'rclickProviders lists them in order');

  console.log('== the menu\'s groups (rclick-menu.js, with the registry\'s commands)');
  let M = null;
  try { globalThis.document ??= undefined; M = await import(path.join(APP, 'rclick-menu.js')); } catch (e) { console.log('  note rclick-menu.js needs the page (' + String(e.message).slice(0, 60) + '); group order checked in the browser test'); }
  if (M) {
    const gr = M.rclickGroups({ onObject: true, wall: true, context: [{ name: 'replace', ids: ['modify.replace', 'opening.towindow'] }, { name: 'extra', ids: ['modify.make-editable'] }] });
    ok(gr.map((x) => x.name).join() === 'replace,extra,modify,edit,pin', 'context groups first, then modify, edit, pin', gr.map((x) => x.name));
    ok(gr.find((x) => x.name === 'modify').ids.includes('wall.split') && gr.find((x) => x.name === 'pin').ids.join() === 'modify.pin', 'Split on a wall; Pin in its own group');
    const e = M.rclickGroups({ onObject: false, where: '3d', context: [] });
    ok(e.length === 1 && e[0].ids.join() === 'edit.paste,edit.paste-in-place,edit.select-all,view.fit', 'empty space: Paste, Paste in place, Select all, Fit (3D) and no separator');
  }

  console.log('\n' + (n - bad) + ' ok, ' + bad + ' failed');
  return bad ? 1 : 0;
}
