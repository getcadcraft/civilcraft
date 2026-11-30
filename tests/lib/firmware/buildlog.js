/* SPDX-License-Identifier: Apache-2.0 */
/**
 * buildlog.js — a build log read into problems (0.12 EC.17; DOM-free, no imports). Reads the message forms GCC, clang, the GNU linker,
 * lld, make, CMake and Ninja print, as seen in their output on real builds (bin/test-firmware.mjs builds on this server with gcc 11,
 * clang, GNU ld 2.38 and GNU make and reads those logs; CMake, Ninja and lld forms are from their documented output and are not run by us).
 *
 *   parseBuildLog(text) → { problems, counts: { error, warning, note }, lines }
 *   problem = { id, code, severity: 'error' | 'warning' | 'info', text, file, line, col, flag, tool, about: [{ kind: 'file', id, line }],
 *               source: { kind: 'engine', name: 'cc-firmware' } }       (the shared Problems shape, with the file position kept beside it)
 *   codes: firmware.build.compile · .link.undefined · .link.overflow · .link.multiple · .link.other · .make · .cmake · .ninja · .tool
 */

const SRC = { kind: 'engine', name: 'cc-firmware' };
const sev = (w) => (/error/.test(w) ? 'error' : w === 'warning' ? 'warning' : 'info');

