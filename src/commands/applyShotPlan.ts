/**
 * "LoreFountain: Apply Producer Shot Plan" (Core ADR-0013): writes the shot
 * list LoreFountain-Producer's Shot Planner proposed and the writer approved
 * (`producer/shotplans.lfp.json`) into the active script as `SHOT:` lines,
 * through VS Code's refactor preview so each scene can be reviewed or
 * unticked first. Optional: the Producer already uses an approved plan
 * without it; this is for a writer who wants the shots in the script.
 *
 * Exports {@link registerApplyShotPlanCommand} and
 * {@link APPLY_SHOT_PLAN_COMMAND}. The planning is pure and unit-tested
 * (`shots/applyShotPlan.ts`); this file is `vscode` glue, verified manually
 * in the F5 Extension Development Host.
 *
 * Gotchas:
 * - Read only for `producer/`: LoreFountain never writes Producer data. Once
 *   the lines are in the script, the Producer sees the scene has `SHOT:`
 *   lines and stops using its plan, so nothing needs removing.
 */

import * as path from 'node:path';
import { readShotPlans } from 'lorefountain-core/producer/shotPlans';
import * as vscode from 'vscode';
import { planShotPlanApplication } from '../shots/applyShotPlan';
import { registerTrackedCommand } from '../telemetry/trackedCommands';

/** The command id. */
export const APPLY_SHOT_PLAN_COMMAND = 'lorefountain.applyShotPlan';

/** Why a scene's plan wasn't written, for the writer. */
const STALE_TEXT = {
  changed: 'edited since the plan was approved',
  'has-shot-lines': 'already has SHOT: lines',
  missing: 'no longer in the script',
  'bad-start': 'its paragraphs moved',
} as const;

/**
 * Register the Apply Producer Shot Plan command.
 *
 * @param context - The extension context to register the disposable against.
 * @param outputChannel - Where unexpected failures are logged.
 */
export function registerApplyShotPlanCommand(context: vscode.ExtensionContext, outputChannel: vscode.OutputChannel): void {
  context.subscriptions.push(registerTrackedCommand(context, APPLY_SHOT_PLAN_COMMAND, () => void runApplyShotPlan(outputChannel)));
}

async function runApplyShotPlan(outputChannel: vscode.OutputChannel): Promise<void> {
  try {
    const document = vscode.window.activeTextEditor?.document;
    if (!document || path.extname(document.uri.fsPath).toLowerCase() !== '.fountain') {
      void vscode.window.showInformationMessage('LoreFountain: open the script to apply its shot plan to.');
      return;
    }
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    if (!folder) {
      void vscode.window.showInformationMessage('LoreFountain: the script is not inside an open project folder.');
      return;
    }
    const read = await readShotPlans(folder.uri.fsPath);
    if (!read.ok) {
      void vscode.window.showWarningMessage(`LoreFountain: producer/shotplans.lfp.json can't be read: ${read.message}`);
      return;
    }
    const plan = planShotPlanApplication(document.getText(), path.basename(document.uri.fsPath, path.extname(document.uri.fsPath)), read.value);
    const stale = plan.stale.map((entry) => `scene ${entry.scene} (${STALE_TEXT[entry.reason]})`);
    if (plan.inserts.length === 0) {
      void vscode.window.showInformationMessage(
        plan.noPlan
          ? `LoreFountain: there's no approved shot plan for ${plan.episode}. LoreFountain-Producer makes one (lfp direct --shots, then lfp approve --shots).`
          : `LoreFountain: nothing to apply for ${plan.episode}${stale.length > 0 ? `: ${stale.join(', ')}` : ''}.`,
      );
      return;
    }
    const edit = new vscode.WorkspaceEdit();
    for (const insert of plan.inserts) {
      edit.insert(document.uri, new vscode.Position(insert.line, 0), insert.text, {
        needsConfirmation: true,
        label: insert.text.split('\n')[0],
        description: `line ${insert.line + 1}`,
      });
    }
    const applied = await vscode.workspace.applyEdit(edit, { isRefactoring: true });
    if (!applied) return;
    void vscode.window.showInformationMessage(
      `LoreFountain: wrote the shot plan for ${plan.episode}, scene ${plan.applied.join(', ')}.` + (stale.length > 0 ? ` Skipped ${stale.join(', ')}.` : ''),
    );
  } catch (err) {
    outputChannel.appendLine(`[LoreFountain] Apply Producer Shot Plan failed: ${err instanceof Error ? err.message : String(err)}`);
    void vscode.window.showErrorMessage('LoreFountain: Apply Producer Shot Plan failed. See the LoreFountain output for details.');
  }
}
