#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * build-desktop.mjs — assemble a writable desktop build of CivilCraft from a source checkout
 * and the installed CadCraft Studio package.
 *
 * The result is a portable Studio tree (<build>/bin/cadcraft-studio + <build>/lib/CadCraft Studio)
 * whose apps/civilcraft is rebuilt from <checkout>/app on every run. Studio is the native desktop
 * shell (GTK/WebKitGTK window, native file dialogs, engines, add-ons, MCP bridge), so the app runs
 * as a desktop program rather than in a browser. No root privileges and no PHP are required.
 *
 * Usage: node scripts/build-desktop.mjs
 * Environment:
 *   CIVILCRAFT_DIR       source checkout (default: <workspace>/civilcraft)
 *   CIVILCRAFT_BUILD_DIR output folder  (default: ~/.local/share/civilcraft-desktop-debug)
 *   STUDIO_BIN           installed Studio executable (default: /usr/bin/cadcraft-studio)
 *   STUDIO_LIB           installed Studio resources  (default: /usr/lib/CadCraft Studio)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const CHECKOUT = path.resolve(process.env.CIVILCRAFT_DIR || path.join(ROOT, 'civilcraft'));
const BUILD = path.resolve(process.env.CIVILCRAFT_BUILD_DIR || path.join(os.homedir(), '.local/share/civilcraft-desktop-debug'));
const STUDIO_BIN = process.env.STUDIO_BIN || '/usr/bin/cadcraft-studio';
const STUDIO_LIB = path.resolve(process.env.STUDIO_LIB || '/usr/lib/CadCraft Studio');
const STUDIO_APP = path.join(STUDIO_LIB, 'app');
const SRC = path.join(CHECKOUT, 'app');

const die = (m) => { console.error('build-desktop: ' + m); process.exit(1); };
const rel = (p, base) => path.relative(base, p).split(path.sep).join('/');

for (const f of [STUDIO_BIN, path.join(STUDIO_APP, 'index.html'), path.join(STUDIO_APP, 'apps/civilcraft/index.html'), path.join(SRC, 'manifest.json'), path.join(SRC, 'civilcraft.js')]) {
  if (!fs.existsSync(f)) die(`required file is missing: ${f}`);
}

// The desktop page served by Studio fixes the build-relative path of CivilCraft's modules.
const desktopIndex = fs.readFileSync(path.join(STUDIO_APP, 'apps/civilcraft/index.html'), 'latin1');
const versionMatch = desktopIndex.match(/\.\/assets\/apps\/civilcraft\/([A-Za-z0-9._-]+)\/civilcraft\.js/);
if (!versionMatch) die('cannot find the CivilCraft build path in Studio\'s desktop page');
const version = versionMatch[1];
const installedApp = path.join(STUDIO_APP, 'apps/civilcraft');
const installedBuild = path.join(installedApp, 'assets/apps/civilcraft', version);

// Pinned library versions from the desktop page, used to resolve /assets/vendor/<lib>/current/.
const pins = {};
const pinsMatch = desktopIndex.match(/<script[^>]*id="cc-vendor-pins"[^>]*>(.*?)<\/script>/s);
if (pinsMatch) Object.assign(pins, JSON.parse(pinsMatch[1]));

/** Symlink an installed file or folder into the writable build tree (zero extra disk). */
function link(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.symlinkSync(from, to, fs.statSync(from).isDirectory() ? 'dir' : 'file');
}

/** Copy a tree from src to dst, skipping paths according to skip(absoluteSourcePath, relativePath). */
function copyTree(from, to, skip = null) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from).sort()) {
    if (name === '.DS_Store' || name.endsWith('.tmp') || name.includes('.tmp-')) continue;
    const a = path.join(from, name);
    const r = rel(a, from);
    if (skip && skip(a, r)) continue;
    const b = path.join(to, name);
    if (fs.statSync(a).isDirectory()) copyTree(a, b, skip);
    else fs.copyFileSync(a, b);
  }
}

/** Link every entry of from into to, except the names in except. */
function linkContents(from, to, except = new Set()) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from).sort()) {
    if (except.has(name)) continue;
    link(path.join(from, name), path.join(to, name));
  }
}

// 1. Portable Studio shell: <build>/bin/cadcraft-studio + <build>/lib/CadCraft Studio.
fs.rmSync(BUILD, { recursive: true, force: true });
const binDir = path.join(BUILD, 'bin');
const libDir = path.join(BUILD, 'lib', 'CadCraft Studio');
fs.mkdirSync(binDir, { recursive: true });
fs.copyFileSync(STUDIO_BIN, path.join(binDir, 'cadcraft-studio'));
fs.chmodSync(path.join(binDir, 'cadcraft-studio'), 0o755);
fs.mkdirSync(libDir, { recursive: true });
linkContents(STUDIO_LIB, libDir, new Set(['app']));

