/* SPDX-License-Identifier: Apache-2.0 */
/* i18n-ignore-file: no words of its own; every string comes from the app. */
/**
 * box.js — the two small panels of the engine's exports, the same in every app: a question that must be answered before a file is saved
 * (askBox), and a note in a corner after a save, which blocks nothing (noteBox). Colors are the site's tokens, as cue.js.
 */
const CSS = `
.cc-cvt-ask { box-sizing: border-box; width: min(32rem, calc(100vw - 2rem)); padding: 1rem 1.15rem; color: var(--ink); background: var(--sheet-2);
  border: var(--pen-2) solid var(--ink); border-radius: var(--radius); font-size: .875rem; line-height: 1.45; text-align: start; }
.cc-cvt-ask h2 { margin: 0 0 .5rem; font-size: 1rem; }
.cc-cvt-ask p { margin: .4rem 0 0; }
.cc-cvt-btns { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .5rem; margin-top: .9rem; }
.cc-cvt-btns button { text-align: start; }
.cc-cvt-note { box-sizing: border-box; position: fixed; z-index: 1080; right: .75rem; bottom: 2.75rem; width: min(24rem, calc(100vw - 1.5rem));
  display: flex; gap: .5rem; align-items: flex-start; padding: .6rem .75rem; color: var(--ink); background: var(--sheet-2);
  border: var(--pen-2) solid var(--ink); border-radius: var(--radius); box-shadow: 0 .35rem 1rem rgba(0, 0, 0, .18); font-size: .8125rem; line-height: 1.4; text-align: start; }
.cc-cvt-note p { margin: 0; flex: 1; }
.cc-cvt-note button { flex: none; border: 0; background: none; color: inherit; font-size: 1rem; line-height: 1; padding: .1rem .25rem; }
`;

let styled = false;
function style() {
  if (styled) return;
  styled = true;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
}
const make = (tag, className, text) => { const n = document.createElement(tag); if (className) n.className = className; if (text) n.textContent = text; return n; };

/** buttons: [[value, label, primary?]]; Escape answers null. */
export function askBox({ title, lines = [], buttons, data = '' }) {
  style();
  return new Promise((done) => {
    const dlg = make('dialog', 'cc-cvt-ask');
    dlg.dataset.convertAsk = data;
    const btns = make('div', 'cc-cvt-btns');
    let answer = null;
    for (const [value, label, primary] of buttons) {
      const b = make('button', (primary ? 'btn-plot' : 'btn-line') + ' btn-sm-cc', label);
      b.type = 'button';
      b.dataset.answer = String(value);
      b.addEventListener('click', () => { answer = value; dlg.close(); });
      btns.append(b);
    }
    dlg.append(make('h2', '', title), ...lines.map((x) => make('p', '', x)), btns);
    dlg.addEventListener('keydown', (e) => e.stopPropagation());   // the app's one-letter keys stay quiet while this is open
    dlg.addEventListener('close', () => { dlg.remove(); done(answer); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

/** One note at a time; stays until closed or replaced. `link` = { href, text } opens in a new tab. */
export function noteBox({ text, link = null, close = 'Close' }) {
  style();
  document.querySelector('.cc-cvt-note')?.remove();
  const card = make('aside', 'cc-cvt-note');
  card.dataset.convertNote = '';
  card.setAttribute('role', 'status');
  const p = make('p', '', text);
  if (link) {
    const a = make('a', '', link.text);
    a.href = link.href;
    a.target = '_blank';
    a.rel = 'noopener';
    p.append(' ', a);
  }
  const x = make('button', '', '×');
  x.type = 'button';
  x.setAttribute('aria-label', close);
  x.addEventListener('click', () => card.remove());
  card.append(p, x);
  document.body.append(card);
  return card;
}
