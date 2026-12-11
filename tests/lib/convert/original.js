/* SPDX-License-Identifier: Apache-2.0 */
/**
 * original.js — CVT.1, "Original file, unchanged" (owner 2026-12-07: whatever the apps read, they can give back as the same format with no
 * conversion). The bytes of each CAD file opened are kept as they came, and saved again under the same name. Nothing of the app's model is
 * in that file: edits are not. The copy lives in this page only (not in saved documents, not after a reload), and the app says so when it
 * is asked for and there is none. A Tekla model folder is many files and is not kept: it stays where it is on the disk.
 *
 *   keepOriginal(file)                               // at the app's open / import, before the file is read
 *   await saveOriginal({ t, app, download, say })    // download(blob, name, type)
 */
import { engineExtensions, extensionOf, MAX_BYTES } from './host.js';
import { askBox } from './box.js';

const MAX_KEPT = 12;
const MAX_TOTAL = 400 * 1024 * 1024;
let kept = [];

/** Never throws: opening the file must not depend on this. */
export function keepOriginal(file) {
  try {
    const name = String(file.name || '');
    if (!engineExtensions().includes(extensionOf(name)) || !(file.size <= MAX_BYTES)) return;
    const blob = (file.arrayBuffer ? file.arrayBuffer() : file.bytes()).then((b) => new Blob([b]));
    blob.catch(() => { kept = kept.filter((k) => k.blob !== blob); });
    kept = [{ name, size: file.size, blob }, ...kept.filter((k) => k.name !== name)].slice(0, MAX_KEPT);
    let total = 0;
    kept = kept.filter((k, i) => (total += k.size) <= MAX_TOTAL || i === 0);
  } catch { /* nothing kept; saveOriginal says there is none */ }
}

export const originals = () => kept.map((k) => ({ name: k.name, size: k.size }));

export async function saveOriginal({ t, app, download, say }) {
  if (!kept.length) {
    await askBox({ title: t('convert.original.title'), lines: [t('convert.original.none', { app })], buttons: [['close', t('convert.original.close'), true]], data: 'original-none' });
    return null;
  }
  let one = kept[0];
  if (kept.length > 1) {
    const pick = await askBox({
      title: t('convert.original.title'), lines: [t('convert.original.which'), t('convert.original.edits', { app })], data: 'original-which',
      buttons: [...kept.map((k, i) => [i, k.name, false]), ['no', t('convert.original.cancel'), true]],
    });
    if (typeof pick !== 'number') return null;
    one = kept[pick];
  }
  download(await one.blob, one.name, 'application/octet-stream');
  say(t('convert.original.done', { file: one.name, app }));
  return one.name;
}
