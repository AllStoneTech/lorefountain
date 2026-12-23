/**
 * Unit tests for `shots/applyShotPlan.ts`: writing an approved Producer shot
 * plan (Core ADR-0013) into a script, and skipping scenes it no longer fits.
 */

import { fingerprintText } from 'lorefountain-core/producer/fingerprint';
import { buildShotMap } from 'lorefountain-core/shots/shotMap';
import { sceneRanges, sceneSourceText, type ShotPlansFile } from 'lorefountain-core/producer/shotPlans';
import { describe, expect, it } from 'vitest';
import { planShotPlanApplication } from '../../src/shots/applyShotPlan';

const SCRIPT = [
  'Title: Signal',
  'Production Code: 1x01',
  '',
  'INT. HOLLOW HOUSE - NIGHT', // 3
  '',
  'Mara comes down the stairs.', // 5
  '',
  'A shape moves behind the shelves.', // 7
  '',
].join('\n');

/** A plan for scene 1 made from the script as it is. */
function plans(text: string): ShotPlansFile {
  const range = sceneRanges(buildShotMap(text, []).shots).get(1);
  if (!range) throw new Error('expected scene 1');
  return {
    schema_version: 1,
    episodes: {
      '1x01': {
        '1': {
          madeFrom: fingerprintText(sceneSourceText(text, range)),
          shots: [
            { tag: '1x01-01-01', startLine: 5, description: 'MEDIUM on Mara' },
            { tag: '1x01-01-02', startLine: 7, description: 'CLOSE on the shelves', pose: 'still', durationSeconds: 3 },
          ],
          approvedAt: '2026-12-22T10:00:00.000Z',
        },
      },
    },
  };
}

describe('planShotPlanApplication', () => {
  it('inserts each planned shot before the paragraph it starts at', () => {
    const result = planShotPlanApplication(SCRIPT, '1x01', plans(SCRIPT));
    expect(result.episode).toBe('1x01');
    expect(result.applied).toEqual([1]);
    expect(result.inserts).toEqual([
      { line: 5, text: 'SHOT: [1x01-01-01] MEDIUM on Mara\n\n' },
      { line: 7, text: 'SHOT: [1x01-01-02] CLOSE on the shelves\nPOSE: still\nDURATION: 3s\n\n' },
    ]);
  });

  it('skips a scene edited since the plan was approved', () => {
    const plan = plans(SCRIPT);
    const result = planShotPlanApplication(SCRIPT.replace('stairs.', 'stairs, slowly.'), '1x01', plan);
    expect(result.inserts).toEqual([]);
    expect(result.stale).toEqual([{ scene: 1, reason: 'changed' }]);
  });

  it('says when there is no plan for the script', () => {
    const result = planShotPlanApplication(SCRIPT.replace('1x01', '1x02'), '1x02', plans(SCRIPT));
    expect(result.noPlan).toBe(true);
    expect(result.inserts).toEqual([]);
  });
});
