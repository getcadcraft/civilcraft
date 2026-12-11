/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of the Python host's messages (keys pyhost.*); the add-on's lang/en.json carries the same words */
/**
 * words.js — every sentence lib/pyhost says to a person (errors, the tool docs, the limits), keys `pyhost.*`.
 *
 *   say('pyhost.run.timeout', { n: 60 })   → "The script ran for more than 60 seconds and was stopped."
 *   setWords(api.t)                        the add-on hands over its own translator (lang/<locale>.json); without it the English below is used,
 *                                          so Node tests and other hosts read the same English
 *   workerWords()                          the page's text of the few sentences the Python worker says (it has no catalog of its own):
 *                                          sent with each job, the worker calls useCatalog(job.words)
 *
 * Fills are {name}. Imports nothing. The same words are in the add-on's lang/en.json (lib/pyhost/addon/lang/en.json): change both together.
 */
const ENGLISH = {
  "pyhost.tool.group": 'Permission group: {group}.',
  "pyhost.tool.args": 'Arguments (keyword only; None means not given):',
  "pyhost.tool.arg.required": '{name} ({type}, required)',
  "pyhost.tool.arg.optional": '{name} ({type})',
  "pyhost.tool.type.oneof": 'one of {values}',
  "pyhost.tool.returns": "Returns the tool's result as plain Python data (dict, list, number, str). A failure raises cadcraft.ToolError.",
  "pyhost.tool.failed": 'The tool failed.',
  "pyhost.tool.unknown-call": 'Unknown host call: {name}',
  "pyhost.tool.missing": 'There is no tool "{tool}" in {app}.',
  "pyhost.tool.missing-here": 'There is no tool "{tool}" in this app.',
  "pyhost.tool.invalid": 'Invalid arguments: {problems}',
  "pyhost.list.or": '{a} or {b}',
  "pyhost.schema.shapes": '{where} does not match any of the allowed shapes.',
  "pyhost.schema.type": '{where} must be {types}.',
  "pyhost.schema.const": '{where} must be {value}.',
  "pyhost.schema.enum": '{where} must be one of {values}.',
  "pyhost.schema.min": '{where} must be at least {n}.',
  "pyhost.schema.max": '{where} must be at most {n}.',
  "pyhost.schema.minlen": '{where} must have at least {n} characters.',
  "pyhost.schema.maxlen": '{where} must have at most {n} characters.',
  "pyhost.schema.pattern": '{where} is not in the expected form.',
  "pyhost.schema.minitems": '{where} must have at least {n} items.',
  "pyhost.schema.maxitems": '{where} must have at most {n} items.',
  "pyhost.schema.required": '{path} is required.',
  "pyhost.schema.unknown": '{path} is not a known argument.',
  "pyhost.run.worker-stopped": 'The Python worker stopped.',
  "pyhost.run.busy": 'A script is already running.',
  "pyhost.run.timeout": 'The script ran for more than {n} seconds and was stopped.',
  "pyhost.run.stopped": 'Stopped.',
  "pyhost.run.budget": 'The script ran more than {n} lines and was stopped.',
  "pyhost.run.jspi": 'This browser cannot run Python here yet: it needs WebAssembly stack switching (JSPI), which Chrome and Edge 137 or newer have.',
  "pyhost.runtime.offline": 'The Python runtime is not on this device yet and the network cannot be reached. Connect once and press "Keep Python on this device" (or use Save for offline with this add-on switched on).',
  "pyhost.runtime.fetch": 'The Python runtime could not be fetched ({status}).',
  "pyhost.lua.budget": 'The script ran more than {n} lines (Lua instructions counted) and was stopped.',
  "pyhost.lua.offline": 'The Lua engine is not on this device yet and the network cannot be reached. Connect once and run a Lua script.',
  "pyhost.lua.fetch": 'The Lua engine could not be fetched ({status}).',
  "pyhost.lua.load": 'The Lua engine did not start.',
  "pyhost.lua.tool.call": 'Call: {call}',
  "pyhost.lua.tool.args": 'Arguments (named values in one table; leave one out to not give it):',
  "pyhost.lua.tool.required": 'required',
  "pyhost.lua.tool.returns": "Returns the tool's result as plain Lua data (table, number, string, boolean). A failure raises a Lua error; pcall catches it.",
  "pyhost.lua.deep": 'A table is nested too deep to send to a tool.',
  "pyhost.lua.function": 'A function cannot be sent to a tool.',
  "pyhost.host.bad-request": 'Bad request.',
  "pyhost.host.unknown-call": 'Unknown host call.',
  "pyhost.keep.nocache": 'This browser has no place to keep files for offline use.',
  "pyhost.input.unreadable": 'Cannot read this input line: "{line}". Write: input name: type = default | Label',
  "pyhost.input.badname": 'Input name "{id}" is not a valid name.',
  "pyhost.input.badtype": 'Input "{id}": the type must be number, integer, text, bool or choice.',
  "pyhost.input.choices": 'Input "{id}": choice needs two to forty choices, like choice(a, b).',
  "pyhost.input.range": 'Input "{id}": the range is written like (1..500).',
  "pyhost.input.range-order": 'Input "{id}": the range starts above its end.',
  "pyhost.input.default": 'Input "{id}": the default "{value}" is not a number.',
  "pyhost.input.twice": 'Input "{id}" is given twice.',
  "pyhost.input.too-many": 'At most 20 inputs.',
  "pyhost.input.icon": 'The icon "{icon}" is not a Bootstrap Icons name like bi-square.',
  "pyhost.input.command": 'The command name "{command}" must be A to Z, digits and _, starting with a letter, at most 31 long.',
  "pyhost.answer.choice": 'Pick one of the choices.',
  "pyhost.answer.number": 'Type a number.',
  "pyhost.answer.whole": 'Type a whole number.',
  "pyhost.answer.min": 'At least {n}.',
  "pyhost.answer.max": 'At most {n}.',
  "pyhost.store.too-long": 'This script is longer than {kb} KB.',
  "pyhost.store.too-many": 'At most {n} saved scripts; delete one first.',
  "pyhost.store.total": 'The saved scripts would be longer than {kb} KB together; delete one first.',
  "pyhost.store.full": 'This browser would not keep the script (storage is full).',
  "pyhost.plugin.not-python": 'not a Python file',
  "pyhost.plugin.too-many": 'more than {n} files',
  "pyhost.plugin.too-long": 'longer than {kb} KB',
  "pyhost.plugin.not-text": 'not text',
  "pyhost.plugin.helper": 'no "# button:" or "# command:" line (a helper file)',
};
export const WORKER_KEYS = ["pyhost.run.budget", "pyhost.lua.budget", "pyhost.lua.offline", "pyhost.lua.fetch", "pyhost.lua.load", "pyhost.lua.deep", "pyhost.lua.function", "pyhost.run.jspi", "pyhost.runtime.offline", "pyhost.runtime.fetch", "pyhost.host.bad-request", "pyhost.host.unknown-call"];

let translate = null, catalog = null;
export function setWords(fn) { translate = typeof fn === 'function' ? fn : null; }
export function useCatalog(c) { catalog = c && typeof c === 'object' ? c : null; }

const template = (key) => {
  if (catalog && typeof catalog[key] === 'string') return catalog[key];
  if (translate) { try { const s = translate(key); if (typeof s === 'string' && s && s !== key) return s; } catch { /* the English below */ } }
  return ENGLISH[key] ?? key;
};
export function say(key, fills = {}) {
  return template(key).replace(/\{(\w+)\}/g, (m, k) => (k in fills ? String(fills[k]) : m));
}
/** "a", "a or b", "a or b or c" */
export const orList = (items) => items.length ? items.reduce((a, b) => say('pyhost.list.or', { a, b })) : '';
export const workerWords = () => Object.fromEntries(WORKER_KEYS.map((k) => [k, template(k)]));
export const english = (key) => ENGLISH[key];
