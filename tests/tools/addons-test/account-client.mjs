// SPDX-License-Identifier: Apache-2.0
// Node test for public_html/assets/scripts/app-addons-account.js (AL.4/5/6/8/9/11 client). No browser, no network: fetch and trust are faked.
import { createHash } from 'node:crypto';
import * as A from '../../public_html/assets/scripts/app-addons-account.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const sha = (u8) => createHash('sha256').update(u8).digest('hex');
const enc = (o) => new TextEncoder().encode(JSON.stringify(o));

// versions
ok(A.satisfies('1.4.2', '^1.2'), 'caret'); ok(!A.satisfies('2.0.0', '^1.2'), 'caret major'); ok(!A.satisfies('1.1.9', '^1.2'), 'below');
ok(A.satisfies('0.3.5', '^0.3.1') && !A.satisfies('0.4.0', '^0.3.1'), '0.x caret'); ok(A.satisfies('1.2.9', '~1.2.1') && !A.satisfies('1.3.0', '~1.2.1'), 'tilde');
ok(A.pickVersion(['1.0.0', '1.3.0', '2.0.0'], ['^1.0', '>=1.2']) === '1.3.0', 'pick'); ok(A.pickVersion(['1.0.0'], ['^2.0']) === null, 'pick none');

// edition policy
ok(!A.editionPolicy('apple_store').downloadCode && A.editionPolicy('apple_store').downloadContent, 'apple: content only');
ok(A.editionPolicy('android_store').downloadCode && A.editionPolicy('android_store').jsWasmOnly, 'play: JS/WASM');
ok(A.editionPolicy('ms_store').downloadCode, 'ms store');
ok(A.deliveryFor({ id: 'x', class: 'code' }, 'apple_store', []).how === 'refused', 'apple refuses unbundled code');
ok(A.deliveryFor({ id: 'x', class: 'code' }, 'apple_store', ['x']).how === 'bundled', 'apple bundled');
ok(A.deliveryFor({ id: 'x', class: 'code', firstParty: false }, 'apple_store', ['x']).how === 'refused', 'apple: outside author never');
ok(A.deliveryFor({ id: 'p', class: 'content' }, 'apple_store', []).how === 'content', 'apple: content downloads');

// fake server
const mkpkg = (id, version, extra = {}) => ({ manifest: { id, version, permissions: [], ...extra }, files: { 'main.js': 'x' }, signature: 'sig' });
const pk = {}; const bodies = {};
function addPkg(id, version, kind, needs = [], cls = 'code', extra = {}) {
  const url = `/addons/package/${id}/${version}`; const body = enc(mkpkg(id, version, extra)); bodies[url] = body;
  return { id, name: id, kind, class: cls, needs, available: true, source: 'you', pin: null, package: { url, version, sha256: sha(body) } };
}
let items = [
  addPkg('engine.network', '1.1.0', 'engine'),
  addPkg('piping', '2.4.0', 'addon'),
  addPkg('fire', '2.0.0', 'addon', [{ id: 'piping', range: '^2.0' }, { id: 'engine.network', range: '^1.0' }]),
];
let calls = 0, tamper = null, offline = false;
const fetchF = async (u) => {
  const s = String(u);
  if (offline) throw new Error('offline');
  if (s.includes('/api/v1/account/addons')) return { ok: true, status: 200, json: async () => ({ data: { items } }) };
  calls++;
  let b = bodies[s.replace(/^https?:\/\/[^/]+/, '')];
  if (!b) return { ok: false, status: 404 };
  if (tamper === s) b = enc({ evil: 1 });
  return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
};
let sigGood = true;
const trust = { sha256Hex: async (u8) => sha(u8), readPackageJson: (o) => (o && o.manifest ? { ok: true, pkg: { manifest: o.manifest, files: o.files, signature: o.signature } } : { ok: false }), verifyPackage: async () => (sigGood ? { ok: true } : { ok: false, reason: 'signature' }) };
const mem = () => { const m = new Map(); return { list: async () => [...m.values()], get: async (k) => m.get(k) || null, put: async (p) => { m.set(p.id, p); }, del: async (k) => { m.delete(k); } }; };
const packages = mem(), engines = mem();
const acc = new A.AddonsAccount({ app: 'bimcraft', edition: 'web', fetch: fetchF, trust, packages, engines });

