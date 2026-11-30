/* SPDX-License-Identifier: Apache-2.0 */
/** lib/owndata — "Your own data" (0.12 EC.23): the registry and store (owndata.js), the account backend over the host's api.ownData (host.js), the panel block (panel.js), its English text (strings.js). */
export * from './owndata.js';
export { mountOwnData } from './panel.js';
export { ownDataStore, hostAccount } from './host.js';
export { OWNDATA_EN } from './strings.js';
