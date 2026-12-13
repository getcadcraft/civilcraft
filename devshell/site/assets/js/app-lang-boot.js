/* i18n-ignore-file — no words of its own: it swaps in the language files the edition ships.
 *
 * app-lang-boot.js — the language of a PACKED page (a browser edition, or an app inside the CadCraft Studio suite).
 * On the website the server reads the cc_lang cookie and renders the right language. A packed page is rendered once, in
 * English, so this classic script (loaded by devshell/render.php --edition only, right after the #cc-lang catalog and
 * before any module or the shell scripts read it) picks the language in the browser:
 *   1. the choice: cookie cc_lang, else Studio's localStorage "cadcraft.studio.lang", else Automatic (navigator.languages),
 *      matched against the languages the Settings list offers (same rules as Lang::match: exact, language alone, first
 *      with that language);
 *   2. when that is not English: the shell file (assets/lang/shell/<locale>.json, beside assets/js) and the app's own file
 *      (assets/apps/<slug>/<version>/lang/<locale>.json) are read (synchronously: this has to finish before the modules
 *      start) and laid over the catalog in #cc-lang; <html lang dir> follow;
 *   3. the markup PHP printed in English (menus, buttons, the Settings dialog) is translated in place, where a text node,
 *      title, aria-label, placeholder or alt says exactly it: by the key that printed it when the page lists them
 *      (#cc-lang-printed, Lang::record: fills filled, plurals chosen, strings several keys share handed out in print
 *      order), else any English string with no {fills} that only one translation matches (pages packed before 0.9);
 *   4. the Settings language list shows the real choice.
 * A file that cannot be read leaves the page in English.
 *
 * 0.14 (Studio size, Lane L): a packed edition carries English only. When the chosen language is not English and the build has no
 * file for it, the translation is read from the copy kept on this device (localStorage cc-lang-pack:<locale>:shell / :app:<app>,
 * one store for every app window of the origin, one language at a time, an older build's entries dropped when a newer is saved);
 * with no copy, the page stays in English and GET <site>/api/v1/lang/<locale>?app=&build= names the two files (the shell's and the build's);
 * each is fetched, its sha256 checked against the answer, kept, and applied: by one reload when the person has not touched the page
 * yet, else in place. Nothing waits for the network; nothing fetched is ever run (JSON data only). Offline with nothing kept: English, and
 * Settings > Language says the language needs the internet once. The language choice is also kept with the account when signed in
 * (Studio: cadcraftDesktop.cloud; a browser tab: its add-ons token) through /api/v1/prefs, section `language`.
 */
