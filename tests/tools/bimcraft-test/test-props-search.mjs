#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — developer test. MW.76: the matching rules of the Properties / tool-settings search (props-search-core.js). */
import { fold, words, matchRow, markRanges, cleanQuery } from '../../public_html/assets/apps/bimcraft/dev/props-search-core.js';
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) pass++; else { fail++; console.log('FAIL ' + m, d ?? ''); } };
ok(fold('Brandschutzklasse FÉU') === 'brandschutzklasse feu', 'fold lowers and drops accents');
ok(fold('Résistance au feu') === 'resistance au feu', 'accents in French');
ok(JSON.stringify(words('  Fire   RATING ')) === '["fire","rating"]', 'words split');
ok(words('').length === 0 && words('   ').length === 0, 'blank query has no words');
ok(words('a b c d e f g h i j k l m n o').length === 12, 'at most 12 words');
ok(cleanQuery('x'.repeat(500)).length === 200, 'query cut at 200');
ok(matchRow(['Pset_WallCommon', 'FireRating', '2HR'], words('fire 2hr')), 'words match across set, name, value');
ok(!matchRow(['Pset_WallCommon', 'FireRating', '2HR'], words('fire 3hr')), 'every word must match');
ok(matchRow(['Pset_X', 'Résistance', '1'], words('resistance')), 'accent-blind match');
ok(matchRow(['Pset_X', 'resistance', '1'], words('RÉSISTANCE')), 'accent-blind query');
ok(matchRow(['a'], []), 'no words = every row');
ok(JSON.stringify(markRanges('FireRating', ['fire', 'rat'])) === '[[0,4],[4,7]]' || JSON.stringify(markRanges('FireRating', ['fire', 'rat'])) === '[[0,7]]', 'adjacent ranges', markRanges('FireRating', ['fire', 'rat']));
ok(JSON.stringify(markRanges('Fire fire', ['fire'])) === '[[0,4],[5,9]]', 'every occurrence');
ok(JSON.stringify(markRanges('Résistance', ['esist'])) === '[[1,6]]', 'mark lands on the original letters', markRanges('Résistance', ['esist']));
ok(JSON.stringify(markRanges('ab', ['zz'])) === '[]', 'no hit, no mark');
ok(JSON.stringify(markRanges('aaa', ['aa'])) === '[[0,2]]', 'non-overlapping scan', markRanges('aaa', ['aa']));
// NFD input (a decomposed e + accent) keeps the mark on both code units
const dec = 'Résistance';
ok(matchRow([dec], ['resistance']), 'decomposed accent matches');
const m = markRanges(dec, ['resi']);
ok(m.length === 1 && m[0][0] === 0 && m[0][1] === 5, 'decomposed accent range covers its combining mark', m);
console.log(`props-search-core: ${pass} ok, ${fail} failed`);
process.exit(fail ? 1 : 0);
