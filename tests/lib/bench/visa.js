/* SPDX-License-Identifier: Apache-2.0 */
/**
 * visa.js — instrument addresses written the VISA way ("resource strings") and how each one is reached (0.12 EC.21.2). DOM-free.
 *
 * The string forms are the ones in the public description of VISA resource names (VPP-4.3, published by the IVI Foundation); we did
 * not read the specification text itself, so `CHECKED_AGAINST_STANDARD` is false and the panel says so. Forms read and written:
 *   ASRL<n or /dev/…>[::INSTR]                      serial port
 *   GPIB<board>::<primary>[::<secondary>]::INSTR    IEEE 488.1 bus
 *   USB<board>::<vendor>::<product>::<serial>[::<interface>]::INSTR     USB test and measurement class
 *   TCPIP<board>::<host>[::<device name>]::INSTR    VXI-11 over the network     TCPIP<board>::<host>::hislip<n>[,<port>]::INSTR   HiSLIP
 *   TCPIP<board>::<host>::<port>::SOCKET            a plain TCP connection (the "raw socket" service)
 *   PXI<bus>::<device>[::<function>]::INSTR         modular instruments       PXI<board>::CHASSIS<n>::SLOT<n>[::<function>]::INSTR
 *   VXI<board>::<logical address>::INSTR
 *
 * How each is reached (route): this add-on bundles no instrument library and no driver.
 *   socket      TCPIP … SOCKET: CadCraft Studio's add-on run, one plain TCP connection (lib/buslab/driver, kind 'scpi'). Needs only Node.
 *   usbtmc      USB … INSTR on Linux where the kernel's usbtmc driver made a /dev/usbtmcN node: the run script reads and writes that node (kind 'usbtmc').
 *   visa        everything else (GPIB, serial, USB elsewhere, VXI-11, HiSLIP, modular): the person's OWN Python with the pyvisa package and a VISA
 *               library they installed, started by the run script (kind 'visa'). Nothing is downloaded; nothing is bundled.
 *   sim         a host named sim-psu, sim-dmm or sim-scope: the stand-in instruments of this add-on (no hardware).
 *   browser     in a web page without Studio none of the above except sim is possible.
 *
 *   parseResource(text) → { ok, interface, board, class, host?, port?, vendor?, product?, serial?, primary?, secondary?, normalized } | { ok: false, why }
 *   buildResource({ interface, … }) → string        route(resource, { studio, os }) → { how, needs: [...], steps: [...] }
 *   transportFor(resource, { bench, runner, script, os }) → { kind, query(cmd) }  | throws { code }
 */
import { simTransport, studioTransport } from './scpi.js';

export const CHECKED_AGAINST_STANDARD = false;
export const INTERFACES = ['ASRL', 'GPIB', 'USB', 'TCPIP', 'PXI', 'VXI'];
const hexOrDec = (s) => (/^0x[0-9a-f]+$/i.test(s) ? parseInt(s, 16) : /^\d+$/.test(s) ? Number(s) : NaN);
const bad = (why) => ({ ok: false, why });
const SIM = { 'sim-psu': 'psu', 'sim-dmm': 'dmm', 'sim-scope': 'scope' };

