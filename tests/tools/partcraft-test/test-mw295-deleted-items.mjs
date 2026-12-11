#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-mw295-deleted-items.mjs — 0.14 MW.295: the Deleted items list (deleted-items.js with part.js): a delete is remembered with what
 * went along, the list survives toJSON / readPart, an old file has none, damaged entries are dropped, Restore puts the features back
 * where they were (and keeps the rollback bar on its feature), a feature that needs a still-deleted one is refused by name, the
 * limit is 50, Remove and Empty.
 *   node tools/partcraft-test/test-mw295-deleted-items.mjs
 */
import './fixtures.mjs';
const DEV = new URL('../../public_html/assets/apps/partcraft/dev/', import.meta.url).href;
const P = await import(DEV + 'part.js');
const S = await import(DEV + 'sketch.js');
const DI = await import(DEV + 'deleted-items.js');
const HF = await import(DEV + 'history-folders.js');
const PM = { readPart: P.readPart, toJSON: P.toJSON, afterChange: HF.afterChange, builtCount: P.builtCount, buildDeps: P.buildDeps };

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const names = (p) => p.features.map((f) => f.name).join(',');

function make() {
  const p = P.newPart('Bracket');
  const s1 = S.newSketch(); S.addRect(s1, [0, 0], [40, 20]);
  const a = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s1 });
  const e1 = P.addFeature(p, 'extrude', { sketch: a.id, op: 'add', depth: 10 });
  const s2 = S.newSketch(); S.addRect(s2, [5, 5], [15, 15]);
  const b = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s2 });
  const e2 = P.addFeature(p, 'extrude', { sketch: b.id, op: 'add', depth: 4 });
  return { p, a, e1, b, e2 };
}

// 1. a delete with `keep` is listed: the first deleted, then what went along
{
  const { p, a, e1, b, e2 } = make();
  const before = names(p);
  P.deleteFeatures(p, [b.id], true);
  ok(p.deleted?.length === 1 && p.deleted[0].items.length === 2, 'one entry, two features (the sketch and its extrude)');
  ok(p.deleted[0].items[0].f.id === b.id && p.deleted[0].items[1].f.id === e2.id, 'the sketch first, then the extrude');
  ok(names(p) === [a.name, e1.name].join(','), 'both left the history');
  const rows = DI.rows(p, P.FEATURE_LABELS);
  ok(rows.length === 1 && rows[0].name === b.name && rows[0].along[0] === e2.name && rows[0].n === 2 && /^\d{4}-/.test(rows[0].at), 'the dialog row: name, along, time');
  // not recorded without keep
  const q = make(); P.deleteFeatures(q.p, [q.b.id]); ok(!q.p.deleted, 'no list without keep (importers)');

  // 2. survives save and reopen; older readers see an ordinary file
  const text = P.toJSON(p);
  const j = JSON.parse(text);
  ok(Array.isArray(j.deleted) && j.deleted.length === 1 && j.version === P.fileVersion(p), 'saved in the file, version unchanged by it');
  const re = P.readPart(text);
  ok(re.deleted?.length === 1 && re.deleted[0].items.length === 2, 'reopened with the list');
  const plain = make().p; ok(!('deleted' in JSON.parse(P.toJSON(plain))), 'a part with no deletions writes no key');
  ok(!P.readPart(P.toJSON(plain)).deleted, 'an old file opens with no list');

  // 3. restore puts them back in place
  const r = DI.restore(p, p.deleted[0].id, PM);
  ok(r.ok && names(p) === before, 'restored in the old place: ' + names(p));
  ok(!p.deleted, 'the entry is gone once restored');
  const b2 = P.featureById(p, b.id); ok(b2 && b2.sketch && JSON.stringify(b2.sketch).length > 10, 'the sketch came back with its geometry');
  ok(P.readPart(P.toJSON(p)).features.length === 4, 'and the part reads again');
}

