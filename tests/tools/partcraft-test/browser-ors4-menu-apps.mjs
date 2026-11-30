#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-ors4-menu-apps.mjs — 0.12 ORS4 menu order, second job (lane menu, log docs/0.12-sessions/ors4-menu.md): all eight apps' lab
 * builds in every built-in layout and menu style, headless Chromium. In every bar File is the first group, then Edit and View where the
 * app has them, then the workspace switcher, then the tools. In the apps with workspaces (ModelCraft, CivilCraft, PartCraft) every
 * workspace is entered by clicking the layout's OWN switcher, and then only that workspace's groups are drawn. Group ids that saved docks
 * and a person's own layouts name stay what they were.
 * Run ONLY as:  flock /var/lock/cmp-browser.lock nice -n 10 node tools/partcraft-test/browser-ors4-menu-apps.mjs --apps a,b,c
 *   [--layouts x,y] [--width 1850] [--shots] [--ids tmp/ors4-menu/m2/ids-before.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness } from './browser-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const apps = arg('--apps', 'cadcraft').split(','), only = arg('--layouts', ''), width = Number(arg('--width', '1850'));
const shots = process.argv.includes('--shots'), OUT = path.join(REPO, 'tmp/ors4-menu/m2/test');
const idsFile = path.resolve(REPO, arg('--ids', 'tmp/ors4-menu/m2/ids-before.json'));
const IDS = fs.existsSync(idsFile) ? JSON.parse(fs.readFileSync(idsFile, 'utf8')) : null;

/** What each app's bars start with: [engine bars, classic toolbar]. */
const HEAD = {
  cadcraft: [['File', 'Edit', 'View'], ['File', 'Edit', 'View']],
  bimcraft: [['File', 'Edit', 'View'], ['File', 'Edit', 'Model', 'View']],
  modelcraft: [['File', 'Edit', 'Camera', 'Workspace'], ['File', 'Edit', 'Camera', 'Workspace']],
  markupcraft: [['File', 'Edit'], ['File', 'Edit']],
  takeoffcraft: [['File', 'Edit', 'View'], ['File', 'Edit', 'View']],
  civilcraft: [['File', 'Edit', 'View', 'Workspace'], ['File', 'Edit', 'View']],
  detailcraft: [['File', 'Edit', 'View'], ['File', 'Edit']],
  partcraft: [['File', 'Edit', 'View', 'Workspace'], ['File', 'Edit', 'View', 'Workspace']],
};
const SIMPLE_HEAD = {
  cadcraft: ['File', 'View'], bimcraft: ['File'], modelcraft: ['File', 'Look around', 'Workspace'], markupcraft: ['File', 'Look'], takeoffcraft: ['File', 'Look'],
  civilcraft: ['File', 'Look', 'Workspace'], detailcraft: ['File', 'Change'], partcraft: ['File', 'Look', 'Workspace'],
};
const CIVIL = {
  civil: ['Surface', 'Design', 'Measure and label'],
  landscape: ['Measure and label', 'Landscape', 'Grade', 'Hardscape', 'Areas', 'Levels', 'Irrigation', 'Schedule and sheets'],
  powerlines: ['Surface', 'Measure and label', 'Power lines', 'Checks and output'],
};
const PART = {
  design: ['Sketch', 'Features', 'Drawing', 'Assembly'], form: ['Create', 'Modify', 'Finish'], simulation: ['Study'], generative: ['Goals'],
  manufacture: ['Operations', 'Program'], script: ['Script'], illustrate: ['Manual', 'Views', 'Show', 'Out'], render: ['Render'],
};
/** Apps with workspaces: the switcher select, the layouts' id for a workspace, and what its own groups are. */
const SPACES = {
  modelcraft: { select: '.mc-tools select[data-workspace]', ids: (w) => ['ws:' + w], bar: '.mc-tools', model: ['Draw', 'Modify', 'Organize'], first: 'model' },
  civilcraft: { select: '[data-ls-workspace]', ids: (w) => ['ws.' + w], expect: (w) => CIVIL[w], first: 'civil' },
  partcraft: { select: '.pc-tools select[data-workspace]', ids: (w) => ['ws.' + w, 'pcws:' + w], bar: '.pc-tools', expect: (w) => PART[w], first: 'design' },
};
const SIMPLE_TOOLS = { modelcraft: { model: ['Draw', 'Change', 'Group', 'Measure'] }, civilcraft: { civil: ['Surface', 'Design'], powerlines: ['Surface'] }, partcraft: { design: ['Sketch', 'Make'] } };

