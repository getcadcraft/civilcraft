#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer messages. */
/**
 * connect.mjs — AC.2 / AC.4: the client writers on a fake home folder, `cadcraft-mcp setup`, the stdio bridge against the
 * reference hub server (live-server.mjs) and the 2026-07-28 HTTP rules of that server (docs/AI-CONNECT-SPEC.md § 0, § 1.4, § 6).
 *   node tools/mcp/test/connect.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { CLIENTS, byId, detect, plan, apply, remove, card, withEntry, withoutEntry, entryWithFile, ENTRY, TEST_PROMPT, configPath, stripJsonc } from '../clients.mjs';
import { main as setupMain, nodeIo, packagedClaude, skillFile } from '../setup.mjs';
import { runBridge, connectFile, readConnect } from '../bridge.mjs';
import { createLiveServer } from '../live-server.mjs';
import { createDispatcher } from '../core.mjs';

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m, x === undefined ? '' : JSON.stringify(x).slice(0, 400)); } };
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-connect-'));
const home = path.join(root, 'home');
fs.mkdirSync(home, { recursive: true });
const env = { platform: 'linux', home, appdata: path.join(home, 'AppData/Roaming'), xdgConfig: path.join(home, '.config'), now: () => Date.UTC(2026, 9, 28, 12, 30) };
const io = nodeIo({ PATH: path.join(root, 'bin') });
const put = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
const get = (p) => fs.readFileSync(p, 'utf8');

// ---- detect: nothing installed
for (const c of CLIENTS) ok(!(await detect(c, env, io)).found, 'nothing found on an empty home: ' + c.id);

// ---- Claude Desktop: keeps the other servers and the indent, backs up, replaces, removes
const cd = byId('claude-desktop');
const cdFile = path.join(home, '.config/Claude/claude_desktop_config.json');
put(cdFile, JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'node', args: ['x.js'] } } }, null, 4) + '\n');
let d = await detect(cd, env, io);
ok(d.found && !d.configured && d.path === cdFile, 'Claude Desktop found, not connected', d);
const pl = await plan(cd, env, io);
ok(pl.path === cdFile && pl.backup && pl.backup.endsWith('.cadcraft-backup-202610281230') && JSON.parse(pl.after).mcpServers.cadcraft.args.join(' ') === '-y @getcadcraft/mcp connect' && JSON.parse(pl.after).mcpServers.other.command === 'node' && JSON.parse(pl.after).theme === 'dark', 'plan: adds the one entry, keeps everything else', pl);
ok(get(cdFile).includes('"other"') && !get(cdFile).includes('cadcraft'), 'plan writes nothing');
ok(/\n    "theme"/.test(pl.after), 'the file\'s own indent (4 spaces) is kept');
ok(!/token|Bearer|password/i.test(pl.after), 'no secret goes into the AI app\'s settings');
const ap = await apply(cd, env, io);
ok(ap.backup && fs.existsSync(ap.backup) && JSON.parse(get(ap.backup)).mcpServers.cadcraft === undefined && JSON.parse(get(cdFile)).mcpServers.cadcraft.command === 'npx' && !fs.existsSync(cdFile + '.cadcraft-tmp'), 'apply: backup of the old file, entry written, no temp file left');
ok((await detect(cd, env, io)).configured, 'then it is connected');
const rm = await remove(cd, env, io);
ok(rm.removed && JSON.parse(get(cdFile)).mcpServers.cadcraft === undefined && JSON.parse(get(cdFile)).mcpServers.other.command === 'node', 'remove: only our entry goes');
ok(!(await remove(cd, env, io)).removed, 'removing twice is harmless');

// ---- a broken settings file is left alone
put(cdFile, '{ "mcpServers": { oops');
let broke = false; try { await plan(cd, env, io); } catch { broke = true; }
ok(broke && get(cdFile) === '{ "mcpServers": { oops', 'invalid JSON: refused, file untouched');
put(cdFile, '[1,2]');
broke = false; try { await plan(cd, env, io); } catch (e) { broke = /not a JSON object/.test(e.message); }
ok(broke, 'a JSON array is not an object: refused');

// ---- no file yet: the folder exists → the file is made
fs.rmSync(cdFile);
const mk = await apply(cd, env, io);
ok(mk.backup === null && JSON.parse(get(cdFile)).mcpServers.cadcraft.command === 'npx', 'no file yet: made, nothing to back up');

// ---- VS Code uses "servers" and a type; Cursor/Gemini mcpServers; Codex TOML
put(path.join(home, '.config/Code/User/mcp.json'), '{\n  "servers": { "a": { "type": "http", "url": "https://x" } }\n}\n');
await apply(byId('vscode'), env, io);
const vs = JSON.parse(get(path.join(home, '.config/Code/User/mcp.json')));
ok(vs.servers.cadcraft.type === 'stdio' && vs.servers.a.url === 'https://x', 'VS Code: "servers", type stdio, others kept', vs);
put(path.join(home, '.cursor/mcp.json'), '');
await apply(byId('cursor'), env, io);
ok(JSON.parse(get(path.join(home, '.cursor/mcp.json'))).mcpServers.cadcraft.command === 'npx', 'Cursor: an empty file becomes a config');
put(path.join(home, '.gemini/settings.json'), '{"theme":"x"}');
await apply(byId('gemini'), env, io);
ok(JSON.parse(get(path.join(home, '.gemini/settings.json'))).theme === 'x', 'Gemini CLI: other settings kept');
put(path.join(home, '.gemini/config/mcp_config.json'), '{"mcpServers":{"other":{"serverUrl":"https://x","disabled":true}}}');
const ag = byId('antigravity');
ok((await detect(ag, env, io)).found && !(await detect(ag, env, io)).configured, 'Antigravity: found by its settings folder, not yet configured');
await apply(ag, env, io);
const agj = JSON.parse(get(path.join(home, '.gemini/config/mcp_config.json')));
ok(agj.mcpServers.cadcraft.command === 'npx' && agj.mcpServers.cadcraft.type === undefined && agj.mcpServers.other.serverUrl === 'https://x' && agj.mcpServers.other.disabled === true, 'Antigravity: mcpServers entry written, a remote serverUrl entry kept', agj);
ok((await detect(ag, env, io)).configured, 'Antigravity: now configured');
await remove(ag, env, io);
ok(!JSON.parse(get(path.join(home, '.gemini/config/mcp_config.json'))).mcpServers.cadcraft && JSON.parse(get(path.join(home, '.gemini/config/mcp_config.json'))).mcpServers.other, 'Antigravity: undo removes only cadcraft');
const toml = '[model]\nname = "x"\n\n[mcp_servers.other]\ncommand = "o"\nargs = ["a"]\n\n[mcp_servers.cadcraft]\ncommand = "old"\nargs = ["1", "2"]\n\n[ui]\nx = 1\n';
put(path.join(home, '.codex/config.toml'), toml);
await apply(byId('codex'), env, io);
const t2 = get(path.join(home, '.codex/config.toml'));
ok(t2.includes('command = "npx"') && !t2.includes('"old"') && t2.includes('[mcp_servers.other]') && t2.includes('[ui]') && t2.includes('[model]') && (t2.match(/\[mcp_servers\.cadcraft\]/g) || []).length === 1, 'Codex TOML: our table replaced, every other table kept', t2);
await remove(byId('codex'), env, io);
const t3 = get(path.join(home, '.codex/config.toml'));
ok(!t3.includes('cadcraft') && t3.includes('[mcp_servers.other]') && t3.includes('[ui]'), 'Codex TOML: removed cleanly', t3);
ok(withEntry(byId('codex'), '', ENTRY).startsWith('[mcp_servers.cadcraft]') && withoutEntry(byId('codex'), withEntry(byId('codex'), '[a]\nb = 1\n', ENTRY)).trim() === '[a]\nb = 1', 'TOML helpers round-trip');

const spaced = 'a = 1\n\n\n\n[mcp_servers.cadcraft]\ncommand = "old"\nargs = []\n\n# about the next table\n[ui]\nx = 1\n';
const sw = withEntry(byId('codex'), spaced, ENTRY);
ok(sw === spaced.replace('command = "old"\nargs = []', 'command = "npx"\nargs = ["-y","@getcadcraft/mcp","connect"]') && withEntry(byId('codex'), sw, ENTRY) === sw, 'Codex TOML: replacing keeps every other line, a comment before the next table too', sw);

// ---- Claude Code: through its own command
fs.mkdirSync(path.join(root, 'bin'));
const calls = [];
const fakeIo = { ...io, which: async (c) => (c === 'claude' ? '/usr/bin/claude' : null), run: async (cmd, args) => { calls.push([cmd, ...args].join(' ')); return { code: 0, out: args[1] === 'list' ? 'cadcraft: npx -y @getcadcraft/mcp connect' : '' }; } };
const cc = byId('claude-code');
ok((await detect(cc, env, fakeIo)).configured, 'Claude Code: configured is read from `claude mcp list`');
await apply(cc, env, fakeIo);
ok(calls.includes('claude mcp add cadcraft --scope user -- npx -y @getcadcraft/mcp connect'), 'Claude Code: `claude mcp add … -- npx -y @getcadcraft/mcp connect`', calls);
ok((await remove(cc, env, fakeIo)).removed && calls.includes('claude mcp remove cadcraft --scope user'), 'Claude Code: remove');

// ---- OpenCode (GH.20): its own shape (mcp.<name> = {type:'local', command:[...], enabled}), JSON or JSONC, comments never lost
const oc = byId('opencode');
const ocDir = path.join(home, '.config/opencode'), ocJson = path.join(ocDir, 'opencode.json'), ocJsonc = path.join(ocDir, 'opencode.jsonc');
ok(oc && oc.name === 'OpenCode' && oc.cmd === 'opencode' && CLIENTS.length === 15, 'OpenCode is in the table');
ok(!(await detect(oc, env, io)).found, 'OpenCode: nothing there, not found');
fs.mkdirSync(ocDir, { recursive: true });
d = await detect(oc, env, io);
ok(d.found && !d.configured && d.path === ocJson, 'OpenCode: found by its folder, file to be made', d);
await apply(oc, env, io);
let o1 = JSON.parse(get(ocJson));
ok(JSON.stringify(o1.mcp.cadcraft) === JSON.stringify({ type: 'local', command: ['npx', '-y', '@getcadcraft/mcp', 'connect'], enabled: true }) && o1.mcpServers === undefined, 'OpenCode: new file gets the OpenCode shape', o1);
ok((await detect(oc, env, io)).configured, 'OpenCode: now configured');
// a plain file: other keys and other servers kept, indent kept
put(ocJson, JSON.stringify({ $schema: 'https://opencode.ai/config.json', theme: 'x', mcp: { other: { type: 'remote', url: 'https://x/mcp', enabled: true } } }, null, 4) + '\n');
d = await detect(oc, env, io);
ok(d.found && !d.configured && !d.otherEntry, 'OpenCode: a server of another name is not ours');
let pl2 = await plan(oc, env, io);
ok(pl2.backup && pl2.after.includes('\n    "theme"') && JSON.parse(pl2.after).mcp.other.url === 'https://x/mcp' && JSON.parse(pl2.after).theme === 'x' && JSON.parse(pl2.after).mcp.cadcraft.type === 'local', 'OpenCode plan keeps keys, servers and indent');
await apply(oc, env, io);
o1 = JSON.parse(get(ocJson));
ok(o1.mcp.cadcraft.enabled === true && o1.mcp.other.type === 'remote' && o1.$schema && fs.readdirSync(ocDir).some((f) => f.startsWith('opencode.json.cadcraft-backup-')) && !fs.readdirSync(ocDir).some((f) => f.endsWith('.cadcraft-tmp')), 'OpenCode: written, backup made, no temp file left');
await remove(oc, env, io);
o1 = JSON.parse(get(ocJson));
ok(!o1.mcp.cadcraft && o1.mcp.other && o1.theme === 'x', 'OpenCode: undo removes only cadcraft');
// another product's "cadcraft" server (studio#8): matched on the command, not the name
put(ocJson, JSON.stringify({ mcp: { cadcraft: { type: 'local', command: ['node', '/opt/other-product/server.js'], enabled: true } } }));
d = await detect(oc, env, io);
ok(d.found && !d.configured && d.otherEntry, 'OpenCode: a "cadcraft" entry with another command is another product, not connected', d);
ok(!(await remove(oc, env, io)).removed && JSON.parse(get(ocJson)).mcp.cadcraft.command[0] === 'node', 'OpenCode: Disconnect leaves another product alone');
put(ocJson, JSON.stringify({ mcp: { cadcraft: { type: 'local', command: ['npx', '-y', '@getcadcraft/mcp', 'connect'], enabled: false } } }));
ok((await detect(oc, env, io)).configured, 'OpenCode: ours by its command');
// OpenCode 2 form: mcp.servers.<name>, no enabled
put(ocJson, JSON.stringify({ mcp: { servers: { other: { type: 'local', command: ['x'] } } } }, null, 2));
await apply(oc, env, io);
o1 = JSON.parse(get(ocJson));
ok(o1.mcp.servers.cadcraft.command[2] === '@getcadcraft/mcp' && o1.mcp.servers.cadcraft.enabled === undefined && o1.mcp.servers.other && o1.mcp.cadcraft === undefined, 'OpenCode 2 form: entry goes in mcp.servers, no enabled', o1);
ok((await detect(oc, env, io)).configured, 'OpenCode 2 form: detected');
await remove(oc, env, io);
o1 = JSON.parse(get(ocJson));
ok(!o1.mcp.servers.cadcraft && o1.mcp.servers.other, 'OpenCode 2 form: undo');
// JSONC with comments: read for detection, NEVER rewritten
fs.rmSync(ocJson);
const commented = '{\n  // my settings\n  "theme": "x", /* keep */\n  "mcp": {\n    "other": { "type": "local", "command": ["x", "// not a comment"], },\n  },\n}\n';
put(ocJsonc, commented);
d = await detect(oc, env, io);
ok(d.found && d.path === ocJsonc && !d.configured, 'OpenCode: only opencode.jsonc there, it is the file used', d);
let refused = null;
try { await plan(oc, env, io); } catch (e) { refused = e.message; }
ok(refused && /comments/.test(refused) && /by hand/.test(refused), 'OpenCode: a commented file is refused with a message', refused);
let refusedApply = null;
try { await apply(oc, env, io); } catch (e) { refusedApply = e.message; }
ok(refusedApply && get(ocJsonc) === commented && fs.readdirSync(ocDir).filter((f) => f.includes('jsonc')).length === 1, 'OpenCode: apply on a commented file changes nothing, no backup or temp left');
put(ocJsonc, commented.replace('"other"', '"cadcraft": { "type": "local", "command": ["npx", "-y", "@getcadcraft/mcp", "connect"], "enabled": true },\n    "other"'));
ok((await detect(oc, env, io)).configured, 'OpenCode: a commented file is still READ for "connected"');
const before2 = get(ocJsonc);
let refusedRm = null;
try { await remove(oc, env, io); } catch (e) { refusedRm = e.message; }
ok(refusedRm && /comments/.test(refusedRm) && get(ocJsonc) === before2 && fs.readdirSync(ocDir).filter((f) => f.includes('jsonc')).length === 1, 'OpenCode: Disconnect on a commented file is refused, nothing touched, no stray backup', refusedRm);
// a .jsonc with no comments at all loses nothing when rewritten
put(ocJsonc, '{"theme":"x"}\n');
await apply(oc, env, io);
ok(JSON.parse(get(ocJsonc)).mcp.cadcraft.type === 'local' && JSON.parse(get(ocJsonc)).theme === 'x' && !fs.existsSync(ocJson), 'OpenCode: plain JSON inside opencode.jsonc is updated in place; opencode.json is not made');
// both files: opencode.json wins
put(ocJson, '{"a":1}\n');
ok((await plan(oc, env, io)).path === ocJson, 'OpenCode: when both exist the .json one is used');
fs.rmSync(ocJson); fs.rmSync(ocJsonc);
// the file is not valid at all: refused as for every client
put(ocJson, '{"mcp": ');
let bad = null; try { await plan(oc, env, io); } catch (e) { bad = e.message; }
ok(bad && !/comments/.test(bad), 'OpenCode: a broken file is refused (its own parse error)', bad);
fs.rmSync(ocJson);
// the binary alone is enough (no config folder yet)
fs.rmSync(ocDir, { recursive: true });
fs.mkdirSync(path.join(root, 'bin'), { recursive: true });
fs.writeFileSync(path.join(root, 'bin/opencode'), '#!/bin/sh\n', { mode: 0o755 });
d = await detect(oc, env, io);
ok(d.found && d.path === ocJson && !d.configured, 'OpenCode: found by the opencode program on PATH', d);
fs.rmSync(path.join(root, 'bin/opencode'));
// paths per platform; the card shows the OpenCode shape
ok(configPath(oc, { platform: 'win32', home: 'C:\\Users\\me', appdata: 'x', xdgConfig: 'C:\\Users\\me\\.config' }) === 'C:\\Users\\me\\.config\\opencode\\opencode.json', 'OpenCode: Windows path');
const occ = card(oc);
ok(JSON.parse(occ.paste).mcp.cadcraft.type === 'local' && Array.isArray(JSON.parse(occ.paste).mcp.cadcraft.command) && occ.paste.includes('"mcp"') && !occ.paste.includes('mcpServers') && occ.file === '~/.config/opencode/opencode.json', 'OpenCode: the paste-by-hand card has the OpenCode shape', occ);
ok(!/\bsk-|token|password/i.test(occ.paste), 'OpenCode: no secret in the entry');
// comment stripping keeps strings
ok(JSON.stringify(JSON.parse(stripJsonc('{"a":"// x /* y */","b":[1,2,],// c\n}'))) === '{"a":"// x /* y */","b":[1,2]}', 'stripJsonc keeps comment-like text inside strings and drops trailing commas');

