/* SPDX-License-Identifier: Apache-2.0 */
/**
 * origin.js — resolves the CivilCraft Scripts update origin from local installation config.
 *
 * No site URL is compiled into the plugin or the host: `install.sh` writes the origin it was
 * deployed with into <home>/.config/civilcraft-scripts-plugin/origin.json, and a debug build may
 * provide the same value via window.ccScriptsOrigin or localStorage. Only https origins are accepted.
 */

const g = typeof globalThis !== 'undefined' ? globalThis : {};
const trimSep = (s) => String(s || '').replace(/[\\/]+$/, '');
const validOrigin = (s) => {
  const v = String(s || '').trim().replace(/\/+$/, '');
  return /^https:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(v) ? v : '';
};
const lsGet = (k) => { try { return (g.localStorage && g.localStorage.getItem(k)) || ''; } catch { return ''; } };
const bridge = () => g.cadcraftDesktop || (typeof window !== 'undefined' && window.cadcraftDesktop) || null;

async function homeDir() {
  const b = bridge();
  if (!b) return '';
  if (typeof b.homeDir === 'function') {
    try { const h = await b.homeDir(); if (typeof h === 'string' && h.trim()) return trimSep(h.trim()); }
    catch { /* optional */ }
  }
  if (b.env && (b.env.HOME || b.env.USERPROFILE)) return trimSep(b.env.HOME || b.env.USERPROFILE);
  const ptr = (typeof b.localAddonsDir === 'string' && b.localAddonsDir) ||
    (typeof g.ccLocalAddonsDir === 'string' && g.ccLocalAddonsDir) || lsGet('cc.addons.dir');
  if (ptr) {
    const m = String(ptr).match(/^(.+?)[\\/](?:\.config[\\/])?civilcraft[\\/]addons$/i);
    if (m) return trimSep(m[1]);
  }
  return '';
}

export async function resolveUpdateOrigin() {
  const direct = validOrigin(g.ccScriptsOrigin || lsGet('cc.scripts.origin'));
  if (direct) return direct;
  const b = bridge();
  const home = await homeDir();
  if (!b || !home || typeof b.readFile !== 'function') return '';
  const sep = home.includes('\\') ? '\\' : '/';
  const cfg = trimSep(home) + sep + '.config' + sep + 'civilcraft-scripts-plugin' + sep + 'origin.json';
  try {
    const bytes = await b.readFile(cfg);
    if (!bytes) return '';
    const text = bytes instanceof Uint8Array ? new TextDecoder().decode(bytes) : String(bytes);
    const data = JSON.parse(text);
    return validOrigin(data && (data.origin || data.site || data.url));
  } catch { return ''; }
}

export function feedUrlFor(origin) {
  const base = validOrigin(origin);
  return base ? base + '/latest.json' : '';
}