const appDir = path.join(libDir, 'app');
fs.mkdirSync(appDir, { recursive: true });
linkContents(STUDIO_APP, appDir, new Set(['apps', 'assets', 'hub']));

// ТЗ-003 (T2): the hub's own host.js groups add-on tools for studio_capabilities; overlay the
// patched copy so hyphenated ids and unknown tool groups cannot crash the capabilities report.
{
  const installedHub = path.join(STUDIO_APP, 'hub');
  const outHub = path.join(appDir, 'hub');
  const patchedHost = path.join(SRC, 'host.js');
  fs.mkdirSync(outHub, { recursive: true });
  linkContents(installedHub, outHub, new Set(['host.js']));
  if (fs.existsSync(patchedHost)) fs.copyFileSync(patchedHost, path.join(outHub, 'host.js'));
  else link(path.join(installedHub, 'host.js'), path.join(outHub, 'host.js'));
}

// ТЗ-003: overlay the checkout's patched add-on shell modules into the writable build's shared assets.
// The desktop page loads ../../assets/js/app-addons.js and app-addons-account.js from the shell, not
// from the app build, so patched copies must be placed here for the buttons and tool hub to appear.
{
  const installedAssets = path.join(STUDIO_APP, 'assets');
  const installedAssetsJs = path.join(installedAssets, 'js');
  const outAssets = path.join(appDir, 'assets');
  const outAssetsJs = path.join(outAssets, 'js');
  const overrides = new Set(['app-addons.js', 'app-addons-account.js']);
  const checkoutJs = path.join(CHECKOUT, 'devshell', 'site', 'assets', 'js');
  fs.mkdirSync(outAssetsJs, { recursive: true });
  linkContents(installedAssets, outAssets, new Set(['js']));
  linkContents(installedAssetsJs, outAssetsJs, overrides);
  for (const name of overrides) {
    const src = path.join(checkoutJs, name);
    const dst = path.join(outAssetsJs, name);
    if (fs.existsSync(src)) fs.copyFileSync(src, dst);
    else link(path.join(installedAssetsJs, name), dst);
  }
}

const appsDir = path.join(appDir, 'apps');
fs.mkdirSync(appsDir, { recursive: true });
for (const name of fs.readdirSync(path.join(STUDIO_APP, 'apps')).sort()) {
  if (name === 'civilcraft') continue;
  link(path.join(STUDIO_APP, 'apps', name), path.join(appsDir, name));
}

// 2. Rebuilt CivilCraft desktop package: apps/civilcraft.
const civilDir = path.join(appsDir, 'civilcraft');
fs.mkdirSync(civilDir, { recursive: true });
linkContents(installedApp, civilDir, new Set(['assets', 'addons', 'help', 'lang']));

