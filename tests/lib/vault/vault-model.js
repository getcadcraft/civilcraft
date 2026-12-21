/* SPDX-License-Identifier: Apache-2.0 */
/**
 * vault-model.js — what the Documents panel shows and offers, without the DOM (0.8 SU.1058, sessions `sx-vault`, `vault-08`). Canonical in
 * lib/vault (each app's copy in dev/vault/, written by tools/vault/sync.mjs); vault-panel.js is the panel; tools/vault/test-ui.mjs
 * drives this file in Node.
 *
 *   ACTIONS                       every action the panel can show, in its order
 *   actionsFor(rec, { open, canOpen, extras }) → the actions that apply to one file now (rec = Vault.files() row; canOpen = the app opens
 *                                   this kind; open = it is the file open in the app, which adds the app's `extras`): the vault's own
 *                                   rules decide again when the action runs
 *   openProposals(rec)            → the proposals on a file that wait for an answer (MW.1186)
 *   CODES                         every refusal code vault.js returns (each has an `sx.vault.err.<code>` string)
 *   errorKey(code)                → the string key for a refusal
 *   stateKey(state)               → 'sx.vault.state.<state>'
 *   identity(store, account)      → { user, machine } (the signed-in name first, else what was typed before) · saveIdentity(store, who)
 *   fillVaultFields(doc, rec, { fillTitleBlocks, stateLabel }) → how many attribute values changed, every layout's title blocks
 *   readOnlyKey(rec)              → null when the person may save the open vault file (it is checked out to them), else the string key saying why not
 *   ASME_SKIP                     the revision letters ASME Y14.35 leaves out (I O Q S X Z)
 *   settingsForm(settings)        → the text the settings form shows · settingsPatch(form) → the patch for vault.setSettings
 *   searchFiles(files, text, { stateLabel }) · searchPaths(paths, text) → what matches the words typed (`*` `?` wildcards)
 *   fileName(path) · folderOf(path)
 *   folderNote(kind)              → the note about locks on this kind of folder (best effort outside Node/Studio-with-exclusive)
 */
import { titleBlockValues } from './vault-links.js';

export const ACTIONS = ['open', 'checkout', 'checkin', 'undo', 'newrev', 'submit', 'approve', 'reject', 'obsolete', 'archive', 'unarchive', 'breaklock', 'propose', 'review'];
export const CODES = ['no_user', 'not_found', 'exists', 'missing_file', 'outside', 'locked', 'not_locked', 'not_holder', 'released', 'in_review',
  'obsolete', 'state', 'checked_out', 'nothing_to_submit', 'no_approver', 'not_approver', 'approver_is_author', 'no_reason', 'not_admin', 'no_rev', 'busy', 'archived', 'not_archived', 'copy_failed', 'bad_folder', 'same_folder',
  'bad_proposal', 'too_big', 'too_many', 'no_proposal', 'proposal_closed'];

export const stateKey = (state) => 'sx.vault.state.' + state;
export const errorKey = (code) => (CODES.includes(code) ? 'sx.vault.err.' + code : 'sx.vault.err.other');

/** The proposals of a record that wait for an answer. */
export const openProposals = (rec) => (Array.isArray(rec?.proposals) ? rec.proposals.filter((p) => p && p.state === 'open') : []);

export function actionsFor(rec, { open = false, canOpen = false, extras = [], canPropose = false } = {}) {
  if (!rec) return [];
  const lock = rec.lock, mine = !!lock?.mine, other = !!lock && !mine;
  const out = new Set();
  if (canOpen) out.add('open');
  if (rec.archived) return ACTIONS.filter((a) => a === 'unarchive' || out.has(a));   // put away: look at it or bring it back
  if (!lock && rec.state !== 'review') out.add('archive');
  if (!lock && rec.state === 'wip') out.add('checkout');
  if (!lock && rec.state === 'released') out.add('newrev');
  if (mine) { out.add('checkin'); out.add('undo'); }
  if (!lock && rec.state === 'wip' && /\./.test(rec.rev)) out.add('submit');
  if (rec.state === 'review') { out.add('approve'); out.add('reject'); }
  if (!lock && rec.state === 'released') out.add('obsolete');
  if (other) out.add('breaklock');
  // MW.1186: a file you cannot check out (someone else has it, or it is released or in review) takes proposals; the one who has it reviews them
  if (canPropose && canOpen && (other || rec.state === 'released' || rec.state === 'review') && rec.state !== 'obsolete') out.add('propose');
  if (mine && openProposals(rec).length) out.add('review');
  const core = ACTIONS.filter((a) => out.has(a));
  return open && canOpen ? [...core, ...extras] : core;   // extras (an app's own actions) are for the file that is open
}

