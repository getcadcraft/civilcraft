import fs from 'node:fs';
import { readHpgl } from '../hpgl.js';
const f = process.argv[2]; const r = readHpgl(fs.readFileSync(f));
console.log(f, JSON.stringify(r.stats), r.notes, 'svg bytes', r.svg.length, r.svg.slice(0, 200));
if (process.argv[3]) fs.writeFileSync(process.argv[3], r.svg);
