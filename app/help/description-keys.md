---
title: Description keys and line codes
summary: Turn field codes into point groups with descriptions, and join coded points into lines (begin, end, close) that become breaklines.
section: tasks
order: 16
keywords: description keys, field codes, line codes, figures, linework, begin, end, close, point groups, codes, survey codes, data collector, feature code library, fxl, layer, breaklines, curb, edge of pavement
---

Survey crews code every shot in the field: `EP` for edge of pavement, `TC` for top of curb, `BLDG` for a building corner. The code is the first word of the point's description. CivilCraft groups points by it, and turns line codes after it into lines.

## Line codes

A line code is the word right after the field code:

| Description | Meaning |
|---|---|
| `EP B` | Begin a new edge-of-pavement line at this point |
| `EP` | Continue the current EP line |
| `EP E` | End the current EP line at this point |
| `BLDG C` | Close the building: join this point back to the line's first point |

Points with the same code are joined in point-number order. Different codes are different lines even when they share a group, so `EP1` and `EP2` give two edges at once. A code that never uses a line code is joined through all its points, as in earlier versions.

Lines in a group used as **Breakline** become breaklines, one per line, so a curb with a gap is not stretched across the gap. Lines in other groups are drawn on the plan (layer V-NODE-LINE) and go out in DXF, DWG and PDF.

The words for begin, end and close are `B`, `BEG`, `START`; `E`, `END`; and `C`, `CLO`, `CLOSE`. Change them, or turn line codes off, in the dialog below.

## Description keys

A description key turns a code into a point group, a use and a long description.

1. Under **Points**, click {{ui:Description keys and line codes}}.
2. Click {{ui:Add a key}} and fill in the row:
   - **Code**: the field code to match. `*` stands for any characters and `?` for one, so `EP*` catches EP, EP1 and EP12.
   - **Group**: the point group these points join (empty = the code itself). `EP*` with group `EP` puts EP1 and EP2 in one group while they stay separate lines.
   - **Use**: Points, Breakline or Left out, for when the group first appears (or leave it to the **Points** table).
   - **Description**: the long name, shown in a point's **Properties**.
   - **Layer** (in the lab, 0.16): a layer name kept with the key. The plan does not draw on it.
3. The **Points** column counts the points each key catches as you type. The first key that matches a code wins.
4. Click {{ui:Apply}}. The groups, the surface and the plan follow in one step: {{key:Mod+Z}} undoes it.

## Read a feature code library

This is in the lab (0.16). A field crew's data collector often carries its codes in a feature code library, a `.fxl` file. CivilCraft reads it into the description keys.

1. Open {{ui:Description keys and line codes}}, click {{ui:Read a feature code library}} and choose the file, or drop the file on the dialog.
2. Check the preview. It lists the keys that will be added, the codes you already have, the line codes the file gives, and what is left out with the reason.
3. If some codes are ones you already have, choose under {{ui:A key with the same code}}: {{ui:Take the file's}} (the choice it starts on) or {{ui:Keep mine}}. It applies to all of them.
4. Click {{ui:Add to the keys}}. The groups and the lines follow at once, and one {{key:Mod+Z}} takes the whole library out again.

What is taken: each feature's code, its name (as the description), its layer, and whether it is a point (use **Points**) or a line or polygon (use **Breakline**). The group is the code. Control codes that start, end or close a line, or start and end a curve, fill the line codes. The layer is kept with the key, in the project file and in the keys' CSV; the plan still draws on CivilCraft's own layers.

What is not taken: attributes, symbols, line styles and colors, and control codes CivilCraft has no line code for. As after typing a key, a point group that already exists keeps the use it has in the **Points** table.

A file that is not readable XML or is not a feature code library is refused and nothing changes. Library files differ between versions, and this reading has not been tried against files from field software; check the preview before you add.

A group keeps the use you gave it in the **Points** table; a key's use only sets it for a group that is new. The keys and line codes are saved in the project file.