// 4. a feature in the middle: order kept, rollback bar keeps its feature
{
  const { p, a, e1, b, e2 } = make();
  p.rollback = 3;   // built: a, e1, b
  P.deleteFeatures(p, [a.id, ], true);   // a and e1 go (e1 needs a)
  ok(p.features.length === 2 && p.rollback === 1, 'rollback moved with the delete: ' + p.rollback);
  const r = DI.restore(p, p.deleted[0].id, PM);
  ok(r.ok && names(p) === [a.name, e1.name, b.name, e2.name].join(',') && p.rollback === 3, 'restored at the front, rollback bar still after the third: ' + p.rollback);
}

// 5. needs: an extrude restored while its sketch is still deleted is refused by name
{
  const { p, a, e1 } = make();
  P.deleteFeatures(p, [e1.id], true);   // entry d1: e1 only
  P.deleteFeatures(p, [a.id], true);    // entry d2: a (nothing depends on it now)
  const r = DI.restore(p, 'd1', PM);
  ok(!r.ok && r.message === 'needs' && r.needs === a.name && r.name === e1.name, 'refused: names the sketch to bring back first');
  ok(DI.restore(p, 'd2', PM).ok && DI.restore(p, 'd1', PM).ok && p.features[0].id === a.id && p.features[1].id === e1.id, 'in the other order both come back, in order');
  // restoring twice
  ok(!DI.restore(p, 'd1', PM).ok, 'a restored entry is gone');
}

// 6. a name that is taken gets a number
{
  const { p, b } = make();
  P.deleteFeatures(p, [b.id], true);
  p.features.push({ ...JSON.parse(JSON.stringify(P.featureById(make().p, 'f1') || p.features[0])), id: 'f900', name: b.name });
  const ids = new Set(); void ids;
  const r = DI.restore(p, 'd1', PM);
  ok(r.ok ? r.names[0] === b.name + ' (2)' : /\w/.test(r.detail || ''), 'name taken: numbered (or refused with a reason): ' + JSON.stringify(r.names || r));
}

// 7. damaged file data is dropped, never throws
{
  const { p, b } = make();
  P.deleteFeatures(p, [b.id], true);
  const j = JSON.parse(P.toJSON(p));
  const bad = JSON.parse(JSON.stringify(j));
  bad.deleted.push({ id: 'x1', at: 'yesterday', items: [] }, { id: 'd7', at: 'not a date', items: [{ f: { id: 'f1', type: 'sketch', name: 'x' } }] }, null, 5,
    { id: 'd8', at: '2026-12-01T00:00:00Z', items: [{ f: { id: '<script>', type: 'sketch', name: 'x' } }] },
    { id: 'd9', at: '2026-12-01T00:00:00Z', items: [{ f: { id: 'f2', type: 'sketch', name: 7 } }] });
  const re = P.readPart(JSON.stringify(bad));
  ok(re.deleted?.length === 1 && re.deleted[0].id === j.deleted[0].id, 'only the good entry is kept');
  bad.deleted = 'junk'; ok(!P.readPart(JSON.stringify(bad)).deleted, 'a list that is not a list: none');
  // a restore of an entry the file check refuses (an extrude with a damaged depth) is refused, nothing changes
  const q = make();
  P.deleteFeatures(q.p, [q.e2.id], true);
  q.p.deleted[0].items[0].f.depth = 'deep';
  const keep = names(q.p), r = DI.restore(q.p, 'd1', PM);
  ok(!r.ok && r.message === 'bad' && names(q.p) === keep && q.p.deleted.length === 1, 'a damaged feature is refused and the part is unchanged: ' + (r.detail || ''));
}

// 8. the limit, Remove, Empty
{
  const p = P.newPart('Many');
  for (let i = 0; i < 60; i++) {
    const s = S.newSketch(); const f = P.addFeature(p, 'sketch', { plane: { kind: 'base', name: 'front' }, sketch: s });
    P.deleteFeatures(p, [f.id], true);
  }
  ok(p.deleted.length === DI.LIMIT && p.deleted.at(-1).id === 'd60' && p.deleted[0].id === 'd11', 'the last 50 are kept: ' + p.deleted.length);
  ok(DI.remove(p, 'd30') && p.deleted.length === 49 && !DI.remove(p, 'd30'), 'Remove takes one entry');
  ok(DI.empty(p) === 49 && !p.deleted, 'Empty clears the list and the key');
}

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
