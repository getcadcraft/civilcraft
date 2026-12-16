---
title: Check surveyed points against the design
summary: Compare surveyed points with an alignment and its profile, a design surface or the drainage pipes, with your own tolerances, see the failed points on the plan and save the report as CSV or PDF.
section: tasks
order: 98
keywords: as-built, as built check, conformance, tolerance, pass, fail, check survey, level difference, invert, fall, reverse fall, drain, pipe, verify, setting out check
---

Click **As-built check** in an alignment's **Properties**, or under the pipe network, or choose **As-built check** from the **Analyze** tools. The points come from your project: **All points**, the selected ones, or a **point group**.

## Choose what to check against

- **Alignment and profile**: each point gets its station, its offset off the line and its level difference from the design profile. Type the **line tolerance** and the **level tolerance**. Points farther than the typed distance from the line, or past either end, are not checked.
- **Design surface**: the level difference from the graded design (only where something is graded), another surface in the project, or the existing ground. A point off the surface says so.
- **Drainage pipes**: each point goes to the nearest pipe. Its level is compared with the design invert at that place, and its distance from the pipe line with the line tolerance. Where both ends of a pipe were surveyed, the fall between the two shots is compared with the design fall, and a run surveyed going uphill is flagged as a **reverse fall**.

For the fall, survey both ends of each pipe: a shot just inside each structure, toward the pipe. A shot at a structure's center belongs to the pipe leaving it; it also serves the pipe coming in when both inverts there are the same in the design.

## Read the report

**Level difference** is surveyed minus design: **+** is higher than design. **R** and **L** are right and left of the line, looking up station or downstream along a pipe.

Each point says **Pass**, **Fail** (off line, level or both) or **Not checked** with the reason. A point is never passed unless everything that applies to it could be worked out. A difference exactly on its tolerance passes.

Failed points are ringed in red on the plan, and a pipe whose fall failed is drawn as a dashed red line. The marks stay after you close the window, until the project changes or you press **Clear marks**.

## Save it

**CSV** holds the tolerances, the counts, a row for each point and, for drainage, a row for each pipe's fall. **PDF** has the same as table pages on the paper you pick, with failures in red.

:::note
The report lists differences against the tolerances you type. It does not certify the work: use the tolerances your contract or approved plans call for.
:::