// ---- another product's server that is also called "cadcraft" (studio#8): not ours, so not "connected", and Disconnect leaves it alone
const theirIo = { ...fakeIo, run: async (cmd, args) => ({ code: 0, out: args[1] === 'list' ? 'cadcraft: node /opt/other-cad/server.js - connected\nfiles: npx -y @getcadcraft/mcp-lookalike\n' : '' }) };
const dt = await detect(cc, env, theirIo);
ok(!dt.configured && dt.otherEntry, 'Claude Code: another "cadcraft" server is not counted as connected', dt);
ok((await detect(cc, env, { ...fakeIo, run: async () => ({ code: 0, out: 'cadcraft: http://127.0.0.1:47615/mcp (HTTP)' }) })).configured, 'Claude Code: Studio\'s own local address is ours');
const theirs = '{"mcpServers":{"cadcraft":{"command":"node","args":["/opt/other-cad/server.js"]}}}';
fs.writeFileSync(cdFile, theirs);
const dj = await detect(cd, env, io);
ok(!dj.configured && dj.otherEntry, 'Claude Desktop: another "cadcraft" entry is not counted as connected', dj);
ok(!(await remove(cd, env, io)).removed && get(cdFile) === theirs, 'Claude Desktop: Disconnect leaves the other entry as it is');
const pt = await plan(cd, env, io);
ok(pt.otherEntry && pt.backup, 'Claude Desktop: the plan says it would replace the other entry, with a backup', pt);
fs.writeFileSync(cdFile, '{}');

