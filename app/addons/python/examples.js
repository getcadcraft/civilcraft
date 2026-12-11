/* SPDX-License-Identifier: Apache-2.0 */
/**
 * examples.js — the example scripts of the Python panel's Examples list (MW.437). Each starts from File › New building (one empty level), is
 * under 80 lines, builds one whole small thing and reads top to bottom. The names and one-line tips are in lang/en.json
 * (examples.<id>, examples.<id>.tip); the text of a script, comments included, is the person's to read and change. A host without
 * the tools an example calls gets the host's own message for the missing one: nothing here checks the app.
 *   EXAMPLES[app] → [{ id, source }]
 */
const OFFICE = `# A small office on two levels: grid, walls, doors, windows, slabs and a stair.
# Start from File > New building. Lengths are millimeters; change a number and Run again.
import cadcraft as cc

W, D = 10000, 8000                      # the office is 10 m by 8 m
cc.levels_add(elevations=[3000])        # a second level 3 m up (skipped if it is already there)
levels = cc.model_describe()["levels"]
ground, upper = levels[0]["name"], levels[1]["name"]

# Grid lines: three numbered, three lettered, every 5 m and 4 m.
cc.grid_add(level=ground, origin=[0, 0], u={"count": 3, "spacing": 5000}, v={"count": 3, "spacing": 4000})

outline = [[0, 0], [W, 0], [W, D], [0, D]]
for level in (ground, upper):
    walls = cc.walls_add(level=level, points=outline, closed=True, type="ext-2x6")["walls"]
    cc.walls_add(level=level, points=[[5000, 0], [5000, D]], type="int-2x4")   # a partition
    # windows in the three outer walls, on both levels
    for wall in walls[1:]:
        cc.opening_add(wall=wall, kind="window", type="win-double-hung", offset=2500, width=1500)
    if level == ground:
        cc.opening_add(wall=walls[0], kind="door", type="door-double", offset=4000)   # the front door

# A slab under each level, the lower one concrete, the upper one wood.
cc.floor_add(level=ground, points=outline, kind="concrete", use="slab")
cc.floor_add(level=upper, points=outline, kind="wood", use="floor")

# A stair from the ground level to the upper one, in the east room.
cc.stair_add(level=ground, start=[7500, 1500], angle=90, kind="straight", width=1100)

print("Walls:", cc.model_describe()["walls"]["count"], "- doors:", cc.model_describe()["doors"], "- windows:", cc.model_describe()["windows"])
`;

const ROOFTOP = `# A rooftop air handler with a supply and a return duct to air terminals in a one-room floor below.
# Start from File > New building. The roof is the second level.
import cadcraft as cc

cc.levels_add(elevations=[3000])
levels = cc.model_describe()["levels"]
room, roof = levels[0]["name"], levels[1]["name"]

# The room, 12 m by 8 m, and a flat slab over it as the roof.
outline = [[0, 0], [12000, 0], [12000, 8000], [0, 8000]]
cc.walls_add(level=room, points=outline, closed=True, type="ext-2x6")
cc.floor_add(level=roof, points=outline, kind="concrete", use="slab")

# The unit on the roof, and two air terminals in the ceiling of the room.
cc.equipment_add(level=roof, kind="ahu", at=[6000, 4000], z=0, tag="AHU-1")
terminals = [[3000, 4000], [9000, 4000]]
for i, spot in enumerate(terminals):
    cc.equipment_add(level=room, kind="diffuser", at=spot, z=2700, tag="T-" + str(i + 1))

# Supply duct: from under the unit to each terminal, straight along the ceiling. Return duct: a round one from the far end.
# Points are [x, y, z]: z is the height of the duct's center line above its level.
# (The shaft between the roof and the room has no tool yet: the ducts start under the unit.)
for spot in terminals:
    cc.mep_run_add(level=room, kind="duct", system="supply", shape="rect", w=400, h=250,
                   points=[[6000, 4000, 2700], [spot[0], spot[1], 2700]])
cc.mep_run_add(level=room, kind="duct", system="return", shape="round", w=350,
               points=[[11000, 4000, 2500], [6600, 4000, 2500]])

print("Ducts done. Check them with cc.ducts_check().")
`;

const RISER = `# Plumbing for four levels stacked the same way: on each, a water main, a drain and a branch to the fixtures.
# (A run is drawn in the plan of one level, so the vertical stack itself has no tool yet: each level gets its own lengths in line.)
# Start from File > New building.
import cadcraft as cc

STEP = 3000                              # level to level, millimeters
cc.levels_add(elevations=[STEP, 2 * STEP, 3 * STEP])
levels = [l["name"] for l in cc.model_describe()["levels"]]

for level in levels:
    # A small bathroom core on every level: four walls, 3 m by 3 m.
    cc.walls_add(level=level, points=[[0, 0], [3000, 0], [3000, 3000], [0, 3000]], closed=True, type="int-2x6")
    # The water main along the south wall at 600 mm, and the drain along the north wall, the same on every level.
    cc.mep_run_add(level=level, kind="pipe", system="cw", size="1", points=[[300, 300, 600], [2700, 300, 600]])
    cc.mep_run_add(level=level, kind="pipe", system="san", size="4", points=[[300, 2700, 150], [2700, 2700, 150]])
    # A branch of cold water to the fixtures, in the middle of the core.
    cc.mep_run_add(level=level, kind="pipe", system="cw", size="1/2", points=[[1500, 300, 600], [1500, 1500, 600]])

print("Levels:", levels)
print("Pipes done. Check them with cc.pipes_check().")
`;

