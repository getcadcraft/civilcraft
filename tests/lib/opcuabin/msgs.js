/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: English table of the OPC UA client words a person reads (docs/LANG.md, Shared libraries); the add-on's lang/en.json carries the same keys and a page in another language wins through globalThis.ccI18n */
export const MESSAGES = {
  "ccopcua.client.sendfail": "The pipe did not send the OPC UA {what}: {reason}",
  "ccopcua.client.timeout": "The server did not answer the OPC UA {what} in time.",
  "ccopcua.client.error": "The server sent an error: {status}.",
  "ccopcua.client.error.reason": "The server sent an error: {status} ({reason}).",
  "ccopcua.client.hello": "The server answered a Hello with {type}, not an Acknowledge.",
  "ccopcua.client.opn.type": "The server answered OpenSecureChannel with {type}.",
  "ccopcua.client.opn.unexpected": "Unexpected answer to OpenSecureChannel (type {type}).",
  "ccopcua.client.msg.type": "The server answered the {what} with {type}.",
  "ccopcua.client.refused": "The server refused the {what}: {status}.",
  "ccopcua.client.unexpected": "Unexpected answer to the {what} (type {type}).",
  "ccopcua.client.already": "Already connected.",
  "ccopcua.client.anonymous": "This server does not offer anonymous sign-in on a SecurityPolicy None endpoint; this client does nothing else.",
  "ccopcua.client.notconnected": "Not connected: call connect() first.",
  "ccopcua.codec.guid": "Not a GUID: {value}",
  "ccopcua.codec.short": "The message is cut off.",
  "ccopcua.codec.nodeid.encoding": "Unknown NodeId encoding {encoding}.",
  "ccopcua.codec.array": "An array longer than the message.",
  "ccopcua.codec.nodeid.bad": "Not a node id: \"{text}\". Write i=85 or ns=2;s=Name.",
  "ccopcua.codec.nodeid.namespace": "Namespace index over 65535.",
  "ccopcua.codec.nodeid.numeric": "Numeric id 0 to 4294967295.",
  "ccopcua.codec.type.write": "This client writes Boolean, SByte, Byte, Int16, UInt16, Int32, UInt32, Int64, UInt64, Float, Double, String, DateTime, Guid and ByteString; not \"{type}\".",
  "ccopcua.codec.type.read": "Variant type {id} is not one this client reads.",
  "ccopcua.codec.type.unknown": "Unknown type \"{type}\".",
  "ccopcua.codec.range": "{type} holds {min} to {max}; got {value}.",
  "ccopcua.codec.bigint": "Give a 64-bit whole number as a BigInt (12n) so no digits are lost.",
  "ccopcua.codec.message.type": "Unknown message type {type}.",
  "ccopcua.codec.frame": "This stream is not OPC UA binary (message \"{type}\", size {size}).",
  "ccopcua.pipes.closed": "The pipe is closed.",
  "ccopcua.pipes.nostudio": "This is not CadCraft Studio: there is no device pipe.",
  "ccopcua.pipes.connclosed": "The connection is closed.",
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
