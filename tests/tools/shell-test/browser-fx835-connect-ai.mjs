#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
/**
 * browser-fx835-connect-ai.mjs — FX.835, SuperCad Studio: Settings > Studio > AI in Studio > "Connect your AI" with no hub. In /lab pages with the
 * shell stubbed (an in-memory file system behind window.cadcraftDesktop.connect, like desktop-shell connect.rs; no Studio build runs on the VPS):
 *   A  the pane: one Connect your AI button, a folder box, Choose folder, "Or paste it yourself" with the config still there
 *   B  the button with no folder asks the folder dialog; the AI apps found (Claude Desktop, Cursor) are listed, the others "Not found"
 *   C  Connect shows the preview first (path, exact text with --root <folder>, the backup, the restart) and writes NOTHING until Yes
 *   D  Yes: the entry is written, the old file is saved byte for byte, other servers stay, what to restart is said; Undo puts the file back
 *   E  a path that cannot be used (& in it) is refused in words and nothing is written; a file Studio may not touch is never asked for
 *   F  a hub shell (suite) or a plain stub with no `connect` keeps the old pane (no Connect button)
 *   node tools/shell-test/browser-fx835-connect-ai.mjs [--apps markupcraft,takeoffcraft]   (root; Playwright; under flock /var/lock/cmp-browser.lock)
 */
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const APPS = (arg('--apps') || 'markupcraft,takeoffcraft').split(',');
let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== '' ? ' (' + d + ')' : '')); } };

const en = JSON.parse(fs.readFileSync(path.join(REPO, 'public_html/assets/lang/shell/en.json'), 'utf8'));
const KEYS = Object.keys(en).filter((k) => k.startsWith('shell.settings.studio.connect.'));
ok(KEYS.length >= 30 && KEYS.every((k) => k === k.toLowerCase() && en[k]), 'the connect keys are in en.json, lower-case (' + KEYS.length + ')');
const src = fs.readFileSync(path.join(REPO, 'public_html/assets/scripts/app-connect-ai.js'), 'utf8');
const used = [...new Set([...src.matchAll(/shell\.settings\.studio\.connect\.[a-z.]*[a-z]/g)].map((m) => m[0]))];
ok(used.filter((k) => !k.endsWith('.')).every((k) => en[k]), 'every key the module asks for exists', used.filter((k) => !en[k] && !k.endsWith('.')).join(' '));

const { chromium } = await import('playwright-core');
const cacheDir = path.join(process.env.HOME || '/root', '.cache/ms-playwright');
const build = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => parseInt(b.split('-')[1]) - parseInt(a.split('-')[1]))[0];
const exe = ['chrome-linux64/chrome', 'chrome-linux/chrome'].map((s) => path.join(cacheDir, build, s)).find((p) => fs.existsSync(p));
const minted = JSON.parse(execFileSync('sudo', ['-u', 'www-data', 'php', path.join(REPO, 'tools/cadcraft-test/admin.php'), 'session', 'bimres'], { encoding: 'utf8' }));
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--host-resolver-rules=MAP getcadcraft.com 127.0.0.1', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const CD = '/home/t/.config/Claude/claude_desktop_config.json';
const ORIGINAL = JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'node', args: ['x.js'] } } }, null, 2) + '\n';

// The shell, as desktop-shell connect.rs answers it: only the AI apps' settings files, their dated backups and temp files, and the folders.
const SHELL = (o) => {
  const files = { [o.cd]: o.original }, dirs = new Set(['/home/t/.config/Claude', '/home/t/.cursor']);
  const writes = [], asked = [];
  const ALLOWED = /^\/home\/t\/(\.config\/Claude\/claude_desktop_config\.json|\.cursor\/mcp\.json|\.codeium\/windsurf\/mcp_config\.json|\.config\/Code\/User\/mcp\.json|\.codex\/config\.toml|\.gemini\/config\/mcp_config\.json|\.gemini\/settings\.json|\.config\/opencode\/opencode\.jsonc?)(\.cadcraft-tmp|\.cadcraft-backup-\d{1,14})?$/;
  const DIROK = /^\/home\/t\/(\.config\/Claude|\.cursor|\.codeium\/windsurf|\.config\/Code\/User|\.codex|\.gemini\/config|\.gemini|\.config\/opencode)$/;
  const guard = (p) => { asked.push(p); if (!ALLOWED.test(p) && !DIROK.test(p)) throw Object.assign(new Error('not_allowed: that file is not one of the AI apps\' settings'), { code: 'not_allowed' }); };
  window.__fs = files; window.__writes = writes; window.__asked = asked; window.__dialogs = 0;
  window.ccEdition = 'desktop'; window.__ccShellFlags = Object.freeze({ account: false, suite: false });
  window.cadcraftDesktop = {
    openFolderDialog: async () => { window.__dialogs++; return o.pick; },
    connect: {
      env: async () => ({ platform: 'linux', home: '/home/t', appdata: '/home/t/AppData/Roaming', xdgConfig: '/home/t/.config' }),
      exists: async (p) => { guard(p); return p in files || dirs.has(p); },
      read: async (p) => { guard(p); if (!(p in files)) throw new Error('no such file'); return files[p]; },
      write: async (p, t) => { guard(p); writes.push(p); files[p] = t; },
      rename: async (a, b) => { guard(a); guard(b); files[b] = files[a]; delete files[a]; },
      mkdirp: async (p) => { guard(p); dirs.add(p); },
      which: async () => null,
      run: async () => { throw new Error('not_found'); },
    },
  };
};
const PLAIN = () => { window.ccEdition = 'desktop'; window.__ccShellFlags = Object.freeze({ account: false, suite: false }); window.cadcraftDesktop = {}; };
const SUITE = () => { window.ccEdition = 'desktop'; window.__ccShellFlags = Object.freeze({ account: true, suite: true }); window.cadcraftDesktop = { connect: { env: async () => ({}) } };
  window.cadcraftStudio = { id: 's', app: 'x', hub: () => Promise.resolve(), on: () => () => {}, post: () => {} }; };

