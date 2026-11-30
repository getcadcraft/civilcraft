/* SPDX-License-Identifier: Apache-2.0 */
/** bytes.js — hex text and byte helpers for lib/bus (0.12 EC.20). DOM-free, no imports. */
import { msg } from './messages.js';
export function parseHex(text) {
  const s = String(text || '').replace(/0x/gi, '').replace(/[^0-9a-fA-F]/g, '');
  if (s.length % 2) throw new Error(msg('busanalysis.m.bytes.odd_number_of_hex_digits'));
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
  return out;
}
export const toHex = (bytes, sep = ' ') => Array.from(bytes, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(sep);
export const concat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
export const u16be = (v) => [(v >> 8) & 255, v & 255];
export const u32be = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
/** An unsigned whole number as `n` bytes, most significant first. */
export const uBe = (v, n) => { const out = []; let x = BigInt(v); for (let i = 0; i < n; i++) { out.unshift(Number(x & 255n)); x >>= 8n; } return out; };
export const fromBe = (bytes) => { let v = 0; for (const b of bytes) v = v * 256 + b; return v; };
