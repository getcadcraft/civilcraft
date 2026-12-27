#!/usr/bin/env python3
"""Bridge calculation request and signed Markdown report; never edits the project."""

info = command("inspect", {"brief": True})
project = info.get("project", {})
params = vars
station_from = params.get("stationFrom", 0)
station_to = params.get("stationTo", 60)
span_length = params.get("spanLength", 30)
deck_width = params.get("deckWidth", 10)
girder_type = params.get("girderType", "precast I")
concrete = params.get("concrete", "C40/50")
steel = params.get("steel", "B500B")
live_load = params.get("liveLoad", "Eurocode LM1")
code_pack = params.get("codePack", "Eurocode")
run_core = params.get("runBridgeCore", False)
confirm = params.get("confirm", False)

terrain = command("terrain", {"stationFrom": station_from, "stationTo": station_to, "spanLength": span_length})
piers = terrain.get("piers", [])
clearance = terrain.get("clearance", {})
conflicts = terrain.get("conflicts", [])

request = {
    "project": project.get("name", "no-project"),
    "units": project.get("units", "m"),
    "crs": project.get("crs", "none"),
    "stationFrom": station_from,
    "stationTo": station_to,
    "spanLength": span_length,
    "deckWidth": deck_width,
    "girderType": girder_type,
    "concrete": concrete,
    "steel": steel,
    "liveLoad": live_load,
    "codePack": code_pack,
    "piers": piers
}
request_hash = command("hash", {"value": request})

print("# Bridge report")
print("")
print("## Input")
print("| Parameter | Value |")
print("| --- | --- |")
print("| Project | " + str(project.get("name", "n/a")) + " |")
print("| Units / CRS | " + str(project.get("units", "m")) + " / " + str(project.get("crs", "none")) + " |")
print("| Station from / to | " + str(station_from) + " / " + str(station_to) + " m |")
print("| Span length | " + str(span_length) + " m |")
print("| Deck width | " + str(deck_width) + " m |")
print("| Girder / concrete / steel | " + str(girder_type) + " / " + str(concrete) + " / " + str(steel) + " |")
print("| Live load / code pack | " + str(live_load) + " / " + str(code_pack) + " |")
print("| Request SHA-256 | " + str(request_hash) + " |")

print("")
print("## Terrain and piers")
print("| Pier | Station (m) | Ground Z (m) | Soffit Z (m) |")
print("| --- | --- | --- | --- |")
for p in piers:
    print("| " + str(p.get("name", "pier")) + " | " + str(round(p.get("station", 0), 2)) + " | " + str(round(p.get("ground_z", 0), 2)) + " | " + str(round(p.get("soffit_z", 0), 2)) + " |")
print("Clearance: " + str(clearance.get("value", "unverified")) + " " + str(clearance.get("unit", "m")))
print("Conflicts: " + str(len(conflicts)))
for c in conflicts:
    print("- " + str(c.get("label", "conflict")))

result = None
if run_core and confirm:
    result = command("bridge_core", {"request": request, "license": vars.get("licenseKey", "")})
else:
    print("")
    print("## Analysis")
    print("Solver not launched: set runBridgeCore=true and confirm=true to call bridge-core.")

if result != None and result.get("ok", False):
    analysis = result.get("analysis", {})
    checks = result.get("code_checks", [])
    quantities = result.get("quantities", {})
    print("")
    print("## Analysis")
    print("| Metric | Value | Unit | Status |")
    print("| --- | --- | --- | --- |")
    print("| Max moment | " + str(round(analysis.get("max_moment", 0), 2)) + " | kNm | " + str(analysis.get("convergence", "unverified")) + " |")
    print("| Max shear | " + str(round(analysis.get("max_shear", 0), 2)) + " | kN | " + str(analysis.get("convergence", "unverified")) + " |")
    print("| Max deflection | " + str(round(analysis.get("max_deflection", 0), 2)) + " | mm | " + str(analysis.get("convergence", "unverified")) + " |")
    print("| Reactions | " + str(analysis.get("reactions", "unverified")) + " | kN | " + str(analysis.get("convergence", "unverified")) + " |")
    print("")
    print("## Code checks")
    print("| Check | Value | Limit | Formula | Clause | Status |")
    print("| --- | --- | --- | --- | --- | --- |")
    for c in checks:
        print("| " + str(c.get("name", "check")) + " | " + str(c.get("value", "unverified")) + " | " + str(c.get("limit", "unverified")) + " | " + str(c.get("formula", "unverified")) + " | " + str(c.get("clause", "unverified")) + " | " + str(c.get("status", "unverified")) + " |")
    print("")
    print("## Quantities")
    print("| Material | Quantity | Unit |")
    print("| --- | --- | --- |")
    print("| Concrete | " + str(round(quantities.get("concrete_m3", 0), 2)) + " | m3 |")
    print("| Structural steel | " + str(round(quantities.get("steel_t", 0), 2)) + " | t |")
    print("| Reinforcement | " + str(round(quantities.get("rebar_t", 0), 2)) + " | t |")
else:
    print("")
    print("## Warnings and limits")
    if result != None:
        print("- Solver returned: " + str(result.get("error", "unknown error")))
    else:
        print("- Code checks, analysis and quantities require a confirmed bridge-core run.")
    print("- Check the licence status (Free / Pro) and the engineer's sign-off before using these numbers.")
