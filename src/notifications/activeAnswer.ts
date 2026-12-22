/**
 * The rule shared by LoreFountain's one-time notifications: only a real
 * answer stops a question from coming back (owner, 2026-12-10).
 *
 * A notification can vanish without being read: it times out into the bell,
 * Do Not Disturb hides it, or a stray click or the X closes it. VS Code
 * reports all of those as `undefined`. Treating that as "skip" or "no" lost a
 * question before the writer saw it, so each automatic notification remembers
 * itself only when one of its answering buttons was clicked, and otherwise
 * asks again the next time the project (or VS Code) opens.
 *
 * Exports {@link isActiveAnswer} and {@link InFlightGuard}. No `vscode`
 * dependency; unit-tested in `test/unit/activeAnswer.test.ts`.
 */

/**
 * Decide whether a notification's result is an answer that should be remembered.
 *
 * @param choice - The clicked button's label, or `undefined` when the notification was closed or never seen.
 * @param answers - The button labels that count as answers. A button that only shows more information (such as "Learn More") is left out, so it asks again.
 * @returns `true` when `choice` is one of `answers`.
 */
export function isActiveAnswer(choice: string | undefined, answers: readonly string[]): boolean {
  return choice !== undefined && answers.includes(choice);
}

/**
 * Keeps one notification per key on screen at a time.
 *
 * Notifications used to mark themselves as shown before showing, which also
 * stopped a second caller (the index build and Initialize Workspace run at
 * the same time) from showing a duplicate. Now they're marked only once
 * answered, so this guard does that job instead.
 */
export class InFlightGuard {
  private readonly open = new Set<string>();

  /**
   * Claim a key if no notification for it is open.
   *
   * @param key - Identifies the notification, usually per workspace folder.
   * @returns `true` if the caller may show it; `false` if one is already open.
   */
  public tryEnter(key: string): boolean {
    if (this.open.has(key)) return false;
    this.open.add(key);
    return true;
  }

  /**
   * Release a key claimed with {@link tryEnter}.
   *
   * @param key - The key to release.
   */
  public leave(key: string): void {
    this.open.delete(key);
  }
}