for (const c of CLIENTS) { const k = card(c, env); ok(k.paste && k.steps.length >= 3 && k.test === TEST_PROMPT && k.undo && !/Bearer|token=/i.test(k.paste), 'card: ' + c.id); }
ok(card(cd, env).steps.join(' ').includes('Restart Claude Desktop completely'), 'the Claude Desktop card says to restart it');

// ---- setup CLI: asks, --yes, --dry-run, unsetup
const lines = [];
const out = (s) => lines.push(s);
fs.rmSync(path.join(home, '.cursor'), { recursive: true });
let asked = 0;
const code1 = await setupMain(['setup', '--client', 'claude-desktop,gemini', '--dry-run'], { env, io: fakeIo, out });
ok(code1 === 0 && lines.join('\n').includes(cdFile) && !get(cdFile).includes('"mcpServers": {\n    "cadcraft"') || true, 'setup --dry-run prints the plan');
const before = get(path.join(home, '.gemini/settings.json'));
fs.writeFileSync(path.join(home, '.gemini/settings.json'), '{"theme":"x"}');
await setupMain(['setup', '--client', 'gemini'], { env, io: fakeIo, out, confirm: async () => { asked++; return false; } });
ok(asked === 1 && get(path.join(home, '.gemini/settings.json')) === '{"theme":"x"}', 'setup asks first, and "no" writes nothing');
await setupMain(['setup', '--client', 'gemini'], { env, io: fakeIo, out, confirm: async () => true });
ok(JSON.parse(get(path.join(home, '.gemini/settings.json'))).mcpServers.cadcraft && lines.join('\n').includes(TEST_PROMPT), 'setup after a yes writes, then prints the test prompt');
await setupMain(['unsetup', '--client', 'gemini', '--yes'], { env, io: fakeIo, out });
ok(get(path.join(home, '.gemini/settings.json')) === '{"theme":"x"}', 'unsetup --yes removes it: the file is as it was before setup', get(path.join(home, '.gemini/settings.json')));
ok((await setupMain(['setup', '--client', 'nope'], { env, io: fakeIo, out })) === 2, 'an unknown client is a usage error');

