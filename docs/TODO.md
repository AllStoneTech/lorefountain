# TODO

Things that still need to happen, tracked here so they survive between sessions. Not a changelog or a decision log — see `docs/DECISIONS.md` for the rationale behind each of these.

## Launch

The repository is public (as of 2026-10-02), recreated from the clean history so that no pre-rewrite pull-request refs remain. Install Demo World, the release-page link from "Check for LoreFountain Updates", and the README screenshots all resolve now.

**Have the Pro licensing wording reviewed.** `LICENSE` is MIT for the free tier, and `LICENSE-PRO.md` states that the compiled Pro module is proprietary. The 1.0.0 package on both stores predates that notice, so its listing still shows only MIT; the next release carries the new file. A lawyer should read `LICENSE-PRO.md` before relying on it.

## Before publishing 1.2.0

The stores still list 1.0.0 (Marketplace "last updated October 2, 2026"). 1.2.0 carries everything since: shot maps and the upgrade experience (ADR-0038, ADR-0039), the Core split (ADR-0042, now pinned to Core 0.6.0), project types, script export, Tag All Shots, `LOOK:` lines and on-screen text. `lorefountain-1.2.0.vsix` was repackaged on 2026-12-23 with everything on `main` (the changes once under Unreleased are folded into 1.2.0).

- [x] **Bring ORUN to standard** (2026-12-05): Fix All and Tag All Shots wrote 37 cue-line extension fixes and 371 shot tags. Orun still reports one "no entry in assets/manifests/shots.json" warning per shot, because it has no shot manifest (see "Design and UI" below).
- [x] **Fix the runtime security advisories** (2026-12-10): markdown-it 15.0.3 and zod 4.6.7; `npm audit --omit=dev` is clean. 11 advisories remain in development tools only (glob, minimatch, css-what and a nested zod), each needing a breaking upgrade.
- [ ] **Live-test what unit tests only cover**, in an Extension Development Host on a scratch copy of a demo. Typing and dragging must be done by hand:
  - the creation commands' name prompt (New Character, New Location and the rest);
  - Rename Entity's prompts and New Note's title prompt;
  - New Script's input flow past the first prompt;
  - drag-and-drop reordering in the Scripts view;
  - the Story Card's Arc episode picker (a real and a wrong episode code, and the warning);
  - the Settings panel: hiding a World category, the tree updating, the checkbox remembered on reopen;
  - Export Script's dialog and each format, opening the `.fdx` in Final Draft and the `.docx` in Word;
  - an accessibility pass over the webviews (Story Card, Style Bible, Story Overview, Asset Manifest, Export): keyboard only, focus order, contrast (WCAG 2.1 AA).
