#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// gpu-with: tools/safegfx
// MW.1278 on /lab/modelcraft. Run on the workstation: tools/gpu-remote/run.sh --session mw1278 --lab --timeout 600 -- tools/modelcraft-test/browser-gfx-safe.mjs
import { run } from '../safegfx/browser-lib.mjs';
await run({ safe: ['modelcraft'], log: ['modelcraft'] });
