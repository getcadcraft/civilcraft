#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0 */
/**
 * cam-materials-words.mjs — the words of the cutting materials of your own (0.16 MW.1038): adds mfg.cutmat.* to PartCraft's lang/en.json
 * (with the translator notes under @context) and lang/es-MX.json. Only these keys are added or changed. `--check`: exit 1 when out of step.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// key: [English, Spanish, translator note]
export const WORDS = {
  'mfg.cutmat.source': ['From your cutting material {name}', 'De tu material de corte {name}', 'Note under the speeds: the numbers come from the cutting material the person made. {name} is its name.'],
  'mfg.cutmat.new_name': ['{name} (mine)', '{name} (mío)', 'Default name of a new cutting material copied from a ready one. {name} is the ready material, such as Aluminum.'],
  'mfg.cutmat.copy_name': ['{name} copy', 'Copia de {name}', 'Default name of a copy of a cutting material. {name} is the name copied.'],
  'mfg.cutmat.divider': ['Your cutting materials', 'Tus materiales de corte', 'Divider line in the Material list, above the materials the person made. Not clickable.'],
  'mfg.cutmat.in_part': ['{name}, from this part', '{name}, de esta pieza', 'List entry: a cutting material the part carries that is not in this browser\'s list. {name} is its name.'],
  'mfg.cutmat.pick': ['Cutting material', 'Material de corte', 'Name of the undo step when a cutting material of the person is picked for the part.'],
  'mfg.cutmat.keep': ['Keep in my list', 'Guardar en mi lista', 'Button: saves the part\'s own cutting material in this browser\'s list.'],
  'mfg.cutmat.kept': ['"{name}" is in your list.', '«{name}» está en tu lista.', 'Status message after Keep in my list. {name} is the material name.'],
  'mfg.cutmat.in_use': ['Speeds and feeds use your cutting material "{name}" (started from {base}). The part keeps a copy of its values.', 'Las velocidades y avances usan tu material de corte «{name}» (partió de {base}). La pieza guarda una copia de sus valores.', 'Note under the Material list. {name} is the person\'s material, {base} the ready material it started from.'],
  'mfg.cutmat.title': ['Your cutting materials', 'Tus materiales de corte', 'Heading of the block where the person\'s cutting speeds and chip loads are kept. "Cutting material" is the material being cut, not the strength material of the part.'],
  'mfg.cutmat.note': ['Your own cutting speeds and chip loads, kept in this browser. Pick one under Material and every speed and feed of the program follows it. Save them to a file to move them to another computer.', 'Tus propias velocidades de corte y avances por diente, guardados en este navegador. Elige una en Material y todas las velocidades y avances del programa la siguen. Guárdalas en un archivo para llevarlas a otra computadora.', 'Note under the heading of the cutting materials block.'],
  'mfg.cutmat.mine': ['My cutting materials', 'Mis materiales de corte', 'Label of the list of saved cutting materials.'],
  'mfg.cutmat.empty': ['None yet', 'Ninguno todavía', 'List entry when no cutting material of the person is saved.'],
  'mfg.cutmat.new_from': ['New one starts from', 'El nuevo parte de', 'Label of the choice of which ready material a new cutting material copies.'],
  'mfg.cutmat.new': ['New', 'Nuevo', 'Button: make a new cutting material.'],
  'mfg.cutmat.copy': ['Copy', 'Copiar', 'Button: copy the chosen cutting material.'],
  'mfg.cutmat.edit': ['Edit', 'Editar', 'Button: edit the chosen cutting material.'],
  'mfg.cutmat.delete': ['Delete', 'Eliminar', 'Button and dialog title: delete the chosen cutting material.'],
  'mfg.cutmat.delete_text': ['Delete the cutting material "{name}" from this browser? Parts that use it keep their copy.', '¿Eliminar el material de corte «{name}» de este navegador? Las piezas que lo usan conservan su copia.', 'Confirmation text. {name} is the material name.'],
  'mfg.cutmat.deleted': ['"{name}" deleted.', '«{name}» eliminado.', 'Status message after a delete. {name} is the material name.'],
  'mfg.cutmat.export': ['Save to file', 'Guardar en archivo', 'Button: write the cutting materials to a file.'],
  'mfg.cutmat.import': ['Read file', 'Leer archivo', 'Button: read cutting materials from a file.'],
  'mfg.cutmat.loaded': ['Cutting materials read: {added} new, {replaced} replaced.', 'Materiales de corte leídos: {added} nuevos, {replaced} reemplazados.', 'Status message after reading a file. {added} and {replaced} are counts.'],
  'mfg.cutmat.skipped': ['{n} entries were refused because a value is out of range or a name is missing.', 'Se rechazaron {n} entradas porque un valor está fuera de rango o falta el nombre.', 'Added to the status message when some entries of a file were refused. {n} is a count.'],
  'mfg.cutmat.cut': ['The file has more than {n} entries; only the first {n} were read.', 'El archivo tiene más de {n} entradas; solo se leyeron las primeras {n}.', 'Added to the status message when a file is cut at the limit. {n} is the limit.'],
  'mfg.cutmat.replace_title': ['Replace cutting material', 'Reemplazar material de corte', 'Dialog title when a name is already in the list.'],
  'mfg.cutmat.replace_text': ['A cutting material named "{name}" is already in your list. Replace it?', 'Ya hay un material de corte llamado «{name}» en tu lista. ¿Reemplazarlo?', 'Dialog text. {name} is the material name.'],
  'mfg.cutmat.replace_many': ['{n} cutting materials in the file have names already in your list ({names}) with other values. Replace them?', '{n} materiales de corte del archivo tienen nombres que ya están en tu lista ({names}) con otros valores. ¿Reemplazarlos?', 'Dialog text when reading a file. {n} is a count, {names} a list of names.'],
  'mfg.cutmat.replace': ['Replace', 'Reemplazar', 'Confirm button of the replace dialogs.'],
  'mfg.cutmat.editor': ['Cutting material', 'Material de corte', 'Sub-heading of the editor of one cutting material.'],
  'mfg.cutmat.name': ['Name', 'Nombre', 'Field label: name of the cutting material.'],
  'mfg.cutmat.base': ['Ready material it stands in for', 'Material de la lista que sustituye', 'Field label: the ready material an older program build falls back to.'],
  'mfg.cutmat.vc': ['Cutting speed (carbide)', 'Velocidad de corte (carburo)', 'Field label: cutting speed for a carbide end mill. The unit is shown beside the box.'],
  'mfg.cutmat.fzk': ['Chip load per tool diameter', 'Avance por diente por diámetro', 'Field label: chip load per tooth for each unit of tool diameter (a ratio, no unit).'],
  'mfg.cutmat.fz_min': ['Chip load, smallest', 'Avance por diente, mínimo', 'Field label: the lowest chip load per tooth the speeds use.'],
  'mfg.cutmat.fz_max': ['Chip load, largest', 'Avance por diente, máximo', 'Field label: the highest chip load per tooth the speeds use.'],
  'mfg.cutmat.drill_vc': ['Drilling speed, share of cutting speed', 'Velocidad al taladrar, fracción de la de corte', 'Field label: drilling speed as a share (0.05 to 2) of the cutting speed.'],
  'mfg.cutmat.frk': ['Drill feed per turn per diameter', 'Avance del taladro por vuelta por diámetro', 'Field label: drill feed per revolution for each unit of drill diameter (a ratio, no unit).'],
  'mfg.cutmat.note_field': ['Note', 'Nota', 'Field label: a short note on the cutting material.'],
  'mfg.cutmat.unchecked': ['These values are your own. We do not check them against any tool maker\'s chart; the machine\'s largest speed and feed still apply.', 'Estos valores son tuyos. No los comparamos con ninguna tabla de fabricante; la velocidad y el avance máximos de la máquina siguen aplicando.', 'Note in the editor of a cutting material.'],
  'mfg.cutmat.save': ['Save', 'Guardar', 'Button: save the cutting material.'],
  'mfg.cutmat.cancel': ['Cancel', 'Cancelar', 'Button: close the editor without saving.'],
  'mfg.cutmat.saved': ['"{name}" saved.', '«{name}» guardado.', 'Status message after saving. {name} is the material name.'],
  'mfg.cutmat.use_title': ['Use the changed values in this part', 'Usar los valores cambiados en esta pieza', 'Dialog title and undo step name: the open part uses the material that was just edited.'],
  'mfg.cutmat.use_text': ['This part cuts with "{name}". Use the changed values in this part too? If you answer No, the part keeps the old values.', 'Esta pieza corta con «{name}». ¿Usar también los valores cambiados en esta pieza? Si respondes No, la pieza conserva los valores anteriores.', 'Dialog text. {name} is the material name.'],
  'mfg.cutmat.use_yes': ['Yes, use them', 'Sí, usarlos', 'Confirm button of the dialog.'],
  'mfg.cutmat.row': ['Cutting material', 'Material de corte', 'Row label on the Tools tab: the name of the person\'s cutting material in use.'],
  'mfg.cutmat.err.bad': ['A value is out of range or the name is empty. Cutting speed 1 to 2000 m/min, the smallest chip load may not pass the largest.', 'Un valor está fuera de rango o el nombre está vacío. Velocidad de corte de 1 a 2000 m/min; el avance mínimo no puede pasar del máximo.', 'Error when saving a cutting material.'],
  'mfg.cutmat.err.big': ['That file is too large to be a list of cutting materials.', 'Ese archivo es demasiado grande para ser una lista de materiales de corte.', 'Error reading a file.'],
  'mfg.cutmat.err.json': ['That file is not readable text (JSON).', 'Ese archivo no es texto legible (JSON).', 'Error reading a file.'],
  'mfg.cutmat.err.format': ['That is not a file of cutting materials.', 'Ese no es un archivo de materiales de corte.', 'Error reading a file.'],
  'mfg.cutmat.err.newer': ['That file was made by a newer version. Update the app to read it.', 'Ese archivo lo hizo una versión más nueva. Actualiza la aplicación para leerlo.', 'Error reading a file.'],
  'mfg.cutmat.err.version': ['That file has a version this app does not read.', 'Ese archivo tiene una versión que esta aplicación no lee.', 'Error reading a file.'],
  'mfg.cutmat.err.list': ['The list of materials in that file is missing.', 'Falta la lista de materiales en ese archivo.', 'Error reading a file.'],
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
