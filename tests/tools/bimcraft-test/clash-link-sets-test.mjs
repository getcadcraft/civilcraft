/**
 * clash-link-sets-test.mjs: MW.1122, DOM-free:  node bin/test-bimcraft.mjs --clash-link-sets
 * The sets that tell a linked model's elements from the open model's, and the run that stops (no fallback) when a link's set is gone.
 */
import path from 'node:path';

export async function clashLinkSetsMode({ APP }) {
  let bad = 0;
  const ok = (c, label, d = '') => { if (!c) bad++; console.log((c ? '  ok   ' : '  FAIL ') + label + (!c && d !== '' ? ' (' + JSON.stringify(d) + ')' : '')); };
  const L = await import(path.join(APP, 'clash-link-sets.js'));
  const R = await import(path.join(APP, 'clash-run.js'));
  const RU = await import(path.join(APP, 'clash-rules.js'));
  const mk = (name, keyBase, link, classes) => ({ name, link, model: { keyBase, classOf: new Map(classes.map((c, i) => [i + 1, c])) } });
  // ids 1..: slab, covering, roof, pump, pipe, room
  const cls = ['IfcSlab', 'IfcCovering', 'IfcRoof', 'IfcPump', 'IfcPipeSegment', 'IfcSpace'];
  const own = mk('own.ifc', 0, null, cls), link = mk('link.ifc', 1000, { id: 'L1' }, cls);
  const keys = (m, ids) => ids.map((i) => m.model.keyBase + i);
  const get = (sets, v) => sets.find((s) => s.value === v);
  let sets = L.linkSets([own, link], (m) => !!m.link, (m) => m.name);
  ok(JSON.stringify(get(sets, 'own').keys()) === JSON.stringify(keys(own, [1, 2, 3, 4, 5])), 'own: all elements of the open model, room left out');
  ok(JSON.stringify(get(sets, 'own:parts').keys()) === JSON.stringify(keys(own, [4, 5])), 'own:parts: pump and pipe only', get(sets, 'own:parts').keys());
  ok(JSON.stringify(get(sets, 'links').keys()) === JSON.stringify(keys(link, [1, 2, 3, 4, 5])), 'links: every element of the link, room left out');
  ok(JSON.stringify(get(sets, 'link:L1').keys()) === JSON.stringify(keys(link, [1, 2, 3, 4, 5])), 'link:<id> by the id the link keeps');
  ok(JSON.stringify(get(sets, 'links:cover').keys()) === JSON.stringify(keys(link, [1, 2, 3])), 'links:cover: slab, covering, roof of the link');
  ok(get(sets, 'own').n === 5 && get(sets, 'links:cover').n === 3, 'counts');
  ok(!get(sets, 'own').keys().some((k) => get(sets, 'links').keys().includes(k)), 'own and links share no element');
  // upper and lower case class names
  const up = mk('u.ifc', 0, null, ['IFCSLAB', 'ifcpump', 'IFCSPACE']);
  ok(JSON.stringify(L.linkSets([up], () => false)[1].keys()) === '[2]', 'class case does not matter');
  // keys are made when asked: keyBase shifts
  const s2 = L.linkSets([own, link], (m) => !!m.link).find((s) => s.value === 'links');
  link.model.keyBase = 5000;
  ok(s2.keys()[0] === 5001, 'keys() is read at run time, not kept');
  link.model.keyBase = 1000;
  // no link
  sets = L.linkSets([own], (m) => !!m.link);
  ok(sets.map((s) => s.value).join() === 'own,own:parts', 'no link: only own and own:parts', sets.map((s) => s.value));
  // two links, same name
  const l2 = mk('link.ifc', 2000, { id: 'L2' }, cls);
  sets = L.linkSets([own, link, l2], (m) => !!m.link, (m) => m.name);
  const lv = sets.filter((s) => s.value.startsWith('link:')).map((s) => s.value);
  ok(lv.length === 2 && lv[0] !== lv[1], 'two links with equal names: two different values', lv);
  ok(get(sets, 'links').keys().length === 10, 'links holds both');
  // no id: name fallback
  const l3 = mk('x.ifc', 3000, {}, cls);
  ok(L.linkSets([own, l3], (m) => !!m.link, (m) => m.name).some((s) => s.value === 'link:name:x.ifc'), 'no id: the name');
  // missing set: no fallback
  const src = [{ value: 'pick' }, { value: 'all' }, ...L.linkSets([own], (m) => !!m.link)];
  let err = null; try { R.resolveSet(src, 'link:L1', 0); } catch (e) { err = e; }
  ok(err && err.missingSet === 'link:L1', 'resolveSet: an unloaded link set stops, names the set');
  err = null; try { R.resolveSet(src, 'links:cover', 1); } catch (e) { err = e; }
  ok(err && err.missingSet === 'links:cover', 'resolveSet: links:cover without a link stops');
  ok(R.resolveSet(src, 'cls:IfcGone', 1) === src[1] && R.resolveSet(src, 'own', 0).value === 'own', 'old values keep the fallback; a present set is found');
  // rule sets keep the values
  const rs = RU.cleanRuleSet({ name: 'Parts vs link', pairs: [{ a: 'own:parts', b: 'links:cover' }, { a: 'own', b: 'link:L1' }] });
  ok(rs.pairs.length === 2 && rs.pairs[0].b === 'links:cover' && rs.pairs[1].b === 'link:L1', 'rule set keeps the new values');
  const back = RU.importRuleSets(RU.exportRuleSets([rs]), [], { onClash: 'rename' });
  ok(back.list?.[0]?.pairs?.[0]?.a === 'own:parts' && back.list[0].pairs[1].b === 'link:L1', 'export and import keep them');
  console.log(bad ? bad + ' FAILED' : 'all passed');
  return bad ? 1 : 0;
}
