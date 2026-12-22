/**
 * Unit tests for `notifications/activeAnswer.ts`: only a real button click
 * stops an automatic question from coming back, and one copy of each
 * question is on screen at a time.
 */

import { describe, expect, it } from 'vitest';
import { InFlightGuard, isActiveAnswer } from '../../src/notifications/activeAnswer';

describe('isActiveAnswer', () => {
  const answers = ['Yes, Share Usage Data', 'No, Thanks'] as const;

  it('counts a click on an answering button', () => {
    expect(isActiveAnswer('Yes, Share Usage Data', answers)).toBe(true);
    expect(isActiveAnswer('No, Thanks', answers)).toBe(true);
  });

  it('does not count a closed, timed-out or hidden notification', () => {
    expect(isActiveAnswer(undefined, answers)).toBe(false);
  });

  it('does not count a button that only shows more information', () => {
    expect(isActiveAnswer('Learn More', answers)).toBe(false);
  });

  it('counts nothing when no button answers', () => {
    expect(isActiveAnswer('Show Details', [])).toBe(false);
  });
});

describe('InFlightGuard', () => {
  it('lets the first caller in and turns a second away while it is open', () => {
    const guard = new InFlightGuard();
    expect(guard.tryEnter('folder-a')).toBe(true);
    expect(guard.tryEnter('folder-a')).toBe(false);
  });

  it('keeps folders independent', () => {
    const guard = new InFlightGuard();
    expect(guard.tryEnter('folder-a')).toBe(true);
    expect(guard.tryEnter('folder-b')).toBe(true);
  });

  it('lets a caller in again once the question is closed', () => {
    const guard = new InFlightGuard();
    guard.tryEnter('folder-a');
    guard.leave('folder-a');
    expect(guard.tryEnter('folder-a')).toBe(true);
  });

  it('ignores leaving a key that was never entered', () => {
    const guard = new InFlightGuard();
    expect(() => guard.leave('never')).not.toThrow();
    expect(guard.tryEnter('never')).toBe(true);
  });
});