const h = await startHarness({ out: OUT, width, height: 950, exact: false });
const { page, ok } = h;
await h.ctx.addInitScript(() => {
  try {
    const v = sessionStorage.getItem('menu-apps'); if (!v || sessionStorage.getItem('menu-apps-done') === v) return;
    sessionStorage.setItem('menu-apps-done', v);
    const [layout, style] = JSON.parse(v);
    localStorage.removeItem('cc-input-family');
    for (const k of Object.keys(localStorage)) if (/^cc-(app-settings|ws-mytools|ws-dock|ws-windows|simple-prev):|\.input$|-input$/.test(k)) localStorage.removeItem(k);
    localStorage.setItem('cc-newhere', 'skipped');
    localStorage.setItem('cc-fit', 'never');   // the "menus don't fit" question would cover the buttons (Rhino's four views make it ask)
    if (layout === 'standard') localStorage.removeItem('cc-workspace'); else localStorage.setItem('cc-workspace', layout);
    if (style) localStorage.setItem(style[0], JSON.stringify({ style: style[1], custom: [], tab: 0 }));
  } catch { /* no storage */ }
});

async function load(app, layout, style) {
  await page.evaluate((v) => { sessionStorage.removeItem('menu-apps-done'); sessionStorage.setItem('menu-apps', v); }, JSON.stringify([layout, style])).catch(() => {});
  await page.waitForTimeout(2300);   // the site answers 429 when hit too fast
  for (let i = 0; i < 2; i++) {
    const r = await page.goto('https://getcadcraft.com/lab/' + app, { waitUntil: 'networkidle', timeout: 60000 });
    if (r?.status() !== 429) break;
    console.log('  note: 429, waiting 90 s'); await page.waitForTimeout(90000); await page.evaluate(() => sessionStorage.removeItem('menu-apps-done')).catch(() => {});
  }
  if (layout !== 'standard') await page.waitForSelector('[data-ws-blk]', { timeout: 25000 });
  await page.waitForTimeout(3000);
  if (layout === 'rhino') console.log('  note: rhino fit measure ' + JSON.stringify(await page.evaluate(() => { const m = window.ccFit?.measure(); return m && { why: m.why, share: +m.share.toFixed(2), topBand: +m.top.toFixed(2), canvas: m.height, window: m.window, toolRows: document.querySelectorAll('.tr-row .tr-group').length ? [...document.querySelectorAll('.tr-row')].map((r) => Math.round(r.getBoundingClientRect().height)) : null }; })));
}
const dump = () => page.evaluate(() => {
  const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const name = (g) => { const l = g.querySelector('[class$="-tool-label"]')?.textContent.trim(); return l || g.getAttribute('aria-label') || ''; };
  const tb = [...document.querySelectorAll('#main [role=toolbar]')].filter((t) => !t.closest('.shell-pintabs') && !t.matches('.shell-pintabs, [data-modelbar]') && vis(t)).sort((a, b) => b.querySelectorAll('[role=group]').length - a.querySelectorAll('[role=group]').length)[0];
  const inBar = [...document.querySelectorAll('.cc-in-menu > button, .cc-in-menu > summary, .cc-in-tabs > *')].filter(vis).map((b) => ({ t: b.textContent.replace(/\s+/g, ' ').trim(), x: b.getBoundingClientRect().left, y: b.getBoundingClientRect().top, menu: !!b.closest('.cc-in-menu') }));
  const ribbon = document.querySelector('[data-ws-blk="ribbon"]');
  const menubar = document.querySelector('[data-ws-blk="menubar"]');
  return {
    classic: tb ? [...tb.children].filter((c) => vis(c) && c.getAttribute('role') === 'group').map(name) : null,
    inBar,
    rows: [...document.querySelectorAll('.tr-row')].map((r) => [...r.querySelectorAll(':scope > .tr-group')].map((g) => g.getAttribute('aria-label'))),
    folded: [...document.querySelectorAll('.tr-row > .tr-group')].filter((g) => !vis(g)).map((g) => g.getAttribute('aria-label')),
    ids: [...document.querySelectorAll('.tr-group')].map((g) => [g.dataset.trGroup, g.getAttribute('aria-label')]),
    toolbox: [...document.querySelectorAll('[data-tbx-group]')].filter((g) => g.dataset.tbxGroup !== 'mine').map((g) => g.querySelector('summary, .tbx-group-title')?.textContent.trim()),
    sets: [...document.querySelectorAll('[data-vw-set]')].map((b) => b.title),
    ribbonFirst: ribbon ? [...ribbon.querySelectorAll('button')].filter((b) => vis(b) && b.textContent.trim())[0]?.textContent.trim() : null,
    menubarFirst: vis(menubar) ? menubar.querySelector('.vw-menu > summary, .vw-menu > button')?.textContent.trim() : null,
    notBuilt: [...document.querySelectorAll('[data-ws-blk] [data-tbx-tool], [data-ws-blk] .tr-group [data-ws-command]')].filter((b) => /not (built|in this)/i.test(b.title)).map((b) => b.dataset.tbxTool || b.dataset.wsCommand),
  };
});
const starts = (got, want) => want.every((w, i) => got[i] === w);
/** Waits (up to 8 s) for a bar to show exactly `want`; returns what it shows. */
async function settled(pick, want) {
  let d; const t0 = Date.now();
  for (;;) { d = await dump(); if (JSON.stringify(pick(d)) === JSON.stringify(want) || Date.now() - t0 > 8000) return d; await page.waitForTimeout(300); }
}
const barOf = (d) => (d.rows.length ? ['tool rows', (x) => x.rows.flat()] : d.toolbox.length ? ['toolbox', (x) => x.toolbox] : d.sets.length ? ['tool sets', (x) => x.sets] : null);

