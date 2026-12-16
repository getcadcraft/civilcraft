/* SPDX-License-Identifier: Apache-2.0 */
/** pdf-textfont.js (shim, written by tools/draftkit/sync.mjs; edit tools/draftkit/shims/pdf-textfont.js): the shared font dropdown's
 *  list of this computer's fonts. A host replaces it with setFontSources(); this is the plain browser list. null = no such API. */
export async function listLocalFonts() {
  if (typeof globalThis.queryLocalFonts !== 'function') return null;
  try { return await globalThis.queryLocalFonts(); } catch { return []; }
}
