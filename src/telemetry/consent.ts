/**
 * One-time telemetry consent prompt. Asked on each activation until the user
 * answers "Yes, Share Usage Data" or "No, Thanks". Closing the notification,
 * never seeing it (it timed out or Do Not Disturb hid it), or clicking "Learn
 * More" is not an answer, so it asks again next time; telemetry stays off
 * until a real "Yes" (`notifications/activeAnswer.ts`).
 *
 * `vscode`-facing glue; not covered by the vitest unit suite — verify
 * manually via the F5 Extension Development Host, same posture as
 * `commands/licensing.ts`.
 */

import * as vscode from 'vscode';
import { isActiveAnswer } from '../notifications/activeAnswer';
import { hasPromptedForTelemetry, setPromptedForTelemetry } from './telemetryState';

/** True while the prompt is on screen, so a second activation path can't show it twice. */
let promptOpen = false;

/** Anchor into README.md's telemetry section, opened by the prompt's "Learn More" button. */
const LEARN_MORE_URL = 'https://github.com/AllStoneTech/lorefountain#telemetry--feedback';

/**
 * Show the consent prompt, if it hasn't been answered yet (by a button, or
 * by setting `lorefountain.telemetry.enabled` in user settings). Never shown at all if VS Code's own global telemetry
 * switch is off — no point asking a question whose "yes" couldn't take
 * effect anyway.
 *
 * @param context - The extension context.
 * @returns Resolves once the prompt was answered, closed, or wasn't due.
 */
export async function maybeShowTelemetryConsentPrompt(context: vscode.ExtensionContext): Promise<void> {
  if (!vscode.env.isTelemetryEnabled) return;
  if (hasPromptedForTelemetry(context) || promptOpen) return;
  // Setting it by hand (or running Disable Telemetry) is an answer too: don't ask over it.
  const inspected = vscode.workspace.getConfiguration('lorefountain').inspect<boolean>('telemetry.enabled');
  if (inspected?.globalValue !== undefined) return;
  promptOpen = true;
  try {
    await askForTelemetryConsent(context);
  } finally {
    promptOpen = false;
  }
}

/**
 * Show the consent notification and record a real answer.
 *
 * @param context - The extension context.
 * @returns Resolves once the notification was answered or closed.
 */
async function askForTelemetryConsent(context: vscode.ExtensionContext): Promise<void> {
  const yes = 'Yes, Share Usage Data';
  const no = 'No, Thanks';
  const learnMore = 'Learn More';
  const choice = await vscode.window.showInformationMessage(
    'LoreFountain: share anonymous feature-usage data to help prioritize development? ' +
      'No file names, entity names, or story content are ever included — only which features you use.',
    yes,
    learnMore,
    no,
  );

  if (isActiveAnswer(choice, [yes, no])) await setPromptedForTelemetry(context, true);

  if (choice === yes) {
    await vscode.workspace
      .getConfiguration('lorefountain')
      .update('telemetry.enabled', true, vscode.ConfigurationTarget.Global);
  } else if (choice === learnMore) {
    // A click-through isn't an answer, so nothing was recorded: it asks again next activation.
    await vscode.env.openExternal(vscode.Uri.parse(LEARN_MORE_URL));
  }
  // "No, Thanks": recorded above; telemetry stays disabled (the setting's default).
  // Closed or never seen: nothing recorded, telemetry stays disabled, and it asks again next activation.
}
