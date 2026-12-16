#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// runs-as: root
// time-limit: 1800
/**
 * browser-shell-buttons.mjs — every layout of every app keeps the shell's four buttons at the FAR RIGHT of its top bar: full screen,
 * report a problem (bug), help and settings (owner 2026-12-14: "you are missing checks for full screen, bug reporting, help, settings
 * (far right)"). Opens /lab/<app>?workspace=<id> at 1280 x 800 for the classic page ("standard") and each layout the app's manifest offers,
 * and for each button asks: is one on screen (visible, not inside a closed menu), in the top bar (top edge above 140 px), at the right
 * (its right edge in the last quarter of the window), are the four together (no other button between them), and does it answer a click (Settings and Help open; full screen and the report
 * button are not pressed: they leave the page).
 *   flock /var/lock/cmp-browser.lock node tools/workspace-test/browser-shell-buttons.mjs [--apps cadcraft,bimcraft] [--layouts drafting,pro-cad1]
 * Prints a table, one line per app and layout, then "N passed, M failed". Screenshots of each failing page: tmp/shots/msg1209-shell-buttons/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start, ok, finish } from '../cadcraft-test/msg1209-harness.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1].split(',').filter(Boolean) : null; };
const APPS = arg('--apps') || ['cadcraft', 'bimcraft', 'modelcraft', 'markupcraft', 'takeoffcraft', 'civilcraft', 'detailcraft', 'partcraft'];
const ONLY = arg('--layouts');
const VP = { width: 1280, height: 800 };

/** In the page: the four buttons. A candidate is a shell button of the plain title bar (data-ws-shell), of the classic app bar, or any
 *  other button whose name says the same (a layout's own title bar block). */
function probe() {
  const W = innerWidth;
  const shown = (n) => { if (!n || n.closest('[hidden], details:not([open]) > :not(summary), [aria-hidden="true"]')) return false; const r = n.getBoundingClientRect(); const s = getComputedStyle(n);
    return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && r.left < W && r.right > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const KINDS = {
    fullscreen: { sel: '[data-ws-shell="[data-fs-cycle]"], [data-fs-cycle]', name: /full ?screen|screen mode/i },
    report: { sel: '[data-ws-shell="[data-ws-report]"], [data-ws-report], .app-bar-report', name: /report|problem|bug/i },
    help: { sel: '[data-ws-shell="[data-help-open]"], [data-help-open]', name: /^help\b/i },
    settings: { sel: '[data-ws-shell="[data-settings-open]"], [data-settings-open]', name: /^settings\b/i },
  };
  const all = [...document.querySelectorAll('button, a[href], [role="button"]')];
  const out = {};
  for (const [k, d] of Object.entries(KINDS)) {
    const cands = [...new Set([...document.querySelectorAll(d.sel), ...all.filter((b) => d.name.test((b.getAttribute('aria-label') || b.title || '').trim()))])].filter(shown);
    const best = cands.map((n) => { const r = n.getBoundingClientRect(); return { n, top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right) }; })
      .sort((a, b) => (a.top < 140) - (b.top < 140) || a.right - b.right).pop();
    out[k] = best ? { top: best.top, left: best.left, right: best.right, where: best.n.closest('[data-ws-blk], .app-bar, header, nav')?.className?.toString().split(' ')[0] || best.n.parentElement?.className || '' } : null;
    if (best) best.n.setAttribute('data-sb-probe', k);
  }
  // together: no other button on screen between the first and the last of the four
  const got = Object.values(out).filter(Boolean);
  if (got.length === 4) {
    const lo = Math.min(...got.map((g) => g.left)), hi = Math.max(...got.map((g) => g.right)), top = Math.min(...got.map((g) => g.top));
    out.between = all.filter((b) => !b.hasAttribute('data-sb-probe') && shown(b)).map((b) => b.getBoundingClientRect())
      .filter((r) => r.top < top + 24 && r.bottom > top && r.left + r.width / 2 > lo && r.left + r.width / 2 < hi).length;
  }
  const lay = window.ccWorkspaceEngine?.layout || (document.body.classList.contains('ws-on') ? '?' : 'standard');
  return { lay, W, out };
}

