#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * test-thread-sizes.mjs — 0.14 MW.508: thread sizes of your own (thread-sizes.js, threads.js).
 *   - a size of your own builds the same geometry as a built-in size with the same numbers (M10 as typed, 1/4-20 as threads
 *     per inch), Fit to the face finds it, the callout writes the name given, a modelled thread is cut with its pitch;
 *   - the list round-trips through the file; same names are replaced or kept; a file that is not a list is refused in words;
 *   - a part carries the sizes its threads use and rebuilds with an empty list; unused sizes are not carried;
 *   - values that cannot be built are refused with the reason.
 *   node tools/partcraft-test/test-thread-sizes.mjs [--verbose]    (or runThreadSizeTests() from bin/test-partcraft.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const DEV = path.join(REPO, 'public_html/assets/apps/partcraft/dev/');

export async function runThreadSizeTests({ ok, section, M = null }) {
  const I18N = await import(DEV + 'i18n.js');
  I18N.init({ locale: 'en', strings: JSON.parse(fs.readFileSync(DEV + 'lang/en.json', 'utf8')) });
  const F = await import(path.join(HERE, 'fixtures.mjs'));
  const TH = await import(DEV + 'threads.js'), K = await import(DEV + 'kernel.js'), P = await import(DEV + 'part.js'), S = await import(DEV + 'sketch.js');
  const TS = await import(DEV + 'thread-sizes.js');
  if (!M) { const { default: Module } = await import(path.join(REPO, 'public_html/assets/vendor/manifold-3d/current/manifold.js')); M = await Module(); M.setup(); }
  const near = (a, b, t) => Math.abs(a - b) <= t;
  ok(TS.SIZE_FORMS.every((f) => !TH.TAPER_FORMS.includes(f)), 'no sizes of your own for the taper pipe families (0.15 MW.761)');
  const boss = (thread, dia) => {
    const part = P.newPart('Boss'); const b = F.blockSketch(40, 40);
    const s1 = P.addFeature(part, 'sketch', { plane: { kind: 'base', name: 'top' }, sketch: b.sk });
    const e1 = P.addFeature(part, 'extrude', { sketch: s1.id, depth: 10 });
    const sk = S.newSketch(); S.addCircle(sk, [20, 20], dia / 2);
    const s2 = P.addFeature(part, 'sketch', { plane: { kind: 'face', feature: e1.id, face: 'end' }, sketch: sk });
    P.addFeature(part, 'extrude', { sketch: s2.id, depth: 20 });
    const r0 = K.regenerate(part, M);
    const cyl = r0.faces.find((f) => f.type === 'cylinder');
    const th = P.addFeature(part, 'thread', { faces: [{ name: cyl.name, at: cyl.at }], ...thread });
    return { part, th, r0 };
  };
  const mine = { name: 'Shop 11×1.25', form: 'iso', d: 11, pitch: 1.25, unit: 'mm', starts: 1, note: 'shaft of the jig' };

  section('thread sizes: a size of your own is used like a built-in size');
  TS.resetSizes();
  {
    const r = TS.saveSize(mine);
    ok(r.ok && TS.getList().length === 1 && TH.THREAD_TABLES.iso['Shop 11×1.25'][0] === 11 && TH.THREAD_TABLES.iso['Shop 11×1.25'][1] === 1.25, 'added to the list and into the iso table');
    ok(TH.sizeFor('iso', 11, true) === 'Shop 11×1.25', 'Fit to the face picks it for a Ø11 shaft');
    const b = boss({ form: 'iso', size: 'auto', modelled: true, clearance: 0.1 }, 11);
    const res = K.regenerate(b.part, M), rec = res.threads.get(b.th.id);
    ok(res.results.get(b.th.id).status === 'ok' && rec.modelled && near(rec.list[0].pitch, 1.25, 1e-12), 'a modelled thread builds with the pitch 1.25 ' + (res.results.get(b.th.id).message || ''));
    ok(rec.callout.startsWith('Shop 11×1.25 - 6g') && !/×1\.25×/.test(rec.callout), 'the note reads the name: "' + rec.callout + '"');
    ok(b.r0.stats.volume - res.stats.volume > 50, 'material was cut');
    // the same numbers as a built-in size give the same geometry
    TS.saveSize({ name: 'My M10', form: 'iso', d: 10, pitch: 1.5 });
    const a = K.regenerate(boss({ form: 'iso', size: 'My M10', modelled: true, clearance: 0.1 }, 10).part, M), c = K.regenerate(boss({ form: 'iso', size: 'M10', modelled: true, clearance: 0.1 }, 10).part, M);
    ok(near(a.stats.volume, c.stats.volume, 1e-9) && a.stats.triangles === c.stats.triangles, `M10 typed (${a.stats.volume.toFixed(4)}) = built-in M10 (${c.stats.volume.toFixed(4)})`);
    // inch: threads per inch, converted in one place
    TS.saveSize({ name: 'My quarter', form: 'unc', d: 0.25 * 25.4, pitch: 20, unit: 'tpi' });
    const g1 = TH.threadDims('unc', 'My quarter'), g2 = TH.threadDims('unc', '1/4-20 UNC');
    ok(['d', 'p', 'd1', 'd2', 'depth'].every((k) => near(g1[k], g2[k], 1e-12)) && TS.pitchMm({ unit: 'tpi', pitch: 20 }) === 25.4 / 20, '1/4-20 as threads per inch has the dimensions of the built-in 1/4-20 UNC (1e-12 mm)');
    ok(TH.sizeFor('unc', 6.35, true) !== null && TH.threadCallout('unc', 'My quarter', { external: true, length: 10 }).startsWith('My quarter - 2A'), 'and its callout reads its name');
    const cs = TH.profileCorners('unc', 'My quarter'), cb = TH.profileCorners('unc', '1/4-20 UNC');
    ok(cs.length === cb.length && cs.every((q, i) => near(q[0], cb[i][0], 1e-12) && near(q[1], cb[i][1], 1e-12)), 'its profile equals the built-in profile');
  }

  section('thread sizes: refused with the reason');
  {
    const no = (o) => TS.checkSize({ ...mine, name: 'X', ...o }, ['Taken']);
    const big = no({ d: 10, pitch: 20 });
    ok(big.error && /20 mm is not smaller than the diameter 10 mm/.test(big.error), 'pitch 20 on 10 mm: ' + big.error);
    ok(TS.checkSize({ ...mine, name: 'Y', d: 6.35, pitch: 20, unit: 'tpi', form: 'unc' }).entry?.unit === 'tpi', 'a pitch in threads per inch is accepted')
    ok(no({ d: 10, pitch: 9, form: 'tr' }).error?.includes('quarter'), 'a depth that leaves no core: ' + no({ d: 10, pitch: 9, form: 'tr' }).error);
    // 0.16 MW.1105: the lead may be up to π × d (45° at the outside diameter); it was "below d" before
    ok(!no({ d: 10, pitch: 4, starts: 3 }).error && !no({ d: 20, pitch: 5, starts: 8, name: 'Worm' }).error, 'lead 12 on Ø10 and lead 40 on Ø20 (32°) are accepted');
    const exact = no({ d: 20, pitch: Math.PI * 20 / 8, starts: 8 }), over = no({ d: 20, pitch: 8, starts: 8 }), tiny = no({ d: 20, pitch: Math.PI * 20 / 8 * 1.0001, starts: 8 });
    ok(!exact.error && /lead 64 mm/.test(over.error || '') && /at most 62\.83/.test(over.error) && /45°/.test(over.error) && tiny.error, 'exactly 45° (lead 62.832 on Ø20) is accepted; pitch 8 × 8 starts (lead 64) and a hair above 45° are refused in words: ' + over.error);
    ok(TS.checkSize({ ...mine, name: 'Own40', d: 20, pitch: 5, starts: 8 }).entry?.starts === 8, 'a size of your own at lead 40 is accepted');
    ok(/built-in/.test(no({ name: 'M10' }).error || ''), 'a built-in name is refused');
    ok(/already/.test(no({ name: 'Taken' }).error || ''), 'a name taken is refused');
    ok(!!no({ name: '  ' }).error && !!no({ form: 'sq' }).error && !!no({ d: -1 }).error && !!no({ pitch: NaN }).error && !!no({ starts: 99 }).error && !!no({ unit: 'cm' }).error && !!TS.checkSize(null).error, 'empty name, a form with no table, bad numbers, bad unit refused');
    const before = TS.getList().length;
    ok(TS.saveSize(mine).error?.includes('already') && TS.getList().length === before, 'the same name twice: refused, list unchanged');
  }

  section('thread sizes: the file');
  {
    const text = TS.listText();
    const j = JSON.parse(text);
    ok(j.format === 'partcraft-thread-sizes' && j.version === 1 && j.sizes.length === 3 && j.sizes[0].name === 'Shop 11×1.25', 'one JSON file: format, version, sizes');
    const r = TS.readListText(text);
    ok(r.sizes?.length === 3 && JSON.stringify(r.sizes) === JSON.stringify(TS.getList()), 'it round-trips');
    ok(/not a list/.test(TS.readListText('{"a":1}').error) && /not a list|readable/.test(TS.readListText('nope').error) && /not a list/.test(TS.readListText('[1]').error) && /version/.test(TS.readListText('{"format":"partcraft-thread-sizes","version":9,"sizes":[]}').error), 'files that are not lists are refused in words');
    ok(/Bad.*cannot be used/.test(TS.readListText(JSON.stringify({ format: 'partcraft-thread-sizes', version: 1, sizes: [{ ...mine, name: 'Bad', pitch: 30 }] })).error), 'a bad size in a file is named');
    const keep = { ...mine, d: 12, pitch: 1.75 };
    ok(TS.clashes([keep, { ...mine, name: 'New one' }]).join() === 'Shop 11×1.25', 'the same names are found');
    let m = TS.mergeSizes([keep, { ...mine, name: 'New one' }], false);
    ok(m.added === 1 && m.kept === 1 && m.replaced === 0 && TS.getList().find((e) => e.name === mine.name).d === 11 && TS.getList().length === 4, 'keep: one entry stays, the new name is added');
    m = TS.mergeSizes([keep], true);
    ok(m.replaced === 1 && TS.getList().find((e) => e.name === mine.name).d === 12 && TS.getList().filter((e) => e.name === mine.name).length === 1, 'replace: the entry takes the file\'s numbers');
    TS.saveSize(mine, TS.getList().findIndex((e) => e.name === mine.name));
    // opening the same file again → names clash; keep leaves one entry
    m = TS.mergeSizes(TS.readListText(text).sizes, false);
    ok(m.added === 0 && m.kept === 3 && TS.getList().length === 4, 'the same file again: nothing new, all kept');
  }

  section('thread sizes: with the part');
  {
    const b = boss({ form: 'iso', size: 'Shop 11×1.25', modelled: true, clearance: 0.1 }, 11);
    const used = TS.usedSizes(b.part);
    ok(used.length === 1 && used[0].name === 'Shop 11×1.25', 'the part carries only the size it uses');
    const text = P.toJSON(b.part);
    const j = JSON.parse(text);
    ok(j.threadSizes?.length === 1 && j.threadSizes[0].pitch === 1.25, 'the part file has threadSizes');
    const autoPart = boss({ form: 'iso', size: 'auto' }, 11).part;
    ok(TS.usedSizes(autoPart).length === TS.getList().filter((e) => e.form === 'iso').length && TS.usedSizes(autoPart).some((e) => e.name === 'Shop 11×1.25'), 'a thread on Fit to the face carries the sizes of its form');
    const plain = JSON.parse(P.toJSON(boss({ form: 'iso', size: 'M10' }, 10).part));
    ok(plain.threadSizes === undefined, 'a part with built-in sizes has none');
    const want = K.regenerate(b.part, M).stats.volume;
    // another computer: an empty list
    TS.resetSizes();
    ok(!('Shop 11×1.25' in TH.THREAD_TABLES.iso), 'the list is empty here');
    const back = P.readPart(text);
    const rb = K.regenerate(back, M), tid = back.features.find((f) => f.type === 'thread').id;
    ok(rb.results.get(tid).status === 'ok' && near(rb.stats.volume, want, 1e-9) && TH.USER_SIZES.get('Shop 11×1.25').where === 'part', 'it opens and rebuilds with the same volume; the size shows as kept in the part');
    ok(TS.getList().length === 0, 'and the list is untouched');
    ok(JSON.parse(P.toJSON(back)).threadSizes?.[0].name === 'Shop 11×1.25', 'saving it again keeps the size');
    // a damaged carried list
    const bad = JSON.parse(text); bad.threadSizes[0].pitch = 40;
    let msg = ''; try { P.readPart(JSON.stringify(bad)); } catch (e) { msg = e.message; }
    ok(/cannot be used/.test(msg), 'a damaged carried size is refused in words: ' + msg);
    const missing = JSON.parse(text); delete missing.threadSizes; TS.resetSizes();
    msg = ''; try { P.readPart(JSON.stringify(missing)); } catch (e) { msg = e.message; }
    ok(msg.length > 0, 'without the carried size the thread size is unknown (refused): ' + msg);
  }
  TS.resetSizes();

  section('thread sizes: photographic filter family (0.15 MW.665)');
  {
    const t = TH.THREAD_TABLES.photo;
    ok(TH.THREAD_FORMS.includes('photo') && Object.values(t).every(([d, p]) => p === (d >= 86 ? 1 : d <= 35.5 || d === 39 || d === 40.5 ? 0.5 : 0.75)), 'the pitch of every filter size');
    ok(TH.sizeFor('photo', 52, true) === 'M52×0.75' && TH.sizeFor('photo', 49, false) === 'M49×0.75' && TH.sizeFor('photo', 200, true) === null, 'Fit to the face: Ø52 shaft, Ø49 bore, none at Ø200');
    ok(Object.entries(t).every(([k, [d, p]]) => TH.sizeFor('photo', d, true) === k && TH.sizeFor('photo', d - 1.082532 * p, false) === k), 'every size is found from its shaft and from a bore at its minor diameter');
    const g = TH.threadDims('photo', 'M52×0.75'), m = TH.tableDims('iso', 52, 0.75);
    ok(['d', 'p', 'd1', 'd2', 'depth'].every((k) => g[k] === m[k]), 'the ISO metric profile');
    ok(TH.threadCallout('photo', 'M52×0.75', { external: true, length: 5 }) === 'M52×0.75, thread 5 long', 'callout: ' + TH.threadCallout('photo', 'M52×0.75', { external: true, length: 5 }));
    const b = boss({ form: 'photo', size: 'auto', modelled: true, clearance: 0.05 }, 30);
    const res = K.regenerate(b.part, M), r = res.results.get(b.th.id), rec = res.threads.get(b.th.id);
    ok(r.status === 'ok' && rec.callout.startsWith('M30×0.5') && b.r0.stats.volume - res.stats.volume > 1, 'a modeled M30×0.5 is cut ' + (r.message || ''));
    const text = P.toJSON(b.part), back = P.readPart(text);
    ok(P.fileVersion(b.part) >= 68 && back.features.at(-1).form === 'photo' && back.features.at(-1).size === 'auto', 'saved as version ' + P.fileVersion(b.part) + ' and read back');
    // a size of your own with a filter's name, made before this family, still works
    ok(TS.saveSize({ name: 'M52×0.75', form: 'iso', d: 52, pitch: 0.75 }).ok, 'a size of your own may carry the same name');
    TS.resetSizes();
  }

  section('thread sizes: a class of your own (0.16)');
  {
    const base = { name: 'M10 fine fit', form: 'iso', d: 10, pitch: 1.25 };
    const co = (o) => TH.threadCallout('iso', 'M10 fine fit', { external: o.ext, length: 20 });
    ok(TS.saveSize(base).ok && co({ ext: true }) === 'M10 fine fit - 6g, thread 20 long' && co({ ext: false }).includes(' - 6H,'), 'no class fields: the form\'s class, as before: ' + co({ ext: true }));
    ok(!('clsExt' in TS.getList()[0]) && !JSON.stringify(JSON.parse(TS.listText()).sizes[0]).includes('cls'), 'absent fields stay absent in the list and the file');
    ok(TS.saveSize({ ...base, clsExt: '4g6g', clsInt: '5H' }, 0).ok, 'both classes accepted');
    ok(co({ ext: true }) === 'M10 fine fit - 4g6g, thread 20 long' && co({ ext: false }) === 'M10 fine fit - 5H, thread 20 deep', 'callout: ' + co({ ext: true }) + ' | ' + co({ ext: false }));
    ok(TH.threadName('iso', 'M10 fine fit', true) === 'M10 fine fit', 'the name has no class');
    ok(TS.saveSize({ ...base, clsExt: '  ', clsInt: '5H' }, 0).ok && co({ ext: true }).includes(' - 6g,') && co({ ext: false }).includes(' - 5H,'), 'an empty shaft class falls back to 6g');
    ok(TS.saveSize({ ...base, clsExt: 'None', clsInt: '5H' }, 0).ok && TS.getList()[0].clsExt === TS.NO_CLASS && co({ ext: true }) === 'M10 fine fit, thread 20 long', 'none: ' + co({ ext: true }));
    for (const bad of ['<b>', '1234567890123', '-x', 'a;b', 'a\nb', 5, {}]) {
      const r = TS.checkSize({ ...base, clsInt: bad });
      ok(r.error && /Class in a bore/.test(r.error), 'refused: ' + JSON.stringify(bad) + ' → ' + r.error);
    }
    ok(TS.checkSize({ ...base, clsExt: '123456789012' }).entry?.clsExt === '123456789012' && TS.checkSize({ ...base, clsExt: 'h6 / 5g' }).entry, '12 characters and a slash are accepted');
    const before = TS.getList().length; TS.saveSize({ ...base, clsExt: '<b>' }, 0); ok(TS.getList().length === before && TS.getList()[0].clsExt === TS.NO_CLASS, 'a refused edit saves nothing');
    // inch left-hand thread: LH after an own class and after the name when none
    ok(TS.saveSize({ name: 'My inch', form: 'unc', d: 6, pitch: 20, unit: 'tpi', clsExt: '3A', clsInt: 'none' }).ok, 'an inch size with a class');
    const lh = (ext) => TH.threadCallout('unc', 'My inch', { external: ext, length: 10, hand: 'left' });
    ok(lh(true).includes(' - 3A LH,') && lh(false) === 'My inch LH, thread 10 deep', 'LH kept: ' + lh(true) + ' | ' + lh(false));
    ok(TH.threadCallout('iso', 'M10', { external: true, length: 20 }) === 'M10×1.5 - 6g, thread 20 long' && TH.threadCallout('iso', 'M10', { external: false, length: 20 }).includes(' - 6H,'), 'a built-in size keeps 6g / 6H');
    // list file, part, worker data
    TS.saveSize({ ...base, clsExt: '4g6g', clsInt: '5H' }, 0);
    const text = TS.listText(), back = TS.readListText(text);
    ok(back.sizes?.[0].clsExt === '4g6g' && back.sizes[0].clsInt === '5H' && JSON.parse(text).version === 1, 'file round trip, version 1');
    const old = JSON.stringify({ format: TS.FILE_FORMAT, version: 1, sizes: [{ name: 'Old', form: 'iso', d: 8, pitch: 1, unit: 'mm', starts: 1, note: '' }] });
    ok(TS.readListText(old).sizes?.[0] && !('clsExt' in TS.readListText(old).sizes[0]), 'a 0.15-shaped entry reads as before');
    ok(TS.allSizes().find((e) => e.name === 'M10 fine fit').clsExt === '4g6g', 'sizes handed to the worker carry the classes');
    const b = boss({ form: 'iso', size: 'M10 fine fit' }, 10);
    const res = K.regenerate(b.part, M), rec = res.threads.get(b.th.id);
    ok(rec.callout.includes(' - 4g6g,'), 'a thread on a shaft: ' + rec.callout);
    const pj = P.toJSON(b.part);
    ok(JSON.parse(pj).threadSizes[0].clsExt === '4g6g', 'the part carries the class');
    TS.resetSizes();
    const p2 = P.readPart(pj);
    ok(K.regenerate(p2, M).threads.get(p2.features.at(-1).id).callout.includes(' - 4g6g,'), 'opened with an empty list the callout still reads 4g6g');
    TS.resetSizes();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const VERBOSE = process.argv.includes('--verbose');
  let pass = 0, fail = 0;
  const ok = (c, m) => { if (c) { pass++; if (VERBOSE) console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
  const section = (t) => console.log('\n== ' + t);
  await runThreadSizeTests({ ok, section });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