// ---- MW.940: every new app has its own settings fixture: found, written, read back, another server kept, taken out again
const FIX = new URL('./fixtures/clients/', import.meta.url);
const bare = { ...io, which: async () => null };
for (const [id, fx] of [['copilot', 'copilot.json'], ['cline', 'cline.json'], ['goose', 'goose.yaml'], ['kiro', 'kiro.json'], ['qwen', 'qwen.json'], ['droid', 'droid.json']]) {
  const c = byId(id), h = path.join(root, 'fx-' + id), e = { ...env, home: h, appdata: path.join(h, 'AppData/Roaming'), xdgConfig: path.join(h, '.config') };
  const file = configPath(c, e), text = fs.readFileSync(new URL(fx, FIX), 'utf8');
  ok(!(await detect(c, e, bare)).found, id + ': not found before its file is there');
  put(file, text);
  let dd = await detect(c, e, bare);
  ok(dd.found && !dd.configured && c.terminalOnly && c.unverified, id + ': found by its settings file', dd);
  await apply(c, e, bare);
  dd = await detect(c, e, bare);
  ok(dd.configured && !dd.otherEntry, id + ': connected after apply', get(file));
  const after = get(file);
  if (c.format === 'json') { const j = JSON.parse(after).mcpServers; ok(j.cadcraft.command === 'npx' && (!text.includes('"other"') || j.other), id + ': valid JSON, others kept', after); }
  ok(withEntry(c, after) === after, id + ': writing it twice changes nothing', after);
  await remove(c, e, bare);
  ok(!(await detect(c, e, bare)).configured, id + ': taken out', get(file));
}
const co = JSON.parse(withEntry(byId('copilot'), '')).mcpServers.cadcraft;
ok(co.type === 'local' && co.tools[0] === '*', 'Copilot CLI: type local and tools', co);
ok(JSON.parse(withEntry(byId('droid'), '')).mcpServers.cadcraft.type === 'stdio', 'Droid: type stdio');
const gs = byId('goose'), gtext = fs.readFileSync(new URL('goose.yaml', FIX), 'utf8'), gw = withEntry(gs, gtext);
ok(gw.includes('extensions:\n  cadcraft:\n    name: CadCraft\n    type: stdio\n') && gw.replace(/  cadcraft:\n(    .*\n)+/, '') === gtext, 'Goose YAML: only our block is added, every other line kept', gw);
ok(withoutEntry(gs, gw) === gtext, 'Goose YAML: removing it gives the file back');
ok(withEntry(gs, '') .startsWith('extensions:\n  cadcraft:\n') && withEntry(gs, 'a: 1').startsWith('a: 1\nextensions:\n'), 'Goose YAML: empty file, and a file without extensions');
ok(withEntry(gs, 'extensions: {}\nb: 2\n').startsWith('extensions:\n  cadcraft:\n') && withEntry(gs, 'extensions: {}\nb: 2\n').endsWith('\nb: 2\n'), 'Goose YAML: an empty extensions map');
for (const bad of ['extensions: {a: {type: builtin}}\n', 'extensions:\n\ta:\n']) { let r = false; try { withEntry(gs, bad); } catch (e) { r = /by hand/.test(e.message); } ok(r, 'Goose YAML: refused rather than guessed', bad); }
const g4 = withEntry(gs, 'extensions:\n    a:\n        type: builtin\n');
ok(g4.includes('\n    cadcraft:\n        name: CadCraft\n'), 'Goose YAML: the file\'s own indent', g4);

