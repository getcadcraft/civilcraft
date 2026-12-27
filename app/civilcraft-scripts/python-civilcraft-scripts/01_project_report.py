#!/usr/bin/env python3
"""Read-only project report for CivilCraft, rendered as Markdown tables."""

info = command("inspect", {"brief": False})
project = info.get("project", {})
surfaces = info.get("surfaces", [])
alignments = info.get("alignments", [])
corridors = info.get("corridors", [])
pads = info.get("pads", [])
parcels = info.get("parcels", [])
networks = info.get("networks", [])
problems = info.get("problems", {})
totals = info.get("totals", {})
addons = info.get("addons", [])
probe = info.get("addon_probe", {})
principles = info.get("principles", [])
warnings = []

print("# Project report")
print("")
print("## 1. Project")
print("| Field | Value |")
print("| --- | --- |")
print("| Name | " + str(project.get("name", "n/a")) + " |")
print("| File | " + str(project.get("file", "n/a")) + " |")
print("| Units | " + str(project.get("units", "n/a")) + " |")
print("| CRS | " + str(project.get("crs", "none")) + " |")
print("| Points with elevation | " + str(project.get("points", 0)) + " |")
print("| Report time | " + str(project.get("now", "n/a")) + " |")
print("| Plugin version | " + str(project.get("plugin_version", "n/a")) + " |")
if not project.get("crs"):
    warnings.append("No coordinate reference system is set.")

print("")
print("## 2. Surfaces")
print("| Surface | Points | Triangles | Area (m2) | Z min | Z max | Edits |")
print("| --- | --- | --- | --- | --- | --- | --- |")
for s in surfaces:
    print("| " + str(s.get("name", "surface")) + " | " + str(s.get("points", 0)) + " | " + str(s.get("triangles", 0)) + " | " + str(round(s.get("area", 0), 2)) + " | " + str(round(s.get("z_min", 0), 2)) + " | " + str(round(s.get("z_max", 0), 2)) + " | " + str(s.get("edits", 0)) + " |")
if len(surfaces) == 0:
    warnings.append("No surfaces in the project.")

print("")
print("## 3. Alignments and corridors")
print("| Alignment | Length (m) | Start station | End station | Corridors | Profiles |")
print("| --- | --- | --- | --- | --- | --- |")
for a in alignments:
    print("| " + str(a.get("name", "alignment")) + " | " + str(round(a.get("length", 0), 2)) + " | " + str(round(a.get("start", 0), 2)) + " | " + str(round(a.get("end", 0), 2)) + " | " + str(a.get("corridors", len(corridors))) + " | " + str(a.get("profiles", 0)) + " |")
if len(alignments) == 0:
    warnings.append("No alignments in the project.")

print("")
print("## 4. Pads, parcels and networks")
print("| Group | Count | Total area (m2) |")
print("| --- | --- | --- |")
pad_area = 0
for p in pads:
    pad_area = pad_area + p.get("area", 0)
parcel_area = 0
for p in parcels:
    parcel_area = parcel_area + p.get("area", 0)
print("| Pads | " + str(len(pads)) + " | " + str(round(pad_area, 2)) + " |")
print("| Parcels | " + str(len(parcels)) + " | " + str(round(parcel_area, 2)) + " |")
print("| Pipes | " + str(networks.get("pipes", 0)) + " | - |")
print("| Nodes | " + str(networks.get("nodes", 0)) + " | - |")

print("")
print("## 5. Problems and verification")
print("| Check | Count |")
print("| --- | --- |")
print("| Problems | " + str(problems.get("problem", 0)) + " |")
print("| Errors | " + str(problems.get("error", 0)) + " |")
print("| Warnings | " + str(problems.get("warning", 0)) + " |")
print("| Unverified elements | " + str(problems.get("unverified", 0)) + " |")
print("| Sign-off status | " + str(project.get("signoff_status", "unsigned")) + " |")
print("| Principles | " + str(len(principles)) + " |")

print("")
print("## 6. Totals")
print("| Metric | Value | Sources | Without value |")
print("| --- | --- | --- | --- |")
for key in ["cost", "carbon", "weight", "time"]:
    t = totals.get(key, {})
    print("| " + str(key) + " | " + str(round(t.get("value", 0), 2)) + " " + str(t.get("unit", "")) + " | " + str(t.get("sources", 0)) + " | " + str(t.get("missing", 0)) + " |")

print("")
print("## 7. Add-ons")
print("| # | Id | Version | Mode | State |")
print("| --- | --- | --- | --- | --- |")
i = 1
for a in addons:
    print("| " + str(i) + " | " + str(a.get("id", "n/a")) + " | " + str(a.get("version", "n/a")) + " | " + str(a.get("mode", "data")) + " | " + str(a.get("state", "ok")) + " |")
    i = i + 1
print("")
print("Probe: ok=" + str(probe.get("ok", 0)) + ", needs-data=" + str(probe.get("needs-data", 0)) + ", needs-file=" + str(probe.get("needs-file", 0)) + ", needs-network=" + str(probe.get("needs-network", 0)) + ", destructive=" + str(probe.get("destructive", 0)))

print("")
print("## 8. Warnings")
if len(warnings) == 0:
    print("- None. Project data is complete for the reported sections.")
else:
    for w in warnings:
        print("- " + str(w))