const s = await acc.sync(); ok(s.ok && acc.items.length === 3, 'sync');
const c = acc.closure('fire'); ok(c.ok && c.order.map((i) => i.id).join() === 'engine.network,piping,fire', 'closure order engines first');
ok(!acc.closure('nope').ok, 'unknown'); 
// all-or-nothing
tamper = '/addons/package/piping/2.4.0';
let r = await acc.ensure('fire'); ok(!r.ok && r.reason === 'hash', 'tampered bytes refused'); ok((await packages.list()).length === 0 && (await engines.list()).length === 0, 'nothing written on failure');
tamper = null; sigGood = false;
r = await acc.ensure('fire'); ok(!r.ok && r.reason.startsWith('signature'), 'bad signature refused'); ok((await packages.list()).length === 0, 'nothing written (sig)');
sigGood = true;
r = await acc.ensure('fire'); ok(r.ok && r.installed.length === 3, 'ensure installs closure'); ok((await engines.get('engine.network@1.1.0')) && (await packages.get('piping')), 'stored');
const before = calls; r = await acc.ensure('fire'); ok(r.ok && calls === before && r.installed.length === 0, 'cached: no refetch');
// shared engine: second add-on needing it fetches nothing for the engine
items.push(addPkg('sprink', '1.0.0', 'addon', [{ id: 'engine.network', range: '^1.0' }]));
await acc.sync(); const b2 = calls; r = await acc.ensure('sprink'); ok(r.ok && calls === b2 + 1, 'engine shared, one copy');
// conflict
items.push(addPkg('late', '1.0.0', 'addon', [{ id: 'engine.network', range: '^2.0' }])); await acc.sync();
const cf = acc.closure('late'); ok(!cf.ok && cf.reason === 'conflict', 'conflict found'); ok(/not what late asked/.test(acc.explain(cf)), 'conflict in words');
// cycle
items.push({ ...addPkg('a', '1.0.0', 'addon', [{ id: 'b', range: '*' }]) }, addPkg('b', '1.0.0', 'addon', [{ id: 'a', range: '*' }])); await acc.sync();
ok(acc.closure('a').reason === 'cycle', 'cycle');
// offline
offline = true; const so = await acc.sync(); ok(!so.ok && so.offline && acc.items.length > 0, 'offline keeps last list');
const uo = await acc.usableOffline(); ok(uo.includes('fire') && !uo.includes('late'), 'usable offline = what the cache holds'); offline = false;
// apple refuses download, no write
const apple = new A.AddonsAccount({ app: 'bimcraft', edition: 'apple_store', fetch: fetchF, trust, packages: mem(), engines: mem(), bundledIds: ['piping', 'engine.network'] });
apple.items = items; const cb = calls; r = await apple.ensure('fire'); ok(!r.ok && calls === cb, 'apple: fire (not bundled) refused with no fetch');
r = await apple.ensure('piping'); ok(r.ok && calls === cb, 'apple: bundled needs no download');
// updates
items = items.filter((i) => !['late', 'a', 'b'].includes(i.id));
items.find((i) => i.id === 'piping').package = (() => { const p = addPkg('piping', '2.5.0', 'addon').package; return p; })();
await acc.sync(); let up = await acc.checkUpdates(); ok(up.auto.some((u) => u.id === 'piping') && !up.confirm.length, 'minor update automatic');
const itp = items.find((i) => i.id === 'piping'); itp.package = addPkg('piping', '3.0.0', 'addon').package; await acc.sync();
up = await acc.checkUpdates(); ok(up.confirm.some((u) => u.id === 'piping' && u.why === 'major'), 'major asks');
itp.package = addPkg('piping', '2.6.0', 'addon', [], 'code', { permissions: ['files'] }).package; itp.package.permissions = ['files']; await acc.sync();
up = await acc.checkUpdates(); ok(up.confirm.some((u) => u.why === 'permissions'), 'permission change asks');
itp.package = addPkg('piping', '2.5.0', 'addon').package; await acc.sync();
r = await acc.applyUpdates(['piping']); ok(r.ok && (await packages.get('piping')).manifest.version === '2.5.0', 'applied');
const rb = await acc.rollBack(['piping']); ok(rb.ok && (await packages.get('piping')).manifest.version === '2.4.0', 'roll back');
// gc: remove from list, 30 days
let t = 1000; const acc2 = new A.AddonsAccount({ app: 'x', fetch: fetchF, trust, packages: mem(), engines: mem(), now: () => t });
acc2.items = items.filter((i) => ['engine.network', 'sprink'].includes(i.id)); await acc2.ensure('sprink');
ok((await acc2.gc()).freed.length === 0, 'gc keeps needed'); 
acc2.items = []; let g = await acc2.gc(); ok(!g.freed.includes('engine.network@1.1.0'), 'engine kept while a held add-on needs it'); ok((await acc2.packages.get('sprink')), 'add-on kept within grace');
t += A.GRACE_MS + 1; g = await acc2.gc(); ok(g.freed.includes('sprink'), 'gc frees removed add-on after 30 days'); ok(g.freed.includes('engine.network@1.1.0'), 'and the engine nothing needs any more');
// file records
const doc = {}; A.recordUsed(doc, 'acoustics', '1.2'); ok(A.usedBy(doc)[0].id === 'acoustics', 'recorded');
ok(A.missingFor(doc, []).length === 1 && A.missingFor(doc, ['acoustics']).length === 0, 'missing');
ok(/This file uses acoustics 1.2/.test(A.offerText(A.missingFor(doc, []))), 'offer text'); ok(A.usedBy({ addons: { '../x': '1' } }).length === 0, 'bad id dropped');
// migration
ok(A.migrateBundled(['electrical', 'hvac', 'piping'], { on: { hvac: true }, off: { piping: 'user' } }, ['electrical'], []).join() === 'electrical,hvac', 'migration keeps what was on');
// signed out
acc.addLocal('hvac'); ok(acc.localList().length === 1, 'local list');
// FL.0 / D-FL2: the account list's field packs go to ccFields.apply
{
  const seen = []; const F = { apply: async (ids) => { seen.push(ids); return { installed: ids, removed: [], failed: [] }; } };
  items = [{ id: 'field.structural', name: 'Structural', kind: 'field', class: 'content', needs: [], available: true, source: 'you' },
    { id: 'field.../x', name: 'bad', kind: 'field', class: 'content', needs: [], available: true }, { id: 'piping', name: 'p', kind: 'addon', class: 'code', needs: [], available: true }];
  const fa = new A.AddonsAccount({ app: 'detailcraft', edition: 'web', fetch: fetchF, trust, packages: mem(), engines: mem(), fields: () => F });
  const r = await fa.sync();
  ok(r.ok && seen.length === 1 && seen[0].join() === 'field.structural', 'sync hands only valid field.* ids to ccFields.apply');
  items = [{ id: 'piping', name: 'p', kind: 'addon', class: 'code', needs: [], available: true }];
  await fa.sync(); ok(seen.length === 2 && seen[1].length === 0, 'a pack gone from the list: apply([]) so the account-installed one is removed');
  offline = true; const ro = await fa.sync(); offline = false; ok(!ro.ok && seen.length === 2, 'offline: nothing applied, nothing removed');
  const none = new A.AddonsAccount({ app: 'x', fetch: fetchF, trust, packages: mem(), engines: mem(), fields: null });
  ok((await none.sync()).fields === null, 'no Field packs panel in this app: sync still fine');
  const bad = new A.AddonsAccount({ app: 'x', fetch: fetchF, trust, packages: mem(), engines: mem(), fields: () => ({ apply: async () => { throw new Error('x'); } }) });
  ok((await bad.sync()).ok, 'apply failing never breaks sync');
}

