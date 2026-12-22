/**
 * The two upgrade notices (ADR-0039), `vscode` side:
 * - {@link captureInstallState} + {@link maybeShowWhatsNew}: once per user per
 *   minor/major release, the What's New help panel (`lorefountain.showWhatsNew`)
 *   opens by itself. It's also on the World view's "..." menu.
 * - {@link maybeShowProjectSummary}: once per project per minor/major
 *   release, after that folder's first index build, when it has script
 *   formatting issues Fix All can fix. Its buttons run Fix All, show the
 *   Problems panel, or dismiss until the next minor/major release. Only a
 *   button click counts: closing it or never seeing it shows it again the
 *   next time the project opens (`notifications/activeAnswer.ts`).
 *
 * Settings: `lorefountain.notifications.whatsNew` and
 * `lorefountain.notifications.projectSummary` (both default on). The
 * decisions are pure and unit-tested in `upgrade/upgradeNotices.ts`; this
 * file is glue, verified manually in the F5 Extension Development Host.
 *
 * Gotcha: {@link captureInstallState} must run at the very start of
 * activation, before `getOrCreateDeviceId` writes the device id it checks.
 */

import * as vscode from 'vscode';
import { hasDeviceId } from '../licensing/licenseState';
import {
  decideProjectSummary,
  decideWhatsNew,
  projectSummaryCounts,
  projectSummaryMessage,
  type InstallState,
} from '../upgrade/upgradeNotices';
import type { IndexBuildSummary } from '../index/build';
import { FIX_SCRIPT_FORMATTING_COMMAND } from '../providers/scriptQuickFixes';
import { InFlightGuard, isActiveAnswer } from '../notifications/activeAnswer';

/** Global-state key for the version recorded on the last activation. */
const LAST_SEEN_VERSION_KEY = 'lorefountain.lastSeenVersion';
/** Stops a second index build of the same folder from stacking a duplicate summary. */
const summaryInFlight = new InFlightGuard();
/** Workspace-state key prefix for the version a folder's project summary was last answered under. */
const PROJECT_SUMMARY_KEY_PREFIX = 'lorefountain.projectSummary.shownVersion:';
/** The What's New help panel command. */
export const SHOW_WHATS_NEW_COMMAND = 'lorefountain.showWhatsNew';

/**
 * Read the install facts the what's-new decision needs. Call before anything
 * else in activation touches global state.
 *
 * @param context - The extension context.
 * @returns The running version, the last recorded version, and whether 1.0-era state existed.
 */
export function captureInstallState(context: vscode.ExtensionContext): InstallState {
  return {
    current: String(context.extension.packageJSON.version),
    lastSeen: context.globalState.get<string>(LAST_SEEN_VERSION_KEY),
    hadPriorInstall: hasDeviceId(context),
  };
}

/**
 * Open the What's New page by itself if this is a minor/major upgrade and the
 * setting allows it, then record the running version either way, so it opens
 * once per release.
 *
 * @param context - The extension context.
 * @param state - The facts from {@link captureInstallState}.
 * @returns Resolves once the version is recorded and the page is opened (or skipped).
 */
export async function maybeShowWhatsNew(context: vscode.ExtensionContext, state: InstallState): Promise<void> {
  const enabled = vscode.workspace.getConfiguration('lorefountain').get<boolean>('notifications.whatsNew', true);
  const decision = decideWhatsNew(state);
  await context.globalState.update(LAST_SEEN_VERSION_KEY, state.current);
  if (!enabled || !decision.show) return;

  await vscode.commands.executeCommand(SHOW_WHATS_NEW_COMMAND);
}

/**
 * Show the post-upgrade project summary for one workspace folder when it has
 * fixable script issues, until it is answered once per minor/major release.
 *
 * @param context - The extension context.
 * @param folder - The workspace folder that was just indexed.
 * @param summary - Its first full index build of this session.
 * @returns Resolves once the notification is shown (or wasn't due); it doesn't wait for a button click.
 */
export async function maybeShowProjectSummary(
  context: vscode.ExtensionContext,
  folder: vscode.WorkspaceFolder,
  summary: IndexBuildSummary,
): Promise<void> {
  const enabled = vscode.workspace.getConfiguration('lorefountain').get<boolean>('notifications.projectSummary', true);
  if (!enabled) return;

  const current = String(context.extension.packageJSON.version);
  const key = `${PROJECT_SUMMARY_KEY_PREFIX}${folder.uri.toString()}`;
  const counts = projectSummaryCounts(summary);
  if (!decideProjectSummary(current, context.workspaceState.get<string>(key), counts)) return;
  if (!summaryInFlight.tryEnter(key)) return;

  // Remembered for this version only when a button is clicked: "Not Now"
  // means "not until the next minor/major release". Closed or never seen
  // (timed out, Do Not Disturb) is not an answer, so it shows again next time.
  const fixAll = 'Fix All…';
  const showProblems = 'Show Problems';
  const notNow = 'Not Now';
  void Promise.resolve(vscode.window.showInformationMessage(projectSummaryMessage(folder.name, counts), fixAll, showProblems, notNow))
    .then(async (choice) => {
      if (isActiveAnswer(choice, [fixAll, showProblems, notNow])) await context.workspaceState.update(key, current);
      if (choice === fixAll) void vscode.commands.executeCommand(FIX_SCRIPT_FORMATTING_COMMAND);
      else if (choice === showProblems) void vscode.commands.executeCommand('workbench.actions.view.problems');
    })
    .finally(() => summaryInFlight.leave(key));
}
