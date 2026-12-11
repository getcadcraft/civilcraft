/* SPDX-License-Identifier: Apache-2.0 */
// 0.14 MW.549: runs browser-extrude-dir.mjs with PC_EXACT=0 (the gpu runner does not pass env).
process.env.PC_EXACT = '0';
await import('./browser-extrude-dir.mjs');
