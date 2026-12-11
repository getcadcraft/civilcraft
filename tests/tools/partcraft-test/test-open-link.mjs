#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/** test-open-link.mjs: open from a web address (0.14 MW.292): the reader, the name, the size guard, the fetch options. node tools/partcraft-test/test-open-link.mjs [--verbose] */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const DEV = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), 'public_html/assets/apps/partcraft/dev/');
const OL = await import(DEV + 'open-link.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const q = (a, extra = '') => '?open=' + encodeURIComponent(a) + extra;

let p = OL.parseOpenLink(q('https://example.org/files/a%20b.step'));
ok(p.url === 'https://example.org/files/a%20b.step' && p.name === 'a b.step' && p.view === null, 'good address, decoded name');
ok(OL.parseOpenLink('') === null && OL.parseOpenLink('?x=1') === null, 'no open parameter: null');
ok(OL.parseOpenLink('?open=').refused === 'bad', 'empty');
ok(OL.parseOpenLink(q('http://example.org/a.stl')).refused === 'scheme', 'http refused');
ok(OL.parseOpenLink(q('javascript:alert(1)')).refused === 'scheme', 'javascript refused');
ok(OL.parseOpenLink(q('data:text/plain,hi')).refused === 'scheme', 'data refused');
ok(OL.parseOpenLink(q('http://localhost:8080/a.stl')).url === 'http://localhost:8080/a.stl', 'localhost allowed');
ok(OL.parseOpenLink(q('https://user:pw@example.org/a.stl')).refused === 'credentials', 'credentials refused');
ok(OL.parseOpenLink(q('https://user@example.org/a.stl')).refused === 'credentials', 'user only refused');
ok(OL.parseOpenLink(q('not an address')).refused === 'bad', 'not an address');
ok(OL.parseOpenLink(q('https://example.org/' + 'a'.repeat(3000))).refused === 'long', 'very long refused');
ok(OL.parseOpenLink(q('https://example.org/x.stl', '&view=top')).view === 'top', 'view kept');
ok(OL.parseOpenLink(q('https://example.org/x.stl', '&view=' + encodeURIComponent('My\u0001 view'))).view === 'My view', 'view cleaned');
// names
ok(OL.parseOpenLink(q('https://example.org/')).name === 'download', 'no path piece');
ok(OL.parseOpenLink(q('https://example.org/a/..%2F..%2Fevil.stl')).name === '....evil.stl'.replace(/^\.+/, ''), 'path marks removed');
const long = OL.parseOpenLink(q('https://example.org/' + 'n'.repeat(300) + '.step')).name;
ok(long.length <= OL.MAX_NAME && long.endsWith('.step'), 'long name shortened, ending kept');
ok(!/[\\/:*?"<>|]/.test(OL.parseOpenLink(q('https://example.org/a%3Ab%22c.stl')).name), 'odd marks dropped');
ok(OL.siteOf('https://example.org:8443/x') === 'https://example.org:8443' && OL.siteOf('nope') === '', 'siteOf');
ok(OL.readTrusted('["https://a.org","bad",5,"https://a.org"]').length === 1 && OL.readTrusted('{').length === 0, 'trusted list read');
// guard on fake streams
const stream = (chunks, len) => ({ ok: true, status: 200, headers: { get: (k) => (k === 'content-length' && len != null ? String(len) : null) },
  body: { getReader() { let i = 0; return { async read() { return i < chunks.length ? { done: false, value: chunks[i++] } : { done: true }; }, async cancel() { this.cancelled = true; } }; } } });
let seen = [];
const r1 = await OL.readLimited(stream([new Uint8Array(5), new Uint8Array(3)], 8), 10, (n) => seen.push(n));
ok(r1.length === 8 && seen.join() === '5,8', 'under the limit: all bytes, progress');
let code = null;
try { await OL.readLimited(stream([new Uint8Array(5)], 999), 10); } catch (e) { code = e.code; }
ok(code === 'toolarge', 'Content-Length over the limit stops before reading');
code = null;
try { await OL.readLimited(stream([new Uint8Array(6), new Uint8Array(6)], null), 10); } catch (e) { code = e.code; }
ok(code === 'toolarge', 'no Content-Length: stopped while reading');
// fetch options and refusals before any fetch
let calls = [];
const fakeFetch = async (u, o) => { calls.push([u, o]); return stream([new Uint8Array([1, 2])], 2); };
const g = await OL.fetchBounded('https://example.org/m.stl', { fetchFn: fakeFetch });
ok(g.name === 'm.stl' && g.bytes.length === 2 && calls.length === 1, 'fetched');
const o = calls[0][1];
ok(o.credentials === 'omit' && o.referrerPolicy === 'no-referrer' && o.redirect === 'follow' && o.method === 'GET', 'no cookies, no referrer, GET only');
for (const bad of ['http://example.org/a.stl', 'javascript:1', 'https://u:p@example.org/a']) {
  calls = []; code = null;
  try { await OL.fetchBounded(bad, { fetchFn: fakeFetch }); } catch (e) { code = e.code; }
  ok(code && calls.length === 0, 'refused before any fetch: ' + bad);
}
code = null;
try { await OL.fetchBounded('https://example.org/a.stl', { fetchFn: async () => { throw new TypeError('Failed to fetch'); } }); } catch (e) { code = e.code; }
ok(code === 'blocked', 'network / permission failure: blocked');
code = null;
try { await OL.fetchBounded('https://example.org/a.stl', { fetchFn: async () => ({ ok: false, status: 404 }) }); } catch (e) { code = e.code; }
ok(code === 'status', 'HTTP error');
console.log(`test-open-link: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
