/* SPDX-License-Identifier: Apache-2.0 */
/**
 * owndata.js — "Your own data" (0.12 EC.23): a person opens a file they made from their OWN copy of a standard (or any figures they hold), an add-on's parser
 * reads it, and it is kept as the person's own private data that the add-on (and the same add-on in another app, on another computer) reads again.
 * We never ship the standard's figures; this module only moves the person's own text. DOM-free; the block for a panel is panel.js, the account backend over the host API is host.js.
 *
 * FORMATS (a registry; each add-on registers the formats it reads, with the parser it already has):
 *   registerFormat({ format, version, addon, label, accept: ['.json', '.txt'], parse(input, fileName) → { ok, name, text | value, summary: [short lines], problems: [{ line, message, code? }] }, describe(payload) → [lines] })
 *     `input` is the text of a file (or, for a set kept with a `value`, that value). `format` names the grammar ('cadcraft-eye-mask'), `version` the newest grammar version it reads.
 *   parseOwn(format, input, fileName) → the parser's answer made safe: never throws, size checked, exactly one of text / value, problems capped.
 *
 * STORE (createStore({ backend })):
 *   list(format) → [{ id, name, format, sourceName, description, updatedAt, where }]
 *   keep(format, parsed, { name, sourceName, source: { title, edition, note }, id? }) → { id, where, fellBack }      id = a new version of a kept set
 *   open(id) → { id, name, format, version, source, text | value, summary, problems: [] }   what comes back from a backend is ALWAYS parsed again; nothing stored is trusted
 *   rename(id, name) · remove(id) · where() → 'account' | 'device' · note() → '' | 'signedout' | 'closed' (why the device is in use) · fileOf(opened) → { name, text, type } (the same text the parser reads)
 *   Errors carry `.code`: 'format' 'version' 'bad' 'size' 'empty' 'storage' 'closed' 'signin' 'server' 'network' 'missing'.
 *
 * BACKENDS (one interface: where(), list(format), get(id) → { name, block }, put({ id?, name, description, sourceName, block }) → { id }, remove(id), rename?(id, name)):
 *   deviceBackend(kv)        this browser only; kv = { get(key), set(key, value) → false on failure } (the add-on's api.storage)
 *   memoryBackend()          for tests
 *   autoBackend({ account, device })   the account when signed in and "My objects" accepts it, else the device; a refusal falls to the device and says so (note())
 * The block kept is { format, version, addon, source: { title, edition, note }, text | value }, at most MAX_BYTES (2 MB) as JSON.
 */
export const MAX_BYTES = 2 * 1024 * 1024;
export const FORMAT_RE = /^[a-z][a-z0-9-]{2,60}$/;
const MAX_PROBLEMS = 50;

const registry = new Map();
const enc = typeof TextEncoder === 'function' ? new TextEncoder() : null;
export const byteLength = (s) => (enc ? enc.encode(String(s)).length : unescape(encodeURIComponent(String(s))).length);
const clip = (v, n) => (v === null || v === undefined ? '' : String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n));
const fail = (code, message) => Object.assign(new Error(message || code), { code });

export function registerFormat(def) {
  // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
  if (!def || typeof def !== 'object') throw new TypeError('registerFormat: a definition');
  if (!FORMAT_RE.test(String(def.format))) throw new TypeError('registerFormat: format');
  if (!Number.isInteger(def.version) || def.version < 1) throw new TypeError('registerFormat: version');
  if (typeof def.parse !== 'function') throw new TypeError('registerFormat: parse');
  // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
  if (!/^[a-z][a-z0-9-]{2,59}$/.test(String(def.addon))) throw new TypeError('registerFormat: addon (3 to 60 characters: a letter, then letters, digits or dashes, as the Library keeps it)');
  const accept = (Array.isArray(def.accept) && def.accept.length ? def.accept : ['.txt']).map(String);
  if (accept.some((x) => !/^\.[a-z0-9]{1,8}$/i.test(x))) throw new TypeError('registerFormat: accept');
  const d = Object.freeze({ format: def.format, version: def.version, addon: def.addon, label: String(def.label || def.format), accept: Object.freeze(accept), parse: def.parse, describe: typeof def.describe === 'function' ? def.describe : null });
  registry.set(d.format, d);
  return d;
}
export const getFormat = (format) => registry.get(format) || null;
export const formats = () => [...registry.values()];
export const unregisterFormat = (format) => registry.delete(format);

