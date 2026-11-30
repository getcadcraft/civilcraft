/* SPDX-License-Identifier: Apache-2.0 */
/**
 * panel3.js — two parts of the "Real PLC link" fold (0.12 EC.19, round 3): "Device writes" (the devices Studio may write to; naming and approving happens in Studio's own
 * dialog, never in the page) and the OPC UA link (browse, read, write) next to Modbus. Text is set as text, never as HTML.
 *
 *   mountDeviceWrites({ el, t, studio, defaults }) → { node, refresh(), state() }      state() → { known, devices: [{name, host, port}], on }
 *   mountOpcUa({ el, t, studio, allow, defaults }) → { node, connectBrowse(), read(node), write(node, type, value), server, state }
 *     the stand-in is an OpcUaServer in this page (a browser page cannot reach real Studio); the Studio mode goes through cadcraftDesktop.liveNet, protocol 'opcua'.
 *     A write needs the "Allow writes to the PLC" box here AND the device named in Device writes in Studio.
 */
import { OpcUaClient } from '../opcuabin/client.js';
import { OpcUaServer } from '../opcuabin/server.js';
import { loopbackPipe, studioPipe } from '../opcuabin/pipes.js';
import { SETTING_NAME } from '../live/read.js';
import { msg } from './msgs.js';

const netOf = (studio) => (studio || (typeof window !== 'undefined' ? window.cadcraftDesktop : null) || {}).liveNet || null;

export function mountDeviceWrites({ el, t, studio = null, defaults = {} }) {
  const stateP = el('p', { className: 'robotcell-note', 'data-robotcell2': 'dw-state' }), list = el('div', { 'data-robotcell2': 'dw-list' }), logOut = el('div', { 'data-robotcell2': 'dw-log' }), msg = el('p', { className: 'robotcell-note', 'data-robotcell2': 'dw-msg' });
  const inp = (id, key, value, cls) => el('input', { type: id === 'port' ? 'number' : 'text', value, className: cls, 'aria-label': t(key), placeholder: t(key), 'data-robotcell2-in': 'dw-' + id });
  const name = inp('name', 'robotcell.dw.name', '', 'robotcell-host'), host = inp('host', 'robotcell.link.host', defaults.host || '', 'robotcell-host'), port = inp('port', 'robotcell.link.port', defaults.port || 502, 'robotcell-num');
  let cur = { known: false, devices: [], on: false };
  const writers = () => { const n = netOf(studio); return n && n.writers && typeof n.writers.list === 'function' ? n.writers : null; };
  async function refresh() {
    const w = writers();
    if (!w) { cur = { known: false, devices: [], on: false }; stateP.textContent = t('robotcell.dw.nostudio'); stateP.className = 'robotcell-note'; stateP.setAttribute('data-on', '0'); list.replaceChildren(); return cur; }
    let devs = []; try { devs = (await w.list()) || []; } catch (e) { msg.textContent = e.message; }
    cur = { known: true, devices: devs, on: devs.length > 0 };
    stateP.textContent = devs.length ? t('robotcell.dw.on', { list: devs.map((d) => d.name + ' (' + d.host + ':' + d.port + ')').join(', ') }) : t('robotcell.dw.off');
    stateP.className = 'robotcell-note ' + (devs.length ? 'robotcell-warn' : 'robotcell-ok'); stateP.setAttribute('data-on', devs.length ? '1' : '0');
    list.replaceChildren(...devs.map((d) => el('div', { className: 'robotcell-row', 'data-robotcell2': 'dw-device' }, el('span', {}, d.name + ' — ' + d.host + ':' + d.port), el('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary', 'data-robotcell-act': 'dw-off', onclick: async () => { await w.revoke({ host: d.host, port: d.port }); await refresh(); } }, t('robotcell.dw.turnoff')))));
    return cur;
  }
  const ask = async () => {
    const w = writers(); if (!w) { msg.textContent = t('robotcell.dw.nostudio'); return null; }
    try { const r = await w.ask({ name: name.value, host: host.value.trim(), port: +port.value || 502 }); msg.textContent = t('robotcell.dw.allowed', { name: r.name }); await refresh(); return r; } catch (e) { msg.textContent = String(e.message || e).replace(/^not_allowed:\s*/, ''); return null; }
  };
  const showLog = async () => {
    const w = writers(); if (!w) return;
    const rows = await w.log(100);
    logOut.replaceChildren(rows.length ? el('div', { className: 'robotcell-scroll' }, el('table', { className: 'robotcell-table', 'data-robotcell2-table': 'dw-log' }, el('thead', {}, el('tr', {}, ...['robotcell.dw.when', 'robotcell.dw.device', 'robotcell.dw.what', 'robotcell.dw.outcome'].map((k) => el('th', {}, t(k))))), el('tbody', {}, ...rows.map((r) => el('tr', {}, ...[r.at, r.device, r.what, r.outcome].map((c) => el('td', {}, String(c)))))))) : el('p', { className: 'robotcell-note' }, t('robotcell.dw.nolog')));
  };
  const btn = (id, label, fn) => el('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary', 'data-robotcell-act': id, onclick: () => { fn(); } }, label);
  const node = el('div', { className: 'robotcell-dw', 'data-robotcell2': 'dw' },
    el('h4', { className: 'robotcell-h' }, t('robotcell.dw.title', { setting: SETTING_NAME })), el('p', { className: 'robotcell-note' }, t('robotcell.dw.help')), stateP, list,
    el('div', { className: 'robotcell-row' }, name, host, port, btn('dw-ask', t('robotcell.dw.ask'), ask), btn('dw-log', t('robotcell.dw.showlog'), showLog)), msg, logOut);
  refresh();
  return { node, refresh, state: () => cur, ask, showLog, inputs: { name, host, port } };
}

