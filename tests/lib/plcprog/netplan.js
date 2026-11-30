/* SPDX-License-Identifier: Apache-2.0 */
/**
 * netplan.js — plant network planning (0.12 EC.18.2): devices and links, the cyclic traffic between devices, and what each link carries and how long a frame takes.
 * A planning aid for switched Ethernet at the sizes of a machine or a line. It does not model queues, VLANs or a vendor's protocol, and it replaces no vendor tool.
 *
 *   planNetwork({ nodes: [{name, kind: 'plc'|'io'|'drive'|'hmi'|'scada'|'switch', latencyUs?}], links: [{a, b, speed = 100 (Mb/s), length = 10 (m), medium = 'copper'|'fiber'}],
 *                 flows: [{from, to, bytes, everyMs, name?}], options: {ring: false, switchLatencyUs = 5, rootNode?} }) → { paths, links, flows, problems, blocked }
 *   Frame time on a link: an Ethernet frame carries the payload (at least 46 bytes) plus 14 bytes header, 4 bytes frame check, 8 bytes preamble and 12 bytes gap: 38 bytes in
 *   all around the payload (IEEE 802.3 framing, as widely published). The bits of a frame over the link speed give its time on the wire; the traffic of a flow on a link is
 *   frame bits per period; a link's load is the sum of its flows over its speed. Both directions are counted on every link on the path (a worst case: the figure for the busier direction
 *   is what matters, and cyclic exchange runs both ways).
 *   Propagation: 5 ns per metre (about two thirds of the speed of light, copper and fiber alike: a commonly used planning figure). Store-and-forward switches add one frame time per hop plus
 *   switchLatencyUs (a setting, 5 µs: NOT from a data sheet). Copper links over 100 m are flagged (the reach of 100BASE-TX and 1000BASE-T twisted pair in IEEE 802.3).
 *   Paths follow the fewest switches; in a ring (options.ring) one link is blocked as a spanning-tree protocol would do (the one farthest from the root) and `blocked` names it.
 *   Checks: a link at or above 50 % load is a warning and 100 % an error; a flow whose end-to-end latency is above its period is an error; a flow with no path is an error.
 */
import { msg as say } from './messages.js';
const OVERHEAD = 38, MIN_PAYLOAD = 46, NS_PER_M = 5;
export const frameBits = (bytes) => (Math.max(MIN_PAYLOAD, bytes) + OVERHEAD) * 8;

