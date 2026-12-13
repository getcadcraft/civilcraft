/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — parse-failure diagnostics of a file-format reader: technical English that names the format's own fields and limits (0.14 fixup 2026-12-12, flagged for the owner) */
/**
 * read-pdf3d.js — a PDF that carries 3D (CVT.3). Finds the 3D annotation streams (`/Subtype /U3D` or `/PRC`; ISO 32000 section 13.6),
 * inflates them (FlateDecode, or none) and reads a U3D stream with read-u3d.js; every U3D stream in the file is read and placed
 * side by side in one scene. A PRC stream is found and said, not read (ISO 14739-1 is not freely published; no PRC decoder yet).
 *   readPdf3d(bytes) → async scene
 */
import { newScene, note, u8, bad, inflate, mergeMeshes } from './core.js';
import { readU3d, sniffU3d } from './read-u3d.js';

export async function readPdf3d(input) {
  const b = u8(input); const txt = new TextDecoder('latin1').decode(b);
  if (!txt.startsWith('%PDF-')) throw bad('PDF', 'it does not start with %PDF-');
  const S = newScene('3D PDF', 'y', null); let u3d = 0, prc = 0;
  const re = /<<((?:(?!>>\s*stream)[\s\S])*?)>>\s*stream\r?\n/g; let m;
  while ((m = re.exec(txt))) {
    const dict = m[1]; const sub = /\/Subtype\s*\/(U3D|PRC)\b/.exec(dict); if (!sub) continue;
    const start = m.index + m[0].length; let end = txt.indexOf('endstream', start); if (end < 0) end = b.length;
    let data = b.subarray(start, end); while (data.length && (data[data.length - 1] === 10 || data[data.length - 1] === 13)) data = data.subarray(0, data.length - 1);
    if (/\/FlateDecode|\/Fl\b/.test(dict)) { try { data = await inflate(data, 'deflate'); } catch { note(S, 'a 3D stream could not be inflated'); continue; } }
    if (sub[1] === 'PRC') { prc++; continue; }
    if (!sniffU3d(data)) { note(S, 'a 3D stream was not U3D'); continue; }
    u3d++; try { const s = readU3d(data); S.meshes.push(...s.meshes); for (const [k, v] of Object.entries(s.notes)) note(S, k, v); } catch (e) { note(S, 'a U3D stream could not be read: ' + e.message.replace(/^This U3D file is damaged: /, '')); }
  }
  if (prc) note(S, 'PRC 3D streams in this PDF are not read (no free PRC specification)', prc);
  if (!u3d && !prc) throw bad('PDF', 'it carries no 3D (no U3D or PRC stream)');
  if (!S.meshes.length) throw bad('PDF', prc ? 'its 3D is PRC, which is not read' : 'no U3D mesh could be decoded');
  if (S.meshes.length > 200) { const all = S.meshes.splice(0); S.meshes.push(mergeMeshes(all, '3D PDF scene')); }
  return S;
}
