/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ps-panel.js — the print stage card (roadmap PS.1): add things from the Library, lay them out on the bed, press Send to 3D printer.
 * No exporting and no second program: the app's own view is the stage and its own tools move things. Imports only lib/printstage; the
 * page's DOM helper, words and model come from the app (`host`), so the copy in each app is byte-identical (tools/printstage/sync.mjs).
 *
 *   printStagePanel(host) → { panel({ small }) → [nodes] (small: only the Send row, so the bed can be seen), refresh(), addItem(uuid, version) → Promise, link }
 *   host = {
 *     el(tag, props, …children), t(key, fills)
 *     cls: { block, note, head, btn, primary, link, select, input, error, list, row, field, check, send }
 *     objects() → [{ id, name, min: [x, y, z], max: [x, y, z] }]    mm, what is on the stage now
 *     plate() → [[x, y, z] ×3 …]                                    mm, every triangle that prints
 *     place(name, tris, { scale, at: [x, y] }) → id                 one undo step; tris mm, standing on 0, centred on the origin
 *     moveTo(id, x, y) · drop(id) · rescale(id, factor) · remove(id) · select(id)   one undo step each
 *     batch(label, fn)                                              several of those as one undo step
 *     showBed(bed | null)                                           draws the bed in the view and frames it
 *     manifold() → Promise<module>                                  manifold-3d, set up
 *     fetchFn, serial (optional), load(key) → any, save(key, value)
 *     worker (optional): { url, manifoldUrl }                       CadCraft basic slices on a worker thread (ps-worker.js)
 *     download(name, text, type), print(text), fileName(), confirm(paragraphs[], { title, yes }?) → Promise<boolean>, rerender()
 *     plates (optional: several plates, ps-plates.js): { get(), set(value) — kept with the model; trisOf(ids), looseTris() → tris mm;
 *       draw(bed, { fit }); zip(files) → bytes; threeMF(tris, name, extra, modifiers) → bytes }. Without it the card has the one bed.
 *     threeMF (optional, a host without plates): the same maker as plates.threeMF. "Save as 3MF" shows when either is given.
 *     objectTris (optional): (id) → that object's triangles, so a thing on the bed can mark a stronger region (MW.647) and its
 *     flat faces can be checked for corners that may lift (MW.880)
 *     revision (optional): () → a number or text that changes whenever any triangle may have; without it they are read every time
 *     extras (optional): { get(), set(value) } keeps vase mode, pauses and regions with the model; without it they last as long as the card
 *     showRegions (optional): ([{ min, max }]) draws the region boxes in the view
 *     partSet (optional): { get() → { name, settings } | null, set(set | null) } — the named settings kept with the model's file (MW.788)
 *   }
 * Safety, by construction: nothing connects or sends until a button is clicked; sending shows what will happen and asks; a plate off
 * the bed is refused by the panel and again by the slicer; numbers are held in range by cleanJob.
 * Words: keys ps.* (tools/printstage/lang.mjs).
 * Another way of printing is an add-on of its own (resin: slicer-resin): it adds { id, label, build(ctx) → [nodes] } to window.ccPrintBlocks. Chosen in the card's
 * "Printing with" row, its block replaces the settings, printer and send rows; the library and the bed stay. ctx: { host, el, t, C, small, say, plateSolid, checkPlate, arrange,
 * fitScale, useBed(bed), bed() } (the add-on brings its own words).
 */
import { PRINTERS, MATERIALS, QUALITIES, cleanJob, defaultStart, defaultEnd, defaultPause, pauseLines } from './ps-profiles.js';
import { arrange, fitScale, checkPlate } from './ps-arrange.js';
import { BASIC, slicers, availability, runEngine, studioRun, readGcode } from './ps-engines.js';
import { parseLayers, drawLayer } from './ps-preview.js';
import { KINDS, cleanPrinterLink, sendNetwork, testLink, MarlinLink } from './ps-send.js';
import { searchItems, loadItem, itemTris } from './ps-library.js';
import { plateSolid } from './ps-slice.js';
import { settingsParts } from './ps-settings.js';
import { cleanExtras, prepare, boxTris, regionBox, planView, dragBox } from './ps-extras.js';
import { pocketTops } from './ps-slice.js';
import { footprint, cornersMayLift } from './ps-corners.js';
import { colorCount, purgeEstimate, cleanPurge } from './ps-purge.js';
import { cleanSets, cleanSet, cleanSettings, cleanName, putSet, removeSet, setState } from './ps-sets.js';

const LIFT_RATIO = 3;   // a part taller than this many times its narrower footprint side gets the "may lift off the bed" line
import { stlBinary } from './ps-engines.js';
import { plateView, cleanPlates, arrangePlates, parkSpots, plateOf, plateOrigin, bedsOf, bedAt, MAX_PLATES, DEFAULT_GAP } from './ps-plates.js';

