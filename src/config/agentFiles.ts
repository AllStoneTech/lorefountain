/**
 * Project-level AI agent instruction scaffolding: `AGENTS.md` plus
 * `agents/world-builder.md`, `agents/script-writer.md`, `agents/initiator.md`,
 * and the bundled headless validator `agents/validate.js`, copied verbatim
 * into a workspace.
 *
 * This exists so any AI coding agent working in the project — not just the
 * one running the initial migration — knows how LoreFountain requires
 * entities and scripts to be created, without every prompt re-describing
 * the schema itself (the project owner, 2026-07-25: "this will have to be part of the
 * prompt or in a project level prompt that all AIs would consume"), and can
 * check its own output (`validate.js`) without VS Code running at all.
 *
 * Unlike `readmeFiles.ts`, these files are copied as-is, with no per-project
 * folder-name substitution: `AGENTS.md` instead instructs the AI to read
 * `lorefountain.config.json` itself and resolve `world/`/`scripts/`/`imports/`
 * to this project's real names before acting on them. That trades a slightly
 * less friendly first read for files that never go stale if the config
 * changes later — the same problem `writeDefaultConfigIfAbsent`-style
 * substitution has no answer for, since a scaffolded file is never
 * regenerated once written. `validate.js` already worked this way (it reads
 * the config live at run time); this makes the Markdown files consistent
 * with it.
 *
 * Never overwrites a file that already exists: a writer's own edits (or an
 * unrelated `AGENTS.md` from some other tool's convention) are never
 * clobbered, matching `configFile.ts`'s `writeDefaultConfigIfAbsent`.
 *
 * Because these files are never touched again once scaffolded, they can
 * silently drift from the current templates as LoreFountain evolves — see
 * `agentFileVersions.ts` for the version-marker mechanism that detects this
 * and the `lorefountain.checkFileUpdates` command ("Check for LoreFountain
 * File Updates") that lets a writer review and apply updates per file, this
 * category and READMEs both. `AGENT_FILE_VERSIONS` below is the
 * single source of truth for both which files get scaffolded and their
 * current content version.
 */

import * as fsp from 'node:fs/promises';
import * as path from 'node:path';

