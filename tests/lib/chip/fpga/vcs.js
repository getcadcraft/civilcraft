/* SPDX-License-Identifier: Apache-2.0 */
/**
 * vcs.js — version control state and a build pipeline file for an FPGA project (0.12 EC.16). DOM-free.
 *
 * State, two ways, both said on the page:
 *  1. Inside CadCraft (always there): every build records the SHA-256 of each input file; changesSince(build, hashes) says which
 *     files changed, were added or were removed since then. This is our own record, not a version control system.
 *  2. From git (when the person uses it): the page reads the text of `git status --porcelain=v2 --branch`, which the person adds as
 *     a project file (git-status.txt) or which a pipeline writes; parseGitStatus gives the branch, the commit, ahead/behind and the
 *     changed files. CadCraft does not run git itself: Studio's run script works in a fresh copy of the project's files, which is
 *     not the person's repository. Format: git's documented "porcelain version 2".
 *
 *   pipelineFile(kind, project, plan) → { name, text }     kind: 'github' | 'gitlab' — a workflow that checks the sources out and runs
 *     fpga/build.sh on a runner that has the tools (a runner of the person's own: the tools are not installed by the file), keeps out/.
 *   ignoreFile(project) → text for .gitignore (the tools' output folders)
 */
export function parseGitStatus(text) {
  const s = { branch: '', commit: '', upstream: '', ahead: 0, behind: 0, changed: [], untracked: [], conflicts: [], clean: true, ok: false };
  for (const l of String(text || '').split(/\r?\n/)) {
    let m;
    if ((m = /^# branch\.oid (\S+)/.exec(l))) { s.commit = m[1] === '(initial)' ? '' : m[1]; s.ok = true; }
    else if ((m = /^# branch\.head (.+)$/.exec(l))) { s.branch = m[1] === '(detached)' ? '' : m[1]; s.ok = true; }
    else if ((m = /^# branch\.upstream (.+)$/.exec(l))) s.upstream = m[1];
    else if ((m = /^# branch\.ab \+(\d+) -(\d+)/.exec(l))) { s.ahead = Number(m[1]); s.behind = Number(m[2]); }
    else if ((m = /^1 (\S\S) \S+ \S+ \S+ \S+ \S+ \S+ (.+)$/.exec(l))) s.changed.push({ file: m[2], staged: m[1][0] !== '.', unstaged: m[1][1] !== '.', code: m[1] });
    else if ((m = /^2 (\S\S) \S+ \S+ \S+ \S+ \S+ \S+ \S+ ([^\t]+)\t(.+)$/.exec(l))) s.changed.push({ file: m[2], from: m[3], staged: m[1][0] !== '.', unstaged: m[1][1] !== '.', code: m[1] });
    else if ((m = /^u (\S\S) (?:\S+ ){8}(.+)$/.exec(l))) s.conflicts.push(m[2]);
    else if ((m = /^\? (.+)$/.exec(l))) s.untracked.push(m[1]);
  }
  s.clean = !s.changed.length && !s.untracked.length && !s.conflicts.length;
  return s;
}

/** Which input files differ from a recorded build: { same, changed: [names], added, removed }. */
export function changesSince(build, hashes) {
  const was = (build && build.inputs) || {}, changed = [], added = [], removed = [];
  for (const [n, h] of Object.entries(hashes)) { if (!(n in was)) added.push(n); else if (was[n] !== h) changed.push(n); }
  for (const n of Object.keys(was)) if (!(n in hashes)) removed.push(n);
  return { same: !changed.length && !added.length && !removed.length, changed: changed.sort(), added: added.sort(), removed: removed.sort() };
}

export function pipelineFile(kind, project, plan) {
  const tools = [...new Set(plan.steps.map((s) => s.tool))].join(', '), out = plan.bitstream || 'out/';
  const safe = (project.name || 'fpga').replace(/[^\w-]+/g, '-');
  if (kind === 'gitlab') return { name: '.gitlab-ci.yml', text: [
    '# Build pipeline for "' + project.name + '", written by CadCraft Chip design.',   // i18n-ignore: CI file text written to a file
    '# The runner must already have these programs: ' + tools + '. This file does not put them there.',   // i18n-ignore: CI file text written to a file
    'stages:', '  - build', '', 'bitstream:', '  stage: build', '  tags:', '    - fpga', '  script:', '    - sh fpga/build.sh', '  artifacts:', '    when: always', '    paths:', '      - out/', ''].join('\n') };   // i18n-ignore: CI file text written to a file
  return { name: '.github/workflows/fpga-build.yml', text: [
    '# Build pipeline for "' + project.name + '", written by CadCraft Chip design.',   // i18n-ignore: CI file text written to a file
    '# The runner must already have these programs: ' + tools + '. This file does not put them there.',   // i18n-ignore: CI file text written to a file
    'name: fpga-build', 'on:', '  push:', '  pull_request:', '  workflow_dispatch:', '', 'jobs:', '  bitstream:', '    runs-on: [self-hosted, fpga]', '    steps:',   // i18n-ignore: CI file text written to a file
    '      - uses: actions/checkout@v4', '      - name: Build ' + out, '        run: sh fpga/build.sh', '      - uses: actions/upload-artifact@v4', '        if: always()', '        with:', '          name: ' + safe + '-out', '          path: out/', ''].join('\n') };   // i18n-ignore: CI file text written to a file
}

export function ignoreFile() {
  return ['# Tool outputs of the FPGA build (written by CadCraft Chip design)', 'out/', '*.jou', '*.log', '.Xil/', 'db/', 'incremental_db/', 'output_files/', ''].join('\n');
}
