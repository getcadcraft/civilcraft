/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: the English source of the Fiber networks add-on's messages; the same keys are in the add-on's lang/en.json. */
/**
 * messages.js — the sentences the Fiber networks add-on (lib/fiber) says to a person (problems, notes, report text), keys `fiber.say.*` (docs/LANG.md § Shared libraries).
 * The engines run on pages and in Node (tests), so they load no language file of their own: msg() asks the page's catalog through
 * globalThis.ccI18n when it has the key, else it uses the English below. Fills are {name}; {{ and }} are literal braces. Imports nothing.
 */

export const MESSAGES = {
  "fiber.say.panel.example_network": "Example network",
  "fiber.say.panel.drop_7_fiber_1": "Drop 7, fiber 1",
  "fiber.say.panel.pon_branch": "PON branch",
};

const FILL = /\{\{|\}\}|\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/** The text for `key` with its fills: the page's language when its catalog has the key, else the English above. */
export function msg(key, fills = {}) {
  const i18n = globalThis.ccI18n;
  if (i18n && typeof i18n.has === 'function' && i18n.has(key)) return i18n.t(key, fills);
  const s = MESSAGES[key];
  if (s === undefined) return key;
  return s.replace(FILL, (m, k) => (m === '{{' ? '{' : m === '}}' ? '}' : fills[k] !== undefined && fills[k] !== null ? String(fills[k]) : m));
}
