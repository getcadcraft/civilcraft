/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: cc-sc is a standalone library; its errors are codes (the app words them). */
/**
 * binary.js — cc-sc: the tagged binary values of a .sc body record ("SCBREP05" + one value), read from bounded, untrusted
 * bytes. Tags: 0 null, 1 false, 2 true, 3 i64, 4 u64, 5 f64, 6 UTF-8 string, 7 array, 8 object; numbers are 8
 * little-endian bytes, counts u32. `skip` names object keys of the top two levels whose value is checked and passed over
 * without being built (a body's modeling history is most of its bytes and is not needed to show it).
 */
import { fail } from './eval.js';

export const MAX_BODY_BYTES = 256 * 1024 * 1024;
const MAX_VALUES = 20000000, MAX_ITEMS = 1000000, MAX_STRING = 1 << 20, MAX_DEPTH = 48;
const utf8 = new TextDecoder('utf-8', { fatal: true });

export function readValue(bytes, at = 0, { skip = null } = {}) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length;
  let p = at, budget = MAX_VALUES;
  const need = (n) => { if (p + n > end) fail('ccsc.err.truncated'); };
  const u32 = () => { need(4); const n = dv.getUint32(p, true); p += 4; return n; };
  const keys = new Map();   // short strings repeat in their millions: decode each once
  const str = () => {
    const n = u32();
    if (n > MAX_STRING) fail('ccsc.err.budget');
    need(n);
    if (n <= 24) {
      let s = '', ascii = true;
      for (let i = 0; i < n; i++) { const c = bytes[p + i]; if (c > 127) { ascii = false; break; } s += String.fromCharCode(c); }
      if (ascii) { p += n; const k = keys.get(s); if (k !== undefined) return k; if (keys.size < 5000) keys.set(s, s); return s; }
    }
    let s;
    try { s = utf8.decode(bytes.subarray(p, p + n)); } catch { fail('ccsc.err.bad_value'); }
    p += n;
    return s;
  };
  const count = () => { const n = u32(); if (n > MAX_ITEMS || n > end - p) fail('ccsc.err.budget'); return n; };
  const value = (depth, quiet) => {
    if (depth > MAX_DEPTH || --budget < 0) fail('ccsc.err.budget');
    need(1);
    const tag = bytes[p++];
    switch (tag) {
      case 0: return null;
      case 1: return false;
      case 2: return true;
      case 3: case 4: { need(8); const lo = dv.getUint32(p, true), hi = tag === 3 ? dv.getInt32(p + 4, true) : dv.getUint32(p + 4, true); p += 8; return hi * 4294967296 + lo; }
      case 5: { need(8); const x = dv.getFloat64(p, true); p += 8; if (!Number.isFinite(x)) fail('ccsc.err.bad_value'); return x; }
      case 6: if (quiet) { const n = u32(); if (n > MAX_STRING) fail('ccsc.err.budget'); need(n); p += n; return null; } return str();
      case 7: {
        const n = count();
        if (quiet) { for (let i = 0; i < n; i++) value(depth + 1, true); return null; }
        const a = new Array(n);
        for (let i = 0; i < n; i++) a[i] = value(depth + 1, false);
        return a;
      }
      case 8: {
        const n = count();
        const o = quiet ? null : {};
        for (let i = 0; i < n; i++) {
          const k = str();
          if (quiet) { value(depth + 1, true); continue; }
          if (k === '__proto__' || Object.prototype.hasOwnProperty.call(o, k)) fail('ccsc.err.bad_value');
          o[k] = value(depth + 1, skip !== null && depth <= 1 && skip.has(k));
        }
        return o;
      }
      default: return fail('ccsc.err.bad_value');
    }
  };
  const v = value(0, false);
  return { value: v, end: p };
}
