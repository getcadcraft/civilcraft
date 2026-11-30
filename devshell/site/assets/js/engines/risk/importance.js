/* SPDX-License-Identifier: Apache-2.0 */
import { faultTree, REPEATED_LIMIT } from './logic.js';

/**
 * importance.js — the Fussell–Vesely importance in its cut-set form (0.12 EC.22).
 *
 * faultTree() (logic.js) gives `fussellVesely` as (P − P(event never occurs)) / P, which is the same number as its `criticality`. The measure as
 * Fussell and Vesely defined it, and as textbooks print it, is the probability that at least one minimal cut set CONTAINING the event occurs,
 * divided by the top event probability:
 *     FV(i) = P( ∪ { C : C a minimal cut set, i ∈ C } ) / P(top)
 * (read in Andrews & Lunt, "An Introduction to Fault Tree Analysis", University of Nottingham, § 7, whose worked values the tests reproduce).
 * The union is computed exactly, as a fault tree of its own (an OR of ANDs), so events shared between cut sets are not counted twice.
 * → { eventId: number | null }  (null where the exact union is out of reach: more than REPEATED_LIMIT shared events)
 */
export function fussellVeselyCutSets(cutSets, events, top) {
  const out = {}, ids = new Set(cutSets.flat());
  for (const id of ids) {
    const mine = cutSets.filter((s) => s.includes(id));
    if (!(top > 0)) { out[id] = 0; continue; }
    const shared = new Map(); for (const s of mine) for (const e of s) shared.set(e, (shared.get(e) || 0) + 1);
    if ([...shared.values()].filter((c) => c > 1).length > REPEATED_LIMIT) { out[id] = null; continue; }
    const tree = mine.length === 1 && mine[0].length === 1 ? { event: id } : { or: mine.map((s) => (s.length === 1 ? { event: s[0] } : { and: s.map((e) => ({ event: e })) })) };
    const r = faultTree(mine.length === 1 && mine[0].length > 1 ? tree.or[0] : tree, events);
    out[id] = r.ok && r.top !== null ? r.top / top : null;
  }
  return out;
}