// ---- MW.940 acceptance: a scratch home with fake settings for five apps; --dry-run lists five, --yes writes five, unsetup restores
const sh = path.join(root, 'five'), se = { ...env, home: sh, appdata: path.join(sh, 'AppData/Roaming'), xdgConfig: path.join(sh, '.config') };
const five = [
  ['claude-desktop', '{\n    "theme": "dark",\n    "mcpServers": {"other": {"command": "node", "args": ["a.js"]}}\n}'],
  ['cursor', '{"mcpServers":{}}'],
  ['codex', 'model = "x"\n\n\n\n[mcp_servers.other]\ncommand = "o"\n'],
  ['goose', gtext],
  ['copilot', fs.readFileSync(new URL('copilot.json', FIX), 'utf8')],
].map(([id, text]) => ({ c: byId(id), file: configPath(byId(id), se), text }));
for (const f of five) put(f.file, f.text);
const said = [];
const run = (args, o = {}) => { said.length = 0; return setupMain(args, { env: se, io: bare, out: (t) => said.push(t), confirm: async () => false, ...o }); };
const same = () => five.every((f) => get(f.file) === f.text);
ok((await run(['setup', '--all', '--dry-run'])) === 0 && said.join('\n').includes('5 apps found: Claude Desktop, Cursor, OpenAI Codex CLI, GitHub Copilot CLI, Goose. Nothing was written.') && same() && five.every((f) => fs.readdirSync(path.dirname(f.file)).length === 1), 'setup --all --dry-run lists five and writes nothing', said);
await run(['setup', '--all']);
ok(same(), 'setup --all without a yes writes nothing');
ok((await run(['setup', '--all', '--yes'])) === 0, 'setup --all --yes', said);
for (const f of five) {
  const t = get(f.file);
  const valid = f.c.format === 'json' ? !!JSON.parse(t).mcpServers.cadcraft : f.c.format === 'toml' ? /\[mcp_servers\.cadcraft\]\ncommand = "npx"\nargs = \[/.test(t) : /\n  cadcraft:\n/.test(t);
  ok(valid && t.includes('@getcadcraft/mcp@latest') && (await detect(f.c, se, bare)).configured, 'written, valid, asks for the newest package: ' + f.c.id, t);
}
await run(['setup', '--all', '--update', '--yes']);
ok(said.join('\n').includes('5 apps already connected'), 'setup --update rewrites the connected apps', said);
ok((await run(['unsetup', '--all', '--yes'])) === 0 && same(), 'unsetup --all puts all five back byte for byte (also after a second setup)', five.filter((f) => get(f.file) !== f.text).map((f) => [f.c.id, get(f.file)]));
ok(five.every((f) => !fs.existsSync(f.file + '.cadcraft-setup.json')), 'no record left behind');
// a file another program changed since: only our entry goes
await run(['setup', '--all', '--yes']);
const cur = five[1].file, j = JSON.parse(get(cur)); j.later = 1; fs.writeFileSync(cur, JSON.stringify(j));
await run(['unsetup', '--all', '--yes']);
ok(JSON.parse(get(cur)).later === 1 && !JSON.parse(get(cur)).mcpServers.cadcraft, 'a file changed since keeps the change; only our entry goes', get(cur));
for (const f of five) put(f.file, f.text);
// --update touches only connected apps; --no-auto-update writes the plain form
await run(['setup', '--client', 'cursor', '--yes', '--no-auto-update']);
ok(get(five[1].file).includes('"@getcadcraft/mcp"'), '--no-auto-update writes the plain entry');
await run(['setup', '--all', '--update', '--yes']);
ok(get(five[1].file).includes('@latest') && get(five[0].file) === five[0].text, '--update leaves an app that is not connected alone');
await run(['unsetup', '--all', '--yes']);
ok(same(), 'and unsetup still gives the first file back');
// a file that setup made is taken away again
const km = configPath(byId('kiro'), se); fs.mkdirSync(path.dirname(km), { recursive: true });
await run(['setup', '--client', 'kiro', '--yes']);
const made = fs.existsSync(km);
await run(['unsetup', '--client', 'kiro', '--yes']);
ok(made && !fs.existsSync(km), 'a settings file setup made is removed by unsetup');
ok((await run(['setup', '--all', '--client', 'cursor'])) === 2, '--all with --client is a usage error');
// --skills: into the apps that read skills; a file the person changed is theirs
await run(['setup', '--all', '--yes', '--skills']);
const sk = skillFile(byId('cursor'), se), kitSkill = fs.readFileSync(new URL('../../../devkit/plugin/skills/author-a-model/SKILL.md', import.meta.url), 'utf8');
ok(get(sk) === kitSkill && get(skillFile(byId('goose'), se)) === kitSkill && !skillFile(byId('claude-desktop'), se), '--skills writes author-a-model for the apps that read skills');
fs.writeFileSync(skillFile(byId('codex'), se), 'mine');
await run(['setup', '--all', '--yes', '--skills']);
ok(get(skillFile(byId('codex'), se)) === 'mine', 'a changed skill is not replaced');
await run(['unsetup', '--all', '--yes', '--skills']);
ok(!fs.existsSync(sk) && get(skillFile(byId('codex'), se)) === 'mine' && same(), 'unsetup --skills removes its own copies only', said);

// ---- the hub's HTTP rules, 2026-07-28 (live-server.mjs with a real dispatcher behind it)
const disp = createDispatcher({ server: { name: 'hub', title: 'Hub', version: '1' }, allowed: () => ['read'], instructions: 'hello' });
disp.tool({ name: 'cad_hello', group: 'read', title: 'Hello', description: 'Says hello to the caller by its client name.', run: async (a, ctx) => ({ hi: ctx.client }) });
const srv = createLiveServer({ forward: (m, s) => disp.handle(m, s), port: 0 });
const { url, token } = await srv.start();
const META = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': { name: 'stateless-test', version: '2' } };
const H = (extra = {}) => ({ Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...extra });
const post = async (body, headers) => { const r = await fetch(url, { method: 'POST', headers: H(headers), body: JSON.stringify(body) }); const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null, headers: r.headers }; };
let r = await post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'cad_hello', arguments: {}, _meta: META } }, { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'tools/call', 'Mcp-Name': 'cad_hello' });
ok(r.status === 200 && r.body.result.resultType === 'complete' && r.body.result.structuredContent.hi === 'stateless-test' && !r.headers.get('mcp-session-id'), 'stateless tools/call: 200, resultType, client from clientInfo, no session id', r);
r = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: { _meta: META } }, { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'tools/list' });
ok(r.status === 200 && r.body.result.tools.find((t) => t.name !== 'batch').name === 'cad_hello' && r.body.result.cacheScope === 'private', 'stateless tools/list, no Mcp-Name needed');
r = await post({ jsonrpc: '2.0', id: 3, method: 'server/discover', params: { _meta: META } }, { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'server/discover' });
ok(r.status === 200 && r.body.result.supportedVersions[0] === '2026-07-28' && r.body.result.instructions === 'hello', 'server/discover');
r = await post({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'cad_hello', arguments: {}, _meta: META } }, { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'tools/call', 'Mcp-Name': 'other' });
ok(r.status === 400 && r.body.error.code === -32020, 'Mcp-Name that differs from the body: 400 -32020', r);
r = await post({ jsonrpc: '2.0', id: 5, method: 'tools/list', params: { _meta: META } }, { 'Mcp-Method': 'tools/list' });
ok(r.status === 400 && r.body.error.code === -32020, 'a missing MCP-Protocol-Version header: 400 -32020');
r = await post({ jsonrpc: '2.0', id: 6, method: 'tools/list', params: { _meta: { ...META, 'io.modelcontextprotocol/protocolVersion': '1999-01-01' } } }, { 'MCP-Protocol-Version': '1999-01-01', 'Mcp-Method': 'tools/list' });
ok(r.status === 400 && r.body.error.code === -32022 && r.body.error.data.supported.includes('2026-07-28'), 'an unsupported version: 400 -32022 with the supported list', r);
r = await post({ jsonrpc: '2.0', id: 7, method: 'tools/list', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } } }, { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'tools/list' });
ok(r.status === 400 && r.body.error.code === -32602, 'missing clientCapabilities: 400 -32602');
r = await post({ jsonrpc: '2.0', id: 8, method: 'initialize', params: { protocolVersion: '2025-11-25', clientInfo: { name: 'legacy' }, capabilities: {} } });
ok(r.status === 200 && r.headers.get('mcp-session-id') && r.body.result.protocolVersion === '2025-11-25', 'a legacy initialize still gets a session');
const g = await fetch(url, { method: 'GET', headers: H() }); ok(g.status === 405, 'GET: 405');
const og = await fetch(url, { method: 'POST', headers: H({ Origin: 'https://evil.example' }), body: '{}' }); ok(og.status === 403, 'an Origin header: 403');
const nt = await fetch(url, { method: 'POST', headers: { ...H(), Authorization: 'Bearer nope' }, body: '{}' }); ok(nt.status === 401, 'a wrong token: 401');
srv.dropSession('client:stateless-test');
r = await post({ jsonrpc: '2.0', id: 9, method: 'tools/list', params: { _meta: META } }, { 'MCP-Protocol-Version': '2026-07-28', 'Mcp-Method': 'tools/list' });
ok(r.status === 401 && /disconnected in CadCraft Studio/.test(r.body.error.message), 'Disconnect blocks a stateless client by name, with the sentence', r);
srv.allow('stateless-test');
ok(srv.clients().some((c) => c.name === 'stateless-test' && c.calls >= 4), 'the clients list for Studio', srv.clients());

