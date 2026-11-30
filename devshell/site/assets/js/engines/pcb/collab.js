/* SPDX-License-Identifier: Apache-2.0 */
/**
 * collab.js (0.12 EC.4) — changes to a board proposed from the electrical or the mechanical side, accepted or refused, with the history.
 * DOM-free; plain data, so a session saves as JSON and travels in a file. Millimetres.
 *
 *   session = { format 'cc-board-collab', version 1, board (cc-board JSON + cutouts: the agreed state), revision (counts accepted proposals),
 *               proposals: [{ id, by 'electrical' | 'mechanical', at, note, changes, status 'open' | 'accepted' | 'refused', comment, decidedBy, decidedAt }],
 *               history: [{ at, by, action 'baseline' | 'proposed' | 'accepted' | 'refused', proposal, revision, text }] }
 *   change  = { kind 'outline', from: pts, to: pts }
 *           | { kind 'hole-add', hole { id, x, y, drill, plated } } | { kind 'hole-move', id, from [x, y], to [x, y], drill? { from, to } } | { kind 'hole-remove', id, hole }
 *           | { kind 'keepout-add', keepout { id, kind, side, height, poly } } | { kind 'keepout-change', id, from, to } | { kind 'keepout-remove', id, keepout }
 *           | { kind 'part-move', ref, from { x, y, rot, side }, to { x, y, rot, side } }
 * A proposal is checked against the agreed board when it is made and again when it is accepted: a change whose "from" no longer matches the
 * board (someone else's change was accepted in between) makes the proposal stale, and accepting it is refused with the reason. Accepting is
 * all or nothing. Only board holes change here (a pad's hole belongs to its footprint); a locked part does not move.
 * Times are ISO text given by the caller (`at`), so results repeat in tests.
 */
import { Board, readBoard, problem } from './board.js';
import { msg as say } from './messages.js';

export const COLLAB_FORMAT = 'cc-board-collab', COLLAB_VERSION = 1;
export const SIDES = ['electrical', 'mechanical'];
export const CHANGE_KINDS = ['outline', 'hole-add', 'hole-move', 'hole-remove', 'keepout-add', 'keepout-change', 'keepout-remove', 'part-move'];
const TOL = 1e-6;
const near = (a, b) => Math.abs(a - b) <= TOL;
const samePt = (a, b) => near(a[0], b[0]) && near(a[1], b[1]);
const samePoly = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((p, i) => samePt(p, b[i]));
const clone = (v) => JSON.parse(JSON.stringify(v));
const pose = (p) => ({ x: p.x, y: p.y, rot: p.rot, side: p.side });
const samePose = (a, b) => near(a.x, b.x) && near(a.y, b.y) && near(((a.rot - b.rot) % 360 + 540) % 360 - 180, 0) && a.side === b.side;
const now = (at) => (typeof at === 'string' && at ? at : new Date().toISOString());

/** Give every board hole an id (H1, H2 … skipping ids in use) so a change can name it. → the board. */
export function ensureHoleIds(board) { const used = new Set(board.holes.map((h) => h.id).filter(Boolean)); let n = 1; for (const h of board.holes) if (!h.id) { while (used.has('H' + n)) n++; h.id = 'H' + n; used.add(h.id); } return board; }
/** The board as JSON with what the board model does not carry yet (cut-outs). */
export function boardToJson(board) { const j = clone(board.toJSON()); if (Array.isArray(board.cutouts) && board.cutouts.length) j.cutouts = clone(board.cutouts); return j; }
/** JSON → { board, problems } (readBoard, plus the cut-outs). */
export function boardFromJson(json) {
  const r = readBoard(json); if (!r.board) return r;
  let d = json; try { d = typeof json === 'string' ? JSON.parse(json) : json; } catch { d = {}; }
  const okPt = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  r.board.cutouts = (Array.isArray(d.cutouts) ? d.cutouts : []).filter((c) => Array.isArray(c) && c.length >= 3 && c.every(okPt)).map((c) => c.map((p) => [p[0], p[1]]));
  ensureHoleIds(r.board); return r;
}

