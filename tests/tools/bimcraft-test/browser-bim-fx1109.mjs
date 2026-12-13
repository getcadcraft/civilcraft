#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// time-limit: 280
/**
 * browser-bim-fx1109.mjs — FX.1109 in the real lab page: fixtures/showcase/bimcraft-civic-ellipse-tower.ifc has seven tower floor plates, each at its own
 * level and each over the wider podium floor of a lower storey. Design checks reported "Raised and sunk floor edges: no guard" on all of them (a
 * drop of 11 to 29 m measured to the podium). Open the file, open Design checks, read that group: it must be empty.
 *   node tools/bimcraft-test/browser-bim-fx1109.mjs [--target lab|use] [--shots dir]        run as root
 * --target use runs the same on the released /use/bimcraft: what it shows is the reproduction and is reported, not counted.
 */
import path from 'node:path';
import { openLab, REPO } from './bk-page.mjs';
const TARGET = process.argv.includes('--target') ? process.argv[process.argv.indexOf('--target') + 1] : 'lab';
const FILE = path.join(REPO, 'fixtures/showcase/bimcraft-civic-ellipse-tower.ifc');
const L = await openLab({ tag: 'bimfx1109', units: 'mm', viewport: { width: 1600, height: 1000 }, url: TARGET === 'use' ? '/use/bimcraft?space=paper' : '/lab/bimcraft?space=paper' });
const { page } = L;
let seen = null;
const check = (c, m, d = '') => { if (TARGET === 'use') { if (!c) { seen = m; console.log('  SEEN ' + m + (d ? ' (' + d + ')' : '')); } else console.log('  ok   ' + m); } else L.ok(c, m, d); };
try {
  await page.setInputFiles('[data-file]', FILE);
  await L.waitStatus(/^Opened /, 240000);
  if (!(await page.evaluate(() => !!window.bimcraftPlan?.state?.on))) await page.click('[data-model-toggle]');
  await page.waitForFunction(() => window.bimcraftPlan?.state?.on && window.bimcraftPlan.state.data?.walls?.length > 100, null, { timeout: 240000 });
  await L.settled();
  await page.click('[data-rtab="design"]');
  await page.waitForSelector('[data-design-results]', { state: 'attached', timeout: 60000 });
  await page.waitForFunction(() => document.querySelector('[data-design-results]')?.textContent.trim().length > 20, null, { timeout: 240000 });
  await page.waitForTimeout(1500);
  const g = await page.evaluate(() => ({
    groups: [...document.querySelectorAll('[data-design-group]')].map((x) => x.dataset.designGroup),
    edges: [...document.querySelectorAll('[data-design-group="edges"] [data-design-show], [data-design-group="edges"] [data-design-finding]')].length,
    text: [...document.querySelectorAll('[data-design-group="edges"]')].map((x) => x.textContent.replace(/\s+/g, ' ').slice(0, 200)),
    all: document.querySelector('[data-design-results]').textContent.replace(/\s+/g, ' ').slice(0, 300),
    noGuard: (document.querySelector('[data-design-results]').textContent.match(/has no guard/g) || []).length }));
  console.log('   groups:', JSON.stringify(g.groups), ' edges rows:', g.edges, ' "has no guard" lines:', g.noGuard);
  check(g.noGuard === 0, 'no "the edge of this raised floor has no guard" line for the tower floor plates', JSON.stringify(g.text));
  await L.shot('fx1109-' + TARGET);
} catch (e) { L.ok(false, 'the run stopped: ' + e.message); await L.shot('fx1109-stopped'); }
const rc = L.done();
await L.close();
if (TARGET === 'use') console.log(seen ? 'reproduced on the released build: ' + seen : 'not reproduced on the released build');
process.exit(TARGET === 'use' ? 0 : rc);
