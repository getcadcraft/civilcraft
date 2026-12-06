/* SPDX-License-Identifier: Apache-2.0 */
/**
 * keep.js — "Keep with this file" (PY.1): where each app can store the script text inside the open document, so it survives Save and Open.
 * keepFor(slug, api) → { get() → text | null, set(text) } or null when the app has no place for it yet (the panel then hides the option).
 * No app offers a document-level place for add-on data in its add-on API yet (api.data is per object), so every app is `null` for now.
 */
export function keepFor(slug, api) {
  return null;
}
