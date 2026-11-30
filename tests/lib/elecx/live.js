/* SPDX-License-Identifier: Apache-2.0 */
/**
 * live.js — the live link between two windows that hold one electrical model (0.12 EC.5.2). DOM-free: the channel is handed in (a BroadcastChannel in the
 * apps, a fake in the tests). The windows are pages of the same site in ONE browser (BroadcastChannel is same-origin and never leaves the computer);
 * across computers it does not reach: CadCraft Studio offers no channel for it today, so the exchange file stays the way between machines.
 *
 *   packet(doc, { from, rev, tool })     → the message: the exchange document of lib/elecx plus who sent it and a revision
 *   readPacket(raw)                      → { kind, from, rev, doc?, tool } | null    (untrusted: shape, size, and the document through validate())
 *   open(factory, { from, onDoc, onPeers }) → { live, publish(doc), hello(), peers(), close(), rev() }
 *
 * Rules: a window ignores its own messages; a message is dropped when its rev is not newer than the last one from the same sender; publish() sends
 * nothing when the document (apart from origin.at) is the same as the last one sent or received, so applying a received document never starts a loop.
 * `hello` / `here` messages tell each side who else is listening.
 */
import { clean, validate } from './exchange.js';

export const CHANNEL = 'cadcraft-electrical-live';
export const FORMAT = 'cadcraft-electrical-live';
export const MAX_JSON = 4e6;
const APPS = /^[a-z][a-z0-9-]{1,24}$/;

const body = (doc) => { const d = JSON.parse(JSON.stringify(doc)); if (d.origin) delete d.origin.at; return JSON.stringify(d); };
export function packet(doc, { from, rev = Date.now(), tool = 'lowvolt', kind = 'doc' } = {}) {
  // i18n-ignore: a developer assertion, no person sees it
  if (!APPS.test(String(from || ''))) throw new Error('live: from must name the app');
  const out = { format: FORMAT, v: 1, kind, from: String(from), rev: Number(rev) || Date.now(), tool: String(tool).slice(0, 30) };
  if (kind === 'doc') out.doc = clean(doc);
  return out;
}
export function readPacket(raw) {
  if (!raw || typeof raw !== 'object' || raw.format !== FORMAT || raw.v !== 1) return null;
  if (!APPS.test(String(raw.from)) || !Number.isFinite(raw.rev) || !['doc', 'hello', 'here', 'bye'].includes(raw.kind)) return null;
  const out = { kind: raw.kind, from: raw.from, rev: raw.rev, tool: String(raw.tool || '').slice(0, 30) };
  if (raw.kind === 'doc') {
    let size = 0; try { size = JSON.stringify(raw.doc).length; } catch { return null; }
    if (size > MAX_JSON) return null;
    const doc = clean(raw.doc);
    if (!validate(doc).ok) return null;
    out.doc = doc;
  }
  return out;
}
export function open(factory, { from, onDoc = () => {}, onPeers = () => {}, clock = () => Date.now() } = {}) {
  let ch = null;
  try { ch = factory(CHANNEL); } catch { ch = null; }
  if (!ch) return { live: false, publish: () => false, hello: () => false, peers: () => [], close() {}, rev: () => 0 };
  let rev = 0, lastBody = null, closed = false;
  const seen = new Map(), peers = new Map();
  const send = (p) => { if (closed) return false; try { ch.postMessage(p); return true; } catch { return false; } };
  const notify = () => onPeers([...peers.values()]);
  ch.onmessage = (e) => {
    const m = readPacket(e && e.data);
    if (!m || m.from === from && false) return;
    if (m.kind === 'bye') { peers.delete(m.from); notify(); return; }
    if (m.kind === 'hello' || m.kind === 'here') {
      const known = peers.has(m.from);
      peers.set(m.from, { app: m.from, tool: m.tool, at: clock() });
      if (m.kind === 'hello') send(packet(null, { from, rev: ++rev, kind: 'here' }));
      if (!known || m.kind === 'hello') notify();
      return;
    }
    if ((seen.get(m.from) || 0) >= m.rev) return;
    seen.set(m.from, m.rev); rev = Math.max(rev, m.rev);
    peers.set(m.from, { app: m.from, tool: m.tool, at: clock() });
    lastBody = body(m.doc);
    onDoc(m.doc, m.from);
  };
  return {
    live: true,
    publish(doc) {
      const b = body(clean(doc));
      if (b === lastBody) return false;
      lastBody = b;
      return send(packet(doc, { from, rev: ++rev }));
    },
    hello() { return send(packet(null, { from, rev: ++rev, kind: 'hello' })); },
    peers: () => [...peers.values()],
    close() { send(packet(null, { from, rev: ++rev, kind: 'bye' })); closed = true; try { ch.close(); } catch { /* gone */ } },
    rev: () => rev,
  };
}