/** Run a format's parser on a text (or a kept value) and make the answer safe. Never throws. */
export function parseOwn(format, input, fileName = '') {
  const def = registry.get(format);
  const no = (code, message, line = 0) => ({ ok: false, name: '', summary: [], problems: [{ line, message, code }] });
  // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
  if (!def) return no('format', 'unknown format ' + clip(format, 60));
  const isText = typeof input === 'string';
  if (isText) input = input.replace(/^\uFEFF/, '');
  // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
  let size; try { size = byteLength(isText ? input : JSON.stringify(input)); } catch { return no('bad', 'not readable'); }
  // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
  if (size > MAX_BYTES) return no('size', 'larger than 2 MB');
  let r;
  // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
  try { r = def.parse(input, clip(fileName, 200)); } catch (e) { return no('parse', 'the reader stopped: ' + clip(e && e.message, 120)); }
  // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
  if (!r || typeof r !== 'object') return no('parse', 'the reader gave nothing');
  const problems = (Array.isArray(r.problems) ? r.problems : []).slice(0, MAX_PROBLEMS).map((p) => ({ line: Number.isInteger(p && p.line) && p.line > 0 ? p.line : 0, message: clip(p && p.message, 300), code: p && p.code ? clip(p.code, 40) : '', ...(p && p.about !== undefined ? { about: clip(p.about, 80) } : {}) }));
  const summary = (Array.isArray(r.summary) ? r.summary : []).slice(0, 12).map((s) => clip(s, 200));
  const hasText = typeof r.text === 'string', hasValue = r.value !== undefined && r.value !== null;
  let ok = !!r.ok;
  // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
  if (ok && hasText === hasValue) { ok = false; problems.push({ line: 0, message: 'the reader must give exactly one of text or value', code: 'parse' }); }
  const out = { ok, name: clip(r.name, 160), summary, problems };
  if (hasText && !hasValue) out.text = r.text; else if (hasValue && !hasText) out.value = r.value;
  return out;
}

const slug = (s) => String(s || 'data').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'data';

