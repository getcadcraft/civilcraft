## Record what you do

Press **Record** in the Python panel, draw and edit in the model as you always do, then press **Stop recording**. The steps land in the editor as a script: one line for each step, with the numbers you used. A mark in the bar shows how many steps there are so far.

Record compares the model with how it was when you pressed Record. So a step you undo, or a wall you draw and then delete, is not in the script, and a wall you move twice is one line.

**What is written as a line you can run**

| You did | The script has |
|---|---|
| Added levels | `cc.levels_add(elevations=[…])` |
| Drew walls (touching walls in one go) | `w1 = cc.walls_add(level=…, points=[…], type=…)["walls"]`, and later steps say `w1[0]` for the first wall |
| Put a door or window in a wall | `cc.opening_add(wall=…, kind=…, offset=…, width=…)`. For a wall that was already there before you pressed Record, the lines at the top of the script find it again by its place in the level's list of walls |
| Moved a wall's ends or changed its type | `cc.wall_change(guid=…, a=…, b=…, type=…)` |
| Moved, widened or changed a door or window | `cc.opening_change(guid=…, offset=…, width=…)` |
| Deleted a wall, door or window | `cc.elements_delete(guids=[…])` |

**What is written as a comment line** (nothing is dropped silently): a wall's height changed in Properties (there is no tool for that yet; a wall you drew while recording keeps its height in its line), a level renamed, moved or removed, floors drawn by outline, ramps, columns and grid lines (the read tools only count them), and anything the recorder cannot tell apart. Fix those by hand, or add them with the tool for them from the Tools list.

Run the recorded script on a new building and you get the same walls, doors, windows and levels. Change a number, or wrap a line in a `for` loop, and run it again for a variation.

## Step through a script

**Step** (F10) runs the next statement, one at a time, and shows the model after each; a red arrow in the gutter marks the line it is paused before. **Run to cursor** runs everything before the line your cursor is on and waits there. **Stop** ends it. A statement is one top-level line or block: a whole `for` loop is one step. Variables stay between steps, and the whole stepped run is one undo step.

## Example scripts

**Examples** in the panel opens four whole small scripts, each from an empty new building and under 80 lines: a small office on two levels (grid, walls, doors, windows, slabs and a stair), a rooftop unit with supply and return ducts to air terminals, plumbing on four levels, and an electrical room (panels, cable trays, lights, sockets and a switch). They are there to read: each line has a comment. Run one, or Step through it. A pipe run is drawn in the plan of one level, so the plumbing example gives each level its own lengths; the vertical stack has no tool yet.
