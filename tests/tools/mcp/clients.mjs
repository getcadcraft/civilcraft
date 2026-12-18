/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer and set-up messages. */
/**
 * clients.mjs — the AI apps CadCraft can be connected to, and how (docs/AI-CONNECT-SPEC.md § 5, § 6.1). Data + pure functions;
 * the file system is passed in (`io`), so the same code runs in `cadcraft-mcp setup` (Node), in Studio's Connect your AI (its web
 * view, with `io` backed by Studio's native file commands, which only touch the paths listed here) and in the tests (a fake home).
 *
 *   CLIENTS                              [{id, name, kind, detect(env), config(env) → path|null, format, entry(entry), ...}]
 *   ENTRY                                the one `cadcraft` entry every client gets: the stdio bridge, no secret in it
 *   detect(client, env, io)              → { found: bool, why, path, configured: bool, otherEntry: bool }
 *   plan(client, env, io, entry?)        → { path, before, after, text(diff), backup } — what would be written, nothing written
 *   apply(client, env, io, entry?)       → { path, backup }   (backs up, writes atomically, reads back)
 *   remove(client, env, io)              → { path, removed: bool }
 *   card(client, env)                    → { title, steps[], paste, test } the copy-paste set-up card
 *   TEST_PROMPT
 *
 * env = { platform: 'win32'|'darwin'|'linux', home, appdata, xdgConfig, path: [dirs on PATH], now,
 *         packagedClaude?: [folders], connectFile?: {path, exists} }.
 * FX.850: `packagedClaude` = the settings folders of a packaged (MSIX) Claude Desktop that are on this computer (best first); the first
 * one is used instead of %APPDATA%\Claude. `connectFile.path` = where Studio writes its connection file; it goes into the entry as
 * CADCRAFT_CONNECT_FILE, so a program that sees another AppData still finds it.
 * io  = { exists(p), read(p) → text, write(p, text), rename(p, q), mkdirp(dir), which(cmd) → path|null, run(cmd, args) → {code, out} }.
 * A client's config file is changed only by adding, replacing or deleting the single `cadcraft` entry; everything else in the
 * file is kept as it was (JSON is parsed and written back with the same indentation; TOML is edited as text, one table).
 */

export const SERVER_NAME = 'cadcraft';
export const ENTRY = { command: 'npx', args: ['-y', '@getcadcraft/mcp', 'connect'] };
export const TEST_PROMPT = 'Use the CadCraft tools: list the apps you can reach, then open the sample drawing in my CadCraft folder and tell me how many objects it has, by layer.';

/**
 * The hub-less entry (FX.835, SuperCad Studio: one app, no hub window): the file server on one folder, `npx -y @getcadcraft/mcp --root <folder>`.
 * No bridge to a hub, no secret. The folder is checked first (checkRoot) because on Windows it reaches a command line.
 */