const lab = await start('sb1214', 'shell-buttons');
const rows = [];
for (const app of APPS) {
  const man = JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/apps', app, 'dev/manifest.json'), 'utf8'));
  const lays = ['standard', ...(man.workspaces?.layouts || [])].filter((l) => !ONLY || ONLY.includes(l));
  for (const l of lays) {
    let s = null, r = null, why = '';
    try {
      s = await lab.open({ url: '/lab/' + app + '?workspace=' + l, viewport: VP, lunits: 0, ready: () => !!document.querySelector('[data-settings-open]') && document.readyState === 'complete' });
      await s.page.waitForTimeout(2500);
      await s.page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
      r = await s.page.evaluate(probe);
      // Settings and Help must answer a click
      for (const k of ['settings', 'help']) {
        if (!r.out[k]) continue;
        await s.page.locator('[data-sb-probe="' + k + '"]').first().click({ timeout: 3000 }).catch((e) => { r.out[k].click = 'no click: ' + e.message.split('\n')[0]; });
        await s.page.waitForTimeout(700);
        const opened = await s.page.evaluate((k) => k === 'settings' ? !!document.querySelector('dialog[open] [data-settings-tabs], dialog[open].shell-settings, dialog[open][data-settings], .shell-settings[open], dialog[open] form[data-settings-form]') || [...document.querySelectorAll('dialog[open]')].some((d) => /settings/i.test(d.textContent.slice(0, 200)))
          : !!document.querySelector('[data-help-open][aria-expanded="true"], dialog[open].help-dialog, .help-panel:not([hidden]), [data-help-panel]:not([hidden]), dialog[open][data-help]') || [...document.querySelectorAll('dialog[open], aside, [role="dialog"]')].some((d) => d.offsetParent !== null && /help|search help|topics/i.test(d.textContent.slice(0, 300))), k);
        r.out[k].opens = opened;
        await s.page.keyboard.press('Escape'); await s.page.waitForTimeout(200);
        await s.page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
      }
    } catch (e) { why = e.message.split('\n')[0]; }
    const bad = [];
    if (!r) bad.push('page: ' + why);
    else for (const k of ['fullscreen', 'report', 'help', 'settings']) {
      const b = r.out[k];
      if (!b) bad.push(k + ' missing');
      else if (b.top >= 140) bad.push(k + ' not in the top bar (top ' + b.top + ')');
      else if (b.right < r.W * 0.75) bad.push(k + ' not at the right (right edge ' + b.right + ')');
      else if (b.opens === false) bad.push(k + ' does not open' + (b.click ? ' (' + b.click + ')' : ''));
    }
    if (r && r.out.between) bad.push(r.out.between + ' other button(s) between the four');
    const line = app + ' / ' + l + (r && r.lay !== l && !(l === 'simple' && /^simple/.test(r.lay)) ? ' (opened as ' + r.lay + ')' : '');
    ok(!bad.length, line + ': full screen, report, help and settings at the far right', bad.join('; '));
    if (bad.length && s) await s.page.screenshot({ path: path.join(lab.SHOTS, app + '-' + l + '.png') }).catch(() => {});
    rows.push({ app, layout: l, opened: r?.lay || '', bad, at: r ? Object.fromEntries(['fullscreen', 'report', 'help', 'settings'].map((k) => [k, r.out[k] ? r.out[k].left + '-' + r.out[k].right + '@' + r.out[k].top : null])) : null });
    if (s) await s.ctx.close();
  }
}
fs.writeFileSync(path.join(lab.SHOTS, 'result.json'), JSON.stringify(rows, null, 1));
await lab.done();
finish();