// AL.13: updates are all-or-nothing, the tab signs in through /library/connect, and the Settings screen drives them
{
  const mk2 = () => { const pk = mem(), en = mem(); return { pk, en }; };
  const base = () => [addPkg('engine.network', '1.1.0', 'engine'), addPkg('piping', '2.4.0', 'addon'), addPkg('fire', '2.0.0', 'addon', [{ id: 'piping', range: '^2.0' }, { id: 'engine.network', range: '^1.0' }])];
  items = base();
  const { pk, en } = mk2();
  const au = new A.AddonsAccount({ app: 'bimcraft', edition: 'web', fetch: fetchF, trust, packages: pk, engines: en });
  await au.sync(); ok((await au.ensure('fire')).ok, 'AL.13: the set is installed');
  // new versions of two add-ons; the second one's bytes are wrong
  items = base();
  items.find((i) => i.id === 'piping').package = addPkg('piping', '2.5.0', 'addon').package;
  items.find((i) => i.id === 'fire').package = addPkg('fire', '2.1.0', 'addon', [{ id: 'piping', range: '^2.0' }, { id: 'engine.network', range: '^1.0' }]).package;
  await au.sync(); tamper = '/addons/package/fire/2.1.0';
  let ar = await au.applyUpdates(['piping', 'fire']);
  ok(!ar.ok && ar.id === 'fire' && ar.reason === 'hash' && ar.done.length === 0, 'AL.13: one bad file in the set refuses the whole update', JSON.stringify(ar));
  ok((await pk.get('piping')).manifest.version === '2.4.0' && (await pk.get('fire')).manifest.version === '2.0.0', 'AL.13: and nothing was changed (piping is still 2.4.0)');
  tamper = null;
  ar = await au.applyUpdates(['piping', 'fire']);
  ok(ar.ok && (await pk.get('piping')).manifest.version === '2.5.0' && (await pk.get('fire')).manifest.version === '2.1.0', 'AL.13: the whole set moves together');
  const rb2 = await au.rollBack(['piping', 'fire']); ok(rb2.ok && (await pk.get('fire')).manifest.version === '2.0.0', 'AL.13: roll back returns the whole set');
  // a write that fails halfway puts the stores back
  items = base(); items.find((i) => i.id === 'piping').package = addPkg('piping', '2.6.0', 'addon').package; items.find((i) => i.id === 'fire').package = addPkg('fire', '2.2.0', 'addon', [{ id: 'piping', range: '^2.0' }, { id: 'engine.network', range: '^1.0' }]).package;
  await au.sync();
  const real = pk.put; let puts = 0; pk.put = async (x) => { if (++puts === 2) throw new Error('quota'); return real(x); };
  ar = await au.applyUpdates(['piping', 'fire']); pk.put = real;
  ok(!ar.ok && ar.reason === 'write' && (await pk.get('piping')).manifest.version === '2.5.0' || (await pk.get('piping')).manifest.version === '2.4.0', 'AL.13: a write failing halfway restores what it had changed', JSON.stringify(ar));
  ok(!(await au.ensureMany(['nope'])).ok, 'AL.13: an unknown id refuses');

  // the tab signs in through /library/connect (same origin, this app, a real-looking token)
  const asked = []; items = base();
  const fetchH = async (u, o) => { asked.push([String(u), o && o.headers && o.headers.Authorization]); return fetchF(u, o); };
  const store = new Map(), sess = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const listeners = new Set(); const opened = [];
  const win = { location: { origin: 'https://getcadcraft.com' }, addEventListener: (_, f) => listeners.add(f), removeEventListener: (_, f) => listeners.delete(f), open: (u) => { opened.push(u); return {}; } };
  const sa = new A.AddonsAccount({ app: 'bimcraft', edition: 'web', fetch: fetchH, trust, packages: mem(), engines: mem(), session: sess, base: 'https://getcadcraft.com' });
  ok(!sa.signedIn(), 'AL.13: a tab with no token is signed out');
  const done = sa.connect(win);
  ok(opened.length === 1 && opened[0] === 'https://getcadcraft.com/library/connect?app=bimcraft', 'AL.13: Sign in opens /library/connect for this app', opened[0]);
  const tok = 'ccu_' + 'a'.repeat(40);
  for (const f of listeners) f({ origin: 'https://evil.example', data: { type: 'cadcraft-library-token', app: 'bimcraft', token: tok } });
  for (const f of listeners) f({ origin: 'https://getcadcraft.com', data: { type: 'cadcraft-library-token', app: 'cadcraft', token: tok } });
  for (const f of listeners) f({ origin: 'https://getcadcraft.com', data: { type: 'cadcraft-library-token', app: 'bimcraft', token: 'not-a-token' } });
  ok(!sa.signedIn(), 'AL.13: a message from another origin, for another app or with a malformed token is ignored');
  for (const f of listeners) f({ origin: 'https://getcadcraft.com', data: { type: 'cadcraft-library-token', app: 'bimcraft', token: tok } });
  const cr = await done;
  ok(cr.ok && sa.signedIn() && store.get('cc-addons-account:bimcraft:token') === tok && listeners.size === 0, 'AL.13: the token is kept for the tab, the listener is gone', JSON.stringify(cr));
  ok(asked.some(([u, a]) => /account\/addons/.test(u) && a === 'Bearer ' + tok), 'AL.13: and the sync that follows carries it as a Bearer token');
  const again = new A.AddonsAccount({ app: 'bimcraft', edition: 'web', fetch: fetchH, trust, session: sess });
  ok(again.signedIn(), 'AL.13: a reload of the tab finds the token again');
  const late = new A.AddonsAccount({ app: 'bimcraft', edition: 'web', fetch: fetchH, trust }); const pkgs = mem();
  late.attach({ packages: pkgs, trust: null, session: sess });
  ok(late.packages === pkgs && late.signedIn() && late.trust === trust, 'AL.13: an account made early takes the add-on host\'s store, trust check and the tab\'s token');
  ok(!(await new A.AddonsAccount({ app: 'x', fetch: null }).connect(null)).ok, 'AL.13: no window, no sign-in');

// AL.6 (stamp, note, add for a file) + AL.11 (pin, channel, automatic updates)
let a6, d1;
{
  const sent = [];
  const rec = (u, o) => { if (o && o.method === 'POST') { sent.push(JSON.parse(o.body)); return { ok: true, status: 200, json: async () => ({ data: { added: [] } }) }; } return fetchF(u, o); };
  items = base(); items.find((i) => i.id === 'piping').package = addPkg('piping', '2.5.0', 'addon').package;
  a6 = new A.AddonsAccount({ app: 'cadcraft', edition: 'web', fetch: rec, token: 'ccu_' + 'a'.repeat(24), trust, packages: mem(), engines: mem() });
  await a6.sync();
  const known = a6.items.find((i) => i.package && i.package.version);
  d1 = { entities: [{ xd: { [known.id]: { kind: '', v: 1, data: {} } } }], addons: { stale: '9' } };
  A.stampFile(d1, a6.items);
  ok(d1.addons[known.id] === known.package.version && d1.addons.stale === '9', 'AL.6: stamp records the add-ons whose data the file carries, with the listed version');
  const d2 = { entities: [{ id: 1 }] }; A.stampFile(d2, a6.items); ok(!('addons' in d2), 'AL.6: a file that uses none stays as it was');
  const d3 = { entities: [{ xd: { '../bad': { kind: '', v: 1, data: 1 } } }] }; A.stampFile(d3, a6.items); ok(!d3.addons || !d3.addons['../bad'], 'AL.6: a bad id is not recorded');
  let n = a6.noteFile(d1, []); ok(n.missing.some((m) => m.id === known.id && m.listed) && n.missing.some((m) => m.id === 'stale' && !m.listed), 'AL.6: the offer separates listed from not-on-the-list');
  ok(/This file uses .*stale 9/.test(n.text) && /nothing is lost/.test(n.text), 'AL.6: the offer says what and that nothing is lost');
  ok(a6.noteFile(d1, [known.id, 'stale']).missing.length === 0 && a6.noteFile({}, []).text === '', 'AL.6: nothing missing = no offer');
  const keep = JSON.stringify(d1.entities); a6.noteFile(d1, []); ok(JSON.stringify(d1.entities) === keep, 'AL.6: pass-through, the data is never touched');
  const r6 = await a6.addForFile([{ id: 'stale', version: '9', listed: false }]);
  ok(sent.some((b) => b.action === 'add' && b.id === 'stale') && !r6.ok && r6.failed[0].id === 'stale', 'AL.6: Add asks the account and reports what could not come');
  sent.length = 0;
  await a6.pin('piping', '2.4.0'); await a6.pin('piping', null); await a6.setChannel('piping', 'lab'); await a6.setChannel('piping', 'x');
  ok(sent[0].action === 'pin' && sent[0].version === '2.4.0' && sent[1].action === 'pin' && !('version' in sent[1]) && sent[2].channel === 'lab' && sent[3].channel === 'stable', 'AL.11: pin, unpin, channel go to the account (unknown channel = stable)');
  const noTok = new A.AddonsAccount({ app: 'cadcraft', fetch: (u, o) => ({ ok: false, status: 401, text: async () => '', json: async () => ({}) }), trust, packages: mem(), engines: mem() });
  ok((await noTok.pin('piping', '1.0.0')).signedOut === true, 'AL.11: a pin signed out says so');
}

  // the Settings screen, on a stand-in DOM
  class N { constructor(tag, d) { this.tagName = tag.toUpperCase(); this.ownerDocument = d; this.children = []; this._t = ''; this.className = ''; this.h = {}; this.attrs = {}; }
    set textContent(v) { this._t = String(v); this.children = []; } get textContent() { return this._t + this.children.map((c) => c.textContent).join(''); }
    appendChild(c) { this.children.push(c); return c; } addEventListener(e, f) { (this.h[e] ||= []).push(f); } setAttribute(k, v) { this.attrs[k] = v; }
    async click() { for (const f of this.h.click || []) await f(); } all() { return this.children.flatMap((c) => (c.all ? [c, ...c.all()] : [c])); } }
  const D = { createElement: (t) => new N(t, D), createTextNode: (x) => { const n = new N('#text', D); n._t = x; return n; } };
  const root = new N('fieldset', D);
  { const el = new N('div', D); el.hidden = true;   // AL.6 banner
    const nn = A.renderFileOffer(el, a6, d1, { have: [] }); ok(!el.hidden && /This file uses/.test(el.textContent) && nn.missing.length === 2, 'AL.6: the banner shows');
    await el.all().find((c) => c.tagName === 'BUTTON' && c._t === 'Not now').click(); ok(el.hidden, 'AL.6: Not now hides it');
    A.renderFileOffer(el, a6, {}, {}); ok(el.hidden, 'AL.6: no banner for a file that needs nothing'); }
  items = base(); items.find((i) => i.id === 'piping').package = addPkg('piping', '2.5.0', 'addon').package;
  items.find((i) => i.id === 'fire').package = addPkg('fire', '2.1.0', 'addon', [{ id: 'piping', range: '^2.0' }, { id: 'engine.network', range: '^1.0' }]).package;
  const ui = new A.AddonsAccount({ app: 'bimcraft', edition: 'web', fetch: (u, o) => (o && o.method === 'POST' ? { ok: false, status: 422, json: async () => ({ data: { dependents: ['fire'] } }) } : fetchF(u, o)), trust, packages: mem(), engines: mem() });
  await ui.sync();
  // the cache holds the old versions
  items = base(); await ui.sync(); await ui.ensure('fire');
  items = base(); items.find((i) => i.id === 'piping').package = addPkg('piping', '2.5.0', 'addon').package;
  items.find((i) => i.id === 'fire').package = addPkg('fire', '2.1.0', 'addon', [{ id: 'piping', range: '^2.0' }, { id: 'engine.network', range: '^1.0' }]).package;
  await ui.sync();
  A.renderYourAddons(root, ui, { win: null });
  const btns = () => root.all().filter((n) => n.tagName === 'BUTTON');
  const byText = (re) => btns().find((b) => re.test(b.textContent));
  ok(root.children[0].tagName === 'LEGEND' && /Your add-ons/.test(root.children[0].textContent), 'AL.13: the screen has its title');
  ok(/Sign in/.test(root.textContent), 'AL.13: a signed-out tab is offered Sign in');
  ok(root.textContent.includes('fire') && root.textContent.includes('piping') && root.textContent.includes('engine.network'), 'AL.13: the whole list is shown, engines too');
  await byText(/Check for updates/).click();
  ok(/piping: 2\.4\.0 to 2\.5\.0/.test(root.textContent) && /fire: 2\.0\.0 to 2\.1\.0/.test(root.textContent), 'AL.13: the update check lists the whole set', root.textContent.slice(0, 200));
  tamper = '/addons/package/fire/2.1.0';
  await byText(/Update all together \(2\)/).click();
  ok(/Nothing was changed: fire failed \(a file did not match its checksum\)/.test(root.textContent), 'AL.13: a failed update says nothing changed and why');
  tamper = null;
  await byText(/Update all together \(2\)/).click();
  ok(/Updated 2 together|Everything is up to date/.test(root.textContent), 'AL.13: the update goes through together', root.textContent.slice(-160));
  await byText(/Remove/).click();   // piping is the first row with a Remove? the first row is engine.network: needed by others
  ok(/is used by/.test(root.textContent), 'AL.13: Remove names what still needs an item');
}