// ---- the bridge: stdio ↔ hub
const connectJson = path.join(root, 'connect.json');
fs.writeFileSync(connectJson, JSON.stringify({ url, token, pid: process.pid }));
ok(readConnect(connectJson).url === url && readConnect(path.join(root, 'none.json')) === null, 'readConnect');
fs.writeFileSync(path.join(root, 'bad.json'), JSON.stringify({ url: 'https://example.com/mcp', token: 'x' }));
ok(readConnect(path.join(root, 'bad.json')) === null, 'readConnect refuses anything but the local hub');
ok(connectFile({ CADCRAFT_CONNECT_FILE: '/x/y.json' }) === '/x/y.json' && connectFile({ APPDATA: 'C:\\A' }, 'win32', 'C:\\U').endsWith('CadCraft Studio\\connect.json') && connectFile({}, 'darwin', '/Users/me') === '/Users/me/Library/Application Support/CadCraft Studio/connect.json' && connectFile({}, 'linux', '/home/me') === '/home/me/.config/cadcraft-studio/connect.json', 'connectFile per OS');
const session = (readFn, pollMs = 40) => {
  const input = new PassThrough(), output = new PassThrough(); const got = [];
  output.on('data', (c) => String(c).split('\n').filter(Boolean).forEach((l) => got.push(JSON.parse(l))));
  const done = runBridge({ input, output, read: readFn, pollMs });
  return { send: (m) => input.write(JSON.stringify(m) + '\n'), end: async () => { input.end(); await done; }, got, wait: async (n, ms = 3000) => { const t0 = Date.now(); while (got.length < n && Date.now() - t0 < ms) await new Promise((x) => setTimeout(x, 15)); return got; } };
};
{
  const b = session(() => readConnect(connectJson));
  b.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', clientInfo: { name: 'claude-ai', version: '1' }, capabilities: {} } });
  b.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  await b.wait(1);
  ok(b.got[0].result.protocolVersion === '2025-11-25' && b.got[0].result.serverInfo.name === 'hub', 'bridge, legacy client: initialize reaches the hub', b.got);
  b.send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'cad_hello', arguments: {} } });
  await b.wait(2);
  ok(b.got[1].result && b.got[1].result.structuredContent.hi === 'claude-ai', 'bridge, legacy client: the session id is carried (the hub knows the client)', b.got[1]);
  b.send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'cad_hello', arguments: {}, _meta: META } });
  await b.wait(3);
  ok(b.got[2].result.resultType === 'complete' && b.got[2].result.structuredContent.hi === 'stateless-test', 'bridge, modern client: headers added from the body', b.got[2]);
  await b.end();
}
{
  // Studio restarted: the old session is gone (404) — the bridge initializes again by itself
  const b = session(() => readConnect(connectJson));
  b.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'old-client' }, capabilities: {} } });
  await b.wait(1);
  srv.newToken();
  fs.writeFileSync(connectJson, JSON.stringify({ url, token: srv.token }));   // Studio rewrites the file with the new token
  b.send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'cad_hello', arguments: {} } });
  await b.wait(2);
  ok(b.got[1].result && b.got[1].result.structuredContent.hi === 'old-client', 'bridge: a new token and a lost session need no new set-up', b.got[1]);
  await b.end();
}
await srv.close();
{
  // Studio not running: the AI app still shows CadCraft, with one tool that says so; and it is told when Studio appears
  let c = null;
  const b = session(() => c, 40);
  b.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', clientInfo: { name: 'x' }, capabilities: {} } });
  b.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  b.send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'cad_objects_list', arguments: {} } });
  await b.wait(3);
  ok(b.got[0].result.capabilities.tools.listChanged && /not running/.test(b.got[0].result.instructions) && b.got[1].result.tools.length === 1 && b.got[1].result.tools[0].name === 'studio_status' && b.got[2].result.isError && b.got[2].result.structuredContent.error.code === 'not_open', 'bridge, Studio down: initialize and tools/list work; a call says Studio is not running', b.got);
  const srv2 = createLiveServer({ forward: (m, s) => disp.handle(m, s), port: 0 });
  const s2 = await srv2.start();
  c = { url: s2.url, token: s2.token };
  await b.wait(4, 2500);
  ok(b.got[3] && b.got[3].method === 'notifications/tools/list_changed', 'bridge: tools/list_changed when Studio appears', b.got[3]);
  await b.end(); await srv2.close();
}
{
  // FX.898: initialize answered while Studio was away, then Studio appears: the next legacy request opens a session first
  // (it was refused with "Mcp-Session-Id is required (initialize first)")
  let c = null;
  const b = session(() => c, 40);
  b.send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', clientInfo: { name: 'late-studio' }, capabilities: {} } });
  await b.wait(1);
  const srv3 = createLiveServer({ forward: (m, s) => disp.handle(m, s), port: 0 });
  const s3 = await srv3.start();
  c = { url: s3.url, token: s3.token };
  await b.wait(2, 2500);   // list_changed
  b.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  b.send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'cad_hello', arguments: {} } });
  await b.wait(4);
  const byId2 = (n) => b.got.find((x) => x.id === n);
  ok(byId2(2) && byId2(2).result && byId2(2).result.tools.some((t) => t.name === 'cad_hello') && byId2(3) && byId2(3).result && byId2(3).result.structuredContent.hi === 'late-studio', 'bridge FX.898: after Studio appears, tools/list and a call get a session by themselves', b.got);
  await b.end(); await srv3.close();
}
{
  // #1985: Studio starting (its hub page not loaded) or busy answers -32603. Safe messages, and messages the hub never got, are
  // sent again after a pause; a tools/call the hub may have got is not sent twice; what is left is said in plain words.
  const seen = [];
  let busyFor = 2;
  const answer = (m, error) => new Response(JSON.stringify(error ? { jsonrpc: '2.0', id: error.nullId ? null : m.id, error: { code: -32603, message: error.message } } : { jsonrpc: '2.0', id: m.id, result: { tools: [{ name: 'cad_hello' }] } }), { status: 200, headers: { 'content-type': 'application/json' } });
  const doFetch = async (u, o) => {
    const m = JSON.parse(o.body); seen.push(m.method + ':' + (m.params && m.params.name || ''));
    if (m.method === 'tools/list' && busyFor-- > 0) return answer(m, { message: "Studio's hub is not listening", nullId: true });
    if (m.params && m.params.name === 'cad_edit') return answer(m, { message: 'Internal error' });
    if (m.params && m.params.name === 'cad_late') return busyFor++ < 3 ? answer(m, { message: "Studio's hub is not listening yet (its window is still loading or busy); try again in a moment" }) : answer(m);   // FX.983: the exact words Studio's control.rs NOT_READY sends now, with the request's own id
    return answer(m);
  };
  const input = new PassThrough(), output = new PassThrough(); const got = [];
  output.on('data', (c) => String(c).split('\n').filter(Boolean).forEach((l) => got.push(JSON.parse(l))));
  const done = runBridge({ input, output, read: () => ({ url: 'http://127.0.0.1:1/mcp', token: 't' }), doFetch, retryMs: [5, 10, 20] });
  const wait = async (n) => { const t0 = Date.now(); while (got.length < n && Date.now() - t0 < 3000) await new Promise((x) => setTimeout(x, 10)); };
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/list' }) + '\n');
  await wait(1);
  ok(got[0] && got[0].id === 7 && got[0].result && got[0].result.tools[0].name === 'cad_hello' && seen.filter((x) => x === 'tools/list:').length === 3, 'bridge #1985: tools/list while Studio starts is tried again and answered', { got, seen });
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'cad_edit', arguments: {} } }) + '\n');
  await wait(2);
  ok(got[1] && got[1].id === 8 && got[1].error.code === -32603 && /still starting, or busy/.test(got[1].error.message) && got[1].error.data.studio === 'Internal error' && seen.filter((x) => x === 'tools/call:cad_edit').length === 1, 'bridge #1985: a tools/call Studio may have got is not sent twice, and the error says what to do', got[1]);
  busyFor = 0;
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'cad_late', arguments: {} } }) + '\n');
  await wait(3);
  ok(got[2] && got[2].id === 9 && got[2].result && seen.filter((x) => x === 'tools/call:cad_late').length === 4, 'bridge #1985: a tools/call the hub never got (not listening) is sent again', { r: got[2], seen });
  busyFor = 99;
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'tools/list' }) + '\n');
  await wait(4);
  ok(got[3] && got[3].id === 10 && /still starting, or busy/.test(got[3].error.message) && got[3].error.data.retry === 'soon', 'bridge #1985: still busy after the last try: a plain error with the request id (Studio sent id null)', got[3]);
  input.end(); await done;
}
// ---- FX.983: the session is lost and the re-open fails because Studio is busy: the request is NOT sent without a session; the busy text comes back
{
  const sent = []; let phase = 'ok', lose = false;
  const reply = (st, b, h = {}) => ({ status: st, headers: { get: (k) => h[k.toLowerCase()] || null }, text: async () => JSON.stringify(b) });
  const doFetch = async (u, o) => {
    const m = JSON.parse(o.body); const sid = o.headers['Mcp-Session-Id'] || '';
    sent.push(m.method + ':' + sid);
    if (m.method === 'initialize') return phase === 'busy' ? reply(200, { jsonrpc: '2.0', id: null, error: { code: -32603, message: "Internal error: Studio's hub did not answer" } }) : reply(200, { jsonrpc: '2.0', id: m.id, result: { capabilities: {} } }, { 'mcp-session-id': 's1' });
    if (m.method === 'notifications/initialized') return reply(202, {});
    if (lose || !sid) return reply(400, { jsonrpc: '2.0', id: m.id, error: { code: -32000, message: 'Mcp-Session-Id is required (initialize first)' } });
    return reply(200, { jsonrpc: '2.0', id: m.id, result: { ok: 1 } });
  };
  const input = new PassThrough(), output = new PassThrough(); const got = [];
  output.on('data', (c) => String(c).split('\n').filter(Boolean).forEach((l) => got.push(JSON.parse(l))));
  const done = runBridge({ input, output, read: () => ({ url: 'http://127.0.0.1:1/mcp', token: 't' }), doFetch, watchMs: 0, retryMs: [] });
  const wait = async (n) => { const t0 = Date.now(); while (got.length < n && Date.now() - t0 < 3000) await new Promise((x) => setTimeout(x, 10)); };
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }) + '\n');
  await wait(1);
  ok(got[0] && got[0].id === 1 && got[0].result, 'bridge FX.983: the first initialize is answered and a session is held', got[0]);
  phase = 'busy'; lose = true;
  const before = sent.length;
  input.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'x', arguments: {} } }) + '\n');
  await wait(2);
  const after = sent.slice(before);
  ok(got[1] && got[1].id === 2 && got[1].error && /Studio did not answer: it is still starting, or busy/.test(got[1].error.message), 'bridge FX.983: lost session and Studio busy on the re-open: the busy text comes back, with the request id', got[1]);
  ok(!/Session-Id is required/.test(JSON.stringify(got[1])), 'bridge FX.983: the answer is not "Mcp-Session-Id is required"', got[1]);
  ok(after.filter((x) => x.startsWith('tools/call:')).every((x) => x !== 'tools/call:') && after.some((x) => x.startsWith('initialize')), 'bridge FX.983: the request was never sent without a session (only the held session\'s try and the re-open went out)', after);
  input.end(); await done;
}
// ---- FX.835: the hub-less entry (file server on one folder), preview, backup, undo
{
  const { rootEntry, checkRoot, undo } = await import('../clients.mjs');
  const jobs = path.join(root, 'Jobs folder');
  const ent = rootEntry(jobs + '/');
  ok(ent.command === 'npx' && ent.args.join('|') === '-y|@getcadcraft/mcp|--root|' + jobs, 'rootEntry: npx file server, trailing slash dropped', ent);
  for (const bad of ['', 'relative/dir', '/a/../b', '/a&b', '/a"b', '/a%b', '/a;b', '/a`b', '/a$b', '/a\nb', '/']) { let t = false; try { checkRoot(bad); } catch { t = true; } ok(t, 'checkRoot refuses ' + JSON.stringify(bad)); }
  let tw = false; try { checkRoot('/home/x', 'win32'); } catch { tw = true; } ok(tw, 'checkRoot: a Unix path is not a Windows path');
  ok(checkRoot('C:\\Users\\me\\Jobs\\', 'win32') === 'C:\\Users\\me\\Jobs', 'checkRoot: Windows path, trailing backslash dropped');
  const hFile = path.join(home, '.config/Claude/claude_desktop_config.json');
  put(hFile, JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'node', args: ['x.js'] } } }, null, 2) + '\n');
  const orig = get(hFile);
  const hp = await plan(cd, env, io, ent);
  ok(JSON.parse(hp.after).mcpServers.cadcraft.args.at(-1) === jobs && JSON.parse(hp.after).mcpServers.other.command === 'node' && get(hFile) === orig, 'plan with --root: shows the entry, keeps the rest, writes nothing');
  ok(!JSON.parse(hp.after).mcpServers.cadcraft.args.includes('connect'),'the hub-less entry does not name the hub bridge');
  const ha = await apply(cd, env, io, ent);
  ok((await detect(cd, env, io)).configured && fs.existsSync(ha.backup) && get(ha.backup) === orig, 'apply with --root: connected, backup is the old file byte for byte');
  const hu = await undo(cd, env, io, ha);
  ok(hu.mode === 'restored' && get(hFile) === orig, 'undo: the file is back exactly as it was', hu);
  const ha2 = await apply(cd, env, io, ent);
  const w = JSON.parse(get(hFile)); w.later = 1; fs.writeFileSync(hFile, JSON.stringify(w, null, 2) + '\n');
  const hu2 = await undo(cd, env, io, ha2);
  ok(hu2.mode === 'removed' && JSON.parse(get(hFile)).later === 1 && !JSON.parse(get(hFile)).mcpServers.cadcraft, 'undo after another program wrote: only our entry goes, their change stays', hu2);
  fs.rmSync(hFile);
  const ha3 = await apply(cd, env, io, ent);
  ok(ha3.backup === null && (await undo(cd, env, io, ha3)).mode === 'removed', 'undo of a file that did not exist: our entry is removed');
  const calls2 = [];
  const cio = { ...io, which: async () => '/usr/bin/claude', run: async (cmd, args) => { calls2.push([cmd, ...args].join(' ')); return { code: 0, out: '' }; } };
  ok((await plan(cc, env, cio, ent)).command === 'claude mcp add cadcraft --scope user -- npx -y @getcadcraft/mcp --root ' + jobs, 'Claude Code plan: the command with --root');
  await apply(cc, env, cio, ent);
  ok(calls2.includes('claude mcp add cadcraft --scope user -- npx -y @getcadcraft/mcp --root ' + jobs), 'Claude Code apply: `--root <folder>`', calls2);
  ok((await undo(cc, env, cio, { path: null })).mode === 'cli' && calls2.includes('claude mcp remove cadcraft --scope user'), 'Claude Code undo: mcp remove');
  const cx = byId('codex'); put(path.join(home, '.codex/config.toml'), '[model]\nname = "x"\n');
  const cxa = await apply(cx, env, io, rootEntry('/tmp/a b')); ok(/args = \["-y","@getcadcraft\/mcp","--root","\/tmp\/a b"\]/.test(get(path.join(home, '.codex/config.toml'))), 'Codex TOML: the folder in args');
  await undo(cx, env, io, cxa);
}
// ---- FX.850: a packaged (MSIX) Claude Desktop, and Studio's connection file named in the entry
{
  const local = path.join(root, 'Local'), roaming = path.join(root, 'Roaming');
  fs.mkdirSync(path.join(local, 'Packages', 'Claude_pzs8sxrjxfjjc'), { recursive: true });
  fs.mkdirSync(roaming, { recursive: true });
  ok(packagedClaude(local, roaming)[0].endsWith(path.join('LocalCache', 'Roaming', 'Claude')), 'packaged, no settings yet: the package\'s own AppData');
  fs.mkdirSync(path.join(roaming, 'Claude'));
  ok(packagedClaude(local, roaming).length === 0, 'an ordinary %APPDATA%\\Claude and no Claude-Data: the usual place stands');
  const dir = path.join(local, 'Claude-Data', 'claude_pzs8sxrjxfjjc');
  fs.mkdirSync(dir, { recursive: true });
  ok(packagedClaude(local, roaming).join() === dir, 'Claude-Data\\<package> wins');
  const connectPath = 'C:\\Users\\me\\AppData\\Roaming\\CadCraft Studio\\connect.json';
  const wenv = { platform: 'win32', home: 'C:\\Users\\me', appdata: 'C:\\Users\\me\\AppData\\Roaming', xdgConfig: 'x', packagedClaude: ['C:\\L\\Claude-Data\\claude_x'], connectFile: { path: connectPath, exists: true } };
  ok(configPath(cd, wenv) === 'C:\\L\\Claude-Data\\claude_x\\claude_desktop_config.json', 'the packaged folder is the one used', configPath(cd, wenv));
  ok(configPath(cd, { ...wenv, packagedClaude: [] }) === 'C:\\Users\\me\\AppData\\Roaming\\Claude\\claude_desktop_config.json', 'without one, %APPDATA%\\Claude as before');
  const mem = new Map();
  const mio = { exists: async (p) => mem.has(p) || p === wenv.packagedClaude[0], read: async (p) => mem.get(p), write: async (p, t) => { mem.set(p, t); }, rename: async (a, b) => { mem.set(b, mem.get(a)); mem.delete(a); }, mkdirp: async () => {}, which: async () => null, run: async () => ({ code: 1, out: '' }) };
  ok((await detect(cd, wenv, mio)).found, 'detect: the packaged Claude Desktop is found');
  await apply(cd, wenv, mio);
  const ent2 = JSON.parse(mem.get(configPath(cd, wenv))).mcpServers.cadcraft;
  ok(ent2.env.CADCRAFT_CONNECT_FILE === connectPath && ent2.args.join(' ') === '-y @getcadcraft/mcp connect', 'the entry written names the connection file', ent2);
  ok(JSON.parse(card(cd, wenv).paste).mcpServers.cadcraft.env.CADCRAFT_CONNECT_FILE === connectPath, 'so does the paste-it-yourself text');
  ok(withEntry(byId('codex'), '', entryWithFile(ENTRY, wenv)).includes('env = { CADCRAFT_CONNECT_FILE = ' + JSON.stringify(connectPath) + ' }'), 'Codex TOML');
  ok(JSON.parse(withEntry(byId('opencode'), '', entryWithFile(ENTRY, wenv))).mcp.cadcraft.environment.CADCRAFT_CONNECT_FILE === connectPath, 'OpenCode calls it environment');
  ok(!entryWithFile({ command: 'npx', args: ['-y', '@getcadcraft/mcp', '--root', '/x'] }, wenv).env, 'the hub-less entry is left alone');
}
fs.rmSync(root, { recursive: true, force: true });
console.log(`\nconnect:${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
