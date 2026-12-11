/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ifc-out.js — CVT.1: "IFC from the opened file". For a file an app opened through the conversion engine, the engine writes its OWN model
 * of that file as IFC 4 (exact faces where it can, triangles elsewhere). It is not the app's model: edits made after opening are not in it,
 * and an app's own IFC export stays what it was. The menu buttons carry data-engine-ifc and stay hidden until a file has been opened.
 *
 *   rememberSource(file, module, key)      // after an engine open; `key` is whatever the app uses to see the file is still in the document
 *   const src = findSource((s) => …)       // newest first
 *   const done = await saveIfc(src, { t, download });   // { file, lines } for the app's own box, null when the person pressed Cancel
 *
 * The words are the app's (lang/en.json `convert.ifc.*`, the same in every app).
 */
import { toIfc } from './host.js';
import { canConvert } from './flags.js';
import { openCue } from './cue.js';

const MAX_LISTED = 12;
let sources = [];

export function rememberSource(file, module, key = file.name) {
  if (!canConvert(module, 'ifc')) return;
  sources = [{ file, module, key }, ...sources.filter((s) => s.key !== key)].slice(0, 20);
  for (const b of document.querySelectorAll('[data-engine-ifc]')) b.hidden = false;
}

export const findSource = (has) => sources.find(has) || null;

/** The lines the app shows after saving: what the written file's own property set says about each part. */
export function ifcLines(parts, source, t) {
  const n = { exact: 0, closed: 0, open: 0 };
  for (const p of parts) if (p.how in n) n[p.how]++;
  const how = (p) => t('convert.ifc.' + p.how) + (p.sheet ? ' ' + t('convert.ifc.sheet') : '');
  return [
    t('convert.ifc.from', { source }),
    t('convert.ifc.count', { n: parts.length, exact: n.exact, closed: n.closed, open: n.open }),
    ...parts.slice(0, MAX_LISTED).map((p) => t('convert.ifc.part', { name: p.name, how: how(p) })),
    ...(parts.length > MAX_LISTED ? [t('convert.ifc.more', { n: parts.length - MAX_LISTED })] : []),
    t('convert.ifc.pset'),
  ];
}

export async function saveIfc(source, { t, download }) {
  const cue = openCue({ t, kind: 'export', name: 'IFC', module: 'step', why: t('convert.cue.why_ifc') });
  try {
    let got;
    try { got = await toIfc(source.file, { onProgress: cue.progress, signal: cue.signal }); } catch (e) {
      if (e && e.cancelled) return null;
      throw new Error(t('convert.ifc.failed', { error: e.code === 'refused' ? e.vars.why : String((e && e.message) || e) }));
    }
    if (!got.parts.length) throw new Error(t('convert.ifc.empty'));
    const file = source.file.name.replace(/(\.(prt|asm))?\.[^.]+$/i, '') + ' - engine.ifc';   // i18n-ignore: a file name
    download(got.ifcBytes, file, 'application/x-step');
    return { file, lines: ifcLines(got.parts, source.file.name, t), parts: got.parts };
  } finally { cue.close(); }
}
