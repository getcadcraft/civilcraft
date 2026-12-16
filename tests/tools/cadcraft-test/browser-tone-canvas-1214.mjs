#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-tone-canvas-1214.mjs — a layout switch repaints the canvas in the new layout's tone, no reload (owner 2026-12-14: the canvas kept the
 * last layout's dark background after leaving Drafting). Opens CadCraft in Drafting (dark tone), switches to PRO-cad1 and back, and compares
 * the canvas background with a fresh page in each layout.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-tone-canvas-1214.mjs     (root)
 */
import { start, ok, finish } from './msg1209-harness.mjs';
const lab = await start('tone1214', 'tone-canvas');
const bg = (cc) => cc(() => window.cadcraft.view._modelPal?.bg);
const fresh = {};
for (const l of ['drafting', 'pro-cad1']) { const s = await lab.open({ url: '/lab/cadcraft?workspace=' + l, viewport: { width: 1280, height: 800 } }); await s.page.waitForTimeout(2500); fresh[l] = await bg(s.cc); await s.ctx.close(); }
console.log('  fresh pages:', JSON.stringify(fresh));
ok(fresh.drafting !== fresh['pro-cad1'], 'Drafting and PRO-cad1 draw different canvas backgrounds on a fresh page');
const s = await lab.open({ url: '/lab/cadcraft', viewport: { width: 1280, height: 800 } });   // no ?workspace= (it pins the layout)
await s.page.waitForTimeout(2500);
const go = async (k) => { await s.cc((k) => window.ccShellWorkspace.set(k), k); await s.page.waitForTimeout(1500); return bg(s.cc); };
const lay = () => s.cc(() => window.ccWorkspaceEngine?.layout);
const d0 = await go('drafting'); ok(await lay() === 'drafting' && d0 === fresh.drafting, 'switched to Drafting: the canvas is Drafting\'s (' + d0 + ')');
const a = await go('pro-cad1'); ok(await lay() === 'pro-cad1' && a === fresh['pro-cad1'], 'Drafting to PRO-cad1 without a reload: the canvas is PRO-cad1\'s (' + a + ')');
await s.shot('1-procad1-after-drafting');
const b = await go('drafting'); ok(b === fresh.drafting, 'and back to Drafting: the canvas is Drafting\'s (' + b + ')');
await s.ctx.close();
await lab.done();
finish();
