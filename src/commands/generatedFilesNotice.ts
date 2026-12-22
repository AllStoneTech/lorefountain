/**
 * The one-time "generated files" offer (ADR-0053), `vscode` side. Shown
 * after a project's index build (an existing project after an update) or when
 * Initialize Workspace creates it, until the writer answers: "Add to
 * .gitignore" or "Don't Show Again". Closing it, missing it, or clicking "Show
 * Details" is not an answer, so it comes back the next time the project opens
 * (`notifications/activeAnswer.ts`). Tells the writer which
 * files LoreFountain regenerates, and, only if a `.gitignore` already exists,
 * offers to append them to it.
 *
 * LoreFountain never runs source-control commands. The only possible write is
 * appending text to an existing `.gitignore`, on a click. The decision rules
 * and text edit are pure and unit-tested in `config/generatedFilesNotice.ts`;
 * this file is glue, verified manually in the Extension Development Host.
 */

import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { readLoreFountainConfig } from '../config/configFile';
import { appendMissingPatterns, decideGeneratedFilesNotice } from '../config/generatedFilesNotice';
import { InFlightGuard } from '../notifications/activeAnswer';

/** Workspace-state key prefix recording that a folder answered this offer. */
const OFFERED_KEY_PREFIX = 'lorefountain.generatedFiles.offered:';
/** Stops the index build and Initialize Workspace from showing it twice at once. */
const inFlight = new InFlightGuard();

/**
 * Make the offer for a project if it is due.
 *
 * The folder is marked as answered only when the writer clicks "Add to
 * .gitignore" (and the write succeeds) or "Don't Show Again". A concurrent
 * call for the same folder while the offer is open does nothing.
 *
 * @param context - The extension context, for the per-project flag and the README location.
 * @param folder - The workspace folder to consider.
 * @returns Resolves once the offer was answered, closed, or wasn't due.
 */
export async function maybeOfferGeneratedFilesNotice(context: vscode.ExtensionContext, folder: vscode.WorkspaceFolder): Promise<void> {
  const key = `${OFFERED_KEY_PREFIX}${folder.uri.toString()}`;
  if (!inFlight.tryEnter(key)) return;
  try {
    await offerGeneratedFilesNotice(context, folder, key);
  } finally {
    inFlight.leave(key);
  }
}

/**
 * The body of {@link maybeOfferGeneratedFilesNotice}, run while the folder's guard is held.
 *
 * @param context - The extension context.
 * @param folder - The workspace folder to consider.
 * @param key - The folder's workspace-state key.
 * @returns Resolves once the offer was answered, closed, or wasn't due.
 */
async function offerGeneratedFilesNotice(context: vscode.ExtensionContext, folder: vscode.WorkspaceFolder, key: string): Promise<void> {
  const enabled = vscode.workspace.getConfiguration('lorefountain').get<boolean>('notifications.generatedFiles', true);
  const read = await readLoreFountainConfig(folder.uri.fsPath);
  const gitignorePath = path.join(folder.uri.fsPath, '.gitignore');
  const gitignoreText = await readTextIfExists(gitignorePath);

  const notice = decideGeneratedFilesNotice(
    { enabled, hasConfigFile: read.ok && read.found, alreadyOffered: context.workspaceState.get<boolean>(key) === true },
    gitignoreText,
  );
  if (!notice) return;

  const append = 'Add to .gitignore';
  const learnMore = 'Show Details';
  const dontShowAgain = "Don't Show Again";
  const buttons = notice.canAppend ? [append, learnMore, dontShowAgain] : [learnMore, dontShowAgain];
  const choice = await vscode.window.showInformationMessage(
    `LoreFountain: in "${folder.name}", the *.shots.json, *.cues.json and *.pages.json files and the .lorefountain folder are rebuilt from your scripts, ` +
      "so they don't need to be kept in version control or backups. LoreFountain never changes your source control.",
    ...buttons,
  );

  // "Show Details" only opens the README, so it is not an answer: the offer comes back.
  if (choice === learnMore) {
    await openRootReadme(folder);
  } else if (choice === dontShowAgain) {
    await context.workspaceState.update(key, true);
  } else if (choice === append && gitignoreText !== undefined) {
    try {
      await fsp.writeFile(gitignorePath, appendMissingPatterns(gitignoreText), 'utf8');
      // Remembered only once the write succeeded, so a failure is offered again.
      await context.workspaceState.update(key, true);
      void vscode.window.showInformationMessage(
        'LoreFountain: added the generated-file patterns to .gitignore. Files your source control already tracks stay tracked until you remove them from it yourself.',
      );
    } catch (err) {
      void vscode.window.showErrorMessage(`LoreFountain: couldn't update .gitignore — ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

async function readTextIfExists(filePath: string): Promise<string | undefined> {
  try {
    return await fsp.readFile(filePath, 'utf8');
  } catch {
    return undefined;
  }
}

async function openRootReadme(folder: vscode.WorkspaceFolder): Promise<void> {
  const readme = vscode.Uri.joinPath(folder.uri, 'README.md');
  try {
    await vscode.commands.executeCommand('vscode.open', readme);
  } catch {
    void vscode.window.showInformationMessage('LoreFountain: this project has no README.md. "Check for LoreFountain File Updates" can create it.');
  }
}
