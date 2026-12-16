# Round 8 brief: more objects in every full category (2026-12-15)

Owner: every Library group that sits at 250 objects gets more, a random 75 to 200 each. The number for YOUR group is in `tools/library/detail/r8-targets.json` (key = group). You add **exactly that many variants** to ONE group.

Everything in `R7-BRIEF.md`, `R6-BRIEF.md`, `R5-BRIEF.md` and `R4-BRIEF.md` applies (same API from `r4-kit.mjs`/`fam.mjs`, same quality bar: real proportions, real parts, real size variants, look at the sheets and fix defects; generic names starting "Generic ", no maker/model/catalogue numbers, privacy rules, military without weapons). Your group's categories: round-5 groups (medical, construction, earthmoving, mining, aviation) see `R5-BRIEF.md`; the other 26 see `R6-BRIEF.md`.

Differences:
- Write `tools/library/detail/r8-<group>.mjs`: exactly N variants (N from r8-targets.json), at least N/8 families (min 10). Read ALL earlier files for your group first (`r5-<g>.mjs` or `r6-<g>.mjs` + `r7-<g>.mjs`) and grep `tools/library/blocks/<g>-*.csv`: **do NOT repeat families, titles or variant names**; add new kinds of object spread evenly over the group's categories, covering what earlier rounds left out. Do not import from them; copy helpers you need.
- Commands use `--round 8`: `node tools/library/detail/make-round4.mjs --round 8 --check --files r8-<g>.mjs`; then `--round 8 --files r8-<g>.mjs --expect <g> --write --groups <g>` (writes `tools/library/blocks/<g>-9.csv`). Preview: `node tools/library/detail/r4-preview.mjs tools/library/detail/r8-<g>.mjs <your-own-scratch-subdir>/ --all` and VIEW the sheets, fix defects. `node tools/library/detail/detail.mjs --check` must pass (other agents' files may be mid-edit: if it fails on a file that is not yours, wait a minute and retry).
- Use YOUR OWN scratch subfolder: `/tmp/claude-0/-var-www-CADCRAFT/a0fdb075-20e6-4b6b-b490-db891b6a8ce8/scratchpad/r8/<group>/`.
- Names must be unique across ALL block CSVs, including other agents' new names: put a distinguishing setting or type word in every title.
- Aim for the 10K-triangle ceiling per object (floor 500); log progress as you go.
- Do not publish or seed, and do not edit any other file (not make-round4.mjs, not the kit).
- End with ONE line: group, variants written, families, check results.
