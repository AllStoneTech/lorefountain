/**
 * "What kind of project is this?" (ADR-0051), `vscode` side: the
 * `lorefountain.setProjectType` command (titled "Update Project Type", also
 * in the World view's `...` menu), the one-time prompt for existing projects
 * after an update, and the prompt for a newly initialized project.
 *
 * The answer is recorded as `project_type` in `lorefountain.config.json`
 * through `writeLoreFountainConfig`, which leaves every other key as it was.
 * A skip must be chosen: the dropdown stays open when focus moves elsewhere,
 * and closing it with Escape is not remembered, so the question returns the
 * next time the project opens. Only a type or the explicit Skip entry stops
 * the automatic prompt. The decision rules are pure
 * and unit-tested in `config/projectTypePrompt.ts`; this file is glue,
 * verified manually in the F5 Extension Development Host.
 */

import * as vscode from 'vscode';
import { projectTypeFromConfig } from 'lorefountain-core/config/projectType';
import { readLoreFountainConfig, writeLoreFountainConfig } from '../config/configFile';
import { SKIP_CHOICE, decideProjectTypePrompt, projectTypePickItems, shouldRememberProjectTypeAnswer } from '../config/projectTypePrompt';
import { registerTrackedCommand } from '../telemetry/trackedCommands';
import { InFlightGuard } from '../notifications/activeAnswer';

/** The Update Project Type command id (kept as `setProjectType` so keybindings keep working). */
export const SET_PROJECT_TYPE_COMMAND = 'lorefountain.setProjectType';
/** Workspace-state key prefix recording that a folder answered (a type or an explicit skip). */
const ASKED_KEY_PREFIX = 'lorefountain.projectType.asked:';
/**
 * Folders whose dropdown is open right now. Initialize Workspace and the index
 * build can both ask at once; VS Code shows one Quick Pick at a time, so a
 * second would silently close the first.
 */
const openPrompts = new InFlightGuard();

/**
 * Register `lorefountain.setProjectType`.
 *
 * @param context - The extension context to register the disposable against.
 * @param pickFolder - Resolves which workspace folder to act on (asks when there are several).
 */
export function registerSetProjectTypeCommand(
  context: vscode.ExtensionContext,
  pickFolder: () => Promise<vscode.WorkspaceFolder | undefined>,
): void {
  context.subscriptions.push(
    registerTrackedCommand(context, SET_PROJECT_TYPE_COMMAND, async () => {
      const folder = await pickFolder();
      if (folder) await askProjectType(context, folder);
    }),
  );
}

/**
 * Ask after a project's index build when it has a config file but no
 * `project_type` and has never answered. The prompt for projects
 * that existed before project types.
 *
 * @param context - The extension context.
 * @param folder - The workspace folder that was just indexed.
 * @returns Resolves once the prompt was answered or skipped (or wasn't needed).
 */
export async function maybePromptProjectType(context: vscode.ExtensionContext, folder: vscode.WorkspaceFolder): Promise<void> {
  const enabled = vscode.workspace.getConfiguration('lorefountain').get<boolean>('notifications.projectType', true);
  const read = await readLoreFountainConfig(folder.uri.fsPath);
  // A config with a syntax error can't be safely rewritten, so don't ask.
  if (!read.ok) return;

  const shouldAsk = decideProjectTypePrompt({
    hasConfigFile: read.found,
    projectType: projectTypeFromConfig(read.config).projectType,
    alreadyAsked: context.workspaceState.get<boolean>(askedKey(folder)) === true,
    enabled,
  });
  if (shouldAsk) await askProjectType(context, folder);
}

/**
 * Show the project-type dropdown for a folder and record the answer.
 *
 * Used by the command, the update prompt, and Initialize Workspace. The
 * dropdown ignores focus moving elsewhere, so a stray click can't close it.
 * The folder is marked as answered only for a type or the explicit Skip entry;
 * Escape leaves it unanswered so the automatic prompt asks again next time.
 *
 * @param context - The extension context.
 * @param folder - The workspace folder to record the type for.
 * @returns The chosen type's id, or `undefined` if the user skipped, closed the dropdown, or it was already open.
 */
export async function askProjectType(context: vscode.ExtensionContext, folder: vscode.WorkspaceFolder): Promise<string | undefined> {
  const key = askedKey(folder);
  if (!openPrompts.tryEnter(key)) return undefined;
  try {
    return await showProjectTypePrompt(context, folder);
  } finally {
    openPrompts.leave(key);
  }
}

/**
 * Show the dropdown and record the answer: the body of {@link askProjectType}.
 *
 * @param context - The extension context.
 * @param folder - The workspace folder to record the type for.
 * @returns The chosen type's id, or `undefined` if the user skipped or closed the dropdown.
 */
async function showProjectTypePrompt(context: vscode.ExtensionContext, folder: vscode.WorkspaceFolder): Promise<string | undefined> {
  const read = await readLoreFountainConfig(folder.uri.fsPath);
  if (!read.ok) {
    void vscode.window.showErrorMessage(
      `LoreFountain: can't set the project type because lorefountain.config.json has a problem (${read.message}). Fix it and try again.`,
    );
    return undefined;
  }

  const items = projectTypePickItems(projectTypeFromConfig(read.config).projectType);
  const picked = await vscode.window.showQuickPick(
    items.map((item) => ({ label: item.label, description: item.description, detail: item.detail || undefined, value: item.value })),
    {
      title: `What kind of project is "${folder.name}"?`,
      placeHolder: 'Pick the closest match. This only records and recommends; nothing about your files changes.',
      matchOnDescription: true,
      matchOnDetail: true,
      ignoreFocusOut: true,
    },
  );

  if (shouldRememberProjectTypeAnswer(picked?.value)) await context.workspaceState.update(askedKey(folder), true);
  if (!picked || picked.value === SKIP_CHOICE) return undefined;

  try {
    await writeLoreFountainConfig(folder.uri.fsPath, { project_type: picked.value });
  } catch (err) {
    void vscode.window.showErrorMessage(`LoreFountain: couldn't save the project type — ${err instanceof Error ? err.message : String(err)}`);
    return undefined;
  }
  void vscode.window.showInformationMessage(`LoreFountain: "${folder.name}" is now recorded as "${picked.label}".`);
  return picked.value;
}

function askedKey(folder: vscode.WorkspaceFolder): string {
  return `${ASKED_KEY_PREFIX}${folder.uri.toString()}`;
}