/**
 * Relative paths of every bundled template (identical between `resources/`
 * and the scaffolded workspace), each mapped to its current content
 * version. Bump only the specific file's number when that file's guidance
 * changes — these are independent per file, not a single bundle-wide
 * counter, so an edit to one template doesn't flag the others as stale too.
 * All five start at `1`, the baseline as of introducing this tracking; that
 * baseline is not a reconstruction of each file's real edit history.
 *
 * `world-builder.md`/`script-writer.md` jump straight to `3`: both files'
 * own `lorefountain-docs-version` markers had already drifted ahead of this
 * registry (to `2`) from an earlier content edit that didn't update this
 * constant — discovered while bumping them again for the asset-manifest
 * documentation below, so this both reflects the new edit and corrects that
 * pre-existing drift in one step.
 *
 * `initiator.md` bumps to `2` for a wording change (it no longer names specific
 * AI tools, only "any AI coding agent") — small, but a tracked file's content
 * changing without its version moving is exactly what the next note is about.
 *
 * `validate.js` bumps to `2` for the same reason, caught one commit later:
 * `src/cli/validate.ts` gained real audio-manifest validation (reads
 * `assets/manifests/audio.json`, warns on an unmapped tagged cue) alongside
 * the asset-manifest feature, but this constant wasn't bumped in that same
 * commit — so an already-scaffolded `validate.js` would have silently never
 * been flagged as stale despite genuinely different behavior underneath.
 *
 * Shot maps (ADR-0038) bump `AGENTS.md` to `3`, `script-writer.md` to `4`
 * (shot tags, `PAUSE:`, the shot sidecar, valid dialogue blocks) and
 * `validate.js` to `3` (it now reads `shots.json` and reports the shot
 * checks) — with `esbuild.js`'s banner moved to `3` in the same commit.
 *
 * Comic scripts (ADR-0043) bump `AGENTS.md` to `4`, `script-writer.md` to `5`
 * (the `PAGE:`/`PANEL:` convention, the `.pages.json` sidecar and its checks)
 * and `validate.js` to `4` (it reports pages and panels) — `esbuild.js`'s
 * banner moved to `4` in the same commit.
 *
 * Comic settings (ADR-0044) bump `AGENTS.md` to `5`, `script-writer.md` to `6`
 * (comic `SFX:` is lettering only unless `comic.sfxAsCue`; the word-budget
 * presets and the `comic` block of `lorefountain.config.json`) and
 * `validate.js` to `5` (it reads the `comic` block, so its limits, notes and
 * cue sidecars differ) — `esbuild.js`'s banner moved to `5` in the same commit.
 *
 * The style bible (ADR-0045) bumps `world-builder.md` to `4` (the "Style bible
 * format" section) and `validate.js` to `6` (it checks `world/style.lf.md`) —
 * `esbuild.js`'s banner moved to `6` in the same commit.
 *
 * Panels as shots (ADR-0046, Core's ADR-0003) bump `AGENTS.md` to `6`,
 * `script-writer.md` to `7` (`PANEL: [tag]`, panel `DURATION:`/`MOVE:`, the
 * narrated-comic section, `comic.panelsAsShots`) and `validate.js` to `7` (it
 * reads `comic.panelsAsShots`, writes the derived `.shots.json` and reports
 * `duplicate-panel-tag`) — `esbuild.js`'s banner moved to `7` in the same
 * commit. The style bible's bump to `6` above is uncommitted, so `7` stacks on it.
 *
 * The `.lf.md` naming convention and the guided style bible editor (ADR-0047,
 * Core's ADR-0004) bump `world-builder.md` to `5` (`world/style.lf.md`, the
 * `.lf.md` rule, the guided form) and `validate.js` to `8` (it looks for
 * `style.lf.md` and skips every `*.lf.md` as a non-entity) — `esbuild.js`'s
 * banner moved to `8` in the same change. The world README moved to `3` in
 * `readmeFiles.ts`.
 *
 * Renaming the Story Overview to `overview.lf.md` (ADR-0048) bumps
 * `world-builder.md` to `6` and `initiator.md` to `3` (both name the file) and
 * the world README to `4`. `validate.js` is unchanged (it already skips every
 * `*.lf.md`, and Core still skips the legacy `OVERVIEW.md`).
 *
 * Project types (ADR-0051, Core's ADR-0007) bump `AGENTS.md` to `7` (the
 * "Project type" section). `validate.js` is unchanged: `project_type` is a
 * plain config key it ignores, so its bundled copy stays at `8`.
 *
 * LoreFountain-Producer's files (Producer spec, "Agent instructions") bump
 * `AGENTS.md` to `8`: the "LoreFountain-Producer files" section (read
 * `producer/AGENTS.lfp.md`, leave `producer/` alone, `assets/presenter/`, and
 * recording shot renames in `lorefountain.renames.json`). The other files are
 * unchanged. Version 8 also names the renamed **Update Project Type** command
 * (ADR-0055); it was not released before that change, so no further bump.
 */
export const AGENT_FILE_VERSIONS: Record<string, number> = {
  'AGENTS.md': 8,
  [path.join('agents', 'world-builder.md')]: 6,
  [path.join('agents', 'script-writer.md')]: 9,
  [path.join('agents', 'initiator.md')]: 3,
  [path.join('agents', 'validate.js')]: 10,
};

/**
 * Copy the bundled `AGENTS.md` + `agents/*` templates into a workspace root
 * verbatim. Skips any file that already exists.
 *
 * @param extensionResourcesPath - Absolute path to this extension's `resources` folder.
 * @param workspaceRoot - Absolute path to the workspace root to scaffold into.
 * @returns Relative paths of the files actually written (empty if all already existed).
 */
export async function scaffoldAgentFilesIfAbsent(
  extensionResourcesPath: string,
  workspaceRoot: string,
): Promise<string[]> {
  const written: string[] = [];

  for (const relativePath of Object.keys(AGENT_FILE_VERSIONS)) {
    const targetPath = path.join(workspaceRoot, relativePath);
    if (await pathExists(targetPath)) continue;

    await fsp.mkdir(path.dirname(targetPath), { recursive: true });
    await fsp.copyFile(path.join(extensionResourcesPath, relativePath), targetPath);
    written.push(relativePath);
  }

  return written;
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fsp.access(target);
    return true;
  } catch {
    return false;
  }
}
