#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * probe-start-card-pointer.mjs — does the start card take the mouse and show a pointer? (FX.634 follow-up, 2026-11-30)
 * Opens /use/<app> (or /lab with --area lab; /use-stage for the frozen cut) as a person sees it (no automation flag, so the splash and the default layout run),
 * then asks, on a grid of points across the card, which element is under the mouse and what pointer it shows.
 *   node tools/cadcraft-test/probe-start-card-pointer.mjs [--area use|lab|use-stage] [--shots dir] [--json] [app …]
 * A probe module (FX.690, tools/release/probe-run.mjs runs it on lab and on the frozen build and fails on any difference): exports `name`, `describe` and
 * `probe(page, area, app)`, which returns { verdict, ... } with only things that must be the same on both builds. The command line keeps working as before.
 * Runs on the VPS (SwiftShader) or, through tools/gpu-remote/run.sh, on the GPU workstation (tools/gpu-remote/browser.mjs picks the browser).
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
export const name = 'start-card-pointer';
export const describe = 'the start card takes the mouse across its whole area and the pointer stays visible';
export const APPS = ['cadcraft', 'bimcraft', 'modelcraft', 'partcraft', 'detailcraft', 'civilcraft', 'takeoffcraft', 'markupcraft'];
export const launchArgs = ['--disable-blink-features=AutomationControlled'];   // no automation flag: the splash and the default layout run as for a person

export async function probe(page, area, app, extra = '') {
  await page.goto(BASE + '/' + area + '/' + app + extra, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => { const c = document.querySelector('[data-hint]'); return c && c.hasAttribute('data-hint-ready'); }, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(9000);   // the splash leaves, the layout settles
  const card = await page.evaluate(() => { const c = [...document.querySelectorAll('[data-hint]')].find((c) => { const r = c.getBoundingClientRect(), cs = getComputedStyle(c); return r.width > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; }); if (!c) return null; const r = c.getBoundingClientRect(); return { cls: c.className, x: r.left, y: r.top, w: r.width, h: r.height, pe: getComputedStyle(c).pointerEvents }; });
  if (!card) return { verdict: 'no start card on screen', bad: false };
  const pts = []; for (let i = 1; i <= 5; i++) for (let j = 1; j <= 5; j++) pts.push([card.x + card.w * i / 6, card.y + card.h * j / 6]);
  const rows = [];
  for (const [x, y] of pts) {
    await page.mouse.move(x, y, { steps: 2 }); await page.waitForTimeout(60);
    rows.push(await page.evaluate(([x, y]) => { const el = document.elementFromPoint(x, y); const card = el && el.closest('[data-hint]'); const cur = el ? getComputedStyle(el).cursor : ''; return { tag: el ? el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/).slice(0, 2).join('.') : '') : 'none', inCard: !!card, cur }; }, [x, y]));
  }
  const inCard = rows.filter((r) => r.inCard).length, hidden = rows.filter((r) => r.cur === 'none').length;
  const others = [...new Set(rows.filter((r) => !r.inCard).map((r) => r.tag + ' cursor:' + r.cur))];
  const verdict = hidden ? 'POINTER HIDDEN' : inCard === rows.length ? 'ok' : 'falls through';
  return { verdict, bad: !!hidden, card: card.cls.split(/\s+/)[0], pe: card.pe, takes: inCard, of: rows.length, hidden, others };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv.splice(i, 2)[1] : d; };
  const flag = (n) => { const i = argv.indexOf(n); if (i >= 0) argv.splice(i, 1); return i >= 0; };
  const area = opt('--area', 'use'), shots = opt('--shots', null), extra = opt('--query', ''), json = flag('--json');
  const apps = argv.length ? argv : APPS;
  const browser = await launch({ webgl: true, args: launchArgs });
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  if (area === 'lab') await ctx.addCookies(labCookie());
  let bad = 0; const all = {};
  for (const app of apps) {
    const page = await ctx.newPage();
    try {
      const r = await probe(page, area, app, extra); all[app] = r; if (r.bad) bad++;
      if (!json) console.log(app.padEnd(13) + ' ' + String(r.verdict).padEnd(15) + (r.card ? ' card=' + r.card + ' pe=' + r.pe + ' takes mouse ' + r.takes + '/' + r.of + ', pointer hidden at ' + r.hidden + (r.others.length ? ' | under mouse elsewhere: ' + r.others.join('; ') : '') : ''));
      if (shots) await page.screenshot({ path: path.join(shots, area + '-' + app + '.png') });
    } catch (e) { all[app] = { verdict: 'error', error: String(e.message).split('\n')[0] }; if (!json) console.log(app.padEnd(13) + ' error ' + all[app].error); }
    await page.close();
  }
  if (json) console.log(JSON.stringify(all));
  await browser.close();
  process.exit(bad ? 1 : 0);
}
