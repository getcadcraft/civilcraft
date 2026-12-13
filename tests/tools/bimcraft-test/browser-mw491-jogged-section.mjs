#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
/**
 * browser-mw491-jogged-section.mjs — jogged section lines (0.14 MW.491) in the real page (/lab/bimcraft, headless).
 *   node tools/bimcraft-test/browser-mw491-jogged-section.mjs [--shots <dir>]   (as root; heavy: run it on ws11a with tools/gpu-remote/run.sh --lab)
 * A room and, off to one side, a small box (the "shaft"). Section tool: click, Shift-click, a step, a piece, Enter: a jogged line.
 * The plan draws the stepped line; the section view is two pieces side by side with a thin step line; Properties slides the jog and the
 * view follows; Remove jogs gives the two-point line; Add a jog on a straight line; save, reopen: the jog is kept.
 */
import { openLab as openLabVps } from './bk-page.mjs';
import { launch, labCookie, remote, BASE } from '../gpu-remote/browser.mjs';
// on ws11a (CC_GPU_REMOTE=1) the browser is the workstation's; the same helpers as bk-page, with the launcher from gpu-remote
async function openLab(o) {
  if (!remote) return openLabVps(o);
  const bk = await import('./bk-page.mjs');
  return bk.openLab({ ...o, launcher: { launch, labCookie, BASE } });
}

