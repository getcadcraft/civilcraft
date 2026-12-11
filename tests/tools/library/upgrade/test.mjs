#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * node tools/library/upgrade/test.mjs — queue grouping, gate pass and fail cases, generate + contact sheet, dry run changes nothing.
 * No database, no model, no network: fixtures in a temporary folder (LIBUP_STORE, LIBUP_ROWS). One throwaway builder (casework-base--zz-test-unit)
 * is written into the families folder and removed again.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'libup-test-'));
process.env.LIBUP_STORE = path.join(TMP, 'store');
const Q = await import('./queue.mjs');
const G = await import('./gate.mjs');
const C = await import('./churn.mjs');
const S = await import('../detail/lib/shapes.mjs');
const L = await import('../detail/lib/level.mjs');
const { finish } = await import('../detail/lib/item.mjs');

let pass = 0, failed = 0;
const ok = (what, cond, extra = '') => { if (cond) pass++; else { failed++; console.log('FAIL ' + what + (extra ? ' — ' + extra : '')); } };

/* grouping */
const key = (n, c = 'casework/base') => Q.familyOf(n, c).key;
ok('sizes of one cabinet are one family', key('Generic base cabinet, 36 in') === key('Generic base cabinet, 24 in'));
ok('size inside the first part is stripped', key('Generic 36 in range', 'appliances/residential') === key('Generic 30 in range', 'appliances/residential'));
ok('counts are stripped', key('Generic two-seat sofa', 'furniture/seating') === key('Generic three-seat sofa', 'furniture/seating'));
ok('case does not split a family', key('Generic French door refrigerator, 36 in') === key('Generic french door refrigerator, 33 in'));
ok('category splits a family', key('Generic bench, 48 in', 'site/landscape') !== key('Generic bench, 48 in', 'furniture/seating'));
ok('different objects differ', key('Generic top-freezer refrigerator, 30 in') !== key('Generic side-by-side refrigerator, 36 in'));
ok('3D is a word, not a size', Q.familyOf('Generic 3D printer, 12 in bed', 'printing/fixtures').title === '3d printer');
ok('thousands separator does not cut the name', key('Generic air handler 4,000 cfm', 'mechanical/equipment') === key('Generic air handler 800 cfm', 'mechanical/equipment'));

const row = (id, name, tris, extra = {}) => ({ id, name, slug: Q.slug(name), category: 'casework/base', kind: 'furniture', sha: 'x', tris, body: 'mesh', annotation: false, params: { width: 600 + id, depth: 600, height: 800 }, used: 0, installs: 0, seen: 0, ...extra });
const rows = [row(1, 'Generic base cabinet, 24 in', 12), row(2, 'Generic base cabinet, 36 in', 200), row(3, 'Generic base cabinet, 48 in', 900),
  row(4, 'Generic drawer unit, 18 in', 100, { used: 2 }), row(5, 'Generic wall unit, 18 in', 100), row(6, 'Generic note, north', 12, { annotation: true }), row(7, 'Generic big thing', 5000)];
let q = Q.buildQueue(rows);
ok('totals', q.totals.items === 7 && q.totals.belowItems === 4 && q.totals.belowFamilies === 3, JSON.stringify(q.totals));
ok('used families come first, then size', q.families[0].title === 'drawer unit' && q.families[1].title === 'base cabinet', q.families.map((f) => f.title).join());
ok('only items below the floor are queued', q.families[1].items.length === 2 && q.families[1].total === 3);
q = Q.buildQueue(rows, { families: { 'casework-base--drawer-unit': { status: 'parked' }, 'casework-base--base-cabinet': { status: 'staged' } } });
ok('staged and parked families are skipped', q.families.length === 1 && q.totals.skipped === 2);
ok('a family key cannot leave the staging folder', (() => { try { Q.stagingDir('../x'); return false; } catch { return true; } })());

/* the one detail setting */
ok('cap 10,000, floor 500, hard 15,000, 350 and 600 KB', L.TRIANGLE_CAP === 10000 && L.TRIANGLE_FLOOR === 500 && L.TRIANGLE_HARD === 15000 && L.WARN_BYTES === 350 * 1024 && L.MAX_BYTES === 600 * 1024);
ok('seg() is written for the 10,000 level', L.seg(16) === 16 && L.seg(1, 1) === 1);

