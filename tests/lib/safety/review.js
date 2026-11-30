/* SPDX-License-Identifier: Apache-2.0 */
/**
 * review.js — reviews and sign-off kept as FILES (0.12 EC.22.2). DOM-free.
 *
 * Why files, not a server: the brief asked for sign-off on a team server, using the existing team / cloud folder services read-only from the
 * panel if possible. Those services are PHP on the live site (not ours to touch from this lane) and a safety file lives inside a drawing or a part,
 * not in the account. So a review is a plain record that travels: the owner asks for a review of one BASELINE, saves the review record as a
 * file (into a team folder, by mail, anywhere), each reviewer opens that file in their own copy of the add-on, adds a decision and saves it
 * back, and the owner opens the returned files, which are merged into the safety file. Nothing here needs a server and nothing is sent anywhere.
 *
 *   review   { id, name, scope (a baseline id), digest (that baseline's digest when the review was asked for), by, at, note,
 *              reviewers: [{ who, role, required }], decisions: [{ who, role, state, comment, at, sig }] }
 *   decision state: 'approved' | 'rejected' | 'changes' (approved once the named changes are made) ; latest decision of a person counts.
 *   sig      = SHA-256 of the canonical { review, digest, who, role, state, comment, at }. It is a FINGERPRINT: it shows that a decision was not
 *              edited after it was written and that it belongs to this review of this baseline. It does NOT prove who wrote it: the name is
 *              what the person typed (or the account name the host gave), and it is not an electronic signature.
 *   record   { format: 'cadcraft-review', version: 1, project, review, baseline: { id, name, at, digest } }  (the file that travels)
 *
 * A sign-off is CURRENT while the safety file still equals its baseline; any later change makes it OUT OF DATE (take a new baseline, ask again).
 */
import { digest as sha, canonical, compareBaselines, baselineIntact, clean } from '../trace/index.js';

export const REVIEW_FORMAT = 'cadcraft-review', REVIEW_VERSION = 1;
export const DECISIONS = ['approved', 'rejected', 'changes'];
export const REVIEW_LIMITS = { reviews: 200, reviewers: 40, decisions: 400, text: 2000, who: 120 };
const ID = /^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$/;
const txt = (v, n) => clean(v, n);
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const iso = (at) => (Number.isFinite(Date.parse(at)) ? new Date(Date.parse(at)).toISOString() : new Date().toISOString());

export const sigOf = (reviewId, digest, d) => sha({ review: reviewId, digest, who: d.who, role: d.role, state: d.state, comment: d.comment, at: d.at });

export function cleanDecision(d) {
  d = d && typeof d === 'object' ? d : {};
  return { who: txt(d.who, REVIEW_LIMITS.who).trim(), role: txt(d.role, 80).trim(), state: DECISIONS.includes(d.state) ? d.state : '', comment: txt(d.comment, REVIEW_LIMITS.text), at: txt(d.at, 40), sig: txt(d.sig, 64) };
}
export function cleanReview(r) {
  r = r && typeof r === 'object' ? r : {};
  const id = txt(r.id, 64).trim().replace(/\s+/g, '-');
  return { id: ID.test(id) ? id : '', name: txt(r.name, 200), scope: txt(r.scope, 64), digest: txt(r.digest, 64), by: txt(r.by, REVIEW_LIMITS.who).trim(), at: txt(r.at, 40), note: txt(r.note, REVIEW_LIMITS.text),
    reviewers: (Array.isArray(r.reviewers) ? r.reviewers.slice(0, REVIEW_LIMITS.reviewers) : []).filter((x) => x && typeof x === 'object').map((x) => ({ who: txt(x.who, REVIEW_LIMITS.who).trim(), role: txt(x.role, 80).trim(), required: x.required !== false })).filter((x) => x.who),
    decisions: (Array.isArray(r.decisions) ? r.decisions.slice(0, REVIEW_LIMITS.decisions) : []).map(cleanDecision).filter((d) => d.who && d.state) };
}
export const cleanReviews = (a) => (Array.isArray(a) ? a.slice(0, REVIEW_LIMITS.reviews) : []).map(cleanReview).filter((r) => r.id);

/** Ask for a review of a baseline. → { review } | { error } (the baseline must exist, be whole, and the review needs a name and a reviewer). */
export function newReview(project, { name, scope, reviewers, by = '', at = null, note = '' }) {
  const b = project.baselines.find((x) => x.id === scope);
  if (!b) return { error: 'noscope' };
  if (!baselineIntact(b)) return { error: 'scopebroken' };
  const nm = txt(name, 200).trim(); if (!nm) return { error: 'noname' };
  const rv = (Array.isArray(reviewers) ? reviewers : []).map((x) => ({ who: txt(x.who, REVIEW_LIMITS.who).trim(), role: txt(x.role, 80).trim(), required: x.required !== false })).filter((x) => x.who);
  if (!rv.length) return { error: 'noreviewer' };
  if (project.reviews.length >= REVIEW_LIMITS.reviews) return { error: 'toomany' };
  let n = project.reviews.length + 1; while (project.reviews.some((r) => r.id === 'RV-' + n)) n++;
  return { review: { id: 'RV-' + n, name: nm, scope, digest: b.digest, by: txt(by, REVIEW_LIMITS.who).trim(), at: iso(at), note: txt(note, REVIEW_LIMITS.text), reviewers: rv, decisions: [] } };
}

