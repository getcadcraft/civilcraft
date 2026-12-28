/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file — protocol and developer messages of the file-mode servers; nothing here is shown in an app. */
/**
 * ask.mjs — "how often the assistant asks" for file mode (MW.1376): the level the apps keep per person, set here by --ask / --ask-over or
 * CADCRAFT_ASK / CADCRAFT_ASK_OVER. There is no window, so a change that must wait is not made and not kept: the answer says it was held.
 * What is held is decided by the apps' own rules (assist-perms.js holds() and judge(), ai-suggest.js summarize()).
 *
 *   const level = askLevel({ ask, over }, process.env);        // null when neither a flag nor the environment chose
 *   createDispatcher({ ask: await askSeam(level), … })
 */
export const WORDS = Object.freeze({ 'just-do-it': 'never', never: 'never', balanced: 'balanced', 'ask-me': 'always', always: 'always' });
export const NAMES = Object.freeze({ never: 'just-do-it', balanced: 'balanced', always: 'ask-me' });
export const OVER_DEFAULT = 10, OVER_MAX = 100000;
/** Edit tools that only start a new, empty file in memory: nothing of the person's changes until a save. */
const STARTS = new Set(['drawing_new', 'ifc_new', 'site_new']);

export function askWord(v, name = '--ask') {
  const k = String(v ?? '').trim();
  if (!Object.prototype.hasOwnProperty.call(WORDS, k)) throw new Error(name + ' is just-do-it, balanced or ask-me (not "' + k.slice(0, 40) + '").');
  return WORDS[k];
}
export function askCount(v, name = '--ask-over') {
  const k = String(v ?? '').trim();
  const n = Number(k);
  if (!/^\d{1,6}$/.test(k) || n < 1 || n > OVER_MAX) throw new Error(name + ' is a whole number from 1 to ' + OVER_MAX + '.');
  return n;
}

/** A flag beats its environment variable; an empty variable counts as not set. → { mode, over } or null (no level: every change is made). */
export function askLevel({ ask, over } = {}, env = {}) {
  const set = (v) => v !== undefined && v !== null;
  const mode = set(ask) ? askWord(ask) : env.CADCRAFT_ASK ? askWord(env.CADCRAFT_ASK, 'CADCRAFT_ASK') : null;
  const limit = set(over) ? askCount(over) : env.CADCRAFT_ASK_OVER ? askCount(env.CADCRAFT_ASK_OVER, 'CADCRAFT_ASK_OVER') : OVER_DEFAULT;
  return mode ? { mode, over: limit } : null;
}

export const describeLevel = (level) => (level ? NAMES[level.mode] + (level.mode === 'balanced' ? ' (over ' + level.over + ')' : '') : '');

// The files beside this one in the npm package, or under public_html/assets/scripts in the repo.
async function shared(name) {
  try { return await import(new URL('./' + name, import.meta.url).href); } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; }
  return import(new URL('../../public_html/assets/scripts/' + name, import.meta.url).href);
}

/** The dispatcher's opts.ask for a level → a function, or undefined when there is none (the dispatcher then behaves as before). */
export async function askSeam(level) {
  if (!level || level.mode === 'never') return undefined;
  const [perms, sug] = await Promise.all([shared('assist-perms.js'), shared('ai-suggest.js')]);
  const count = (name, would) => (would === undefined || would === null ? null : perms.judge(sug.summarize(name, would), name, would));
  return (session, tool) => (tool && STARTS.has(tool.name) ? null : {
    mode: level.mode,
    over: level.over,
    holds: (name, would) => perms.holds(level.mode, level.over, count(name, would)),
    held: (t, would) => {
      const s = count(t.name, would);
      const change = s ? { tool: t.name, added: s.added, changed: s.changed, removed: s.removed } : { tool: t.name, counted: false };
      const why = level.mode === 'always' ? 'the level is ask-me, so every change waits for the person'
        : !s ? 'the level is balanced, and this tool cannot say beforehand what it would change'
          : s.removed > 0 ? 'the level is balanced, and this change deletes something'
            : 'the level is balanced, and this change touches more than ' + level.over + ' elements';
      return {
        held: true,
        applied: false,
        reason: 'Held: ' + why + '.',
        change,
        setting: { ask: NAMES[level.mode], askOver: level.over },
        toRelease: 'Tell the person what was held. It was not made and it is not stored. To have it made, they can restart the server with a looser --ask (or CADCRAFT_ASK) and you call the tool again, or they make the change themselves in the app.',
      };
    },
  });
}