// 2a-extra. ТЗ-001: the desktop page is linked from the installed Studio package, so bring in this
// checkout's Edit surface menu buttons and English strings (no PHP is needed to render index.html).
{
  const outIndex = path.join(civilDir, 'index.html');
  let html = fs.readFileSync(path.join(installedApp, 'index.html'), 'utf8');
  html = html.replace('"apiVersion":"1.5"', '"apiVersion":"1.6"');   // ТЗ-003: add-on API 1.6 tool hub
  const langRe = /(<script type="application\/json" id="cc-lang">)(.*?)(<\/script>)/s;
  if (!langRe.test(html)) die('installed CivilCraft desktop page has no #cc-lang catalog');
  const srcEnFile = path.join(SRC, 'lang', 'en.json');
  if (fs.existsSync(srcEnFile)) {
    const extra = JSON.parse(fs.readFileSync(srcEnFile, 'utf8'));
    html = html.replace(langRe, (_, a, body, c) => {
      const cat = JSON.parse(body);
      cat.strings = { ...cat.strings, ...extra };
      return a + JSON.stringify(cat).replace(/<\//g, '<\\/') + c;
    });
  }
  const devIndex = path.join(CHECKOUT, 'devshell', 'index.html');
  if (fs.existsSync(devIndex) && !html.includes('data-cmd="sf-move"')) {
    const btns = fs.readFileSync(devIndex, 'utf8').match(/<button[^>]*data-cmd="sf-move"[\s\S]*?data-cmd="sf-elev"[\s\S]*?<\/button>/);
    const anchorAt = html.indexOf('data-cmd="sf-unedit"');
    if (btns && anchorAt >= 0) {
      const insertAt = html.lastIndexOf('<button', anchorAt);
      html = html.slice(0, insertAt) + btns[0] + '\n                                  ' + html.slice(insertAt);
    }
  }
  try { fs.unlinkSync(outIndex); } catch {}
  fs.writeFileSync(outIndex, html);
}

// 2a-extra2. ТЗ-001: 0.16 loads non-English locales from cached packs (IndexedDB/site), not from lang/*.json.
// Embed the new keys for every locale and overlay them onto #cc-lang after app-lang-boot.js applies a pack.
{
  const topo = {}, keyRe = /^(se\.(?:tool|hint)\.(?:move|elev)|tse\.)/;
  for (const f of fs.readdirSync(path.join(SRC, 'lang')).filter((n) => n.endsWith('.json'))) {
    const loc = f.slice(0, -5), d = JSON.parse(fs.readFileSync(path.join(SRC, 'lang', f), 'utf8'));
    const out = {};
    for (const [k, v] of Object.entries(d)) if (keyRe.test(k)) out[k] = v;
    topo[loc] = out;
  }
  const outIndex = path.join(civilDir, 'index.html');
  let html = fs.readFileSync(outIndex, 'utf8');
  const marker = '<script src="../../assets/js/app-lang-boot.js"></script>';
  if (!html.includes('id="cc-lang-topo"') && html.includes(marker)) {
    const blob = JSON.stringify(topo).replace(/<\//g, '<\\/');
    const overlay = `<script type="application/json" id="cc-lang-topo">${blob}</script>` +
      `<script>(function(){var topo=JSON.parse(document.getElementById('cc-lang-topo').textContent||'{}');` +
      `function apply(){var tag=document.getElementById('cc-lang');if(!tag)return;var cat=JSON.parse(tag.textContent||'{}');` +
      `var tr=topo[cat.locale]||topo.en||{};var dirty=false;` +
      `Object.keys(tr).forEach(function(k){if(cat.strings[k]!==tr[k]){cat.strings[k]=tr[k];dirty=true;}});` +
      `if(dirty){tag.textContent=JSON.stringify(cat).replace(/</g,'\\\\u003c').replace(/&/g,'\\\\u0026');` +
      `var mv=document.querySelector('[data-cmd=\\"sf-move\\"]'),ev=document.querySelector('[data-cmd=\\"sf-elev\\"]');` +
      `if(mv){mv.textContent=tr['tse.tb.move']||mv.textContent;mv.title=tr['tse.tb.move.title']||mv.title;}` +
      `if(ev){ev.textContent=tr['tse.tb.elev']||ev.textContent;ev.title=tr['tse.tb.elev.title']||ev.title;}}}` +
      `apply();new MutationObserver(apply).observe(document.getElementById('cc-lang'),{childList:true,subtree:true,characterData:true});})();</script>`;
    html = html.replace(marker, marker + '\n' + overlay);
    fs.writeFileSync(outIndex, html);
  }
}

// 2a. Bundled add-ons: Studio's full set, plus anything added in the checkout's app/addons/.
const addonsDir = path.join(civilDir, 'addons');
const srcAddons = path.join(SRC, 'addons');
const installedAddons = path.join(installedBuild, 'addons');
fs.mkdirSync(addonsDir, { recursive: true });
linkContents(installedAddons, addonsDir, fs.existsSync(srcAddons) ? new Set(['index.json', 'trust.js']) : new Set());
if (fs.existsSync(srcAddons)) {
  // A checkout with an empty addons/index.json keeps Studio's bundled list; a populated one wins.
  const srcIndex = path.join(srcAddons, 'index.json');
  const installedIndex = path.join(installedAddons, 'index.json');
  const mine = fs.existsSync(srcIndex) ? JSON.parse(fs.readFileSync(srcIndex, 'utf8')).addons || [] : [];
  const theirs = fs.existsSync(installedIndex) ? JSON.parse(fs.readFileSync(installedIndex, 'utf8')).addons || [] : [];
  // Keep Studio's bundled set and add the checkout's own add-ons (a checkout with a short index.json
  // must not hide the installed add-ons whose folders are linked above).
  fs.writeFileSync(path.join(addonsDir, 'index.json'), JSON.stringify({ addons: [...new Set([...theirs, ...mine])] }, null, 4) + '\n');
  const srcTrust = path.join(srcAddons, 'trust.js');
  if (fs.existsSync(srcTrust)) fs.copyFileSync(srcTrust, path.join(addonsDir, 'trust.js'));
  for (const name of fs.readdirSync(srcAddons).sort()) {
    if (name === 'index.json' || name === 'trust.js') continue;
    const from = path.join(srcAddons, name);
    let isDir = false;
    try { isDir = fs.statSync(from).isDirectory(); } catch { continue; }   // broken symlink
    if (!isDir) {
      // App-level add-on API modules (civilcraft-api.js) live beside the add-on folders here:
      // civil-addon-host.js imports ./addons/civilcraft-api.js relative to the build folder.
      if (name.endsWith('.js')) fs.copyFileSync(from, path.join(addonsDir, name));
      continue;
    }
    const target = path.join(addonsDir, name);
    if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
    copyTree(from, target);
  }
}

// 2b. Compiled help from Studio's edition (app/help/*.md needs PHP to compile; see BUILDING.md).
link(path.join(installedBuild, 'help'), path.join(civilDir, 'help'));

// 2c. Languages: Studio's locale index plus the checkout's English strings when edited.
const langDir = path.join(civilDir, 'lang');
const installedLang = path.join(installedBuild, 'lang');
linkContents(installedLang, langDir, new Set(['en.json', 'ru.json']));
for (const loc of ['en', 'ru']) {
  const src = path.join(SRC, 'lang', loc + '.json'), dst = path.join(langDir, loc + '.json');
  if (fs.existsSync(src)) fs.copyFileSync(src, dst);
  else link(path.join(installedLang, loc + '.json'), dst);
}

// 2d. Assets: shared workspaces and engines from Studio, the app build from the checkout.
const civilAssets = path.join(civilDir, 'assets');
fs.mkdirSync(civilAssets, { recursive: true });
for (const name of fs.readdirSync(path.join(installedApp, 'assets')).sort()) {
  if (name === 'apps') continue;
  link(path.join(installedApp, 'assets', name), path.join(civilAssets, name));
}
const appOut = path.join(civilAssets, 'apps', 'civilcraft', version);
fs.mkdirSync(path.dirname(appOut), { recursive: true });
fs.mkdirSync(appOut, { recursive: true });
// The desktop page's #cc-addons.build and CivilCraft's own add-on host both resolve add-ons under <version>/addons.
link(addonsDir, path.join(appOut, 'addons'));
copyTree(SRC, appOut, (_, r) => /^(ui|settings)\.inc$|\.md$|^test(\/|$)|^node_modules(\/|$)|^help(\/|$)|^addons(\/|$)|^lang(\/|$)/.test(r));

// 3. Edition path rewrites (the same transformations the desktop packer applies to a browser edition).
const mjs = {};
for (const p of walk(appOut)) {
  if (!p.endsWith('.mjs')) continue;
  const js = p.slice(0, -4) + '.js';
  if (fs.existsSync(js)) die(`cannot rename ${p}: ${js} already exists`);
  mjs[path.basename(p)] = path.basename(js);
}
const renameMjs = (t) => (Object.keys(mjs).length
  ? t.replace(/\b([A-Za-z0-9_.-]+)\.mjs\b/g, (m, b) => (mjs[b + '.mjs'] ? b + '.js' : m))
  : t);

for (const p of walk(appOut)) {
  if (!/\.(m?js|css|json|html)$/.test(p)) continue;
  const original = fs.readFileSync(p, 'latin1');
  let text = renameMjs(original);
  const r = rel(p, appOut);
  if (r === 'manifest.json') {
    // Same rewrites as devshell/edition.mjs: pin /current/ libraries, make paths relative, .mjs -> .js.
    // Studio's desktop page supplies its own import map pointing to ../../assets/vendor/<lib>/<version>/.
    text = text.replace(/\/assets\/vendor\/([a-z0-9._-]+)\/current\//g,
      (m, lib) => pins[lib] ? `/assets/vendor/${lib}/${pins[lib]}/` : m);
    text = text.split('"/assets/').join('"./assets/');
    text = text.replace(/\.mjs\b/g, '.js');
  }
  if (r === 'process/coolprop.js') {
    text = text.replace("new URL('../../../../' + VENDOR_PATH.slice('/assets/'.length)",
      "new URL('../../../../../../../assets/' + VENDOR_PATH.slice('/assets/'.length)");
  }
  if (r === 'process/env/rdkit.js') {
    text = text.replace("new URL('../../../../../' + VENDOR_PATH.slice('/assets/'.length)",
      "new URL('../../../../../../../../assets/' + VENDOR_PATH.slice('/assets/'.length)");
  }
  if (r === 'shell-mount.js') {
    text = text.replace("import('../../../js/skill-packs.js')", "import('../../../../../../assets/js/skill-packs.js')");
  }
  if (text !== original) fs.writeFileSync(p, text, 'latin1');
}
for (const p of walk(appOut)) if (p.endsWith('.mjs')) fs.renameSync(p, p.slice(0, -4) + '.js');

const count = walk(appOut).length;
console.log(`build-desktop: ${CHECKOUT} -> ${BUILD}`);
console.log(`build-desktop: CivilCraft ${version} desktop app (${count} files), Studio ${path.basename(STUDIO_LIB)}`);
console.log(`build-desktop: launch ${path.join(binDir, 'cadcraft-studio')} --app=civilcraft`);

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
