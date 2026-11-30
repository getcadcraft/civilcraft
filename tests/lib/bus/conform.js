/* SPDX-License-Identifier: Apache-2.0 */
/**
 * conform.js — check suites that run on a capture (0.12 EC.20.2). DOM-free.
 *
 * A suite is data: { name, rules: [{ id, kind, … }] }. Running it over the events of capture.js gives, per rule, pass or fail with the
 * first findings. This is what can be checked from a capture file after the fact — timing of cyclic frames, counters, sessions, request
 * and answer pairing, working counters, malformed frames. It is NOT a conformance test of a device (that needs the certified test system
 * and the standard's test specification, neither of which we hold) and the panel says so; no rule here claims a clause of a standard.
 *
 * Rule kinds (every number in milliseconds):
 *   cycle          { proto, match: { frameId? | service+method? | id? | src? }, periodMs, tolPct = 10 }          each gap between frames of that stream is period ± tol
 *   profinetCycle  { frameId?, src?, toleranceMs = 1, requireValid = true }                                      the cycle counter moves as much as the time between frames says; data status shows valid + run
 *   ethercatWkc    { command?, address?, expected }                                                               working counter of every matching datagram equals `expected`
 *   someipSession  { }                                                                                           session ids of one sender (per service and method; SD per sender) rise by 1 and wrap 0xFFFF → 1
 *   someipPairs    { timeoutMs = 100, allowErrors = false }                                                      every request is answered, by the same ids, in time; an error answer fails unless allowed
 *   someipSd       { ttlSlackMs = 0 }                                                                            each subscribe is acknowledged; a subscribe follows an offer; an offer is repeated before its TTL ends
 *   doipFlow       { timeoutMs = 50 }                                                                            routing activated (and success) before diagnostic messages; each diagnostic message acknowledged in time
 *   wellFormed     { }                                                                                           no frame of the capture has a decode problem
 *   ipChecksum     { }                                                                                           every IPv4 header checksum is right
 *
 *   runSuite(suite, analysis) → { name, passed, failed, rules: [{ id, kind, pass, checked, failures: [{ t, why, … }] }] }
 *   suggestSuite(analysis) → suite       a starting suite from what the capture itself shows (cycle rules at the observed period); says so in its name
 *   reportText(result) · reportCsv(result) · reportJunit(result)
 */
import { msg as say } from './messages.js';
const MAX_FAIL = 20;
const sec = (ms) => ms / 1000;
const keyOf = (e) => e.proto === 'profinet' ? e.src + '/0x' + (e.frame.frameId ?? 0).toString(16) : e.proto === 'someip' ? e.src + '/' + hex(e.msg.service) + '.' + hex(e.msg.method) : e.proto === 'ethercat' ? e.src : e.src + '/' + e.proto;
const hex = (n) => '0x' + n.toString(16).toUpperCase().padStart(4, '0');
const result = (rule, failures, checked, extra = {}) => ({ id: rule.id, kind: rule.kind, pass: failures.length === 0, checked, failureCount: failures.length, failures: failures.slice(0, MAX_FAIL), ...extra });

