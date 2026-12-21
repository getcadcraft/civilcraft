#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// Compile-only check of every WGSL stage of the path tracer on the lab page (no render): prints each stage's errors.
//   node tools/gpu-remote/wgsl-compile-mw1145.mjs
import { launch, BASE } from './browser.mjs';
const browser = await launch({ webgpu: true });
const page = await (await browser.newContext()).newPage();
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate((b) => { globalThis.__bad = b; }, process.argv.includes('--bad'));
const out = await page.evaluate(async (base) => {
  const W = await import(base + '/assets/apps/modelcraft/dev/render/pt-wgsl.js');
  const ad = await navigator.gpu?.requestAdapter();
  if (!ad) return { none: true };
  const dev = await ad.requestDevice();
  const res = {};
  for (const st of W.STAGES) {
    const m = dev.createShaderModule({ code: W.stageSource(st) + (globalThis.__bad ? ' fn zz( { ' : '') });
    const info = await m.getCompilationInfo();
    res[st] = info.messages.filter((x) => x.type === 'error').map((x) => x.lineNum + ': ' + x.message).slice(0, 4);
  }
  return res;
}, BASE);
console.log(JSON.stringify(out, null, 1));
await browser.close();
process.exit(out.none || Object.values(out).some((v) => v.length) ? 1 : 0);
