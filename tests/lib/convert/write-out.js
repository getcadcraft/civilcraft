/* SPDX-License-Identifier: Apache-2.0 */
/**
 * write-out.js — CVT.1: a new file of another CAD format from the app's OWN model, as it is now (owner 2026-12-07: the writers on). The app
 * gives its STEP export (as for IGES); the conversion engine writes the target format from it, reads its own file back and compares faces
 * and volume. A file that would be short of geometry is never saved without the person saying so. FreeCAD's document is the one the app
 * packs itself (fcstd-out.js): the engine's FreeCAD writer only rewrites a document it read.
 *
 *   await writeCad('sldprt', { stepText, base, t, download, say })        // download(bytes, name, type), say(text)
 *   await writeCad('rhino', { …, fallbacks: [{ step, fcstd? }, …] })     // flat-faceted forms of the model, tried in turn when the write loses geometry
 *   await writeCad('fcstd', { …, fcstd: () => bytes })
 *   await writeCad('step' | 'iges', { …, app })                          // ModelCraft: its flat faces (PartCraft has its own STEP and IGES exports)
 */
import { engineClient, sized, cancelledError, restampIges } from './host.js';
import { canConvert } from './flags.js';
import { openCue } from './cue.js';
import { askBox, noteBox } from './box.js';

export const TARGETS = {
  step: { ext: 'step', name: 'STEP' },
  iges: { ext: 'igs', name: 'IGES' },
  fcstd: { ext: 'FCStd', name: 'FreeCAD' },
  sldprt: { ext: 'sldprt', name: 'SolidWorks', note: true },
  f3d: { ext: 'f3d', name: 'Fusion', note: true },
  rhino: { ext: '3dm', name: 'Rhino', note: true },
  usd: { ext: 'usda', name: 'USD', note: true },
};
export const REPORT_URL = 'https://getcadcraft.com/share-testfiles?tag=cvt-write';
const VOLUME_TOL = 1e-4;
const num = (v) => Number(v.toPrecision(6)).toLocaleString('en-US', { maximumFractionDigits: 3 });
const finite = Number.isFinite;

/** What the file read back says against the STEP it was made from. */
export function compare(was, back) {
  const short = !back.faces || back.faces < was.faces;
  const both = finite(was.volume) && finite(back.volume);
  const volume = both && Math.abs(back.volume - was.volume) > Math.abs(was.volume) * VOLUME_TOL;
  return { short, volume, bad: short || volume, unmeasured: finite(was.volume) && !finite(back.volume) };
}

async function attempt(to, step, { cv, base, app, onProgress, stopped, fcstd, cue }) {
  const open = async (bytes, name) => {
    const d = await cv.open(bytes, name, onProgress);
    try { return { doc: d.doc, faces: d.summary.counts.faces, volume: (await cv.measure(d.doc))?.volume }; } catch (e) { cv.close(d.doc); throw e; }
  };
  const src = await open(new TextEncoder().encode(step), base + '.step');
  let bytes;
  try {
    stopped();
    bytes = to === 'step' ? new TextEncoder().encode(step) : to === 'fcstd' ? await fcstd() : await cv.save(src.doc, to, onProgress);
  } finally { cv.close(src.doc); }
  if (to === 'iges') bytes = new TextEncoder().encode(restampIges(new TextDecoder().decode(bytes), { app, file: base + '.igs' }));
  stopped();
  cue.progress({ phase: 'readback' });
  // the engine empties the buffer it is given: read back a copy
  let back = { faces: 0, volume: undefined };
  try { back = await open(bytes.slice(), base + '.' + TARGETS[to].ext.toLowerCase()); cv.close(back.doc); } catch (e) { if (e && e.cancelled) throw e; back.error = String((e && e.message) || e); }
  stopped();
  return { bytes, was: src, back, ...compare(src, back) };
}

export async function writeCad(to, { stepText, fallbacks = [], fcstd = null, base, app = 'CadCraft', t, download, say }) {
  const T = TARGETS[to];
  const file = base + '.' + T.ext;
  if (to !== 'step' && !canConvert('step', to)) { say(t('convert.write.off', { name: T.name })); return null; }
  const cue = openCue({ t, kind: 'export', name: T.name, module: to === 'fcstd' ? 'fcstd' : to, why: t('convert.write.why') });
  const stopped = () => { if (cue.signal.aborted) throw cancelledError(); };
  let checking = false;
  const forward = sized((p) => { if (!(checking && p.phase === 'open')) cue.progress(p); });
  const onProgress = (p) => { if (p.phase === 'write') checking = true; forward(p); };
  const o = { cv: engineClient(), base, app, onProgress, stopped, fcstd, cue };
  try {
    let r = await attempt(to, stepText, o), faceted = false;
    for (const other of fallbacks) {
      if (!r.bad) break;
      checking = false;
      try {
        const f = await attempt(to, await other.step(), { ...o, fcstd: other.fcstd || fcstd });
        if (!f.bad) { r = f; faceted = true; }
      } catch (e) { if (e && e.cancelled) throw e; /* the next form, or the first result with its warning */ }
    }
    cue.close();
    const figures = { name: T.name, faces: r.back.faces, was: r.was.faces, volume: finite(r.back.volume) ? num(r.back.volume) : '?', wasvolume: finite(r.was.volume) ? num(r.was.volume) : '?' };
    // our reader refused its own file (too large for it): not proof that faces are missing, so the person decides
    if (r.back.error) r.unread = true;
    if (!r.back.faces && !r.unread) { await askBox({ title: t('convert.write.nothing_title', { name: T.name }), lines: [t('convert.write.nothing', figures)], buttons: [['close', t('convert.write.cancel'), true]], data: 'write-nothing' }); say(t('convert.write.not_saved', { file })); return null; }
    if (r.bad) {
      const ok = await askBox({
        title: t('convert.write.missing_title', { name: T.name }), data: 'write-missing',
        lines: [r.unread ? t('convert.write.unread', figures) : r.short ? t('convert.write.missing_faces', figures) : t('convert.write.missing_volume', figures), t('convert.write.use_step')],
        buttons: [['save', t('convert.write.anyway'), false], ['no', t('convert.write.cancel'), true]],
      });
      if (ok !== 'save') { say(t('convert.write.not_saved', { file })); return null; }
    }
    download(r.bytes, file, 'application/octet-stream');
    say([
      r.unread ? t('convert.write.done_unread', { file }) : r.bad ? t('convert.write.done_short', { file, ...figures }) : t('convert.write.done', { file, faces: r.back.faces }),
      !r.bad && r.unmeasured ? t('convert.write.unmeasured') : '',
      faceted ? t('convert.write.faceted', figures) : '',
    ].filter(Boolean).join(' '));
    if (T.note) noteBox({ text: t('convert.write.unproven.' + to), link: { href: REPORT_URL, text: t('convert.write.tell') }, close: t('convert.write.close') });
    return { file, faceted, short: r.bad, faces: r.back.faces, was: r.was.faces };
  } catch (e) {
    say(e && e.cancelled ? t('convert.cue.stopped') : t('convert.write.failed', { name: T.name, error: String((e && e.message) || e) }));
    return null;
  } finally { cue.close(); }
}
