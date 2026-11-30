/* SPDX-License-Identifier: Apache-2.0 */
/**
 * certpack.js — material a person starts a safety-case folder from (0.12 EC.17.2; DOM-free).
 *
 * WHAT THIS IS: templates in OUR words for the records safety standards for software ask people to keep (plan, requirements, design,
 * coding rules and deviations, static analysis, verification, traceability, tool use, review, release), and the parts of those records
 * that the add-on can fill from the project: the function list and call graph, every rule finding as a deviation row, the run-time
 * error proof counts, requirement-to-code links found from tags in the comments, tool versions, git state and a SHA-256 of every source.
 *
 * WHAT THIS IS NOT: a certificate, an assessment, or a statement that any standard is met. We do not hold IEC 61508, ISO 26262,
 * IEC 62304, DO-178C or any other standard, so NO clause number, work-product name or objective is taken from one: the "Clause in your
 * standard" columns are left empty for the person who holds the document. Code generation "to a certified standard" and tool
 * qualification by a certification body need that body and are not offered. The records are only as good as the people who fill in
 * and sign them.
 *
 *   STANDARDS                     [{ id, label }]   the names the person can pick; the pick only changes the label printed on the pages
 *   sha256(bytes | string) → hex  (FIPS 180-4, written out here so the page needs nothing else)
 *   traceMatrix({ requirements, files, functions }) → { rows, gaps: { noCode, unknownTags, untagged }, tags }
 *   buildCertPack({ project, files, analysis, proof, lang, requirements, tools, git, date }) → { files: { path: markdown }, index: [{ path, title, generated }], warnings }
 */
import { tokenize } from './ctoken.js';
import { analyze } from './analyze.js';
import { msg as say } from './messages.js';

export const STANDARDS = Object.freeze([
  { id: 'generic', get label() { return say('firmware.say.certpack.standard_no_standard_picked'); } }, { id: 'iec61508', get label() { return say('firmware.say.certpack.standard_iec_61508_functional_safety_ge'); } }, { id: 'iso26262', get label() { return say('firmware.say.certpack.standard_iso_26262_road_vehicles'); } },
  { id: 'iec62304', get label() { return say('firmware.say.certpack.standard_iec_62304_medical_device_softw'); } }, { id: 'do178', get label() { return say('firmware.say.certpack.standard_do_178c_airborne_software'); } }, { id: 'en50128', get label() { return say('firmware.say.certpack.standard_en_50128_railway_software'); } },
]);

// ---------------------------------------------------------------------------------------------------- SHA-256, FIPS 180-4
const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
export function sha256(input) {
  const msg = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const len = msg.length, total = (((len + 8) >> 6) + 1) << 6, buf = new Uint8Array(total); buf.set(msg); buf[len] = 0x80;
  const dv = new DataView(buf.buffer); dv.setUint32(total - 8, Math.floor((len * 8) / 4294967296)); dv.setUint32(total - 4, (len * 8) >>> 0);
  const w = new Uint32Array(64), rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) { const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0; }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g), t1 = (hh + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), mj = (a & b) ^ (a & c) ^ (b & c), t2 = (S0 + mj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, '0')).join('');
}