export function createStore({ backend, now = Date.now } = {}) {
  // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
  if (!backend) throw new TypeError('createStore: a backend');
  const store = {
    where: () => backend.where(),
    note: () => (typeof backend.note === 'function' ? backend.note() : ''),
    async list(format) {
      const rows = await backend.list(format);
      return (Array.isArray(rows) ? rows : []).filter((r) => r && r.id && (!r.format || r.format === format)).map((r) => ({ id: String(r.id), name: clip(r.name, 160), format, sourceName: clip(r.sourceName, 160), description: clip(r.description, 300), updatedAt: r.updatedAt || null, where: r.where || backend.where() }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    async keep(format, parsed, { name = '', sourceName = '', source = {}, id = '' } = {}) {
      const def = registry.get(format);
      // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
      if (!def) throw fail('format', 'unknown format');
      // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
      if (!parsed || !parsed.ok) throw fail('bad', 'the file was not read');
      const hasText = typeof parsed.text === 'string', hasValue = parsed.value !== undefined && parsed.value !== null;
      // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
      if (hasText === hasValue) throw fail('bad', 'exactly one of text or value');
      const block = { format, version: def.version, addon: def.addon, source: { title: clip(source && source.title, 200), edition: clip(source && source.edition, 100), note: clip(source && source.note, 400) } };
      if (hasText) block.text = parsed.text; else block.value = parsed.value;
      // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
      if (byteLength(JSON.stringify(block)) > MAX_BYTES) throw fail('size', 'larger than 2 MB');
      const nm = clip(name || parsed.name || sourceName || def.label, 160).trim() || def.label;
      const r = await backend.put({ id: id ? String(id) : '', name: nm, description: clip(parsed.summary.join('; '), 300), sourceName: clip(sourceName, 160), block, at: now() });
      return { id: r.id, where: r.where || backend.where(), fellBack: !!r.fellBack };
    },
    async open(id) {
      const got = await backend.get(String(id));
      const block = got && got.block;
      // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
      if (!block || typeof block !== 'object') throw fail('missing', 'nothing kept under that id');
      const def = registry.get(block.format);
      // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
      if (!def) throw fail('format', 'no reader for ' + clip(block.format, 60));
      // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
      if (!Number.isInteger(block.version) || block.version > def.version) throw fail('version', 'a newer version of the format');
      const hasText = 'text' in block, hasValue = 'value' in block;
      // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
      if (hasText === hasValue) throw fail('bad', 'exactly one of text or value');
      const name = clip(got.name, 160);
      const r = parseOwn(block.format, hasText ? block.text : block.value, name);   // never trusted: read again
      // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
      if (!r.ok) throw Object.assign(fail('bad', r.problems[0] ? r.problems[0].message : 'not readable'), { problems: r.problems });
      const src = block.source && typeof block.source === 'object' ? block.source : {};
      const out = { id: String(id), name: name || r.name, format: block.format, version: block.version, source: { title: clip(src.title, 200), edition: clip(src.edition, 100), note: clip(src.note, 400) }, summary: r.summary, problems: r.problems };
      if (typeof r.text === 'string') out.text = r.text; else out.value = r.value;
      return out;
    },
    async rename(id, name) {
      const nm = clip(name, 160).trim();
      if (!nm) throw fail('empty', 'a name');
      if (typeof backend.rename === 'function') return backend.rename(String(id), nm);
      const got = await backend.get(String(id));
      if (!got || !got.block) throw fail('missing');
      return backend.put({ id: String(id), name: nm, description: got.description || '', sourceName: got.sourceName || '', block: got.block, at: now() });
    },
    remove: (id) => backend.remove(String(id)),
    /** The kept set as a file: the same text the parser reads, so nothing is locked into the account. */
    fileOf(opened) {
      const def = registry.get(opened.format);
      const ext = def ? def.accept[0] : '.txt';
      const text = typeof opened.text === 'string' ? opened.text : JSON.stringify(opened.value, null, 1) + '\n';
      return { name: slug(opened.name) + ext, text, type: ext === '.json' || typeof opened.value !== 'undefined' ? 'application/json' : 'text/plain' };
    },
  };
  return store;
}

// ------------------------------------------------------------------------------------------------ backends
const uid = () => 'od' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const copy = (o) => JSON.parse(JSON.stringify(o));

/** This browser only. kv = the add-on's api.storage ({ get, set → false when the browser refuses }). */
export function deviceBackend(kv, { key = 'owndata' } = {}) {
  const read = () => { let v = null; try { v = kv.get(key); } catch { v = null; } return v && Array.isArray(v.sets) ? v.sets.filter((s) => s && typeof s.id === 'string' && s.block && typeof s.block === 'object') : []; };
  // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
  const write = (sets) => { let ok = false; try { ok = kv.set(key, { v: 1, sets }) !== false; } catch { ok = false; } if (!ok) throw fail('storage', 'this browser would not keep it (its storage is full or blocked)'); };
  return {
    where: () => 'device',
    async list(format) { return read().filter((s) => !format || (s.block && s.block.format === format)).map((s) => ({ id: s.id, name: s.name, format: s.block.format, sourceName: s.sourceName, description: s.description, updatedAt: s.updatedAt })); },
    async get(id) { const s = read().find((x) => x.id === id); return s ? { name: s.name, block: copy(s.block), description: s.description, sourceName: s.sourceName } : null; },
    async put({ id, name, description, sourceName, block, at }) {
      const sets = read(), i = id ? sets.findIndex((x) => x.id === id) : -1, rec = { id: i >= 0 ? id : uid(), name, description, sourceName, updatedAt: at || Date.now(), block: copy(block) };
      if (i >= 0) sets[i] = rec; else sets.push(rec);
      write(sets);
      return { id: rec.id, where: 'device' };
    },
    async remove(id) { write(read().filter((x) => x.id !== id)); },
  };
}

/** A device backend over a plain object, for tests. */
export function memoryBackend() {
  const m = new Map();
  return deviceBackend({ get: (k) => (m.has(k) ? copy(m.get(k)) : null), set: (k, v) => { m.set(k, copy(v)); return true; } });
}

/**
 * The account when the person is signed in and "My objects" accepts the set, else this device. A save the account refuses ("closed": My objects is not open yet)
 * or cannot take for want of a sign-in falls to the device at once; that is said by note() and by `fellBack` on the result. Ids carry their place: 'a:' account, 'd:' device.
 */
export function autoBackend({ account = null, device }) {
  let closed = false, refusedSignin = false;
  const signedIn = () => !!(account && typeof account.signedIn === 'function' && account.signedIn());
  const usable = () => signedIn() && !closed && !refusedSignin;
  const tag = (rows, where) => rows.map((r) => ({ ...r, id: (where === 'account' ? 'a:' : 'd:') + r.id, where }));
  const refusal = (e) => { if (e && e.code === 'closed') { closed = true; return true; } if (e && e.code === 'signin') { refusedSignin = true; return true; } return false; };
  return {
    where: () => (usable() ? 'account' : 'device'),
    note: () => (!account || !signedIn() || refusedSignin ? 'signedout' : closed ? 'closed' : ''),
    reset() { closed = false; refusedSignin = false; },
    async list(format) {
      let rows = [];
      if (usable()) { try { rows = tag(await account.list(format), 'account'); } catch (e) { if (!refusal(e)) throw e; } }
      return [...rows, ...tag(await device.list(format), 'device')];
    },
    async get(id) {
      // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
      if (id.startsWith('a:')) { if (!account) throw fail('signin', 'not signed in'); return account.get(id.slice(2)); }
      return device.get(id.replace(/^d:/, ''));
    },
    async put(rec) {
      const wasAccount = rec.id.startsWith('a:'), id = rec.id.replace(/^[ad]:/, '');
      if (usable() && (wasAccount || !rec.id)) {
        try { const r = await account.put({ ...rec, id: wasAccount ? id : '' }); return { id: 'a:' + r.id, where: 'account' }; }
        catch (e) { if (!refusal(e)) throw e; /* falls to the device below */ }
        const r = await device.put({ ...rec, id: '' });
        return { id: 'd:' + r.id, where: 'device', fellBack: true };
      }
      const r = await device.put({ ...rec, id: wasAccount ? '' : id });
      return { id: 'd:' + r.id, where: 'device' };
    },
    async remove(id) {
      // i18n-ignore: a detail for developers; the person reads the owndata.err.* text of the code
      if (id.startsWith('a:')) { if (!account) throw fail('signin', 'not signed in'); return account.remove(id.slice(2)); }
      return device.remove(id.replace(/^d:/, ''));
    },
  };
}
