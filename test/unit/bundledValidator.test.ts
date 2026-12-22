/**
 * Tests the built `resources/agents/validate.js` itself, since that
 * bundle is what users' projects run: it carries its own copy of the parser,
 * so a parser fix isn't in it until it is rebuilt.
 *
 * Gotchas:
 * - The bundle is built, not committed, from the installed lorefountain-core.
 *   The test is skipped until it has been built from a release newer than
 *   0.5.1, the last one without the fix.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const VALIDATOR = join(__dirname, '..', '..', 'resources', 'agents', 'validate.js');

/** Whether the installed Core is a release after 0.5.1. */
function coreHasFix(): boolean {
  const manifest = JSON.parse(readFileSync(join(__dirname, '..', '..', 'node_modules', 'lorefountain-core', 'package.json'), 'utf8')) as { version: string };
  const [major, minor, patch] = manifest.version.split('.').map(Number);
  return major > 0 || minor > 5 || patch > 1;
}

describe.skipIf(!existsSync(VALIDATOR) || !coreHasFix())('the bundled validate.js', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'lorefountain-validate-'));
    mkdirSync(join(root, 'scripts'), { recursive: true });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('records every one of consecutive centered lines in the shot map', () => {
    writeFileSync(join(root, 'scripts', 'one.fountain'), 'INT. A - DAY\n\nSHOT: [card] CARD\n\n> FIRST LINE <\n> SECOND LINE <\n');
    execFileSync(process.execPath, [VALIDATOR, root], { encoding: 'utf8' });
    const sidecar = JSON.parse(readFileSync(join(root, 'scripts', 'one.shots.json'), 'utf8')) as { shots: { onScreen: { text: string }[] }[] };
    expect(sidecar.shots[0].onScreen.map((item) => item.text)).toEqual(['FIRST LINE', 'SECOND LINE']);
  });
});