// ---------------------------------------------------------------------------------------------------- requirement tags
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cell = (s) => String(s === undefined || s === null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const table = (head, rows) => [`| ${head.map(cell).join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)].join('\n');
/**
 * Links from requirement ids to the functions that mention them in a comment (the comment sits inside the function, or ends up to 3 lines above it).
 * requirements: [{ id, text }]; functions: [{ name, file, line, endLine }]; files: { name: source }.
 */
export function traceMatrix({ requirements = [], files = {}, functions = [] } = {}) {
  const ids = requirements.map((r) => String(r.id)), known = new Set(ids);
  const generic = /\b[A-Z][A-Z0-9]{1,9}-\d{1,6}(?:\.\d+)*\b/g;
  const reqRe = ids.length ? new RegExp('(?<![A-Za-z0-9_-])(' + ids.map(esc).join('|') + ')(?![A-Za-z0-9_])', 'g') : null;
  const tags = []; // { id, file, line, fn }
  for (const file of Object.keys(files).sort()) {
    if (!/\.(c|h|inc|cpp|hpp|cc|rs)$/i.test(file)) continue;
    const comments = /\.rs$/i.test(file) ? rustComments(files[file]) : tokenize(files[file], file).comments;
    const here = functions.filter((f) => f.file === file).sort((a, b) => a.line - b.line);
    for (const c of comments) {
      const found = new Set();
      if (reqRe) for (const m of c.text.matchAll(reqRe)) found.add(m[1]);
      for (const m of c.text.matchAll(generic)) if (/(?:req|requirement|implements|satisfies|@req|traces?)/i.test(c.text)) found.add(m[0]);
      if (!found.size) continue;
      const inside = here.find((f) => c.line >= f.line && c.line <= f.endLine);
      const below = here.find((f) => f.line > c.endLine && f.line - c.endLine <= 3);
      const fn = inside || below || null;
      for (const id of found) tags.push({ id, file, line: c.line, fn: fn ? fn.name : null });
    }
  }
  const byReq = new Map(ids.map((i) => [i, new Set()]));
  const unknownTags = [];
  for (const t of tags) { if (known.has(t.id)) { if (t.fn) byReq.get(t.id).add(t.fn); else unknownTags.push({ ...t, why: 'no_function' }); } else if (ids.length) unknownTags.push({ ...t, why: 'unknown_id' }); }
  const tagged = new Set(tags.filter((t) => t.fn && known.has(t.id)).map((t) => t.fn));
  const rows = requirements.map((r) => ({ id: String(r.id), text: r.text || '', functions: [...byReq.get(String(r.id))].sort() }));
  return { rows, tags, gaps: { noCode: rows.filter((r) => !r.functions.length).map((r) => r.id), unknownTags, untagged: functions.filter((f) => !tagged.has(f.name)).map((f) => f.name) } };
}
function rustComments(src) { const out = []; String(src).split(/\r?\n/).forEach((l, i) => { const m = /\/\/(.*)$/.exec(l); if (m) out.push({ line: i + 1, endLine: i + 1, text: m[1] }); }); return out; }

// ---------------------------------------------------------------------------------------------------- the pack
const disclaim = () => say('firmware.say.certpack.disclaim');
const rule = (id) => id.replace(/^firmware\./, '');
export function buildCertPack({ project = {}, files = {}, analysis = null, proof = null, lang = null, requirements = [], tools = {}, git = null, date = '' } = {}) {
  const name = project.name || 'firmware', version = project.version || '0.0.0', std = STANDARDS.find((s) => s.id === project.standard) || STANDARDS[0];
  const warnings = [];
  const an = analysis || analyze(Object.fromEntries(Object.entries(files).filter(([k]) => /\.(c|h|inc)$/i.test(k))));
  if (!analysis) warnings.push('analysis_made_here');
  if (!requirements.length) warnings.push('no_requirements');
  const when = date || say('firmware.say.certpack.not_set');
  const std1 = std.id === 'generic' ? say('firmware.say.certpack.your_standard') : std.label;
  const head = (title, extra = '') => `# ${title}\n\nProject: ${name} ${version}${project.owner ? ' · Owner: ' + project.owner : ''}${project.integrity ? say('firmware.say.certpack.integrity_level', { integrity: project.integrity }) : ''}\nStandard picked: ${std.label}\nDate: ${when}\n\n> ${disclaim()}\n${extra ? '\n' + extra + '\n' : ''}`;
  const out = {}, index = [];
  const add = (path, title, text, generated) => { out[path] = text.endsWith('\n') ? text : text + '\n'; index.push({ path, title, generated }); };
  const blank = (n) => Array.from({ length: n }, () => ['', '', '', '']);

  add('00-readme.md', say('firmware.say.certpack.about_this_folder'), head(say('firmware.say.certpack.about_this_folder')) + `\nThe pages in this folder are a starting point for the records ${std1} asks people to keep for software. Pages marked "filled from the project" were made from your files; the others are blank forms in our words.\n\n` +
    table([say('firmware.say.certpack.col_page'), say('firmware.say.certpack.what_it_is'), say('firmware.say.certpack.filled_from_the_project')], []) + '\n', false);
  // (the index table is rebuilt at the end, when every page is known)

  add('01-software-plan.md', say('firmware.say.certpack.software_plan'), head(say('firmware.say.certpack.software_plan')) + `
## Scope and purpose

- What the software does:
- What it must never do:
- Hardware and operating environment:
- Integrity level or class, and who set it:

## Life cycle

${table([say('firmware.say.certpack.col_stage'), say('firmware.say.certpack.what_is_done'), say('firmware.say.certpack.col_who'), say('firmware.say.certpack.col_output'), say('firmware.say.certpack.clause_in', { std1 })], [['Requirements', '', '', '', ''], ['Design', '', '', '', ''], ['Coding', '', '', '', ''], [say('firmware.say.certpack.unit_checks'), '', '', '', ''], ['Integration', '', '', '', ''], [say('firmware.say.certpack.system_test'), '', '', '', ''], ['Release', '', '', '', '']])}

## People and independence

${table([say('firmware.say.certpack.col_role'), say('firmware.say.certpack.col_name'), say('firmware.say.certpack.independent_of_the_author'), say('firmware.say.certpack.col_date')], [['Author', '', '', ''], ['Reviewer', '', '', ''], ['Tester', '', '', ''], ['Approver', '', '', '']])}

## Methods and tools

- Language and coding rules (see page 04):
- Static checks (see page 05):
- Version control and baselines (see page 10):
`, false);

  add('02-requirements.md', say('firmware.say.certpack.page_requirements'), head(say('firmware.say.certpack.page_requirements')) + '\n' + (requirements.length ? table([say('firmware.say.certpack.col_id'), say('firmware.say.certpack.col_requirement'), say('firmware.say.certpack.verified_by_test_review_analysis'), say('firmware.say.certpack.clause_in', { std1 })], requirements.map((r) => [r.id, r.text || '', '', ''])) : say('firmware.say.certpack.no_requirements_were_given_add_them', { table: table([say('firmware.say.certpack.col_id'), say('firmware.say.certpack.col_requirement'), say('firmware.say.certpack.verified_by_test_review_analysis'), say('firmware.say.certpack.clause_in', { std1 })], blank(5)) })), requirements.length > 0);

  const fns = an.functions;
  add('03-design.md', say('firmware.say.certpack.design_functions_and_calls'), head(say('firmware.say.certpack.design_functions_and_calls'), say('firmware.say.certpack.filled_from_the_project_functions_in', { count: fns.length, units: an.counts.units })) + `\n${table([say('firmware.say.certpack.col_function'), say('firmware.say.certpack.col_file'), say('firmware.say.certpack.col_line'), say('firmware.say.certpack.col_lines'), say('firmware.say.certpack.col_complexity'), say('firmware.say.certpack.col_calls')], fns.map((f) => [f.name, f.file, f.line, f.endLine - f.line + 1, f.complexity, f.calls.join(', ')]))}\n\n## Design decisions to write down\n\n- Why the structure is as it is:\n- Interfaces to hardware and other software:\n- What happens on a fault:\n`, true);

  const dev = an.findings;
  add('04-coding-rules-deviations.md', say('firmware.say.certpack.coding_rules_and_deviations'), head(say('firmware.say.certpack.coding_rules_and_deviations'), say('firmware.say.certpack.filled_from_the_project_findings_from', { count: dev.length })) + `
## Rules used

- The add-on's C checks: a subset of the MISRA C:2012 rules, matched from public summaries. We do not hold the document, so the numbers and topics are NOT checked against it (see the add-on's own pages).
- Your own rules and limits (complexity ${an.over ? say('firmware.say.certpack.limit_as_set_in_the_panel') : ''}):

## Deviation record

Every finding is listed as open. Fix it, or write why it is acceptable, and have it approved.

${table([say('firmware.say.certpack.col_file'), say('firmware.say.certpack.col_line'), say('firmware.say.certpack.col_rule'), say('firmware.say.certpack.col_category'), say('firmware.say.certpack.col_status'), say('firmware.say.certpack.col_justification'), say('firmware.say.certpack.approved_by'), say('firmware.say.certpack.col_date')], dev.map((f) => [f.file, f.line, f.rule, f.category, 'open', '', '', '']))}
${dev.length ? '' : say('firmware.say.certpack.no_findings_were_reported_that_is')}`, true);

  const total = proof ? proof.counts : null;
  add('05-static-analysis.md', say('firmware.say.certpack.static_analysis_record'), head(say('firmware.say.certpack.static_analysis_record')) + `
## Rule checks (C)

- Files read: ${an.counts.files}, units: ${an.counts.units}, functions: ${an.counts.functions}
- Findings: ${an.counts.findings} (mandatory ${an.counts.byCategory.mandatory}, required ${an.counts.byCategory.required}, advisory ${an.counts.byCategory.advisory})
- Not looked at by these checks: rule families 1, 5, 6, 9, 10, 11, 14, 18, 22 and the directives
- Reading problems: ${an.problems.length}${an.notHandled.length ? '; passed over by the preprocessor: ' + an.notHandled.map((x) => x.code + ' ' + x.detail).join(', ') : ''}

## C++ and Rust checks

${lang ? say('firmware.say.certpack.findings', { count: lang.findings.length, value: lang.findings.length ? '\n\n' + table([say('firmware.say.certpack.col_file'), say('firmware.say.certpack.col_line'), say('firmware.say.certpack.col_rule')], lang.findings.map((f) => [f.file, f.line, f.rule])) : '' }) : say('firmware.say.certpack.not_run_for_this_pack')}

## Proof of no run-time errors (a subset of C)

${total ? `- Operations checked: ${total.checks}; proved safe: ${total.safe}; possible errors: ${total.possible}; certain errors: ${total.definite}\n- Functions: ${proof.functions.map((f) => f.name + ' (' + f.status + ')').join(', ')}\n- Passed over: ${proof.notes.length ? proof.notes.map((n) => n.what + ' in ' + n.fn).join('; ') : 'nothing'}\n- The assumptions the proof makes are part of this record: integer widths, one range per global for the whole program, no interrupts or threads, functions outside the files change nothing but the arrays handed to them, pointers other than array parameters are not followed.` : say('firmware.say.certpack.not_run_for_this_pack')}

## Reviewer's notes

-
`, true);

  add('06-verification.md', say('firmware.say.certpack.verification_plan_and_test_record'), head(say('firmware.say.certpack.verification_plan_and_test_record')) + `\n## Plan\n\n- Levels (unit, integration, system):\n- How coverage is measured, and the target:\n- Environment and the tools (page 08):\n\n## Test record\n\n${table([say('firmware.say.certpack.test_id'), say('firmware.say.certpack.requirement_id'), say('firmware.say.certpack.col_level'), say('firmware.say.certpack.col_procedure'), say('firmware.say.certpack.col_expected'), say('firmware.say.certpack.col_result'), say('firmware.say.certpack.col_date'), say('firmware.say.certpack.col_tester')], blank(0).concat([['', '', '', '', '', '', '', ''], ['', '', '', '', '', '', '', ''], ['', '', '', '', '', '', '', '']].map((r) => r.slice(0, 8))))}\n\n## Coverage\n\n${table([say('firmware.say.certpack.col_measure'), say('firmware.say.certpack.col_target'), say('firmware.say.certpack.col_result'), say('firmware.say.certpack.col_tool')], [['Statement', '', '', ''], ['Branch', '', '', ''], ['Other', '', '', '']])}\n`, false);

  const tm = traceMatrix({ requirements, files, functions: fns });
  add('07-traceability.md', say('firmware.say.certpack.page_traceability'), head(say('firmware.say.certpack.page_traceability'), say('firmware.say.certpack.filled_from_the_project_links_found')) + `\n## Requirements to code\n\n${tm.rows.length ? table([say('firmware.say.certpack.col_requirement'), say('firmware.say.certpack.col_text'), say('firmware.say.certpack.functions_that_name_it')], tm.rows.map((r) => [r.id, r.text, r.functions.join(', ') || '(none)'])) : say('firmware.say.certpack.no_requirements_were_given')}\n\n## Gaps\n\n- Requirements with no code: ${tm.gaps.noCode.join(', ') || 'none'}\n- Tags that name no known requirement, or sit outside a function: ${tm.gaps.unknownTags.map((t) => t.id + ' (' + t.file + ':' + t.line + ')').join(', ') || 'none'}\n- Functions that name no requirement: ${tm.gaps.untagged.join(', ') || 'none'}\n\nA link from a comment shows that someone wrote the tag. It does not show that the code does what the requirement says: that is for the verification record.\n`, true);

  const toolRows = Object.entries(tools).map(([k, v]) => [k, v, '', '', '']);
  add('08-tools.md', say('firmware.say.certpack.tool_use_and_qualification'), head(say('firmware.say.certpack.tool_use_and_qualification')) + `\n${table([say('firmware.say.certpack.col_tool'), say('firmware.say.certpack.version_first_line_it_printed'), say('firmware.say.certpack.used_for'), say('firmware.say.certpack.what_a_wrong_result_would_cause'), say('firmware.say.certpack.confidence_and_how_it_was_established')], toolRows.length ? toolRows : blank(3).map((r) => [...r, '']))}\n\n## Tools made by CadCraft in this folder\n\n- The rule checks, the proof of no run-time errors, the C++ and Rust checks: aids with narrow checks that miss cases. They have not been qualified by anyone, and the pages above say so. If a result from them is relied on, the person doing so has to establish confidence for that use.\n- Qualification by a body that certifies tools is not offered here.\n`, toolRows.length > 0);

  add('09-review.md', say('firmware.say.certpack.review_record'), head(say('firmware.say.certpack.review_record')) + `\n## Checklist\n\n${table([say('firmware.say.certpack.col_question'), say('firmware.say.certpack.yes_no_not_applicable'), say('firmware.say.certpack.col_note')], [[say('firmware.say.certpack.does_the_code_match_the_design'), '', ''], [say('firmware.say.certpack.is_every_requirement_the_code_claims'), '', ''], [say('firmware.say.certpack.are_all_deviations_page_04_justified'), '', ''], [say('firmware.say.certpack.were_run_time_error_alarms_page'), '', ''], [say('firmware.say.certpack.is_anything_untested_that_should_not'), '', ''], [say('firmware.say.certpack.are_the_tools_used_the_ones'), '', '']])}\n\n## Sign-off\n\n${table([say('firmware.say.certpack.col_reviewer'), say('firmware.say.certpack.col_role'), say('firmware.say.certpack.col_decision'), say('firmware.say.certpack.col_date'), say('firmware.say.certpack.col_signature')], [['', '', '', '', ''], ['', '', '', '', '']])}\n`, false);

  const hashes = Object.keys(files).filter((k) => /\.(c|h|inc|cpp|hpp|cc|rs|ld|mk|cmake|txt|md)$/i.test(k) || /^Makefile$/.test(k)).sort().map((k) => [k, sha256(files[k]), (typeof files[k] === 'string' ? new TextEncoder().encode(files[k]).length : files[k].length)]);
  add('10-release.md', say('firmware.say.certpack.release_record'), head(say('firmware.say.certpack.release_record'), say('firmware.say.certpack.filled_from_the_project_the_sha')) + `\n## Baseline\n\n- Version: ${version}\n- Version control: ${git ? 'branch ' + (git.branch || '?') + (git.commit ? ', commit ' + git.commit : '') + (git.dirty ? say('firmware.say.certpack.with_uncommitted_changes') : ', clean') : say('firmware.say.certpack.not_read_the_git_state_needs')}\n\n## Files\n\n${table([say('firmware.say.certpack.col_file'), 'SHA-256', say('firmware.say.certpack.col_bytes')], hashes)}\n\n## Known open items\n\n- Open deviations: ${dev.length}\n- Open run-time alarms: ${total ? total.possible + total.definite : say('firmware.say.certpack.proof_not_run')}\n- Untested: \n\n## Approval\n\n${table([say('firmware.say.certpack.col_name'), say('firmware.say.certpack.col_role'), say('firmware.say.certpack.col_decision'), say('firmware.say.certpack.col_date'), say('firmware.say.certpack.col_signature')], [['', '', '', '', '']])}\n`, true);

  // the cover page now that every page is known
  out['00-readme.md'] = head(say('firmware.say.certpack.about_this_folder')) + `\nThe pages in this folder are a starting point for the records ${std1} asks people to keep for software. Pages marked "filled from the project" were made from your files; the others are blank forms in our words. The "Clause in …" columns are empty on purpose: we do not hold the standard, so no clause number, work-product name or objective is taken from it.\n\n${table([say('firmware.say.certpack.col_page'), say('firmware.say.certpack.what_it_is'), say('firmware.say.certpack.filled_from_the_project')], index.filter((i) => i.path !== '00-readme.md').map((i) => [i.path, i.title, i.generated ? 'yes' : 'no']))}\n`;
  index[0].generated = false;
  return { files: out, index, warnings, trace: tm };
}