/** What differs between two boards, as changes that turn `a` into `b`. Holes and keep-outs are matched by id, then by position. */
export function diffBoards(a, b) {
  const out = [];
  if (!samePoly(a.outline, b.outline)) out.push({ kind: 'outline', from: clone(a.outline), to: clone(b.outline) });
  const match = (la, lb, pos) => { const pairs = [], restB = new Set(lb); const restA = []; for (const x of la) { const y = [...restB].find((q) => x.id && q.id === x.id); if (y) { pairs.push([x, y]); restB.delete(y); } else restA.push(x); } const goneA = []; for (const x of restA) { const y = [...restB].find((q) => pos(x, q)); if (y) { pairs.push([x, y]); restB.delete(y); } else goneA.push(x); } return { pairs, goneA, newB: [...restB] }; };
  const H = match(a.holes, b.holes, (x, y) => near(x.x, y.x) && near(x.y, y.y));
  for (const [x, y] of H.pairs) if (!near(x.x, y.x) || !near(x.y, y.y) || !near(x.drill, y.drill)) out.push({ kind: 'hole-move', id: x.id, from: [x.x, x.y], to: [y.x, y.y], ...(near(x.drill, y.drill) ? {} : { drill: { from: x.drill, to: y.drill } }) });
  for (const x of H.goneA) out.push({ kind: 'hole-remove', id: x.id, hole: clone(x) });
  for (const y of H.newB) out.push({ kind: 'hole-add', hole: clone(y) });
  const K = match(a.keepouts || [], b.keepouts || [], (x, y) => samePoly(x.poly, y.poly));
  const sameK = (x, y) => x.kind === y.kind && x.side === y.side && near(x.height, y.height) && samePoly(x.poly, y.poly);
  for (const [x, y] of K.pairs) if (!sameK(x, y)) out.push({ kind: 'keepout-change', id: x.id, from: clone(x), to: { ...clone(y), id: x.id } });
  for (const x of K.goneA) out.push({ kind: 'keepout-remove', id: x.id, keepout: clone(x) });
  for (const y of K.newB) out.push({ kind: 'keepout-add', keepout: clone(y) });
  for (const p of a.parts) { const q = b.part(p.ref); if (q && !samePose(p, q)) out.push({ kind: 'part-move', ref: p.ref, from: pose(p), to: pose(q) }); }
  return out;
}

/** Would these changes apply to this board as it is now? → [problem] (empty = yes). */
export function checkChanges(board, changes) {
  const out = [], bad = (id, msg, extra) => out.push(problem('collab.' + id, msg, extra));
  const okPoly = (p) => Array.isArray(p) && p.length >= 3 && p.every((q) => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1]));
  for (const c of Array.isArray(changes) ? changes : []) {
    if (!c || !CHANGE_KINDS.includes(c.kind)) { bad('kind', say('boardlink.m.collab.a_change_of_an_unknown')); continue; }
    if (c.kind === 'outline') { if (!okPoly(c.to)) bad('outline', say('boardlink.m.collab.the_new_outline_needs_at')); else if (c.from && !samePoly(c.from, board.outline)) bad('stale', say('boardlink.m.collab.the_outline_is_no_longer'), { stale: true }); }
    else if (c.kind === 'hole-add') { const h = c.hole; if (!h || !(h.drill > 0) || !Number.isFinite(h.x) || !Number.isFinite(h.y)) bad('hole', say('boardlink.m.collab.a_new_hole_needs_a')); else if (h.id && board.holes.some((x) => x.id === h.id)) bad('stale', say('boardlink.m.collab.a_hole_called_is_already', { id: h.id }), { stale: true }); }
    else if (c.kind === 'hole-move' || c.kind === 'hole-remove') {
      const h = board.holes.find((x) => x.id === c.id);
      if (!h) bad('stale', say('boardlink.m.collab.hole_is_not_on_the', { id: c.id }), { stale: true });
      else if (c.kind === 'hole-move') { if (!Array.isArray(c.to) || !Number.isFinite(c.to[0]) || !Number.isFinite(c.to[1]) || (c.drill && !(c.drill.to > 0))) bad('hole', say('boardlink.m.collab.hole_needs_a_new_position', { id: c.id })); else if (c.from && !samePt(c.from, [h.x, h.y])) bad('stale', say('boardlink.m.collab.hole_is_no_longer_where', { id: c.id }), { stale: true }); }
    }
    else if (c.kind === 'keepout-add') { const k = c.keepout; if (!k || !okPoly(k.poly)) bad('keepout', say('boardlink.m.collab.a_new_keep_out_needs')); else if (k.id && (board.keepouts || []).some((x) => x.id === k.id)) bad('stale', say('boardlink.m.collab.a_keep_out_called_is', { id: k.id }), { stale: true }); }
    else if (c.kind === 'keepout-change' || c.kind === 'keepout-remove') {
      const k = (board.keepouts || []).find((x) => x.id === c.id);
      if (!k) bad('stale', say('boardlink.m.collab.keep_out_is_not_on', { id: c.id }), { stale: true });
      else if (c.kind === 'keepout-change') { if (!c.to || !okPoly(c.to.poly)) bad('keepout', say('boardlink.m.collab.keep_out_needs_a_closed', { id: c.id })); else if (c.from && !samePoly(c.from.poly, k.poly)) bad('stale', say('boardlink.m.collab.keep_out_is_no_longer', { id: c.id }), { stale: true }); }
    }
    else if (c.kind === 'part-move') {
      const p = board.part(c.ref);
      if (!p) bad('stale', say('boardlink.m.collab.part_is_not_on_the', { ref: c.ref }), { stale: true });
      else if (!c.to || !Number.isFinite(c.to.x) || !Number.isFinite(c.to.y)) bad('part', say('boardlink.m.collab.part_needs_a_new_position', { ref: c.ref }));
      else if (p.locked) bad('locked', say('boardlink.m.collab.part_is_locked_and_does', { ref: c.ref }));
      else if (c.from && !samePose({ rot: p.rot, side: p.side, ...c.from }, p)) bad('stale', say('boardlink.m.collab.part_is_no_longer_where', { ref: c.ref }), { stale: true });
    }
  }
  return out;
}