const ELECTRICAL = `# An electrical room with a panel, cable trays and devices.
# Start from File > New building.
import cadcraft as cc

first = cc.model_describe()["levels"][0]
level, level_id = first["name"], first["guid"]       # trays take the level by its GlobalId
walls = cc.walls_add(level=level, points=[[0, 0], [6000, 0], [6000, 5000], [0, 5000]], closed=True, type="cmu-8")["walls"]
cc.opening_add(wall=walls[0], kind="door", type="door-single", offset=2500)

# The main panel on the west wall and a sub panel on the north wall (a point in the room near the wall picks the side).
cc.devices_add(level=level, devices=[
    {"kind": "board", "at": [300, 2500], "tag": "MDP"},
    {"kind": "board.sub", "at": [3000, 4700], "tag": "SP1"},
])

# Two cable trays: one along the ceiling from the main panel, one branching to the sub panel. Points are [x, y, z].
cc.carrier_add(level=level_id, kind="tray", widthMm=300, depthMm=100, points=[[500, 2500, 2800], [5000, 2500, 2800]])
cc.carrier_add(level=level_id, kind="tray", widthMm=200, depthMm=100, points=[[3000, 2500, 2800], [3000, 4500, 2800]])

# Devices: lights on the ceiling, sockets and a switch on the walls.
lights = [{"kind": "luminaire", "at": [x, y], "circuit": "L1"} for x in (1500, 3000, 4500) for y in (1250, 3750)]
cc.devices_add(level=level, devices=lights)
cc.devices_add(level=level, devices=[
    {"kind": "socket", "at": [1000, 4800], "circuit": "R1"},
    {"kind": "socket", "at": [2000, 4800], "circuit": "R1"},
    {"kind": "socket", "at": [5000, 4800], "circuit": "R1"},
    {"kind": "switch", "at": [2300, 300]},
])

print("Devices:", len(cc.devices_list()["devices"]))
`;

export const EXAMPLES = {
  bimcraft: [
    { id: 'office', source: OFFICE },
    { id: 'rooftop', source: ROOFTOP },
    { id: 'riser', source: RISER },
    { id: 'electrical', source: ELECTRICAL },
  ],
};

// MW.578: the same ideas in Lua (Lua 5.4: tables are 1-based; cc.name{ key = value } is one call; print writes to the console).
const LUA_OFFICE = `-- A small office on two levels: grid, walls, doors, windows, slabs and a stair (the first Python example, in Lua).
-- Start from File > New building. Lengths are millimeters; change a number and Run again.
local W, D = 10000, 8000                      -- the office is 10 m by 8 m
cc.levels_add{ elevations = { 3000 } }        -- a second level 3 m up (skipped if it is already there)
local levels = cc.model_describe().levels
local ground, upper = levels[1].name, levels[2].name

-- Grid lines: three numbered, three lettered, every 5 m and 4 m.
cc.grid_add{ level = ground, origin = { 0, 0 }, u = { count = 3, spacing = 5000 }, v = { count = 3, spacing = 4000 } }

local outline = { { 0, 0 }, { W, 0 }, { W, D }, { 0, D } }
for _, level in ipairs({ ground, upper }) do
  local walls = cc.walls_add{ level = level, points = outline, closed = true, type = 'ext-2x6' }.walls
  cc.walls_add{ level = level, points = { { 5000, 0 }, { 5000, D } }, type = 'int-2x4' }   -- a partition
  -- windows in the three outer walls, on both levels
  for i = 2, #walls do
    cc.opening_add{ wall = walls[i], kind = 'window', type = 'win-double-hung', offset = 2500, width = 1500 }
  end
  if level == ground then
    cc.opening_add{ wall = walls[1], kind = 'door', type = 'door-double', offset = 4000 }   -- the front door
  end
end

-- A slab under each level, the lower one concrete, the upper one wood.
cc.floor_add{ level = ground, points = outline, kind = 'concrete', use = 'slab' }
cc.floor_add{ level = upper, points = outline, kind = 'wood', use = 'floor' }

-- A stair from the ground level to the upper one, in the east room.
cc.stair_add{ level = ground, start = { 7500, 1500 }, angle = 90, kind = 'straight', width = 1100 }

local m = cc.model_describe()
print('Walls:', m.walls.count, '- doors:', m.doors, '- windows:', m.windows)
`;

const LUA_TOOLS = `-- What this app offers to a script, and one call that only reads (every app: a first look in Lua).
-- A tool is cc.<name>{ key = value }; cc.tools() lists the names, cc.help('name') says what a tool takes.
print(cc.app .. ' offers ' .. #cc.tools() .. ' tools to a script.')
for i, name in ipairs(cc.tools()) do
  if i <= 15 then print(i, name) end
end

-- Call the first tool whose name ends in _list or _describe. pcall keeps the script going if that tool needs arguments.
for _, name in ipairs(cc.tools()) do
  if name:match('_list$') or name:match('_describe$') then
    local ok, result = pcall(cc[name])
    print(name, ok and 'answered' or ('refused: ' .. tostring(result)))
    break
  end
end
`;

export const LUA_EXAMPLES = {
  bimcraft: [
    { id: 'office-lua', source: LUA_OFFICE },
    { id: 'tools-lua', source: LUA_TOOLS },
  ],
  '*': [{ id: 'tools-lua', source: LUA_TOOLS }],   // every other app: the first look
};
