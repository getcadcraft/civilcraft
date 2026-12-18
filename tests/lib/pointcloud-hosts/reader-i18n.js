/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — the words come from the add-on's own language files through setT. */
/**
 * reader-i18n.js — the `t()` of the file readers where the app does not carry them (ModelCraft, MW.974): the add-on folder holds its own copies of
 * the readers (app/*.js), and their words are looked up in the add-on's language files. Copied to app/i18n.js by tools/pointcloud-adapters/sync.mjs.
 */
let say = (key) => key;
export const setT = (fn) => { say = fn; };
export const t = (key, vars) => say(key, vars);