export function identity(store, account) {
  let saved = {};
  try { saved = JSON.parse(store?.getItem('cadcraft.vault.who') || '{}') || {}; } catch { saved = {}; }
  const user = String(account?.name || saved.user || '').trim().slice(0, 80);
  let machine = String(saved.machine || '').trim().slice(0, 80);
  if (!machine) {
    machine = 'PC-' + Math.random().toString(36).slice(2, 6).toUpperCase();   // i18n-ignore (an id the person can change)
    try { store?.setItem('cadcraft.vault.who', JSON.stringify({ ...saved, machine })); } catch { /* private window */ }
  }
  return { user, machine };
}
export function saveIdentity(store, { user, machine }) {
  try { store?.setItem('cadcraft.vault.who', JSON.stringify({ user: String(user || '').trim().slice(0, 80), machine: String(machine || '').trim().slice(0, 80) })); } catch { /* private window */ }
}

export function fillVaultFields(doc, rec, { fillTitleBlocks, stateLabel }) {
  const values = titleBlockValues(rec, { stateLabel });
  let n = 0;
  for (const lay of doc.layouts || []) n += fillTitleBlocks(doc, lay.name, values);
  return n;
}

export const folderNote = (fsx) => (fsx && fsx.exclusive ? 'sx.vault.folder.exclusive' : 'sx.vault.folder.besteffort');

export const ASME_SKIP = 'IOQSXZ';
const lines = (v) => (Array.isArray(v) ? v.join('\n') : '');
/** The settings as form text: names one per line, letters, the four-eyes flag, days. */
export function settingsForm(settings = {}) {
  return { approvers: lines(settings.approvers), admins: lines(settings.admins), approverNotAuthor: !!settings.approverNotAuthor,
    revSkip: String(settings.revSkip || ''), staleLockDays: String(settings.staleLockDays ?? 14) };
}
/** The form text → the patch for vault.setSettings (the vault cleans it again; names deduplicated here, letters upper-cased). */
export function settingsPatch(form = {}) {
  const names = (v) => { const seen = new Set(); return String(v || '').split(/[\n,;]+/).map((x) => x.trim()).filter((x) => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase())); };
  const days = Number(String(form.staleLockDays ?? '').trim());
  return { approvers: names(form.approvers), admins: names(form.admins), approverNotAuthor: !!form.approverNotAuthor,
    revSkip: String(form.revSkip || '').toUpperCase().replace(/[^A-Z]/g, ''), ...(Number.isFinite(days) && days >= 1 && days <= 3650 ? { staleLockDays: Math.round(days) } : {}) };
}

// ---- find a file (MW.732): every word typed must be found in one field of the file
const fold = (v) => String(v ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');   // case and accents do not matter
/** `*` = any run of characters, `?` = one. The pattern must cover the whole value. No RegExp: nothing to escape, no runaway matching. */
function glob(pattern, value) {
  const p = [...pattern], s = [...value];
  let i = 0, j = 0, star = -1, mark = 0;
  while (j < s.length) {
    if (i < p.length && p[i] === '*') { star = i++; mark = j; }
    else if (i < p.length && (p[i] === '?' || p[i] === s[j])) { i++; j++; }
    else if (star >= 0) { i = star + 1; j = ++mark; }
    else return false;
  }
  while (p[i] === '*') i++;
  return i === p.length;
}
export const searchWords = (text) => fold(text).split(/\s+/).filter(Boolean);
const found = (words, fields) => { const f = fields.filter(Boolean).map(fold); return words.every((w) => f.some((v) => (/[*?]/.test(w) ? glob(w, v) : v.includes(w)))); };
const parts = (path) => String(path).split('/');   // the folders, then the name
export const fileName = (path) => parts(path).pop();
export const folderOf = (path) => parts(path).slice(0, -1).join('/');
/** The records (Vault.files() rows) that match, in the list's order. stateLabel(state) → the state as the person reads it. */
export function searchFiles(files, text, { stateLabel = (s) => s } = {}) {
  const words = searchWords(text);
  if (!words.length) return [...files];
  return files.filter((r) => found(words, [...parts(r.path), r.number, r.rev, r.next, stateLabel(r.state), r.lock?.user]));
}
/** Files not in the vault yet: name and folders only. */
export function searchPaths(paths, text) {
  const words = searchWords(text);
  return words.length ? paths.filter((p) => found(words, parts(p))) : [...paths];
}

/** Why the open drawing may not be saved over (SAVE), or null. Copies (Save As, exports) are not asked: they never touch the vault's file. */
export function readOnlyKey(rec) {
  if (!rec) return null;
  if (rec.archived) return 'sx.vault.ro.archived';
  if (rec.lock?.mine) return null;
  if (rec.lock) return 'sx.vault.ro.locked';
  if (rec.state !== 'wip') return 'sx.vault.ro.state';
  return 'sx.vault.ro.notout';
}
