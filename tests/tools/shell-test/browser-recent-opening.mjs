#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * browser-recent-opening.mjs — FX.646 (owner 2026-11-28): a recent file being opened says "Opening…" until the app has opened it.
 * In the real /lab/modelcraft page, the shell's own mountRecent (the page's host.js) is mounted with a stand-in host whose app
 * takes 2 s to open a file and records it as opened at once (as Host.deliver does). The row must say "Opening…" with a turning
 * icon and three dots that light up in turn the whole time, never "Opened now", then "Opened now" once the open has finished. Also a refused file: the row comes back
 * with the shell's "did not allow it" line. And Host.deliver itself returns a promise that waits for an app's async handler.
 *   flock /var/lock/cadcraft-browser.lock nice -n 10 node tools/shell-test/browser-recent-opening.mjs
 */
import { launch, labCookie, BASE } from '../gpu-remote/browser.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const browser = await launch({ webgl: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  await ctx.addCookies(labCookie());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  await page.goto(`${BASE}/lab/modelcraft`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.modelcraft?.model, null, { timeout: 60000 });

  const setUp = (mode) => page.evaluate(async (mode) => {
    const H = await import(new URL('/assets/apps/modelcraft/dev/host.js', location.origin).href);
    const now = Date.now();
    let entries = [{ id: 'r1', name: 'engine.sc', path: '/files/engine.sc', reopen: true, openedAt: now - 3 * 86400000, savedAt: 0 }];
    const on = {};
    const host = {
      now: () => Date.now(),
      on: (k, fn) => { (on[k] ||= []).push(fn); },
      recent: {
        list: async () => entries.map((e) => ({ ...e })),
        open: async () => (mode === 'denied' ? { error: 'denied' } : { name: 'engine.sc' }),
        remove: async () => {},
      },
      deliver(files) {   // as Host.deliver: record it as opened (re-render), then the app's own open
        entries = entries.map((e) => ({ ...e, openedAt: Date.now() }));
        (on.recent || []).forEach((fn) => fn());
        window.__opened = false;
        return new Promise((r) => setTimeout(() => { window.__opened = true; r(); }, 2000));
      },
    };
    const box = document.createElement('div'); box.id = 'zz-recent'; box.setAttribute('data-max', '8');
    document.querySelector('#zz-recent')?.remove(); document.body.append(box);
    H.mountRecent(host, box);
    await new Promise((r) => setTimeout(r, 200));
    return !!box.querySelector('[data-recent-open]');
  }, mode);
  const row = () => page.evaluate(() => { const b = document.querySelector('#zz-recent [data-recent-open]'), m = document.querySelector('#zz-recent .shell-recent-msg');
    return b ? { when: b.querySelector('.shell-recent-when').textContent, dots: b.querySelectorAll('.shell-recent-when .shell-dots > span').length, dotAnim: (() => { const d = b.querySelector('.shell-dots > span'); return d ? getComputedStyle(d).animationName : ''; })(), busy: b.getAttribute('aria-busy'), spin: b.querySelector('.bi').classList.contains('shell-recent-spin'), msg: m?.textContent || '', opened: window.__opened } : null; });

  ok(await setUp('ok'), 'the list shows the recent file');
  ok(/Opened/.test((await row()).when), 'before: ' + (await row()).when);
  await page.click('#zz-recent [data-recent-open]');
  const seen = [];
  const t = Date.now();
  while (Date.now() - t < 3500) { seen.push(await row()); await page.waitForTimeout(100); }
  const during = seen.filter((s) => s && !s.opened), after = seen.filter((s) => s && s.opened);
  ok(during.length > 5 && during.every((s) => s.when === 'Opening...' && s.dots === 3 && s.dotAnim === 'shell-dot' && s.busy === 'true' && s.spin), `while the app opens it: "Opening" + three animated dots, busy, turning icon (${during.length} looks)`);
  ok(!during.some((s) => /Opened now/.test(s.when)), 'never "Opened now" while it is still opening');
  await page.waitForTimeout(300);
  const end = await row();
  ok(end && /Opened now/.test(end.when) && !end.busy && !end.spin, 'after the open: ' + end?.when);

  ok(await setUp('denied'), 'a refused file');
  await page.click('#zz-recent [data-recent-open]');
  await page.waitForTimeout(400);
  const den = await row();
  ok(den && /Opened/.test(den.when) && !den.busy && !den.spin && /did not allow/.test(den.msg), 'refused: the row is back, with "' + den?.msg + '"');

  // the real Host.deliver waits for an app's async onOpenFiles handler
  const waited = await page.evaluate(async () => {
    const H = await import(new URL('/assets/apps/modelcraft/dev/host.js', location.origin).href);
    const fake = { openHandlers: [async () => { await new Promise((r) => setTimeout(r, 600)); }], launchQueue: [], recent: { add: () => {} } };
    const t0 = performance.now();
    await H.Host.prototype.deliver.call(fake, [{ name: 'x' }]);
    return performance.now() - t0;
  }).catch((e) => -1);
  ok(waited >= 550, `Host.deliver waits for the app's open (${Math.round(waited)} ms)`);
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} finally { await browser.close(); }
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