const TYPES = ['Double', 'Int32', 'Boolean', 'String', 'UInt16', 'Float'];
export function parseValue(type, text) {
  const s = String(text).trim();
  if (type === 'Boolean') { if (/^(true|1|on|yes)$/i.test(s)) return true; if (/^(false|0|off|no)$/i.test(s)) return false; throw new Error(msg('rcell.value.bool')); }
  if (type === 'String') return String(text);
  const v = Number(s); if (s === '' || !Number.isFinite(v)) throw new Error(msg('rcell.value.number', { type }));
  return v;
}

export function mountOpcUa({ el, t, studio = null, allow = null, defaults = {} }) {
  const server = new OpcUaServer({ endpointUrl: 'opc.tcp://standin:4840' });
  const outEl = el('div', { 'data-robotcell2': 'opc-result' }), sel = (id, opts, value) => el('select', { 'aria-label': t('robotcell.opc.' + id), 'data-robotcell2-in': 'opc-' + id }, ...opts.map(([v, l]) => el('option', { value: v, selected: v === value }, l)));
  const mode = sel('mode', [['standin', t('robotcell.link.standin')], ['studio', t('robotcell.opc.studio')]], 'standin');
  const inp = (id, key, value, cls, type = 'text') => el('input', { type, value, className: cls, 'aria-label': t(key), 'data-robotcell2-in': 'opc-' + id });
  const host = inp('host', 'robotcell.link.host', defaults.host || '192.168.0.10', 'robotcell-host'), port = inp('port', 'robotcell.link.port', 4840, 'robotcell-num', 'number');
  const nodeIn = inp('node', 'robotcell.opc.node', 'ns=2;s=Cell/Setpoint', 'robotcell-host'), type = sel('type', TYPES.map((x) => [x, x]), 'Double'), value = inp('value', 'robotcell.opc.value', '55.5', 'robotcell-num');
  const say = (ok, text) => outEl.append(el('p', { className: ok ? 'robotcell-ok' : 'robotcell-err', 'data-robotcell2': ok ? 'opc-ok' : 'opc-err' }, text));
  let last = null;
  async function session() {
    let pipe;
    if (mode.value === 'standin') pipe = loopbackPipe(server, { writeAllowed: true });
    else pipe = await studioPipe(netOf(studio), { host: host.value.trim(), port: +port.value || 4840 });
    const c = new OpcUaClient(pipe, { endpointUrl: 'opc.tcp://' + (mode.value === 'standin' ? 'standin' : host.value.trim()) + ':' + (+port.value || 4840), timeoutMs: mode.value === 'standin' ? 300 : 3000 });
    await c.connect(); return c;
  }
  async function run(fn) { outEl.replaceChildren(); let c; try { c = await session(); last = await fn(c); } catch (e) { last = { error: e.message, code: e.code }; say(false, e.message); } finally { if (c) await c.close(); } return last; }
  const connectBrowse = () => run(async (c) => {
    const rows = []; const walk = async (id, depth) => { for (const r of await c.browse(id)) { rows.push({ depth, ...r }); if (depth < 2 && r.nodeClass === 'Object' && r.nodeId !== 'i=2253') await walk(r.nodeId, depth + 1); } };
    await walk('i=85', 0);
    outEl.replaceChildren(el('div', { className: 'robotcell-scroll' }, el('table', { className: 'robotcell-table', 'data-robotcell2-table': 'opc-nodes' }, el('thead', {}, el('tr', {}, ...['robotcell.opc.node', 'robotcell.opc.name', 'robotcell.opc.class'].map((k) => el('th', {}, t(k))))), el('tbody', {}, ...rows.map((r) => el('tr', {}, el('td', {}, ' '.repeat(r.depth) + r.nodeId), el('td', {}, r.displayName), el('td', {}, r.nodeClass)))))));
    return rows;
  });
  const read = (n) => run(async (c) => { const r = (await c.read([n || nodeIn.value]))[0]; say(r.ok, r.ok ? t('robotcell.opc.read', { node: r.nodeId, value: String(r.value), type: r.type }) : r.nodeId + ': ' + r.statusText); return r; });
  const write = (n, ty, v) => run(async (c) => {
    if (allow && !allow.checked) throw Object.assign(new Error(t('robotcell.opc.nowrite')), { code: 'allow' });
    const nid = n || nodeIn.value, tp = ty || type.value, val = v !== undefined ? v : parseValue(tp, value.value);
    const r = (await c.write([{ node: nid, type: tp, value: val }]))[0]; say(r.ok, r.ok ? t('robotcell.opc.written', { node: r.node, value: String(val) }) : r.node + ': ' + r.statusText); return r;
  });
  const btn = (id, label, fn) => el('button', { type: 'button', className: 'btn btn-sm btn-outline-secondary', 'data-robotcell-act': id, onclick: () => { fn(); } }, label);
  const node = el('div', { className: 'robotcell-opc', 'data-robotcell2': 'opc' }, el('h4', { className: 'robotcell-h' }, t('robotcell.opc.title')), el('p', { className: 'robotcell-note' }, t('robotcell.opc.help')),
    el('div', { className: 'robotcell-row' }, mode, host, port, btn('opc-browse', t('robotcell.opc.browse'), connectBrowse)),
    el('div', { className: 'robotcell-row' }, nodeIn, btn('opc-read', t('robotcell.opc.readbtn'), () => read()), type, value, btn('opc-write', t('robotcell.opc.writebtn'), () => write())), outEl);
  return { node, connectBrowse, read, write, server, state: () => last, fields: { mode, host, port, nodeIn, type, value } };
}
