/**
 * "LoreFountain: Open in Producer": starts the LoreFountain-Producer desktop
 * app with this project open. When the Producer isn't installed, it offers the
 * page to get it, or a way to point LoreFountain at a copy installed somewhere
 * else (saved in the `lorefountain.producer.path` setting).
 *
 * Exports {@link registerOpenInProducerCommand} and
 * {@link OPEN_IN_PRODUCER_COMMAND}. Where to look is pure and unit-tested
 * (`producer/producerApp.ts`); this file is `vscode` glue, verified manually.
 *
 * Gotchas:
 * - `lorefountain.producer.path` is a machine-scoped setting, so a project's
 *   own `.vscode/settings.json` can't name a program for this command to run.
 * - The Producer is started detached and left running when VS Code closes. A
 *   second start hands the folder to the window already open.
 */

import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { findProducer, PRODUCER_BUY_URL, producerCandidates } from '../producer/producerApp';
import { registerTrackedCommand } from '../telemetry/trackedCommands';

/** The command id. */
export const OPEN_IN_PRODUCER_COMMAND = 'lorefountain.openInProducer';

/** The setting holding the Producer's location when it isn't in the usual place. */
const PATH_SETTING = 'producer.path';

/**
 * Register the Open in Producer command.
 *
 * @param context - The extension context to register the disposable against.
 * @param outputChannel - Where unexpected failures are logged.
 */
export function registerOpenInProducerCommand(context: vscode.ExtensionContext, outputChannel: vscode.OutputChannel): void {
  context.subscriptions.push(registerTrackedCommand(context, OPEN_IN_PRODUCER_COMMAND, () => void runOpenInProducer(outputChannel)));
}

/**
 * The project to open: the folder of the active file if it's a LoreFountain
 * project, else the first open folder that is one.
 *
 * @returns The project folder, or `undefined` when none is open.
 */
function projectFolder(): string | undefined {
  const isProject = (folder: vscode.WorkspaceFolder): boolean => fs.existsSync(path.join(folder.uri.fsPath, 'lorefountain.config.json'));
  const active = vscode.window.activeTextEditor?.document.uri;
  const activeFolder = active ? vscode.workspace.getWorkspaceFolder(active) : undefined;
  if (activeFolder && isProject(activeFolder)) return activeFolder.uri.fsPath;
  return vscode.workspace.workspaceFolders?.find(isProject)?.uri.fsPath;
}

async function runOpenInProducer(outputChannel: vscode.OutputChannel): Promise<void> {
  try {
    const project = projectFolder();
    if (!project) {
      void vscode.window.showInformationMessage('LoreFountain: open a LoreFountain project folder first.');
      return;
    }
    const configured = vscode.workspace.getConfiguration('lorefountain').inspect<string>(PATH_SETTING)?.globalValue;
    const program = findProducer(producerCandidates(process.env, process.platform, configured), (file) => fs.existsSync(file));
    if (program) {
      launch(program, project);
      return;
    }
    await offerProducer(project);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    outputChannel.appendLine(`[${new Date().toISOString()}] Open in Producer failed: ${message}`);
    void vscode.window.showErrorMessage(`LoreFountain: couldn't start the Producer (${message}).`);
  }
}

/**
 * Start the Producer with the project open, detached from VS Code.
 *
 * @param program - The Producer's program file.
 * @param project - The project folder.
 */
function launch(program: string, project: string): void {
  // No shell: the path and folder are passed as arguments, never as a command line.
  const child = spawn(program, [project], { detached: true, stdio: 'ignore', windowsHide: false });
  child.on('error', (err) => void vscode.window.showErrorMessage(`LoreFountain: couldn't start the Producer (${err.message}).`));
  child.unref();
}

/**
 * The Producer isn't installed: offer the page to get it, or to find a copy
 * installed elsewhere.
 *
 * @param project - The project folder, opened if a copy is found.
 */
async function offerProducer(project: string): Promise<void> {
  const get = 'Get LoreFountain Producer';
  const find = 'I Have It: Find It…';
  const choice = await vscode.window.showInformationMessage(
    'LoreFountain Producer isn’t installed. It turns your scripts into narrated video, podcasts and audio drama.',
    get,
    find,
  );
  if (choice === get) {
    await vscode.env.openExternal(vscode.Uri.parse(PRODUCER_BUY_URL));
    return;
  }
  if (choice !== find) return;
  const picked = await vscode.window.showOpenDialog({
    title: 'Where is LoreFountain Producer?',
    canSelectMany: false,
    openLabel: 'Use This Producer',
    ...(process.platform === 'win32' ? { filters: { Programs: ['exe'] } } : {}),
  });
  const file = picked?.[0]?.fsPath;
  if (!file) return;
  await vscode.workspace.getConfiguration('lorefountain').update(PATH_SETTING, file, vscode.ConfigurationTarget.Global);
  launch(file, project);
}
