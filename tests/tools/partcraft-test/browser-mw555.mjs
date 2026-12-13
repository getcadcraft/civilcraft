#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** browser-mw555.mjs — runs browser-mw183.mjs's run(h) (it holds the MW.555 checks too) with Exact Solids on, for tools/gpu-remote/run.sh (which cannot pass PC_EXACT). */
import { run } from './browser-mw183.mjs';
const { startHarness, cliArgs } = await import('./browser-harness.mjs');
const h = await startHarness({ ...cliArgs(), exact: false });
try {
  await h.pc(() => { const k = 'cc-addons:partcraft', p = JSON.parse(localStorage.getItem(k) || '{}'); p.on = { ...(p.on || {}), 'exact-solids': true }; localStorage.setItem(k, JSON.stringify(p)); });
  await h.open();
  await h.page.waitForFunction(() => window.ccExactSolids, null, { timeout: 30000 });
  await run(h);
} catch (err) { await h.failed(err); }
await h.finish();