async function open(slug, init, o) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.addCookies([{ name: minted.name, value: minted.value, domain: 'getcadcraft.com', path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }]);
  await ctx.addInitScript(init, o);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
  await page.goto('https://getcadcraft.com/lab/' + slug, { waitUntil: 'networkidle' });
  for (let i = 0; i < 10; i++) { const d = await page.$('dialog[data-autosave-dialog][open] [data-autosave-discard]'); if (!d) break; await d.click().catch(() => {}); await page.waitForTimeout(150); }
  await page.evaluate(() => document.querySelector('[data-settings-open]')?.click());
  await page.waitForSelector('dialog[data-app-settings][open]', { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.click('[data-settings-tab="studio"]'); await page.waitForTimeout(500);
  return { ctx, page, errors };
}
const say = (page) => page.evaluate(() => { const n = document.querySelector('[data-studio-say]'); return n && !n.hidden ? n.textContent.trim() : ''; });
const state = (page, id) => page.evaluate((i) => document.querySelector('[data-connect-state="' + i + '"]')?.textContent || '', id);

for (const slug of APPS) {
  console.log('\n== ' + slug);
  let r = await open(slug, SHELL, { cd: CD, original: ORIGINAL, pick: '/home/t/My Jobs' });
  const p = r.page;
  const a = await p.evaluate(() => ({ go: document.querySelectorAll('[data-connect-go]').length, pick: document.querySelectorAll('[data-connect-pick]').length, paste: document.querySelector('[data-studio-connect-row]')?.hidden === false,
    cfg: document.querySelector('[data-studio-config]')?.textContent || '', btns: document.querySelectorAll('[data-studio-open]').length, text: document.querySelector('[data-studio-sec="ai"]')?.innerText || '' }));
  ok(a.go === 1 && a.pick === 1 && a.btns === 0, '[A] one Connect your AI button, a Choose folder button, no hub buttons', JSON.stringify(a));
  ok(/Connect your AI/.test(a.text) && /Or paste it yourself/.test(a.text) && /"--root"/.test(a.cfg), '[A] the paste-it-yourself settings are still there');
  ok(!/Studio did not answer/.test(await p.evaluate(() => document.body.innerText)), '[A] the circular sentence is nowhere');

  await p.click('[data-connect-go]'); await p.waitForTimeout(600);
  ok(await p.evaluate(() => window.__dialogs) === 1 && await p.evaluate(() => document.querySelector('[data-studio-folder]').value) === '/home/t/My Jobs', '[B] no folder: the folder dialog asked, the box filled in');
  ok(await state(p, 'claude-desktop') === 'Found' && await state(p, 'cursor') === 'Found' && await state(p, 'windsurf') === 'Not found', '[B] Claude Desktop and Cursor found, Windsurf not', await state(p, 'claude-desktop') + '/' + await state(p, 'cursor') + '/' + await state(p, 'windsurf'));
  ok((await p.evaluate(() => document.querySelector('[data-studio-connect]').innerText)).includes('Folder for your AI apps: /home/t/My Jobs'), '[B] the folder in use is said');

  await p.click('[data-connect-add="claude-desktop"]'); await p.waitForTimeout(500);
  const c = await p.evaluate(() => ({ diff: document.querySelector('[data-connect-diff]')?.textContent || '', box: document.querySelector('[data-connect-confirm]')?.innerText || '', writes: window.__writes.length }));
  let pj = null; try { pj = JSON.parse(c.diff); } catch { /* below */ }
  ok(pj && pj.mcpServers.cadcraft.args.join('|') === '-y|@getcadcraft/mcp|--root|/home/t/My Jobs' && pj.mcpServers.other.command === 'node' && pj.theme === 'dark', '[C] the preview is the exact file: our entry with --root, the rest kept', c.diff.slice(0, 200));
  ok(/\.cadcraft-backup-\d{12}/.test(c.box) && /Restart Claude Desktop completely/.test(c.box) && /read the files in \/home\/t\/My Jobs and nothing else/.test(c.box), '[C] the preview names the backup, the restart and what it can reach', c.box);
  ok(c.writes === 0 && await p.evaluate((f) => window.__fs[f], CD) === ORIGINAL, '[C] nothing is written before Yes');

  await p.click('[data-connect-yes="claude-desktop"]'); await p.waitForTimeout(700);
  const d = await p.evaluate((f) => ({ file: window.__fs[f], keys: Object.keys(window.__fs), writes: window.__writes, res: document.querySelector('[data-connect-result]')?.innerText || '' }), CD);
  const backup = d.keys.find((k) => /\.cadcraft-backup-/.test(k));
  ok(d.file.includes('--root') && JSON.parse(d.file).mcpServers.other.command === 'node' && backup && await p.evaluate((b) => window.__fs[b], backup) === ORIGINAL, '[D] Yes: entry written, other server kept, the old file saved byte for byte');
  ok(d.writes.every((w) => /^\/home\/t\/\.config\/Claude\/claude_desktop_config\.json(\.cadcraft-tmp|\.cadcraft-backup-\d+)$/.test(w)) && !d.keys.some((k) => /\.cadcraft-tmp$/.test(k)), '[D] only the known settings file, its backup and temp were written; no temp left', d.writes.join(','));
  ok(/Restart Claude Desktop completely/.test(d.res) && /saved first|as it is now is saved/.test(d.res) && /ask your AI app/.test(d.res), '[D] it says what it did and what to restart', d.res);
  ok(await state(p, 'claude-desktop') === 'Connected', '[D] the row now says Connected');
  await p.click('[data-connect-undo="claude-desktop"]'); await p.waitForTimeout(600);
  ok(await p.evaluate((f) => window.__fs[f], CD) === ORIGINAL && /exactly as it was/.test(await say(p)), '[D] Undo: the file is back exactly as it was', await say(p));
  ok(await state(p, 'claude-desktop') === 'Found', '[D] and the row says Found again');
  // Cursor: the file does not exist yet, so Undo removes our entry
  await p.click('[data-connect-add="cursor"]'); await p.waitForTimeout(400);
  ok(/does not exist yet/.test(await p.evaluate(() => document.querySelector('[data-connect-confirm]')?.innerText || '')), '[D] a file that does not exist yet says so');
  await p.click('[data-connect-yes="cursor"]'); await p.waitForTimeout(500);
  await p.click('[data-connect-remove="cursor"]'); await p.waitForTimeout(500);
  ok(!JSON.parse(await p.evaluate(() => window.__fs['/home/t/.cursor/mcp.json'])).mcpServers.cadcraft && await state(p, 'cursor') === 'Found', '[D] Disconnect takes only our entry out');
  ok(!r.errors.length, '[D] no page errors', r.errors.join(' | '));
  await p.screenshot({ path: path.join(process.env.SHOT_DIR || '/tmp', 'fx835-connect-' + slug + '.png') });
  await r.ctx.close();

  // E: a folder that cannot be used
  r = await open(slug, SHELL, { cd: CD, original: ORIGINAL, pick: null });
  await r.page.fill('[data-studio-folder]', '/home/t/a&b'); await r.page.click('[data-connect-go]'); await r.page.waitForTimeout(600);
  const e = await r.page.evaluate(() => ({ say: document.querySelector('[data-studio-say]')?.textContent || '', rows: document.querySelectorAll('[data-connect-row]').length, writes: window.__writes.length }));
  ok(/cannot be used here/.test(e.say) && e.rows === 0 && e.writes === 0, '[E] a path with & in it is refused in words, nothing listed or written', JSON.stringify(e));
  await r.page.fill('[data-studio-folder]', ''); await r.page.click('[data-connect-go]'); await r.page.waitForTimeout(400);
  ok(/Choose the folder/.test(await say(r.page)), '[E] no folder and no pick: it asks for one');
  ok(!(await r.page.evaluate(() => window.__asked)).some((x) => /\.ssh|\/etc\//.test(x)), '[E] only known settings places were asked about');
  await r.ctx.close();

  // F: the old panes stay where there is no connect (or a hub)
  r = await open(slug, PLAIN);
  ok(await r.page.evaluate(() => document.querySelectorAll('[data-connect-go]').length) === 0 && await r.page.evaluate(() => !!document.querySelector('[data-studio-config]')), '[F] a shell with no connect commands: the settings to copy only');
  await r.ctx.close();
  r = await open(slug, SUITE);
  ok(await r.page.evaluate(() => document.querySelectorAll('[data-connect-go]').length) === 0 && await r.page.evaluate(() => document.querySelectorAll('[data-studio-open]').length) === 4, '[F] with a hub: the hub buttons, no Connect button here');
  await r.ctx.close();
}
await browser.close();
console.log('\n' + pass + ' ok, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
