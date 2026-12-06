#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
// run.mjs — runs a probe built by `build.sh probe <file.cpp>`: node tools/kernel-smlib/probe/run.mjs <build>/probe/<name>.mjs [args …]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [file, ...args] = process.argv.slice(2);
const { default: factory } = await import(pathToFileURL(path.resolve(file)).href);
await factory({ arguments: args, print: (s) => console.log(s), printErr: (s) => process.stderr.write(s + '\n') });