async function judgeStart(app, layout, label, d) {
  const [engineHead, classicHead] = HEAD[app];
  const head = layout.startsWith('simple-') ? SIMPLE_HEAD[app] : engineHead;
  let seen = 0;
  if (d.rows.length) { seen++; ok(starts(d.rows.flat(), head), `${label}: tool rows start ${d.rows.flat().slice(0, head.length).join(', ')}`); ok(!d.folded.some((g) => head.includes(g)), `${label}: none of ${head.join(', ')} folds under … (${d.folded.join(', ') || 'nothing folds'})`); }
  if (d.toolbox.length) { seen++; ok(starts(d.toolbox, head), `${label}: toolbox starts ${d.toolbox.slice(0, head.length).join(', ')}`); }
  if (d.sets.length) { seen++; ok(starts(d.sets, head), `${label}: tool sets start ${d.sets.slice(0, head.length).join(', ')}`); }
  if (d.ribbonFirst) { seen++; ok(d.ribbonFirst === 'File', `${label}: the ribbon starts with ${d.ribbonFirst}`); }
  if (d.inBar.length) {
    seen++;
    const first = [...d.inBar].sort((a, b) => a.y - b.y || a.x - b.x)[0];
    ok(first.t.startsWith('File'), `${label}: the menu style starts with ${first.t.slice(0, 20)}`);
  }
  if (d.classic && d.classic.length && (layout === 'standard' || !seen)) { seen++; ok(starts(d.classic, classicHead), `${label}: classic toolbar starts ${d.classic.slice(0, classicHead.length).join(', ')}`); }
  if (!seen) ok(false, `${label}: no bar found to judge`);
  if (d.menubarFirst) ok(d.menubarFirst === 'File', `${label}: the menu bar starts with ${d.menubarFirst}`);
  ok(!d.notBuilt.some((id) => /^(file|edit|view|ws)[.:]|^pc(ws|btn):|^cmd:/.test(id)), `${label}: no File, Edit, View, switcher or workspace tool says "not built" ${d.notBuilt.filter((id) => /^(file|edit|view|ws)[.:]|^pc|^cmd:/.test(id)).join(' ')}`);
}
/** Every menu that opens from the classic toolbar's File, Edit and View groups stays inside the window. */
async function judgeMenus(app) {
  const names = HEAD[app][1];
  const n = await page.evaluate((names) => {
    const out = [];
    for (const g of document.querySelectorAll('#main [role=toolbar] > [role=group]')) {
      const l = g.querySelector('[class$="-tool-label"]')?.textContent.trim() || g.getAttribute('aria-label');
      if (!names.includes(l) || !g.getClientRects().length) continue;
      for (const d of g.querySelectorAll('details')) {
        if (!d.querySelector(':scope > summary')?.getClientRects().length) continue;
        d.open = true; d.dispatchEvent(new Event('toggle'));
        const list = [...d.children].find((c) => c.tagName !== 'SUMMARY');
        const r = list?.getBoundingClientRect();
        if (r && r.width) out.push([l, Math.round(r.left), Math.round(r.right)]);
        d.open = false;
      }
    }
    return out;
  }, names);
  for (const [l, x0, x1] of n) ok(x0 >= -1 && x1 <= width + 1, `${app} classic: the ${l} menu opens inside the window (${x0} to ${x1} of ${width} px)`);
}
/** Lines the classic toolbar takes now, and with Edit and the view group moved back to the far end (about the order before this change). */
async function noteRows(app) {
  const r = await page.evaluate((names) => {
    const tb = [...document.querySelectorAll('#main [role=toolbar]')].find((t) => !t.matches('.shell-pintabs, [data-modelbar]') && t.getClientRects().length);
    if (!tb) return null;
    const lines = () => new Set([...tb.querySelectorAll(':scope > [role=group]')].filter((g) => g.getClientRects().length).map((g) => Math.round(g.getBoundingClientRect().top / 8))).size;
    const now = [lines(), Math.round(tb.getBoundingClientRect().height)];
    const moved = [...tb.querySelectorAll(':scope > [role=group]')].filter((g) => names.includes(g.querySelector('[class$="-tool-label"]')?.textContent.trim()));
    const home = moved.map((g) => { const m = document.createComment('x'); g.before(m); return [g, m]; });
    const last = [...tb.querySelectorAll(':scope > [role=group]')].pop();
    for (const g of moved) last.after(g);
    const then = [lines(), Math.round(tb.getBoundingClientRect().height)];
    for (const [g, m] of home) m.replaceWith(g);
    return { now, then };
  }, HEAD[app][1].filter((n) => ['Edit', 'View', 'Camera'].includes(n)));
  if (r) ok(r.now[0] <= r.then[0], `${app} classic at ${width} px: ${r.now[0]} toolbar line(s), ${r.now[1]} px (with Edit and View at the far end: ${r.then[0]}, ${r.then[1]} px)`);
}
/** BimCraft's new classic File group: New, Open and Save do what the left panel's own do. */
async function judgeBimFile() {
  const state = () => page.evaluate(() => ({ mine: document.querySelector('[data-tbfile="save"]')?.disabled, own: document.querySelector('[data-save]')?.disabled }));
  const a = await state();
  ok(a.mine !== undefined && a.mine === a.own, `bimcraft classic: Save is on exactly when the panel's Save is (${a.mine}, ${a.own})`);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 8000 }).catch(() => null), page.click('[data-tbfile="open"]')]);
  ok(!!chooser, 'bimcraft classic: Open opens the file chooser');
  const before = await page.evaluate(() => document.querySelectorAll('dialog[open]').length);
  await page.click('[data-tbfile="new"]');
  await page.waitForTimeout(1500);
  ok(await page.evaluate(() => document.querySelectorAll('dialog[open]').length) > before, 'bimcraft classic: New opens the new-building dialog');
  await page.keyboard.press('Escape');
}
/** Click the layout's own switcher button for a workspace (opening a ▾ / More list or the vector's Workspace set on the way). */
async function clickSwitcher(ids) {
  // a ribbon's switcher is on one of its tabs (ModelCraft: Workspaces; PartCraft: Studies; CivilCraft: the first tab)
  await page.evaluate((ids) => {
    const ribbon = document.querySelector('[data-ws-blk="ribbon"]');
    if (!ribbon || ids.some((id) => [...document.querySelectorAll(`[data-ws-command="${id}"]`)].some((b) => b.getClientRects().length))) return;
    const tabs = [...ribbon.querySelectorAll('[data-ws-tab]')];
    (tabs.find((t) => ['Workspaces', 'Studies'].includes(t.textContent.trim())) || tabs[0])?.click();
  }, ids);
  await page.waitForTimeout(500);
  const found = await page.evaluate((ids) => {
    const set = [...document.querySelectorAll('[data-vw-set]')].find((b) => b.title === 'Workspace');
    if (set && set.getAttribute('aria-selected') !== 'true') set.click();
    return new Promise((res) => setTimeout(() => {
      const vis = (e) => !!e && e.getClientRects().length > 0;
      for (const id of ids) for (const b of document.querySelectorAll(`[data-ws-command="${id}"], [data-tbx-tool="${id}"]`)) {
        if (b.closest('[data-tbx-group="mine"]') || !b.closest('[data-ws-blk], .ws-group-tools, .ws-top')) continue;
        const d = b.closest('details:not([open]):not(.tbx-group)');
        const reach = vis(b) ? true : !!d && vis(d.querySelector(':scope > summary'));
        if (!reach) continue;
        document.querySelectorAll('[data-menu-pick]').forEach((x) => x.removeAttribute('data-menu-pick'));
        if (d) d.open = true;
        b.setAttribute('data-menu-pick', '');
        return res(id);
      }
      res(null);
    }, 400));
  }, ids);
  if (!found) return null;
  try { await page.click('[data-menu-pick]', { timeout: 5000 }); } catch (err) { console.log('  note: click ' + found + ': ' + String(err.message).split('\n').slice(0, 14).join(' / ')); throw err; }
  return found;
}
/** The names a workspace's own groups should have: listed, or (ModelCraft, PartCraft's other workspaces) the classic toolbar's own. */
async function wanted(app, w) {
  const s = SPACES[app];
  if (s.expect?.(w)) return s.expect(w);
  if (app === 'modelcraft' && w === 'model') return s.model;
  return page.evaluate(([bar, w]) => [...document.querySelectorAll(bar + ' > [data-workspace-group="' + w + '"]')].filter((g) => g.querySelector('button[data-cmd]')).map((g) => g.querySelector('[class$="-tool-label"]')?.textContent.trim()), [s.bar, w]);
}
async function judgeSpaces(app, layout) {
  const s = SPACES[app], simple = layout.startsWith('simple-');
  const all = await page.evaluate((sel) => [...(document.querySelector(sel)?.options || [])].map((o) => o.value), s.select);
  ok(all.length > 1, `${app} ${layout}: workspaces ${all.join(' ')}`);
  const order = [...all.filter((w) => w !== s.first), s.first], failed = [];
  for (const w of order) {
    // the Nodes workspace opens its own floating window, which can lie over a left tool column: closed as a person would
    if (await page.evaluate(() => { const win = document.querySelector('[data-nodes-window]'); if (!win || !win.getClientRects().length) return false; const x = [...win.querySelectorAll('button')].find((b) => /close/i.test((b.getAttribute('aria-label') || '') + ' ' + (b.title || '') + ' ' + b.className) || b.querySelector('.bi-x, .bi-x-lg')); x?.click(); return !!x; })) { console.log(`  note: ${app} ${layout}: closed the Nodes window before switching to ${w}`); await page.waitForTimeout(400); }
    const used = await clickSwitcher(s.ids(w));
    if (!used) { ok(false, `${app} ${layout}: no switcher button for ${w} in this layout`); continue; }
    try { await page.waitForFunction(([sel, v]) => document.querySelector(sel)?.value === v, [s.select, w], { timeout: 12000 }); } catch { ok(false, `${app} ${layout}: clicking ${used} did not open ${w}`); continue; }
    await page.waitForTimeout(500);
    let d = await dump();
    const bar = barOf(d);
    if (!bar) {   // a ribbon layout: the switcher worked; the open workspace's tools are in the ribbon
      if (app !== 'civilcraft') {
        const tools = await page.evaluate(() => [...document.querySelectorAll('.ws-group-tools [data-ws-command]')].filter((b) => b.getClientRects().length).map((b) => b.dataset.wsCommand));
        if (['surfaces', 'nodes', 'engineer'].includes(w)) ok(tools.some((c) => c.startsWith('pcbtn:' + w + '-')), `${app} ${layout}, ${w}: the ribbon shows its tools`);
      }
      continue;
    }
    const own = await wanted(app, w);
    const base = simple ? SIMPLE_HEAD[app] : HEAD[app][0];
    const want = simple ? [...base, ...(SIMPLE_TOOLS[app][w] || []), ...(w === s.first && app !== 'civilcraft' ? [] : app === 'civilcraft' ? own.filter((g) => !['Surface', 'Design', 'Measure and label'].includes(g)) : own)] : [...base, ...own];
    d = await settled(bar[1], want);
    const got = bar[1](d);
    const same = JSON.stringify(got) === JSON.stringify(want);
    ok(same, `${app} ${layout}, ${w} (by ${used}): ${bar[0]} ${got.join(', ')}${same ? '' : ' — expected ' + want.join(', ')}`);
    if (!simple) ok(own.length > 0, `${app} ${layout}, ${w}: it has tools of its own (${own.join(', ')})`);
    ok(!d.notBuilt.some((id) => /^(ws[.:]|pc(ws|btn):|cmd:)/.test(id)), `${app} ${layout}, ${w}: none of its tools says "not built"`);
    if (!same) failed.push(w);
    if (shots && ['surfaces', 'nodes', 'engineer', 'landscape', 'mesh', 'powerlines'].includes(w)) await h.shot(`${app}-${layout}-${w}`);
  }
}

