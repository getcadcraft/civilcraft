/* SPDX-License-Identifier: Apache-2.0 */
/**
 * ocr-engine.js — the one loader of the text recognition engine that MarkupCraft (Read text) and CadCraft (TXTRECOVER) share.
 *
 * Tesseract (tesseract.js 7 and its WebAssembly core, Apache-2.0, assets/vendor/tesseract) with the tessdata_fast language
 * data (Apache-2.0, assets/vendor/tessdata). Both are vendored once and served by this site: worker, core and data are given
 * as local URLs, so nothing is fetched from anywhere else and the picture being read never leaves the computer. Nothing here
 * loads until someone runs a command that needs it.
 *
 *   OCR_ENGINE → { lib, worker, core, data, cache }   the pinned local paths
 *   createOcrWorker(lang, { T, worker, core, data, cache, logger }) → a tesseract.js worker (T: the library, loaded when absent)
 *   OCR_LANGS / langFor(locale) / defaultLangs(locale) → language codes: English plus the interface language
 */

export const OCR_ENGINE = {
  lib: '/assets/vendor/tesseract/current/tesseract.esm.min.js',
  worker: '/assets/vendor/tesseract/current/worker.min.js',
  core: '/assets/vendor/tesseract/current/core/',
  data: '/assets/vendor/tessdata/4.1.0',
  cache: 'markupcraft-tessdata-4.1.0',   // the name both apps use, so a language is kept once in this browser
};

/** Tesseract (tessdata_fast) code per interface language; English is always there. */
export const OCR_LANGS = {
  en: 'eng', ar: 'ara', cs: 'ces', de: 'deu', es: 'spa', fr: 'fra', hi: 'hin', id: 'ind', it: 'ita', ja: 'jpn', ko: 'kor',
  nl: 'nld', pl: 'pol', pt: 'por', ru: 'rus', th: 'tha', tr: 'tur', uk: 'ukr', vi: 'vie', 'zh-Hans': 'chi_sim', 'zh-Hant': 'chi_tra',
};
export function langFor(locale) {
  const l = String(locale || '');
  if (OCR_LANGS[l]) return OCR_LANGS[l];
  if (/^zh-(TW|HK|MO)/i.test(l)) return 'chi_tra';
  return OCR_LANGS[l.split('-')[0]] || 'eng';
}
/** The page language first, then English (Tesseract reads both at once: "deu+eng"). */
export function defaultLangs(locale) {
  const c = langFor(locale);
  return c === 'eng' ? ['eng'] : [c, 'eng'];
}

export async function createOcrWorker(lang, { T = null, worker = OCR_ENGINE.worker, core = OCR_ENGINE.core, data = OCR_ENGINE.data, cache = OCR_ENGINE.cache, logger = null } = {}) {
  const lib = T || (await import(OCR_ENGINE.lib)).default;
  const abs = (u) => new URL(u, location.href).href;
  return lib.createWorker(lang, lib.OEM.LSTM_ONLY, {
    workerPath: abs(worker), corePath: abs(core), langPath: abs(data),
    // a language fetched once is kept in this browser (IndexedDB, per data version), so it also works offline afterwards
    gzip: true, workerBlobURL: false, cacheMethod: 'write', cachePath: cache,
    logger: (m) => logger?.(m),
    errorHandler: () => {},
  });
}
