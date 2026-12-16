#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-drafting-setting-1214.mjs — Settings › Global › Interface style lists Drafting with the built-in styles (owner 2026-12-14: it sat
 * under "From add-ons and files"), in BimCraft and CadCraft; CadCraft also lists 2D Drafting.
 *   flock /var/lock/cmp-browser.lock node tools/cadcraft-test/browser-drafting-setting-1214.mjs     (root)
 */
import { start, ok, finish } from './msg1209-harness.mjs';
const lab = await start('dset1214', 'drafting-setting');
for (const app of ['bimcraft', 'cadcraft']) {
  console.log('\n######## ' + app);
  const s = await lab.open({ url: '/lab/' + app, viewport: { width: 1280, height: 800 }, lunits: app === 'cadcraft' ? 2 : 0, ready: () => !!document.querySelector('input[name="workspace"]') && document.readyState === 'complete' });
  const { cc } = s;
  const r = await cc(() => {
    const main = [...document.querySelectorAll('input[name="workspace"]')].filter((i) => !i.closest('[data-ws-extra-list]')).map((i) => i.value);
    const extra = [...document.querySelectorAll('[data-ws-extra-list] input[name="workspace"]')].map((i) => i.value);
    const name = (v) => document.querySelector('input[name="workspace"][value="' + v + '"]')?.closest('label')?.querySelector('.shell-ws-name')?.textContent.trim();
    return { main, extra, drafting: name('drafting'), d2: name('drafting2d') };
  });
  console.log('  ', JSON.stringify(r));
  ok(r.main.includes('drafting'), app + ': Drafting is with the built-in styles (' + r.drafting + ')');
  ok(!r.extra.includes('drafting'), app + ': Drafting is not under "From add-ons and files"');
  if (app === 'cadcraft') ok(r.main.includes('drafting2d'), 'cadcraft: 2D Drafting is with the built-in styles (' + r.d2 + ')');
  if (app === 'bimcraft') ok(!r.main.includes('drafting2d'), 'bimcraft: 2D Drafting is not offered');
  await s.ctx.close();
}
await lab.done();
finish();