export function printStagePanel(raw) {
  // with several plates, everything below sees the current plate only, in its own coordinates (ps-plates.js)
  const host = raw.plates ? plateView(raw, () => bedsNow()) : raw;
  const { el, t } = host;
  const C = host.cls;
  let job = cleanJob(host.load('job'));
  // a typed wall count of the person's own (1 to 8); null = as Quality says, and then it is not saved with the job
  const wallsOf = (v) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Math.min(8, Math.max(1, Math.round(Number(v)))));
  let ownWalls = wallsOf(host.load('job')?.walls);
  let printer = cleanPrinterLink(host.load('printer'));
  let chosen = host.load('engine') || BASIC.id, engineState = {};
  let preview = null;   // { pv, sig, layer } of the last slice
  let tech = host.load('tech') || 'fdm';
  let results = null, query = '', busy = null, message = null, progress = null, abort = null, linkNote = null;
  const log = [];
  const link = new MarlinLink({ serial: host.serial || null, onLine: (l) => { log.push(l); if (log.length > 12) log.shift(); }, onState: () => host.rerender() });

  const KEYS = ['pauseGcode', 'printer', 'material', 'quality', 'infill', 'supports', 'supportStyle', 'skirt', 'brim', 'bridges', 'seam', 'start', 'end', 'bed'];
  const setJob = (patch) => {
    // changing the printer moves the start and end G-code to the new printer's own, unless the person had edited them
    const move = patch.printer && patch.printer !== job.printer ? { start: job.start === defaultStart(job.printer) ? undefined : job.start, end: job.end === defaultEnd(job.printer) ? undefined : job.end, pauseGcode: job.pauseGcode === defaultPause(job.printer) ? undefined : job.pauseGcode } : {};
    ownWalls = 'walls' in patch ? wallsOf(patch.walls) : ownWalls;
    job = cleanJob({ ...Object.fromEntries(KEYS.map((k) => [k, job[k]])), ...move, ...patch, walls: ownWalls ?? undefined }); host.save('job', { ...Object.fromEntries(KEYS.map((k) => [k, job[k]])), ...(ownWalls === null ? {} : { walls: ownWalls }) });
    if (preview) host.rerender();   // a preview of other settings says it is out of date
  };
  const setPrinter = (patch) => { printer = cleanPrinterLink({ ...printer, ...patch }); host.save('printer', printer); linkNote = null; };
  const say = (text, error = false) => { message = { text, error }; host.print?.(text); host.rerender(); };
  const words = (key, fills) => t('ps.' + key, fills);
  const duration = (s) => { const all = Math.max(1, Math.round(s / 60)), h = Math.floor(all / 60), m = all % 60; return h ? words('time.hm', { h, m }) : words('time.m', { m }); };

  // ---- a printer for each plate (MW.847): a plate without one of its own uses the stage's. Material and quality are the job's.
  const plateKey = (i) => (raw.plates && pstate()?.printers?.[i]) || null;
  const anyOwn = () => !!(raw.plates && pstate()?.printers);
  const bedsNow = () => (raw.plates ? bedsOf(pstate(), job.bed) : job.bed);
  /** The job of plate `i`: its printer's bed, nozzle and G-code. */
  function jobFor(i) {
    const key = plateKey(i);
    if (!key) return job;
    if (key === job.printer) return { ...job, bed: PRINTERS[key].bed.slice() };
    const { bed, start, end, pauseGcode, nozzle, filament, printer: stagePrinter, ...rest } = job;
    return cleanJob({ ...rest, printer: key });
  }
  const here = () => jobFor(plateIndex());
  const tooLarge = (o, bed) => sizeOf(o).some((v, k) => v > bed[k] + 0.01);
  function setPlatePrinter(i, key) {
    const s = pstate();
    if (!s) return;
    const printers = Array.from({ length: s.count }, (_, k) => s.printers?.[k] || null);
    printers[i] = key || null;
    const was = bedsNow(), now = bedsOf({ printers: printers.some(Boolean) ? printers : null }, job.bed), bed = bedAt(now, i);
    const objs = raw.objects(), on = objs.map((o) => plateOf(o, was, s.count)), moves = [];
    // things go with their plate's corner; on the changed plate their middles are kept on the new bed
    const held = (c, size, room) => (size >= room ? room / 2 : Math.min(Math.max(c, size / 2), room - size / 2));
    objs.forEach((o, n) => {
      const k = on[n];
      if (k === null) return;
      const [x0, y0] = centre(o), corner = plateOrigin(k, now)[0];
      let x = x0 + corner - plateOrigin(k, was)[0], y = y0;
      if (k === i) { x = corner + held(x - corner, sizeOf(o)[0], bed[0]); y = held(y, sizeOf(o)[1], bed[1]); }
      if (Math.abs(x - x0) > 1e-6 || Math.abs(y - y0) > 1e-6) moves.push([o.id, x, y]);
    });
    keep({ current: i, printers });
    if (moves.length) raw.batch(words('undo.plates'), () => moves.forEach(([id, x, y]) => raw.moveTo(id, x, y)));
    raw.plates.draw(bedsNow(), { fit: true });
    const big = objs.filter((o, n) => on[n] === i && tooLarge(o, bed));
    const done = words('plate.printer_set', { n: i + 1, name: words('printer.' + (printers[i] || job.printer)) });
    say(big.length ? done + ' ' + words('plate.printer_unfit', { n: i + 1, names: big.map((o) => o.name).join(', ') }) : done, !!big.length);
  }

  // ---- the stage
  const sizeOf = (o) => [o.max[0] - o.min[0], o.max[1] - o.min[1], o.max[2] - o.min[2]];
  // a part taller than LIFT_RATIO times its narrower footprint side may lift off the bed (help says so)
  const mayLift = (z) => Math.min(z[0], z[1]) > 0 && z[2] > LIFT_RATIO * Math.min(z[0], z[1]);
  // wide flat parts with sharp corners (ps-corners.js): an outline is read again only when the app says the model changed
  const feet = new Map();   // id → { key, fp }
  function footOf(o) {
    if (!host.objectTris) return null;
    const rev = host.revision?.(), key = rev === undefined ? null : rev + ':' + sizeOf(o).map((v) => v.toFixed(3)).join();
    const had = feet.get(o.id);
    if (key !== null && had?.key === key) return had.fp;
    const fp = footprint(host.objectTris(o.id));
    feet.set(o.id, { key, fp });
    return fp;
  }
  function cornerLine(printed) {
    if (job.brim) return null;
    const wide = printed.map((o) => ({ o, fp: footOf(o) })).filter((x) => x.fp && cornersMayLift(x.fp, job.material));
    if (!wide.length) return null;
    return el('div', { dataset: { psCorners: String(wide.length) } },
      el('p', { className: C.note }, words('corners.warn', { names: wide.slice(0, 3).map((x) => x.o.name).join(', '), span: Math.round(Math.max(...wide.map((x) => x.fp.span))), material: words('material.' + job.material) })),
      el('button', { type: 'button', className: C.btn, dataset: { psUseBrim: 'corners' }, onclick: () => { setJob({ brim: 5 }); host.rerender(); } }, words('lift.use')));
  }
  async function addItem(uuid, version) {
    busy = 'add'; message = null; host.rerender();
    try {
      const item = await loadItem(uuid, version, { fetchFn: host.fetchFn });
      const m = itemTris(item);
      if (!m) { say(words('add.nobody'), true); return null; }
      const factor = Math.min(1, fitScale(m.size, here().bed, { margin: 0.9 }));
      const taken = host.objects().map(sizeOf);
      const size = m.size.map((v) => v * factor);
      const bed = here().bed, lay = arrange([...taken, size], bed);
      const spot = lay.at[taken.length] || [(bed[0] - size[0]) / 2, (bed[1] - size[1]) / 2];
      const id = host.place(String(item.name || 'Item').slice(0, 120), m.tris, { scale: factor, at: [spot[0] + size[0] / 2, spot[1] + size[1] / 2] });
      host.showBed(job.bed);
      host.select(id);
      say(factor < 1 ? words('add.scaled', { name: item.name, n: Math.round(1 / factor * 10) / 10 }) : words('add.done', { name: item.name }));
      return id;
    } catch (e) { console.error(e); say(words('add.failed'), true); return null; } finally { busy = null; host.rerender(); }
  }
  function doArrange() {
    const objs = host.objects();
    if (!objs.length) return;
    const lay = arrange(objs.map(sizeOf), here().bed);
    host.batch(words('undo.arrange'), () => objs.forEach((o, i) => { const a = lay.at[i]; if (a) host.moveTo(o.id, a[0] + (o.max[0] - o.min[0]) / 2, a[1] + (o.max[1] - o.min[1]) / 2); host.drop(o.id); }));
    say(lay.left ? words('arrange.left', { n: lay.left }) : words('arrange.done', { n: lay.placed }), !!lay.left);
  }
  function fitAll() {
    const objs = host.objects();
    host.batch(words('undo.fit'), () => { for (const o of objs) { const f = fitScale(sizeOf(o), here().bed); if (f < 1) host.rescale(o.id, f); } });
    doArrange();
  }

  // ---- plates
  let gapTyped = null, format = 'gcode';
  const pstate = () => (raw.plates ? cleanPlates(raw.plates.get()) : null);
  const gapNow = () => gapTyped ?? pstate()?.gap ?? DEFAULT_GAP;
  const plateCount = () => pstate()?.count ?? 1;
  const keep = (patch) => {
    const s = { ...(pstate() || { count: 1, current: 0 }), gap: gapNow(), ...patch, bed: [job.bed[0], job.bed[1]] };
    raw.plates.set(cleanPlates(s));
  };
  const centre = (o) => [(o.min[0] + o.max[0]) / 2, (o.min[1] + o.max[1]) / 2];
  /** Things put in front of the row of plates, after what already lies there. */
  function park(list, beside) {
    const from = Math.max(0, ...beside.filter((o) => o.max[1] <= 0).map((o) => o.max[0] + gapNow()));
    const spots = parkSpots(list.map(sizeOf), job.bed, { from, gap: gapNow() });
    list.forEach((o, i) => { const s = sizeOf(o); raw.moveTo(o.id, spots[i][0] + s[0] / 2, spots[i][1] + s[1] / 2); raw.drop(o.id); });
  }
  /** Another bed size moves the plates, so what lies on each plate goes with it. */
  function followBed() {
    const s = pstate();
    if (!s || !s.bed || (s.bed[0] === job.bed[0] && s.bed[1] === job.bed[1])) return;
    const was = bedsOf(s, s.bed), moves = [];
    for (const o of s.count > 1 ? raw.objects() : []) {
      const i = plateOf(o, was, s.count);
      const dx = i ? plateOrigin(i, bedsNow())[0] - plateOrigin(i, was)[0] : 0;
      if (dx) moves.push([o.id, centre(o)[0] + dx, centre(o)[1]]);
    }
    keep({});
    if (moves.length) { raw.batch(words('undo.plates'), () => moves.forEach(([id, x, y]) => raw.moveTo(id, x, y))); message = { text: words('plate.followed'), error: false }; }
    raw.plates.draw(bedsNow(), { fit: true });
  }
  function choosePlate(i) { if (i === pstate()?.current) return; keep({ current: i }); message = null; raw.plates.draw(bedsNow(), {}); host.rerender(); }
  function addPlate() {
    if (plateCount() >= MAX_PLATES) return;
    const n = plateCount();
    keep({ count: n + 1, current: n });
    raw.plates.draw(bedsNow(), { fit: true });
    say(words('plate.added', { n: n + 1 }));
  }
  function removePlate() {
    const s = pstate();
    if (!s || s.count < 2) return;
    const i = s.current, objs = raw.objects(), was = bedsNow();
    const on = objs.map((o) => plateOf(o, was, s.count));
    const printers = (s.printers || []).filter((_, k) => k !== i), now = bedsOf({ printers: printers.some(Boolean) ? printers : null }, job.bed);
    const gone = objs.filter((o, k) => on[k] === i), beside = objs.filter((o, k) => on[k] === null);
    keep({ count: s.count - 1, current: Math.min(i, s.count - 2), printers });
    const kept = {};
    for (const [k, v] of Object.entries(allExtras())) if (Number(k) !== i) kept[Number(k) > i ? Number(k) - 1 : k] = v;
    storeExtras(kept);
    raw.batch(words('undo.plates'), () => {
      park(gone, beside);
      objs.forEach((o, k) => { if (on[k] > i) raw.moveTo(o.id, centre(o)[0] + plateOrigin(on[k] - 1, now)[0] - plateOrigin(on[k], was)[0], centre(o)[1]); });
    });
    raw.plates.draw(bedsNow(), { fit: true });
    say(gone.length ? words('plate.removed_items', { n: i + 1, count: gone.length }) : words('plate.removed', { n: i + 1 }));
  }
  function arrangeOnPlates() {
    const objs = raw.objects();
    if (!objs.length) return;
    const beds = bedsNow(), lay = arrangePlates(objs.map(sizeOf), beds, { gap: gapNow() });
    const big = objs.filter((o, i) => lay.plate[i] === null);
    // a plate someone gave a printer stays, filled or not
    const lastOwn = (pstate()?.printers || []).reduce((n, key, k) => (key ? k + 1 : n), 0);
    keep({ count: Math.max(1, lay.count, lastOwn), current: 0 });
    raw.batch(words('undo.plates'), () => {
      objs.forEach((o, i) => {
        if (lay.plate[i] === null) return;
        const s = sizeOf(o), corner = plateOrigin(lay.plate[i], beds);
        raw.moveTo(o.id, corner[0] + lay.at[i][0] + s[0] / 2, corner[1] + lay.at[i][1] + s[1] / 2);
        raw.drop(o.id);
      });
      park(big, []);
    });
    raw.plates.draw(bedsNow(), { fit: true });
    const done = words(lay.count === 1 ? 'plate.arranged_one' : 'plate.arranged', { n: objs.length - big.length, plates: lay.count });
    say(big.length ? done + ' ' + words('plate.too_big', { names: big.map((o) => o.name).join(', ') }) : done, !!big.length);
  }

  /** One file for every plate that holds something, in one zip. */
  async function saveAll() {
    const { plates, beside } = host.all();
    const kind = linkDef() && format === 'gcode' ? '3mf' : format;
    for (let i = 0; i < plates.length; i++) {
      const c = checkPlate(plates[i].objects, jobFor(i).bed);
      if (c.off.length) { say(words('plate.save_off', { n: i + 1, names: c.off.map((k) => plates[i].objects[k].name).slice(0, 3).join(', ') }), true); return; }
    }
    const filled = plates.map((p, i) => ({ n: i + 1, tris: p.tris() })).filter((p) => p.tris.length);
    if (!filled.length) { say(words('send.empty'), true); return; }
    if (kind === 'gcode') {
      const usable = await checkEngine();
      if (!usable.ok) { say(words('engine.need.' + usable.why, { name: engineName() }), true); return; }
    }
    const base = baseName(), files = [];
    let seconds = 0, grams = 0;
    abort = new AbortController(); busy = 'slice'; progress = { layer: 0, layers: 1 }; message = null; host.rerender();
    try {
      for (const p of filled) {
        const name = base + '-plate-' + p.n + (anyOwn() ? '-' + jobFor(p.n - 1).printer : '');
        const made = madeFor(p.n - 1, p.tris, plates[p.n - 1].objects);
        if (kind === 'gcode') {
          const r = await runEngine(currentDef().id, host, made.tris, made.job, { signal: abort.signal, onProgress: (q) => { progress = q; host.rerender(); } });
          if (abort.signal.aborted) return;   // Cancel was pressed: nothing is saved, and nothing failed
          if (!r.ok) { say(words('plate.save_failed', { n: p.n, why: r.detail || words('slice.' + (r.error || 'failed')) }), true); return; }
          seconds += r.stats.seconds; grams += Number(r.stats.grams) || 0;
          files.push({ name: name + '.gcode', data: r.lines.join('\n') + '\n' });
        } else files.push({ name: name + '.' + kind, data: kind === 'stl' ? stlBinary(made.tris) : threeMFOf(made, name) });
      }
      host.download(base + '-plates.zip', raw.plates.zip(files), 'application/zip');
      const notes = [words(files.length === 1 ? 'plate.saved_one' : 'plate.saved', { n: files.length })];
      if (kind === 'gcode') notes.push(words('plate.saved_total', { time: duration(seconds), grams: Math.round(grams * 10) / 10 }));
      if (filled.length < plates.length) notes.push(words('plate.saved_empty'));
      if (beside.length) notes.push(words('plate.saved_beside', { n: beside.length }));
      say(notes.join(' '));
    } catch (e) {
      if (e?.name !== 'AbortError') { console.error(e); say(words('slice.failed'), true); }
    } finally { busy = null; progress = null; abort = null; host.rerender(); }
  }

  // ---- sending
  const plateProblem = () => {
    const objs = host.objects();
    if (!objs.length && !host.plate().length) return words('send.empty');
    const c = checkPlate(objs, here().bed);
    if (c.off.length) return words('send.off', { names: c.off.map((i) => objs[i].name).slice(0, 3).join(', ') });
    return null;
  };
  const warningText = (w) => (w.kind === 'skipped' ? words(w.n === 1 ? 'warn.skipped_one' : 'warn.skipped', { n: w.n, share: w.share }) : w.kind === 'thin' ? words('warn.thin', { n: w.share }) : w.kind === 'sheets' ? words(w.n === 1 ? 'warn.sheets_one' : 'warn.sheets', { n: w.n }) : w.kind === 'overhang' ? words('warn.overhang') : w.kind === 'floating' ? words('warn.floating') : w.kind === 'tree_studio' ? words('warn.tree_studio') : /^(vase_islands|vase_overhang|vase_regions)$/.test(w.kind) ? words('warn.' + w.kind) : w.kind === 'pause_high' ? words('warn.pause_high', { n: w.n }) : '');
  const failText = (why) => words('fail.' + why);
  const baseName = () => String(host.fileName() || 'plate').replace(/\.[a-z0-9]+$/i, '') || 'plate';
  const fileName = () => baseName() + (plateCount() > 1 ? '-plate-' + (pstate().current + 1) : '') + (anyOwn() ? '-' + here().printer : '') + '.gcode';

  // ---- vase mode, pauses and stronger regions (MW.647): kept plate by plate, with the model when the host can
  let memory = {}, family = host.load('family') === 'orca' ? 'orca' : 'prusa', pockets = { sig: '', list: [], busy: false }, picked = 0;
  const allExtras = () => { const v = raw.extras ? raw.extras.get() : memory; return v && typeof v === 'object' ? v : {}; };
  const storeExtras = (v) => { if (raw.extras) raw.extras.set(Object.keys(v).length ? v : null); else memory = v; };
  const plateIndex = () => pstate()?.current ?? 0;
  const extrasOf = (i = plateIndex()) => cleanExtras(allExtras()[i]);
  const setExtras = (patch, redraw = true) => {
    const next = cleanExtras({ ...extrasOf(), ...patch }), all = { ...allExtras() };
    if (next.vase || next.pauses.length || next.regions.length) all[plateIndex()] = next; else delete all[plateIndex()];
    storeExtras(all);
    if (redraw) host.rerender();
  };
  const used = (x) => x.vase || x.pauses.length > 0 || x.regions.length > 0;
  /** What is sliced or written for plate `i`: the printed triangles, and the job with the plate's extras in it. */
  function madeFor(i, tris, objects) {
    const x = extrasOf(i), shift = raw.plates && i !== plateIndex() ? plateOrigin(i, bedsNow())[0] - plateOrigin(plateIndex(), bedsNow())[0] : 0;
    const own = (id) => (host.objectTris?.(id) || []).map((t) => (shift ? t.map((p) => [p[0] - shift, p[1], p[2]]) : t));
    const made = prepare(tris, x, objects, own);
    let lo = Infinity, hi = -Infinity;
    for (const t of made.tris) for (const p of t) { lo = Math.min(lo, p[2]); hi = Math.max(hi, p[2]); }
    return { tris: made.tris, regions: made.regions, gone: made.gone, height: hi > lo ? hi - lo : 0, job: cleanJob({ ...jobFor(i), vase: x.vase, pauses: x.pauses, regions: made.regions }) };
  }
  const madeHere = () => madeFor(plateIndex(), host.plate(), host.objects());
  const make3mf = raw.threeMF || raw.plates?.threeMF || null;   // a host with one bed only gives threeMF itself
  function threeMFOf(made, name) {
    const list = made.job.vase ? [] : made.regions.map((r) => ({ walls: r.walls, infill: r.infill, name: r.name, tris: r.tris || boxTris({ x: (r.min[0] + r.max[0]) / 2, y: (r.min[1] + r.max[1]) / 2, z: r.min[2], w: r.max[0] - r.min[0], d: r.max[1] - r.min[1], h: r.max[2] - r.min[2] }) }));
    return make3mf(made.tris, name, settingsParts(made.job, { height: made.height }), list.length ? { family, list } : null);
  }
  function save3mf() {
    const problem = plateProblem();
    if (problem) { say(problem, true); return; }
    const made = madeHere();
    if (!made.tris.length) { say(words('send.empty'), true); return; }
    try {
      const name = fileName().replace(/\.gcode$/, '');
      host.download(name + '.3mf', threeMFOf(made, name), 'model/3mf');
      const notes = [words('x.saved3mf')];
      if (made.job.regions.length && !made.job.vase) notes.push(words('x.saved3mf_for', { name: words('x.family.' + family) }));
      say(notes.join(' '));
    } catch (e) { console.error(e); say(words('slice.failed'), true); }
  }

  /** The heights the pockets of the current plate close at, worked out once for each shape of the plate. */
  function findPockets() {
    const tris = madeHere().tris;
    if (tris.length > 300000) return;
    let a = 0; for (const tri of tris) for (const p of tri) a += p[0] * 1.3 + p[1] * 1.7 + p[2] * 2.3;
    const sig = tris.length + ':' + Math.round(a * 100) + ':' + job.layer + ':' + job.nozzle;
    if (sig === pockets.sig || pockets.busy) return;
    pockets.busy = true;
    setTimeout(async () => {
      let list = [];
      try { if (tris.length) list = pocketTops(await host.manifold(), tris, job); } catch (e) { console.error(e); }
      const changed = list.join() !== pockets.list.join();
      pockets = { sig, list, busy: false };
      if (changed) host.rerender();
    }, 0);
  }

  const smallNumber = (label, value, data, onchange, step = '1') => el('label', { className: C.field + ' ps-mini' }, label, ' ', el('input', { type: 'number', className: C.input + ' ps-gap', step, value: String(value), dataset: data, onchange }));
  function setRegion(i, patch, redraw = true) {
    const regions = extrasOf().regions.map((r, k) => (k === i ? { ...r, ...patch } : r));
    setExtras({ regions }, redraw);
  }
  function addBox() {
    const x = extrasOf(), objs = host.objects();
    const o = objs[0], mid = o ? [(o.min[0] + o.max[0]) / 2, (o.min[1] + o.max[1]) / 2] : [here().bed[0] / 2, here().bed[1] / 2];
    const tall = o ? Math.ceil(o.max[2] - o.min[2]) : 10;
    picked = x.regions.length;
    setExtras({ regions: [...x.regions, { kind: 'box', x: Math.round(mid[0]), y: Math.round(mid[1]), z: 0, w: 20, d: 20, h: Math.max(1, tall), walls: 6, infill: 60 }] });
  }
  function planCanvas(x) {
    const boxes = x.regions.filter((r) => r.kind === 'box');
    if (!boxes.length) return null;
    const W = 300, H = Math.max(140, Math.round(W * here().bed[1] / here().bed[0]));
    const canvas = el('canvas', { width: W, height: H, className: 'ps-preview ps-plan', role: 'img', dataset: { psPlan: '' }, 'aria-label': words('x.plan') });
    let regions = x.regions, view = null, drag = null;
    const paint = () => {
      const ctx = canvas.getContext('2d'); if (!ctx) return;
      view = planView(ctx, { bed: here().bed, width: W, height: H, objects: host.objects(), regions, current: picked, ink: getComputedStyle(canvas).color || '#223' });
      canvas.dataset.psPlanScale = String(view.scale);
    };
    const at = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
    canvas.addEventListener('pointerdown', (e) => {
      const [px, py] = at(e), h = view?.hit(px, py);
      if (!h) return;
      e.preventDefault(); canvas.setPointerCapture(e.pointerId);
      picked = h.i; drag = { ...h, px, py, start: regions[h.i] }; paint();
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const [px, py] = at(e);
      regions = regions.map((r, k) => (k === drag.i ? dragBox(drag.start, drag.mode, (px - drag.px) / view.scale, -(py - drag.py) / view.scale, here().bed) : r));
      paint(); host.showRegions?.(regions.filter((r) => r.kind === 'box').map(regionBox));
    });
    const end = () => { if (!drag) return; drag = null; setExtras({ regions }); };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    queueMicrotask(paint);
    return el('div', {}, canvas, el('p', { className: C.note }, words('x.plan.note')));
  }
  function regionRow(r, i) {
    const n = (label, field, step) => smallNumber(words(label), r[field], { psRegionField: field }, (e) => setRegion(i, { [field]: e.target.value === '' ? r[field] : e.target.value }), step);
    const name = r.kind === 'body' ? host.objects().find((o) => String(o.id) === String(r.id))?.name : null;
    return el('li', { className: 'ps-region', dataset: { psRegion: String(i) } },
      el('div', { className: C.row },
        el('span', {}, r.kind === 'box' ? words('x.region.box', { n: i + 1 }) : words('x.region.body', { n: i + 1, name: name || words('x.region.gone') })),
        el('button', { type: 'button', className: C.link, 'aria-label': words('x.region.remove', { n: i + 1 }), dataset: { psRegionRemove: String(i) }, onclick: () => setExtras({ regions: extrasOf().regions.filter((_, k) => k !== i) }) }, words('obj.x'))),
      r.kind === 'box' ? el('div', { className: C.row }, n('x.f.x', 'x'), n('x.f.y', 'y'), n('x.f.z', 'z')) : el('p', { className: C.note }, words('x.region.not_printed')),
      r.kind === 'box' ? el('div', { className: C.row }, n('x.f.w', 'w'), n('x.f.d', 'd'), n('x.f.h', 'h')) : null,
      el('div', { className: C.row }, n('x.f.walls', 'walls'), n('x.f.infill', 'infill', '5')));
  }
  function extrasBlock() {
    const x = extrasOf(), objs = host.objects(), outside = currentDef().id !== BASIC.id || !!linkDef();
    host.showRegions?.(x.regions.filter((r) => r.kind === 'box').map(regionBox));
    findPockets();
    const input = el('input', { type: 'number', className: C.input + ' ps-gap', min: '0', step: '0.1', value: '', 'aria-label': words('x.pause.height'), dataset: { psPauseHeight: '' } });
    const addPause = (z) => { if (Number.isFinite(z) && z > 0) setExtras({ pauses: [...extrasOf().pauses, z] }); };
    const offers = objs.length ? pockets.list.filter((z) => !x.pauses.some((p) => Math.abs(p - z) < job.layer / 2)) : [];
    const taken = new Set(x.regions.filter((r) => r.kind === 'body').map((r) => String(r.id)));
    const free = host.objectTris && objs.length > 1 ? objs.filter((o) => !taken.has(String(o.id))) : [];
    return el('div', { className: C.block, dataset: { psExtras: '' } },
      el('h3', { className: C.head }, words('h.extras')),
      outside && used(x) ? el('p', { className: C.error, dataset: { psExtrasOutside: '' } }, words('x.outside')) : null,
      el('label', { className: C.check }, el('input', { type: 'checkbox', checked: x.vase, dataset: { psVase: '' }, onchange: (e) => setExtras({ vase: e.target.checked }) }), ' ', words('x.vase')),
      x.vase ? el('p', { className: C.note, dataset: { psVaseNote: '' } }, words('x.vase.note', { n: Math.max(1, job.bottom) })) : null,
      el('p', { className: C.note }, words('x.pauses')),
      x.pauses.length ? el('ul', { className: C.list, dataset: { psPauses: '' } }, ...x.pauses.map((z) => el('li', { dataset: { psPause: String(z) } },
        el('span', {}, words('x.pause.at', { z })),
        el('button', { type: 'button', className: C.link, 'aria-label': words('x.pause.remove', { z }), onclick: () => setExtras({ pauses: extrasOf().pauses.filter((p) => p !== z) }) }, words('obj.x'))))) : null,
      ...offers.map((z) => el('div', { className: C.row, dataset: { psPocket: String(z) } },
        el('span', { className: C.note }, words('x.pocket', { z })),
        el('button', { type: 'button', className: C.btn, dataset: { psPocketAdd: String(z) }, onclick: () => addPause(z) }, words('x.pause.add')))),
      el('div', { className: C.row },
        el('label', { className: C.field }, words('x.pause.height'), ' ', input),
        el('button', { type: 'button', className: C.btn, dataset: { psPauseAdd: '' }, onclick: () => addPause(Number(input.value)) }, words('x.pause.add'))),
      x.pauses.length ? el('p', { className: C.note, dataset: { psPauseLine: '' } }, words('x.pause.line', { line: pauseLines(here()).join(' · ') })) : null,
      el('p', { className: C.note }, words('x.regions')),
      x.regions.length ? el('ul', { className: C.list, dataset: { psRegions: '' } }, ...x.regions.map(regionRow)) : null,
      planCanvas(x),
      x.vase && x.regions.length ? el('p', { className: C.error }, words('warn.vase_regions')) : null,
      el('div', { className: C.row },
        el('button', { type: 'button', className: C.btn, disabled: x.regions.length >= 8, dataset: { psRegionAdd: '' }, onclick: addBox }, words('x.region.add')),
        free.length ? el('select', { className: C.select, 'aria-label': words('x.region.pick'), dataset: { psRegionBody: '' }, onchange: (e) => {
          const o = free.find((q) => String(q.id) === e.target.value);
          if (o) setExtras({ regions: [...extrasOf().regions, { kind: 'body', id: o.id, walls: 6, infill: 60 }] });
        } }, el('option', { value: '' }, words('x.region.pick')), ...free.map((o) => el('option', { value: String(o.id) }, o.name))) : null),
      x.regions.length && make3mf ? el('label', { className: C.field }, words('x.family'), ' ', el('select', { className: C.select, dataset: { psFamily: '' }, onchange: (e) => { family = e.target.value; host.save('family', family); } },
        ...['prusa', 'orca'].map((k) => el('option', { value: k, selected: k === family }, words('x.family.' + k))))) : null,
      raw.extras && used(x) ? el('p', { className: C.note }, words('x.kept')) : null);
  }

  // a slicer add-on that was switched off falls back to basic; its choice comes back with it
  const currentDef = () => { const all = slicers(); return all.find((e) => e.id === chosen) || BASIC; };
  const engineName = () => currentDef().name;
  async function checkEngine(id = currentDef().id) {
    engineState[id] = await availability(id, host);
    if (id === currentDef().id) host.rerender();
    return engineState[id];
  }
  // what the last preview was made from: the plate's triangles and the job; a change makes the preview stale rather than quietly wrong
  const plateSig = () => { const t = host.plate(); let a = 0, c = 0; for (const tri of t) { for (const p of tri) a += p[0] * 1.3 + p[1] * 1.7 + p[2] * 2.3; if (tri.color) for (let i = 0; i < tri.color.length; i++) c = (c * 31 + tri.color.charCodeAt(i)) % 1000003; } return (pstate()?.current ?? 0) + ':' + t.length + ':' + Math.round(a * 100) + ':' + JSON.stringify(here()) + JSON.stringify(extrasOf()) + ':' + c; };
  async function showPreview() {
    const r = await makeGcode();
    if (r) say([words('preview.ready', { n: r.stats.layers }), ...r.warnings.filter((w) => /^(vase_|pause_|tree_)/.test(w.kind)).map(warningText)].join(' ') + (plateCount() > 1 ? ' ' + words('plate.estimate', { n: pstate().current + 1, time: duration(r.stats.seconds), grams: r.stats.grams }) : ''));
  }
  function previewBlock() {
    if (!preview) return null;
    const stale = preview.sig !== plateSig();
    if (stale) return el('div', { className: C.block, dataset: { psPreview: 'stale' } }, el('h3', { className: C.head }, words('h.preview')), el('p', { className: C.note }, words('preview.stale')));
    const n = preview.pv.layers.length, W = 300, H = Math.max(120, Math.round(W * preview.bed[1] / preview.bed[0]));
    const canvas = el('canvas', { width: W, height: H, className: 'ps-preview', role: 'img', dataset: { psPreviewCanvas: '' }, 'aria-label': words('preview.canvas') });
    const label = el('p', { className: C.note, dataset: { psPreviewLabel: '' } });
    const paint = () => {
      const i = preview.layer, ctx = canvas.getContext('2d'); if (!ctx) return;
      const ink = getComputedStyle(canvas).color || '#223';
      drawLayer(ctx, preview.pv, i, { bed: preview.bed, width: W, height: H, ink });
      const layer = preview.pv.layers[i];
      label.textContent = [words('preview.layer', { n: i + 1, total: n, z: Math.round(layer.z * 100) / 100 }), layer.spiral ? words('preview.spiral') : '', layer.pause ? words('preview.pause') : ''].filter(Boolean).join(' · ');
    };
    const range = el('input', { type: 'range', min: '1', max: String(n), step: '1', value: String(preview.layer + 1), className: C.input, 'aria-label': words('preview.slider'), dataset: { psPreviewRange: '' } });
    range.addEventListener('input', () => { preview.layer = Number(range.value) - 1; paint(); });
    // the height printed when the shown layer begins, so the pause lands before exactly that layer
    const pauseHere = () => { const z = preview.pv.layers[preview.layer].z - job.layer; if (preview.layer > 0 && z > 0) setExtras({ pauses: [...extrasOf().pauses, Math.round(z * 1000) / 1000] }); };
    queueMicrotask(paint);
    const stops = preview.pv.layers.map((l, i) => (l.pause ? i : -1)).filter((i) => i >= 0);
    return el('div', { className: C.block, dataset: { psPreview: 'ok' } }, el('h3', { className: C.head }, words('h.preview')), canvas, range, label,
      el('div', { className: C.row }, el('button', { type: 'button', className: C.btn, dataset: { psPauseHere: '' }, onclick: pauseHere }, words('preview.pause_here'))),
      stops.length ? el('div', { className: C.row, dataset: { psPreviewPauses: '' } }, ...stops.map((i) => el('button', { type: 'button', className: C.link, dataset: { psPreviewPause: String(i + 1) }, onclick: () => { preview.layer = i; range.value = String(i + 1); paint(); } }, words('preview.pause_at', { n: i + 1 })))) : null,
      preview.bridges ? el('p', { className: C.note }, words('preview.bridges', { n: preview.bridges })) : null,
      preview.supports ? el('p', { className: C.note, dataset: { psPreviewSupports: '' } }, words('preview.supports')) : null,
      purgeBlock());
  }
  // ---- several colors on the plate: what purging between them costs (MW.882). One color: nothing here, nothing changes.
  let purgeSet = cleanPurge(host.load('purge'));
  function setPurge(patch) { purgeSet = cleanPurge({ ...purgeSet, ...patch }); host.save('purge', purgeSet); host.rerender(); }
  function purgeBlock() {
    const n = preview?.purge;
    if (!n || n.colors < 2) return null;
    const e = purgeEstimate(n, purgeSet, { density: preview.density }), g = (v) => Math.round(v * 10) / 10, base = preview.stats || { seconds: 0, grams: 0 };
    const input = (key, label, step) => el('label', { className: C.field + ' ps-mini' }, label, ' ', el('input', { type: 'number', className: C.input + ' ps-gap', min: '0', step, value: String(purgeSet[key]), dataset: { psPurgeField: key }, onchange: (ev) => { setPurge({ [key]: ev.target.value }); } }));
    return el('div', { className: C.block, dataset: { psPurge: String(n.changes), psPurgeColors: String(n.colors), psPurgeGrams: String(g(e.grams)) } },
      el('h3', { className: C.head }, words('purge.h')),
      el('p', { className: C.note, dataset: { psPurgeLine: '' } }, words(n.changes === 1 ? 'purge.line_one' : 'purge.line', { colors: n.colors, changes: n.changes, grams: g(e.grams), time: duration(e.seconds) })),
      el('p', { className: C.note, dataset: { psPurgeTotal: '' } }, words('purge.total', { time: duration(base.seconds + e.seconds), grams: g(base.grams + e.grams), time0: duration(base.seconds), grams0: g(base.grams) })),
      el('div', { className: C.row }, input('volume', words('purge.volume'), '10'), input('seconds', words('purge.seconds'), '5')),
      el('p', { className: C.note }, words('purge.start')),
      el('p', { className: C.note }, words('purge.note')));
  }
  async function makeGcode() {
    const usable = await checkEngine();
    if (!usable.ok) { say(words('engine.need.' + usable.why, { name: engineName() }), true); return null; }
    const problem = plateProblem();
    if (problem) { say(problem, true); return null; }
    abort = new AbortController();
    busy = 'slice'; progress = { layer: 0, layers: 1 }; message = null; host.rerender();
    try {
      const sig = plateSig();   // what is being sliced: a change of plate or model while it runs leaves the preview stale
      const made = madeHere();
      const r = await runEngine(currentDef().id, host, made.tris, made.job, { signal: abort.signal, onProgress: (p) => { progress = p; host.rerender(); } });
      if (!r.ok) { say(r.detail ? words('slice.engine', { name: engineName(), why: r.detail }) : words('slice.' + (r.error || 'failed')), true); return null; }
      try { const pv = parseLayers(r.lines); preview = pv.layers.length ? { pv, sig, layer: Math.min(preview?.layer ?? 0, pv.layers.length - 1), bed: made.job.bed.slice(0, 2), bridges: pv.bridges, supports: pv.supports, stats: r.stats, density: made.job.density, purge: colorCount(made.tris, made.job, { vase: made.job.vase }) } : null; } catch { preview = null; }
      return r;
    } catch (e) {
      if (e?.name !== 'AbortError') { console.error(e); say(words('slice.engine', { name: engineName(), why: String(e?.message || e).slice(0, 200) }), true); }
      return null;
    } finally { busy = null; progress = null; abort = null; host.rerender(); }
  }

  // a printer add-on (window.ccPrintLinks) replaces the connection and the slicer: it knows what its printer needs
  const links = () => (Array.isArray(globalThis.ccPrintLinks) ? globalThis.ccPrintLinks : []);
  let linkId = host.load('link') || '';
  const linkDef = () => links().find((l) => l.id === linkId) || null;
  async function sendLink(def) {
    if (!host.studio) { say(words('link.needs_studio'), true); return; }
    const problem = plateProblem();
    if (problem) { say(problem, true); return; }
    const own = plateKey(plateIndex());
    if (own && own !== def.printer) { say(words('plate.printer_link', { n: plateIndex() + 1 }), true); return; }
    abort = new AbortController(); busy = 'slice'; progress = { layer: 0, layers: 1 }; message = null; host.rerender();
    try {
      const job = here(), tris = host.plate(), opts = { signal: abort.signal, onProgress: (p) => { progress = p; host.rerender(); } };
      if (used(extrasOf()) && !(await host.confirm([words('x.outside')]))) { say(words('send.cancelled')); return; }
      const r = await def.send({ tris, job, name: fileName().replace(/\.gcode$/, ''), studio: host.studio, readGcode, confirm: host.confirm, run: (extra) => studioRun('orcaslicer', host, tris, job, extra, opts) });
      if (r.cancelled) say(words('send.cancelled')); else say(r.message, !r.ok);
    } catch (e) {
      if (e?.name !== 'AbortError') { console.error(e); say(words('slice.failed'), true); }
    } finally { busy = null; progress = null; abort = null; host.rerender(); }
  }
  async function send() {
    const via = linkDef();
    if (via) return sendLink(via);
    if (printer.kind === 'usb' && !link.state.connected) { say(words('fail.notconnected'), true); return; }
    if (printer.kind !== 'usb' && !printer.url) { say(failText('address'), true); return; }
    const r = await makeGcode();
    if (!r) return;
    const warn = r.warnings.map(warningText).filter(Boolean);
    const made = words('engine.using', { name: engineName() });
    const own = plateKey(plateIndex());
    if (own && own !== job.printer) warn.push(words('plate.printer_send', { n: plateIndex() + 1, name: words('printer.' + own) }));
    if (currentDef().id !== BASIC.id && used(extrasOf())) warn.push(words('x.outside'));
    const summary = words('send.summary', { time: duration(r.stats.seconds), grams: r.stats.grams, layers: r.stats.layers, temp: job.nozzle_temp, bed: job.bed_temp });
    const yes = await host.confirm([words('send.check'), made + ' ' + summary, ...warn, printer.kind === 'usb' ? words('send.usb_note') : ''].filter(Boolean));
    if (!yes) { say(words('send.cancelled')); return; }
    busy = 'send'; progress = printer.kind === 'usb' ? { sent: 0, total: r.lines.length } : null; host.rerender();
    try {
      if (printer.kind === 'usb') {
        const s = await link.send(r.lines, { onProgress: (p) => { progress = p; host.rerender(); } });
        if (s.ok) say(words('send.usb_done'));
        else say(s.why === 'stopped' ? words('send.stopped') : failText(s.why === 'error' ? 'printer' : s.why) + (s.error ? ' ' + s.error : ''), s.why !== 'stopped');
      } else {
        const s = await sendNetwork(printer, fileName(), r.lines.join('\n') + '\n', { fetchFn: host.fetchFn, start: true });
        if (s.ok) say(words('send.started', { time: duration(r.stats.seconds) }));
        else say(failText(s.why), true);
      }
    } finally { busy = null; progress = null; host.rerender(); }
  }
  async function saveGcode() {
    const r = await makeGcode();
    if (!r) return;
    host.download(fileName(), r.lines.join('\n') + '\n', 'text/plain');
    say(words('save.done', { time: duration(r.stats.seconds), grams: r.stats.grams }));
  }

  // ---- another way of printing (resin): an add-on's block takes over the settings, printer and send rows
  const blocks = () => (Array.isArray(globalThis.ccPrintBlocks) ? globalThis.ccPrintBlocks.filter((b) => b && typeof b.build === 'function' && /^[a-z][a-z0-9-]{1,30}$/.test(b.id) && typeof b.label === 'string') : []);
  const blockDef = () => blocks().find((b) => b.id === tech) || null;
  const MORE_TECH = [{ addon: 'slicer-resin', id: 'resin' }];
  const blockCtx = (small) => ({ host, el, t, C, small, say, plateSolid, checkPlate, arrange, fitScale, bed: () => job.bed, useBed: (bed) => { setJob({ bed }); host.showBed(job.bed); host.rerender(); } });
  function techRow() {
    const all = blocks(), loader = globalThis.ccAddons?.loader;
    const add = !all.length && loader?.setEnabled ? MORE_TECH : [];
    if (!all.length && !add.length) return null;
    return el('div', { className: C.block, dataset: { psTech: '' } },
      all.length ? el('label', { className: C.field }, words('tech.label'), ' ', el('select', { className: C.select, dataset: { psTechSelect: '' }, onchange: (e) => { tech = e.target.value; host.save('tech', tech); if (!blockDef()) { setJob({ bed: null }); host.showBed(job.bed); } host.rerender(); } },
        el('option', { value: 'fdm', selected: !blockDef() }, words('tech.fdm')), ...all.map((b) => el('option', { value: b.id, selected: b.id === tech }, b.label)))) : null,
      add.length ? el('div', { className: C.row }, ...add.map((m) => el('button', { type: 'button', className: C.link, dataset: { psAddTech: m.addon }, onclick: async () => { tech = m.id; host.save('tech', tech); await loader.setEnabled(m.addon, true); host.rerender(); } }, words('tech.add')))) : null);
  }

  // ---- the card
  const field = (label, control) => el('label', { className: C.field }, label, ' ', control);
  const options = (table, key, cur) => Object.keys(table).map((k) => el('option', { value: k, selected: k === cur }, words(key + '.' + k)));

  function libraryBlock() {
    const input = el('input', { type: 'search', className: C.input, value: query, placeholder: words('lib.placeholder'), 'aria-label': words('lib.placeholder'), dataset: { psSearch: '' } });
    const run = async () => {
      query = input.value.trim(); busy = 'search'; host.rerender();
      try { results = await searchItems(query, { fetchFn: host.fetchFn }); message = null; }
      catch { results = null; message = { text: words('lib.failed'), error: true }; }
      busy = null; host.rerender();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
    return el('div', { className: C.block },
      el('h3', { className: C.head }, words('h.add')),
      el('div', { className: C.row }, input, el('button', { type: 'button', className: C.btn, disabled: !!busy, dataset: { psSearchGo: '' }, onclick: run }, words('lib.search'))),
      results ? (results.length ? el('ul', { className: C.list, dataset: { psResults: '' } }, ...results.map((it) => el('li', {},
        el('span', {}, String(it.name || '')),
        el('button', { type: 'button', className: C.link, disabled: !!busy, dataset: { psAdd: String(it.uuid) }, onclick: () => addItem(it.uuid, it.version) }, words('lib.add')))))
        : el('p', { className: C.note }, words('lib.none'))) : null);
  }
  function platesBlock() {
    if (!raw.plates) return null;
    const s = pstate(), everything = raw.objects();
    if (!s && !everything.length) return null;
    const { plates, beside } = host.all();
    const checks = s ? plates.map((p, i) => checkPlate(p.objects, jobFor(i).bed)) : [];
    const own = s ? plateKey(s.current) : null;
    return el('div', { className: 'ps-plates', dataset: { psPlates: String(s ? s.count : 0) } },
      s ? el('div', { className: C.row, role: 'group', 'aria-label': words('plate.group') }, ...plates.map((p, i) => {
        const bad = checks[i].off.length || checks[i].overlaps.length;
        return el('button', { type: 'button', className: C.btn + ' ps-plate' + (i === s.current ? ' is-current' : ''), 'aria-pressed': String(i === s.current), dataset: { psPlate: String(i + 1), count: String(p.objects.length), bad: bad ? '1' : '0' }, onclick: () => choosePlate(i) },
          words('plate.tab', { n: i + 1, count: p.objects.length }), plateKey(i) ? el('span', { dataset: { psPlateBed: '' } }, ' ' + words('plate.tab_bed', { x: jobFor(i).bed[0], y: jobFor(i).bed[1] })) : null, bad ? el('i', { className: 'bi bi-exclamation-triangle', 'aria-hidden': 'true' }) : null);
      })) : null,
      ...checks.flatMap((c, i) => [
        c.overlaps.length ? el('p', { className: C.error, dataset: { psPlateFull: String(i + 1) } }, words('plate.full', { n: i + 1 })) : null,
        c.off.length ? el('p', { className: C.error, dataset: { psPlateOff: String(i + 1) } }, words('plate.off', { n: i + 1 })) : null,
        plateKey(i) && plates[i].objects.some((o) => tooLarge(o, jobFor(i).bed)) ? el('p', { className: C.error, dataset: { psPlateUnfit: String(i + 1) } }, words('plate.printer_unfit', { n: i + 1, names: plates[i].objects.filter((o) => tooLarge(o, jobFor(i).bed)).map((o) => o.name).join(', ') })) : null,
      ]),
      s && (!blockDef() || own) ? el('label', { className: C.field }, words('plate.printer', { n: s.current + 1 }), ' ', el('select', { className: C.select, disabled: !!busy, dataset: { psPlatePrinter: '' }, onchange: (e) => setPlatePrinter(s.current, e.target.value) },
        el('option', { value: '', selected: !own }, words('plate.printer_stage', { name: words('printer.' + job.printer) })), ...Object.keys(PRINTERS).map((k) => el('option', { value: k, selected: k === own }, words('printer.' + k))))) : null,
      own ? el('p', { className: C.note, dataset: { psPlatePrinterNote: own } }, words('plate.printer_note', { n: s.current + 1, nozzle: here().nozzle })) : null,
      el('div', { className: C.row },
        el('button', { type: 'button', className: C.btn, disabled: !!busy || plateCount() >= MAX_PLATES, dataset: { psPlateAdd: '' }, onclick: addPlate }, words('plate.add')),
        s && s.count > 1 ? el('button', { type: 'button', className: C.btn, disabled: !!busy, dataset: { psPlateRemove: '' }, onclick: removePlate }, words('plate.remove', { n: s.current + 1 })) : null),
      el('div', { className: C.row },
        el('label', { className: C.field }, words('plate.gap'), ' ', el('input', { type: 'number', className: C.input + ' ps-gap', min: '0', max: '100', step: '1', value: String(gapNow()), dataset: { psPlateGap: '' }, onchange: (e) => {
          const v = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(v) && v >= 0 && v <= 100) { gapTyped = v; if (pstate()) keep({}); } else e.target.value = String(gapNow());
        } })),
        everything.length ? el('button', { type: 'button', className: C.btn, disabled: !!busy, dataset: { psPlateArrange: '' }, onclick: arrangeOnPlates }, words('plate.arrange')) : null),
      beside.length ? el('div', { dataset: { psBeside: String(beside.length) } },
        el('p', { className: C.note }, words('plate.beside')),
        el('ul', { className: C.list }, ...beside.map((o) => { const z = sizeOf(o); return el('li', {},
          el('button', { type: 'button', className: C.link, onclick: () => host.select(o.id) }, o.name),
          el('span', { className: C.note }, words('obj.size', { x: Math.round(z[0]), y: Math.round(z[1]), z: Math.round(z[2]) }))); }))) : null,
      s ? el('p', { className: C.note }, words('plate.kept')) : null,
      s ? el('p', { className: C.note, dataset: { psPlateOn: String(s.current + 1) } }, words('plate.on', { n: s.current + 1, count: plates[s.current].objects.length })) : null);
  }
  function stageBlock() {
    const objs = host.objects(), marks = new Set(extrasOf().regions.filter((r) => r.kind === 'body').map((r) => String(r.id))), printed = objs.filter((o) => !marks.has(String(o.id)));
    const plate = { off: checkPlate(objs, here().bed).off, overlaps: checkPlate(printed, here().bed).overlaps }, lift = objs.map((o, i) => (mayLift(sizeOf(o)) ? i : -1)).filter((i) => i >= 0);
    return el('div', { className: C.block },
      el('h3', { className: C.head }, words('h.stage')),
      blockDef() ? null : el('label', { className: C.field }, words('field.bed'), ' ', el('select', { className: C.select, dataset: { psBed: '' }, onchange: (e) => { setJob({ printer: e.target.value, bed: null }); host.showBed(job.bed); host.rerender(); } }, ...options(PRINTERS, 'printer', job.printer))),
      platesBlock(),
      objs.length ? el('ul', { className: C.list, dataset: { psObjects: '' } }, ...objs.map((o, i) => {
        const s = sizeOf(o), off = plate.off.includes(i);
        return el('li', { dataset: { psObject: String(o.id), off: off ? '1' : '0' } },
          el('button', { type: 'button', className: C.link, onclick: () => host.select(o.id) }, o.name),
          marks.has(String(o.id)) ? el('span', { className: C.note, dataset: { psMarks: '' } }, words('x.region.marks')) : null,
        el('span', { className: off ? C.error : C.note }, off ? words('obj.off') : words('obj.size', { x: Math.round(s[0]), y: Math.round(s[1]), z: Math.round(s[2]) })),
          el('button', { type: 'button', className: C.link, 'aria-label': words('obj.remove', { name: o.name }), onclick: () => { host.remove(o.id); host.rerender(); } }, words('obj.x')));
      })) : el('p', { className: C.note, dataset: { psEmpty: '' } }, words(plateCount() > 1 ? 'plate.empty' : 'stage.empty')),
      objs.length ? el('p', { className: C.note }, words('stage.move')) : null,
      plate.overlaps.length ? el('p', { className: C.note, dataset: { psOverlap: '' } }, words('stage.overlap')) : null,
      lift.length && !job.brim ? el('div', { dataset: { psLift: String(lift.length) } },
        el('p', { className: C.note }, words('lift.warn', { names: lift.map((i) => objs[i].name).slice(0, 3).join(', ') })),
        el('button', { type: 'button', className: C.btn, dataset: { psUseBrim: '' }, onclick: () => { setJob({ brim: 5 }); host.rerender(); } }, words('lift.use'))) : null,
      cornerLine(printed),
      objs.length ? el('div', { className: C.row },
        el('button', { type: 'button', className: C.btn, dataset: { psArrange: '' }, onclick: doArrange }, words('stage.arrange')),
        el('button', { type: 'button', className: C.btn, dataset: { psFit: '' }, onclick: fitAll }, words('stage.fit'))) : null);
  }
  function engineRow() {
    const def = currentDef(), id = def.id, st = engineState[id], more = host.moreSlicers?.() || [];
    if (!st) checkEngine();
    return [
      field(words('field.engine'), el('select', { className: C.select, dataset: { psEngine: '' }, onchange: (e) => { chosen = e.target.value; host.save('engine', chosen); checkEngine(); host.rerender(); } }, ...slicers().map((e) => el('option', { value: e.id, selected: e.id === id }, e.label || words('engine.' + e.id))))),
      st && !st.ok ? el('p', { className: C.note, dataset: { psEngineNeed: st.why } }, words('engine.need.' + st.why, { name: def.name })) : null,
      st && !st.ok && def.url ? el('div', { className: C.row },
        el('a', { className: C.link, href: def.url, target: '_blank', rel: 'noopener', dataset: { psEngineGet: '' } }, words('engine.get', { name: def.name })),
        host.studio ? el('button', { type: 'button', className: C.link, dataset: { psEngineFind: '' }, onclick: async () => { try { await host.studio.pick(id); } catch { /* the person closed the dialog */ } checkEngine(id); } }, words('engine.find')) : null) : null,
      more.length ? el('div', { className: C.row, dataset: { psMore: '' } }, el('span', { className: C.note }, words('engine.more')),
        ...more.map((m) => el('button', { type: 'button', className: C.link, dataset: { psAddSlicer: m.addon }, onclick: async () => { chosen = m.engine; host.save('engine', chosen); engineState = {}; await m.add(); host.rerender(); } }, words('engine.add', { name: m.name })))) : null,
    ].filter(Boolean);
  }
  // ---- settings saved under a name (ps-sets.js): the list is this browser's; a host with partSet can keep one with the model
  let setTyped = '';
  const savedSets = () => cleanSets(host.load('sets'));
  const summary = (s) => [
    s.quality && words('set.sum.quality', { v: words('quality.' + s.quality) }),
    s.infill !== undefined && words('set.sum.infill', { n: s.infill }),
    s.supports !== undefined && (s.supports ? words('set.sum.supports', { v: words('support.' + (s.supportStyle || 'columns')) }) : words('set.sum.nosupports')),
    s.brim !== undefined && (s.brim > 0 ? words('set.sum.brim', { n: s.brim }) : words('set.sum.nobrim')),
    s.skirt !== undefined && words(s.skirt ? 'set.sum.skirt' : 'set.sum.noskirt'),
    s.bridges !== undefined && words(s.bridges ? 'set.sum.bridges' : 'set.sum.nobridges'),
    s.seam && words('set.sum.seam', { v: words('seam.' + s.seam) }),
  ].filter(Boolean).join(' · ');
  function applySet(set) { setJob(set.settings); say(words('set.applied', { name: set.name })); }
  function saveSet() {
    const name = cleanName(setTyped);
    if (!name) { say(words('set.noname'), true); return; }
    const put = putSet(savedSets(), { name, settings: cleanSettings(job) });
    if (!put) { say(words('set.full'), true); return; }
    host.save('sets', put.list); setTyped = '';
    say(words(put.replaced ? 'set.replaced' : 'set.saved', { name }));
  }
  async function dropSet(name) {
    if (host.confirm && !(await host.confirm([words('set.remove.ask', { name })], { title: words('set.remove.title'), yes: words('set.remove.yes') }))) return;
    host.save('sets', removeSet(savedSets(), name));
    say(words('set.removed', { name }));
  }
  function keepSet(set, key = 'set.kept') { host.partSet.set(set); say(words(key, set ? { name: set.name } : {})); }
  function setsBlock() {
    const list = savedSets(), kept = host.partSet ? cleanSet(host.partSet.get()) : null, state = setState(list, kept);
    const link = (label, fn, data, aria) => el('button', { type: 'button', className: C.link, dataset: data, 'aria-label': aria, onclick: fn }, label);
    return el('div', { className: 'ps-sets', dataset: { psSets: String(list.length) } },
      kept ? el('div', { className: 'ps-part-set', dataset: { psPartSet: state } },
        el('p', { className: C.note }, words('set.part', { name: kept.name })),
        el('p', { className: C.note, dataset: { psPartSummary: '' } }, summary(kept.settings)),
        el('p', { className: C.note }, words('set.state.' + state, { name: kept.name })),
        el('div', { className: C.row },
          el('button', { type: 'button', className: C.btn, dataset: { psPartUse: '' }, onclick: () => applySet(kept) }, words('set.part.use')),
          state === 'differs' ? link(words('set.part.update'), () => keepSet(list.find((x) => x.name.toLowerCase() === kept.name.toLowerCase())), { psPartUpdate: '' }) : null,
          link(words('set.part.off'), () => keepSet(null, 'set.taken_off'), { psPartOff: '' }))) : null,
      list.length ? el('ul', { className: C.list, 'aria-label': words('set.list') }, ...list.map((s) => el('li', { dataset: { psSetRow: s.name } },
        el('button', { type: 'button', className: C.link, title: summary(s.settings), dataset: { psSetUse: s.name }, onclick: () => applySet(s) }, s.name),
        host.partSet ? link(words('set.keep'), () => keepSet(s), { psSetKeep: s.name }, words('set.keep.aria', { name: s.name })) : null,
        link(words('obj.x'), () => dropSet(s.name), { psSetRemove: s.name }, words('set.remove.aria', { name: s.name }))))) : null,
      el('div', { className: C.row },
        el('input', { type: 'text', className: C.input + ' ps-search', value: setTyped, maxlength: '60', placeholder: words('set.name'), 'aria-label': words('set.name'), dataset: { psSetName: '' }, oninput: (e) => { setTyped = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); setTyped = e.target.value; saveSet(); } } }),
        el('button', { type: 'button', className: C.btn, dataset: { psSetSave: '' }, onclick: saveSet }, words('set.save'))));
  }
  function settingsBlock() {
    return el('div', { className: C.block },
      el('h3', { className: C.head }, words('h.settings')),
      ...(linkDef() ? [el('p', { className: C.note, dataset: { psLinkSlicer: '' } }, words('link.slicer'))] : engineRow()),
      setsBlock(),
      field(words('field.material'), el('select', { className: C.select, dataset: { psMaterial: '' }, onchange: (e) => { setJob({ material: e.target.value }); host.rerender(); } }, ...options(MATERIALS, 'material', job.material))),
      field(words('field.quality'), el('select', { className: C.select, dataset: { psQuality: '' }, onchange: (e) => setJob({ quality: e.target.value }) }, ...options(QUALITIES, 'quality', job.quality))),
      field(words('field.walls'), el('input', { type: 'number', className: C.input, min: '1', max: '8', step: '1', value: ownWalls === null ? '' : String(ownWalls), placeholder: String(job.walls), dataset: { psWalls: '' }, onchange: (e) => { setJob({ walls: e.target.value }); e.target.value = ownWalls === null ? '' : String(ownWalls); e.target.placeholder = String(job.walls); host.rerender(); } })),
      field(words('field.infill'), el('input', { type: 'number', className: C.input, min: '0', max: '100', step: '5', value: String(job.infill), dataset: { psInfill: '' }, onchange: (e) => { setJob({ infill: e.target.value }); e.target.value = String(job.infill); } })),
      el('label', { className: C.check }, el('input', { type: 'checkbox', checked: job.bridges, dataset: { psBridges: '' }, onchange: (e) => setJob({ bridges: e.target.checked }) }), ' ', words('field.bridges')),
      field(words('field.seam'), el('select', { className: C.select, dataset: { psSeam: '' }, onchange: (e) => setJob({ seam: e.target.value }) }, ...['aligned', 'nearest'].map((k) => el('option', { value: k, selected: job.seam === k }, words('seam.' + k))))),
      field(words('field.brim'), el('input', { type: 'number', className: C.input, min: '0', max: '20', step: '1', value: String(job.brim), dataset: { psBrim: '' }, onchange: (e) => { setJob({ brim: e.target.value }); e.target.value = String(job.brim); host.rerender(); } })),
      el('label', { className: C.check }, el('input', { type: 'checkbox', checked: job.supports, dataset: { psSupports: '' }, onchange: (e) => { setJob({ supports: e.target.checked }); host.rerender(); } }), ' ', words('field.supports')),
      job.supports ? field(words('field.support_style'), el('select', { className: C.select, dataset: { psSupportStyle: '' }, onchange: (e) => { setJob({ supportStyle: e.target.value }); host.rerender(); } }, ...['columns', 'tree'].map((k) => el('option', { value: k, selected: job.supportStyle === k }, words('support.' + k))))) : null,
      job.supports && job.supportStyle === 'tree' && !linkDef() && currentDef().id === 'kiri' ? el('p', { className: C.note, dataset: { psTreeUnsupported: '' } }, words('support.kiri', { name: currentDef().label || currentDef().name })) : null,
      linkDef() ? null : el('details', {}, el('summary', {}, words('field.gcode')),
        field(words('field.start'), el('textarea', { className: C.input, rows: 5, spellcheck: false, dataset: { psStart: '' }, onchange: (e) => setJob({ start: e.target.value }) }, job.start)),
        field(words('field.end'), el('textarea', { className: C.input, rows: 4, spellcheck: false, dataset: { psEnd: '' }, onchange: (e) => setJob({ end: e.target.value }) }, job.end)),
        field(words('field.pause'), el('textarea', { className: C.input, rows: 2, spellcheck: false, dataset: { psPauseGcode: '' }, onchange: (e) => { setJob({ pauseGcode: e.target.value }); host.rerender(); } }, job.pauseGcode))));
  }
  function printerBlock() {
    const usb = printer.kind === 'usb', via = linkDef();
    return el('div', { className: C.block },
      el('h3', { className: C.head }, words('h.printer')),
      field(words('field.connection'), el('select', { className: C.select, dataset: { psKind: '' }, onchange: (e) => {
        const l = links().find((x) => x.id === e.target.value);
        linkId = l ? l.id : ''; host.save('link', linkId);
        if (l) { setJob({ printer: l.printer, bed: null }); host.showBed(job.bed); } else setPrinter({ kind: e.target.value });
        host.rerender();
      } }, ...KINDS.map((k) => el('option', { value: k, selected: !via && k === printer.kind }, words('kind.' + k))), ...links().map((l) => el('option', { value: l.id, selected: via === l }, l.label)))),
      (host.moreLinks?.() || []).length ? el('div', { className: C.row, dataset: { psMoreLinks: '' } }, ...host.moreLinks().map((m) => el('button', { type: 'button', className: C.link, dataset: { psAddLink: m.addon }, onclick: async () => { await m.add(); host.rerender(); } }, words('link.add', { name: m.name })))) : null,
      via ? el('div', {},
        el('ol', { className: C.steps, dataset: { psSteps: '' } }, ...via.steps.map((st) => el('li', {}, st.text, st.url ? [' ', el('a', { className: C.link, href: st.url, target: '_blank', rel: 'noopener' }, st.link)] : null))),
        el('p', { className: C.note }, via.note),
        host.studio ? null : el('p', { className: C.note, dataset: { psLinkNeedsStudio: '' } }, words('link.needs_studio'))) :
      usb ? (MarlinLink.supported(host.serial)
        ? el('div', { className: C.row },
          link.state.connected ? el('span', { className: C.note, dataset: { psConnected: '' } }, words('usb.connected')) : null,
          el('button', { type: 'button', className: C.btn, dataset: { psConnect: '' }, onclick: async () => { if (link.state.connected) await link.disconnect(); else { const r = await link.connect(); if (!r.ok && r.why !== 'cancelled') say(failText(r.why), true); } host.rerender(); } }, words(link.state.connected ? 'usb.disconnect' : 'usb.connect')))
        : el('p', { className: C.note, dataset: { psNoSerial: '' } }, words('usb.none')))
        : el('div', {},
          field(words('field.address'), el('input', { type: 'text', className: C.input, value: printer.url, placeholder: 'http://192.168.1.50', spellcheck: false, dataset: { psUrl: '' }, onchange: (e) => setPrinter({ url: e.target.value }) })),
          field(words('field.key'), el('input', { type: 'password', autocomplete: 'off', className: C.input, value: printer.key, dataset: { psKey: '' }, onchange: (e) => setPrinter({ key: e.target.value }) })),
          el('p', { className: C.note }, words('net.note')),
          el('div', { className: C.row },
            el('button', { type: 'button', className: C.btn, dataset: { psTest: '' }, onclick: async () => { const r = await testLink(printer, { fetchFn: host.fetchFn }); linkNote = r.ok ? { text: words('net.ok') } : { text: failText(r.why), error: true }; host.rerender(); } }, words('net.test')),
            linkNote ? el('span', { className: linkNote.error ? C.error : C.note, dataset: { psLinkNote: '' } }, linkNote.text) : null)));
  }
  function sendBlock() {
    const running = link.state.running;
    const pct = progress && progress.total ? Math.round(progress.sent / progress.total * 100) : progress && progress.layers ? Math.round(progress.layer / progress.layers * 100) : null;
    return el('div', { className: C.block + ' ' + C.send },
      el('div', { className: C.row },
        el('button', { type: 'button', className: C.primary, disabled: !!busy, dataset: { psSend: '' }, onclick: send }, el('i', { className: 'bi bi-printer', 'aria-hidden': 'true' }), ' ', words('send.button')),
        busy === 'slice' ? el('button', { type: 'button', className: C.btn, dataset: { psCancel: '' }, onclick: () => abort?.abort() }, words('send.cancel')) : null,
        running ? el('button', { type: 'button', className: C.btn, dataset: { psStop: '' }, onclick: () => link.stop() }, words('send.stop')) : null),
      busy === 'slice' || busy === 'send' ? el('p', { className: C.note, dataset: { psProgress: '' } }, words(busy === 'slice' ? 'progress.slice' : 'progress.send', { n: pct ?? 0 })) : null,
      message ? el('p', { className: message.error ? C.error : C.note, role: message.error ? 'alert' : 'status', dataset: { psMessage: '' } }, message.text) : null,
      linkDef() ? null : el('div', { className: C.row },
        el('button', { type: 'button', className: C.link, disabled: !!busy, dataset: { psPreviewGo: '' }, onclick: showPreview }, words('preview.button')),
        el('button', { type: 'button', className: C.link, disabled: !!busy, dataset: { psSave: '' }, onclick: saveGcode }, words('save.button'))),   // our generic start G-code is not for a printer add-on's machine
      make3mf ? el('div', { className: C.row }, el('button', { type: 'button', className: C.link, disabled: !!busy, dataset: { psSave3mf: '' }, onclick: save3mf }, words('save.3mf'))) : null,
      saveAllRow());
  }
  function saveAllRow() {
    if (plateCount() < 2) return null;
    const kinds = linkDef() ? ['3mf', 'stl'] : ['gcode', '3mf', 'stl'];
    return el('div', { className: C.row, dataset: { psSaveAllRow: '' } },
      el('label', { className: C.field }, words('plate.format'), ' ', el('select', { className: C.select, dataset: { psFormat: '' }, onchange: (e) => { format = e.target.value; } },
        ...kinds.map((k) => el('option', { value: k, selected: k === (kinds.includes(format) ? format : '3mf') }, words('plate.format.' + k))))),
      el('button', { type: 'button', className: C.btn, disabled: !!busy, dataset: { psSaveAll: '' }, onclick: saveAll }, words('plate.save_all')));
  }
  return {
    link, addItem, choosePlate,
    panel: ({ small = false } = {}) => {
      followBed();
      const def = blockDef();
      if (def && plateKey(plateIndex())) {
        const refusal = el('div', { className: C.block, dataset: { psPlateKind: '' } }, el('p', { className: C.error, role: 'alert' }, words('plate.printer_kind', { n: plateIndex() + 1, name: def.label })));
        return small ? [refusal] : [techRow(), libraryBlock(), stageBlock(), refusal].filter(Boolean);
      }
      if (def) return small ? def.build(blockCtx(true)).filter(Boolean) : [techRow(), libraryBlock(), stageBlock(), ...def.build(blockCtx(false))].filter(Boolean);
      return small ? [sendBlock()] : [techRow(), libraryBlock(), stageBlock(), settingsBlock(), extrasBlock(), printerBlock(), previewBlock(), sendBlock()].filter(Boolean);
    },
    refresh: () => host.rerender(),
    job: () => job,
    beds: () => bedsNow(),
    engine: () => currentDef().id,
    dispose: () => { abort?.abort(); link.disconnect(); },
  };
}
