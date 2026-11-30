/* SPDX-License-Identifier: Apache-2.0 */
/**
 * main.js — a luminaire catalogue side add-on of Interior lighting design (0.12 EC.6.2). It is data: catalogue.json (format cadcraft-luminaire-catalogue v1; never edit the copy,
 * made by tools/lightdesign/make-catalogue.mjs). Switched on, it puts the catalogue on the page for the lighting panel to list (read-only, beside the person's own
 * catalogues); switched off, it takes it away. No code of its own beyond that.
 */
export async function activate(api) {
  const cat = await (await fetch(api.url('catalogue.json'))).json();
  (globalThis.ccLightDesignCatalogues ||= []).push(cat);
  dispatchEvent(new Event('cc-lightdesign-catalogues'));
  api.onDeactivate(() => {
    const at = (globalThis.ccLightDesignCatalogues || []).indexOf(cat);
    if (at >= 0) globalThis.ccLightDesignCatalogues.splice(at, 1);
    dispatchEvent(new Event('cc-lightdesign-catalogues'));
  });
}