// AL.7 (al_PART_4): sign-in without a popup (Studio, portable, SuperCad Studio) through the site's device flow
{
  const seq = [{ s: 400, j: { code: 'authorization_pending' } }, { s: 400, j: { code: 'slow_down' } }, { s: 200, j: { data: { access_token: 'ccu_' + 'a'.repeat(40), token_type: 'Bearer' } } }];
  const calls = []; let shown = null; let clock = 0;
  const f = async (url, o) => {
    calls.push(url);
    if (url.endsWith('/api/v1/device/code')) return { status: 200, json: async () => ({ data: { device_code: 'dc', user_code: 'ABCD-EFGH', verification_uri_complete: 'https://x/device?code=ABCD-EFGH', interval: 1, expires_in: 600 } }) };
    if (url.endsWith('/api/v1/device/token')) { const n = seq.shift(); return { status: n.s, json: async () => (n.s === 200 ? { data: n.j.data } : { code: n.j.code }) }; }
    if (url.includes('/api/v1/account/addons')) return { status: 200, ok: true, json: async () => ({ data: { items: [] } }) };
    return { status: 404, json: async () => ({}) };
  };
  const d = new A.AddonsAccount({ app: 'cadcraft', edition: 'desktop', base: 'https://x', fetch: f, trust, packages: mem(), engines: mem(), now: () => clock });
  const r = await d.deviceSignIn({ show: (x) => { shown = x; }, wait: async (ms) => { clock += ms; } });
  ok(r.ok && d.signedIn(), 'AL.7: device sign-in keeps the token and syncs', JSON.stringify(r));
  ok(shown && shown.code === 'ABCD-EFGH' && /device\?code=/.test(shown.url), 'AL.7: the person is told where to approve');
  ok(calls.filter((u) => u.endsWith('/token')).length === 3 && clock >= 1000 + 1000 + 6000, 'AL.7: pending is polled again, slow_down slows the polling');
  const denied = new A.AddonsAccount({ app: 'cadcraft', base: 'https://x', trust, packages: mem(), engines: mem(), now: () => 0,
    fetch: async (u) => (u.endsWith('/code') ? { status: 200, json: async () => ({ data: { device_code: 'z', user_code: 'Q', interval: 1, expires_in: 60 } }) } : { status: 400, json: async () => ({ code: 'access_denied' }) }) });
  const rd = await denied.deviceSignIn({ wait: async () => {} });
  ok(!rd.ok && rd.reason === 'denied' && !denied.signedIn(), 'AL.7: a refusal ends it with no token');
}