/* gate */
const NAME = 'Generic base cabinet, 24 in';
const live = { format: 'cadcraft-library-item', format_version: 1, uuid: '00000000-0000-4000-8000-000000000000', version: 2, name: NAME, kind: 'furniture', category: 'casework/base',
  description: 'A cabinet.', maker: '', model: '', ifc: { class: 'IfcFurnishingElement', predefined: 'NOTDEFINED' },
  plan: { layers: [{ name: 'EQUIP', color: 7 }], entities: [{ type: 'poly', layer: 'EQUIP', color: null, closed: true, pts: [[-300, -600], [300, -600], [300, 0], [-300, 0]] }] },
  body: { type: 'box', x: -300, y: -600, z: 0, w: 600, d: 600, h: 800 }, clearances: [], params: { width: 600, depth: 600, height: 800, remarks: 'Generic size.' }, source_attrs: {}, license: { id: 'CC0-1.0' }, provenance: {} };
const shapes = (v) => {
  const m = new S.Mesh(), p = new S.Plan();
  m.part('carcass').rbox(-300, -600, 0, 300, 0, 800, 6, 6);
  m.part('knob').cyl([0, -600, 400], [0, -590, 400], 15, 15, 32, 3);
  p.rect(-300, -600, 300, 0).line(-300, -580, 300, -580, 'EQUIP-DETAIL').circle(0, -590, 15, 'EQUIP-DETAIL');
  return finish(v, { mesh: m, plan: p });
};
const good = shapes({ current: live });
const entry = { id: 1, name: NAME, changelog: 'Detailed.' };
const run = (item, e = entry, o) => G.gateItem(item, live, e, o);
let r = run(good);
ok('a good item passes', r.ok && r.triangles >= 500 && !r.warnings.length, r.errors.join('; ') + ' ' + r.triangles);
ok('server keys are removed, part colors are not saved', !('uuid' in good) && !('license' in good) && !('provenance' in good) && !('_parts' in JSON.parse(JSON.stringify(good))));
ok('coordinates are 0.1 mm', good.body.positions.every((c) => Math.abs(c * 10 - Math.round(c * 10)) < 1e-6));
const bad = (what, change, want, e = entry, o) => { const it = structuredClone(good); change(it); const x = run(it, e, o); ok(what, !x.ok && x.errors.some((s) => want.test(s)), x.errors.join('; ') || 'passed'); };
bad('renamed', (i) => { i.name = 'Generic other'; }, /name changed/);
bad('category changed', (i) => { i.category = 'casework/wall'; }, /category changed/);
bad('maker added', (i) => { i.maker = 'Acme'; }, /maker/);
bad('new field', (i) => { i.lod = 300; }, /new field/);
bad('dropped field', (i) => { delete i.ifc; }, /dropped|format/);
bad('params changed', (i) => { i.params.width = 700; }, /params.width/);
bad('wrong size', (i) => { i.body.positions = i.body.positions.map((c, k) => (k % 3 === 2 ? c * 1.5 : c)); }, /height/);
bad('moved', (i) => { i.body.positions = i.body.positions.map((c, k) => (k % 3 === 0 ? c + 200 : c)); }, /moved in x/);
bad('open surface', (i) => { i.body.indices = i.body.indices.slice(3); }, /watertight/);
bad('inside out', (i) => { const I = i.body.indices; for (let t = 0; t < I.length; t += 3) [I[t + 1], I[t + 2]] = [I[t + 2], I[t + 1]]; }, /inward/);
bad('outline-only plan', (i) => { i.plan.entities = i.plan.entities.slice(0, 1); }, /outline/);
bad('empty body', (i) => { i.body = { type: 'mesh', positions: [0, 0, 0, 0, 0, 0, 0, 0, 0], indices: [0, 1, 2] }; }, /no width/);
bad('no changelog', () => {}, /changelog/, { id: 1, name: NAME });
bad('over 600 KB', () => {}, /limit 600 KB/, entry, { bytes: L.MAX_BYTES + 1 });
r = run(good, entry, { bytes: L.WARN_BYTES + 1 });
ok('over 350 KB warns and passes', r.ok && r.warnings.length === 1);
bad('wrong family', () => {}, /not in this family/, entry, { family: 'casework-base--drawer-unit' });

