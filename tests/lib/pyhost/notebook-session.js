/* SPDX-License-Identifier: Apache-2.0 */
/**
 * notebook-session.js — one live Python interpreter for a notebook (MW.583), so the names a cell makes are there for the next one.
 * A console run starts a fresh interpreter each time; a notebook job (`session: true`, prelude.js) instead waits for one cell after
 * another, the way Step waits for the person. DOM-free.
 *
 *   createNotebookSession({ makeHost, toolHost, cellTimeMs? })
 *       makeHost({ handler(name, args), onOutput(stream, text) }) → a createPyHost (client.js) of the session's own
 *   session.run(source) → Promise<{ text, result?, error?, ended? }>   ended = the interpreter is gone (Stop, a limit, a failed start):
 *                                                                      'stopped' | 'time' | 'budget' | 'host' | 'error'
 *   session.alive · session.stop() · session.dispose()
 * One cell at a time. Stop, a time limit or the line budget end the interpreter, and with it every name; the next run starts a new one.
 */
import { LIMITS } from './notebook.js';
import { DEFAULT_TIME_MS } from './client.js';
import { say } from './words.js';

const FOREVER = 2147483647;   // the largest timer: each cell has its own time limit below, the waiting between cells has none

export function createNotebookSession({ makeHost, toolHost, cellTimeMs = DEFAULT_TIME_MS }) {
  let cur = null;       // the cell running now: { source, done, chunks, size, timer, sent }
  let waiting = null;   // the interpreter asks for the next cell: resolve(job)
  let alive = false, endReason = null;

  const settle = (out) => {
    const c = cur;
    if (!c) return;
    cur = null;
    clearTimeout(c.timer);
    c.done({ text: c.chunks.join(''), ...(c.cut ? { cut: true } : {}), ...out });
  };
  const deliver = () => {
    if (!cur || !waiting || cur.sent) return;
    const give = waiting;
    waiting = null;
    cur.sent = true;
    cur.timer = setTimeout(() => { endReason = { kind: 'time', message: say('pyhost.run.timeout', { n: Math.round(cellTimeMs / 1000) }) }; host.stop(); }, cellTimeMs);
    give({ src: cur.source });
  };
  const host = makeHost({
    handler(name, args) {
      if (name !== 'cell') return toolHost.handler(name, args);
      const reply = args && args[0];
      if (reply && cur && cur.sent) settle({ ...(reply.value ? { result: reply.value } : {}), ...(reply.error ? { error: reply.error } : {}) });
      return new Promise((resolve) => { waiting = resolve; deliver(); });
    },
    onOutput(stream, text) {
      if (!cur) return;
      // more than the kept output is not collected at all, so a loop that prints cannot fill the page's memory
      if (cur.size > LIMITS.text) { cur.cut = true; return; }
      cur.size += text.length;
      cur.chunks.push(text);
    },
  });

  const start = () => {
    alive = true; waiting = null; endReason = null;
    const ended = (r) => {
      alive = false; waiting = null;
      const e = endReason || (r && r.error) || { kind: 'host', message: '' };
      endReason = null;
      settle({ ended: e.kind || 'host', error: { message: e.message || '', line: e.line || null } });
    };
    host.run({ source: '', file: 'cell', session: true, timeMs: FOREVER, ...toolHost.job() }).then(ended, (e) => ended({ error: { kind: 'host', message: e && e.message ? String(e.message) : String(e) } }));
  };

  return {
    get alive() { return alive; },
    get running() { return !!cur; },
    run(source) {
      if (cur) return Promise.reject(new Error(say('pyhost.run.busy')));
      return new Promise((done) => {
        cur = { source: String(source), done, chunks: [], size: 0, cut: false, timer: null, sent: false };
        if (!alive) start(); else deliver();
      });
    },
    /** Ends the interpreter now, mid-cell or between cells. */
    stop() { if (alive) { endReason = { kind: 'stopped', message: say('pyhost.run.stopped') }; host.stop(); } },
    dispose() { this.stop(); host.dispose(); },
  };
}
