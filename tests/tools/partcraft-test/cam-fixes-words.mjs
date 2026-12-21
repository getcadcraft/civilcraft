#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cam-fixes-words.mjs — the words of the Fix buttons on warnings (0.16 MW.1039): adds mfg.fix1.* to PartCraft's lang/en.json
 * (with the translator notes under @context) and lang/es-MX.json. Only these keys are added or changed. `--check`: exit 1 when out of step.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// key: [English, Spanish, translator note]
export const WORDS = {
  'mfg.fix1.stickout': ['Set stickout to {to} mm', 'Poner el saliente en {to} mm', 'Button after a holder warning: sets the tool holder stickout (how far the tool sticks out of the holder). {to} is a length; the unit follows the part.'],
  'mfg.fix1.flute': ['Set flute length to {to} mm', 'Poner la longitud de filo en {to} mm', 'Button after a "deeper than the flute length" warning: sets the tool flute length (the length of the cutting part). {to} is a length.'],
  'mfg.fix1.overlap': ['Set overlap to {to} mm', 'Poner el traslape en {to} mm', 'Button after the two-sided ball cutter warning: sets Overlap past the split. {to} is a length.'],
  'mfg.fix1.spacing': ['Set spacing to {dx} × {dy} mm', 'Poner la separación en {dx} × {dy} mm', 'Button after the overlapping places warning: sets the spacing of rows and columns. {dx} and {dy} are lengths.'],
  'mfg.fix1.spacing_one': ['Set spacing to {d} mm', 'Poner la separación en {d} mm', 'Same button when the places stand in one row or one column. {d} is a length.'],
  'mfg.fix1.feed': ['Use the machine\'s {to} mm/min', 'Usar los {to} mm/min de la máquina', 'Button after the travel check line about a feed above the machine maximum. {to} is the machine highest feed with its unit.'],
  'mfg.fix1.pocket': ['Move to pocket {to}', 'Pasar al alojamiento {to}', 'Button after the travel check line about a tool number above the tool pockets. {to} is the free pocket number the tool moves to.'],
  'mfg.fix1.title_own': ['Changes this tool in this part only, not in your library.', 'Cambia esta herramienta solo en esta pieza, no en tu biblioteca.', 'Tooltip of a Fix button that changes a tool.'],
  'mfg.fix1.title_shared': ['Changes the tool in this part. These operations use it too: {ops}.', 'Cambia la herramienta en esta pieza. Estas operaciones también la usan: {ops}.', 'Tooltip of a Fix button when other operations use the same tool. {ops} is a list of operation names.'],
  'mfg.fix1.title_setup': ['Changes this setting in this part.', 'Cambia este ajuste en esta pieza.', 'Tooltip of a Fix button that changes a setting of the part, not a tool.'],
  'mfg.fix1.confirm_title': ['Change the flute length', 'Cambiar la longitud de filo', 'Title of the question before a flute length is changed.'],
  'mfg.fix1.confirm_text': ['This changes the tool\'s flute length in this part to {to} mm. Do this only when the real tool has flutes that long.', 'Esto cambia la longitud de filo de la herramienta en esta pieza a {to} mm. Hazlo solo si la herramienta real tiene filos así de largos.', 'Question text. {to} is a length. Cancel is the default answer.'],
  'mfg.fix1.confirm_yes': ['Change it', 'Cambiarla', 'Confirm button of the flute length question.'],
  'mfg.fix1.stale': ['That warning is out of date: make the toolpaths again.', 'Esa advertencia ya no vale: vuelve a generar las trayectorias.', 'Status message when a Fix button is pressed after the tool or setting changed since the warning was made. Nothing was changed.'],
  'mfg.fix1.limit': ['That fix does not fit the limits: change it by hand.', 'Ese arreglo no cabe en los límites: cámbialo a mano.', 'Status message when a Fix button would set a value outside what the program allows. Nothing was changed.'],
  'mfg.fix1.done': ['{what}. Undo brings the old value back.', '{what}. Deshacer devuelve el valor anterior.', 'Status message after a Fix button. {what} is the words of the button, such as Set stickout to 42 mm.'],
};
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const LANG = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public_html/assets/apps/partcraft/dev/lang/');
  const check = process.argv.includes('--check');
  let off = 0;
  for (const [file, idx] of [['en.json', 0], ['es-MX.json', 1]]) {
    const p = path.join(LANG, file);
    const cur = JSON.parse(fs.readFileSync(p, 'utf8'));
    const same = Object.entries(WORDS).every(([k, v]) => cur[k] === v[idx]) && (idx === 1 || Object.entries(WORDS).every(([k, v]) => cur['@context']?.[k] === v[2]));
    if (same) { console.log(file + ': in step'); continue; }
    off++;
    if (check) { console.log(file + ': out of step'); continue; }
    for (const [k, v] of Object.entries(WORDS)) { cur[k] = v[idx]; if (idx === 0) cur['@context'][k] = v[2]; }
    fs.writeFileSync(p, JSON.stringify(cur, null, 2));
    console.log(file + ': wrote ' + Object.keys(WORDS).length + ' words');
  }
  if (check && off) process.exit(1);
}
