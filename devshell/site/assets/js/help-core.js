/* SPDX-License-Identifier: Apache-2.0 */
/*
 * help-core.js — the reader-dependent parts of compiled help (core/classes/Help.php), shared by
 * the in-app panel (help-panel.js) and the site's topic pages (help-page.js).
 *
 * A reader context is {os, browser, shell, net, input}. Variant blocks (.hv) and picks (.hpv)
 * carry data-v="os:mac,windows;browser:safari": every dimension named must match (any listed
 * token within it). Keys (.hk) carry both renderings; the root's data-os picks one in CSS.
 */

export const DIMENSIONS = ['os', 'browser', 'shell', 'net', 'input'];

export function detect() {
  const nav = navigator;
  const uaData = nav.userAgentData;
  const plat = ((uaData && uaData.platform) || nav.platform || '').toLowerCase();
  const ua = nav.userAgent || '';
  let os = 'windows';
  if (/mac|iphone|ipad|ipod/.test(plat) || /Macintosh|iPhone|iPad/.test(ua)) os = 'mac';
  else if (/linux|x11|cros/.test(plat) && !/Android/.test(ua)) os = 'linux';
  let browser = 'chromium';
  if (nav.brave && typeof nav.brave.isBrave === 'function') browser = 'brave';   // Brave sends Chrome's user agent; navigator.brave is how it tells
  else if (/Firefox\//.test(ua)) browser = 'firefox';
  else if (/Safari\//.test(ua) && !/Chrome\/|Chromium\/|CriOS\/|Edg\//.test(ua)) browser = 'safari';
  const desktop = !!(window.cadcraftDesktop);   // set by a desktop shell, when there is one
  const touch = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;   // i18n-ignore (media query)
  return {
    os, browser,
    shell: desktop ? 'desktop' : 'web',
    net: nav.onLine === false ? 'offline' : 'online',
    input: touch ? 'touch' : 'mouse',
  };
}

export function parseSpec(spec) {
  const out = {};
  for (const part of String(spec || '').split(';')) {
    const [dim, list] = part.split(':');
    if (dim && list) out[dim] = list.split(',');
  }
  return out;
}

/** Brave is its own choice, but it is Chromium: steps written for Chrome or Edge fit it too. */
const ALSO = { browser: { brave: ['chromium'] } };

export function matches(spec, ctx) {
  const s = parseSpec(spec);
  return Object.keys(s).every((dim) => {
    if (!ctx || ctx[dim] === undefined || ctx[dim] === null) return true;
    if (s[dim].includes(ctx[dim])) return true;
    const also = ALSO[dim] && ALSO[dim][ctx[dim]];
    return !!also && also.some((t) => s[dim].includes(t));
  });
}

/**
 * Show what fits ctx (null = show everything, labeled). A pick with no matching part shows all
 * of its parts, so a phrase never disappears.
 */
export function apply(root, ctx) {
  root.dataset.os = (ctx && ctx.os) || root.dataset.osDefault || 'windows';
  root.classList.toggle('help-all', !ctx);
  for (const el of root.querySelectorAll('.hv')) el.hidden = !!ctx && !matches(el.dataset.v, ctx);
  for (const p of root.querySelectorAll('.hp')) {
    const parts = [...p.querySelectorAll(':scope > .hpv')];
    const fit = ctx ? parts.filter((x) => matches(x.dataset.v, ctx)) : parts;
    const show = fit.length ? fit : parts;
    for (const x of parts) x.hidden = !show.includes(x);
    for (const sep of p.querySelectorAll(':scope > .hp-sep')) sep.hidden = show.length < 2;
  }
}

export const LABELS = {
  os: { mac: 'Mac', windows: 'Windows', linux: 'Linux' },
  browser: { chromium: 'Chrome or Edge', brave: 'Brave', firefox: 'Firefox', safari: 'Safari' },   // i18n-ignore (English fallback; shell.help.browser.*)
  shell: { web: 'browser', desktop: 'desktop app' },   // i18n-ignore (English fallback; shell.help.shell.*)
  net: { online: 'online', offline: 'offline' },
  input: { mouse: 'mouse', touch: 'touch' },
};

/** A label in the page's language: shell string shell.help.<dim>.<key> on an app page (window.ccShellT, app-shell.js),
 *  else the English above (the site's /tutorials pages stay English). cap = first letter upper case (menus). */
export function label(dim, key, cap = false) {
  const k = 'shell.help.' + dim + '.' + key;
  const tr = typeof window !== 'undefined' && window.ccShellT ? window.ccShellT(k) : k;
  const v = tr !== k ? tr : (LABELS[dim] && LABELS[dim][key]) || key;
  return cap && v ? v[0].toLocaleUpperCase() + v.slice(1) : v;
}

export function describe(ctx) {
  return [label('os', ctx.os), label('browser', ctx.browser), ctx.input === 'touch' ? label('input', 'touch') : null, label('net', ctx.net)]
    .filter((x) => x && x !== 'undefined').join(', ');
}

/** Plain search over compiled topics: every word must appear; title hits rank first. */
export function search(topics, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored = [];
  for (const t of topics) {
    const title = t.title.toLowerCase();
    const head = (t.summary + ' ' + t.keywords.join(' ') + ' ' + t.headings.map((h) => h.text).join(' ')).toLowerCase();
    const body = t.text.toLowerCase();
    let score = 0, ok = true;
    for (const w of words) {
      if (title.includes(w)) score += 10;
      else if (head.includes(w)) score += 4;
      else if (body.includes(w)) score += 1;
      else { ok = false; break; }
    }
    if (ok) scored.push({ t, score: score + (t.scope === 'basics' ? 0 : 0.5) });
  }
  scored.sort((a, b) => b.score - a.score || a.t.title.localeCompare(b.t.title));
  return scored.map((s) => s.t);
}

/** A short excerpt of a topic's text around the first query word. */
export function excerpt(t, q, len = 140) {
  const text = t.text;
  const w = String(q || '').toLowerCase().split(/\s+/).filter(Boolean)[0];
  const at = w ? text.toLowerCase().indexOf(w) : -1;
  if (at < 0) return t.summary;
  const start = Math.max(0, at - 50);
  return (start > 0 ? '…' : '') + text.slice(start, start + len).trim() + (start + len < text.length ? '…' : '');
}

// ---------------------------------------------------------------- What's new (FX.470)
// The notes are never part of a build: the panel asks GET /api/v1/whats-new (WhatsNewHelp) and draws the answer. This is the shared part:
// the request, the saved answer, and a small Markdown reader that builds DOM nodes with textContent only (never innerHTML).

export const WN_SITE = 'https://getcadcraft.com';
export const WN_FRESH = 18 * 60 * 60 * 1000;      // owner 2026-12-06: the kept notes answer for 18 hours per app (and until the app's version changes)
export const WN_PERSONAL_FRESH = 3 * 60 * 60 * 1000;   // the signed-in person's own list: 3 hours (kept in memory only, never in storage)
export const WN_TOKEN_RE = /^ccu_[A-Za-z0-9]{20,}$/;

/** The page's own words for "which app, which build, which computer" → the endpoint's lists. */
export function wnOs(nav = navigator, desktop = null) {
  const ua = nav.userAgent || '';
  const plat = String((desktop && desktop.platform) || (nav.userAgentData && nav.userAgentData.platform) || nav.platform || '').toLowerCase();
  if (/android/i.test(ua) || plat === 'android') return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (/mac/.test(plat) && nav.maxTouchPoints > 1)) return 'ios';
  if (/mac|darwin/.test(plat) || /Macintosh/.test(ua)) return 'mac';
  if (/win/.test(plat) || /Windows/.test(ua)) return 'windows';
  if (/linux|x11|cros/.test(plat) || /Linux|X11|CrOS/.test(ua)) return 'linux';
  return 'web';
}
export function wnEdition(e, fromPage, desktop = null) {
  const s = String(e || fromPage || '').toLowerCase();
  if (!s && desktop) return 'studio';   // FX.1064: Studio's bridge is on the page but its edition word is not (a Store or installed build): that is Studio, never "web"
  if (/supercad/.test(s)) return 'supercad';
  if (/studio|desktop/.test(s)) return 'studio';
  if (/ios|ipad|iphone|android|mobile/.test(s)) return 'mobile';
  if (/browser/.test(s)) return 'browser';
  return 'web';
}
/** The version part the endpoint accepts: x.y[.z] from "0.12.1" or "0.13 · abc", else "dev" (a lab build) or '' . */
export function wnVersion(v) {
  const m = /^\s*(\d{1,3}\.\d{1,3}(?:\.\d{1,3})?)(?![\d.])/.exec(String(v || ''));
  return m ? m[1] : (/dev/i.test(String(v || '')) ? 'dev' : '');
}
/** https only: the page's own origin when it is https (the site), else the fixed site origin (Studio, Android, editions served as files). */
export function wnBase(site, loc = location) {
  const s = String(site || '').replace(/\/+$/, '');
  if (s.startsWith('https://')) return s;
  return loc.protocol === 'https:' ? loc.origin : WN_SITE;
}
/** The URL (no credential, nothing about the person in it) and the headers (the credential only in Authorization). */
export function wnRequest(env, token) {
  const u = new URL('/api/v1/whats-new', wnBase(env.site));
  for (const k of ['app', 'version', 'os', 'edition', 'locale']) if (env[k]) u.searchParams.set(k, String(env[k]));
  const headers = { Accept: 'application/json' };
  if (token && WN_TOKEN_RE.test(token)) headers.Authorization = 'Bearer ' + token;
  return { url: u.href, headers };
}
const wnKey = (app) => 'cadcraft.help.whatsnew.' + app;
export function wnLoad(app, store = localStorage) {
  try { const v = JSON.parse(store.getItem(wnKey(app)) || 'null'); return v && typeof v === 'object' && v.data && typeof v.at === 'number' ? v : null; } catch (_) { return null; }
}
export function wnSave(app, entry, store = localStorage) {
  try { store.setItem(wnKey(app), JSON.stringify(entry)); } catch (_) { /* storage blocked: shown this time only */ }
}
/** Fresh enough to show without asking: this app version, this language, younger than WN_FRESH. */
export function wnFresh(entry, env, now = Date.now()) {
  return !!entry && entry.version === env.version && entry.locale === env.locale && now - entry.at < WN_FRESH;
}
/** Fetch the answer. Never throws: {ok, data} or {ok:false, offline|status}. The credential goes in the header, never the URL; no cookies. */
export async function wnFetch(env, token, f = (typeof fetch === 'function' ? fetch.bind(globalThis) : null)) {
  if (!f) return { ok: false, offline: true };
  const r = wnRequest(env, token);
  if (!r.url.startsWith('https://')) return { ok: false, offline: true };
  try {
    const res = await f(r.url, { headers: r.headers, credentials: 'omit', cache: token ? 'no-store' : 'default', referrerPolicy: 'no-referrer' });
    if (!res.ok) { await res.text().catch(() => ''); return { ok: false, status: res.status }; }
    const j = await res.json();
    const d = j && j.data;
    if (!d || !Array.isArray(d.releases)) return { ok: false, status: 0 };
    return { ok: true, data: d };
  } catch (_) { return { ok: false, offline: true }; }
}

/**
 * Markdown subset → DOM, safe by construction (text nodes only): "## " / "### " headings (drawn one level down), "- " lists, paragraphs,
 * **bold**, `code`, {{cmd:NAME}}, [text](topic:slug) / [text](common:slug) (the app's own help, via data-topic="scope/slug"),
 * [text](https://…) (external), [text](/path) (the site). Anything else in a link target is drawn as plain text.
 * scopes = {app, common, site}. Returns a <div class="help-content help-wn-body">.
 */
export function renderMarkdown(md, scopes = {}, doc = document) {
  const root = doc.createElement('div');
  root.className = 'help-content help-wn-body';
  const inline = (parent, text) => {
    const re = /(\*\*[^*]+\*\*|`[^`]+`|\{\{cmd:[A-Z][A-Z0-9_]*\}\}|\[[^\]]+\]\([^)\s]+\))/g;
    let at = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > at) parent.append(text.slice(at, m.index));
      const t = m[0];
      if (t.startsWith('**')) { const b = doc.createElement('strong'); inline(b, t.slice(2, -2)); parent.append(b); }
      else if (t.startsWith('`')) { const c = doc.createElement('code'); c.textContent = t.slice(1, -1); parent.append(c); }
      else if (t.startsWith('{{')) { const c = doc.createElement('code'); c.className = 'hcmd'; c.textContent = t.slice(6, -2); parent.append(c); }
      else {
        const lm = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(t);
        const label = lm[1], dest = lm[2];
        const tm = /^(topic|common):([a-z0-9-]+)$/.exec(dest);
        if (tm && scopes[tm[1] === 'topic' ? 'app' : 'common']) {
          const a = doc.createElement('a'); a.href = '#'; a.dataset.topic = scopes[tm[1] === 'topic' ? 'app' : 'common'] + '/' + tm[2]; a.textContent = label; parent.append(a);
        } else if (/^https:\/\/[^\s]+$/.test(dest)) {
          const a = doc.createElement('a'); a.href = dest; a.className = 'hx'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = label; parent.append(a);
        } else if (/^\/[A-Za-z0-9/_.#?=&-]*$/.test(dest) && !dest.startsWith('//')) {
          const a = doc.createElement('a'); a.href = (scopes.site || '') + dest; a.target = '_blank'; a.rel = 'noopener'; a.textContent = label; parent.append(a);
        } else parent.append(label);
      }
      at = m.index + t.length;
    }
    if (at < text.length) parent.append(text.slice(at));
  };
  let list = null, para = [];
  const flush = () => { if (para.length) { const p = doc.createElement('p'); inline(p, para.join(' ')); root.append(p); para = []; } };
  for (const raw of String(md || '').split(/\r?\n/)) {
    const line = raw.trimEnd();
    const h = /^(#{2,3})\s+(.+)$/.exec(line);
    const li = /^[-*]\s+(.+)$/.exec(line);
    if (h) { flush(); list = null; const e = doc.createElement(h[1].length === 2 ? 'h4' : 'h5'); inline(e, h[2]); root.append(e); }
    else if (li) { flush(); if (!list) { list = doc.createElement('ul'); root.append(list); } const l = doc.createElement('li'); inline(l, li[1]); list.append(l); }
    else if (line.trim() === '') { flush(); list = null; }
    else { list = null; para.push(line.trim()); }
  }
  flush();
  return root;
}
