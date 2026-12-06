#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-units-new.mjs — sg-2462 (suggestion #2462): the Units choice in the New building dialog, in the real page
 * (/lab/bimcraft, headless, real clicks).   node tools/bimcraft-test/browser-units-new.mjs [--shots <dir>]      (run as root)
 *
 * Asserted: the Units select is in the dialog, grouped Metric / Imperial, defaulting to the unit in use; picking another system
 * rewrites the "Starts with" line (paper, scale) and the level height text; a height the person typed is kept; Create makes the
 * picked unit the display unit (toolbar select and localStorage) and the levels are that many millimetres apart.
 * Both ways: a metric browser picks feet and inches, an imperial one picks meters. With a model open and "Add to this model"
 * the control is not shown; "Start a new file" shows it.
 */
import { openLab } from './bk-page.mjs';

const dialog = (inPage) => inPage(() => ({ height: document.querySelector('[data-new-height]').value, starts: document.querySelector('[data-new-starts]').textContent.replace(/\s+/g, ' ').trim(),
  pick: document.querySelector('[data-new-unitpick]')?.value, groups: [...document.querySelectorAll('[data-new-unitpick] optgroup')].map((g) => g.label + ':' + [...g.children].map((o) => o.value).join('/')), disabled: document.querySelector('[data-new-unitpick]')?.disabled,
  shown: !!document.querySelector('[data-new-unitsrow]') && document.querySelector('[data-new-unitsrow]').offsetParent !== null }));

async function run(startUnits, pickUnits, typed) {
  const L = await openLab({ tag: 'sg2462', units: startUnits });
  const { page, ok, inPage } = L;
  let code = 1;
  try {
    const metricStart = startUnits === 'mm', toMetric = ['mm', 'cm', 'm'].includes(pickUnits);
    console.log('== ' + startUnits + ' in use, ' + pickUnits + ' picked' + (typed ? ', height typed first' : ''));
    await page.click('[data-empty] [data-new]');
    await page.waitForSelector('dialog.bc-new[open]');
    const d0 = await dialog(inPage);
    ok(d0.shown && d0.pick === startUnits && d0.disabled === false, 'the Units control is there and starts on the unit in use (' + d0.pick + ')', JSON.stringify(d0));
    ok(d0.groups.length === 2 && /^Metric:/.test(d0.groups[0]) && /^Imperial:/.test(d0.groups[1]), 'it is grouped Metric and Imperial', JSON.stringify(d0.groups));
    ok(d0.height === (metricStart ? '3000 mm' : "10'-0\""), 'the level height starts as ' + d0.height);
    if (typed) { await page.fill('[data-new-height]', typed); }
    await page.selectOption('[data-new-unitpick]', pickUnits);
    const d1 = await dialog(inPage);
    const wantH = typed || (toMetric ? '3000 mm' : "10'-0\"");
    ok(d1.height === wantH, 'the level height box reads ' + wantH + (typed ? ' (what was typed stays)' : ''), d1.height);
    ok(toMetric ? /A-101 \(A3, 1:100\)/.test(d1.starts) : /A-101 \(Tabloid, 1\/8" = 1'-0"\)/.test(d1.starts), 'the Starts with line follows: ' + d1.starts, d1.starts);
    ok(d1.starts.includes({ mm: 'Millimeters', m: 'Meters', ftin: 'Feet and inches' }[pickUnits]), 'and names the unit');
    await L.shot('units-new-' + startUnits + '-' + pickUnits);
    await page.click('[data-new-ok]');
    await L.waitStatus(/^New building /);
    await page.waitForSelector('[data-plan-wrap]:not([hidden])');
    await L.settled();
    const r = await inPage(() => { const S = window.bimcraftPlan.state; return { units: S.units, toolbar: document.querySelector('[data-model-units]').value, stored: localStorage.getItem('bimcraft.model.units'),
      levels: S.data.levels.map((l) => Math.round(l.elevation)), paper: window.bimcraftViews.state.sheets[0]?.paper }; });
    ok(r.units === pickUnits && r.toolbar === pickUnits && r.stored === pickUnits, 'the display unit is ' + pickUnits + ' (plan, toolbar, stored)', JSON.stringify(r));
    const hmm = typed ? (typed === "12'" ? 3657.6 : 3600) : (toMetric ? 3000 : 3048);
    ok(r.levels.length === 2 && r.levels[0] === 0 && Math.abs(r.levels[1] - hmm) <= 1, 'Level 2 stands ' + hmm + ' mm above Level 1', JSON.stringify(r.levels));
    ok(r.paper === (toMetric ? 'a3' : 'tabloid'), 'the first sheet is on ' + (toMetric ? 'A3' : 'Tabloid'), String(r.paper));
    if (!typed) {   // with a model open: adding hides the control, a new file shows it
      await page.click('[data-new]').catch(() => {});
      const open = await page.waitForSelector('dialog.bc-new[open]', { timeout: 5000 }).then(() => true).catch(() => false);
      if (open) {
        const a = await dialog(inPage);
        ok(!a.shown, 'adding to the open model: the Units control is not shown');
        await page.click('[data-new-where-opt="file"] input');
        const f = await dialog(inPage);
        ok(f.shown, '"Start a new file" shows it again');
        await page.keyboard.press('Escape');
      } else ok(false, 'the New building dialog opened over the model');
    }
    ok(L.problems.length === 0, 'no console errors', JSON.stringify(L.problems.slice(0, 3)));
    code = L.done();
  } catch (e) { ok(false, 'stopped: ' + (e.stack || e.message || e)); await L.shot('units-new-stopped'); L.done(); code = 1; } finally { await L.close(); }
  return code;
}
const r = [await run('mm', 'ftin'), await run('ftin', 'm'), await run('mm', 'ftin', "12'")];
process.exit(r.some(Boolean) ? 1 : 0);