function selectEvents(events, rule) {
  const m = rule.match || {}, out = [];
  for (const e of events) {
    if (rule.proto && e.proto !== rule.proto) continue;
    if (m.src && e.src !== m.src) continue;
    if (e.proto === 'profinet' && m.frameId !== undefined && e.frame.frameId !== m.frameId) continue;
    if (e.proto === 'someip' && ((m.service !== undefined && e.msg.service !== m.service) || (m.method !== undefined && e.msg.method !== m.method))) continue;
    out.push(e);
  }
  return out;
}
const RULES = {
  cycle(rule, a) {
    const list = rule.proto === 'can' ? a.can.map((f) => ({ t: f.t, id: f.id })).filter((f) => (rule.match || {}).id === undefined || f.id === rule.match.id) : selectEvents(a.events, rule);
    const tol = (rule.tolPct ?? 10) / 100, p = sec(rule.periodMs), fails = [], gaps = [];
    for (let i = 1; i < list.length; i++) { const g = list[i].t - list[i - 1].t; gaps.push(g); if (Math.abs(g - p) > p * tol + 1e-9) fails.push({ t: list[i].t, why: 'gap', gapMs: g * 1000, expectedMs: rule.periodMs }); }
    const mean = gaps.length ? gaps.reduce((s, g) => s + g, 0) / gaps.length : 0;
    return result(rule, list.length < 2 ? [{ t: 0, why: 'too_few', count: list.length }] : fails, list.length, { stats: { frames: list.length, meanMs: mean * 1000, minMs: gaps.length ? Math.min(...gaps) * 1000 : null, maxMs: gaps.length ? Math.max(...gaps) * 1000 : null } });
  },
  profinetCycle(rule, a) {
    const list = a.events.filter((e) => e.proto === 'profinet' && e.frame.kind === 'cyclic' && e.frame.cycleCounter !== undefined && (rule.frameId === undefined || e.frame.frameId === rule.frameId) && (!rule.src || e.src === rule.src)), fails = [], tol = sec(rule.toleranceMs ?? 1);
    for (let i = 0; i < list.length; i++) {
      const f = list[i].frame;
      if ((rule.requireValid ?? true) && (!f.status.dataValid || !f.status.run)) fails.push({ t: list[i].t, why: !f.status.dataValid ? 'data_not_valid' : 'provider_stopped', dataStatus: f.dataStatus });
      if (i) { const dc = (f.cycleCounter - list[i - 1].frame.cycleCounter + 65536) & 0xffff, dt = list[i].t - list[i - 1].t, implied = dc * 31.25e-6; if (Math.abs(implied - dt) > tol) fails.push({ t: list[i].t, why: 'cycle_counter', counterMs: implied * 1000, timeMs: dt * 1000 }); }
    }
    return result(rule, fails, list.length);
  },
  ethercatWkc(rule, a) {
    const fails = []; let n = 0;
    for (const e of a.events) if (e.proto === 'ethercat') for (const d of e.frame.datagrams) {
      if (rule.command !== undefined && d.command !== rule.command) continue;
      if (rule.address !== undefined && d.address !== rule.address) continue;
      n++; if (d.workingCounter !== rule.expected) fails.push({ t: e.t, why: 'working_counter', got: d.workingCounter, expected: rule.expected, index: d.index });
    }
    return result(rule, fails, n);
  },
  someipSession(rule, a) {
    const last = new Map(), fails = []; let n = 0;
    for (const e of a.events) {
      if (e.proto !== 'someip') continue;
      const m = e.msg, isReq = m.type === 0x00 || m.type === 0x01 || m.sd, key = m.sd ? e.src + '/sd' : e.src + '/client ' + m.client;
      if (!isReq && m.type !== 0x02) continue;
      const nkey = m.type === 0x02 && !m.sd ? e.src + '/' + hex(m.service) + '.' + hex(m.method) + '/n' : key;
      n++;
      if (last.has(nkey)) { const want = last.get(nkey) === 0xffff ? 1 : last.get(nkey) + 1; if (m.session !== want && !(m.sd && m.sd.flags && m.sd.flags.reboot)) fails.push({ t: e.t, why: 'session', got: m.session, expected: want, key: nkey }); }
      last.set(nkey, m.session);
    }
    return result(rule, fails, n);
  },
  someipPairs(rule, a) {
    const open = [], fails = [], to = sec(rule.timeoutMs ?? 100); let n = 0;
    for (const e of a.events) {
      if (e.proto !== 'someip' || e.msg.sd) continue;
      const m = e.msg;
      if (m.type === 0x00) { open.push({ t: e.t, m, src: e.src, dst: e.dst }); n++; }
      else if (m.type === 0x80 || m.type === 0x81) {
        const i = open.findIndex((q) => q.m.service === m.service && q.m.method === m.method && q.m.client === m.client && q.m.session === m.session && q.src === e.dst);
        if (i < 0) { fails.push({ t: e.t, why: 'answer_without_request', service: m.service, method: m.method, session: m.session }); continue; }
        const q = open.splice(i, 1)[0];
        if (e.t - q.t > to) fails.push({ t: e.t, why: 'late', afterMs: (e.t - q.t) * 1000 });
        if ((m.type === 0x81 || m.returnCode !== 0) && !rule.allowErrors) fails.push({ t: e.t, why: 'error_answer', returnCode: m.returnCode, returnName: m.returnName, service: m.service, method: m.method });
      }
    }
    for (const q of open) fails.push({ t: q.t, why: 'no_answer', service: q.m.service, method: q.m.method, session: q.m.session });
    return result(rule, fails, n);
  },
  someipSd(rule, a) {
    const sd = a.events.filter((e) => e.proto === 'someip' && e.msg.sd), fails = [], offers = new Map(), pending = []; let n = 0;
    const slack = sec(rule.ttlSlackMs ?? 0);
    for (const e of sd) for (const en of e.msg.sd.entries) {
      const k = en.service + '/' + en.instance;
      if (en.type === 0x01) { n++; const prev = offers.get(k); if (prev && !en.stop && e.t - prev.t > prev.ttl + slack + 1e-9) fails.push({ t: e.t, why: 'offer_late', afterMs: (e.t - prev.t) * 1000, ttlMs: prev.ttl * 1000, service: en.service }); offers.set(k, { t: e.t, ttl: en.stop ? 0 : en.ttl }); }
      else if (en.type === 0x06 && !en.stop) { n++; if (!offers.has(k)) fails.push({ t: e.t, why: 'subscribe_without_offer', service: en.service }); pending.push({ t: e.t, en, from: e.src }); }
      else if (en.type === 0x07) { const i = pending.findIndex((q) => q.en.service === en.service && q.en.eventgroup === en.eventgroup); if (i >= 0) pending.splice(i, 1); }
    }
    for (const q of pending) fails.push({ t: q.t, why: 'no_acknowledge', service: q.en.service, eventgroup: q.en.eventgroup });
    return result(rule, fails, n);
  },
  doipFlow(rule, a) {
    const fails = [], to = sec(rule.timeoutMs ?? 50), activated = new Set(), open = []; let n = 0;
    for (const e of a.events) {
      if (e.proto !== 'doip') continue;
      const m = e.msg, f = m.fields;
      if (m.type === 0x0006 && f.success) activated.add(f.tester);
      else if (m.type === 0x0006) fails.push({ t: e.t, why: 'routing_refused', code: f.code, reason: f.reason });
      else if (m.type === 0x8001) {
        const response = m.userData && m.userData.length && m.userData[0] >= 0x40 && (m.uds && (m.uds.kind === 'positive' || m.uds.kind === 'negative'));
        if (response) continue;
        n++; if (!activated.has(f.source)) fails.push({ t: e.t, why: 'no_routing_activation', source: f.source });
        open.push({ t: e.t, source: f.source, target: f.target });
      } else if (m.type === 0x8002 || m.type === 0x8003) {
        const i = open.findIndex((q) => q.source === f.target && q.target === f.source);
        if (i >= 0) { const q = open.splice(i, 1)[0]; if (e.t - q.t > to) fails.push({ t: e.t, why: 'acknowledge_late', afterMs: (e.t - q.t) * 1000 }); if (m.type === 0x8003) fails.push({ t: e.t, why: 'negative_acknowledge', code: f.code, reason: f.reason }); }
      }
    }
    for (const q of open) fails.push({ t: q.t, why: 'no_acknowledge', source: q.source, target: q.target });
    return result(rule, fails, n);
  },
  wellFormed(rule, a) {
    const fails = []; let n = 0;
    for (const e of a.events) { const p = (e.msg && e.msg.problems) || (e.frame && e.frame.problems) || []; n++; if (p.length) fails.push({ t: e.t, why: 'malformed', problems: p.slice(0, 3), proto: e.proto }); }
    return result(rule, fails, n);
  },
  ipChecksum(rule, a) {
    const fails = []; let n = 0;
    for (const p of a.capture.packets) if (p.frame && p.frame.ip && p.frame.ip.version === 4) { n++; if (!p.frame.ip.checksumOk) fails.push({ t: p.t, why: 'ip_checksum' }); }
    return result(rule, fails, n);
  },
};
export const KINDS = Object.keys(RULES);