// AL.5 (al-loader_PART_5): the loader's engineResolver — newest cached engine that satisfies the range; none where code may not be downloaded
{
  const eng = mem();
  await eng.put({ id: 'engine.process@1.1.0', manifest: { version: '1.1.0' }, files: { 'a.js': 'x' } });
  await eng.put({ id: 'engine.process@1.3.0', manifest: { version: '1.3.0' }, files: { 'a.js': 'y' } });
  await eng.put({ id: 'engine.process@2.0.0', manifest: { version: '2.0.0' }, files: { 'a.js': 'z' } });
  const web = new A.AddonsAccount({ app: 'cadcraft', edition: 'web', trust, packages: mem(), engines: eng });
  const r = await web.engineResolver('process', '^1.0');
  ok(r && r.version === '1.3.0' && r.files['a.js'] === 'y', 'AL.5: the newest engine that satisfies ^1.0 (not 2.0.0)');
  ok((await web.engineResolver('process', '^3.0')) === null && (await web.engineResolver('mep', '*')) === null, 'AL.5: no match → null (the app’s own copy is used)');
  const apple = new A.AddonsAccount({ app: 'cadcraft', edition: 'apple_store', trust, packages: mem(), engines: eng });
  ok((await apple.engineResolver('process', '*')) === null, 'AL.9: the Apple build never hands out a downloaded engine (code is bundled, not downloaded)');
  ok(A.deliveryFor({ id: 'pid', class: 'code', firstParty: true }, 'apple_store', ['pid']).how === 'bundled' && !A.deliveryFor({ id: 'pid', class: 'code', firstParty: true }, 'apple_store', []).ok, 'AL.9: Apple runs a first-party add-on only when it is in the binary');
}