/** The good item with extra closed boxes inside it: 12 triangles each. */
const padded = (boxes) => { const it = structuredClone(good); const m = new S.Mesh(), p = m.part('fill'); for (let i = 0; i < boxes; i++) p.box(-200 + (i % 20) * 10, -400, 100 + Math.floor(i / 20) * 10, -195 + (i % 20) * 10, -395, 105 + Math.floor(i / 20) * 10);
  const b = m.build().body, off = it.body.positions.length / 3; it.body.positions = it.body.positions.concat(b.positions); it.body.indices = it.body.indices.concat(b.indices.map((i) => i + off)); return it; };
const why = { ...entry, over_cap: 'Sixty identical drawers, each with its own pull.' };
const roomy = { bytes: 100000 };
const over = padded(800), huge = padded(1300);
ok('over 10,000 triangles fails without a reason', run(over, entry, roomy).errors.some((s) => /cap 10000/.test(s)), run(over, entry, roomy).errors.join());
ok('a reasoned exception passes with a warning', run(over, why, roomy).ok && run(over, why, roomy).warnings.length === 1, run(over, why, roomy).errors.join());
ok('15,000 is a hard limit', run(huge, why, roomy).errors.some((s) => /hard limit/.test(s)), run(huge, why, roomy).errors.join());

const small = structuredClone(good);
{ const m = new S.Mesh(); m.part('a').box(-300, -600, 0, 300, 0, 800); small.body = m.build().body; }
ok('under 500 triangles fails', run(small).errors.some((s) => /floor/.test(s)));
const basic = { ...entry, basic: 'A plain plinth block: it has no other parts.' };
ok('a stated basic object passes', run(small, basic).ok, run(small, basic).errors.join());
ok('a one-word excuse does not', !run(small, { ...entry, basic: 'simple' }).ok);
const crafted = path.join(HERE, '../seed/crafted');
for (const f of fs.readdirSync(crafted).filter((x) => x.endsWith('.item.json'))) {
  // the hand-crafted examples are older than the size rules: everything but those rules must pass
  const it = JSON.parse(fs.readFileSync(path.join(crafted, f), 'utf8'));
  const x = G.gateItem(it, it, { name: it.name, changelog: 'c' });
  ok('crafted example passes the shape checks: ' + f, x.errors.every((s) => /triangles|KB/.test(s)), x.errors.join('; '));
}

/* generate + gate + contact sheet, with a throwaway builder */
const BUILDER = `import { Mesh, Plan } from '../lib/shapes.mjs';
import { finish } from '../lib/item.mjs';
export const changelog = 'Rounded carcass, door and pull.';
export function build(v) {
  const m = new Mesh(), p = new Plan(), x = v.w / 2, { seg } = v.detail;
  m.part('carcass', '#d0c8b8').rbox(-x, -v.d + 40, v.z0, x, 0, v.z0 + v.h, 6, seg(6));
  m.part('door', '#e8e0d0').rbox(-x + 3, -v.d + 20, v.z0 + 100, x - 3, -v.d + 39, v.z0 + v.h - 3, 5, seg(4));
  m.part('pull', '#888888').cyl([-60, -v.d + 6, v.z0 + 600], [60, -v.d + 6, v.z0 + 600], 6, 6, seg(24), 2).cyl([-45, -v.d + 6, v.z0 + 600], [-45, -v.d + 21, v.z0 + 600], 4).cyl([45, -v.d + 6, v.z0 + 600], [45, -v.d + 21, v.z0 + 600], 4);
  m.part('toe kick', '#444444').rbox(-x + 20, -v.d, v.z0, x - 20, -v.d + 45, v.z0 + 90, 4, seg(3));
  p.rect(-x, -v.d + 40, x, 0).rect(-x + 3, -v.d + 20, x - 3, -v.d + 39, 'EQUIP-DETAIL').line(-60, -v.d, 60, -v.d, 'EQUIP-DETAIL').swing(-x, -v.d + 20, v.w, 19);
  return finish(v, { mesh: m, plan: p });
}
`;
const fam = 'casework-base--zz-test-unit';
const builderFile = path.join(Q.FAMILIES, fam + '.mjs');
const items = [1, 2, 3].map((id) => {
  const w = 300 + id * 150;
  const it = { ...structuredClone(live), name: `Generic zz test unit, ${id}`, params: { width: w, depth: 600, height: 800, remarks: 'Generic size.' }, body: { type: 'box', x: -w / 2, y: -600, z: 0, w, d: 600, h: 800 } };
  const file = path.join(TMP, `live-${id}.json`); fs.writeFileSync(file, JSON.stringify(it));
  return { ...row(id, it.name, 12), file, params: it.params, bbox: Q.bbox(it.body), item: it };
});
try {
  fs.writeFileSync(builderFile, BUILDER, { flag: 'wx' });
  Q.writeBrief({ key: fam, title: 'zz test unit', category: 'casework/base', items });
  execFileSync('node', [path.join(HERE, 'generate.mjs'), fam, '--render'], { env: process.env, stdio: 'pipe' });
  const dir = Q.stagingDir(fam);
  const g = G.gateFamily(fam, Object.fromEntries(items.map((i) => [i.id, { name: i.item.name, kind: 'furniture', category: 'casework/base', item: i.item }])));
  ok('generated variants pass the gate', g.passed === 3, g.items.map((i) => i.errors?.join('; ')).join(' | '));
  ok('three renders', fs.readdirSync(path.join(dir, 'renders')).length === 3);
  execFileSync('node', [path.join(HERE, 'sheet.mjs'), fam], { env: process.env, stdio: 'pipe' });
  ok('contact sheet written', ['index.html', 'sheet.png'].every((f) => fs.existsSync(path.join(process.env.LIBUP_STORE, 'review', fam, f))));
} finally { fs.rmSync(builderFile, { force: true }); }

