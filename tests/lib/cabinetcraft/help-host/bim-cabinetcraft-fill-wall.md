---
title: Fill a wall with even cabinets and slatted panels
summary: Pick a wall, type a target width, and get even cabinets, fillers and one countertop in one step; or fit a slatted panel with whole slats.
section: reference
order: 6
keywords: fill wall, fill run, even cabinets, filler, countertop, slatted panel, slats, wall panel, cabinetcraft, bimcraft
---

## Where it is

This is in the lab build. In BimCraft, switch CabinetCraft on and open its {{ui:Fill wall}} tab. Each button writes straight into the open model, as one undo step. It does not change the cabinet job on the other tabs.

## Where on the wall

Choose a {{ui:Wall}}. Walls you selected in the model come first. The cabinets stand on the side that has a room; {{ui:Use the other side of the wall}} swaps it. {{ui:The whole wall}} fills the whole face. Switch it off to type {{ui:From}} and {{ui:To}}, measured along the wall from its first end, or use {{ui:Pick two points on the plan}} and click where the stretch starts and ends. Another wall that meets this one, at a corner or in between, takes its own thickness off the stretch. Curved walls are not listed.

## Fill the wall with cabinets

Choose the {{ui:Cabinet type}} (floor, drawer, wall or tall), the {{ui:Target width}} and the {{ui:Narrowest}} and {{ui:Widest}} width you accept. {{ui:Gap at each end}} is left empty. {{ui:Filler goes}} puts a filler at the end, at the start, or half at each end. The tab starts with a base cabinet with one door, a target of 600 mm, a range of 450 to 650 mm and a widest filler of 150 mm.

- {{ui:Equal cabinets across the whole stretch}}: every cabinet has the same width, the one nearest the target that is inside your range. A 3650 mm stretch with a target of 600 and a range of 450 to 650 gets six cabinets of 608.3 mm.
- {{ui:Cabinets at the target width plus a filler}}: the cabinets keep the target width where possible and a filler takes the rest, no wider than {{ui:Widest filler}}. The same stretch gets six cabinets of 600 mm and a 50 mm filler.

If no number of cabinets fits inside your range, the cabinets that do fit are used with a filler, and any length they cannot fill, such as a stretch too short for one cabinet, is left open and reported. Doors are always left free. Windows are left free when the cabinets would cover them, and the message says which. Floor and drawer cabinets get {{ui:One countertop over the run}}; a door or a window in the way splits it in two. The cabinets are built the same way as the job's cabinets, with its construction and materials. One stretch takes at most 40 cabinets.

## Slatted panel

Type the {{ui:Slat width}}, {{ui:Slat depth}}, {{ui:Gap}}, {{ui:Height}}, {{ui:Bottom above floor}} and {{ui:Backing thickness}}, and choose whether it has a backing board. The panel uses the stretch chosen above, starts and ends with a whole slat, and adjusts the gap a little so that they fit. A 2000 mm stretch with 40 mm slats and 20 mm gaps gets 34 slats with gaps of 19.4 mm. It takes at most 600 slats.

## What is in the model

Every cabinet, filler and countertop is an element of the model with the CabinetCraft property set, and a slatted panel is one element that records the number of slats, their length, width, depth and gap. They are saved with the model and exported to IFC. {{ui:In the model}} lists what was filled, removes one run or panel, and saves the {{ui:Wall list (CSV)}} with the count and length of every slat set. Changing a wall later does not move them. Press {{ui:Fill again}} on the run or panel: it is made again with the values it was made with and the wall as it is now, in one undo step. If nothing fits any more, the old one stays and the message says why.

## Not included

Corner cabinets, curved walls, lighting coves and seating are not made here.
