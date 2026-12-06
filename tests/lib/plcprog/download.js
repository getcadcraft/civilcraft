/* SPDX-License-Identifier: Apache-2.0 */
/**
 * download.js — getting a project into a controller (0.12 EC.18.2): the download package, the path to the SOFT PLC (stop, load, check, start, upload, compare, change
 * while running) and the files. Download to a real controller is not built here: that needs the maker's own tool and a device (see "not built" in the panel and the listing).
 *
 *   crc32(bytes | string) → number                       the CRC-32 of IEEE 802.3 / zlib (check value for "123456789" is 0xCBF43926)
 *   buildPackage(model, {cycleMs}) → { format, version, name, createdBy, files: {'project.xml', 'manifest.json'}, manifest, checksum }
 *        project.xml: the PLCopen XML (toPlcopen); manifest: the units with the CRC of each unit's declarations and body, the tasks, the variables (tags with types and
 *        addresses) and the CRC of project.xml; checksum is the CRC-32 of project.xml, as 8 hex digits
 *   checkPackage(pkg) → problems                         the checksum, the manifest against the XML, a project that compiles
 *   class SoftTarget                                     a soft controller that takes a package like a real one: connect, stop, download(pkg, {mode}), start, step(n), read, write,
 *        upload() → pkg, compare(model) → [{unit, state: same|changed|added|removed}], onlineChange(pkg) → {ok, kept, dropped}
 *        state is 'empty' | 'stopped' | 'running'. download needs a stopped target (a cold download loses all values; 'warm' keeps the values of variables that exist in both
 *        projects with the same type); onlineChange loads while running and keeps every value it can, but refuses when a unit's declarations change a variable's TYPE.
 */
import { toPlcopen, fromPlcopen, compile, start } from './model.js';
import { msg as say } from './messages.js';

