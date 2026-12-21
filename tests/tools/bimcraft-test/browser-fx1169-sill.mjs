#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-fx1169-sill.mjs: FX.1169 in the real /lab page. A typed sill "1050" in an elevation: in millimetres it sets 1050; in feet and inches a bare
 * number is INCHES (1050 in is far above a 3 m wall), so the window must stay and the status line must say why; "1050 mm" and 41 in work in both.
 * Also the Properties > Sill field. Run: tools/gpu-remote/run.sh --session <name> --lab -- tools/bimcraft-test/browser-fx1169-sill.mjs
 */
import { openLab } from './bk-page.mjs';
const UNITS = process.argv.includes('--ftin') ? 'ftin' : 'mm';
const L = await openLab({ tag: 'fx1169' + UNITS, units: UNITS, viewport: { width: 1600, height: 1300 } });
const { page, ok, inPage } = L;
const wait = async (ms = 500) => { await page.waitForTimeout(ms); await L.settled(); await page.waitForTimeout(450); };
const planClick = async (x, y) => { await inPage(([x, y]) => { window.bimcraftPlan.move([x, y]); window.bimcraftPlan.click([x, y]); }, [x, y]); await page.waitForTimeout(250); await L.settled(); };
const sillNow = () => inPage(() => window.bimcraftPlan.state.data.openings[0]?.sill);
const status = () => inPage(() => document.querySelector('[data-status]')?.textContent || '');
const figs = () => inPage(() => window.bimcraftTempDimViews.list('elev'));
let hintSeen = '';
async function type(text) {
  let d = (await figs()).find((x) => x.id === 'sill');
  if (!d) { await page.locator('[data-ev-opening]').first().click(); await wait(); d = (await figs()).find((x) => x.id === 'sill'); }
  await page.mouse.click(d.x, d.y); await page.waitForTimeout(250);
  hintSeen = await status();
  await page.keyboard.type(text); await page.keyboard.press('Enter'); await wait(800);
}
let code = 1;
try {
  await L.newBuilding({ name: 'Sill', levels: 2, height: '3000 mm' });
  await inPage(() => { localStorage.removeItem('bimcraft.tdim'); document.querySelector('[data-model-layout="plan"]').click(); }); await wait();
  await page.getByText('No thanks').click().catch(() => {});
  await L.tool('wall'); await L.frame(-2000, -4000, 8000, 4000);
  await planClick(0, 0); await planClick(6000, 0); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await L.tool('window'); await planClick(2500, 0); await L.tool('select');
  const sill0 = await sillNow();
  console.log('  units ' + UNITS + ', the window starts with sill ' + sill0);
  await inPage(() => window.bimcraftElevEdit.open('elevation:south')); await wait();
  await page.locator('[data-ev-opening]').first().scrollIntoViewIfNeeded();
  await page.locator('[data-ev-opening]').first().click(); await wait();
  console.log('  figure text: ' + JSON.stringify((await figs()).filter((d) => d.id === 'sill').map((d) => d.text)));
  await type('1050');
  const a = await sillNow(); const s = await status();
  if (UNITS === 'ftin') ok(/inches/i.test(hintSeen) && /mm/.test(hintSeen), 'ftin: the field says a bare number is inches and how to type mm', hintSeen);
  console.log('  after typing 1050 -> sill ' + a + ' | status: ' + s);
  if (UNITS === 'mm') ok(a === 1050, 'mm: typed 1050 sets the sill to 1050', String(a));
  else ok(a === sill0 && /tall|high|fit|too/i.test(s), 'ftin: 1050 is inches, too tall for the wall: the sill stays and the status line says why', a + ' | ' + s);
  await L.shot('after-1050');
  await type('1050 mm');
  const b = await sillNow(); ok(b === 1050, '"1050 mm" sets the sill to 1050 in any units', String(b));
  await type('900 mm'); console.log('  after typing 900 mm -> ' + await sillNow());
  await inPage(() => window.bimcraftElevEdit.close()); await wait();
  await inPage(() => { const A = window.bimcraftRes.api; A.host.select([A.kb() + window.bimcraftPlan.state.data.openings[0].id]); }); await wait();
  const field = page.locator('[data-mp-osill]');
  ok(await field.count() === 1, 'Properties has the Sill field');
  await field.fill('1050 mm'); await field.press('Enter'); await wait(800);
  ok(await sillNow() === 1050, 'Properties Sill "1050 mm" sets 1050', String(await sillNow()));
  await page.locator('[data-mp-osill]').fill('900'); await page.locator('[data-mp-osill]').press('Enter'); await wait(800);
  const p = await sillNow();
  console.log('  Properties bare 900 -> ' + p + ' | ' + (await status()));
  ok(UNITS === 'mm' ? p === 900 : p === 1050, 'Properties bare 900: ' + (UNITS === 'mm' ? 'millimetres, sill 900' : 'inches (too tall), sill stays 1050'), String(p));
  code = L.done();
} catch (e) { console.error(e); code = 1; }
await L.close();
process.exit(code);