export const ROOT_TEST_PROMPT = 'List the files in the CadCraft folder you can reach, then open one takeoff or one marked-up PDF and tell me what is in it.';
const ROOT_BAD = /[\u0000-\u001f\u007f&|<>^%"!;`$]/;
export function checkRoot(folder, platform = 'linux') {
  const p = String(folder == null ? '' : folder).trim().replace(platform === 'win32' ? /\\+$/ : /\/+$/, '');
  if (!p) throw new Error('Choose a folder first.');
  if (p.length > 400) throw new Error('The folder path is too long.');
  if (ROOT_BAD.test(p)) throw new Error('The folder path has a character that cannot be used here (& | < > ^ % " ! ; ` $ or a control character). Pick a folder whose path does not have one.');
  const abs = platform === 'win32' ? /^([A-Za-z]:\\|\\\\)[^\\]/.test(p) : p.startsWith('/') && p.length > 1;
  if (!abs) throw new Error('Give the full path of the folder, starting from the drive or the root.');
  if (p.split(/[\\/]/).includes('..')) throw new Error('The folder path may not contain "..".');
  return p;
}
export const rootEntry = (folder, platform = 'linux') => ({ command: 'npx', args: ['-y', '@getcadcraft/mcp', '--root', checkRoot(folder, platform)] });

/** Other products also register a server called "cadcraft" (studio#8): an entry is ours only when it starts our bridge or names Studio's local address. */
const OURS = /@getcadcraft\/mcp(?![\w-])|\bcadcraft-mcp\b|tools[\\/]+mcp[\\/]+(bridge|server)\.mjs|(127\.0\.0\.1|localhost):476(1[5-9]|2\d|3[0-4])\/mcp/;

const join = (env, ...p) => p.join(env.platform === 'win32' ? '\\' : '/');

/** The AI apps. `unverified: true` = the path comes from third-party guides and the real-client matrix has not seen it (spec § 8). */
export const CLIENTS = [
  { id: 'claude-desktop', name: 'Claude Desktop', kind: 'chat', format: 'json', key: 'mcpServers', unverified: false,
    dirs: { win32: '{appdata}/Claude', darwin: '{home}/Library/Application Support/Claude', linux: '{xdgConfig}/Claude' },
    file: 'claude_desktop_config.json', restart: true, install: 'https://claude.ai/download' },
  { id: 'claude-code', skills: '{home}/.claude/skills', name: 'Claude Code', kind: 'cli', format: 'cli', cmd: 'claude', unverified: false,
    addArgs: (entry = ENTRY) => ['mcp', 'add', SERVER_NAME, '--scope', 'user', '--', entry.command, ...entry.args], removeArgs: () => ['mcp', 'remove', SERVER_NAME, '--scope', 'user'], listArgs: ['mcp', 'list'], install: 'https://claude.com/product/claude-code' },
  { id: 'cursor', skills: '{home}/.cursor/skills', name: 'Cursor', kind: 'editor', format: 'json', key: 'mcpServers', unverified: true,
    dirs: { win32: '{home}/.cursor', darwin: '{home}/.cursor', linux: '{home}/.cursor' }, file: 'mcp.json', install: 'https://cursor.com/downloads' },
  { id: 'windsurf', skills: '{home}/.codeium/windsurf/skills', name: 'Windsurf', kind: 'editor', format: 'json', key: 'mcpServers', unverified: true,
    dirs: { win32: '{home}/.codeium/windsurf', darwin: '{home}/.codeium/windsurf', linux: '{home}/.codeium/windsurf' }, file: 'mcp_config.json', install: 'https://windsurf.com' },
  { id: 'vscode', name: 'Visual Studio Code', kind: 'editor', format: 'json', key: 'servers', typed: true, unverified: true,
    dirs: { win32: '{appdata}/Code/User', darwin: '{home}/Library/Application Support/Code/User', linux: '{xdgConfig}/Code/User' },
    file: 'mcp.json', install: 'https://code.visualstudio.com' },
  { id: 'codex', skills: '{home}/.codex/skills', name: 'OpenAI Codex CLI', kind: 'cli', format: 'toml', unverified: true,
    dirs: { win32: '{home}/.codex', darwin: '{home}/.codex', linux: '{home}/.codex' }, file: 'config.toml', cmd: 'codex', install: 'https://github.com/openai/codex' },
  { id: 'antigravity', name: 'Google Antigravity', kind: 'editor', format: 'json', key: 'mcpServers', unverified: true,
    dirs: { win32: '{home}/.gemini/config', darwin: '{home}/.gemini/config', linux: '{home}/.gemini/config' }, file: 'mcp_config.json', cmd: 'antigravity', install: 'https://antigravity.google' },
  { id: 'gemini', skills: '{home}/.gemini/skills', name: 'Google Gemini CLI', kind: 'cli', format: 'json', key: 'mcpServers', unverified: true,
    dirs: { win32: '{home}/.gemini', darwin: '{home}/.gemini', linux: '{home}/.gemini' }, file: 'settings.json', cmd: 'gemini', install: 'https://github.com/google-gemini/gemini-cli' },
  // OpenCode (GH.20): its own shape, not mcpServers. Settings: ~/.config/opencode/opencode.json, or opencode.jsonc (comments allowed).
  // Written in the long-standing form mcp.<name> = {type:'local', command:[...], enabled:true}, which OpenCode 2 still reads; a file
  // that already uses OpenCode 2's mcp.servers.<name> gets the entry there. A file with comments is never rewritten (see withEntry).
  { id: 'opencode', skills: '{xdgConfig}/opencode/skills', name: 'OpenCode', kind: 'cli', format: 'json', shape: 'opencode', key: 'mcp', unverified: true,
    dirs: { win32: '{xdgConfig}/opencode', darwin: '{xdgConfig}/opencode', linux: '{xdgConfig}/opencode' }, file: 'opencode.json', alt: ['opencode.jsonc'], cmd: 'opencode', install: 'https://opencode.ai' },
  // MW.940: the apps below are written by `cadcraft-mcp setup` only (`terminalOnly`): Studio's native file list (connect.rs) does not
  // hold them until a Studio build adds them, so Studio's Connect your AI and the paste cards leave them out. `extra` = keys the
  // app wants beside command and args. All are unverified: not yet seen on a real install.
  { id: 'copilot', name: 'GitHub Copilot CLI', kind: 'cli', format: 'json', key: 'mcpServers', extra: { type: 'local', tools: ['*'] }, unverified: true, terminalOnly: true,
    dirs: { win32: '{home}/.copilot', darwin: '{home}/.copilot', linux: '{home}/.copilot' }, file: 'mcp-config.json', cmd: 'copilot', skills: '{home}/.copilot/skills', install: 'https://github.com/features/copilot/cli' },
  { id: 'cline', name: 'Cline', kind: 'editor', format: 'json', key: 'mcpServers', unverified: true, terminalOnly: true,
    dirs: { win32: '{appdata}/Code/User/globalStorage/saoudrizwan.claude-dev/settings', darwin: '{home}/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings', linux: '{xdgConfig}/Code/User/globalStorage/saoudrizwan.claude-dev/settings' },
    file: 'cline_mcp_settings.json', skills: '{home}/.cline/skills', install: 'https://cline.bot' },
  { id: 'goose', name: 'Goose', kind: 'cli', format: 'yaml', unverified: true, terminalOnly: true,
    dirs: { win32: '{appdata}/Block/goose/config', darwin: '{home}/.config/goose', linux: '{xdgConfig}/goose' }, file: 'config.yaml', cmd: 'goose', skills: '{home}/.config/goose/skills', install: 'https://github.com/block/goose' },
  { id: 'kiro', name: 'Kiro', kind: 'editor', format: 'json', key: 'mcpServers', unverified: true, terminalOnly: true,
    dirs: { win32: '{home}/.kiro/settings', darwin: '{home}/.kiro/settings', linux: '{home}/.kiro/settings' }, file: 'mcp.json', cmd: 'kiro', skills: '{home}/.kiro/skills', install: 'https://kiro.dev' },
  { id: 'qwen', name: 'Qwen Code', kind: 'cli', format: 'json', key: 'mcpServers', unverified: true, terminalOnly: true,
    dirs: { win32: '{home}/.qwen', darwin: '{home}/.qwen', linux: '{home}/.qwen' }, file: 'settings.json', cmd: 'qwen', skills: '{home}/.qwen/skills', install: 'https://github.com/QwenLM/qwen-code' },
  { id: 'droid', name: 'Factory Droid', kind: 'cli', format: 'json', key: 'mcpServers', typed: true, unverified: true, terminalOnly: true,
    dirs: { win32: '{home}/.factory', darwin: '{home}/.factory', linux: '{home}/.factory' }, file: 'mcp.json', cmd: 'droid', skills: '{home}/.factory/skills', install: 'https://factory.ai' },
];

/** The clients Studio's own Connect your AI can write (its native file list holds them); the rest are for `cadcraft-mcp setup`. */
export const STUDIO_CLIENTS = CLIENTS.filter((c) => !c.terminalOnly);

/** A path template ({home}, {appdata}, {xdgConfig}) on this OS: the folder separators of that OS. Studio's native side holds the same templates (a test compares them). */
export const resolveDir = (c, env) => {
  if (c.id === 'claude-desktop' && env.platform === 'win32' && env.packagedClaude && env.packagedClaude.length) return env.packagedClaude[0];
  const t = c.dirs && (c.dirs[env.platform] || c.dirs.linux);
  if (!t) return null;
  const p = t.replace(/\{(home|appdata|xdgConfig)\}/g, (m, k) => env[k]);
  return env.platform === 'win32' ? p.replace(/\//g, '\\') : p;
};

export const byId = (id) => CLIENTS.find((c) => c.id === id) || null;
export const configPath = (c, env) => (c.dirs ? join(env, resolveDir(c, env), c.file) : null);

/** FX.850: the bridge entry with Studio's connection file named in it, when Studio says where that is. Other entries are left alone. */
export const entryWithFile = (entry, env) => {
  const file = env && env.connectFile && env.connectFile.path;
  return file && entry.args.includes('connect') ? { ...entry, env: { ...(entry.env || {}), CADCRAFT_CONNECT_FILE: file } } : entry;
};

const entryFor = (c, entry, v2) => {
  if (c.shape !== 'opencode') return c.typed ? { type: 'stdio', ...entry } : { ...(c.extra || {}), ...entry };
  return { type: 'local', command: [entry.command, ...entry.args], ...(entry.env ? { environment: entry.env } : {}), ...(v2 ? {} : { enabled: true }) };
};

/** A settings file's text without // and /* comments and trailing commas (strings are left alone). Only for READING; never written back. */
export function stripJsonc(text) {
  let out = '', i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (ch === '"') { let j = i + 1; while (j < n && text[j] !== '"') j += text[j] === '\\' ? 2 : 1; out += text.slice(i, j + 1); i = j + 1; }
    else if (ch === '/' && text[i + 1] === '/') { while (i < n && text[i] !== '\n') i++; }
    else if (ch === '/' && text[i + 1] === '*') { const j = text.indexOf('*/', i + 2); i = j < 0 ? n : j + 2; out += ' '; }
    else { out += ch; i++; }
  }
  // trailing commas: a comma followed (after white space) by } or ], outside strings
  let res = '', inStr = false;
  for (let k = 0; k < out.length; k++) {
    const ch = out[k];
    if (inStr) { res += ch; if (ch === '\\') res += out[++k] || ''; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') { inStr = true; res += ch; continue; }
    if (ch === ',') { let m = k + 1; while (m < out.length && /\s/.test(out[m])) m++; if (out[m] === '}' || out[m] === ']') continue; }
    res += ch;
  }
  return res;
}
/** Parse a settings file that may carry comments (OpenCode allows .jsonc). */
const parseLoose = (text) => JSON.parse(stripJsonc(String(text).replace(/^\uFEFF/, '')));
const NOT_REWRITTEN = 'This settings file has comments or trailing commas, so CadCraft will not rewrite it (your comments would be lost). Add the entry by hand: the exact text is in the "Connect your AI" help topic and under "Or paste it yourself" in Studio.';
/** Text safe to rewrite as JSON: parse strictly; a file only the loose reader understands is refused, whatever its name. */
function parseStrictOrRefuse(text) {
  const t = String(text).replace(/^\uFEFF/, '');
  try { return JSON.parse(t); } catch (e) { try { parseLoose(t); } catch { throw e; } throw new Error(NOT_REWRITTEN); }
}
/** OpenCode 2 groups servers under mcp.servers; the older form has them straight under mcp. */
const isV2 = (m) => !!m && typeof m === 'object' && m.servers && typeof m.servers === 'object' && !Array.isArray(m.servers) && !('type' in m.servers) && !('command' in m.servers);
/** The settings file to use: the .json one, else an existing alternative (opencode.jsonc), else the .json one to be made. */
const fileFor = async (c, env, io) => {
  const file = configPath(c, env);
  if (!c.alt || (await io.exists(file))) return file;
  for (const a of c.alt) { const f = join(env, resolveDir(c, env), a); if (await io.exists(f)) return f; }
  return file;
};
/**
 * Goose keeps its servers as a block mapping under `extensions:` in YAML. Like the TOML tables, only our own block is edited as
 * text; every other line stays as it was. Anything the reader cannot be sure of (tabs, a one-line `extensions: {…}`) is refused.
 */
function yamlParts(text) {
  const lines = String(text).split('\n');
  const at = lines.findIndex((l) => /^extensions[ \t]*:/.test(l));
  if (at < 0) return { lines, at, mine: null, indent: 2 };
  const inline = lines[at].replace(/^extensions[ \t]*:/, '').replace(/(^|[ \t])#.*$/, '').trim();
  if (inline && inline !== '{}') throw new Error(YAML_REFUSED);
  let indent = 0, end = lines.length, mine = null;
  for (let i = at + 1; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim() || /^\s*#/.test(l)) continue;
    const n = l.length - l.trimStart().length;
    if (/^ *\t/.test(l)) throw new Error(YAML_REFUSED);
    if (n === 0) { end = i; break; }
    if (!indent) indent = n;
    if (n === indent && new RegExp('^ +(["\']?)' + SERVER_NAME + '\\1[ \\t]*:').test(l)) {
      let j = i + 1, last = i;
      for (; j < lines.length; j++) { const m = lines[j]; if (!m.trim()) continue; if (m.length - m.trimStart().length <= indent) break; last = j; }
      mine = { from: i, to: last + 1 };
    }
  }
  if (inline === '{}' && indent) throw new Error(YAML_REFUSED);
  return { lines, at, mine, indent: indent || 2, end };
}
const YAML_REFUSED = 'CadCraft cannot safely rewrite this YAML settings file (tabs, or "extensions" written on one line). Add the entry by hand.';
function yamlBlock(entry, indent) {
  const p = ' '.repeat(indent), q = ' '.repeat(indent * 2);
  return [p + SERVER_NAME + ':', q + 'name: CadCraft', q + 'type: stdio', q + 'enabled: true', q + 'cmd: ' + JSON.stringify(entry.command), q + 'args: ' + JSON.stringify(entry.args), q + 'timeout: 300', ...(entry.env ? [q + 'envs: ' + JSON.stringify(entry.env)] : [])];
}
function yamlWith(text, entry) {
  const y = yamlParts(text), block = yamlBlock(entry, y.indent);
  if (y.at < 0) return (text && !text.endsWith('\n') ? text + '\n' : text) + 'extensions:\n' + block.join('\n') + '\n';
  const lines = y.lines.slice();
  if (y.mine) lines.splice(y.mine.from, y.mine.to - y.mine.from, ...block);
  else { lines[y.at] = lines[y.at].replace(/^(extensions[ \t]*:)[ \t]*\{\}/, '$1'); lines.splice(y.at + 1, 0, ...block); }
  const out = lines.join('\n');
  return out.endsWith('\n') ? out : out + '\n';
}
function yamlWithout(text) {
  const y = yamlParts(text);
  if (!y.mine) return text;
  y.lines.splice(y.mine.from, y.mine.to - y.mine.from);
  return y.lines.join('\n');
}
/** The text of our own table (TOML) or block (YAML), or null. */
function ownText(c, text) {
  if (c.format === 'yaml') { const y = yamlParts(text); return y.mine ? y.lines.slice(y.mine.from, y.mine.to).join('\n') : null; }
  const m = new RegExp('^\\[mcp_servers\\.' + SERVER_NAME + '\\][\\s\\S]*?(?=^\\[|(?![\\s\\S]))', 'm').exec(text);
  return m ? m[0] : null;
}
const AS_TEXT = (c) => c.format === 'toml' || c.format === 'yaml';

/** The `cadcraft` entry object in a settings file text (null when none). */
export function entryIn(c, text) {
  if (AS_TEXT(c) || !String(text).trim()) return null;
  const j = c.shape === 'opencode' ? parseLoose(text) : JSON.parse(text);
  if (c.shape === 'opencode') { const m = j && j[c.key]; return (isV2(m) ? m.servers[SERVER_NAME] : m && m[SERVER_NAME]) || null; }
  return (j && j[c.key] && j[c.key][SERVER_NAME]) || null;
}
const indentOf = (text) => { const m = /\n([ \t]+)"/.exec(text); return m ? m[1] : '  '; };

/** Is the app on this computer, and is CadCraft already in its settings? */
export async function detect(c, env, io) {
  if (c.format === 'cli' && !c.dirs) {
    const p = await io.which(c.cmd);
    if (!p) return { found: false, why: c.name + ' was not found on this computer.', path: null, configured: false };
    let line = null;
    try { const r = await io.run(c.cmd, c.listArgs); if (r.code === 0) line = new RegExp('(?:^|\\s)' + SERVER_NAME + '[:\\s].*$', 'm').exec(r.out); } catch { /* old version */ }
    const configured = !!line && OURS.test(line[0]);
    return { found: true, why: 'Found at ' + p + '.', path: p, configured, otherEntry: !!line && !configured };
  }
  const file = await fileFor(c, env, io), dir = resolveDir(c, env);
  const hasFile = await io.exists(file);
  const hasDir = hasFile || await io.exists(dir);
  const hasCmd = c.cmd ? !!(await io.which(c.cmd)) : false;
  if (!hasDir && !hasCmd) return { found: false, why: c.name + ' was not found on this computer.', path: file, configured: false };
  let kind = null;
  if (hasFile) { try { kind = entryKind(c, await io.read(file)); } catch { /* unreadable: treated as not configured */ } }
  return { found: true, why: hasFile ? 'Its settings file is ' + file + '.' : 'Its settings folder exists; the file will be made.', path: file, configured: kind === 'ours', otherEntry: kind === 'other' };
}

/** The "cadcraft" entry in a settings file: null (none), 'ours' or 'other' (another product's). Throws on a file that is not valid. */
function entryKind(c, text) {
  let entry = null;
  if (AS_TEXT(c)) {
    entry = ownText(c, text);
  } else if (text.trim()) {
    const e = entryIn(c, text);
    entry = e ? JSON.stringify(e) : null;
  }
  return entry === null ? null : OURS.test(entry) ? 'ours' : 'other';
}
const has = (c, text) => entryKind(c, text) === 'ours';

/** The new text of the settings file with CadCraft added or replaced. Throws when the file is not valid (nothing is guessed). */
export function withEntry(c, text, entry = ENTRY) {
  if (c.format === 'yaml') return yamlWith(text || '', entry);
  if (c.format === 'toml') {
    const env = entry.env ? 'env = { ' + Object.entries(entry.env).map(([k, v]) => k + ' = ' + JSON.stringify(v)).join(', ') + ' }\n' : '';
    const block = '[mcp_servers.' + SERVER_NAME + ']\ncommand = ' + JSON.stringify(entry.command) + '\nargs = ' + JSON.stringify(entry.args) + '\n' + env;
    const re = new RegExp('^\\[mcp_servers\\.' + SERVER_NAME + '\\][\\s\\S]*?(?=^\\[|(?![\\s\\S]))', 'm');
    if (re.test(text)) return text.replace(re, (old) => {
      // blank lines and comments after our keys belong to what follows: they stay as they were
      const lines = old.split('\n');
      let n = lines.length;
      while (n > 1 && /^\s*(#.*)?$/.test(lines[n - 1])) n--;
      const tail = lines.slice(n).join('\n');
      return block + (n < lines.length ? tail : '');
    });
    return (text && !text.endsWith('\n') ? text + '\n' : text) + (text.trim() ? '\n' : '') + block;
  }
  const ind = indentOf(text || '');
  const j = text.trim() ? (c.shape === 'opencode' ? parseStrictOrRefuse(text) : JSON.parse(text)) : {};
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('The settings file is not a JSON object.');
  if (j[c.key] !== undefined && (typeof j[c.key] !== 'object' || Array.isArray(j[c.key]))) throw new Error('"' + c.key + '" in the settings file is not an object.');
  if (c.shape === 'opencode' && isV2(j[c.key])) j[c.key] = { ...j[c.key], servers: { ...j[c.key].servers, [SERVER_NAME]: entryFor(c, entry, true) } };
  else j[c.key] = { ...(j[c.key] || {}), [SERVER_NAME]: entryFor(c, entry) };
  return JSON.stringify(j, null, ind) + '\n';
}

export function withoutEntry(c, text) {
  if (c.format === 'yaml') return yamlWithout(text);
  if (c.format === 'toml') {
    const re = new RegExp('\\n?^\\[mcp_servers\\.' + SERVER_NAME + '\\][\\s\\S]*?(?=^\\[|(?![\\s\\S]))', 'm');
    return text.replace(re, '').replace(/\n{3,}/g, '\n\n');
  }
  const j = c.shape === 'opencode' ? parseStrictOrRefuse(text) : JSON.parse(text);
  const holder = c.shape === 'opencode' && j && isV2(j[c.key]) ? j[c.key].servers : j && j[c.key];
  if (holder && holder[SERVER_NAME]) delete holder[SERVER_NAME];
  return JSON.stringify(j, null, indentOf(text)) + '\n';
}

const stamp = (env) => { const d = new Date(env.now ? env.now() : Date.now()); const p = (n) => String(n).padStart(2, '0'); return d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()) + p(d.getUTCHours()) + p(d.getUTCMinutes()); };

/** What connecting would write. Nothing is written. */
export async function plan(c, env, io, entry = ENTRY) {
  if (c.format === 'cli' && !c.dirs) return { path: null, command: [c.cmd, ...c.addArgs(entry)].join(' '), cli: true };
  const file = await fileFor(c, env, io);
  const before = (await io.exists(file)) ? await io.read(file) : '';
  const after = withEntry(c, before, entryWithFile(entry, env));
  let kind = null;
  try { kind = entryKind(c, before); } catch { /* withEntry has already accepted the file */ }
  return { path: file, before, after, backup: before ? file + '.cadcraft-backup-' + stamp(env) : null, replaces: kind !== null, otherEntry: kind === 'other' };
}

/** Back the file up, write the entry atomically, read it back. */
export async function apply(c, env, io, entry = ENTRY) {
  if (c.format === 'cli' && !c.dirs) {
    const r = await io.run(c.cmd, c.addArgs(entry));
    if (r.code !== 0) throw new Error(c.name + ' did not take the setting: ' + String(r.out).trim().slice(0, 300));
    return { path: null, backup: null, command: [c.cmd, ...c.addArgs(entry)].join(' ') };
  }
  const p = await plan(c, env, io, entry);
  await io.mkdirp(resolveDir(c, env));
  if (p.backup) await io.write(p.backup, p.before);
  const tmp = p.path + '.cadcraft-tmp';
  await io.write(tmp, p.after);
  await io.rename(tmp, p.path);
  if (!has(c, await io.read(p.path))) throw new Error('The settings were written but CadCraft is not in them when read back: ' + p.path);
  return { path: p.path, backup: p.backup, after: p.after, replaced: p.replaces };
}

/**
 * Take back what apply() just did. File still exactly as apply wrote it and a backup exists: the backup is put back (the file as it was).
 * No backup (the file did not exist): our entry is taken out. File changed since (another program wrote to it): only our entry is taken out,
 * so nothing that program wrote is lost; the earlier file stays in the backup. → { mode: 'restored' | 'removed' | 'cli' | 'nothing', path, backup }
 */
export async function undo(c, env, io, applied) {
  if (c.format === 'cli' && !c.dirs) { const r = await remove(c, env, io); return { mode: r.removed ? 'cli' : 'nothing', path: null, backup: null }; }
  const file = applied.path;
  if (applied.backup && (await io.exists(file)) && (await io.read(file)) === applied.after && (await io.exists(applied.backup))) {
    const text = await io.read(applied.backup);
    const tmp = file + '.cadcraft-tmp';
    await io.write(tmp, text);
    await io.rename(tmp, file);
    return { mode: 'restored', path: file, backup: applied.backup };
  }
  const r = await remove(c, env, io);
  return { mode: r.removed ? 'removed' : 'nothing', path: file, backup: r.backup || applied.backup || null };
}

export async function remove(c, env, io) {
  if (c.format === 'cli' && !c.dirs) { const r = await io.run(c.cmd, c.removeArgs()); return { path: null, removed: r.code === 0 }; }
  const file = await fileFor(c, env, io);
  if (!(await io.exists(file))) return { path: file, removed: false };
  const before = await io.read(file);
  if (!has(c, before)) return { path: file, removed: false };
  const after = withoutEntry(c, before);   // before anything is written: a file that is refused leaves no backup behind
  const backup = file + '.cadcraft-backup-' + stamp(env);
  await io.write(backup, before);
  const tmp = file + '.cadcraft-tmp';
  await io.write(tmp, after);
  await io.rename(tmp, file);
  return { path: file, removed: true, backup };
}

/** The copy-paste card for a client: what to paste, where, how to check, how to undo (generated, so it cannot drift). */
export function card(c, env = { platform: 'linux', home: '~', appdata: '%APPDATA%', xdgConfig: '~/.config' }) {
  const file = c.dirs ? configPath(c, env) : null;
  const snippet = c.format === 'cli' && !c.dirs ? [c.cmd, ...c.addArgs()].join(' ') : withEntry(c, '', entryWithFile(ENTRY, env));
  const steps = c.format === 'cli' && !c.dirs
    ? ['Open a terminal.', 'Run the command below.', 'Start ' + c.name + ' and ask it the test prompt.']
    : ['Open ' + file + ' (it is made if it does not exist; keep anything already in it' + (c.alt ? '; if you use ' + c.alt.join(' or ') + ' instead, open that one' : '') + ').', 'Add the CadCraft entry below (inside "' + (c.key || (c.format === 'yaml' ? 'extensions' : 'mcp_servers')) + '" if the file has one).', c.restart ? 'Restart ' + c.name + ' completely, then ask it the test prompt.' : 'Start ' + c.name + ' and ask it the test prompt.'];
  return { id: c.id, title: 'Connect ' + c.name, steps, paste: snippet, file, test: TEST_PROMPT, undo: c.format === 'cli' && !c.dirs ? [c.cmd, ...c.removeArgs()].join(' ') : 'Delete the "' + SERVER_NAME + '" entry from ' + file + '.', install: c.install, note: 'CadCraft Studio must be open. Nothing in this entry is a password: Studio keeps the connection secret in a file only you can read.' };
}