- [ ] **Marketplace sign-in after December 1, 2026.** Token sign-in (`VSCE_PAT`) is retired; publishing now needs Microsoft Entra ID (`vsce publish --azure-credential`), documented only for a CI pipeline (`docs/PUBLISHING.md`, "Publishing after December 1, 2026"). Set this up, or confirm a sign-in from this machine works, before release day.
- [ ] **Open VSX token** (`OVSX_PAT`), unaffected by the Microsoft change.
- [ ] **Install the repackaged `.vsix` locally** and check the views fill in (the smoke check can't run `activate`), then **publish** to both registries and **tag** `v1.2.0` (`docs/PUBLISHING.md`).
- [ ] **Pro licensing:** confirm the license-validation endpoint on allstonetech.com is deployed and a `lorefountain-pro` tier exists before Pro is sold (as of August it was code only).

## LoreFountain-Producer support

Agreed with the Producer spec on 2026-11-05 (`LoreFountain-Producer/docs/LOREFOUNTAIN-PRODUCER-SPEC.md`, "What the Producer needs from LoreFountain"). Parsing pieces land in LoreFountain-Core first (its `ROADMAP.md`), then here as diagnostics, quick fixes, highlighting, snippets, help and agent docs.

- [x] Shot sidecar fields for 1.1.0: parentheticals as `direction` entries, lyrics, `line` on every entry, per-shot `action`, `onScreen` and `transition`, and the `unforced-transition` note and fix (ADR-0041).
- [x] **Required shot tags:** a warning on an untagged `SHOT:` (and on content before a scene's first `SHOT:`, unless that content is only sound, `LOOK:` or `FADE IN:`, Core 0.5.1), with Tag All Shots and a quick fix that write permanent IDs such as `1x03-04-02` (ADR-0054).
- [x] **`SUPER:`, `TITLE CARD:`, `CHYRON:`** prefix lines with an optional `[tag]`: parsed in Core (written to `onScreen`), highlighted, snippets, documented.
- [x] **`LOOK: CHARACTER label`** lines, checked against the character's `looks` (full build), highlighted, a snippet, and a generated `<script>.breakdown.json`.
- [x] **A character's version per scene** (Core 0.6.0, Core ADR-0012): `from`/`event` starts in the Asset Manifest editor, `VERSION: CHARACTER n` lines (highlighted, a snippet, checked in the full build), version-start warnings in the validator.
- [x] **Apply Producer Shot Plan**: writes an approved Producer shot list (`producer/shotplans.lfp.json`, Core ADR-0013) into the script through the refactor preview.
- [x] **Open in Producer**: a World view button that starts the installed Producer with the project, or offers the page to get it. That page (`allstonetech.com/lorefountain/producer`) needs a way to buy before Producer goes on sale.
- [ ] **Scene numbers:** lock (writes Fountain `#n#`, new scenes become `4A`), unlock and renumber, writing an old-to-new map.
- [ ] **Shot-tag renames** write an old-to-new map for the Producer (`lorefountain.renames.json`; Core `renames/renameMap` already reads and appends it). Most urgent of these: the Producer already follows the map, and `AGENTS.md` 8 tells AI agents to append to it by hand, but no LoreFountain command writes it, so a tag renamed in the editor loses its Producer takes.
- [ ] **Reference images:** several per character version and look, each with an optional angle label.
- [ ] **Structured pronunciation** (`{ respelling, ipa }` or a plain string) on entities and glossary terms.
- [ ] **Read Producer data, read-only and tolerantly:** "covered by an accepted Producer take" instead of "not sourced yet", per-episode production status with coverage sub-shots, and a warning when a deleted or retagged shot has accepted takes.
- [x] **`AGENTS.md`** (version 8, 2026-12-09): the "LoreFountain-Producer files" section, pointing agents to the Producer's own `producer/AGENTS.lfp.md`.
- [ ] **A demo project with media**, shared by both products as a test case.
- [x] **Bug:** `fountain-js` 1.2.4 throws on a `~` lyric directly under a character cue, so the whole script fails to parse. Worked around in Core (ADR-0005).

## Open dependency PRs

Dependabot pull requests open on `AllStoneTech/lorefountain` as of 2026-11-18. Review each, run `npm run typecheck`, `npm run lint` and `npm run test:unit` on the branch, then merge or close. Several remote `dependabot/*` branches (docx, yaml, markdown-it and others) are left over from closed or already-applied bumps and can be deleted.

- [#10](https://github.com/AllStoneTech/lorefountain/pull/10) typescript-eslint 8.65.0 to 8.71.0: superseded, the lock file has 8.75.0 (2026-12-10); close it.
- [#9](https://github.com/AllStoneTech/lorefountain/pull/9) vitest 5.0.1 to 5.0.2: superseded, the lock file has 5.1.2; close it.
- [#8](https://github.com/AllStoneTech/lorefountain/pull/8) esbuild 0.28.1 to 0.28.2
- [#7](https://github.com/AllStoneTech/lorefountain/pull/7) cytoscape and @types/cytoscape
- [#6](https://github.com/AllStoneTech/lorefountain/pull/6) @types/node 22.20.1 to 22.20.4

## Design and UI

Found in a review on 2026-12-09; none of these block 1.2.0.

- **Warning noise:** a project with shot tags but no `assets/manifests/shots.json` gets one warning per shot (371 on Orun). Report a missing manifest once per project, or as notes, until the manifest exists.
- **A form for `shots.json`** in the Asset Manifest editor, which already covers audio, characters, locations, objects and voice (this is shot maps phase 2, below).
- **Fewer commands:** 56 in the palette, 16 of them "How to Use" pages. Gather the help into one Help page or walkthrough steps, and put the seven New… commands behind one **New…** picker.
- **A real project settings page:** the Settings panel only hides World categories; project type, folder names, comic settings and export presets need hand-edited JSON.

## Later

- **Shot maps phase 2:** a form-based editor for `shots.json` and hover thumbnails.
- **Shot maps phase 3:** the vidkit video pipeline.
- **Exports still to come:** an audio drama (radio script) layout, one combined file for a whole season, and checking the `.fdx` in Final Draft and the `.docx` in Word.
- **Cross-season drag-and-drop in the Scripts view.** It would mean moving the file rather than rewriting `Order`, so it was left out of ADR-0023 on purpose.
- **Entity subfolders and the Story Card editor.** The editor's selector is `**/world/*.md`, so nested entity files index correctly but don't open in the editor by default (ADR-0009).
- **Duplicate ADR numbers.** `DECISIONS.md` has two ADR-0028 entries and lists ADR-0029 after ADR-0030. Renumbering was judged risky because other documents cite these numbers, so it is left alone for now.
