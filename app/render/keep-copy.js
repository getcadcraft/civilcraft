/* SPDX-License-Identifier: Apache-2.0 */
/**
 * keep-copy.js — "Keep the copy up to date" (0.14 MW.362). DOM-free. Part of the shared renderer: canonical in modelcraft/dev/render/,
 * byte-identical copies in bimcraft/ and partcraft/ (node tools/render/sync.mjs); never edit a copy.
 *
 * After "Open in" saved the scene as a USD or glTF file, the same file is written again as the model changes: on every save of the model
 * ('save') or after `secs` seconds without a change ('pause'). One write at a time; a change during a write queues exactly one more; a scene
 * that takes longer to write than the pause widens the pause. A failed write stops the link and keeps the reason. Nothing is read back.
 *
 *   cleanKeep(v) → null | {file, format, when, secs}         the setting as the model file keeps it
 *   createKeeper({now, setTimer, clearTimer}) → keeper         the scheduler (a fake clock and writer in the tests)
 *   keeper.start(cfg, write) · .noteSaved() · .noteChanged() · .writeNow() · .stop(reason) · .state()
 *   keeper (the page's one instance, real clock)
 */
export const WHEN = Object.freeze(['save', 'pause']);
export const SECS_MIN = 5, SECS_MAX = 600, SECS_DEFAULT = 20;

/** The setting from anything (a file): null, or {file (name, no path), format 'usd' | 'glb', when, secs}. */
export function cleanKeep(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const file = typeof v.file === 'string' ? v.file.replace(/[\\/\u0000-\u001f]/g, '').slice(0, 200) : '';
  if (!file) return null;
  const secs = Number(v.secs);
  return {
    file, format: v.format === 'usd' ? 'usd' : 'glb', when: WHEN.includes(v.when) ? v.when : 'save',
    secs: Number.isFinite(secs) ? Math.min(SECS_MAX, Math.max(SECS_MIN, Math.round(secs))) : SECS_DEFAULT,
  };
}

export function createKeeper({ now = () => Date.now(), setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  let cfg = null, write = null, on = false, running = false, queued = false, timer = null;
  let lastAt = 0, error = '', widened = 0, writes = 0;
  const listeners = new Set();
  const state = () => ({ on, running, queued, file: cfg ? cfg.file : '', format: cfg ? cfg.format : '', when: cfg ? cfg.when : 'save', secs: cfg ? cfg.secs : SECS_DEFAULT, pause: pauseSecs(), widened: widened > 0, lastAt, error, writes });
  const emit = () => { const s = state(); for (const f of listeners) { try { f(s); } catch { /* a listener's fault is not the link's */ } } };
  const pauseSecs = () => (cfg ? Math.max(cfg.secs, widened) : 0);
  const clear = () => { if (timer !== null) { clearTimer(timer); timer = null; } };

  async function run() {
    running = true; emit();
    const t0 = now();
    try {
      await write();
      lastAt = now(); writes++; error = '';
      const took = Math.ceil((lastAt - t0) / 1000);
      if (cfg && cfg.when === 'pause' && took > cfg.secs) widened = took;   // a scene slower to write than the pause widens the pause
    } catch (e) {
      on = false; queued = false; clear();
      error = String((e && e.message) || e || 'write failed') || 'write failed';   // i18n-ignore: fallback for a write error that carries no message; the message itself is the system text
    } finally { running = false; }
    if (on && queued) { queued = false; await run(); return; }
    emit();
  }
  function request() {
    if (!on) return Promise.resolve();
    if (running) { queued = true; emit(); return Promise.resolve(); }   // exactly one more, however many changes came
    return run();
  }
  return {
    state,
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
    /** Begin keeping: cfg is cleanKeep's shape, write() writes the file once (throws with the reason on failure). */
    start(c, w) {
      const k = cleanKeep(c);
      if (!k || typeof w !== 'function') return false;
      clear(); cfg = k; write = w; on = true; queued = false; error = ''; widened = 0; emit();
      return true;
    },
    setWhen(when, secs) { if (!cfg) return; const k = cleanKeep({ ...cfg, when, secs }); cfg = k; widened = 0; clear(); emit(); },
    /** The model was saved. */
    noteSaved() { if (on && cfg.when === 'save') return request(); return Promise.resolve(); },
    /** The model changed (each edit moves the pause). */
    noteChanged() {
      if (!on || cfg.when !== 'pause') return;
      clear();
      timer = setTimer(() => { timer = null; request(); }, pauseSecs() * 1000);
    },
    /** Write now (also the way back after a stop, once the cause is mended). */
    writeNow() { if (!cfg || !write) return Promise.resolve(); if (!on) { on = true; error = ''; } clear(); return request(); },
    stop(reason = '') { clear(); on = false; queued = false; error = reason || ''; emit(); },
    forget() { clear(); on = false; queued = false; cfg = null; write = null; error = ''; widened = 0; emit(); },
  };
}

/** The page's one link. */
export const keeper = createKeeper();