// ---- PERF.58 (2026-12-05): ?format=bin — asked only by a trust module that can read it; every other answer falls back to the JSON
{
  const T = await import('../../public_html/assets/scripts/addons-trust.js');
  const te = new TextEncoder();
  const mkBin = (manifest, files, jsonSha, signature = null, tweak = (h) => h) => {
    const list = Object.entries(files).map(([path, u8]) => ({ path, size: u8.length }));
    const head = te.encode(JSON.stringify(tweak({ format: T.PACKAGE_FORMAT, version: 2, jsonSha256: jsonSha, manifest, ...(signature ? { signature } : {}), files: list })));
    const out = new Uint8Array(9 + head.length + Object.values(files).reduce((a, u8) => a + u8.length, 0));
    out.set([0x43, 0x43, 0x41, 0x50, 2]); new DataView(out.buffer).setUint32(5, head.length); out.set(head, 9);
    let at = 9 + head.length; for (const [, u8] of Object.entries(files)) { out.set(u8, at); at += u8.length; }
    return out;
  };
  const man = { id: 'binpkg', version: '1.0.0', permissions: [] };
  const files = { 'addon.json': te.encode(JSON.stringify(man)), 'main.js': te.encode('export const a = 1;'), 'lib/b.js': te.encode('export const b = 2;') };
  const jsonBody = te.encode(JSON.stringify({ format: T.PACKAGE_FORMAT, version: 1, manifest: man, files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v).toString('base64')])), signature: { alg: 'Ed25519', key: 'k', sig: 's' } }));
  const jsonSha = sha(jsonBody);
  const bin = mkBin(man, files, jsonSha, { alg: 'Ed25519', key: 'k', sig: 's' });
  // the reader itself
  const rd = T.readPackageBinary(bin);
  ok(rd.ok && rd.jsonSha256 === jsonSha && Object.keys(rd.pkg.files).join() === 'addon.json,main.js,lib/b.js' && new TextDecoder().decode(rd.pkg.files['lib/b.js']) === 'export const b = 2;' && rd.pkg.signature.key === 'k', 'bin: readPackageBinary reads the container');
  ok(rd.pkg.files['main.js'].buffer.byteLength === rd.pkg.files['main.js'].length, 'bin: each file is a copy, not a view of the whole response (IndexedDB would keep the whole buffer)');
  const same = T.readPackageJson(JSON.parse(new TextDecoder().decode(jsonBody)));
  ok(same.ok && Object.keys(same.pkg.files).every((k) => Buffer.from(same.pkg.files[k]).equals(Buffer.from(rd.pkg.files[k]))) && Object.keys(same.pkg.files).length === Object.keys(rd.pkg.files).length, 'bin: the same files and manifest as the JSON form');
  const badTries = [
    ['wrong magic', (b) => { const c = b.slice(); c[0] = 0x58; return c; }],
    ['wrong version byte', (b) => { const c = b.slice(); c[4] = 3; return c; }],
    ['truncated', (b) => b.slice(0, b.length - 3)],
    ['trailing bytes', (b) => { const c = new Uint8Array(b.length + 1); c.set(b); return c; }],
    ['header length past the end', (b) => { const c = b.slice(); new DataView(c.buffer).setUint32(5, 0xfffffff); return c; }],
  ];
  for (const [what, f] of badTries) ok(!T.readPackageBinary(f(bin)).ok, 'bin: refused: ' + what);
  ok(!T.readPackageBinary(mkBin(man, files, jsonSha, null, (h) => { h.files[1].path = '../x.js'; return h; })).ok, 'bin: a path that climbs is refused');
  ok(!T.readPackageBinary(mkBin(man, files, jsonSha, null, (h) => { h.files[1].size = 5; return h; })).ok, 'bin: sizes that do not add up to the bytes are refused');
  ok(!T.readPackageBinary(mkBin(man, files, jsonSha, null, (h) => { h.files[2].path = 'main.js'; return h; })).ok, 'bin: a duplicate path is refused');
  ok(!T.readPackageBinary(mkBin(man, files, 'xyz')).ok, 'bin: a header without a sha256 is refused');
  // through the client
  const seen = [];
  let mode = 'bin';   // what the fake server does for ?format=bin: bin | json (an old server ignores the query) | error | offline | badhash
  const mkFetch = () => async (u) => {
    const str = String(u); seen.push(str.replace(/^https?:\/\/[^/]+/, ''));
    if (str.includes('/api/v1/account/addons')) return { ok: true, status: 200, json: async () => ({ data: { items: [{ id: 'binpkg', name: 'binpkg', kind: 'addon', class: 'code', needs: [], available: true, source: 'you', pin: null, package: { url: '/addons/package/binpkg/1.0.0', version: '1.0.0', sha256: jsonSha } }] } }) };
    const ab = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
    if (str.endsWith('?format=bin')) {
      if (mode === 'offline') throw new Error('offline');
      if (mode === 'error') return { ok: false, status: 500, headers: { get: () => 'text/html' }, arrayBuffer: async () => new ArrayBuffer(0) };
      if (mode === 'json') return { ok: true, status: 200, headers: { get: () => 'application/json' }, arrayBuffer: async () => ab(jsonBody) };
      if (mode === 'badhash') return { ok: true, status: 200, headers: { get: () => T.PACKAGE_BIN_TYPE }, arrayBuffer: async () => ab(mkBin(man, files, 'a'.repeat(64), { alg: 'Ed25519', key: 'k', sig: 's' })) };
      return { ok: true, status: 200, headers: { get: () => T.PACKAGE_BIN_TYPE }, arrayBuffer: async () => ab(bin) };
    }
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, arrayBuffer: async () => ab(jsonBody) };
  };
  const tr = { sha256Hex: async (u8) => sha(u8), readPackageJson: T.readPackageJson, readPackageBinary: T.readPackageBinary, verifyPackage: async () => ({ ok: true }) };
  const run = async (m, trust2 = tr) => { mode = m; seen.length = 0; const pk2 = mem(); const a2 = new A.AddonsAccount({ app: 'cadcraft', edition: 'web', fetch: mkFetch(), trust: trust2, packages: pk2, engines: mem() }); await a2.sync(); const r2 = await a2.ensure('binpkg'); return { r2, pk2, calls: seen.filter((x) => x.includes('/addons/package/')) }; };
  let x = await run('bin');
  ok(x.r2.ok && x.calls.length === 1 && x.calls[0] === '/addons/package/binpkg/1.0.0?format=bin', 'bin: a trust module that can read it asks ?format=bin, once, and installs');
  const stored = await x.pk2.get('binpkg');
  ok(stored && stored.files['main.js'] instanceof Uint8Array && new TextDecoder().decode(stored.files['main.js']) === 'export const a = 1;' && stored.signature.key === 'k', 'bin: what is stored is the same bytes as from the JSON form (Uint8Array per file)');
  x = await run('json'); ok(x.r2.ok && x.calls.length === 1 && x.calls[0].endsWith('?format=bin'), 'bin: a server that ignores the query and answers JSON (an old server): installs from that JSON, no second request');
  x = await run('error'); ok(x.r2.ok && x.calls.length === 2 && x.calls[1] === '/addons/package/binpkg/1.0.0', 'bin: a server error for ?format=bin falls back to the plain URL');
  x = await run('offline'); ok(x.r2.ok && x.calls.length === 2 && x.calls[1] === '/addons/package/binpkg/1.0.0', 'bin: a network failure for ?format=bin falls back to the plain URL (the copy a service worker saved under it)');
  x = await run('badhash'); ok(!x.r2.ok && x.r2.reason === 'hash', 'bin: a header whose sha256 is not the list\'s is refused (hash)');
  x = await run('bin', { ...tr, readPackageBinary: undefined }); ok(x.r2.ok && x.calls.length === 1 && x.calls[0] === '/addons/package/binpkg/1.0.0', 'bin: a trust module that cannot read it (a released build\'s frozen copy) never asks for it');
  x = await run('bin', { ...tr, verifyPackage: async () => ({ ok: false, reason: 'signature' }) }); ok(!x.r2.ok && x.r2.reason.startsWith('signature') && (await x.pk2.list()).length === 0, 'bin: the signature check still runs on a binary package, and a bad one installs nothing');
}