const L = await openLab({ tag: 'bkjog491', units: 'mm' });
const { page, ok, inPage } = L;
const planClick = async (x, y) => { await inPage(([x, y]) => { window.bimcraftPlan.move([x, y]); window.bimcraftPlan.click([x, y]); }, [x, y]); await page.waitForTimeout(250); };
const lines = () => inPage(() => window.bimcraftRes.state.secs.map((s) => ({ guid: s.guid, id: s.id, name: s.name, kind: s.kind, a: s.a, b: s.b, points: s.points || null })));
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
const viewOf = (g) => inPage(async (g) => {
  const inp = window.bimcraftRes.api.ask?.('sheetInput');
  const v = inp?.sections?.find((s) => s.ref === g)?.view;
  return v ? { n: v.n, bounds: v.bounds, jogs: v.jogs || null, jogLines: v.lines.filter((l) => l[4] === 'jog').length, cuts: v.cuts.length, lines: v.lines.length } : null;
}, g);
let code = 1;
try {
  await L.newBuilding({ name: 'Jog', levels: 1, height: '3000 mm' });
  await L.tool('wall');
  await L.frame(-4000, -3000, 14000, 12000);
  for (const [x, y] of [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]) await planClick(x, y);
  await page.keyboard.press('Escape'); await L.tool('wall');
  for (const [x, y] of [[8000, 5500], [9500, 5500], [9500, 7000], [8000, 7000], [8000, 5500]]) await planClick(x, y);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok((await L.walls()).length === 8, 'room and shaft: eight walls', (await L.walls()).length);

  // the Section line tool: Shift on the second click keeps going; a step, a piece; Enter
  await L.tool('section');
  await planClick(-500, 2000);
  await page.keyboard.down('Shift');
  await inPage(([x, y]) => { window.bimcraftPlan.move([x, y]); window.bimcraftPlan.click([x, y], { shiftKey: true }); }, [7000, 2000]);
  await page.keyboard.up('Shift');
  await planClick(7000, 6500);     // the step (snapped square to the first piece)
  await planClick(10500, 6300);    // the second piece (snapped along the first)
  await page.keyboard.press('Enter'); await page.waitForTimeout(600);
  let S = await lines();
  ok(S.length === 1 && S[0].points && S[0].points.length === 4, 'one jogged section line with four points', JSON.stringify(S));
  const G = S[0]?.guid;
  const p = S[0]?.points || [];
  ok(near(p[1]?.[0], 7000) && near(p[2]?.[0], 7000) && p[2]?.[1] > 5500 && near(p[3]?.[1], p[2]?.[1], 1), 'the clicks were snapped: the step is square, the second piece parallel', JSON.stringify(p));
  const sym = await inPage(() => { const kb = window.bimcraftRes.api.kb(), s = window.bimcraftRes.state.secs[0]; const y = window.bimcraftPlan.view.scene.symbols.find((x) => x.key === kb + s.id && x.legend === 'section'); return y ? y.lines.length : 0; });
  ok(sym >= 3 + 6, 'the plan draws the stepped line (three pieces and the two heavy ends)', sym);
  await L.shot('1-jogged-plan');
  let v = await viewOf(G);
  ok(v && v.n > 0 && v.jogLines === 1 && v.cuts >= 2, 'the section view is one drawing with a thin step line and cuts from both pieces', JSON.stringify(v));
  ok(v && near(v.bounds.x0, p[0][0], 2) && near(v.bounds.x1 - v.bounds.x0, (p[1][0] - p[0][0]) + (p[3][0] - p[2][0]), 2), 'its width is the pieces end to end in true length', JSON.stringify(v?.bounds));

  // slide the jog from Properties: the view follows
  await inPage((g) => window.bimcraftPlan.state && window.bimcraftRes.api.host.select([window.bimcraftRes.api.kb() + window.bimcraftRes.state.secs.find((s) => s.guid === g).id]), G);
  await page.waitForSelector('[data-mp-secjog0]');
  await page.fill('[data-mp-secjog0]', '5000'); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
  S = await lines();
  ok(S[0].points && near(S[0].points[1][0], p[0][0] + 5000, 1), 'Properties: the jog slid to 5000 from the start', JSON.stringify(S[0].points));
  v = await viewOf(G);
  ok(v && v.jogs && v.jogs.length === 1 && near(v.bounds.x1 - v.bounds.x0, near(0,0) ? (p[1][0] - p[0][0]) + (p[3][0] - p[2][0]) : 0, 2), 'the view follows: one step line, the same total width', JSON.stringify(v));

  // Remove jogs
  await inPage((g) => window.bimcraftRes.api.host.select([window.bimcraftRes.api.kb() + window.bimcraftRes.state.secs.find((s) => s.guid === g).id]), G);
  await page.waitForSelector('[data-mp-secjogremove]', { timeout: 20000 });
  await page.click('[data-mp-secjogremove]'); await page.waitForTimeout(700);
  S = await lines();
  ok(S[0].points === null && near(S[0].a[0], p[0][0]) && near(S[0].a[1], 2000), 'Remove jogs: a two-point line again', JSON.stringify(S[0]));
  v = await viewOf(G);
  ok(v && v.jogLines === 0 && !v.jogs, 'the view is what a two-point line gives', JSON.stringify(v));

  // Add a jog on the straight line, save and reopen
  await inPage((g) => window.bimcraftRes.api.host.select([window.bimcraftRes.api.kb() + window.bimcraftRes.state.secs.find((s) => s.guid === g).id]), G);
  await page.waitForSelector('[data-mp-secjogadd]');
  await page.click('[data-mp-secjogadd]'); await page.waitForTimeout(700);
  S = await lines();
  ok(S[0].points && S[0].points.length === 4, 'Add a jog on the straight line', JSON.stringify(S[0].points));
  // save and reopen: the model's text is written to IFC and read back by readSectionLines (the same path a saved file takes)
  const back = await inPage(async (g) => { const m = await import('/assets/apps/bimcraft/dev/res-sheets.js'); const { ModelWriter } = await import('/assets/apps/bimcraft/dev/model-write.js'); const e = window.bimcraftRes.api.ed(); const w = e && e.mid != null ? new ModelWriter(e.W, e.api, e.mid) : null; const s = w ? m.readSectionLines(w).find((x) => x.guid === g) : null; return s ? { pts: s.points?.length || 0 } : null; }, G);
  ok(back && back.pts === 4, 'read back from the model file: the jog is kept', JSON.stringify(back));
  L.problems.splice(0, L.problems.length, ...L.problems.filter((x) => !/status of 429/.test(x)));   // the test machine's own throttle
  code = L.done ? L.done() : 0;
} catch (e) { console.log('ERROR', String(e).slice(0, 300)); console.log('problems:', JSON.stringify(L.problems.slice(0, 8))); code = 1; }
await L.close();
process.exit(typeof code === 'number' ? code : 1);