const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(data) {
  const b = typeof data === 'string' ? new TextEncoder().encode(data) : data; let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const hex8 = (n) => n.toString(16).padStart(8, '0');
export const PACKAGE_FORMAT = 'cadcraft-plc-download';

export function buildPackage(model) {
  const xml = toPlcopen(model), c = compile(model), norm = fromPlcopen(xml).model, units = norm.units.map((u) => ({ name: u.name, type: u.type, lang: u.lang, crc: hex8(crc32(u.decl + '\n' + u.body)) }));
  const ctl = start(model).controller, vars = ctl.tags().map((t) => ({ path: t.path, type: t.type, address: t.address || null }));
  const manifest = { format: PACKAGE_FORMAT, version: 1, name: model.name, units, tasks: (model.tasks || []).map((t) => ({ name: t.name, interval: t.interval, priority: t.priority, program: t.program })), variables: vars, xmlCrc: hex8(crc32(xml)), problems: c.problems.filter((p) => p.severity === 'error').length };
  return { format: PACKAGE_FORMAT, version: 1, name: model.name, files: { 'project.xml': xml, 'manifest.json': JSON.stringify(manifest, null, 1) + '\n' }, manifest, checksum: hex8(crc32(xml)) };
}
export function checkPackage(pkg) {
  const out = [], bad = (code, text) => out.push({ code, severity: 'error', text });
  if (!pkg || pkg.format !== PACKAGE_FORMAT) { bad('download.format', say('plcprog.m.download.this_is_not_a_cadcraft')); return out; }
  const xml = pkg.files && pkg.files['project.xml'];
  if (typeof xml !== 'string') { bad('download.nofile', say('plcprog.m.download.the_package_has_no_project')); return out; }
  if (hex8(crc32(xml)) !== pkg.checksum) bad('download.checksum', say('plcprog.m.download.the_checksum_does_not_match'));
  let man; try { man = JSON.parse(pkg.files['manifest.json']); } catch { bad('download.manifest', say('plcprog.m.download.manifest_json_is_not_readable')); return out; }
  if (man.xmlCrc !== hex8(crc32(xml))) bad('download.manifestcrc', say('plcprog.m.download.the_manifest_was_written_for'));
  let model; try { model = fromPlcopen(xml); } catch (e) { bad('download.xml', say('plcprog.m.download.project_xml_could_not_be', { message: e.message })); return out; }
  const errs = compile(model.model).problems.filter((p) => p.severity === 'error'); for (const p of errs) bad('download.compile', say('plcprog.m.download.the_project_does_not_compile', { text: p.text }));
  return out;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export class SoftTarget {
  constructor({ name = say('plcprog.m.soft.name') } = {}) { this.name = name; this.state = 'empty'; this.pkg = null; this.model = null; this.ctl = null; this.log = []; this.downloads = 0; }
  _say(s) { this.log.push(s); }
  connect() { this._say('connected'); return { name: this.name, state: this.state, loaded: this.pkg ? this.pkg.name : null }; }
  _values() { const out = new Map(); if (!this.ctl) return out; for (const t of this.ctl.tags()) out.set(t.path, { type: t.type, value: this.ctl.read(t.path) }); return out; }
  _load(pkg, keep) {
    const problems = checkPackage(pkg); if (problems.length) return { ok: false, problems };
    const model = fromPlcopen(pkg.files['project.xml']).model, s = start(model), kept = [], dropped = [];
    if (keep) for (const [path, old] of keep) { const t = s.controller.tags().find((x) => x.path === path); if (t && t.type === old.type && old.value !== undefined && old.value !== null) { s.controller.write(path, old.value); kept.push(path); } else dropped.push(path); }
    this.pkg = pkg; this.model = model; this.ctl = s.controller; this.downloads++;
    return { ok: true, kept, dropped, problems: [] };
  }
  stop() { if (this.state === 'running') { this.state = 'stopped'; this._say('stopped'); } return this.state; }
  download(pkg, { mode = 'cold' } = {}) {
    if (this.state === 'running') return { ok: false, problems: [{ code: 'download.running', severity: 'error', text: say('plcprog.m.download.the_controller_is_running_stop') }] };
    const r = this._load(pkg, mode === 'warm' ? this._values() : null);
    if (r.ok) { this.state = 'stopped'; this._say('downloaded ' + pkg.name + ' (' + mode + ')'); }
    return r;
  }
  start() { if (this.state !== 'stopped') return false; this.state = 'running'; this._say('started'); return true; }
  step(n = 1) { if (this.state !== 'running') return 0; for (let i = 0; i < n; i++) this.ctl.step(); return n; }
  read(p) { return this.ctl ? this.ctl.read(p) : undefined; }
  write(p, v) { return this.ctl ? this.ctl.write(p, v) : false; }
  upload() { if (!this.pkg) return null; return buildPackage(this.model); }
  compare(model) {
    if (!this.model) return model.units.map((u) => ({ unit: u.name, state: 'added' }));
    const mine = new Map(this.model.units.map((u) => [u.name.toUpperCase(), u])), out = [];
    for (const u of fromPlcopen(toPlcopen(model)).model.units) {    /* both sides through the same file round trip, so only real changes show */ const o = mine.get(u.name.toUpperCase()); out.push({ unit: u.name, state: !o ? 'added' : same(crc32(o.decl + '\n' + o.body), crc32(u.decl + '\n' + u.body)) && o.lang === u.lang ? 'same' : 'changed' }); mine.delete(u.name.toUpperCase()); }
    for (const o of mine.values()) out.push({ unit: o.name, state: 'removed' });
    return out;
  }
  onlineChange(pkg) {
    if (this.state !== 'running') return { ok: false, problems: [{ code: 'download.notrunning', severity: 'error', text: say('plcprog.m.download.change_while_running_needs_a') }] };
    const before = this._values(), newModel = fromPlcopen(pkg.files['project.xml']).model, probe = start(newModel).controller.tags(), clash = [];
    for (const t of probe) { const o = before.get(t.path); if (o && o.type !== t.type) clash.push(t.path); }
    if (clash.length) return { ok: false, problems: [{ code: 'download.typechange', severity: 'error', text: say('plcprog.m.download.not_while_running_the_type', { clash: clash.join(', ') }) }] };
    const r = this._load(pkg, before); if (r.ok) this._say(say('plcprog.m.download.changed_while_running')); return r;
  }
}
