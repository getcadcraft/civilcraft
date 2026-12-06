---
title: One site in CivilCraft and BimCraft
summary: Link a CivilCraft site to BimCraft so both apps hold the same site. The ground, retaining walls, roads, curbs, parking lots and fences arrive in BimCraft as real elements; BimCraft's buildings, site outline and terrain regions come back, and a few edits can be asked for from either side.
section: tasks
order: 66
keywords: site link, bimcraft, send ground, retaining wall, road, curb, kerb, parking lot, fence, terrain region, update bar, restore my change, make a pad, make a parcel, one site, link file
---

## What you will learn

- How to start a link from CivilCraft and what BimCraft receives
- What comes back from BimCraft
- How to change a wall or a parking lot from BimCraft, and what happens when both sides change the same object

CivilCraft makes the site: the existing ground, retaining walls, roads, curbs, parking lots and fences. BimCraft holds those as real elements, so you can select them and schedule them there. BimCraft sends back its own objects: buildings, the site outline and terrain regions.

## Start a link

1. In CivilCraft, make sure the project has its existing ground (survey points, a LandXML file, or a [point cloud turned into ground](topic:point-clouds)). With none, the window says so.
2. Open **Surface**, **More**, {{ui:Site link}}.
3. Choose {{ui:Start a link and open BimCraft}}. CivilCraft packs the site, sends it and opens BimCraft. If the browser blocks the new tab, allow pop-ups for this site and press the button again.

The window then says who you are linked to and when it last sent. {{ui:Send now}} sends the site again after you change it in CivilCraft; {{ui:Open the site in BimCraft}} opens BimCraft; {{ui:Save site link file}} writes the same package as a file, to open in BimCraft when the two apps are not open together. Under {{ui:Linked objects}} each object is listed with its kind (Existing ground, Retaining wall, Road part, Curb, Parking lot, Fence) and its state: not sent yet, sent and unchanged, or changed since the last send.

## In BimCraft

BimCraft shows an Update bar: "Site changed in CivilCraft: N changed, N new, N removed." Choose {{ui:Update}} to bring the changes in (one undo step), or {{ui:Show what changed}} first. {{ui:Update automatically}} takes every later send without asking. What you added in BimCraft stays when the site updates.

BimCraft's {{ui:Site link}} button opens a card listing every linked object and its state: linked, changed in CivilCraft, changed here and waiting for CivilCraft, CivilCraft did not take the change, or removed in CivilCraft. A linked retaining wall, road part, curb, parking lot or fence is an ordinary element there, in the plan, the schedules and the saved IFC file.

## What comes back

In BimCraft choose {{ui:Send my buildings and regions to CivilCraft}}. In CivilCraft the window lists them under {{ui:From BimCraft}}: building outlines, the site outline and terrain regions. A building outline can become a pad with {{ui:Make a pad from it}}, and the site outline a parcel with {{ui:Make a parcel from it}}. Each is one undo step.

## Change something from BimCraft

CivilCraft owns the ground, walls, roads, curbs, parking lots and fences, so in BimCraft the Properties of a linked wall say "Made in CivilCraft: edit it there". You can still ask for a change: a wall's thickness and the height of its top at each end, and a parking lot's region and bay angle. Each edit goes to CivilCraft as a request. When CivilCraft takes it, both apps show the new value after the next send. A wall's thickness applies to all the walls of that pad.

An object with a request waiting has a dashed amber outline on the BimCraft plan. If CivilCraft does not take a request, the card says so and gives the reason.

If the same parking lot is changed on both sides, the owner's version (CivilCraft's) wins. The lost change is kept: {{ui:Restore my change}} in BimCraft sends it again. A request made against an older version of an object is refused, then restored the same way.

The link, the outlines and the waiting requests are kept when you save and reopen the project in either app.

:::note
A parking lot's request is about its region and angle. A lot built in the {{ui:United Kingdom (Surrey)}} rules and re-laid in BimCraft's Properties changes its bay count in both apps (see [Parking lot layout](topic:parking-lot#uk-parking-bays)).
:::

## Common mistakes

- Pressing {{ui:Send now}} with no ground: add survey points or build the ground first.
- Editing a CivilCraft object directly in BimCraft: ask for the change in Properties or the Site link card, or make it in CivilCraft and send again.
- Expecting buildings to appear in CivilCraft by themselves: send them from BimCraft first.