export function runSuite(suite, analysis) {
  const rules = (suite.rules || []).map((r) => { const f = RULES[r.kind]; if (!f) return { id: r.id, kind: r.kind, pass: false, checked: 0, failureCount: 1, failures: [{ t: 0, why: 'unknown_kind' }] }; try { return f(r, analysis); } catch (e) { return { id: r.id, kind: r.kind, pass: false, checked: 0, failureCount: 1, failures: [{ t: 0, why: 'rule_error', message: String(e.message) }] }; } });
  return { name: suite.name || '', passed: rules.filter((r) => r.pass).length, failed: rules.filter((r) => !r.pass).length, rules };
}

export function suggestSuite(a) {
  const rules = [], med = (xs) => { const s = xs.slice().sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
  const groups = new Map();
  for (const e of a.events) if (e.proto === 'profinet' || (e.proto === 'someip' && !e.msg.sd && e.msg.type === 0x02) || e.proto === 'ethercat') { const k = e.proto + '|' + keyOf(e); (groups.get(k) || groups.set(k, []).get(k)).push(e); }
  for (const [k, list] of groups) {
    if (list.length < 5) continue;
    const gaps = []; for (let i = 1; i < list.length; i++) gaps.push(list[i].t - list[i - 1].t);
    const periodMs = Math.round(med(gaps) * 1e4) / 10, e0 = list[0];
    const match = e0.proto === 'profinet' ? { frameId: e0.frame.frameId, src: e0.src } : e0.proto === 'someip' ? { service: e0.msg.service, method: e0.msg.method, src: e0.src } : { src: e0.src };
    rules.push({ id: 'cycle ' + k, kind: 'cycle', proto: e0.proto, match, periodMs, tolPct: 20 });
  }
  if (a.events.some((e) => e.proto === 'profinet' && e.frame.kind === 'cyclic')) rules.push({ id: 'profinet cycle counter and status', kind: 'profinetCycle', toleranceMs: 1 }); // i18n-ignore: check ids are stored in saved check suites (data), not display text
  const wk = new Map(); for (const e of a.events) if (e.proto === 'ethercat') for (const d of e.frame.datagrams) { const k = d.command + '/' + d.address; const m = wk.get(k) || wk.set(k, new Map()).get(k); m.set(d.workingCounter, (m.get(d.workingCounter) || 0) + 1); }
  for (const [k, m] of wk) { const [cmd, addr] = k.split('/').map(Number), top = [...m.entries()].sort((p, q) => q[1] - p[1])[0][0]; rules.push({ id: 'ethercat working counter ' + k, kind: 'ethercatWkc', command: cmd, address: addr, expected: top }); } // i18n-ignore: check ids are stored in saved check suites (data), not display text
  if (a.events.some((e) => e.proto === 'someip')) rules.push({ id: 'someip sessions', kind: 'someipSession' }, { id: 'someip requests answered', kind: 'someipPairs', timeoutMs: 100 }, { id: 'someip discovery', kind: 'someipSd' }); // i18n-ignore: check ids are stored in saved check suites (data), not display text
  if (a.events.some((e) => e.proto === 'doip')) rules.push({ id: 'doip routing and acknowledges', kind: 'doipFlow', timeoutMs: 50 }); // i18n-ignore: check ids are stored in saved check suites (data), not display text
  rules.push({ id: 'frames well formed', kind: 'wellFormed' }, { id: 'ipv4 checksums', kind: 'ipChecksum' }); // i18n-ignore: check ids are stored in saved check suites (data), not display text
  return { name: 'suggested', rules };
}

const why = (f) => f.why + (f.gapMs !== undefined ? ' ' + f.gapMs.toFixed(3) + ' ms' : '') + (f.got !== undefined ? ' got ' + f.got + ' want ' + f.expected : '');
export function reportText(r) {
  const L = [say('busanalysis.m.conform.check_suite', { name: r.name }), r.passed + ' passed, ' + r.failed + ' failed', ''];
  for (const x of r.rules) { L.push((x.pass ? 'PASS ' : 'FAIL ') + x.id + ' (' + x.checked + ' checked' + (x.failureCount ? ', ' + x.failureCount + ' findings' : '') + ')'); for (const f of x.failures.slice(0, 5)) L.push('    t=' + f.t.toFixed(6) + ' ' + why(f)); }
  L.push('', say('busanalysis.m.conform.an_aid_that_reads_a'));
  return L.join('\n') + '\n';
}
const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
export function reportCsv(r) { return ['rule,kind,result,checked,findings,first finding'].concat(r.rules.map((x) => [q(x.id), x.kind, x.pass ? 'pass' : 'fail', x.checked, x.failureCount, q(x.failures[0] ? 't=' + x.failures[0].t.toFixed(6) + ' ' + why(x.failures[0]) : '')].join(','))).join('\n') + '\n'; }
const xe = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
export function reportJunit(r) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="' + xe(r.name) + '" tests="' + r.rules.length + '" failures="' + r.failed + '">\n' + r.rules.map((x) => '  <testcase name="' + xe(x.id) + '" classname="' + xe(x.kind) + '">' + (x.pass ? '' : '<failure message="' + xe(x.failureCount + ' findings') + '">' + xe(x.failures.slice(0, 5).map((f) => 't=' + f.t.toFixed(6) + ' ' + why(f)).join('\n')) + '</failure>') + '</testcase>').join('\n') + '\n</testsuite>\n';
}