export function parseBuildLog(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\u001b\[[0-9;]*[A-Za-z]/g, '').split('\n');
  const problems = [], seen = new Set();
  const add = (code, severity, msg, o = {}) => {
    const p = { id: 'firmware:' + code + ':' + (o.file || '') + ':' + (o.line || 0) + ':' + problems.length, code: 'firmware.build.' + code, severity, text: msg.trim().slice(0, 600), file: o.file || '', line: o.line || 0, col: o.col || 0, flag: o.flag || '', tool: o.tool || '', about: o.file ? [{ kind: 'file', id: o.file, line: o.line || 0 }] : [], source: SRC };
    const k = p.code + '|' + p.file + '|' + p.line + '|' + p.col + '|' + p.text; if (seen.has(k)) return null; seen.add(k); problems.push(p); return p;
  };
  let inFunction = '';
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i]; let m;
    if (!L.trim()) continue;
    // the linker: "<ld>: <object>: in function `main':" then "<file>:<line>: undefined reference to `x'" or "<file>:(.text+0x1c): undefined …"
    if ((m = /^(?:.*?\bld(?:\.bfd|\.gold|\.lld)?(?:\.exe)?: )?(.*?): [Ii]n function [`'"]([^'"`]+)['"`]:?$/.exec(L))) { inFunction = m[2]; continue; }
    if ((m = /^(?:.*?\bld(?:\.bfd|\.gold)?(?:\.exe)?: )?(.+?):(?:(\d+)|\(([^)]+)\)): (undefined reference to|multiple definition of) [`'"]([^'"`]+)['"`](.*)$/.exec(L))) {
      add(m[4].startsWith('undefined') ? 'link.undefined' : 'link.multiple', 'error', m[4] + ' ' + m[5] + (inFunction ? ' (in ' + inFunction + ')' : '') + m[6], { file: m[1], line: Number(m[2]) || 0, tool: 'ld' }); continue;
    }
    if ((m = /\bld\.lld(?:\.exe)?: error: (undefined symbol|duplicate symbol): (.+)$/.exec(L))) { add(m[1].startsWith('undefined') ? 'link.undefined' : 'link.multiple', 'error', m[1] + ' ' + m[2], { tool: 'lld' }); continue; }
    if ((m = /region [`'"]([^'"`]+)['"`] overflowed by (\d+) bytes/.exec(L))) { add('link.overflow', 'error', L.replace(/^.*?\bld(?:\.bfd)?(?:\.exe)?: /, ''), { tool: 'ld' }).overflow = { region: m[1], bytes: Number(m[2]) }; continue; }
    if ((m = /section [`'"]([^'"`]+)['"`] will not fit in region [`'"]([^'"`]+)['"`]/.exec(L))) { add('link.overflow', 'error', L.replace(/^.*?\bld(?:\.bfd)?(?:\.exe)?: /, ''), { tool: 'ld' }); continue; }
    // the compilers: file:line:col: severity: text [-Wflag]
    if ((m = /^(.+?):(\d+):(?:(\d+):)? (fatal error|error|warning|note): (.*?)(?: \[(-W[^\]]+)\])?$/.exec(L)) && !/^\s/.test(L)) {
      const s = sev(m[4]); if (m[4] === 'note' && problems.length && problems[problems.length - 1].code === 'firmware.build.compile') { problems[problems.length - 1].notes = (problems[problems.length - 1].notes || []).concat(m[1] + ':' + m[2] + ': ' + m[5]); continue; }
      add('compile', s, m[5], { file: m[1], line: Number(m[2]), col: Number(m[3]) || 0, flag: m[6] || '', tool: 'cc' }); continue;
    }
    if ((m = /^(.+?):(\d+): (Error|Warning): (.*)$/.exec(L))) { add('compile', sev(m[3].toLowerCase()), m[4], { file: m[1], line: Number(m[2]), tool: 'as' }); continue; }   // the assembler
    if ((m = /^(collect2|clang(?:-\d+)?|(?:[\w.-]+-)?gcc(?:-\d+)?|cc1|(?:[\w.-]+-)?g\+\+): (fatal error|error): (.*)$/.exec(L))) { add('tool', 'error', m[3], { tool: m[1] }); continue; }
    if ((m = /^.*?\bld(?:\.bfd|\.gold|\.lld)?(?:\.exe)?: (?:error: )?(cannot find .*|cannot open .*|.* not found.*|warning: .*|.*: file not recognized.*)$/.exec(L))) { add('link.other', /^warning/.test(m[1]) ? 'warning' : 'error', m[1], { tool: 'ld' }); continue; }
    // make
    if ((m = /^(?:g?make|mingw32-make)(?:\.exe)?(?:\[\d+\])?: \*\*\* (.*)$/.exec(L))) {
      const at = /^\[(.+?):(\d+): (.+?)\] (.*)$/.exec(m[1]) || /^\[(.+?)\] (.*)$/.exec(m[1]);
      add('make', 'error', m[1], at && at.length === 5 ? { file: at[1], line: Number(at[2]), tool: 'make' } : { tool: 'make' }); continue;
    }
    if ((m = /^(.+?):(\d+): \*\*\* (.*)$/.exec(L))) { add('make', 'error', m[3], { file: m[1], line: Number(m[2]), tool: 'make' }); continue; }
    // CMake: "CMake Error at CMakeLists.txt:12 (message):" then indented lines
    if ((m = /^CMake (Error|Warning|Deprecation Warning)(?: \(dev\))?(?: at (.+?):(\d+) \(([^)]*)\))?:?\s*(.*)$/.exec(L))) {
      const body = [m[5]]; let j = i + 1; while (j < lines.length && (/^\s+\S/.test(lines[j]) || (lines[j] === '' && /^\s+\S/.test(lines[j + 1] || '')))) { if (lines[j].trim()) body.push(lines[j].trim()); j++; }
      add('cmake', m[1] === 'Error' ? 'error' : 'warning', body.filter(Boolean).join(' ') || 'CMake ' + m[1], { file: m[2] || '', line: Number(m[3]) || 0, tool: 'cmake' }); i = j - 1; continue;
    }
    if ((m = /^ninja: (error: .*|build stopped: .*)$/.exec(L))) { add('ninja', 'error', m[1], { tool: 'ninja' }); continue; }
    if ((m = /^FAILED: (.*)$/.exec(L))) { add('ninja', 'error', 'failed: ' + m[1], { tool: 'ninja' }); continue; }
  }
  const counts = { error: 0, warning: 0, info: 0 }; for (const p of problems) counts[p.severity]++;
  return { problems, counts, lines: lines.length };
}
