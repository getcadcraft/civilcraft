/* SPDX-License-Identifier: Apache-2.0 */
/**
 * keep-store.js: "Keep on this computer" for My objects (0.14 MW.503): the object files of chosen folders live in this browser's IndexedDB
 * (database cadcraft-myobjects), so the list and "Put it in the model" work with no connection. Only what the person chose is stored, nothing else.
 *   kept store   one record per object: { uuid, version, card, folder, text (the item.json), bytes }
 *   meta store   key "folders": the folder paths kept
 * replaceAll() writes in ONE transaction: when the browser refuses (private mode, no room) nothing is half-stored and the old copy stays.
 * Every call rejects with Error(code) where code is 'unavailable' | 'full' | 'failed'.
 */
const DB = 'cadcraft-myobjects';
const fail = (e) => {
  const n = e && (e.name || (e.target && e.target.error && e.target.error.name));
  return new Error(n === 'QuotaExceededError' ? 'full' : n === 'unavailable' ? 'unavailable' : 'failed');
};

export class KeepStore {
  constructor(idb = (typeof indexedDB !== 'undefined' ? indexedDB : null)) { this.idb = idb; this._db = null; }
  open() {
    if (this._db) return Promise.resolve(this._db);
    if (!this.idb) return Promise.reject(new Error('unavailable'));
    return new Promise((res, rej) => {
      let r; try { r = this.idb.open(DB, 1); } catch { rej(new Error('unavailable')); return; }
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('kept')) d.createObjectStore('kept', { keyPath: 'uuid' }); if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta'); };
      r.onsuccess = () => { this._db = r.result; this._db.onversionchange = () => { this._db.close(); this._db = null; }; res(this._db); };
      r.onerror = () => rej(new Error('unavailable')); r.onblocked = () => rej(new Error('unavailable'));
    });
  }
  async tx(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      let out, t;
      try { t = db.transaction(['kept', 'meta'], mode); out = fn(t.objectStore('kept'), t.objectStore('meta')); } catch (e) { rej(fail(e)); return; }
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(fail(t.error)); t.onabort = () => rej(fail(t.error));
    });
  }
  async all() { const r = await this.tx('readonly', (k) => k.getAll()); return Array.isArray(r) ? r : []; }
  async folders() { const r = await this.tx('readonly', (k, m) => m.get('folders')); return Array.isArray(r) ? r : []; }
  async get(uuid) { return this.tx('readonly', (k) => k.get(uuid)); }
  /** @param folders the kept folder paths, records [{uuid, version, card, folder, text}] : the new whole copy, one transaction */
  async replaceAll(folders, records) {
    return this.tx('readwrite', (k, m) => {
      k.clear();
      for (const r of records) k.put({ ...r, bytes: r.bytes || (r.text ? r.text.length : 0) });
      m.put(folders, 'folders');
    });
  }
  async clear() { return this.tx('readwrite', (k, m) => { k.clear(); m.delete('folders'); }); }
}
export const sizeText = (b) => (b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(b < 10240 ? 1 : 0) + ' KB' : (b / 1048576).toFixed(1) + ' MB');
