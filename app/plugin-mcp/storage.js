/* SPDX-License-Identifier: Apache-2.0 */
/** Safe optional localStorage access (no storage in headless Node). */
const store = () => {
  try { return globalThis.localStorage || null; } catch { return null; }
};
export const lsGet = (key) => {
  try { const s = store(); return s ? s.getItem(key) || '' : ''; } catch { return ''; }
};
export const lsSet = (key, val) => {
  try { const s = store(); if (s) s.setItem(key, String(val)); } catch { /* blocked */ }
};