/** Apply changes to a board (all or nothing). → { ok, problems }. */
export function applyChanges(board, changes) {
  const problems = checkChanges(board, changes); if (problems.length) return { ok: false, problems };
  for (const c of changes) {
    if (c.kind === 'outline') board.outline = c.to.map((p) => [+p[0], +p[1]]);
    else if (c.kind === 'hole-add') board.addHole(c.hole.x, c.hole.y, c.hole.drill, !!c.hole.plated, c.hole.id || '');
    else if (c.kind === 'hole-move') { const h = board.holes.find((x) => x.id === c.id); h.x = c.to[0]; h.y = c.to[1]; if (c.drill) h.drill = c.drill.to; }
    else if (c.kind === 'hole-remove') board.holes.splice(board.holes.findIndex((x) => x.id === c.id), 1);
    else if (c.kind === 'keepout-add') board.addKeepout(c.keepout.kind, c.keepout.poly, { side: c.keepout.side, height: c.keepout.height, id: c.keepout.id || '' });
    else if (c.kind === 'keepout-change') { const i = board.keepouts.findIndex((x) => x.id === c.id), tmp = new Board(); board.keepouts[i] = tmp.addKeepout(c.to.kind, c.to.poly, { side: c.to.side, height: c.to.height, id: c.id }); }
    else if (c.kind === 'keepout-remove') board.keepouts.splice(board.keepouts.findIndex((x) => x.id === c.id), 1);
    else if (c.kind === 'part-move') { const p = board.part(c.ref); p.x = c.to.x; p.y = c.to.y; if (Number.isFinite(c.to.rot)) p.rot = c.to.rot; if (c.to.side === 'top' || c.to.side === 'bottom') p.side = c.to.side; }
  }
  ensureHoleIds(board);
  return { ok: true, problems: [] };
}

/** A new session on a board: the baseline. */
export function newSession(board, { by = 'electrical', at = '', text = '' } = {}) {
  ensureHoleIds(board);
  return { format: COLLAB_FORMAT, version: COLLAB_VERSION, board: boardToJson(board), revision: 0, proposals: [], history: [{ at: now(at), by: SIDES.includes(by) ? by : 'electrical', action: 'baseline', proposal: null, revision: 0, text: String(text).slice(0, 500) }] };
}
/** The agreed board of a session as a Board. */
export const sessionBoard = (session) => boardFromJson(session.board).board;

