/**
 * Plans writing an approved Producer shot plan into a script (Core
 * ADR-0013): the `SHOT:`, `POSE:`, `LIGHT:` and `DURATION:` lines
 * LoreFountain-Producer's Shot Planner proposed and the writer approved,
 * kept in `producer/shotplans.lfp.json`, inserted before the paragraphs they
 * start at. Pure, for unit tests; `commands/applyShotPlan.ts` is the
 * `vscode` glue.
 *
 * Exports {@link planShotPlanApplication} and {@link ShotPlanEdits}.
 *
 * Gotchas:
 * - Only scenes whose text is unchanged since the plan was approved, and that
 *   still have no `SHOT:` line, are written; the rest are reported.
 * - The tags are the ones the Producer has used all along, so its takes
 *   still match after the lines are written.
 */

import { parseScriptTitlePage } from 'lorefountain-core/model/script';
import { shotPlanInsertions, type ShotPlanApplication, type ShotPlansFile } from 'lorefountain-core/producer/shotPlans';
import { buildShotMap } from 'lorefountain-core/shots/shotMap';

/** What applying a plan to one script would do. */
export interface ShotPlanEdits {
  /** The script's Production Code (or id), which the plans are keyed by. */
  episode: string;
  /** Text to insert at the start of each line, in script order. */
  inserts: Array<{ line: number; text: string }>;
  applied: number[];
  stale: ShotPlanApplication['stale'];
  /** True when the plans file has no plan for this script at all. */
  noPlan: boolean;
}

/**
 * Work out the lines an approved shot plan adds to a script.
 *
 * @param scriptText - The script as it is now.
 * @param scriptId - The script's id (its file name without extension), used when it has no Production Code.
 * @param plans - The parsed `producer/shotplans.lfp.json`.
 * @returns The insertions and which scenes were applied or skipped.
 */
export function planShotPlanApplication(scriptText: string, scriptId: string, plans: ShotPlansFile): ShotPlanEdits {
  const { script } = parseScriptTitlePage(scriptText, { id: scriptId, filePath: `${scriptId}.fountain` });
  const episode = script.frontmatter.productionCode ?? script.id;
  const episodePlans = plans.episodes[episode];
  // Scene boundaries don't depend on who the characters are, so no entities are needed.
  const shots = buildShotMap(scriptText, []).shots;
  const result = shotPlanInsertions(scriptText, shots, episodePlans);
  return {
    episode,
    inserts: result.insertions.map((insertion) => ({ line: insertion.beforeLine, text: insertion.lines.map((line) => `${line}\n`).join('') })),
    applied: result.applied,
    stale: result.stale,
    noPlan: episodePlans === undefined,
  };
}
