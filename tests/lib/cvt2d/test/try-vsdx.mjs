import fs from 'node:fs'; import { readVsdx } from '../vsdx.js';
const r = await readVsdx(fs.readFileSync(process.argv[2])); console.log(JSON.stringify(r.stats), r.notes, r.svg.length, r.empty);
if (process.argv[3]) fs.writeFileSync(process.argv[3], r.svg);
