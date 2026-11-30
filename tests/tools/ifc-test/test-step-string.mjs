// SPDX-License-Identifier: Apache-2.0
// PERF.73 (0.11): stepString / stepList / stepBool in lib/ifc/step.js give the same text as the copies typed into
// CivilCraft's ifc-civil.js, DetailCraft's ifc.js, PartCraft's ifc-export.js and Landscape's ifc-landscape.js.
//   node tools/ifc-test/test-step-string.mjs
import { stepString, stepList, stepBool } from '../../lib/ifc/step.js';
const old = (str) => { // the text that was typed into five files (verbatim)
  let out = '';
  for (const ch of String(str ?? '')) {
    const c = ch.codePointAt(0);
    if (c === 39) out += "''";
    else if (c === 92) out += '\\\\';
    else if (c >= 32 && c < 127) out += ch;
    else { const u = []; for (let i = 0; i < ch.length; i++) u.push(ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')); out += '\\X2\\' + u.join('') + '\\X0\\'; }
  }
  return "'" + out + "'";
};
let ok = 0, bad = 0;
const check = (name, a, b) => { if (a === b) ok++; else { bad++; console.log('FAIL', name, JSON.stringify(a), JSON.stringify(b)); } };
const cases = ['', 'plain', "it's", 'back\\slash', 'tab\there', 'line\nbreak', 'é ü ß', 'Ωμέγα', '日本語', '😀 emoji', '\u0000', 'a\u{1F600}b\u{10FFFF}', null, undefined, 0, 12.5, true];
for (const c of cases) check('string ' + String(c), stepString(c), old(c));
for (let cp = 0; cp < 0x3000; cp += 7) check('cp ' + cp, stepString(String.fromCodePoint(cp) + "'" + cp), old(String.fromCodePoint(cp) + "'" + cp));
check('list', stepList(['#1', '#2', '.T.']), '(#1,#2,.T.)');
check('empty list', stepList([]), '()');
check('bool', stepBool(1) + stepBool(0), '.T..F.');
console.log(ok + ' passed, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
