<!-- SPDX-License-Identifier: Apache-2.0 -->
# CadCraft link for Unreal Engine (draft)

Opens a scene CadCraft sends (`<project>/CadCraft/<name>/`) as a USD Stage, applies its sun, lamps, camera and exposure, reloads when
CadCraft sends again, and renders a camera through Movie Render Queue. **One way only: CadCraft → Unreal.** The plug-in holds no engine
code and no Epic code; it is a Python script and a `.uplugin` that name Unreal's own plug-ins (USD Importer, Python Script, Movie
Render Pipeline).

Status: **draft, never run in Unreal.** Planned home: its own public repo (`getcadcraft/cadcraft-unreal-link`, decision O3), published
only after the owner's go and the check of Epic's EULA terms for distributing a plug-in and Epic's trademark guidelines for the name.
This folder is its working copy inside the CadCraft site tree. Your own edits live in `<name>.user.usda`, a layer CadCraft never writes
(docs/spikes/RE.5.md). Actors you tag `cadcraft-keep` are never touched.

Tests (no Unreal): `python3 -I test_logic.py`.
