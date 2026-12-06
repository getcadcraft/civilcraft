// FX.807 + FX.813 browser check (after the fix) of the FX.798 HVAC walk (BimCraft MEP): new model -> equipment + terminals -> auto-route ducts -> size / check / clash -> cut list + quantities -> change one input.
import fs from 'node:fs';
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now(), log = [], problems = [];
const e = { note: (s) => { log.push(s); console.log(s); }, shot: async () => {}, problems };
const browser = await launch({ webgl: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
await ctx.addCookies(labCookie());
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text().slice(0, 200)); });
page.on('pageerror', (x) => problems.push('pageerror: ' + x.message.slice(0, 200)));
await page.goto(BASE + '/lab/bimcraft?space=paper', { waitUntil: 'load' });
await page.evaluate(() => { localStorage.setItem('cc-newhere', 'skipped'); localStorage.setItem('cc-tours', 'off'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('bimcraft.model.units', 'mm'); });
await page.reload({ waitUntil: 'load' }); await sleep(6000);
const T = (sel) => page.$eval(sel, (x) => x.innerText).catch(() => '(none)');
const live = async () => (await page.$$eval('[aria-live], [role=status]', (l) => l.map((x) => x.innerText.trim()).filter(Boolean))).join(' || ').slice(0, 500);
await page.click('[data-empty] [data-new]'); await page.waitForSelector('dialog.bc-new');
await page.fill('[data-new-name]', 'HVAC job'); await page.fill('[data-new-levels]', '1'); await page.fill('[data-new-height]', '3000 mm'); await page.click('[data-new-ok]');
await page.waitForFunction(() => /^New building HVAC job/.test(document.querySelector('[data-status]')?.textContent || ''), null, { timeout: 90000 });
await sleep(4000);
await page.click('[data-whatcan-open]'); await sleep(500);
e.note('BUBBLE: ' + (await page.$$eval('[data-whatcan-item]', (l) => l.map((x) => x.innerText.replace(/\s+/g, ' ').trim().slice(0, 90)))).join(' || '));
await page.locator('[data-whatcan-item]:has-text("Place equipment")').click(); await sleep(1500);
await e.shot(page, 'equipment-from-bubble');
e.note('after bubble Place equipment: dialog/panel: ' + (await page.$$eval('dialog[open]', (l) => l.map((d) => d.innerText.replace(/\s+/g, ' ').slice(0, 600)))).join('||') + ' | live: ' + await live());
e.note('mtool equipment pressed: ' + (await page.$eval('[data-mtool="equipment"]', (x) => x.getAttribute('aria-pressed')).catch(() => 'none')));
e.note('EQUIP PANEL: ' + (await page.evaluate(() => { const els = [...document.querySelectorAll('[data-eq-f], [data-eq-kind], [data-eq-place]')]; return els.map((x) => [...x.attributes].map((a) => a.name + '=' + a.value).filter((n) => n.startsWith('data-')).join(' ') + ' val=' + x.value + ' vis=' + (x.getBoundingClientRect().width > 0)).join(' | '); })));

const kindOpts = await page.$$eval('[data-eq-kind] option', (o) => o.map((x) => x.value + '=' + x.textContent.trim()));
e.note('EQUIPMENT KINDS: ' + kindOpts.join(' | '));
const fields = async () => page.$$eval('[data-eq-f]', (l) => l.map((x) => x.dataset.eqF + '=' + x.value + (x.tagName === 'SELECT' ? '[' + [...x.options].map((o) => o.value).join('/') + ']' : '')));
const settled = () => page.waitForFunction(() => { const s = window.bimcraftPlan?.state; return s && !s.busy && !s.reloading && !s.queue.length; }, null, { timeout: 90000 });
const at = async (x, y) => page.evaluate(([x, y]) => { const pv = window.bimcraftPlan.view, r = pv.canvas.getBoundingClientRect(), s = pv.toScreen([x, y]); return [r.left + s.x, r.top + s.y]; }, [x, y]);
const planClick = async (x, y) => { const [px, py] = await at(x, y); await page.mouse.move(px, py, { steps: 2 }); await page.mouse.click(px, py); await sleep(300); };
await page.selectOption('[data-eq-kind]', 'ahu'); await sleep(500);
e.note('AHU fields: ' + (await fields()).join(' | '));
await planClick(2000, 2000); await settled(); await sleep(1200);
e.note('after AHU click: ' + await live());

const eqTool = async (kind) => { await page.click('[data-whatcan-open]'); await sleep(400); await page.locator('[data-whatcan-item]:has-text("Place equipment")').click(); await sleep(800); await page.selectOption('[data-eq-kind]', kind); await sleep(400); };
for (const [x, y] of [[6000, 1000], [6000, 3000], [9000, 2000]]) { await eqTool('diffuser'); await planClick(x, y); await settled(); await sleep(800); e.note('placed diffuser: ' + (await T('[data-status]')).slice(0, 60)); }
await page.evaluate(() => { try { window.bimcraftPlan.view.fit?.(); } catch (x) {} }); await sleep(800);
await e.shot(page, 'equipment-placed');
await page.click('[data-whatcan-open]'); await sleep(400); await page.locator('[data-whatcan-item]:has-text("Route ducts")').click(); await sleep(1500);
await e.shot(page, 'route-panel');
e.note('ROUTE PANEL: ' + (await T('[data-mep-route]')).replace(/\s+/g, ' ').slice(0, 900));
e.note('ROUTE controls: ' + (await page.$$eval('[data-mep-route] select, [data-mep-route] input, [data-mep-route] button', (l) => l.map((x) => [...x.attributes].map((a) => a.name).filter((n) => n.startsWith('data-ar')).join('') + '=' + (x.value || x.innerText || '').slice(0, 30)))).join(' | '));

const terms = await page.$$eval('[data-ar-term]', (b) => b.map((x) => ({ k: x.getAttribute('data-ar-term'), c: x.checked, l: x.parentElement.textContent.trim() })));
e.note('terminals offered (key|checked|label): ' + terms.map((t) => t.c + ':' + t.l).join(' ;; '));
for (const t of terms) { const sel = (a, k) => page.locator('[data-ar-' + a + '="' + k + '"]'); if (/diffuser/i.test(t.l)) { await sel('term', t.k).check(); await sel('flow', t.k).fill('150'); } else { await sel('term', t.k).uncheck(); } }
await page.fill('[data-ar-h]', '2400');
await page.click('[data-ar-route]');
await page.waitForFunction(() => /^Drew |^No network|could not|No /.test(document.querySelector('[data-ar-msg]')?.textContent || ''), null, { timeout: 120000 }).catch(() => {});
e.note('ROUTE MSG: ' + (await T('[data-ar-msg]')));
await settled(); await sleep(1500);
await e.shot(page, 'routed');
e.note('runs after route: ' + (await page.evaluate(() => window.bimcraftMep.state.runs.map((r) => (r.kind || r.domain) + ':' + (r.size || r.w + 'x' + r.h) + ':' + (r.system || '')).join(', '))));


const bub = async (label) => { await page.click('[data-whatcan-open]'); await sleep(400); await page.locator('[data-whatcan-item="' + label + '"]').first().click(); await sleep(1500); };
let fails = 0;
const check = (cond, label) => { if (!cond) fails++; e.note((cond ? 'PASS ' : 'FAIL ') + label); };
check(/Drew \d+ duct runs/.test(await T('[data-ar-msg]')), 'routed: ' + (await T('[data-ar-msg]')));
const snap = () => page.evaluate(() => { const rs = window.bimcraftMep.state.runs; return { runs: rs.length, parts: rs.reduce((n, r) => n + (r.parts ? r.parts.length : 0), 0), pts: JSON.stringify(rs.map((r) => r.verts || r.points)) }; });
const checkText = async () => { await bub('bim.mep.check'); return (await T('[data-mep-issues]')).replace(/\s+/g, ' '); };
const s0 = await snap(); e.note('NET0: ' + s0.pts); e.note('NET0 SIZES: ' + JSON.stringify(await page.evaluate(() => window.bimcraftMep.state.runs.map((r) => [r.shape, r.w, r.h, r.flow, r.ends, r.system, r.mat, r.insulation])))); e.note('NETWORK: ' + s0.runs + ' runs, ' + s0.parts + ' parts');
const base = await checkText(); e.note('CHECK before: ' + base.slice(0, 200));
check(/^0 errors/.test(base) && !/nothing on its end/.test(base), 'clean before any move');
let cur = { x: 2000, y: 2000 };
const select = async () => { await page.keyboard.press('Escape'); await planClick(cur.x, cur.y); await sleep(1200); await page.locator('[role=tab]:has-text("Properties")').first().click(); await sleep(500); };
const MOVES = (process.env.ONLY ? (m) => m.slice(0, +process.env.ONLY) : (m) => m)([['1 along the main 1500 mm', { x: 3500, y: 2000 }], ['2 sideways 2500 mm', { x: 2000, y: 4500 }], ['3 a leg shorter than its fittings (port 25 mm from the tee)', { x: 3800, y: 2000 }], ['4 past the tee', { x: 4500, y: 2000 }], ['5 far past the tee and the branches', { x: 8000, y: 2000 }]]);
for (const [label, to] of MOVES) {
  await select();
  const before = await snap();
  for (const [sel, v] of [['[data-mp-eqx]', to.x], ['[data-mp-eqy]', to.y]]) if (v !== cur[sel === '[data-mp-eqx]' ? 'x' : 'y']) { await page.fill(sel, String(v)); await page.press(sel, 'Tab'); await settled().catch(() => {}); await sleep(2500); }
  const status = (await T('[data-status]')).replace(/\s+/g, ' ');
  const after = await snap();
  const chk = await checkText();
  e.note('MOVE ' + label + ': runs ' + before.runs + '->' + after.runs + ', parts ' + before.parts + '->' + after.parts + '\n  status: ' + status + '\n  check: ' + chk.slice(0, 260));
  check(before.pts !== after.pts, label + ': the network followed');
  const cleanNow = /^0 errors/.test(chk) && !/nothing on its end/.test(chk) && !/different sizes/.test(chk);
  if (!cleanNow) {
    // evidence: the whole dialog, the status line, the counts, and the network as the MODEL holds it (not the dialog)
    const lines = await page.$$eval('[data-mep-issues] li, [data-mep-issues] [role=listitem], [data-mep-issues] button', (l) => l.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
    const model = await page.evaluate(() => { window.bimcraftMepEq.read(); const rs = window.bimcraftMep.state.runs; return { runs: rs.length, parts: rs.reduce((n, r) => n + (r.parts ? r.parts.length : 0), 0), ends: rs.map((r) => (r.ends || []).map((x) => !!x)), pts: JSON.stringify(rs.map((r) => r.verts || r.points)).slice(0, 600), busy: window.bimcraftPlan?.state?.busy, reloading: window.bimcraftPlan?.state?.reloading, queue: window.bimcraftPlan?.state?.queue?.length }; });
    e.note('  FAILED-CHECK EVIDENCE for ' + label + '\n   full check text: ' + chk + '\n   issue lines: ' + JSON.stringify(lines) + '\n   status: ' + status + '\n   counts before ' + before.runs + '/' + before.parts + ' after(snap) ' + after.runs + '/' + after.parts + '\n   model now: ' + JSON.stringify(model));
    await sleep(6000);
    const chk2 = await checkText();
    e.note('   same dialog 6 s later: ' + chk2.slice(0, 600));
  }
  check(cleanNow, label + ': Check connections has no open end and no size mismatch');
  const fed = await page.evaluate(() => { const rs = window.bimcraftMep.state.runs; const eqs = window.bimcraftMepEq.state.eqs.filter((q) => q.kind === 'diffuser'); return eqs.every((q) => rs.some((r) => (r.ends || []).some((x) => x && x.eq === q.guid))); });
  check(fed, label + ': every diffuser is still fed (a run ends on its port)');
  // Undo: one step puts the network back
  await page.keyboard.press('Escape');
  const ub = await page.$eval('[data-undo]', (b) => ({ dis: b.disabled, vis: b.getBoundingClientRect().width, title: b.title })); e.note('  undo button: ' + JSON.stringify(ub));
  await page.evaluate(() => document.querySelector('[data-undo]').click()); await settled().catch(() => {}); await sleep(3000);
  e.note('  after undo, status: ' + (await T('[data-status]')).replace(/\s+/g, ' ') + ' | refresh fn: ' + (await page.evaluate(() => typeof window.bimcraftMep.api.refresh)));
  await page.evaluate(() => { window.bimcraftMepEq.read(); window.bimcraftMep.api.refresh?.(); });
  const undone = await snap();
  if (undone.pts !== before.pts) e.note('  BEFORE ' + before.pts.slice(0, 400) + '\n  UNDONE ' + undone.pts.slice(0, 400) + '\n  AHU now: ' + JSON.stringify(await page.evaluate(() => window.bimcraftMepEq.state.eqs.map((q) => [q.kind, q.x, q.y]))));
  check(undone.pts === before.pts && undone.parts === before.parts, label + ': ONE Undo restores the previous network (' + undone.runs + ' runs, ' + undone.parts + ' parts)');
}
e.note('PROBLEMS: ' + problems.join(' | '));
e.note((fails ? fails + ' CHECKS FAILED' : 'ALL CHECKS PASSED') + ' in ' + Math.round((Date.now() - T0) / 1000) + ' s');
await browser.close();
fs.mkdirSync('tmp/e2e2463', { recursive: true }); fs.writeFileSync('tmp/e2e2463/fx813-log.txt', log.join('\n'));
process.exit(fails ? 1 : 0);