export function parseResource(input) {
  const text = String(input || '').trim();
  if (!text || text.length > 200 || /[\s;|&`$<>]/.test(text)) return bad('empty_or_odd');
  const parts = text.split('::'), head = /^(ASRL|GPIB|USB|TCPIP|PXI|VXI)(\d*|\/[A-Za-z0-9._\/-]*)$/i.exec(parts[0]);
  if (!head) return bad('interface');
  const iface = head[1].toUpperCase();
  let cls = 'INSTR', rest = parts.slice(1);
  const last = rest[rest.length - 1] && rest[rest.length - 1].toUpperCase();
  if (last === 'INSTR' || last === 'SOCKET' || last === 'RAW' || last === 'INTFC' || last === 'BACKPLANE') { cls = last; rest = rest.slice(0, -1); }
  const out = { ok: true, interface: iface, class: cls };
  if (iface === 'ASRL') { out.board = head[2]; if (!head[2]) return bad('serial_port'); out.port = head[2]; if (rest.length) return bad('too_many_fields'); }
  else {
    out.board = head[2] === '' ? 0 : Number(head[2]);
    if (!Number.isInteger(out.board) || out.board < 0 || out.board > 255) return bad('board');
    if (iface === 'GPIB') {
      if (cls === 'INTFC') { if (rest.length) return bad('too_many_fields'); }
      else { const p = Number(rest[0]); if (!/^\d+$/.test(rest[0] || '') || p > 30) return bad('gpib_address'); out.primary = p; if (rest[1] !== undefined) { const s = Number(rest[1]); if (!/^\d+$/.test(rest[1]) || s > 30) return bad('gpib_secondary'); out.secondary = s; } if (rest.length > 2) return bad('too_many_fields'); }
    } else if (iface === 'USB') {
      if (rest.length < 3 || rest.length > 4) return bad('usb_fields');
      const v = hexOrDec(rest[0]), p = hexOrDec(rest[1]);
      if (!(v >= 0 && v <= 0xffff) || !(p >= 0 && p <= 0xffff)) return bad('usb_ids');
      if (!/^[A-Za-z0-9._-]{1,64}$/.test(rest[2])) return bad('usb_serial');
      out.vendor = v; out.product = p; out.serial = rest[2]; if (rest[3] !== undefined) { if (!/^\d+$/.test(rest[3])) return bad('usb_interface'); out.interfaceNumber = Number(rest[3]); }
    } else if (iface === 'TCPIP') {
      const host = rest[0];
      if (!host || !/^[A-Za-z0-9.-]{1,253}$/.test(host)) return bad('host');
      out.host = host;
      if (cls === 'SOCKET') { const port = Number(rest[1]); if (!/^\d+$/.test(rest[1] || '') || port < 1 || port > 65535 || rest.length !== 2) return bad('port'); out.port = port; }
      else if (cls === 'INSTR') { const h = /^hislip(\d+)(?:,(\d+))?$/i.exec(rest[1] || ''); if (h) { out.hislip = Number(h[1]); out.port = h[2] ? Number(h[2]) : 4880; } else if (rest[1] !== undefined) { if (!/^[A-Za-z0-9_.-]{1,64}$/.test(rest[1])) return bad('device_name'); out.deviceName = rest[1]; } else out.deviceName = 'inst0'; if (rest.length > 2) return bad('too_many_fields'); }
      else return bad('class');
    } else if (iface === 'PXI') {
      const ch = /^CHASSIS(\d+)$/i.exec(rest[0] || '');
      if (ch) { const sl = /^SLOT(\d+)$/i.exec(rest[1] || ''); if (!sl) return bad('pxi_slot'); out.chassis = Number(ch[1]); out.slot = Number(sl[1]); if (rest[2] !== undefined) out.function = Number(rest[2]); }
      else { if (!/^\d+$/.test(rest[0] || '')) return bad('pxi_device'); out.device = Number(rest[0]); if (rest[1] !== undefined) { if (!/^\d+$/.test(rest[1])) return bad('pxi_function'); out.function = Number(rest[1]); } }
    } else if (iface === 'VXI') { if (!/^\d+$/.test(rest[0] || '') || Number(rest[0]) > 255) return bad('vxi_address'); out.logicalAddress = Number(rest[0]); }
  }
  out.normalized = buildResource(out);
  return out;
}
export function buildResource(r) {
  const I = r.interface, b = I === 'ASRL' ? (r.port ?? r.board ?? '') : (r.board ?? 0), cls = r.class || 'INSTR';
  switch (I) {
    case 'ASRL': return 'ASRL' + b + '::' + cls;
    case 'GPIB': return cls === 'INTFC' ? 'GPIB' + b + '::INTFC' : 'GPIB' + b + '::' + r.primary + (r.secondary !== undefined ? '::' + r.secondary : '') + '::' + cls;
    case 'USB': return 'USB' + b + '::0x' + r.vendor.toString(16).toUpperCase().padStart(4, '0') + '::0x' + r.product.toString(16).toUpperCase().padStart(4, '0') + '::' + r.serial + (r.interfaceNumber !== undefined ? '::' + r.interfaceNumber : '') + '::' + cls;
    case 'TCPIP': return cls === 'SOCKET' ? 'TCPIP' + b + '::' + r.host + '::' + r.port + '::SOCKET' : 'TCPIP' + b + '::' + r.host + '::' + (r.hislip !== undefined ? 'hislip' + r.hislip + (r.port && r.port !== 4880 ? ',' + r.port : '') : (r.deviceName || 'inst0')) + '::INSTR';
    case 'PXI': return r.chassis !== undefined ? 'PXI' + b + '::CHASSIS' + r.chassis + '::SLOT' + r.slot + (r.function !== undefined ? '::' + r.function : '') + '::INSTR' : 'PXI' + b + '::' + r.device + (r.function !== undefined ? '::' + r.function : '') + '::INSTR';
    case 'VXI': return 'VXI' + b + '::' + r.logicalAddress + '::INSTR';
    default: throw new Error('unknown interface'); /* i18n-ignore: a programming error (interface comes from parseResource) */
  }
}

export function route(resource, { studio = false, os = 'other' } = {}) {
  const r = typeof resource === 'string' ? parseResource(resource) : resource;
  if (!r.ok) return { how: 'none', needs: [], steps: [], why: r.why };
  if (r.interface === 'TCPIP' && r.host && SIM[r.host.toLowerCase()]) return { how: 'sim', instrument: SIM[r.host.toLowerCase()], needs: [], steps: [] };
  if (!studio) return { how: 'browser', needs: ['studio'], steps: [] };
  if (r.interface === 'TCPIP' && r.class === 'SOCKET') return { how: 'socket', needs: ['studio', 'node'], steps: ['socket'] };
  if (r.interface === 'USB' && r.class === 'INSTR' && os === 'linux') return { how: 'usbtmc', needs: ['studio', 'node', 'usbtmc'], steps: ['usbtmc', 'visa'] };
  return { how: 'visa', needs: ['studio', 'node', 'python', 'pyvisa'], steps: ['visa'] };
}

/** One transport (the object runSequence and the instrument tab already use) for a resource string. */
export function transportFor(resource, { bench = null, runner = null, script = null, os = 'other', timeoutMs = 3000, allowPublic = false } = {}) {
  const r = parseResource(resource);
  if (!r.ok) throw Object.assign(new Error('bad_resource'), { code: 'bad_resource', why: r.why });
  const rt = route(r, { studio: !!runner, os });
  if (rt.how === 'sim') { if (!bench) throw Object.assign(new Error('no_bench'), { code: 'no_bench' }); return simTransport(bench[rt.instrument]); }
  if (rt.how === 'browser') throw Object.assign(new Error('studio_only'), { code: 'studio_only' });
  const unwrap = (job, res) => { if (!res.ok) throw Object.assign(new Error(res.error || 'failed'), { code: res.error || 'failed' }); const a = (res.answers || [])[0] || {}; if (a.error) throw Object.assign(new Error(a.error), { code: a.error }); return a.block !== undefined ? Uint8Array.from(atob(a.block), (c) => c.charCodeAt(0)) : a.answer; };
  if (rt.how === 'socket') return studioTransport(runner, script, { host: r.host, port: r.port, timeoutMs, allowPublic });
  return { kind: 'studio-' + rt.how, async query(cmd) {
    let lastErr = null;
    for (const step of rt.steps) {
      const job = step === 'usbtmc' ? { kind: 'usbtmc', vendor: r.vendor, product: r.product, serial: r.serial, timeoutMs, commands: [cmd] } : { kind: 'visa', resource: r.normalized, timeoutMs, commands: [cmd] };
      const res = await runner.run(job, typeof script === 'function' ? await script() : script);
      try { return unwrap(job, res); } catch (e) { lastErr = e; if (step === 'usbtmc' && ['no_usbtmc', 'usbtmc_open_failed'].includes(e.code)) continue; throw e; }
    }
    throw lastErr || new Error('failed');
  } };
}
