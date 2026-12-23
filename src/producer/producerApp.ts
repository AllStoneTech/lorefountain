/**
 * Where LoreFountain-Producer's desktop app is installed, for the "Open in
 * Producer" command (`commands/openInProducer.ts`). Pure: the caller passes
 * the environment, platform and a file-exists check, so it is unit-tested
 * without VS Code or a real install.
 *
 * Exports {@link producerCandidates}, {@link findProducer} and
 * {@link PRODUCER_BUY_URL}.
 *
 * Gotchas:
 * - The Windows path matches the Producer's own installer
 *   (`LoreFountain-Producer/scripts/package-desktop.mjs`): a per-user install
 *   in `%LOCALAPPDATA%\Programs\lorefountain-producer\`, named after the
 *   Producer's package. Change both together.
 * - LoreFountain itself has no AI features: this only starts another program
 *   the writer installed, with the project folder as its argument.
 */

import * as path from 'node:path';

/** Where a writer without the Producer is sent to get it. */
export const PRODUCER_BUY_URL = 'https://www.allstonetech.com/lorefountain/producer?source=lorefountain-open';

/** The program's file name on Windows and Linux, and the app bundle's name on macOS. */
const PRODUCT_NAME = 'LoreFountain Producer';

/**
 * The places the Producer may be installed, most likely first.
 *
 * @param env - The process environment (for `LOCALAPPDATA`, `ProgramFiles` and `HOME`).
 * @param platform - `process.platform`.
 * @param configured - The `lorefountain.producer.path` setting, if the writer set one; it comes first.
 * @returns Absolute paths to the program, in the order to try them.
 */
export function producerCandidates(env: NodeJS.ProcessEnv, platform: NodeJS.Platform, configured?: string): string[] {
  const candidates: string[] = [];
  if (configured?.trim()) candidates.push(configured.trim());
  // path.win32/posix so the result is the same whichever system runs the tests.
  if (platform === 'win32') {
    if (env.LOCALAPPDATA) candidates.push(path.win32.join(env.LOCALAPPDATA, 'Programs', 'lorefountain-producer', `${PRODUCT_NAME}.exe`));
    if (env.ProgramFiles) candidates.push(path.win32.join(env.ProgramFiles, PRODUCT_NAME, `${PRODUCT_NAME}.exe`));
  } else if (platform === 'darwin') {
    const inside = path.posix.join(`${PRODUCT_NAME}.app`, 'Contents', 'MacOS', PRODUCT_NAME);
    candidates.push(path.posix.join('/Applications', inside));
    if (env.HOME) candidates.push(path.posix.join(env.HOME, 'Applications', inside));
  }
  return candidates;
}

/**
 * The first candidate that exists.
 *
 * @param candidates - From {@link producerCandidates}.
 * @param exists - Whether a file exists (`fs.existsSync`, or a fake in tests).
 * @returns The program to start, or `undefined` when the Producer isn't installed.
 */
export function findProducer(candidates: readonly string[], exists: (file: string) => boolean): string | undefined {
  return candidates.find((candidate) => exists(candidate));
}