/** One decision, with its fingerprint, as an entry (not yet in the review). → entry | { error } */
export function makeDecision(review, { who, role = '', state, comment = '', at = null }) {
  const w = txt(who, REVIEW_LIMITS.who).trim(); if (!w) return { error: 'nowho' };
  if (!DECISIONS.includes(state)) return { error: 'nostate' };
  const d = { who: w, role: txt(role, 80).trim(), state, comment: txt(comment, REVIEW_LIMITS.text), at: iso(at) };
  return { ...d, sig: sigOf(review.id, review.digest, d) };
}
/** Add a decision to a review (in place). → true | false when the review is full. */
export function addDecision(review, d) { if (review.decisions.length >= REVIEW_LIMITS.decisions) return false; review.decisions.push(d); return true; }

/** Does a decision's fingerprint still match its content? */
export const decisionIntact = (review, d) => !!d.sig && sigOf(review.id, review.digest, d) === d.sig;

/**
 * Where a review stands. baselines: project.baselines; today: currentDigests(project) ({ key: digest }).
 * → { state: 'open' | 'approved' | 'rejected' | 'changes', people: [{ who, role, required, latest | null, intact }], broken: [decision], scope: { found, intact, matches, moved },
 *     current (approved and the file still equals the baseline), stale (approved but the file moved on) }
 */
export function reviewStatus(review, baselines, today) {
  const b = (baselines || []).find((x) => x.id === review.scope) || null;
  const scope = { found: !!b, intact: !!b && baselineIntact(b), matches: !!b && b.digest === review.digest, moved: 0 };
  if (b && scope.intact) { const c = compareBaselines(b.items, today || {}); scope.moved = c.added.length + c.removed.length + c.changed.length; }
  const broken = review.decisions.filter((d) => !decisionIntact(review, d));
  const people = review.reviewers.map((r) => {
    const mine = review.decisions.filter((d) => same(d.who, r.who) && decisionIntact(review, d)), latest = mine.length ? mine[mine.length - 1] : null;
    return { ...r, latest, intact: !review.decisions.some((d) => same(d.who, r.who) && !decisionIntact(review, d)) };
  });
  const need = people.filter((x) => x.required);
  let state = 'open';
  if (need.some((x) => x.latest && x.latest.state === 'rejected')) state = 'rejected';
  else if (need.some((x) => x.latest && x.latest.state === 'changes')) state = 'changes';
  else if (need.length && need.every((x) => x.latest && x.latest.state === 'approved')) state = 'approved';
  const sound = scope.found && scope.intact && scope.matches && !broken.length;
  return { state, people, broken, scope, current: state === 'approved' && sound && scope.moved === 0, stale: state === 'approved' && sound && scope.moved > 0 };
}
/** For the process packs' evidence: how many reviews are signed off and current, and how many are approved but out of date. */
export function currentSignoff(project, today) {
  let signed = 0, stale = 0;
  for (const r of project.reviews || []) { const s = reviewStatus(r, project.baselines, today); if (s.current) signed++; else if (s.stale) stale++; }
  return { signed, stale };
}

/** The record that travels. → object (JSON text with JSON.stringify) | null when the review or its baseline is not there. */
export function exportRecord(project, reviewId) {
  const r = project.reviews.find((x) => x.id === reviewId), b = r && project.baselines.find((x) => x.id === r.scope);
  if (!r || !b) return null;
  return { format: REVIEW_FORMAT, version: REVIEW_VERSION, project: txt(project.name, 200), review: JSON.parse(JSON.stringify(r)), baseline: { id: b.id, name: b.name, at: b.at, digest: b.digest } };
}
/** An untrusted record text → { record } | { error }. */
export function readRecord(text) {
  if (typeof text !== 'string' || text.length > 2_000_000) return { error: 'size' };
  let o; try { o = JSON.parse(text); } catch { return { error: 'json' }; }
  if (!o || o.format !== REVIEW_FORMAT) return { error: 'format' };
  if (!(o.version >= 1 && o.version <= REVIEW_VERSION)) return { error: 'version' };
  const review = cleanReview(o.review); if (!review.id) return { error: 'shape' };
  const bl = o.baseline && typeof o.baseline === 'object' ? o.baseline : {};
  return { record: { format: REVIEW_FORMAT, version: REVIEW_VERSION, project: txt(o.project, 200), review, baseline: { id: txt(bl.id, 64), name: txt(bl.name, 120), at: txt(bl.at, 40), digest: txt(bl.digest, 64) } } };
}
/** A reviewer adds a decision to a record (a new record comes back; the argument is not changed). → { record } | { error } */
export function signRecord(record, decision) {
  const d = makeDecision(record.review, decision); if (d.error) return d;
  const rec = JSON.parse(JSON.stringify(record));
  if (!addDecision(rec.review, d)) return { error: 'full' };
  return { record: rec, decision: d };
}
/**
 * The owner opens a returned record. Decisions whose fingerprint holds and that are for THIS review of THIS baseline are added to the
 * project's review (in place); the rest are named. → { added: [decision], skipped: [{ decision, why }], error? }
 * why: 'dup' (already there) | 'sig' (edited, or for another baseline) | 'full'.
 */
export function mergeRecord(project, record) {
  const r = project.reviews.find((x) => x.id === record.review.id);
  if (!r) return { added: [], skipped: [], error: 'noreview' };
  if (r.digest !== record.review.digest || (record.baseline.digest && record.baseline.digest !== r.digest)) return { added: [], skipped: [], error: 'digest' };
  const added = [], skipped = [];
  for (const d of record.review.decisions) {
    if (r.decisions.some((x) => x.sig === d.sig)) { skipped.push({ decision: d, why: 'dup' }); continue; }
    if (!decisionIntact(r, d)) { skipped.push({ decision: d, why: 'sig' }); continue; }
    if (!addDecision(r, d)) { skipped.push({ decision: d, why: 'full' }); continue; }
    added.push(d);
  }
  return { added, skipped };
}