/* churn rules and the dry run */
const base = { stopFile: false, releaseStop: false, elapsedMs: 0, hours: 4, done: 0, families: 3, free: 21, minFree: 10 };
ok('nothing stops a fresh run', C.stopReason(base) === null);
ok('STOP file', /STOP/.test(C.stopReason({ ...base, stopFile: true })));
ok('release flag', /release/.test(C.stopReason({ ...base, releaseStop: true })));
ok('low disk', /low disk/.test(C.stopReason({ ...base, free: 9.9 })));
ok('family cap', /cap/.test(C.stopReason({ ...base, done: 3 })));
ok('hours', /budget/.test(C.stopReason({ ...base, elapsedMs: 3.5 * 3600_000 })));
ok('floor defaults to 10 GB, publish off', C.parseOpts([]).minFreeGb === 10 && C.parseOpts([]).publish === false && C.parseOpts(['--min-free-gb=25']).minFreeGb === 25);
const args = C.stageArgs('p', 's');
ok('stage args: sonnet, no MCP, no persistence, turn cap', args.includes('sonnet') && args.includes('--strict-mcp-config') && args.includes('--no-session-persistence') && args.includes('--max-turns') && args.includes('WebFetch') && !C.stageArgs('p', 's', { web: false }).includes('WebFetch'));
ok('the agent file is there and names the cap', C.agentText().includes('build(v)') && C.agentText().includes('10,000'));

const store = path.join(TMP, 'drystore'), rowsFile = path.join(TMP, 'rows.json'), sentinel = path.join(TMP, 'claude-was-run');
fs.writeFileSync(rowsFile, JSON.stringify(rows));
fs.mkdirSync(path.join(TMP, 'bin'));
fs.writeFileSync(path.join(TMP, 'bin/claude'), `#!/bin/sh\ntouch ${sentinel}\n`, { mode: 0o755 });
const stat = (f) => { try { const s = fs.statSync(f); return s.size + ':' + s.mtimeMs; } catch { return 'none'; } };
const watched = ['logs/library-upgrade.log', 'tmp/library-upgrade.lock', 'storage/library-upgrade/state.json', 'storage/library-upgrade', 'tools/library/detail/families'].map((f) => path.join(Q.ROOT, f));
const before = watched.map(stat).join();
const out = execFileSync('node', [path.join(HERE, 'churn.mjs'), '--dry-run', '--publish', '--families=2'], { env: { ...process.env, LIBUP_STORE: store, LIBUP_ROWS: rowsFile, PATH: path.join(TMP, 'bin') + ':' + process.env.PATH }, encoding: 'utf8' });
ok('dry run names the families', /would upgrade casework-base--drawer-unit/.test(out), out);
ok('dry run starts no model', !fs.existsSync(sentinel));
ok('dry run writes nothing', !fs.existsSync(store) && watched.map(stat).join() === before);

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
