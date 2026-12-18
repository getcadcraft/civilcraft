---
title: Model over a point cloud scan
summary: With the Point clouds add-on, open a LAS, LAZ, E57, PLY or XYZ scan in ModelCraft, draw on its points and surfaces, measure between them, and keep the scan linked to the model.
section: tasks
order: 63
keywords: point cloud, scan, lidar, laser scan, las, laz, e57, ply, xyz, pts, pcd, ptx, snap, measure, tape, model over, as-built, survey, section box, clip
---

Most people never need this, so it is an add-on. With {{ui:Point clouds}} on, a {{ui:Point clouds}} tab is in the right-hand panel. The file is read in your browser and the tiles are kept in this browser's own storage, or in a folder you pick; nothing is uploaded.

:::warning
Numbers from a scan are numbers from your data, not a certificate. A scan has noise and gaps, so a snapped corner is only as good as the points around it. It was tested on made-up scans, not on a real one.
:::

## Open a scan

Choose {{ui:File}} > {{ui:Import}}, drag the file onto the view, or use {{ui:Open a cloud}} in the tab and press {{ui:Build the cloud}}. LAS, LAZ, E57, PCD, PTX, XYZ and PTS always open as a cloud. A PLY file opens as a cloud when it holds only points; a PLY with faces is imported as a mesh, as before. If the add-on is not on, ModelCraft says so and offers to switch it on or to take you to the Library.

## Draw and measure on the points

Use any drawing tool. When the pointer is over a scan point it snaps to that point and says {{ui:Scan point}}. Where the points are sparse, it lands on the flat surface fitted through the points around it and says {{ui:Surface of the scan}}. A shape started on a wall or a floor takes that surface's plane; a surface within 3 degrees of level or upright is taken as exactly so. The model's own corners and edges win over scan points, and points behind a face of the model are not snapped to.

{{ui:Tape Measure}} measures between two scan points the same way.

## Place it

{{ui:Place the scan}} in the tab moves the scan along X, Y and Z, turns it about the vertical and scales it, about the middle of the scan; {{ui:Show the scan}} hides it, and hidden points are not snapped to. {{ui:Reset place}} puts it back. The place is saved with the model. The tab's list of clouds opens a scan again or removes it from this browser.

## Look inside

The section cut and the section box cut the scan as they cut the model, so you can look into a room. {{ui:Clean}} in the tab deletes or crops points.

## Save and reopen

Saving the model keeps a link to the scan and the place it was given. Reopening it in the same browser brings the scan back where it was. The points themselves stay out of the model file: on another computer, open the scan file again and it goes back to its place.

## Keep the scan in the model file

Turn on {{ui:Keep the scan in the model file}} under {{ui:Place the scan}} to carry the scan with the model: opening the model in another browser then builds the cloud from it. The scan file is stored compressed and may take up to 8 MB, so the model file grows by that much; a larger scan stays linked only. What {{ui:Clean}} removed is not left out of the kept copy. A model keeps one scan, so opening a different one takes the first out. If the file was opened earlier and is only in this browser's storage, ModelCraft asks you to choose it again. Save the model after turning it on or off.

## Limits

- Meters are assumed unless the file says feet, or you answer otherwise when asked. Coordinates are not reprojected.
- If the scan's coordinates do not overlap the model, it is centered on the model with its lowest point on the ground.
- At most 3 million points are kept from a PCD, PTX, XYZ or PTS file.
- {{ui:Zoom Extents}} frames the model, not the scan: use {{ui:Zoom to the cloud}} in the tab.