(function (root) {
  'use strict';
  var COOKIE = 'cc_lang', LS_KEY = 'cadcraft.studio.lang', RTL = ['ar', 'arc', 'ckb', 'dv', 'fa', 'ha', 'he', 'khw', 'ks', 'ku', 'ps', 'sd', 'ug', 'ur', 'yi'];

  function normalise(tag) {
    var p = String(tag || '').trim().split(/[-_]/);
    var out = [p.shift().toLowerCase()];
    p.forEach(function (s) { out.push(s.length === 2 ? s.toUpperCase() : s.length === 4 ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s); });
    return out.join('-');
  }
  /** Lang::match: exact, else the language alone, else the first available with that language; null for none. */
  function match(want, available) {
    var w = normalise(want);
    if (!/^[a-z]{2,3}(-([A-Z]{2}|[0-9]{3}|[A-Z][a-z]{3}))?$/.test(w)) return null;
    if (available.indexOf(w) >= 0) return w;
    var lang = w.split('-')[0];
    if (available.indexOf(lang) >= 0) return lang;
    for (var i = 0; i < available.length; i++) if (available[i].split('-')[0] === lang) return available[i];
    return null;
  }
  /** The locale to show: the choice (cookie, then Studio's), else the browser's languages, else English. */
  function pick(choice, browser, available) {
    var list = choice ? [choice] : (browser || []);
    for (var i = 0; i < list.length; i++) { var m = match(list[i], available); if (m) return m; }
    return 'en';
  }
  /** Lang::chain: [locale, its language if offered, en]. */
  function chain(loc, available) {
    var c = [loc], lang = loc.split('-')[0];
    if (lang !== loc && available.indexOf(lang) >= 0) c.push(lang);
    if (c.indexOf('en') < 0) c.push('en');
    return c;
  }
  var api = { normalise: normalise, match: match, pick: pick, chain: chain };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root.document) return;
  root.ccLangBoot = api;

  var doc = root.document, pending = false;
  /** 0.14: a page holding its first paint for a kept copy (the head snippet render.php prints) shows itself again. Never left hidden: the head snippet has its own timer. */
  function release() { try { doc.documentElement.style.visibility = ''; doc.documentElement.removeAttribute('data-lang-hold'); } catch (e) { /* nothing to show */ } }
  try { run(); } finally { if (!pending) release(); }
  function run() {
  function cookie() {
    var m = /(?:^|;\s*)cc_lang=([^;]*)/.exec(doc.cookie || '');
    try { return m ? decodeURIComponent(m[1]) : ''; } catch (e) { return ''; }
  }
  function stored() { try { return root.localStorage.getItem(LS_KEY) || ''; } catch (e) { return ''; } }

  var tag = doc.getElementById('cc-lang'), select = doc.getElementById('shell-lang');
  if (!tag || !select) return;                                   // a single-language app has no list: stays as it is
  var available = [];
  Array.prototype.forEach.call(select.options, function (o) { if (o.value && o.value !== 'en-XA') available.push(o.value); });
  var choice = cookie() || stored();
  var picked = choice ? match(choice, available) : null;
  select.value = picked || '';                                  // the real choice; Automatic when none (or one this build lacks)

  var loc = pick(choice, root.navigator && (root.navigator.languages && root.navigator.languages.length ? root.navigator.languages : [root.navigator.language]), available);
  var cat;
  try { cat = JSON.parse(tag.textContent || 'null'); } catch (e) { cat = null; }
  if (!cat || typeof cat.strings !== 'object') return;

  var script = doc.currentScript, base = script && script.src ? script.src : doc.baseURI;
  var shellDir = new URL('../lang/shell/', base).href;
  var edTag = doc.getElementById('cc-edition'), ed = {};
  try { ed = JSON.parse((edTag && edTag.textContent) || '{}'); } catch (e) { ed = {}; }
  if (!ed.app || !ed.version) return;
  var appDir = new URL('assets/apps/' + ed.app + '/' + ed.version + '/lang/', doc.baseURI).href;

  // ---- 0.14: the copy kept on the device, the one fetch, the account -------------------------------------------------------------
  // Kept copies live in IndexedDB (one database for the origin: every Studio window shares it, and localStorage's 5 million characters would
  // not hold eight apps): records {id: <locale>/<app>/<build> | <locale>/shell/<build>, loc, kind, app, ver, sha, at, s}. localStorage holds
  // only a marker per app (cc-lang-kept:<app> = {loc, ver}), which tells the page, before anything is read, that a copy exists (the head
  // snippet holds the first paint on it). Each window keeps a hot copy of what it uses in sessionStorage (cc-lang-hot), so a reload is synchronous.
  var DB = 'cadcraft-lang', STORE = 'packs', MARK = 'cc-lang-kept:' + ed.app, HOT = 'cc-lang-hot', DAY = 86400000, WAIT = 1500, interacted = false;
  ['pointerdown', 'keydown'].forEach(function (n) { root.addEventListener(n, function () { interacted = true; }, true); });
  function lsGet(k) { try { return JSON.parse(root.localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lsSet(k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function lsDel(k) { try { root.localStorage.removeItem(k); } catch (e) { /* blocked */ } }
  function hasAny(o) { return Object.keys(o).some(function (k) { return o[k] !== undefined; }); }
  function only(d) {                                             // the translations of a language file: strings and plural tables, no @notes
    var out = {};
    Object.keys(d || {}).forEach(function (k) {
      var v = d[k];
      if (k.charAt(0) !== '@' && (typeof v === 'string' || (v && typeof v === 'object' && typeof v.other === 'string'))) out[k] = v;
    });
    return out;
  }
  function idbOpen() {
    return new Promise(function (res, rej) {
      if (!root.indexedDB) return rej(new Error('no IndexedDB'));
      var r = root.indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE, { keyPath: 'id' }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = r.onblocked = function () { rej(r.error || new Error('blocked')); };
    });
  }
  /** Run fn(store) in one transaction; fn returns a request or an array of requests; → their results once the transaction is complete. */
  function idbDo(mode, fn) {
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(STORE, mode), out = fn(tx.objectStore(STORE));
        tx.oncomplete = function () { db.close(); res(Array.isArray(out) ? out.map(function (q) { return q.result; }) : (out && out.result)); };
        tx.onerror = tx.onabort = function () { db.close(); rej(tx.error || new Error('aborted')); };
      });
    });
  }
  var idOf = function (l, id) { return l + '/' + (id === 'shell' ? 'shell' : ed.app) + '/' + ed.version; };
  function layer(c, recs) {                                      // a chain's records laid like merged(): the first locale of the chain wins
    var out = {}, n = 0;
    c.slice().reverse().forEach(function (l) {
      if (l === 'en') return;
      ['shell', 'app'].forEach(function (id) {
        var r = recs[idOf(l, id)];
        if (r && r.ver === ed.version && r.s) { n++; Object.keys(r.s).forEach(function (x) { out[x] = r.s[x]; }); }
      });
    });
    return out;
  }
  /** Read the kept copy for a chain. → Promise<strings> ({} when nothing is kept). */
  function readKept(c) {
    var ids = [];
    c.forEach(function (l) { if (l !== 'en') ids.push(idOf(l, 'shell'), idOf(l, 'app')); });
    return idbDo('readonly', function (st) { return ids.map(function (i) { return st.get(i); }); }).then(function (rs) {
      var recs = {}; rs.forEach(function (r) { if (r) recs[r.id] = r; });
      return layer(c, recs);
    });
  }
  /**
   * Keep one locale's files. One language per app: this app's entries of another language or another build go, and so do shell entries of
   * another build or of a language no app entry uses any more. Other apps' entries are never touched. → Promise (rejects when the device is full).
   */
  function keepAll(l, got) {
    return idbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE), q = st.getAllKeys(), lang = l.split('-')[0];
        q.onsuccess = function () {
          var keep = {};
          got.forEach(function (g) {
            var id = idOf(l, g.f.id);
            st.put({ id: id, loc: l, kind: g.f.id, app: g.f.id === 'app' ? ed.app : '', ver: ed.version, sha: g.f.sha256, at: Date.now(), s: g.s });
            keep[id] = 1;
          });
          var left = {}, drop = [];
          q.result.forEach(function (k) {
            var p = String(k).split('/');
            if (keep[k]) return;
            if (p[1] === ed.app && (p[2] !== ed.version || p[0].split('-')[0] !== lang)) { drop.push(k); return; }
            left[k] = p;
          });
          var used = {}; used[lang] = 1;
          Object.keys(left).forEach(function (k) { if (left[k][1] !== 'shell') used[left[k][0].split('-')[0]] = 1; });
          Object.keys(left).forEach(function (k) { if (left[k][1] === 'shell' && (left[k][2] !== ed.version || !used[left[k][0].split('-')[0]])) drop.push(k); });
          drop.forEach(function (k) { st.delete(k); });
        };
        tx.oncomplete = function () { db.close(); res(true); };
        tx.onerror = tx.onabort = function () { db.close(); rej(tx.error || new Error('aborted')); };
      });
    });
  }
  /** The window's own hot copy (sessionStorage, never shared): what this page needs, merged. */
  function hotGet(l) { try { var h = JSON.parse(root.sessionStorage.getItem(HOT) || 'null'); return h && h.loc === l && h.ver === ed.version && h.app === ed.app && h.s ? h.s : null; } catch (e) { return null; } }
  function hotSet(l, s) { try { root.sessionStorage.setItem(HOT, JSON.stringify({ loc: l, ver: ed.version, app: ed.app, s: s })); return true; } catch (e) { return false; } }

  var K256 = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  function sha256Js(buf) {                                       // only where crypto.subtle is missing (a page that is not a secure context)
    var m = new Uint8Array(buf), n = m.length, w = new Uint32Array(64), h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var padded = new Uint8Array(((n + 9 + 63) >> 6) << 6); padded.set(m); padded[n] = 0x80;
    var dv = new DataView(padded.buffer); dv.setUint32(padded.length - 4, (n * 8) >>> 0); dv.setUint32(padded.length - 8, Math.floor(n / 0x20000000));
    function rr(x, k) { return (x >>> k) | (x << (32 - k)); }
    for (var o = 0; o < padded.length; o += 64) {
      for (var i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (i = 16; i < 64; i++) { var a = w[i - 15], b = w[i - 2]; w[i] = (w[i - 16] + (rr(a, 7) ^ rr(a, 18) ^ (a >>> 3)) + w[i - 7] + (rr(b, 17) ^ rr(b, 19) ^ (b >>> 10))) >>> 0; }
      var v = h.slice();
      for (i = 0; i < 64; i++) {
        var t1 = (v[7] + (rr(v[4], 6) ^ rr(v[4], 11) ^ rr(v[4], 25)) + ((v[4] & v[5]) ^ (~v[4] & v[6])) + K256[i] + w[i]) >>> 0;
        var t2 = ((rr(v[0], 2) ^ rr(v[0], 13) ^ rr(v[0], 22)) + ((v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]))) >>> 0;
        v = [(t1 + t2) >>> 0, v[0], v[1], v[2], (v[3] + t1) >>> 0, v[4], v[5], v[6]];
      }
      for (i = 0; i < 8; i++) h[i] = (h[i] + v[i]) >>> 0;
    }
    return h.map(function (x) { return ('00000000' + x.toString(16)).slice(-8); }).join('');
  }
  function sha256(buf) {
    var sub = root.crypto && root.crypto.subtle;
    if (!sub) return Promise.resolve(sha256Js(buf));
    return sub.digest('SHA-256', buf).then(function (d) { return Array.prototype.map.call(new Uint8Array(d), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); });
  }

  var SITE = String(ed.site || '').replace(/\/$/, ''), FILE_RE = /^\/assets\/(?:lang\/shell|apps\/[a-z0-9-]+\/[a-z0-9.]+\/lang)\/[A-Za-z-]+\.json$/, fresh = {};
  /** Fetch one locale's two files from the site and keep them. → Promise<'ok'|'none'|'offline'|'bad'|'full'> ('full': shown this time, not kept). Data only: JSON.parse of bytes whose sha256 the answer named. */
  function fetchLocale(l) {
    if (!SITE || !root.fetch) return Promise.resolve('offline');
    var q = SITE + '/api/v1/lang/' + encodeURIComponent(l) + '?app=' + encodeURIComponent(ed.app) + '&build=' + encodeURIComponent(ed.version);
    return root.fetch(q, { credentials: 'omit', cache: 'no-cache' }).then(function (r) {
      if (r.status === 204) return 'none';
      if (r.status !== 200) return r.status >= 500 || r.status === 429 ? 'offline' : 'bad';
      return r.json().then(function (a) {
        if (!a || a.format !== 'cadcraft-lang-build' || !Array.isArray(a.files)) return 'bad';
        var files = a.files.filter(function (f) { return f && (f.id === 'shell' || f.id === 'app') && FILE_RE.test(String(f.url)) && /^[0-9a-f]{64}$/.test(String(f.sha256)); });
        if (!files.length) return 'bad';
        return Promise.all(files.map(function (f) {
          return root.fetch(SITE + f.url + '?v=' + f.sha256.slice(0, 12), { credentials: 'omit' }).then(function (x) { return x.ok ? x.arrayBuffer() : null; }).then(function (buf) {
            if (!buf || (f.bytes && buf.byteLength !== f.bytes)) return null;
            return sha256(buf).then(function (h) {
              if (h !== f.sha256) return null;
              try { return { f: f, s: only(JSON.parse(new TextDecoder('utf-8').decode(buf))) }; } catch (e) { return null; }
            });
          });
        })).then(function (got) {
          if (got.some(function (g) { return !g; })) return 'bad';
          var recs = {}; got.forEach(function (g) { recs[idOf(l, g.f.id)] = { ver: ed.version, s: g.s }; });
          fresh[l] = layer([l], recs);
          return keepAll(l, got).then(function () { return 'ok'; }, function () { return 'full'; });
        });
      });
    }).catch(function () { return 'offline'; });
  }
  /** Say in Settings > Language why the page is still English (the words are the shell's, printed hidden by the settings dialog). */
  function say(which) {
    ['neednet', 'unavailable'].forEach(function (n) { var el = doc.querySelector('[data-lang-' + n + ']'); if (el) el.hidden = n !== which; });
  }
  /** Show a language that is in hand: a page nobody has touched is reloaded once with the window's hot copy (first paint is then the new language); else it is applied in place. */
  function show(l, c, s) {
    var flag = 'cc-lang-reload:' + l, again = true;
    try { again = root.sessionStorage.getItem(flag) === '1'; } catch (e) { again = true; }
    if (hasAny(s) && hotSet(l, s) && !interacted && !again) { try { root.sessionStorage.setItem(flag, '1'); root.location.reload(); return; } catch (e) { /* apply in place */ } }
    if (hasAny(s)) apply(l, c, s);
    pending = false; release();
  }
  /** Get what a language needs and the device has no copy of. quiet: only fetch and keep (the Settings picker: its Reload button applies). */
  function ensure(l, quiet) {
    var mk = lsGet(MARK), c = chain(l, available);
    if (quiet && mk && mk.loc === l && mk.ver === ed.version) { say(''); return Promise.resolve('ok'); }
    var need = c.filter(function (x) { return x !== 'en'; });
    return Promise.all(need.map(fetchLocale)).then(function (r) {
      var good = r.filter(function (x) { return x === 'ok' || x === 'full'; });
      if (good.length) {
        if (r.indexOf('ok') >= 0) lsSet(MARK, { loc: l, ver: ed.version });
        say('');
        if (!quiet) { var s = {}; c.slice().reverse().forEach(function (x) { Object.keys(fresh[x] || {}).forEach(function (k) { s[k] = fresh[x][k]; }); }); show(l, c, s); }
        return 'ok';
      }
      var bad = r.filter(function (x) { return x !== 'none'; });
      say(bad.length && bad.indexOf('offline') >= 0 ? 'neednet' : 'unavailable');
      return bad[0] || 'none';
    });
  }
  /** Once a day, when a kept copy is applied: ask whether the site's file changed and keep the newer one for the next start (never applied in place). */
  function revalidate(c) {
    c.forEach(function (l) {
      if (l === 'en' || !root.navigator.onLine || !SITE || !root.fetch || !root.indexedDB) return;
      idbDo('readonly', function (st) { return st.get(idOf(l, 'app')); }).then(function (e) {
        if (!e || Date.now() - (e.at || 0) < DAY) return;
        var bump = {}; Object.keys(e).forEach(function (k) { bump[k] = e[k]; }); bump.at = Date.now();
        idbDo('readwrite', function (st) { return st.put(bump); }).catch(function () {});
        return root.fetch(SITE + '/api/v1/lang/' + encodeURIComponent(l) + '?app=' + encodeURIComponent(ed.app) + '&build=' + encodeURIComponent(ed.version), { credentials: 'omit', cache: 'no-cache' })
          .then(function (r) { return r.status === 200 ? r.json() : null; }).then(function (a) {
            var f = a && a.files && a.files.filter(function (x) { return x.id === 'app'; })[0];
            if (f && f.sha256 !== e.sha) fetchLocale(l);
          });
      }).catch(function () { /* offline or no store: the kept copy stays */ });
    });
  }

  // The account: the language choice follows the person. Studio's shell holds the sign-in (cadcraftDesktop.cloud); a browser tab may hold
  // its add-ons token (sessionStorage). Nothing happens signed out. /api/v1/prefs section "language", key cc-lang ('' = Automatic).
  function acct(method, body) {
    var desk = root.cadcraftDesktop && root.cadcraftDesktop.cloud && root.cadcraftDesktop.cloud.request, tok = '';
    try { tok = root.sessionStorage.getItem('cc-addons-account:' + ed.app + ':token') || ''; } catch (e) { tok = ''; }
    var unwrap = function (r) { return r && r.data ? r.data : r; };
    // Studio: the shell's proxy (desktop-shell account.rs) answers {status, headers, body, json()}, takes GET and POST only, and lists /api/v1/prefs for every window.
    if (desk) return Promise.resolve(root.cadcraftDesktop.cloud.request({ method: method === 'PUT' ? 'POST' : method, path: '/api/v1/prefs', body: body })).then(function (r) { return r && r.status === 200 && typeof r.json === 'function' ? r.json() : null; }).then(unwrap).catch(function () { return null; });
    if (!tok || !SITE || !root.fetch) return Promise.resolve(null);
    return root.fetch(SITE + '/api/v1/prefs', { method: method, credentials: 'omit', headers: Object.assign({ Authorization: 'Bearer ' + tok, Accept: 'application/json' }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.ok ? r.json() : null; }).then(unwrap).catch(function () { return null; });
  }
  function iso() { return new Date().toISOString().replace(/\.\d+Z$/, 'Z'); }
  function writeChoice(v, at) {
    try { if (v) root.localStorage.setItem(LS_KEY, v); else root.localStorage.removeItem(LS_KEY); root.localStorage.setItem('cc-lang-at', at); } catch (e) { /* private mode */ }
    doc.cookie = 'cc_lang=' + (v ? encodeURIComponent(v) : '') + '; path=/; SameSite=Lax; max-age=' + (v ? 31536000 : 0);
  }
  function pushChoice(v) {
    var at = iso(); try { root.localStorage.setItem('cc-lang-at', at); } catch (e) { /* private mode */ }
    acct('PUT', { format: 'supercadcraft-prefs', version: 1, saved: at, sections: { language: { at: at, keys: { 'cc-lang': v || '' } } } });
  }
  function pullChoice() {
    acct('GET').then(function (d) {
      var sec = d && d.prefs && d.prefs.sections && d.prefs.sections.language;
      if (!sec || !sec.keys || typeof sec.keys['cc-lang'] !== 'string') return;
      var theirs = sec.keys['cc-lang'], at = sec.at || '', mine = '';
      try { mine = root.localStorage.getItem('cc-lang-at') || ''; } catch (e) { mine = ''; }
      if (theirs === (cookie() || stored()) || (mine && mine >= at)) return;
      writeChoice(theirs, at);
      var m2 = theirs ? match(theirs, available) : null;
      if (m2) { select.value = m2; if (m2 !== 'en') ensure(m2); }
    });
  }
  root.addEventListener('cc-lang-chosen', function (e) {         // the Settings picker (app-settings.js setLang)
    var v = e && e.detail ? String(e.detail.locale || '') : '';
    pushChoice(v);
    var m = v ? match(v, available) : null;
    if (m && m !== 'en') ensure(m, true); else say('');
  });
  pullChoice();

  if (loc === 'en' || loc === cat.locale) return;

  function readFile(url) {
    try {
      var x = new XMLHttpRequest();
      x.open('GET', url, false);                                 // synchronous on purpose: the modules read the catalog right after
      x.send(null);
      if (x.status && x.status !== 200) return {};
      var d = JSON.parse(x.responseText), out = {};
      Object.keys(d).forEach(function (k) {
        var v = d[k];
        if (k.charAt(0) === '@') return;
        if (typeof v === 'string' || (v && typeof v === 'object' && typeof v.other === 'string')) out[k] = v;
      });
      return out;
    } catch (e) { return {}; }
  }
  function merged(c) {                                           // Lang::merged: the first file in the chain that has a key wins
    var out = {};
    c.slice().reverse().forEach(function (l) {
      var s = readFile(shellDir + l + '.json'), a = readFile(appDir + l + '.json');
      Object.keys(s).forEach(function (k) { out[k] = s[k]; });
      Object.keys(a).forEach(function (k) { out[k] = a[k]; });
    });
    return out;
  }

  var ch = chain(loc, available);
  var strings = {};
  if (ed.lang !== 'fetch') {                                     // a build that still carries its own files (a release before 0.14)
    strings = merged(ch.filter(function (x) { return x !== 'en'; }));
    if (!hasAny(strings)) return;
    apply(loc, ch, strings);
    return;
  }
  var hot = hotGet(loc);                                         // this window already read the device's copy: synchronous, first paint is the language
  if (hot) { revalidate(ch); apply(loc, ch, hot); return; }
  var mk = lsGet(MARK);
  if (mk && mk.loc === loc && mk.ver === ed.version && root.indexedDB) {
    // A copy is kept: the first paint waits (the head snippet hides the page) for the one local read, at most WAIT ms, then falls back to English.
    pending = true;
    var settled = false;
    var giveUp = root.setTimeout(function () { if (settled) return; settled = true; pending = false; release(); }, WAIT);
    readKept(ch).then(function (s) {
      // 0.14.1: a read slower than WAIT (a busy desktop window at start) was dropped and the page stayed English on every start. Late: show it now (one reload while untouched, else in place).
      if (settled) { if (hasAny(s)) show(loc, ch, s); return; }
      settled = true; root.clearTimeout(giveUp);
      if (hasAny(s)) { revalidate(ch); show(loc, ch, s); return; }
      lsDel(MARK); pending = false; release(); ensure(loc);       // the marker was stale: fetch again
    }, function () { if (settled) return; settled = true; root.clearTimeout(giveUp); lsDel(MARK); pending = false; release(); ensure(loc); });
    return;
  }
  ensure(loc);                                                   // nothing kept: English now, one fetch, then the language
  return;

  /** Lay a language over the page: the catalog (read by i18n.js), <html lang dir>, and the markup PHP printed in English. */
  function apply(loc, ch, strings) {
  var en = merged(['en']);
  // The page's own catalog (without the keys only PHP prints) in the new language.
  var next = {};
  Object.keys(cat.strings).forEach(function (k) { next[k] = strings[k] !== undefined ? strings[k] : cat.strings[k]; });
  tag.textContent = JSON.stringify({ locale: loc, chain: ch, strings: next }).replace(/</g, '\\u003c').replace(/&/g, '\\u0026');
  doc.documentElement.lang = loc;
  doc.documentElement.dir = RTL.indexOf(loc.split('-')[0]) >= 0 ? 'rtl' : 'ltr';

  // The English the server printed → the new language, for plain strings only (no fills, not a plural table).
  var map = Object.create(null), clash = Object.create(null);
  Object.keys(en).forEach(function (k) {
    var e = en[k], t = strings[k];
    if (typeof e !== 'string' || typeof t !== 'string' || e === t || e.length < 2 || /[{}]/.test(e)) return;
    if (map[e] !== undefined && map[e] !== t) clash[e] = true;
    map[e] = t;
  });
  Object.keys(clash).forEach(function (e) { delete map[e]; });

  // Exact: the keys PHP printed (#cc-lang-printed, Lang::record), each with its fills. The English it printed → that key's
  // translation, so a string several keys share ("Open", "New") and text with fills ("About {app}") change too. When one
  // English string was printed by keys that translate differently, the walk hands them out in the order they were printed.
  function fill(text, vars) {
    return String(text).replace(/\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g, function (m, name) {
      if (m === '{{') return '{';
      if (m === '}}') return '}';
      return vars && vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : m;
    });
  }
  function form(v, n, l) {
    if (typeof v === 'string') return v;
    if (!v || typeof v !== 'object') return null;
    if (n !== undefined && typeof v['=' + n] === 'string') return v['=' + n];
    var cat = 'other';
    try { if (n !== undefined && typeof Intl !== 'undefined' && Intl.PluralRules) cat = new Intl.PluralRules(l).select(Number(n)); } catch (e) { cat = 'other'; }
    return typeof v[cat] === 'string' ? v[cat] : (typeof v.other === 'string' ? v.other : null);
  }
  var exact = Object.create(null), used = Object.create(null);
  var pTag = doc.getElementById('cc-lang-printed'), printed = [];
  try { printed = JSON.parse((pTag && pTag.textContent) || '[]') || []; } catch (e) { printed = []; }
  printed.forEach(function (p) {
    if (!p || typeof p[0] !== 'string') return;
    var vars = p[1] || {}, eForm = form(en[p[0]], vars.n, 'en'), tForm = form(strings[p[0]], vars.n, loc);
    if (eForm === null) return;
    tForm = tForm === null ? eForm : tForm;
    // A fill that is markup ("Choose {open} or drop…" with <strong>Open</strong>) splits the sentence into text nodes: the
    // pieces between the fills are matched one by one, when the translation keeps the same fills in the same order.
    var markup = Object.keys(vars).some(function (k) { return /[<\uE000]/.test(String(vars[k])); });   // markup, or the \uE000n\uE001 stand-ins a $__lx helper fills later
    if (markup) {
      var FILL = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;
      var names = function (s) { var o = [], m; FILL.lastIndex = 0; while ((m = FILL.exec(s))) o.push(m[1]); return o.join(','); };
      if (names(eForm) !== names(tForm)) return;
      var ep = eForm.split(/\{[A-Za-z_][A-Za-z0-9_]*\}/), tp = tForm.split(/\{[A-Za-z_][A-Za-z0-9_]*\}/);
      ep.forEach(function (piece, i) {
        var a = piece.trim(), b = (tp[i] || '').trim();
        if (a.length >= 2 && b) (exact[a] || (exact[a] = [])).push(b);
      });
      return;
    }
    var eo = fill(eForm, vars).trim(), to = fill(tForm, vars).trim();
    if (eo.length < 2) return;
    (exact[eo] || (exact[eo] = [])).push(to);
  });
  Object.keys(exact).forEach(function (e) {
    var q = exact[e];
    q.same = q.every(function (t) { return t === q[0]; });
  });
  function swap(s) {
    var q = exact[s];
    if (q) {
      if (q.same) return q[0] === s ? undefined : q[0];
      var i = used[s] || 0; used[s] = i + 1;
      var t = q[Math.min(i, q.length - 1)];
      return t === s ? undefined : t;
    }
    return map[s];
  }
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, PRE: 1, CODE: 1, NOSCRIPT: 1, SVG: 1 };
  function walk(node) {
    for (var c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) {
        var d = c.data, tr = d.trim(), to = tr ? swap(tr) : undefined;
        if (to !== undefined) c.data = d.replace(tr, to);
      } else if (c.nodeType === 1 && !SKIP[c.nodeName.toUpperCase()] && !c.hasAttribute('data-no-translate')) {
        ['title', 'aria-label', 'placeholder', 'alt'].forEach(function (a) {
          var v = c.getAttribute(a), tv = v ? swap(v.trim()) : undefined;
          if (tv !== undefined) c.setAttribute(a, tv);
        });
        walk(c);
      }
    }
  }
  var body = doc.body;
  if (body) {
    // The language list keeps each language's own name (it is not English text); everything else is walked.
    var opts = select.options, saved = [];
    for (var i = 0; i < opts.length; i++) saved.push(opts[i].textContent);
    walk(body);
    for (var j = 0; j < opts.length; j++) if (j > 0) opts[j].textContent = saved[j];
  }
  }
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
