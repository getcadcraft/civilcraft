#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: public_html/assets/apps/partcraft/dev public_html/assets/vendor/manifold-3d/current public_html/assets/scripts
/** browser-separate-default.mjs — 0.16 MW.1207: browser-separate.mjs on the default kernel (the remote runner passes no PC_EXACT, so this sets it). */
process.env.PC_EXACT = '0';
process.env.MW1207_DEFAULT = '1';
const { startHarness, cliArgs } = await import('./browser-harness.mjs');
const { run } = await import('./browser-separate.mjs');
const h = await startHarness({ ...cliArgs(), exact: false });
try { await run(h); } catch (err) { await h.failed(err); }
await h.finish();
