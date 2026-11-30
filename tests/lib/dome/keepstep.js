/* SPDX-License-Identifier: Apache-2.0 */
/**
 * keepstep.js — "Keep in step" (0.12 DOME.11, lane bim): a body already placed in a model follows later changes of the panel. DOM-free apart from timers; every host that offers the
 * tick (BimCraft, ModelCraft, CadCraft 3D) builds one of these and hands the panel's `onResult` to `push`.
 *
 *   const k = keepInStep({ exists(result) → bool | Promise (is this dome in the model now?), replace(result) → Promise (the host's own Place, one undo step),
 *                           allowed?(result) → true | reason (a cap), onSkip?(result, reason), onDone?(text, result), onError?(err), delay = 900 })
 *   k.push(result, { pending }, enabled)   call on every build the panel makes
 *   k.mark(result)                         the person placed it by hand: this design is the one in the model
 *
 * Rules: it acts only on a CHANGE of the design (name, figures, position, host choices): the build the panel makes when it opens, a tick switched on, or a build that changed
 * nothing never writes. A change waits `delay` ms for the typing to stop (every further change restarts the wait), so one settle is one write and, in the hosts, one undo step.
 * It never writes while a fine build is still to come (`pending`: the panel built coarse while typing and will build fine in a moment) and never while the last write is
 * still running (a change made meanwhile is done afterwards, once). It replaces by the dome's own name (the host's Place does that), and only a dome that is already in the model
 * (`exists`): it never makes a first placement. Off by default.
 */
const sigOf = (r) => { try { return JSON.stringify([r.dome || r.design, r.at, r.hostOptions && r.hostOptions.stemWalls]); } catch { return String(Math.random()); } };

export function keepInStep({ exists, replace, allowed = null, onSkip = null, onDone = null, onError = null, delay = 900 }) {
  let latest = null, timer = 0, busy = false, again = false, base = null, enabledNow = false;
  const settle = async () => {
    timer = 0;
    if (!latest || !enabledNow) return;
    if (busy) { again = true; return; }
    const r = latest;
    if (r.built && r.built.metrics && r.built.metrics.free && r.built.metrics.free.grid === 'coarse') return;   // the fine build is on its way and calls push again
    const sig = sigOf(r);
    if (sig === base) return;
    busy = true;
    try {
      if (!(await exists(r))) { base = sig; return; }
      const ok = allowed ? allowed(r) : true;
      if (ok !== true) { base = sig; if (onSkip) onSkip(r, ok); return; }
      base = sig;
      const msg = await replace(r);
      if (onDone) onDone(msg, r);
    } catch (e) { if (onError) onError(e); } finally { busy = false; if (again) { again = false; timer = setTimeout(settle, delay); } }
  };
  return {
    push(result, info, enabled) {
      latest = result; enabledNow = !!enabled;
      if (base === null || !enabledNow) { base = sigOf(result); clearTimeout(timer); timer = 0; return; }   // the first build, or the tick is off: this design is the baseline
      if (info && info.pending) { clearTimeout(timer); timer = 0; return; }
      clearTimeout(timer); timer = setTimeout(settle, delay);
    },
    mark(result) { base = sigOf(result); },
    cancel() { clearTimeout(timer); timer = 0; latest = null; },
    get busy() { return busy; },
  };
}

/** Say a line where the person looks: the app's own status line when its add-on API has one, else the panel's (panel.js listens for this event; this file touches no page). Never throws. */
export function say(api, text) {
  try { if (api && typeof api.status === 'function') { api.status(text); return; } } catch { /* fall through */ }
  try { globalThis.dispatchEvent(new CustomEvent('cc-dome-say', { detail: { text } })); } catch { /* no page */ }
}
