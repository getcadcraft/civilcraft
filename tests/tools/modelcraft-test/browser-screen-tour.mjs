#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// lane: browser
// gpu-with: tools/partcraft-test
// One script runs both apps (/lab/partcraft and /lab/modelcraft): the one in tools/partcraft-test.
await import('../partcraft-test/browser-screen-tour.mjs');
