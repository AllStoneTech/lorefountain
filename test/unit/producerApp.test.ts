/**
 * Tests for where "Open in Producer" looks for the Producer's desktop app.
 */
import { describe, expect, it } from 'vitest';
import { findProducer, PRODUCER_BUY_URL, producerCandidates } from '../../src/producer/producerApp';

describe('producerCandidates', () => {
  it('looks in the Producer installer’s per-user folder on Windows, then Program Files', () => {
    const env = { LOCALAPPDATA: 'C:\\Users\\ada\\AppData\\Local', ProgramFiles: 'C:\\Program Files' };
    expect(producerCandidates(env, 'win32')).toEqual([
      'C:\\Users\\ada\\AppData\\Local\\Programs\\lorefountain-producer\\LoreFountain Producer.exe',
      'C:\\Program Files\\LoreFountain Producer\\LoreFountain Producer.exe',
    ]);
  });

  it('puts the writer’s own setting first, trimmed', () => {
    const found = producerCandidates({ LOCALAPPDATA: 'C:\\L' }, 'win32', '  D:\\Apps\\Producer.exe ');
    expect(found[0]).toBe('D:\\Apps\\Producer.exe');
    expect(found).toHaveLength(2);
  });

  it('ignores a blank setting', () => {
    expect(producerCandidates({}, 'win32', '   ')).toEqual([]);
  });

  it('looks in both Applications folders on macOS', () => {
    expect(producerCandidates({ HOME: '/Users/ada' }, 'darwin')).toEqual([
      '/Applications/LoreFountain Producer.app/Contents/MacOS/LoreFountain Producer',
      '/Users/ada/Applications/LoreFountain Producer.app/Contents/MacOS/LoreFountain Producer',
    ]);
  });

  it('has no usual place on Linux, so only the setting is tried', () => {
    expect(producerCandidates({ HOME: '/home/ada' }, 'linux')).toEqual([]);
    expect(producerCandidates({}, 'linux', '/opt/producer.AppImage')).toEqual(['/opt/producer.AppImage']);
  });
});

describe('findProducer', () => {
  it('returns the first candidate that exists', () => {
    expect(findProducer(['a', 'b', 'c'], (file) => file !== 'a')).toBe('b');
  });

  it('returns undefined when the Producer isn’t installed', () => {
    expect(findProducer(['a', 'b'], () => false)).toBeUndefined();
  });

  it('sends a writer without the Producer to the AllStoneTech page over HTTPS', () => {
    expect(new URL(PRODUCER_BUY_URL).protocol).toBe('https:');
  });
});