export function planNetwork({ nodes = [], links = [], flows = [], options = {} } = {}) {
  const problems = [], byName = new Map(nodes.map((n) => [n.name, n])), swLat = (options.switchLatencyUs ?? 5);
  const bad = (code, severity, text) => problems.push({ code, severity, text });
  const L = links.map((l, i) => ({ id: i, a: l.a, b: l.b, speed: l.speed || 100, length: l.length ?? 10, medium: l.medium || 'copper', flows: [], bitsPerS: 0 }));
  for (const l of L) { if (!byName.has(l.a) || !byName.has(l.b)) bad('net.node', 'error', say('plcprog.m.netplan.link_to_names_a_device', { a: l.a, b: l.b })); if (l.medium === 'copper' && l.length > 100) bad('net.reach', 'warning', say('plcprog.m.netplan.the_copper_link_to_is', { a: l.a, b: l.b, length: l.length })); }
  // a ring: block the link farthest from the root (the BFS tree leaves exactly one link out in a plain ring)
  let blocked = null; const root = options.rootNode || (nodes.find((n) => n.kind === 'switch') || nodes[0] || {}).name;
  const adj = (skip) => { const m = new Map(nodes.map((n) => [n.name, []])); for (const l of L) { if (l === skip || !m.has(l.a) || !m.has(l.b)) continue; m.get(l.a).push([l.b, l]); m.get(l.b).push([l.a, l]); } return m; };
  const bfs = (m, from) => { const dist = new Map([[from, 0]]), prev = new Map(), q = [from]; while (q.length) { const x = q.shift(); for (const [y, l] of m.get(x) || []) if (!dist.has(y)) { dist.set(y, dist.get(x) + 1); prev.set(y, [x, l]); q.push(y); } } return { dist, prev }; };
  if (options.ring && root) {
    const t = bfs(adj(null), root), treeLinks = new Set([...t.prev.values()].map((p) => p[1]));
    const extra = L.filter((l) => !treeLinks.has(l));
    if (extra.length) { extra.sort((x, y) => Math.max(t.dist.get(y.a) ?? 0, t.dist.get(y.b) ?? 0) - Math.max(t.dist.get(x.a) ?? 0, t.dist.get(x.b) ?? 0)); blocked = extra.map((l) => l.a + ' to ' + l.b); for (const l of extra) l.blocked = true; }
  }
  const active = adj(null); if (blocked) { for (const l of L) if (l.blocked) { active.set(l.a, active.get(l.a).filter(([, x]) => x !== l)); active.set(l.b, active.get(l.b).filter(([, x]) => x !== l)); } }
  const outFlows = [];
  for (const f of flows) {
    const name = f.name || f.from + ' to ' + f.to, bits = frameBits(f.bytes), period = f.everyMs / 1000;
    if (!byName.has(f.from) || !byName.has(f.to)) { bad('net.node', 'error', say('plcprog.m.netplan.the_flow_names_a_device', { name })); continue; }
    if (!(period > 0)) { bad('net.period', 'error', say('plcprog.m.netplan.the_flow_needs_a_period', { name })); continue; }
    const t = bfs(active, f.from); if (!t.dist.has(f.to)) { bad('net.path', 'error', say('plcprog.m.netplan.there_is_no_path_for', { name })); outFlows.push({ name, ok: false }); continue; }
    const path = []; let at = f.to; while (at !== f.from) { const [p, l] = t.prev.get(at); path.unshift({ link: l, from: p, to: at }); at = p; }
    let ns = 0, hops = 0;
    for (const h of path) { h.link.flows.push(name); h.link.bitsPerS += bits / period; const tx = bits / (h.link.speed * 1e6) * 1e9; ns += tx + h.link.length * NS_PER_M; if (byName.get(h.to).kind === 'switch' && h.to !== f.to) { ns += swLat * 1000; hops++; } }
    // store and forward: the frame is received completely before it leaves a switch, which the per-link transmission time above already counts once per link
    const latencyUs = ns / 1000;
    outFlows.push({ name, ok: true, frameBits: bits, path: path.map((h) => h.from + ' > ' + h.to), hops, latencyUs, periodMs: f.everyMs, headroom: f.everyMs * 1000 - latencyUs });
    if (latencyUs > f.everyMs * 1000) bad('net.latency', 'error', say('plcprog.m.netplan.the_flow_needs_us_to', { name, latencyUs: latencyUs.toFixed(1), everyMs: f.everyMs }));
  }
  const outLinks = L.map((l) => { const load = l.bitsPerS / (l.speed * 1e6); if (load >= 1) bad('net.load', 'error', say('plcprog.m.netplan.the_link_to_is_loaded', { a: l.a, b: l.b, load: (load * 100).toFixed(1) })); else if (load >= 0.5) bad('net.load', 'warning', say('plcprog.m.netplan.the_link_to_is_loaded', { a: l.a, b: l.b, load: (load * 100).toFixed(1) })); return { a: l.a, b: l.b, speed: l.speed, length: l.length, medium: l.medium, blocked: !!l.blocked, mbps: l.bitsPerS / 1e6, load, flows: l.flows.slice() }; });
  return { links: outLinks, flows: outFlows, problems, blocked };
}
export function netCsv(res, head = ['Link', 'Speed (Mb/s)', 'Load (%)', 'Flows']) {
  return [head.join(','), ...res.links.map((l) => [l.a + ' - ' + l.b + (l.blocked ? ' (blocked)' : ''), l.speed, (l.load * 100).toFixed(2), '"' + l.flows.join('; ') + '"'].join(','))].join('\n') + '\n';
}
