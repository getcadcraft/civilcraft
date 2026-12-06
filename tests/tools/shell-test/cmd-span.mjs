#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cmd-span.mjs (LY.1, 0.13): the layout file's command line `span` ("drawing" | "window"), in the real lab page.
 *   flock /var/lock/cmp-browser.lock node tools/shell-test/cmd-span.mjs [--apps bimcraft,modelcraft] [--shots dir]      (run as root)
 * Per app: a copy of PRO-cad1 with a commandline block (place bottom) is imported twice: span "window" (or none) and span "drawing". With "drawing" the
 * line sits in the drawing's own strip (data-ws-place view-bottom), narrower than the window, with the left panel running beside it; body[data-ws-cmd-span]
 * says so for an app whose own command bar (CadCraft) places itself. Without the value nothing changes. The file imports and exports byte for byte.
 */
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = await import('playwright-core');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const APPS = arg('--apps', 'bimcraft,modelcraft').split(','), SHOTS = arg('--shots', '');
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const ADMIN = path.join(REPO, 'tools/cadcraft-test/admin.php');
const cache = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cache, build, s)).find((p) => fs.existsSync(p));
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d ? ' (' + d + ')' : '')); } };
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', ADMIN, 'session', 'cmdspan'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const slug of APPS) {
    console.log('\n' + slug);
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 } });
    await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.goto('https://getcadcraft.com/lab/' + slug, { waitUntil: 'networkidle' });
    await page.evaluate(([s]) => { localStorage.clear(); localStorage.setItem('cc-fit', 'never'); localStorage.setItem('cc-autofocus', 'off'); localStorage.setItem('cc-tours', 'off'); const m = {}; m[s] = 'pro-cad1'; localStorage.setItem('cc-workspace-app', JSON.stringify(m)); localStorage.setItem('cc-workspace', 'pro-cad1'); }, [slug]);
    await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(2500);
    const use = (span) => page.evaluate(async ([span]) => {
      const base = await (await fetch('/assets/workspaces/pro-cad1.ccworkspace.json')).json();
      const L = { ...base, id: 'cmdspan-' + (span || 'none'), name: 'Cmd span ' + (span || 'none'), blocks: [...base.blocks.filter((b) => b.block !== 'commandline'), { block: 'commandline', place: 'bottom', order: 1, ...(span ? { span } : {}) }] };
      const r = window.ccWorkspaceEngine.importText(JSON.stringify(L)); if (!r.ok) return { err: r.message };
      window.ccShellWorkspace?.set ? window.ccShellWorkspace.set(r.key) : (localStorage.setItem('cc-workspace', r.key), window.dispatchEvent(new Event('cc-workspace')));
      await new Promise((res) => setTimeout(res, 1800));
      const line = document.querySelector('.blk-cmd'), r0 = line?.getBoundingClientRect(), left = document.querySelector('.ws-palettes, .ws-panel-host, aside')?.getBoundingClientRect();
      const m = await import('/assets/js/app-workspace-format.js'); const back = m.importLayout(JSON.stringify(L));
      return { key: r.key, notes: r.notes, attr: document.body.dataset.wsCmdSpan || null, place: line?.parentElement?.dataset.wsPlace || null, own: !!document.querySelector('[data-cmd-bar]'), cw: document.querySelector('[data-cmd-width]')?.dataset.cmdWidth || null,
        w: r0 && Math.round(r0.width), left: r0 && Math.round(r0.left), win: innerWidth, panelRight: left && Math.round(left.right), keptSpan: back.ok && back.layout.blocks.find((b) => b.block === 'commandline').span || null };
    }, [span]);
    const win = await use('window'), none = await use(null), dr = await use('drawing');
    ok(!win.err && !dr.err && !none.err, 'the file imports with the span value', JSON.stringify([win.err, dr.err]));
    ok(dr.keptSpan === 'drawing' && win.keptSpan === 'window' && none.keptSpan === null, 'the value is kept by the format (import and export), and left out when not given', JSON.stringify([win.keptSpan, dr.keptSpan, none.keptSpan]));
    ok(dr.attr === 'drawing' && win.attr === null && none.attr === null, 'body[data-ws-cmd-span] is "drawing" only for span drawing', JSON.stringify([win.attr, dr.attr, none.attr]));
    if (!dr.own) {
      ok(dr.place === 'view-bottom', 'span drawing: the line sits in the drawing\'s own strip (view-bottom)', String(dr.place));
      ok(win.place === 'bottom' && none.place === 'bottom', 'span window or none: it sits in the window\'s bottom strip as before', JSON.stringify([win.place, none.place]));
      ok(dr.w > 100 && dr.w < dr.win - 200 && dr.left >= (dr.panelRight || 0) - 2, 'span drawing: narrower than the window and starts beside the left panel', JSON.stringify(dr));
    } else {
      // cad-13: CadCraft's own bar reads the attribute and puts itself under the drawing (data-cmd-width="view"); span window or none leaves it as it was
      ok(dr.cw === 'view' && win.cw === null && none.cw === null, 'the app\'s own command bar goes under the drawing for span drawing, and only then', JSON.stringify([win.cw, dr.cw, none.cw]));
    }
    await page.screenshot({ path: SHOTS ? path.join(SHOTS, slug + '-span-drawing.png') : undefined }).catch(() => {});
    ok(!errs.length, 'no page errors', errs.slice(0, 2).join(' | '));
    await ctx.close();
  }
} finally { await browser.close(); try { execFileSync('sudo', ['-u', 'www-data', 'php', ADMIN, 'down', 'cmdspan']); } catch (e) { /* stays */ } }
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