// 0.14 SZ.5 (Lane D): Studio's own sign-in. The page holds no token: desktopFetch goes through cadcraftDesktop.cloud.request (the shell adds the token) and only the
// add-on list, its merge and the package addresses pass (no query on a package).
{
  const seen = [];
  const desk = { cloud: { request: async (o) => { seen.push(o); if (o.path.startsWith('/api/v1/account/addons') && globalThis.__signedOut) throw new Error('signed_out: sign in'); if (globalThis.__down) throw new Error('network: down'); return { status: 200, headers: { 'content-type': 'application/json' }, body: new TextEncoder().encode('{"status":"success","data":{"items":[]}}') }; } }, account: { status: async () => ({ state: 'signed_in' }) } };
  const f = A.desktopFetch(desk);
  let r = await f('https://getcadcraft.com/api/v1/account/addons?edition=desktop&app=studio&have=hvac@0.9.0,x@1.0.0');
  ok(r.status === 200 && (await r.json()).status === 'success' && seen[0].path === '/api/v1/account/addons?edition=desktop&app=studio&have=hvac@0.9.0,x@1.0.0' && seen[0].method === 'GET', 'desktop: the list goes through cloud.request with its query');
  r = await f('/addons/package/hvac/0.9.2?format=bin');
  ok(r.status === 200 && seen[1].path === '/addons/package/hvac/0.9.2', 'desktop: a package address loses its query (the shell allows none): the plain JSON form');
  r = await f('/api/v1/account/addons/merge', { method: 'POST', body: '{"migrate":{"apps":{}}}' });
  ok(r.status === 200 && seen[2].method === 'POST' && seen[2].contentType === 'application/json' && seen[2].body === '{"migrate":{"apps":{}}}', 'desktop: the merge posts JSON');
  const n = seen.length;
  r = await f('/api/v1/account/tokens'); ok(r.status === 400 && seen.length === n, 'desktop: any other address is refused before the shell is asked');
  r = await f('/addons/package/../x/1.0.0'); ok(r.status === 400 && seen.length === n, 'desktop: no path tricks');
  globalThis.__signedOut = true; r = await f('/api/v1/account/addons?edition=desktop'); ok(r.status === 401, 'desktop: Studio signed out = 401 (no add-ons, nothing asked of the network)'); globalThis.__signedOut = false;
  globalThis.__down = true; let threw = false; try { await f('/api/v1/account/addons?edition=desktop'); } catch (e) { threw = e instanceof TypeError; } ok(threw, 'desktop: the network down = a TypeError, as fetch does (callers treat it as offline)'); globalThis.__down = false;
  // the client in a Studio window: signed-in state from the shell, the sync asks with `have`, an app window only reads the store
  const pk = {}; const store = { list: async () => Object.values(pk), get: async (id) => pk[id] || null, put: async (p) => { pk[p.id] = p; }, del: async (id) => { delete pk[id]; } };
  globalThis.location = { pathname: '/index.html' }; globalThis.window = { cadcraftDesktop: { ...desk, cloud: { request: async (o) => { seen.push(o); return { status: 200, headers: {}, body: new TextEncoder().encode(JSON.stringify({ status: 'success', data: { items: [{ id: 'hvac', kind: 'addon', class: 'code', name: 'HVAC', available: true, how: 'download', package: { url: '/addons/package/hvac/0.9.2', version: '0.9.2', sha256: 'x', size: 1 }, bytes: 5, change: 'new', serves: ['cadcraft'], needs: [] }], download: { count: 1, new: 1, updates: 0, bytes: 5 } } })) }; } } }, location: { pathname: '/index.html' } };
  const acc = new A.AddonsAccount({ app: 'studio', edition: 'desktop', base: 'https://getcadcraft.com', packages: store, engines: store, history: store, storage: { getItem: () => null, setItem: () => {} } });
  ok(acc.viaDesk === true && acc.storeOnly === false, 'desktop: the hub\'s client finds the bridge and downloads');
  ok(!acc.signedIn(), 'desktop: signed out until the shell says so');
  ok(await acc.refreshDesk() === true && acc.signedIn(), 'desktop: signed in from desk.account.status (no token held)');
  ok(acc.token === '', 'desktop: no token in the page');
  pk.hvac = { id: 'hvac', manifest: { id: 'hvac', version: '0.9.0' }, files: {} };
  const s = await acc.sync({ have: true, v: '0.14.0' });
  const q = seen[seen.length - 1].path;
  ok(s.ok && s.download && s.download.count === 1 && /[?&]have=hvac@0\.9\.0/.test(q) && /[&?]v=0\.14\.0/.test(q), 'desktop: sync({have}) sends what the store holds and brings the download summary: ' + q);
  ok(acc.isOn('hvac') && !acc.isOn('offline-help'), 'desktop: isOn(id) answers from the saved list, no network');
  ok(JSON.stringify(await acc.haveMap()) === '{"hvac":"0.9.0"}', 'desktop: haveMap');
  delete globalThis.window; delete globalThis.location;
}

// 0.14 SZ.6: one package, two ids: the list marks the second `same_as` the first; the package is fetched once and stored once, and the device needs no second download
{
  const urlsAsked = [];
  const eng = addPkg('twin-a', '1.0.0', 'addon'), twin = { ...addPkg('twin-b', '1.0.0', 'addon'), same_as: 'twin-a', bytes: 0 };
  eng.same_for = ['twin-b'];
  const fetchTwin = async (u, ...rest) => { const s = String(u); if (!s.includes('/api/v1/account/addons')) urlsAsked.push(s.replace(/^https?:\/\/[^/]+/, '')); return fetchF(u, ...rest); };
  const accT = new A.AddonsAccount({ app: 'studio', edition: 'desktop', base: 'https://getcadcraft.com', fetch: fetchTwin, trust, packages: mem(), engines: mem() });
  const keep = items; items = [eng, twin];
  await accT.sync();
  ok(accT.carrier(accT.items[1]) === accT.items[0] && accT.carrier(accT.items[0]) === null, 'twin: carrier() finds the id that carries the package');
  ok(!(await accT.cached(accT.items[1])), 'twin: nothing cached yet, so the follower is not cached either');
  let rr = await accT.ensure('twin-b');
  ok(rr.ok && urlsAsked.length === 1 && urlsAsked[0].includes('/twin-a/') && rr.installed.join() === 'twin-a@1.0.0', 'twin: asking for the follower fetches the carrier\'s package once and never the follower\'s own URL');
  ok(!!(await accT.cached(accT.items[1])) && !!(await accT.cached(accT.items[0])), 'twin: cached for both ids once the carrier is stored');
  const n = urlsAsked.length; rr = await accT.ensureMany(['twin-a', 'twin-b']);
  ok(rr.ok && urlsAsked.length === n, 'twin: ensureMany of both ids fetches nothing again');
  const accU = new A.AddonsAccount({ app: 'studio', edition: 'desktop', base: 'https://getcadcraft.com', fetch: fetchTwin, trust, packages: mem(), engines: mem() });
  await accU.sync(); urlsAsked.length = 0;
  rr = await accU.ensureMany(['twin-b', 'twin-a']);
  ok(rr.ok && urlsAsked.length === 1 && rr.installed.length === 1, 'twin: both ids asked together = one fetch, one stored copy (' + urlsAsked.length + ' fetched)');
  const dl = await accU.downloadAll();
  ok(dl.ok && urlsAsked.length === 1, 'twin: downloadAll does not fetch it again');
  ok((await accU.packages.list()).length === 1, 'twin: the store holds one package for the two ids');
  items = keep;
}