try {
  for (const app of apps) {
    console.log(`\n== ${app}, ${width} px`);
    const manifest = JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps', app, 'dev/manifest.json'), 'utf8'));
    const input = fs.readFileSync(path.join(REPO, 'public_html/assets/apps', app, 'dev', `input-${app}.js`), 'utf8');
    const styles = (input.match(/export const STYLE_ORDER = \[([^\]]*)\]/)?.[1] || '').split(',').map((x) => x.trim().replace(/'/g, '')).filter(Boolean).slice(1);
    const store = input.match(/export const STORE = '([^']+)'/)?.[1] || app + '.input';
    const cases = [...['standard', ...manifest.workspaces.layouts].map((l) => [l, null]), ...styles.map((s) => ['standard', [store, s]])];
    for (const [layout, style] of cases.filter(([l, s]) => !only || only.split(',').includes(s ? s[1] : l))) {
      const label = `${app} ${layout}${style ? ' + ' + style[1] + ' menus' : ''}`;
      try {
        await load(app, layout, style);
        if (app === 'bimcraft') {   // BimCraft's own toolbar and menus come with a model
          const clicked = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-sample-open]')][0]; if (!b) return false; b.click(); return true; });
          if (clicked) { await page.waitForFunction(() => { const t = document.querySelector('[data-toolbar]'); return !!t && !t.hidden; }, null, { timeout: 40000 }).catch(() => {}); await page.waitForTimeout(3500); }
        }
        if (app === 'modelcraft') {   // the Render workspace refuses an empty model (the app's rule): open the sample
          await page.evaluate(() => document.querySelector('[data-hint-sample]')?.click()); await page.waitForTimeout(3000);
        }
        await judgeStart(app, layout, label, await dump());
        if (shots) await h.shot(`${app}-${layout}${style ? '-' + style[1] : ''}`);
        if (layout === 'standard' && !style) { await judgeMenus(app); await noteRows(app); if (app === 'bimcraft') await judgeBimFile(); }
        if (layout === 'pro-cad2' && IDS?.[app]) {
          const now = new Map((await dump()).ids.map(([id, name]) => [id, name]));
          const moved = IDS[app].filter(([id, name]) => now.has(id) && now.get(id) !== name);
          // a workspace's groups are not all drawn at once any more: only the ids that are drawn can be compared
          ok(!moved.length && IDS[app].some(([id]) => now.has(id)), `${app}: every group id drawn before names the same group now ${JSON.stringify(moved)}`);
        }
        if (SPACES[app] && !style && layout !== 'standard') await judgeSpaces(app, layout);
      } catch (err) { ok(false, `${label}: ${String(err.message || err).split('\n')[0]}`); }
    }
  }
  const bad = h.problems.filter((p) => !/429|Failed to load resource/.test(p));
  ok(bad.length === 0, 'no console errors' + (bad.length ? ': ' + [...new Set(bad)].slice(0, 8).join(' | ') : ''));
} catch (err) { await h.failed(err); }
await h.finish();
