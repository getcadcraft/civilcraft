/* SPDX-License-Identifier: Apache-2.0 */
/**
 * clash-sets-test.mjs: ORS5.3 (0.13, lane mw-clash) clash groups, saved results and rule sets, DOM-free:
 *   node bin/test-bimcraft.mjs --clash-sets
 * Grouping the four ways, new / active / resolved / approved across two runs (incl. a changed id), rule sets saved, copied,
 * exported and imported, the clearance check on real boxes through the real clash engine, and a save + reopen through a real IFC.
 */
import path from 'node:path';

export async function clashSetsMode({ APP, WebIFC, IfcModel, quiet }) {
  let bad = 0, good = 0;
  const ok = (cond, label, detail = '') => { if (cond) good++; else bad++; console.log((cond ? '  ok   ' : '  FAIL ') + label + (!cond && detail !== '' ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); };
  const R = await import(path.join(APP, 'clash-results.js'));
  const RU = await import(path.join(APP, 'clash-rules.js'));
  const K = await import(path.join(APP, 'clash.js'));

  // ---- hits: raw clashes by key, with names, classes, levels and places
  const info = new Map();
  const el = (key, guid, name, cls, level) => info.set(key, { guid, name, cls, level });
  const G = (c) => (c + '0000000000000000000000').slice(0, 22);
  el(1, G('A'), 'Duct 1', 'IfcDuctSegment', 'Level 1'); el(2, G('B'), 'Beam 1', 'IfcBeam', 'Level 1'); el(3, G('C'), 'Beam 2', 'IfcBeam', 'Level 1');
  el(4, G('D'), 'Beam 3', 'IfcBeam', 'Level 2'); el(5, G('E'), 'Pipe 1', 'IfcPipeSegment', 'Level 2'); el(6, G('F'), 'Wall 1', 'IfcWall', 'Level 2'); el(7, G('H'), 'Wall 2', 'IfcWall', 'Level 2');
  const raw = [
    { a: 1, b: 2, point: [0, 0, 3], depth: 0.2 }, { a: 1, b: 3, point: [10, 0, 3], depth: 0.1 }, { a: 1, b: 4, point: [20, 0, 6], depth: 0.1 },   // one duct, three beams
    { a: 5, b: 6, point: [50, 0, 6], depth: 0.3 }, { a: 5, b: 7, point: [50.4, 0, 6], depth: 0.05 }, { a: 4, b: 7, point: [90, 90, 6], depth: 0.4 },
  ];
  const hits = R.toHits(raw, (k) => info.get(k));
  ok(hits.length === 6 && hits.every((h) => h.id === R.pairId(h.ga, h.gb) && h.ga < h.gb), 'hits are named by the sorted pair of GlobalIds');
  ok(R.toHits([...raw, { a: 2, b: 1, point: [0, 0, 3], depth: 0.2 }], (k) => info.get(k)).length === 6, 'the same pair twice is one hit');
  ok(hits.find((h) => h.na === 'Duct 1' || h.nb === 'Duct 1') && hits[0].level === 'Level 1', 'names, classes and the level are kept');
  const first = R.compareRuns(null, hits, { at: '2026-12-02T10:00:00Z', posTol: 0.01, rules: 'Coordination' });
  ok(first.hits.every((h) => h.state === 'new') && first.resolved.length === 0, 'a first run has only new hits');

  // ---- grouping, each of the four ways
  const ge = R.groupBy(first, 'element');
  const ductGroup = ge.groups.find((g) => /Duct 1/.test(g.name));
  ok(ductGroup && ductGroup.ids.length === 3 && ductGroup.how === 'element' && ductGroup.status === 'open', 'by element: all three hits of the duct are one group, named for it, status open');
  ok(ge.groups.every((g) => g.ids.length >= 2) && new Set(ge.groups.flatMap((g) => g.ids)).size === ge.groups.reduce((n, g) => n + g.ids.length, 0), 'by element: a hit is in one group only, no group of one');
  const pipeGroup = ge.groups.find((g) => /Pipe 1/.test(g.name));
  ok(pipeGroup && pipeGroup.ids.length === 2, 'by element: the pipe\'s two hits are a second group');
  ok(R.groupRows(ge).find((r) => r.id === ductGroup.id).count === 3, 'a group row carries its name, status and count');
  const gl = R.groupBy(first, 'level');
  ok(gl.groups.length === 2 && gl.groups.find((g) => /Level 1/.test(g.name)).ids.length === 3 && gl.groups.find((g) => /Level 2/.test(g.name)).ids.length === 3, 'by level: Level 1 holds 3 hits (the duct), Level 2 holds 3', gl.groups.map((g) => g.name));
  const gn = R.groupBy(first, 'near', { distance: 1 });
  ok(gn.groups.length === 1 && gn.groups[0].ids.length === 2, 'by proximity (1 m): only the two pipe hits 0.4 m apart are one group', gn.groups.map((g) => g.ids.length));
  const gn20 = R.groupBy(first, 'near', { distance: 10.5 });
  ok(gn20.groups.length === 2 && gn20.groups.some((g) => g.ids.length === 3), 'by proximity (10.5 m): chains link, the three duct hits 10 m apart join', gn20.groups.map((g) => g.ids.length));
  let gh = R.handGroup(first, [hits[0].id, hits[5].id], 'Hand pick');
  ok(gh.groups.length === 1 && gh.groups[0].how === 'hand' && gh.groups[0].name === 'Hand pick' && gh.groups[0].ids.length === 2, 'by hand: two picked hits become a named group');
  const after = R.groupBy(gh, 'element');
  ok(after.groups.some((g) => g.how === 'hand' && g.ids.length === 2) && !after.groups.some((g) => g.how === 'element' && g.ids.some((i) => gh.groups[0].ids.includes(i))), 'a group by hand keeps its hits when the others are grouped again');
  const keepStatus = R.setGroupStatus(R.groupBy(first, 'element'), ductGroup.id, 'review');
  ok(R.groupBy(keepStatus, 'element').groups.find((g) => g.id === ductGroup.id).status === 'review', 'grouping again keeps the status of a group with the same hits');
  const regroup = R.groupBy(R.groupBy(first, 'near', { distance: 100 }), 'level');
  ok(regroup.groups.length === 2 && regroup.groups.every((g) => g.how === 'level' && /^Level/.test(g.name)), 'grouping a second way replaces the groups of the first, with names of the new way', regroup.groups.map((g) => g.name));
  let st = R.setGroupStatus(ge, ductGroup.id, 'approved', { by: 'EL', at: '2026-12-02' });
  ok(st.groups.find((g) => g.id === ductGroup.id).status === 'approved' && st.hits.filter((h) => h.approved).length === 3, 'group status approved approves its hits');
  ok(R.setGroupStatus(ge, ductGroup.id, 'nonsense').groups === ge.groups, 'a status that is not one is refused');
  ok(R.renameGroup(ge, ductGroup.id, 'North duct').groups.find((g) => g.id === ductGroup.id).name === 'North duct', 'a group can be renamed');
  ok(R.removeGroup(ge, ductGroup.id).groups.length === ge.groups.length - 1, 'a group can be taken apart');

  // ---- BCF: one issue per group, hits listed
  let n = 0;
  const topics = R.groupTopics(ge, { author: 'tester', guid: () => 'T' + (n++), now: '2026-12-02T10:00:00Z' });
  ok(ge.groups.length === 2 && topics.length === 3 && topics.filter((t) => /^Clash group:/.test(t.title)).length === 2, 'BCF: one topic per group, and one for the hit that is in no group', topics.map((t) => t.title));
  const dt = topics.find((t) => /Duct 1/.test(t.title));
  ok(dt && (dt.description.match(/ x /g) || []).length === 3 && dt.viewpoints[0].selection.length === 4, 'BCF: the duct topic lists its three hits and selects the four elements');
  const mixed = R.groupTopics(R.groupBy(first, 'near', { distance: 1 }), { author: 't', guid: () => 'T' + (n++) });
  ok(mixed.length === 1 + 4 && mixed.filter((t) => /^Clash:/.test(t.title)).length === 4, 'BCF: a hit outside a group is a topic of its own');
  ok(R.groupTopics(st, { author: 't', guid: () => 'x' + (n++) }).length === 2, 'BCF: an approved group is left out');

  // ---- two runs: new / active / resolved / approved
  let r1 = R.groupBy(first, 'element');
  r1 = R.setApproved(r1, [hits[3].id], true, { by: 'EL', note: 'Accepted: sleeve', at: '2026-12-02' });
  const info2 = new Map(info);
  info2.set(8, { guid: G('J'), name: 'Duct 2', cls: 'IfcDuctSegment', level: 'Level 1' });
  const raw2 = [
    raw[0], raw[1],                                                                         // still there
    { a: 5, b: 6, point: [50, 0, 6], depth: 0.3 },                                          // the approved one, still there
    { ...raw[2], b: 4 },                                                                    // still there
    { a: 8, b: 2, point: [70, 5, 3], depth: 0.1 },                                          // new
  ];                                                                                         // raw[4] and raw[5] are gone: resolved
  const second = R.compareRuns(r1, R.toHits(raw2, (k) => info2.get(k)), { at: '2026-12-03T10:00:00Z', posTol: 0.01 });
  const states = (r) => Object.fromEntries(r.hits.map((h) => [h.id, h.state]));
  ok(second.hits.filter((h) => h.state === 'active').length === 4 && second.hits.filter((h) => h.state === 'new').length === 1 && second.resolved.length === 2, 'a second run: 4 still active, 1 new, 2 resolved');
  const appr = second.hits.find((h) => h.id === hits[3].id);
  ok(appr && appr.approved && appr.state === 'active' && appr.by === 'EL' && appr.note === 'Accepted: sleeve', 'an approved hit stays approved, with who and why, in the next run');
  ok(second.resolved.every((h) => h.state === 'resolved' && h.resolvedAt === '2026-12-03T10:00:00Z') && second.resolved.some((h) => h.id === hits[4].id), 'resolved hits are listed with the date');
  ok(second.hits.find((h) => h.since === '2026-12-02T10:00:00Z') && second.hits.find((h) => h.state === 'new').since === '2026-12-03T10:00:00Z', 'a hit keeps the date it was first seen');
  const carried = R.carryGroups(r1, second);
  const cd = carried.groups.find((g) => g.id === ductGroup.id), cp = carried.groups.find((g) => g.id === pipeGroup.id);
  ok(cd && cd.ids.length === 3 && cd.status === 'open', 'groups carry over to the next run with their live hits');
  ok(cp && cp.ids.length === 1, 'a group that lost a hit to resolving counts the live ones only', cp);
  const gone = R.carryGroups(R.setGroupStatus(r1, pipeGroup.id, 'review'), R.compareRuns(R.setGroupStatus(r1, pipeGroup.id, 'review'), R.toHits(raw2.filter((c) => c.a !== 5), (k) => info2.get(k)), { at: 'x' }));
  ok(gone.groups.find((g) => g.id === pipeGroup.id).status === 'resolved' && R.groupRows(gone).find((g) => g.id === pipeGroup.id).count === 0, 'a group with no live hit left is resolved, count 0');
  ok(R.countsOf(second).new === 1 && R.countsOf(second).active === 4 && R.countsOf(second).resolved === 2 && R.countsOf(second).approved === 1 && R.countsOf(second).open === 4, 'the counts the panel shows');

  // a changed id: the duct is redrawn (new GlobalId), the clash is in the same place
  const info3 = new Map(info);
  info3.set(1, { ...info.get(1), guid: G('Z') });
  const third = R.compareRuns(r1, R.toHits(raw, (k) => info3.get(k)), { at: 'y', posTol: 0.01 });
  ok(third.hits.filter((h) => h.state === 'active').length === 6 && third.resolved.length === 0, 'a changed id: matched by position within tolerance, still active, not new and resolved', R.countsOf(third));
  ok(third.hits.filter((h) => h.was).length === 3 && third.idMap.get(hits[0].id) !== hits[0].id, 'the old id is recorded on the hit');
  const moved = R.toHits(raw.map((c) => (c.a === 1 ? { ...c, point: [c.point[0] + 0.5, c.point[1], c.point[2]] } : c)), (k) => info3.get(k));
  const fourth = R.compareRuns(r1, moved, { at: 'z', posTol: 0.01 });
  ok(fourth.hits.filter((h) => h.state === 'new').length === 3 && fourth.resolved.length === 3, 'a changed id and moved beyond the tolerance: new and resolved');
  const wrongClass = new Map(info3); wrongClass.set(2, { ...info.get(2), guid: G('Y'), cls: 'IfcSlab' });
  ok(R.compareRuns(r1, R.toHits([raw[0]], (k) => wrongClass.get(k)).map((h) => ({ ...h, ga: h.ga })), { posTol: 0.01 }).hits[0].state === 'new', 'a changed id at the same place but of another class is not matched');
  const carry3 = R.carryGroups(r1, third);
  ok(carry3.groups.find((g) => g.id === ductGroup.id).ids.length === 3, 'groups follow a changed id');

  // ---- what is kept
  const packed = R.packResult(carried);
  const back = R.unpackResult(packed);
  ok(back && back.hits.length === carried.hits.length && back.resolved.length === 2 && back.groups.length === carried.groups.length && back.hits.some((h) => h.approved && h.note === 'Accepted: sleeve'), 'pack and unpack keep hits, resolved, groups, approvals');
  ok(R.unpackResult('not json') === null && R.unpackResult('') === null && R.unpackResult('{"hits":[{"x":1},{"id":"a","pt":"bad"}]}').hits.length === 1, 'unreadable or odd saved text is cleaned, never trusted');

  // ---- rule sets
  console.log('== rule sets');
  let list = [];
  const base = { name: 'Coordination', pairs: [{ a: 'cls:IfcDuctSegment', b: 'cls:IfcBeam' }, { a: 'cls:IfcBeam', b: 'cls:IfcDuctSegment' }, { a: 'all', b: 'cls:IfcWall' }], tolerance: '0,02', clearance: 0.05, ignore: { sameSystem: true, sameHost: true, joined: false, touching: 0.003 } };
  list = RU.upsertRuleSet(list, base);
  ok(list.length === 1 && list[0].tolerance === 0.02 && list[0].clearance === 0.05 && list[0].pairs.length === 2 && list[0].ignore.sameSystem && list[0].ignore.sameHost && !list[0].ignore.joined && list[0].ignore.touching === 0.003, 'a rule set saves with pairs (a pair either way round once), tolerance, clearance, ignore rules');
  ok(RU.cleanRuleSet({ name: 'x', tolerance: -4, clearance: 'abc', pairs: [{ a: 'p' }] }).tolerance === 0 && RU.cleanRuleSet({ name: 'x' }).clearance === 0 && RU.cleanRuleSet({ name: ' ' }) === null, 'bad numbers fall back, a set needs a name');
  let threw = ''; try { RU.upsertRuleSet(list, { name: 'Coordination', pairs: [] }); } catch (e) { threw = e.key; }
  ok(threw === '', 'saving a set under its own name edits it');
  list = RU.upsertRuleSet(list, { name: 'Quick', pairs: [{ a: 'all', b: 'all' }] });
  threw = ''; try { RU.upsertRuleSet(list, { name: 'Quick', pairs: [] }, { was: 'Coordination' }); } catch (e) { threw = e.key; }
  ok(threw === 'clash.rules.exists', 'renaming onto another set\'s name is refused');
  list = RU.upsertRuleSet(list, { ...base, name: 'Coordination v2', tolerance: 0.05 }, { was: 'Coordination' });
  ok(list.map((s) => s.name).join() === 'Coordination v2,Quick' && list[0].tolerance === 0.05, 'edit and rename in place, list order kept');
  list = RU.copyRuleSet(list, 'Coordination v2');
  ok(list.length === 3 && list[2].name === 'Coordination v2 copy' && list[2].clearance === 0.05, 'copy');
  list = RU.copyRuleSet(list, 'Coordination v2');
  ok(list[3].name === 'Coordination v2 copy (2)', 'a second copy gets a free name');
  ok(RU.removeRuleSet(list, 'Quick').length === 3, 'delete');
  const file = RU.exportRuleSets(list, ['Coordination v2', 'Quick']);
  const doc = JSON.parse(file);
  ok(doc.format === 'cadcraft-clash-rules' && doc.version === 1 && doc.sets.length === 2, 'export is a small JSON file of the chosen sets');
  let imp = RU.importRuleSets(file, []);
  ok(imp.added === 2 && imp.list.length === 2 && JSON.stringify(imp.list) === JSON.stringify(RU.cleanRuleSets(list.slice(0, 2))), 'import into an empty list gives back what was exported');
  imp = RU.importRuleSets(file, list.slice(0, 2));
  ok(imp.renamed === 2 && imp.list.length === 4 && imp.list.some((s) => s.name === 'Quick (2)'), 'import over the same names renames them');
  imp = RU.importRuleSets(file, list.slice(0, 2), { onClash: 'replace' });
  ok(imp.replaced === 2 && imp.list.length === 2, 'import can replace');
  imp = RU.importRuleSets(file, list.slice(0, 2), { onClash: 'skip' });
  ok(imp.skipped === 2 && imp.list.length === 2, 'import can skip');
  ok(RU.importRuleSets('{oops', list).error === 'clash.rules.import.json' && RU.importRuleSets('{"format":"other","sets":[]}', list).error === 'clash.rules.import.format' && RU.importRuleSets('x'.repeat(RU.LIMITS.file + 1), list).error === 'clash.rules.import.size', 'a file that is not ours, not JSON or too big is refused with a reason');
  imp = RU.importRuleSets(JSON.stringify({ format: 'cadcraft-clash-rules', version: 1, sets: [{ name: 'Mine', tolerance: 9e9, pairs: [{ a: 'all', b: 'all', evil: 1 }], extra: 1 }, { notaset: 1 }] }), []);
  ok(imp.list.length === 1 && imp.list[0].tolerance === RU.LIMITS.max && imp.skipped === 1 && !('extra' in imp.list[0]) && !('evil' in imp.list[0].pairs[0]), 'import is cleaned: numbers capped, unknown fields dropped, a non-set skipped');

  // ---- the engine with real boxes: tolerance, clearance, ignore rules
  console.log('== running a rule set (real clash engine on boxes)');
  const box = (key, x, y, z, sx, sy, sz) => {
    const v = [[x, y, z], [x + sx, y, z], [x + sx, y + sy, z], [x, y + sy, z], [x, y, z + sz], [x + sx, y, z + sz], [x + sx, y + sy, z + sz], [x, y + sy, z + sz]];
    const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
    return { key, box: [x, y, z, x + sx, y + sy, z + sz], tris: Float32Array.from(f.flatMap((t) => t.flatMap((i) => v[i]))) };
  };
  const els = [box(1, 0, 0, 0, 1, 1, 1), box(2, 0.5, 0.5, 0.5, 1, 1, 1),   // 1 and 2 cross by 0.5
    box(3, 3, 0, 0, 1, 1, 1), box(4, 3.3, 0.3, 0.3, 1, 1, 1),                 // 3 and 4 cross
    box(5, 10, 0, 0, 1, 1, 1), box(6, 11.04, 0, 0, 1, 1, 1),                // 5 and 6 are 0.04 apart
    box(7, 20, 0, 0, 1, 1, 1), box(8, 20.995, 0.995, 0.995, 1, 1, 1)];     // 7 and 8 meet at a corner, overlapping by 0.005 (a touch)
  const catalog = { A: [1, 3, 5, 7], B: [2, 4, 6, 8] };
  const sys = new Map([[3, 'S1'], [4, 'S1']]), host = new Map([[8, 7]]);
  const env = { keysOf: (c) => catalog[c] || [], prepare: (ka, kb) => ({ A: els.filter((e) => ka.includes(e.key)), B: els.filter((e) => kb.includes(e.key)), skip: null }), systemOf: (k) => sys.get(k), hostOf: (k) => host.get(k) };
  const run = async (o) => (await RU.runRuleSet({ name: 'T', pairs: [{ a: 'A', b: 'B' }], ...o }, env)).raw;
  const keysOf = (r) => r.map((c) => c.a + '-' + c.b + (c.kind === 'soft' ? 's' : '')).sort().join();
  ok(keysOf(await run({ tolerance: 0.01 })) === '1-2,3-4', 'tolerance 0.01: the crossings are found, the 0.005 touch is not', keysOf(await run({ tolerance: 0.01 })));
  ok(keysOf(await run({ tolerance: 0.001, ignore: { joined: true } })).includes('7-8'), 'tolerance 0.001: the touch is a clash');
  ok(keysOf(await run({ tolerance: 0.001, ignore: { touching: 0.01 } })) === '1-2,3-4', 'ignore touching within 0.01 leaves the touch out');
  ok(keysOf(await run({ tolerance: 0.001, ignore: { touching: 0.01, sameSystem: true } })) === '1-2', 'ignore same system leaves out 3-4');
  ok(keysOf(await run({ tolerance: 0.001, ignore: { sameHost: true } })).includes('7-8') === false && keysOf(await run({ tolerance: 0.001, ignore: { sameHost: true } })).includes('1-2'), 'ignore same host leaves out a part and its host');
  const soft = await run({ tolerance: 0.01, clearance: 0.1 });
  ok(keysOf(soft) === '1-2,3-4,5-6s,7-8s', 'clearance 0.1: the 0.04 gap and the 0.005 touch are soft clashes, beside the hard ones', keysOf(soft));
  const s56 = soft.find((c) => c.kind === 'soft' && c.a === 5);
  ok(Math.abs(s56.gap - 0.04) < 1e-6 && Math.abs(s56.depth - 0.06) < 1e-6 && s56.point[0] > 10.9 && s56.point[0] < 11.1, 'the soft clash reports the gap, how far inside the clearance it is, and a point between the parts');
  ok(keysOf(await run({ tolerance: 0.01, clearance: 0.03 })) === '1-2,3-4,7-8s', 'clearance 0.03: the 0.04 gap is fine, the touch is not');
  ok(RU.softClashes([els[0]], [els[1]], { clearance: 1 }).length === 0, 'crossing boxes are the hard check\'s, not soft');
  ok(RU.softClashes([els[0]], [els[1]], { clearance: 0 }).length === 0, 'clearance 0 is off');
  const both = await RU.runRuleSet({ name: 'T', tolerance: 0.01, pairs: [{ a: 'A', b: 'B' }, { a: 'B', b: 'A' }, { a: 'A', b: 'none' }] }, env);
  ok(both.raw.length === 2 && both.notes.length === 1 && /^empty:/.test(both.notes[0]), 'a pair both ways round is found once; an empty category is reported, not fatal');
  // a rule-set run turns into hits and compares with the last run
  const hitsFrom = (r) => R.toHits(r, (k) => ({ guid: G(String.fromCharCode(64 + k)), name: 'E' + k, cls: k % 2 ? 'IfcDuctSegment' : 'IfcBeam', level: 'L1' }), (p) => p);
  const a1 = R.compareRuns(null, hitsFrom(await run({ tolerance: 0.01, clearance: 0.1 })), { at: 't1' });
  els[5] = box(6, 12, 0, 0, 1, 1, 1);   // the model changes: 6 moves away
  els.push(box(9, 0.2, 0.2, 0.2, 1, 1, 1)); catalog.B.push(9);   // a new part runs into 1
  const a2 = R.compareRuns(a1, hitsFrom(await run({ tolerance: 0.01, clearance: 0.1 })), { at: 't2' });
  ok(a2.resolved.length === 1 && a2.resolved[0].kind === 'soft' && a2.hits.filter((h) => h.state === 'new').length === 1 && a2.hits.filter((h) => h.state === 'active').length === 3, 'change the model and run again: the soft one is resolved, the new part is new, the others active', R.countsOf(a2));

  // ---- saved with the file: a real IFC, saved, reopened
  console.log('== saved with the file');
  const N = await import(path.join(APP, 'new-model.js'));
  const { IfcEditor } = await import(path.join(APP, 'ifc-edit.js'));
  const { ModelWriter } = await import(path.join(APP, 'model-write.js'));
  const S = await import(path.join(APP, 'clash-store.js'));
  const boot = async (bytes) => { const eng = await quiet(IfcModel.create)(WebIFC, null); await quiet((b) => eng.load(b))(bytes); return new IfcEditor(WebIFC, eng); };
  let ed = await boot(new TextEncoder().encode(N.newBuilding({ name: 'Clash house', levels: N.stackLevels(1, 3000, (i) => 'Level ' + (i + 1)), fileName: 'clash.ifc', now: new Date('2026-12-02T12:00:00Z') })));
  const W = (e) => new ModelWriter(e.W, e.api, e.mid);
  ok(S.readResult(W(ed)) === null && S.readRules(W(ed)).sets.length === 0 && S.readRules(W(ed)).active === '', 'a file with no clash data reads as none; reading writes nothing');
  ed.modelChange(S.saveOp({ result: carried, rules: list, active: 'Coordination v2' }), { label: 'save clash results' });
  ed = await boot(ed.save());
  const r = S.readResult(W(ed)), rr = S.readRules(W(ed));
  ok(r && JSON.stringify(r.hits) === JSON.stringify(R.cleanResult(carried).hits) && r.groups.length === carried.groups.length && r.resolved.length === 2 && r.rules === '', 'the result reopens with the file: hits, groups, resolved, approvals');
  ok(r.hits.find((h) => h.id === hits[3].id).approved === true, 'an approval survives save and open');
  ok(JSON.stringify(rr.sets) === JSON.stringify(RU.cleanRuleSets(list)) && rr.active === 'Coordination v2', 'the rule sets and the one last used reopen with the file');
  // a second run compared with the reopened saved result, as the panel does after Open
  const raw3 = [raw2[0], raw2[2], raw2[4], { a: 8, b: 3, point: [80, 0, 0], depth: 0.1 }];
  const again = R.carryGroups(r, R.compareRuns(r, R.toHits(raw3, (k) => info2.get(k)), { at: 'u', posTol: 0.01 }));
  ok(R.countsOf(again).new === 1 && R.countsOf(again).resolved === 2 && R.countsOf(again).active === 3 && again.hits.find((h) => h.id === hits[3].id).approved, 'run again after reopening: new, resolved, and the approval is still there');
  ed.modelChange(S.saveOp({ result: again }), { label: 'save clash results' });
  ed = await boot(ed.save());
  ok(S.readRules(W(ed)).sets.length === list.length && S.readResult(W(ed)).hits.length === again.hits.length, 'saving a result again leaves the rule sets as they were, and the other way round');
  ed.modelChange(S.saveOp({ rules: list.slice(0, 1) }), { label: 'save rule sets' });
  ok(S.readResult(W(ed)).hits.length === again.hits.length && S.readRules(W(ed)).sets.length === 1 && S.readRules(W(ed)).active === 'Coordination v2', 'saving rule sets leaves the result as it was');
  ok(ed.undo() && S.readRules(W(ed)).sets.length === list.length, 'one undo step takes the save back');
  let big = ''; try { S.saveOp({ result: { ...again, hits: Array.from({ length: 5000 }, (_, i) => ({ ...again.hits[0], id: 'x'.repeat(90) + i, na: 'n'.repeat(300), nb: 'n'.repeat(300), note: 'q'.repeat(1000) })) } }); } catch (e) { big = e.key; }
  ok(big === 'clash.save.toobig', 'a result too large for the file is refused before anything is written');

  // ---- MW.441: the record of what a run covered
  console.log('== the record of a run');
  const REC = await import(path.join(APP, 'clash-record.js'));
  const t = (k, v = {}) => k + Object.entries(v).map(([a, b]) => ' ' + a + '=' + b).join('');
  const lv = { 1: 'Level 1', 3: 'Level 1', 2: 'Level 2', 4: 'Level 2' };
  const mk = (over = {}) => REC.buildRecord({
    at: '2026-12-13T10:00:00Z', who: 'EL', ms: 1234, ruleSet: '', rules: REC.rulesOf(null, { tol: 0.01, joined: true }),
    files: [{ name: 'house.ifc', size: 100, mod: '2026-12-01T00:00:00.000Z', linked: false }],
    checks: [{ a: { def: { value: 'cls:IfcDuctSegment' }, keys: [1, 3, 5] }, b: { def: { value: 'cls:IfcBeam' }, keys: [2, 4] } }],
    universe: [1, 2, 3, 4, 5, 6, 7], noShape: [{ key: 8, guid: G('N'), name: 'Duct with no shape' }], drawn: new Set([1, 2, 3, 4]),
    joined: [[1, 2], [6, 7]], dropped: [{ a: 3, b: 4, why: 'host' }, { a: 4, b: 3, why: 'host' }], levelOf: (k) => lv[k] || '', guidOf: (k) => G(String.fromCharCode(96 + k)),
    tested: 5, found: 2, approved: 1, ...over,
  });
  const one = mk(), o = one.record.out;
  ok(one.record.a === 3 && one.record.b === 2 && one.record.checks[0].a.n === 3 && one.record.tested === 5 && one.record.found === 2, 'record: set sizes, pairs tested, clashes found');
  ok(o.neither.n === 2 && o.nogeom.n === 2 && o.nogeom.names[0] === 'Duct with no shape' && one.keys.neither.join() === '6,7' && one.keys.nogeom.join() === '5,8', 'record: left out in neither set and with no shape', o);
  ok(o.joined.pairs === 1 && o.joined.n === 2 && o.host.pairs === 1 && o.host.n === 2 && !o.system && !o.touching, 'record: left out by a rule, one pair each way round once');
  ok(JSON.stringify(one.record.levels) === JSON.stringify([{ name: 'Level 1', n: 2 }, { name: 'Level 2', n: 2 }]) && REC.leftOut(one.record) === 4, 'record: levels covered, and the total left out');
  const rs = REC.rulesOf({ tolerance: 0.02, clearance: 0.05, ignore: { joined: false, sameSystem: true, sameHost: true, touching: 0.003 } });
  ok(rs.map((r) => r.kind).join() === 'hard,clearance,system,host,touching' && rs[1].tol === 0.05, 'the rules of a rule set, each with its tolerance');
  ok(REC.diffRecords(one.record, mk().record).length === 0 && REC.diffRecords(undefined, one.record).length === 0, 'the same run again, or no earlier record: no difference');
  const two = mk({ checks: [{ a: { def: { value: 'pick' }, keys: [1] }, b: { def: { value: 'cls:IfcBeam' }, keys: [2, 4] } }], rules: [{ kind: 'hard', tol: 0.05 }, { kind: 'host' }], files: [{ name: 'house.ifc', size: 120, mod: '2026-12-02T00:00:00.000Z', linked: false }] });
  const df = REC.diffRecords(one.record, two.record);
  ok(df.some((d) => d.code === 'set' && d.side === 'a' && d.from === 3 && d.to === 1) && !df.some((d) => d.code === 'set' && d.side === 'b'), 'difference: set A fell by more than a tenth, set B did not', df);
  ok(['def', 'rule.tol', 'rule.added', 'rule.removed', 'file.changed'].every((c) => df.some((d) => d.code === c)), 'difference: definition, tolerance, rule added and removed, model file changed', df);
  two.record.diff = df;
  const words = REC.describeRecord(two.record, t);
  ok(/a=1 b=2/.test(words.summary) && words.sections.find((s) => s.id === 'out').lines.every((l) => l.reason) && words.sections.find((s) => s.id === 'diff').lines.length === df.length, 'the words: a summary, a reason on each left-out line, a line per difference');
  ok(REC.recordCsv(mk({ who: '=cmd()' }).record, (k, v = {}) => (k === 'clash.rec.who' ? v.who : k)).includes("'=cmd()"), 'the CSV does not let a cell run as a formula');
  const kept = R.unpackResult(R.packResult({ ...carried, record: two.record }));
  ok(JSON.stringify(kept.record) === JSON.stringify(two.record), 'the record is kept with the result, unchanged');
  ok(R.unpackResult(R.packResult(carried)).record === undefined && R.unpackResult('{"hits":[],"record":{"nope":1}}').record === undefined, 'a result saved by an earlier version reads with no record');
  const issue = R.groupTopics({ ...carried, record: one.record }, { guid: () => 'g', now: 'n' })[0];
  ok(/^Check run 2026-12-13 10:00 UTC/.test(issue.description) && !/^Check run/.test(R.groupTopics(carried, { guid: () => 'g', now: 'n' })[0].description), 'an issue made from the result names the run');
  const E2 = [box(1, 0, 0, 0, 1, 1, 1), box(2, 0.5, 0.5, 0.5, 1, 1, 1)];
  let total = -1; K.clashes(E2, E2, { onProgress: (d, n) => { total = n; } });
  ok(total === 1, 'an element in both sets: a pair is compared and counted once', total);
  const seenPairs = [], gone2 = [];
  await RU.runRuleSet({ name: 'T', tolerance: 0.001, pairs: [{ a: 'A', b: 'B' }], ignore: { sameSystem: true } }, { ...env, checked: (c) => seenPairs.push(c), dropped: (c, why) => gone2.push(why) });
  ok(seenPairs.length === 1 && seenPairs[0].ka.length === 4 && gone2.includes('system'), 'a rule-set run reports what it checked and what a rule left out');

  // ---- faces that only touch
  const bx = (key, x0, y0, z0, x1, y1, z1) => {
    const v = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    return { key, box: [x0, y0, z0, x1, y1, z1], tris: Float32Array.from([[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]].flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap(v))) };
  };
  const TA = [bx(1, 0, 0, 0, 4, 0.3, 0.3)], TB = [bx(2, 1, 0.3, 0.05, 3, 0.6, 0.25), bx(3, 3.5, 0.2, 0.1, 3.7, 0.7, 0.2)];
  const tenv = { keysOf: (c) => (c === 'A' ? [1] : [2, 3]), prepare: () => ({ A: TA, B: TB, skip: null }) };
  const flush = { name: 'Faces', tolerance: 0.001, pairs: [{ a: 'A', b: 'B' }] };
  ok(RU.cleanRuleSet(flush).touching === 'ignore' && RU.cleanRuleSet({ ...base, touching: 'yes' }).touching === 'ignore' && RU.DEFAULTS.touching === 'ignore', 'a set saved before reads ignore');
  ok(RU.importRuleSets(RU.exportRuleSets([RU.cleanRuleSet({ ...base, touching: 'warn' })]), []).list[0].touching === 'warn', 'warn is kept through export and import');
  ok((await RU.runRuleSet(flush, tenv)).raw.map((c) => c.kind).join() === 'hard', 'ignore: the overlap only');
  const warned = (await RU.runRuleSet({ ...base, touching: 'warn', ignore: { touching: 0.005 } }, tenv)).raw;
  ok(warned.map((c) => c.kind).join() === 'hard,touch', 'warn: the touch after the overlap; ignoring small overlaps does not drop it', warned.map((c) => c.kind));
  ok((await RU.runRuleSet({ ...base, touching: 'warn', ignore: { sameSystem: true } }, { ...tenv, systemOf: () => 'S' })).raw.length === 0, 'the ignore rules apply to touches too');
  const th = R.toHits(warned, (k) => info.get(k));
  const run1 = R.compareRuns(null, th, { at: 'a' });
  ok(R.countsOf(run1).touch === 1 && R.countsOf(run1).total === 2 && R.countsOf(first).touch === 0, 'counts: warnings apart, the total still every hit');
  ok(R.unpackResult(R.packResult(run1)).hits.filter((h) => h.kind === 'touch').length === 1, 'a touch is saved as a touch');
  ok(R.groupTopics(run1, { guid: () => 'g', now: 'n' }).some((x) => /\(touching\)/.test(x.description)), 'BCF: the topic reads touching');
  const t1 = th.find((h) => h.kind === 'touch');
  const run2 = R.compareRuns(R.setApproved(run1, [t1.id], true), th.map((h) => (h.id === t1.id ? { ...h, kind: 'hard', depth: 0.02 } : h)), { at: 'b' });
  ok(run2.hits.every((h) => h.state === 'active') && run2.resolved.length === 0, 'a touch that became an overlap is the same pair, still active');
  ok(!run2.hits.find((h) => h.id === t1.id).approved, 'the approval of the warning does not cover the overlap');
  const tr = REC.rulesOf({ ignore: {}, touching: 'warn', tolerance: 0.01 }), pr = REC.rulesOf(null, { tol: 0.01, touch: true });
  ok(tr.some((r) => r.kind === 'touch') && pr.some((r) => r.kind === 'touch') && !REC.rulesOf(null, { tol: 0.01 }).some((r) => r.kind === 'touch'), 'the record says whether touches were listed');
  ok(R.foundLine([{ kind: 'hard' }, { touch: true }], (k, v) => k + v.n) === 'clash.found1 clash.found.touch1', 'the found line counts overlaps and touches apart');

  console.log(`clash sets: ${good} ok, ${bad} failed`);
  return bad ? 1 : 0;
}
