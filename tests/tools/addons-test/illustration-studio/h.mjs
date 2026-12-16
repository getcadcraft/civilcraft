/* SPDX-License-Identifier: Apache-2.0 */
let pass = 0, fail = 0;
export const ok = (c, m, extra = '') => { if (c) { pass++; } else { fail++; console.log('  FAIL ' + m + (extra ? ' — ' + extra : '')); } };
export const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
export const done = () => { console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); };