/** Propose changes. → { ok, proposal | null, problems }. Nothing changes on the board until the other side accepts. */
export function propose(session, by, changes, { note = '', at = '' } = {}) {
  if (!SIDES.includes(by)) return { ok: false, proposal: null, problems: [problem('collab.side', say('boardlink.m.collab.a_proposal_comes_from_the'))] };
  if (!Array.isArray(changes) || !changes.length) return { ok: false, proposal: null, problems: [problem('collab.empty', say('boardlink.m.collab.a_proposal_needs_at_least'))] };
  const problems = checkChanges(sessionBoard(session), changes); if (problems.length) return { ok: false, proposal: null, problems };
  const p = { id: 'P' + (session.proposals.length + 1), by, at: now(at), note: String(note).slice(0, 500), changes: clone(changes), status: 'open', comment: '', decidedBy: '', decidedAt: '', revision: session.revision };
  session.proposals.push(p); session.history.push({ at: p.at, by, action: 'proposed', proposal: p.id, revision: session.revision, text: p.note });
  return { ok: true, proposal: p, problems: [] };
}
/** Accept (true) or refuse (false) an open proposal. The proposing side cannot accept its own proposal. → { ok, problems, stale }. */
export function decide(session, id, accept, { by = '', comment = '', at = '' } = {}) {
  const p = session.proposals.find((x) => x.id === id);
  if (!p) return { ok: false, stale: false, problems: [problem('collab.unknown', say('boardlink.m.collab.there_is_no_proposal', { id }))] };
  if (p.status !== 'open') return { ok: false, stale: false, problems: [problem('collab.decided', say('boardlink.m.collab.proposal_was_already', { id, status: p.status }))] };
  if (!SIDES.includes(by)) return { ok: false, stale: false, problems: [problem('collab.side', say('boardlink.m.collab.a_decision_comes_from_the'))] };
  if (accept && by === p.by) return { ok: false, stale: false, problems: [problem('collab.own', say('boardlink.m.collab.the_side_that_proposed_a'))] };
  if (accept) {
    const board = sessionBoard(session), r = applyChanges(board, p.changes);
    if (!r.ok) return { ok: false, stale: r.problems.some((x) => x.stale), problems: r.problems };
    session.board = boardToJson(board); session.revision++;
  }
  p.status = accept ? 'accepted' : 'refused'; p.comment = String(comment).slice(0, 500); p.decidedBy = by; p.decidedAt = now(at);
  session.history.push({ at: p.decidedAt, by, action: p.status, proposal: p.id, revision: session.revision, text: p.comment });
  return { ok: true, stale: false, problems: [] };
}
/** Open proposals that no longer fit the agreed board: [{ id, problems }]. */
export const staleProposals = (session) => { const b = sessionBoard(session); return session.proposals.filter((p) => p.status === 'open').map((p) => ({ id: p.id, problems: checkChanges(b, p.changes) })).filter((x) => x.problems.length); };

/** Untrusted JSON → { session | null, problems }. */
export function readSession(json) {
  let d; try { d = typeof json === 'string' ? JSON.parse(json) : json; } catch { return { session: null, problems: [problem('collab.read.json', say('boardlink.m.collab.the_file_is_not_valid'))] }; }
  if (!d || d.format !== COLLAB_FORMAT) return { session: null, problems: [problem('collab.read.format', say('boardlink.m.collab.not_a_board_collaboration_file'))] };
  const r = boardFromJson(d.board); if (!r.board) return { session: null, problems: r.problems };
  const txt = (v, n = 500) => String(v ?? '').slice(0, n), problems = [...r.problems];
  const s = { format: COLLAB_FORMAT, version: COLLAB_VERSION, board: boardToJson(r.board), revision: Number.isInteger(d.revision) && d.revision >= 0 ? d.revision : 0, proposals: [], history: [] };
  for (const p of Array.isArray(d.proposals) ? d.proposals.slice(0, 2000) : []) {
    if (!p || !SIDES.includes(p.by) || !Array.isArray(p.changes) || !p.changes.every((c) => c && CHANGE_KINDS.includes(c.kind))) { problems.push(problem('collab.read.proposal', say('boardlink.m.collab.a_proposal_that_could_not'), { severity: 'warning' })); continue; }
    s.proposals.push({ id: 'P' + (s.proposals.length + 1), by: p.by, at: txt(p.at, 40), note: txt(p.note), changes: clone(p.changes), status: ['open', 'accepted', 'refused'].includes(p.status) ? p.status : 'open', comment: txt(p.comment), decidedBy: SIDES.includes(p.decidedBy) ? p.decidedBy : '', decidedAt: txt(p.decidedAt, 40), revision: Number.isInteger(p.revision) ? p.revision : 0 });
  }
  for (const h of Array.isArray(d.history) ? d.history.slice(0, 5000) : []) if (h && ['baseline', 'proposed', 'accepted', 'refused'].includes(h.action)) s.history.push({ at: txt(h.at, 40), by: SIDES.includes(h.by) ? h.by : 'electrical', action: h.action, proposal: h.proposal ? txt(h.proposal, 12) : null, revision: Number.isInteger(h.revision) ? h.revision : 0, text: txt(h.text) });
  return { session: s, problems };
}
