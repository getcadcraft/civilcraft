/* SPDX-License-Identifier: Apache-2.0 */
// 0.14 MW.549: runs browser-extrude-dir.mjs with PC_EXACT=0 (the gpu runner does not pass env).
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/scripts public_html/assets/vendor/manifold-3d
process.env.PC_EXACT = '0';
await import('./browser-extrude-dir.mjs');
