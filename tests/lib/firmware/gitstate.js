/* SPDX-License-Identifier: Apache-2.0 */
/**
 * gitstate.js — the state of a version-control working folder, read from the text git itself prints (0.12 EC.17; DOM-free, no imports).
 * Format: `git status --porcelain=v2 --branch` as described in git's own manual page git-status(1), section "Porcelain Format Version 2"
 * (the manual is the source; the test runs git on a throwaway folder and reads its real output).
 *
 *   STATUS_ARGS, LOG_ARGS       the arguments the run script hands to git (read-only commands)
 *   parseStatus(text) → { ok, branch, detached, initial, oid, upstream, ahead, behind, staged: [{path, code}], changed: [{path, code}],
 *                         untracked: [path], ignored: [path], conflicts: [path], renamed: [{from, to}], clean }
 *   parseLastCommit(text) → { ok, hash, short, author, date, subject }     from `git log -1 --format=%H%x09%an%x09%aI%x09%s`
 */
export const STATUS_ARGS = Object.freeze(['status', '--porcelain=v2', '--branch']);
export const LOG_ARGS = Object.freeze(['log', '-1', '--format=%H%x09%an%x09%aI%x09%s']);

export function parseStatus(text) {
  const o = { ok: false, branch: '', detached: false, initial: false, oid: '', upstream: '', ahead: 0, behind: 0, staged: [], changed: [], untracked: [], ignored: [], conflicts: [], renamed: [], clean: false };
  const src = String(text || '');
  if (/^fatal: /m.test(src) && !/^# branch\./m.test(src)) { o.why = /not a git repository/.test(src) ? 'not_repo' : 'fatal'; return o; }
  let any = false;
  for (const L of src.replace(/\r\n?/g, '\n').split('\n')) {
    let m;
    if ((m = /^# branch\.oid (\S+)/.exec(L))) { any = true; if (m[1] === '(initial)') o.initial = true; else o.oid = m[1]; continue; }
    if ((m = /^# branch\.head (.+)$/.exec(L))) { any = true; if (m[1] === '(detached)') o.detached = true; else o.branch = m[1]; continue; }
    if ((m = /^# branch\.upstream (.+)$/.exec(L))) { o.upstream = m[1]; continue; }
    if ((m = /^# branch\.ab \+(\d+) -(\d+)/.exec(L))) { o.ahead = Number(m[1]); o.behind = Number(m[2]); continue; }
    if ((m = /^1 (.)(.) \S+ \S+ \S+ \S+ \S+ \S+ (.+)$/.exec(L))) { any = true; if (m[1] !== '.') o.staged.push({ path: m[3], code: m[1] }); if (m[2] !== '.') o.changed.push({ path: m[3], code: m[2] }); continue; }
    if ((m = /^2 (.)(.) \S+ \S+ \S+ \S+ \S+ \S+ \S+ ([^\t]+)\t(.+)$/.exec(L))) { any = true; o.renamed.push({ from: m[4], to: m[3] }); if (m[1] !== '.') o.staged.push({ path: m[3], code: m[1] }); if (m[2] !== '.') o.changed.push({ path: m[3], code: m[2] }); continue; }
    if ((m = /^u \S+ \S+ \S+ \S+ \S+ \S+ \S+ \S+ \S+ (.+)$/.exec(L))) { any = true; o.conflicts.push(m[1]); continue; }
    if ((m = /^\? (.+)$/.exec(L))) { any = true; o.untracked.push(m[1]); continue; }
    if ((m = /^! (.+)$/.exec(L))) { o.ignored.push(m[1]); continue; }
  }
  o.ok = any; if (!any) o.why = 'not_status';
  o.clean = any && !o.staged.length && !o.changed.length && !o.untracked.length && !o.conflicts.length;
  return o;
}

export function parseLastCommit(text) {
  const line = String(text || '').split(/\r?\n/).find((l) => /^[0-9a-f]{40}\t/.test(l));
  if (!line) return { ok: false };
  const [hash, author, date, ...rest] = line.split('\t');
  return { ok: true, hash, short: hash.slice(0, 8), author, date, subject: rest.join('\t') };
}
