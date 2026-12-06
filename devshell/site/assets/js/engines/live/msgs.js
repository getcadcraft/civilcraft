/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: English table of the device reading (live data pipe) words a person reads (docs/LANG.md, Shared libraries); the add-on's lang/en.json carries the same keys and a page in another language wins through globalThis.ccI18n */
export const MESSAGES = {
  "ccliveio.thisdevice": "this device",
  "ccliveio.writesoff": "Writes to {who} are off. In Studio open \"{setting}\", name the device (its address and port) and press \"Allow writes\". Reading is not affected.",
  "ccliveio.bridge": "The device pipe needs open, send, recv and close.",
  "ccliveio.refused": "The broker refused the connection: {reason}.",
  "ccliveio.nobroker": "The broker did not answer.",
  "ccliveio.protocols": "This pipe reads Modbus TCP, MQTT and BACnet/IP.",
  "ccliveio.map.addr.empty": "The address is empty.",
  "ccliveio.map.type.unknown": "Type \"{type}\" is not one of {types}.",
  "ccliveio.map.type.bit": "A coil or discrete input is one bit: use type bool or none.",
  "ccliveio.map.topic": "That is not a valid topic.",
  "ccliveio.map.bacnet": "Use an object such as analog-input,1.",
  "ccliveio.map.opcua": "Use a node id such as ns=2;s=Tank1.Level.",
  "ccliveio.map.protocol": "Unknown protocol.",
  "ccliveio.map.device.id": "A device needs a short id (letters, digits, - _ .).",
  "ccliveio.map.device.dup": "The device id {id} is used twice.",
  "ccliveio.map.tag.id": "A tag needs an id.",
  "ccliveio.map.tag.dup": "The tag id {id} is used twice.",
  "ccliveio.map.tag.unbound": "{id}: no address yet, so it is not read (fill in the device and the address).",
  "ccliveio.map.tag.nodevice": "{id}: there is no device called \"{device}\".",
  "ccliveio.map.tag.number": "{id}: {field} is not a number.",
  "ccliveio.map.tag.limits": "{id}: the low limit must be below the high limit.",
  "ccliveio.map.csv.empty": "The table is empty.",
  "ccliveio.map.csv.column": "The table needs a \"{column}\" column. Columns: {columns}.",
  "ccliveio.map.csv.number": "{id}: {field} \"{value}\" is not a number.",
};

const FILL = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/** The text for `key` with its fills: the page's language when its catalog has the key, else the English above. */
export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  let s = MESSAGES[key];
  if (s === undefined) return key;
  return s.replace(FILL, (m, k) => (m === '{{' ? '{' : m === '}}' ? '}' : fills[k] !== undefined && fills[k] !== null ? String(fills[k]) : m));
}