// 0.14 Studio size (Lane F): one add-on, one package per app where the apps carry different code. The list names a default package (the lead app's) and `variants` {app: package};
// a client with `apps` fetches the packages those apps need, each distinct one once, stores them under <id> and <id>@<12 of sha256>, and an app window starts ITS record.
{
  const mkv = (id, version, app, apps, tag) => {   // one variant package + its list entry
    const url = `/addons/package/${id}/${version}+${app}`; const body = enc({ manifest: { id, version, permissions: [], apps }, files: { 'main.js': tag }, signature: 'sig' }); bodies[url] = body;
    return { url, version, sha256: sha(body), size: 111, bytes: 111, signature: 'sig', apps };
  };
  const mkItem = (version) => {
    const base = addPkg('dome', version, 'addon', [], 'code', { apps: ['cadcraft'] });
    base.package.apps = ['cadcraft']; base.package.size = 500; base.size_bytes = 500;
    const vb = mkv('dome', version, 'bimcraft', ['bimcraft'], 'B' + version), vm = mkv('dome', version, 'modelcraft', ['modelcraft', 'partcraft'], 'M' + version);
    base.variants = { bimcraft: vb, modelcraft: vm, partcraft: { ...vm } };
    base.serves = ['cadcraft', 'bimcraft', 'modelcraft', 'partcraft'];
    return base;
  };
  const urls = [];
  const fetchV = async (u, ...rest) => { const sx = String(u); urls.push(sx); return fetchF(u, ...rest); };
  const keep = items; items = [mkItem('1.0.0')];
  const store = mem();
  const accV = new A.AddonsAccount({ app: 'studio', edition: 'desktop', base: 'https://getcadcraft.com', fetch: fetchV, trust, packages: store, engines: mem(), apps: ['cadcraft', 'bimcraft', 'modelcraft', 'partcraft'] });
  await accV.sync();
  ok(urls.some((x) => /apps=cadcraft,bimcraft,modelcraft,partcraft/.test(x)), 'variants: sync tells the site which apps this client has (apps=)');
  const it = accV.items[0];
  const jobs = accV.packagesFor(it);
  ok(jobs.length === 3 && jobs.map((j) => j.kind).join() === 'default,bimcraft,modelcraft', 'variants: four apps need three packages (default, bimcraft, modelcraft = partcraft): ' + jobs.map((j) => j.kind));
  ok(jobs[2].apps.join() === 'modelcraft,partcraft' && jobs[2].variantFor.join() === 'modelcraft,partcraft' && jobs[0].variantFor === null, 'variants: apps with one copy share one package; the record says which apps it is for');
  ok(jobs[1].key === 'dome@' + it.variants.bimcraft.sha256.slice(0, 12) && jobs[0].key === 'dome', 'variants: keys are <id> and <id>@<sha12>');
  accV.bundledFor = (a, id) => a === 'modelcraft' && id === 'dome';
  ok(accV.packagesFor(it).map((j) => j.kind).join() === 'default,bimcraft,partcraft' && accV.packagesFor(it)[2].apps.join() === 'partcraft', 'variants: an app that carries the add-on itself needs no package (partcraft still uses the shared one)');
  accV.bundledFor = (a) => a === 'modelcraft' || a === 'partcraft';
  ok(accV.packagesFor(it).map((j) => j.kind).join() === 'default,bimcraft', 'variants: both apps carrying it = the shared package is not needed');
  accV.bundledFor = null;
  const ms = await accV.missing(it);
  ok(ms.length === 3 && ms.reduce((a, j) => a + j.bytes, 0) === 500 + 111 + 111, 'variants: missing() = three packages, 722 bytes');
  // all-or-nothing: one bad variant leaves the store empty
  tamper = 'https://getcadcraft.com/addons/package/dome/1.0.0+modelcraft';
  let rv = await accV.ensure('dome');
  ok(!rv.ok && rv.reason === 'hash' && (await store.list()).length === 0, 'variants: one tampered variant refuses the whole add-on, nothing written');
  tamper = null; urls.length = 0;
  rv = await accV.ensure('dome');
  const fetched = urls.filter((x) => x.includes('/addons/package/')).map((x) => x.replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, ''));
  ok(rv.ok && fetched.length === 3 && new Set(fetched).size === 3, 'variants: ensure fetches each distinct package once (' + fetched.join(' ') + ')');
  const recs = await store.list();
  ok(recs.length === 3 && recs.filter((r) => r.variantOf === 'dome').length === 2 && recs.find((r) => r.id === 'dome').variantOf === undefined, 'variants: the store holds the default and two variant records (one for modelcraft + partcraft)');
  ok(!!(await accV.cached(it)) && (await accV.missing(it)).length === 0, 'variants: cached once all three are stored');
  urls.length = 0; rv = await accV.ensure('dome');
  ok(rv.ok && urls.filter((x) => x.includes('/addons/package/')).length === 0, 'variants: a second ensure fetches nothing');
  ok((await accV.recordFor(it, 'bimcraft')).manifest.apps[0] === 'bimcraft' && (await accV.recordFor(it, 'modelcraft')).files['main.js'] === 'M1.0.0' && (await accV.recordFor(it, 'partcraft')).id === (await accV.recordFor(it, 'modelcraft')).id && (await accV.recordFor(it, 'cadcraft')).id === 'dome', 'variants: each app window gets ITS record (partcraft and modelcraft the same one)');
  ok((await accV.recordFor(it, 'detailcraft')) === null, 'variants: an app the add-on does not serve gets none');
  // a single-app client fetches only its own
  const store2 = mem();
  const accM = new A.AddonsAccount({ app: 'modelcraft', edition: 'desktop', base: 'https://getcadcraft.com', fetch: fetchV, trust, packages: store2, engines: mem() });
  await accM.sync(); urls.length = 0;
  const rm = await accM.ensure('dome');
  ok(rm.ok && (await store2.list()).length === 1 && (await store2.list())[0].files['main.js'] === 'M1.0.0' && urls.filter((x) => x.includes('/addons/package/')).length === 1, 'variants: an app by itself downloads only its own variant');
  // an update: new version, new variants; the old variant records go once the new ones are in
  items = [mkItem('1.1.0')];
  await accV.sync();
  ok((await accV.missing(accV.items[0])).length === 3, 'variants: a new version is missing again');
  const upd = await accV.checkUpdates();
  ok(upd.auto.length === 1 && upd.auto[0].from === '1.0.0' && upd.auto[0].to === '1.1.0', 'variants: checkUpdates sees the new version through the variant record');
  rv = await accV.ensure('dome');
  const recs2 = await store.list();
  ok(rv.ok && recs2.length === 3 && recs2.every((r) => r.manifest.version === '1.1.0'), 'variants: after the update only the new records remain (' + recs2.map((r) => r.id.slice(0, 12)).join(',') + ')');
  const g = await accV.gc();
  ok((await store.list()).length === 3 && g.freed.length === 0, 'variants: gc keeps the variant records of a listed add-on');
  // an item without variants behaves as before
  items = [addPkg('plain', '1.0.0', 'addon')];
  const accP = new A.AddonsAccount({ app: 'bimcraft', edition: 'desktop', base: 'https://getcadcraft.com', fetch: fetchV, trust, packages: mem(), engines: mem(), apps: ['bimcraft', 'civilcraft'] });
  await accP.sync();
  ok(accP.packagesFor(accP.items[0]).length === 1 && accP.packagesFor(accP.items[0])[0].key === 'plain', 'variants: an add-on with no variants is one package under its id, whatever the apps');
  items = keep;
}

console.log(`account-client: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
