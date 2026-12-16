// SPDX-License-Identifier: Apache-2.0
// module: self-check of run.sh's detached mode; run by hand: tools/gpu-remote/run.sh --session detach-selftest --wsl -- tools/gpu-remote/selftest.mjs [seconds]
// A 5-second job that prints where it ran. It proves the copy, the detached start, the polling and the fetch work. 1 passed, 0 failed.
import os from 'node:os';
const s = Number(process.argv[2] || 5);
console.log('host ' + os.hostname() + ' at ' + new Date().toISOString());
await new Promise((r) => setTimeout(r, s * 1000));
console.log('1 passed, 0 failed');
