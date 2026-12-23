/**
 * Unit tests for buildIndexFromDisk / reindexFile / removeFileFromIndex.
 * Uses real temp directories so the recursive walk, exclusion rules, and
 * malformed-file handling are exercised against the actual filesystem.
 */

import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { resolveComicSettings } from 'lorefountain-core/comics/limits';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { buildIndexFromDisk, reindexFile, removeFileFromIndex } from '../../src/index/build';
import { createSqlJsIndexStore } from '../../src/index/sqlJsStore';
import type { IndexStore } from '../../src/index/store';

async function writeFile(root: string, relativePath: string, content: string): Promise<string> {
  const full = path.join(root, relativePath);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, content, 'utf8');
  return full;
}

const characterMd = (name: string, extra = '') =>
  ['---', `name: ${name}`, 'type: character', extra, '---', '', 'Body.'].filter(Boolean).join('\n');

describe('buildIndexFromDisk', () => {
  let tmpRoot: string;
  let store: IndexStore;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'lorefountain-build-test-'));
    store = await createSqlJsIndexStore();
  });

  afterEach(async () => {
    store.dispose();
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it('indexes entity files found directly under world/', async () => {
    await writeFile(tmpRoot, 'world/sango.md', characterMd('Sango'));
    await writeFile(tmpRoot, 'world/esu.md', characterMd('Esu'));

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.entityCount).toBe(2);
    expect(summary.malformed).toEqual([]);
    expect(store.listEntities().map((e) => e.id).sort()).toEqual(['esu', 'sango']);
  });

  it('indexes entity files nested in user-created subfolders under world/', async () => {
    await writeFile(tmpRoot, 'world/characters/sango.md', characterMd('Sango'));

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.entityCount).toBe(1);
    expect(store.getEntityById('sango')).toBeDefined();
  });

  it('excludes glossary/, timeline/, and notes/ from the entity walk', async () => {
    await writeFile(tmpRoot, 'world/sango.md', characterMd('Sango'));
    await writeFile(tmpRoot, 'world/glossary/ase.md', ['---', 'term: Ase', '---', ''].join('\n'));
    await writeFile(tmpRoot, 'world/timeline/founding.md', ['---', 'name: Founding', '---', ''].join('\n'));
    await writeFile(tmpRoot, 'world/notes/idea.md', 'a stray idea, no frontmatter');

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.entityCount).toBe(1);
    expect(store.listEntities().map((e) => e.id)).toEqual(['sango']);
  });

  it('indexes Timeline event files separately, under world/timeline', async () => {
    await writeFile(
      tmpRoot,
      'world/timeline/founding.md',
      ['---', 'name: The Founding', 'chronological_order: 1', '---', ''].join('\n'),
    );

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.eventCount).toBe(1);
    expect(store.getEventById('founding')?.name).toBe('The Founding');
  });

  it('excludes README.md (any case) from both the entity and glossary walks', async () => {
    await writeFile(tmpRoot, 'world/sango.md', characterMd('Sango'));
    await writeFile(tmpRoot, 'world/README.md', '# world/\n\nHuman-facing docs, not an entity.\n');
    await writeFile(tmpRoot, 'world/glossary/Readme.md', '# glossary/\n\nHuman-facing docs, not a glossary term.\n');

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.entityCount).toBe(1);
    expect(summary.glossaryCount).toBe(0);
    expect(summary.malformed).toEqual([]);
  });

  it('excludes the legacy world/OVERVIEW.md (any case) and world/overview.lf.md from the entity walk', async () => {
    await writeFile(tmpRoot, 'world/sango.md', characterMd('Sango'));
    await writeFile(tmpRoot, 'world/OVERVIEW.md', '# Story Overview\n\n## Premise\n\nFreeform, no frontmatter.\n');
    await writeFile(tmpRoot, 'world/overview.lf.md', '# Story Overview\n\nNew name.\n');

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.entityCount).toBe(1);
    expect(summary.malformed).toEqual([]);
  });

  it('indexes glossary files separately', async () => {
    await writeFile(tmpRoot, 'world/glossary/ase.md', ['---', 'term: Ase', 'gloss: Life force', '---', ''].join('\n'));

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.glossaryCount).toBe(1);
    expect(store.getGlossaryTermById('ase')?.term).toBe('Ase');
  });

  it('collects malformed files instead of throwing (Spec §23)', async () => {
    await writeFile(tmpRoot, 'world/good.md', characterMd('Good'));
    await writeFile(tmpRoot, 'world/bad-yaml.md', ['---', 'name: "unterminated', 'type: character', '---', ''].join('\n'));
    await writeFile(tmpRoot, 'world/bad-schema.md', ['---', 'type: character', '---', ''].join('\n')); // missing name

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.entityCount).toBe(1);
    expect(summary.malformed).toHaveLength(2);
    expect(summary.malformed.map((m) => m.reason).sort()).toEqual(['invalid-schema', 'malformed-yaml']);
  });

  it('collects misplaced-field warnings without failing the build', async () => {
    await writeFile(
      tmpRoot,
      'world/the-ark.md',
      ['---', 'name: The Ark', 'type: location', 'sound_motif: low thrum', '---', ''].join('\n'),
    );

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.entityCount).toBe(1);
    expect(summary.warnings).toHaveLength(1);
    expect(summary.warnings[0].warnings[0]).toMatchObject({ code: 'misplaced-field', path: 'sound_motif' });
  });

  it('returns empty results for a workspace with no world/ folder yet', async () => {
    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });
    expect(summary).toEqual({
      entityCount: 0,
      glossaryCount: 0,
      scriptCount: 0,
      eventCount: 0,
      malformed: [],
      warnings: [],
      danglingRelations: [],
      danglingEpisodes: [],
      duplicateScriptOrders: [],
      duplicateProductionCodes: [],
      danglingAssetManifestEntries: [],
      notes: [],
      shotManifestIssues: [],
      versionStartIssues: [],
      shotStats: { shots: 0, untagged: 0 },
      pageStats: { scripts: 0, pages: 0, panels: 0, words: 0 },
    });
  });

  it('populates mentions across files in one full build, resolvable via backlinks', async () => {
    await writeFile(
      tmpRoot,
      'world/sango.md',
      ['---', 'name: Sango', 'type: character', '---', '', 'God of thunder.'].join('\n'),
    );
    await writeFile(
      tmpRoot,
      'world/esu.md',
      ['---', 'name: Esu', 'type: character', '---', '', 'Esu once argued with Sango at the crossroads.'].join('\n'),
    );

    await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    const backlinks = store.getBacklinks({ id: 'sango', kind: 'entity' });
    expect(backlinks).toEqual([{ id: 'esu', kind: 'entity', name: 'Esu', filePath: expect.stringContaining('esu.md') }]);
  });

  it('detects a dangling relation target and reports it in the summary', async () => {
    await writeFile(
      tmpRoot,
      'world/esu.md',
      [
        '---',
        'name: Esu',
        'type: character',
        'relations:',
        '  - target: nonexistent-entity',
        '    relation_type: enemy',
        '---',
        '',
        'Body.',
      ].join('\n'),
    );

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.danglingRelations).toHaveLength(1);
    expect(summary.danglingRelations[0]).toMatchObject({
      target: 'nonexistent-entity',
      relationType: 'enemy',
    });
  });

  it('warns when a LOOK: label is not one of the character\'s looks in characters.json (full build only)', async () => {
    await writeFile(tmpRoot, 'world/mara.md', characterMd('Mara'));
    const scriptPath = await writeFile(
      tmpRoot,
      'scripts/1x01.fountain',
      'Title: S\nProduction Code: 1x01\n\nINT. A - DAY\n\nSHOT: [a] WIDE\n\nLOOK: Mara tuxedo\n\nLOOK: Mara rain coat\n',
    );
    const folders = {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    };
    const characters = { mara: { versions: [{ version: 1, file: 'm.png' }], looks: [{ label: 'rain coat', file: 'r.png' }] } };

    const summary = await buildIndexFromDisk(store, folders, { characters });

    const warnings = summary.warnings.find((entry) => entry.filePath === scriptPath)?.warnings ?? [];
    expect(warnings.map((warning) => ('code' in warning ? warning.code : undefined))).toContain('unknown-look');
    expect(warnings.filter((warning) => 'code' in warning && warning.code === 'unknown-look')).toHaveLength(1);
  });

  it('warns about a VERSION: number the character lacks, and a version start no script has (full build only)', async () => {
    await writeFile(tmpRoot, 'world/mara.md', characterMd('Mara'));
    const scriptPath = await writeFile(
      tmpRoot,
      'scripts/1x01.fountain',
      'Title: S\nProduction Code: 1x01\n\nINT. A - DAY\n\nSHOT: [a] WIDE\n\nVERSION: Mara 1\n\nVERSION: Mara 3\n',
    );
    const folders = {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    };
    const characters = { mara: { versions: [{ version: 1, file: 'm.png' }, { version: 2, file: 'm2.png', from: '9x09' }] } };

    const summary = await buildIndexFromDisk(store, folders, { characters });

    const warnings = summary.warnings.find((entry) => entry.filePath === scriptPath)?.warnings ?? [];
    expect(warnings.filter((warning) => 'code' in warning && warning.code === 'unknown-version')).toHaveLength(1);
    expect(summary.versionStartIssues.map((issue) => [issue.code, issue.key])).toEqual([['version-start-unknown-script', 'mara']]);
  });

  it('does not report a relation whose target resolves to a known entity', async () => {
    await writeFile(tmpRoot, 'world/sango.md', ['---', 'name: Sango', 'type: character', '---', ''].join('\n'));
    await writeFile(
      tmpRoot,
      'world/esu.md',
      [
        '---',
        'name: Esu',
        'type: character',
        'relations:',
        '  - target: sango',
        '    relation_type: ally',
        '---',
        '',
      ].join('\n'),
    );

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.danglingRelations).toEqual([]);
  });

  it('detects a dangling arc episode code and reports it in the summary', async () => {
    await writeFile(
      tmpRoot,
      'scripts/Season 01/1x03-reveal/1x03-reveal.fountain',
      ['Title: Reveal', 'Production Code: 1x03', ''].join('\n'),
    );
    await writeFile(
      tmpRoot,
      'world/imperium-in-imperio.md',
      ['---', 'name: Imperium in Imperio', 'type: arc', 'episodes: ["1x03", "1x99"]', '---', ''].join('\n'),
    );

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.danglingEpisodes).toHaveLength(1);
    expect(summary.danglingEpisodes[0]).toMatchObject({ code: '1x99' });
  });

  it('does not report an arc episode code that resolves to a known script', async () => {
    await writeFile(tmpRoot, 'scripts/1x03.fountain', ['Title: Reveal', 'Production Code: 1x03', ''].join('\n'));
    await writeFile(
      tmpRoot,
      'world/imperium-in-imperio.md',
      ['---', 'name: Imperium in Imperio', 'type: arc', 'episodes: ["1x03"]', '---', ''].join('\n'),
    );

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.danglingEpisodes).toEqual([]);
  });

  it('indexes .fountain scripts as mention sources, resolvable via backlinks', async () => {
    await writeFile(tmpRoot, 'world/sango.md', characterMd('Sango'));
    await writeFile(
      tmpRoot,
      'scripts/1x01.fountain',
      ['INT. THE ARK - NIGHT', '', 'SANGO', 'I am here.'].join('\n'),
    );

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.scriptCount).toBe(1);
    const backlinks = store.getBacklinks({ id: 'sango', kind: 'entity' });
    expect(backlinks).toEqual([
      { id: '1x01', kind: 'script', name: '1x01.fountain', filePath: expect.stringContaining('1x01.fountain') },
    ]);
  });

  it('parses a script\'s title page and stores it as a queryable ScriptRecord', async () => {
    await writeFile(
      tmpRoot,
      'scripts/Season 01/1x01-pilot/1x01-pilot.fountain',
      ['Title: Pilot', 'Order: 1', 'Production Code: 1x01', '', 'INT. THE ARK - NIGHT'].join('\n'),
    );

    await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(store.listScripts()).toEqual([
      {
        id: '1x01-pilot',
        filePath: expect.stringContaining('1x01-pilot.fountain'),
        title: 'Pilot',
        order: 1,
        productionCode: '1x01',
      },
    ]);
  });

  it('reports an invalid Order/Production Code as a warning, without failing the build', async () => {
    await writeFile(
      tmpRoot,
      'scripts/bad.fountain',
      ['Title: Bad', 'Order: not-a-number', 'Production Code: nope', '', 'INT. X - DAY'].join('\n'),
    );

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.scriptCount).toBe(1);
    expect(summary.warnings).toHaveLength(1);
    expect(summary.warnings[0].warnings.map((w) => w.code).sort()).toEqual(['invalid-order', 'invalid-production-code']);
  });

  it('flags two ungrouped scripts (no season folder at all) sharing an Order', async () => {
    await writeFile(tmpRoot, 'scripts/1x01.fountain', ['Title: Pilot', 'Order: 1', ''].join('\n'));
    await writeFile(tmpRoot, 'scripts/1x02.fountain', ['Title: Second', 'Order: 1', ''].join('\n'));

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.duplicateScriptOrders).toEqual([{ group: '', order: 1, filePaths: expect.arrayContaining([expect.stringContaining('1x01.fountain'), expect.stringContaining('1x02.fountain')]) }]);
  });

  it('flags two scripts in the same season sharing an Order, but not scripts in different seasons', async () => {
    await writeFile(tmpRoot, 'scripts/Season 01/1x01-pilot/1x01-pilot.fountain', ['Title: Pilot', 'Order: 1', ''].join('\n'));
    await writeFile(tmpRoot, 'scripts/Season 01/1x02-second/1x02-second.fountain', ['Title: Second', 'Order: 1', ''].join('\n'));
    await writeFile(tmpRoot, 'scripts/Season 02/2x01-premiere/2x01-premiere.fountain', ['Title: Premiere', 'Order: 1', ''].join('\n'));

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.duplicateScriptOrders).toHaveLength(1);
    expect(summary.duplicateScriptOrders[0].group).toBe('Season 01');
    expect(summary.duplicateScriptOrders[0].order).toBe(1);
    expect(summary.duplicateScriptOrders[0].filePaths).toHaveLength(2);
  });

  it('flags two scripts anywhere sharing a Production Code as an error-level collision', async () => {
    await writeFile(tmpRoot, 'scripts/Season 01/1x01-pilot/1x01-pilot.fountain', ['Title: Pilot', 'Production Code: 1x01', ''].join('\n'));
    await writeFile(tmpRoot, 'scripts/Season 02/2x01-premiere/2x01-premiere.fountain', ['Title: Premiere', 'Production Code: 1x01', ''].join('\n'));

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.duplicateProductionCodes).toEqual([
      { productionCode: '1x01', filePaths: expect.arrayContaining([expect.stringContaining('1x01-pilot.fountain'), expect.stringContaining('2x01-premiere.fountain')]) },
    ]);
  });

  it('warns when a tagged cue has no matching entry in the passed-in audio manifest', async () => {
    await writeFile(tmpRoot, 'scripts/1x01.fountain', ['Title: Pilot', '', 'SFX: [kola-nuts-clatter] kola nuts clatter'].join('\n'));

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.warnings).toHaveLength(1);
    expect(summary.warnings[0].warnings).toEqual([
      {
        code: 'unmapped-cue-tag',
        line: 2,
        path: expect.stringContaining('cues['),
        message: expect.stringContaining('kola-nuts-clatter'),
      },
    ]);
  });

  it('does not warn when a tagged cue has a matching entry in the passed-in audio manifest', async () => {
    await writeFile(tmpRoot, 'scripts/1x01.fountain', ['Title: Pilot', '', 'SFX: [kola-nuts-clatter] kola nuts clatter'].join('\n'));

    const summary = await buildIndexFromDisk(
      store,
      {
        world: path.join(tmpRoot, 'world'),
        glossary: path.join(tmpRoot, 'world', 'glossary'),
        timeline: path.join(tmpRoot, 'world', 'timeline'),
        scripts: path.join(tmpRoot, 'scripts'),
      },
      { audio: { 'kola-nuts-clatter': { file: 'assets/sfx/kola-nuts-clatter.wav' } } },
    );

    expect(summary.warnings).toEqual([]);
  });

  it('does not warn about an untagged cue when no audio manifest is passed', async () => {
    await writeFile(tmpRoot, 'scripts/1x01.fountain', ['Title: Pilot', '', 'SFX: metal groaning'].join('\n'));

    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });

    expect(summary.warnings).toEqual([]);
  });

  it('flags a characters.json entry whose key matches no known character entity', async () => {
    await writeFile(tmpRoot, 'world/lucien.md', characterMd('Lucien'));

    const summary = await buildIndexFromDisk(
      store,
      {
        world: path.join(tmpRoot, 'world'),
        glossary: path.join(tmpRoot, 'world', 'glossary'),
        timeline: path.join(tmpRoot, 'world', 'timeline'),
        scripts: path.join(tmpRoot, 'scripts'),
      },
      {
        characters: {
          lucien: { versions: [{ version: 1, file: 'assets/characters/lucien-v1.png' }] },
          'stale-name': { versions: [{ version: 1, file: 'assets/characters/stale.png' }] },
        },
      },
    );

    expect(summary.danglingAssetManifestEntries).toEqual([
      { manifestFile: 'assets/manifests/characters.json', key: 'stale-name' },
    ]);
  });

  it('does not flag a characters.json entry that matches a known character entity', async () => {
    await writeFile(tmpRoot, 'world/lucien.md', characterMd('Lucien'));

    const summary = await buildIndexFromDisk(
      store,
      {
        world: path.join(tmpRoot, 'world'),
        glossary: path.join(tmpRoot, 'world', 'glossary'),
        timeline: path.join(tmpRoot, 'world', 'timeline'),
        scripts: path.join(tmpRoot, 'scripts'),
      },
      { characters: { lucien: { versions: [{ version: 1, file: 'assets/characters/lucien-v1.png' }] } } },
    );

    expect(summary.danglingAssetManifestEntries).toEqual([]);
  });

  it('does not resolve a characters.json key against a same-named location entity (per-type checking)', async () => {
    await writeFile(
      tmpRoot,
      'world/lucien.md',
      ['---', 'name: Lucien', 'type: location', '---', '', 'Body.'].join('\n'),
    );

    const summary = await buildIndexFromDisk(
      store,
      {
        world: path.join(tmpRoot, 'world'),
        glossary: path.join(tmpRoot, 'world', 'glossary'),
        timeline: path.join(tmpRoot, 'world', 'timeline'),
        scripts: path.join(tmpRoot, 'scripts'),
      },
      { characters: { lucien: { versions: [{ version: 1, file: 'assets/characters/lucien-v1.png' }] } } },
    );

    expect(summary.danglingAssetManifestEntries).toEqual([
      { manifestFile: 'assets/manifests/characters.json', key: 'lucien' },
    ]);
  });

  it('flags dangling entries across locations.json, objects.json, and voice.json independently', async () => {
    await writeFile(tmpRoot, 'world/office.md', ['---', 'name: Office', 'type: location', '---', ''].join('\n'));
    await writeFile(tmpRoot, 'world/letter.md', ['---', 'name: The Letter', 'type: object', '---', ''].join('\n'));
    await writeFile(tmpRoot, 'world/lucien.md', characterMd('Lucien'));

    const summary = await buildIndexFromDisk(
      store,
      {
        world: path.join(tmpRoot, 'world'),
        glossary: path.join(tmpRoot, 'world', 'glossary'),
        timeline: path.join(tmpRoot, 'world', 'timeline'),
        scripts: path.join(tmpRoot, 'scripts'),
      },
      {
        locations: { 'stale-location': { versions: [{ version: 1, file: 'x.png' }] } },
        objects: { 'stale-object': { versions: [{ version: 1, file: 'x.png' }] } },
        voice: { 'stale-voice': { versions: [{ version: 1, file: 'x.wav' }] } },
      },
    );

    expect(summary.danglingAssetManifestEntries.sort((a, b) => a.key.localeCompare(b.key))).toEqual([
      { manifestFile: 'assets/manifests/locations.json', key: 'stale-location' },
      { manifestFile: 'assets/manifests/objects.json', key: 'stale-object' },
      { manifestFile: 'assets/manifests/voice.json', key: 'stale-voice' },
    ]);
  });

  it('does not index .fountain files as entities, and excludes notes/ scripts are unaffected by that exclusion', async () => {
    await writeFile(tmpRoot, 'scripts/1x01.fountain', 'INT. SOMEWHERE - DAY\n\nAction line.');
    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });
    expect(summary.entityCount).toBe(0);
    expect(summary.scriptCount).toBe(1);
  });
});

describe('reindexFile and removeFileFromIndex', () => {
  let tmpRoot: string;
  let store: IndexStore;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'lorefountain-reindex-test-'));
    store = await createSqlJsIndexStore();
  });

  afterEach(async () => {
    store.dispose();
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it('re-parses and upserts a single changed entity file', async () => {
    const filePath = await writeFile(tmpRoot, 'world/sango.md', characterMd('Sango'));
    const first = await reindexFile(store, filePath, 'entity');
    expect(first.ok).toBe(true);
    expect(store.getEntityById('sango')?.name).toBe('Sango');

    await fs.writeFile(filePath, characterMd('Sango', 'pronunciation: SHAHN-go'), 'utf8');
    const second = await reindexFile(store, filePath, 'entity');
    expect(second.ok).toBe(true);
    expect(store.getEntityById('sango')?.data.pronunciation).toBe('SHAHN-go');
    expect(store.listEntities()).toHaveLength(1);
  });

  it('reports a read error without throwing when the file no longer exists', async () => {
    const result = await reindexFile(store, path.join(tmpRoot, 'world', 'missing.md'), 'entity');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('read-error');
  });

  it('removeFileFromIndex removes a previously-indexed entity', async () => {
    const filePath = await writeFile(tmpRoot, 'world/sango.md', characterMd('Sango'));
    await reindexFile(store, filePath, 'entity');
    expect(store.getEntityByPath(filePath)).toBeDefined();

    removeFileFromIndex(store, filePath, 'entity');
    expect(store.getEntityByPath(filePath)).toBeUndefined();
  });

  it('removeFileFromIndex is a safe no-op for a file that was never indexed', () => {
    expect(() => removeFileFromIndex(store, '/never/indexed.md', 'entity')).not.toThrow();
  });

  it('re-parses and upserts a single changed Timeline event file', async () => {
    const filePath = await writeFile(
      tmpRoot,
      'world/timeline/founding.md',
      ['---', 'name: The Founding', '---', ''].join('\n'),
    );
    const first = await reindexFile(store, filePath, 'event');
    expect(first.ok).toBe(true);
    expect(store.getEventById('founding')?.name).toBe('The Founding');

    await fs.writeFile(filePath, ['---', 'name: The Founding', 'chronological_order: 1', '---', ''].join('\n'), 'utf8');
    const second = await reindexFile(store, filePath, 'event');
    expect(second.ok).toBe(true);
    expect(store.getEventById('founding')?.data.chronological_order).toBe(1);
    expect(store.listEvents()).toHaveLength(1);
  });

  it('removeFileFromIndex removes a previously-indexed Timeline event', async () => {
    const filePath = await writeFile(
      tmpRoot,
      'world/timeline/founding.md',
      ['---', 'name: The Founding', '---', ''].join('\n'),
    );
    await reindexFile(store, filePath, 'event');
    expect(store.getEventById('founding')).toBeDefined();

    removeFileFromIndex(store, filePath, 'event');
    expect(store.getEventById('founding')).toBeUndefined();
  });

  it('an event mentioning an entity in its body is resolvable via that entity\'s backlinks', async () => {
    await writeFile(tmpRoot, 'world/sango.md', characterMd('Sango'));
    await reindexFile(store, path.join(tmpRoot, 'world', 'sango.md'), 'entity');

    const eventPath = await writeFile(
      tmpRoot,
      'world/timeline/founding.md',
      ['---', 'name: The Founding', '---', '', 'Sango presides over the founding.'].join('\n'),
    );
    await reindexFile(store, eventPath, 'event');

    const backlinks = store.getBacklinks({ id: 'sango', kind: 'entity' });
    expect(backlinks).toEqual([
      { id: 'founding', kind: 'event', name: 'The Founding', filePath: expect.stringContaining('founding.md') },
    ]);
  });

  it('recomputes a single reindexed file\'s outgoing mentions against current candidates', async () => {
    await writeFile(tmpRoot, 'world/sango.md', characterMd('Sango'));
    await reindexFile(store, path.join(tmpRoot, 'world', 'sango.md'), 'entity');

    const esuPath = await writeFile(
      tmpRoot,
      'world/esu.md',
      ['---', 'name: Esu', 'type: character', '---', '', 'Esu argued with Sango.'].join('\n'),
    );
    const result = await reindexFile(store, esuPath, 'entity');
    expect(result.ok).toBe(true);

    expect(store.getBacklinks({ id: 'sango', kind: 'entity' })).toEqual([
      { id: 'esu', kind: 'entity', name: 'Esu', filePath: esuPath },
    ]);
  });

  it('reports a dangling relation found on a single reindexed file', async () => {
    const filePath = await writeFile(
      tmpRoot,
      'world/esu.md',
      [
        '---',
        'name: Esu',
        'type: character',
        'relations:',
        '  - target: ghost',
        '    relation_type: enemy',
        '---',
        '',
      ].join('\n'),
    );
    const result = await reindexFile(store, filePath, 'entity');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.danglingRelations).toEqual([{ filePath, target: 'ghost', relationType: 'enemy' }]);
  });

  it('reports a dangling arc episode code found on a single reindexed file', async () => {
    const filePath = await writeFile(
      tmpRoot,
      'world/imperium-in-imperio.md',
      ['---', 'name: Imperium in Imperio', 'type: arc', 'episodes: ["1x99"]', '---', ''].join('\n'),
    );
    const result = await reindexFile(store, filePath, 'entity');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.danglingEpisodes).toEqual([{ filePath, code: '1x99' }]);
  });

  it('does not report an arc episode code that resolves to an already-indexed script', async () => {
    const scriptPath = await writeFile(tmpRoot, 'scripts/1x03.fountain', ['Title: Reveal', 'Production Code: 1x03', ''].join('\n'));
    await reindexFile(store, scriptPath, 'script');

    const filePath = await writeFile(
      tmpRoot,
      'world/imperium-in-imperio.md',
      ['---', 'name: Imperium in Imperio', 'type: arc', 'episodes: ["1x03"]', '---', ''].join('\n'),
    );
    const result = await reindexFile(store, filePath, 'entity');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.danglingEpisodes).toEqual([]);
  });

  it('skipping mention recomputation (recomputeMentions: false) leaves prior mentions untouched', async () => {
    await writeFile(tmpRoot, 'world/sango.md', characterMd('Sango'));
    await reindexFile(store, path.join(tmpRoot, 'world', 'sango.md'), 'entity');

    const esuPath = await writeFile(
      tmpRoot,
      'world/esu.md',
      ['---', 'name: Esu', 'type: character', '---', '', 'Esu argued with Sango.'].join('\n'),
    );
    const result = await reindexFile(store, esuPath, 'entity', { recomputeMentions: false });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.danglingRelations).toEqual([]);
    expect(store.getBacklinks({ id: 'sango', kind: 'entity' })).toEqual([]);
  });

  it('reindexes a single .fountain script as a mention source', async () => {
    await writeFile(tmpRoot, 'world/sango.md', characterMd('Sango'));
    await reindexFile(store, path.join(tmpRoot, 'world', 'sango.md'), 'entity');

    const scriptPath = await writeFile(tmpRoot, 'scripts/1x01.fountain', 'SANGO\nI am here.');
    const result = await reindexFile(store, scriptPath, 'script');
    expect(result.ok).toBe(true);

    expect(store.getBacklinks({ id: 'sango', kind: 'entity' })).toEqual([
      { id: '1x01', kind: 'script', name: '1x01.fountain', filePath: scriptPath },
    ]);
  });

  it('removeFileFromIndex removes a script\'s outgoing mentions', async () => {
    await writeFile(tmpRoot, 'world/sango.md', characterMd('Sango'));
    await reindexFile(store, path.join(tmpRoot, 'world', 'sango.md'), 'entity');

    const scriptPath = await writeFile(tmpRoot, 'scripts/1x01.fountain', 'SANGO\nI am here.');
    await reindexFile(store, scriptPath, 'script');
    expect(store.getBacklinks({ id: 'sango', kind: 'entity' })).toHaveLength(1);

    removeFileFromIndex(store, scriptPath, 'script');
    expect(store.getBacklinks({ id: 'sango', kind: 'entity' })).toEqual([]);
  });

  it('reindexing a script parses and upserts its title-page metadata as a ScriptRecord', async () => {
    const scriptPath = await writeFile(tmpRoot, 'scripts/1x01.fountain', ['Title: Pilot', 'Order: 1', '', 'INT. X - DAY'].join('\n'));
    await reindexFile(store, scriptPath, 'script');

    expect(store.getScriptByPath(scriptPath)).toEqual({ id: '1x01', filePath: scriptPath, title: 'Pilot', order: 1, productionCode: undefined });
  });

  it('warns when a script\'s Production Code changes from what was previously indexed', async () => {
    const scriptPath = await writeFile(tmpRoot, 'scripts/1x01.fountain', ['Title: Pilot', 'Production Code: 1x01', ''].join('\n'));
    await reindexFile(store, scriptPath, 'script');

    await fs.writeFile(scriptPath, ['Title: Pilot', 'Production Code: 1x02', ''].join('\n'), 'utf8');
    const result = await reindexFile(store, scriptPath, 'script');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toEqual([
      { code: 'production-code-changed', path: 'production_code', message: expect.stringContaining('1x01') },
    ]);
  });

  it('does not warn about Production Code drift the first time a script is indexed', async () => {
    const scriptPath = await writeFile(tmpRoot, 'scripts/1x01.fountain', ['Title: Pilot', 'Production Code: 1x01', ''].join('\n'));
    const result = await reindexFile(store, scriptPath, 'script');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toEqual([]);
  });

  it('removeFileFromIndex also removes the script\'s ScriptRecord', async () => {
    const scriptPath = await writeFile(tmpRoot, 'scripts/1x01.fountain', ['Title: Pilot', ''].join('\n'));
    await reindexFile(store, scriptPath, 'script');
    expect(store.getScriptByPath(scriptPath)).toBeDefined();

    removeFileFromIndex(store, scriptPath, 'script');
    expect(store.getScriptByPath(scriptPath)).toBeUndefined();
  });
});

describe('comic settings in the index build (ADR-0001 in Core, ADR-0044)', () => {
  let tmpRoot: string;
  let store: IndexStore;
  const folders = (root: string) => ({
    world: path.join(root, 'world'),
    glossary: path.join(root, 'world', 'glossary'),
    timeline: path.join(root, 'world', 'timeline'),
    scripts: path.join(root, 'scripts'),
  });
  const COMIC = [
    'PAGE: 1',
    '',
    'PANEL: Crowd.',
    '',
    'SFX: [no-such-audio] THOOM',
    '',
    'MUSIC: STING - the reveal',
    '',
    ...Array.from({ length: 4 }, () => 'MARA\nHi.\n'),
  ].join('\n');

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'lorefountain-build-comic-test-'));
    store = await createSqlJsIndexStore();
  });

  afterEach(async () => {
    store.dispose();
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  const cueTypes = async (scriptPath: string): Promise<string[]> => {
    const sidecar = JSON.parse(await fs.readFile(scriptPath.replace(/\.fountain$/, '.cues.json'), 'utf8')) as { cues: { type: string }[] };
    return sidecar.cues.map((cue) => cue.type);
  };

  it('keeps comic SFX out of the cue sidecar and the audio-manifest check by default', async () => {
    const scriptPath = await writeFile(tmpRoot, 'scripts/ep.fountain', COMIC);

    const summary = await buildIndexFromDisk(store, folders(tmpRoot), { audio: {} });

    expect(await cueTypes(scriptPath)).toEqual(['music']);
    const warnings = summary.warnings.find((entry) => entry.filePath === scriptPath)?.warnings ?? [];
    expect(warnings.map((w) => w.message).join('\n')).not.toContain('no-such-audio');
  });

  it('keeps comic SFX as a cue, tag checked against audio.json, when sfxAsCue is set', async () => {
    const scriptPath = await writeFile(tmpRoot, 'scripts/ep.fountain', COMIC);

    const summary = await buildIndexFromDisk(store, folders(tmpRoot), { audio: {} }, resolveComicSettings({ sfxAsCue: true }));

    expect(await cueTypes(scriptPath)).toEqual(['sfx', 'music']);
    const warnings = summary.warnings.find((entry) => entry.filePath === scriptPath)?.warnings ?? [];
    expect(warnings.map((w) => w.message).join('\n')).toContain('no-such-audio');
  });

  it('names the preset in the word-budget notes, and a webtoon preset skips the panels-per-page check', async () => {
    const scriptPath = await writeFile(tmpRoot, 'scripts/ep.fountain', COMIC);
    const western = await buildIndexFromDisk(store, folders(tmpRoot));
    const note = western.notes.find((entry) => entry.filePath === scriptPath)?.notes.find((n) => n.message.includes('balloons'));
    expect(note?.message).toContain('western preset');

    const webtoon = await buildIndexFromDisk(store, folders(tmpRoot), {}, resolveComicSettings({ preset: 'webtoon', limits: { maxBalloonsPerPanel: 2 } }));
    const webtoonNote = webtoon.notes.find((entry) => entry.filePath === scriptPath)?.notes.find((n) => n.message.includes('balloons'));
    expect(webtoonNote?.message).toContain('comic.limits.maxBalloonsPerPanel');
  });

  it('reindexFile on save uses the settings it is given', async () => {
    const scriptPath = await writeFile(tmpRoot, 'scripts/ep.fountain', COMIC);

    await reindexFile(store, scriptPath, 'script', { comic: resolveComicSettings({ sfxAsCue: true }) });
    expect(await cueTypes(scriptPath)).toEqual(['sfx', 'music']);

    await reindexFile(store, scriptPath, 'script');
    expect(await cueTypes(scriptPath)).toEqual(['music']);
  });
});

describe('shot maps in the index build', () => {
  let tmpRoot: string;
  let store: IndexStore;
  const folders = (root: string) => ({
    world: path.join(root, 'world'),
    glossary: path.join(root, 'world', 'glossary'),
    timeline: path.join(root, 'world', 'timeline'),
    scripts: path.join(root, 'scripts'),
  });
  const locationMd = (name: string) => ['---', `name: ${name}`, 'type: location', '---', '', 'Body.'].join('\n');

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'lorefountain-build-shots-test-'));
    store = await createSqlJsIndexStore();
  });

  afterEach(async () => {
    store.dispose();
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it('writes a .shots.json sidecar resolved against the indexed entities', async () => {
    await writeFile(tmpRoot, 'world/mara.md', characterMd('Mara'));
    await writeFile(tmpRoot, 'world/hollow-house.md', locationMd('Hollow House'));
    const scriptPath = await writeFile(
      tmpRoot,
      'scripts/1x01/1x01.fountain',
      'INT. HOLLOW HOUSE - NIGHT\n\nSHOT: [1x01-wide] WIDE\nPOSE: Mara waits\n\nMARA\nHello.\n',
    );

    await buildIndexFromDisk(store, folders(tmpRoot));

    const sidecar = JSON.parse(await fs.readFile(scriptPath.replace(/\.fountain$/, '.shots.json'), 'utf8'));
    expect(sidecar.shots[0]).toMatchObject({
      tag: '1x01-wide',
      locations: ['hollow-house'],
      entities: ['mara'],
      spoken: [{ speaker: 'MARA', speakerEntity: 'mara', extensions: [], text: 'Hello.' }],
    });
  });

  it('reports unmapped shot tags and orphaned parentheticals as warnings, and bare pauses as notes', async () => {
    const scriptPath = await writeFile(
      tmpRoot,
      'scripts/1x01.fountain',
      'INT. A - DAY\n\nSHOT: [needs-art] WIDE\n\nMARA\nHi.\n\n(beat)\nStill here.\n\nBeat.\n',
    );

    const summary = await buildIndexFromDisk(store, folders(tmpRoot), {});

    const warningCodes = summary.warnings.find((entry) => entry.filePath === scriptPath)?.warnings.map((w) => 'code' in w && w.code);
    expect(warningCodes).toEqual(['unmapped-shot-tag', 'orphaned-parenthetical']);
    expect(summary.notes).toEqual([
      { filePath: scriptPath, notes: [expect.objectContaining({ code: 'bare-pause-line', severity: 'info' })] },
    ]);
  });

  it('reports shot manifest issues at the project level', async () => {
    await writeFile(tmpRoot, 'scripts/1x01.fountain', 'INT. A - DAY\n\nSHOT: [used-shot] WIDE\n');
    const summary = await buildIndexFromDisk(store, folders(tmpRoot), {
      shots: {
        'used-shot': { file: 'shots/used.mp4', kind: 'still' },
        'cut-shot': { file: 'shots/cut.png', kind: 'still' },
      },
    });

    expect(summary.warnings).toEqual([]);
    expect(summary.shotManifestIssues.map((issue) => [issue.code, issue.key])).toEqual([
      ['shot-kind-mismatch', 'used-shot'],
      ['unused-shot-tag', 'cut-shot'],
    ]);
  });

  it('runs per-script format checks on save but leaves manifest cross-checks to the full build', async () => {
    const scriptPath = await writeFile(tmpRoot, 'scripts/1x01.fountain', 'INT. A - DAY\n\nSHOT: [needs-art] WIDE\n\nBeat.\n');

    const result = await reindexFile(store, scriptPath, 'script');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.warnings).toEqual([]);
      expect(result.notes.map((note) => note.code)).toEqual(['bare-pause-line']);
    }
    expect(await fs.readFile(scriptPath.replace(/\.fountain$/, '.shots.json'), 'utf8')).toContain('needs-art');
  });
});

describe('shot stats in the index build', () => {
  let tmpRoot: string;
  let store: IndexStore;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'lorefountain-build-shotstats-test-'));
    store = await createSqlJsIndexStore();
  });

  afterEach(async () => {
    store.dispose();
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it('counts explicit shots and untagged ones, never implicit shot 0s', async () => {
    await writeFile(tmpRoot, 'scripts/1x01.fountain', 'INT. A - DAY\n\nMara waits.\n\nSHOT: [a-wide] WIDE\n\nSHOT: CLOSE\n\nSHOT: INSERT\n');
    const summary = await buildIndexFromDisk(store, {
      world: path.join(tmpRoot, 'world'),
      glossary: path.join(tmpRoot, 'world', 'glossary'),
      timeline: path.join(tmpRoot, 'world', 'timeline'),
      scripts: path.join(tmpRoot, 'scripts'),
    });
    expect(summary.shotStats).toEqual({ shots: 3, untagged: 2 });
  });
});

describe('comic pages in the index build', () => {
  let tmpRoot: string;
  let store: IndexStore;
  const folders = (root: string): Parameters<typeof buildIndexFromDisk>[1] => ({
    world: path.join(root, 'world'),
    glossary: path.join(root, 'world', 'glossary'),
    timeline: path.join(root, 'world', 'timeline'),
    scripts: path.join(root, 'scripts'),
  });
  const COMIC = [
    'INT. THE HARBOR - DAWN',
    '',
    'PAGE: 1',
    '',
    'PANEL: Wide shot of the harbor.',
    '',
    'WINONA',
    'We should go now.',
    '',
    'PAGE: 1',
    '',
    'PANEL: Close on her face.',
    '',
    'PAGE: 4',
    '',
    'PANEL: A late page.',
    '',
  ].join('\n');

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'lorefountain-build-pages-test-'));
    store = await createSqlJsIndexStore();
  });

  afterEach(async () => {
    store.dispose();
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  it('writes the sidecar, counts pages, and reports page issues as warnings and notes', async () => {
    const scriptPath = await writeFile(tmpRoot, 'scripts/issue1.fountain', COMIC);
    await writeFile(tmpRoot, 'scripts/plain.fountain', 'INT. A - DAY\n\nMara waits.\n');

    const summary = await buildIndexFromDisk(store, folders(tmpRoot));

    expect(summary.pageStats).toEqual({ scripts: 1, pages: 3, panels: 3, words: 4 });
    expect(await fs.readFile(scriptPath.replace(/\.fountain$/, '.pages.json'), 'utf8')).toContain('"pages"');
    await expect(fs.access(path.join(tmpRoot, 'scripts', 'plain.pages.json'))).rejects.toThrow();

    const entry = summary.warnings.find((warning) => warning.filePath === scriptPath);
    expect(entry?.warnings.map((warning) => (warning as { code?: string }).code)).toContain('duplicate-page-number');
    const notes = summary.notes.find((note) => note.filePath === scriptPath);
    expect(notes?.notes.map((note) => note.code)).toContain('page-number-gap');
    expect(summary.malformed).toEqual([]);
  });

  it('regenerates the sidecar on save and removes it when the pages are deleted', async () => {
    const scriptPath = await writeFile(tmpRoot, 'scripts/issue1.fountain', COMIC);
    const sidecarPath = scriptPath.replace(/\.fountain$/, '.pages.json');

    const saved = await reindexFile(store, scriptPath, 'script');
    expect(saved.ok && saved.warnings.map((warning) => (warning as { code?: string }).code)).toContain('duplicate-page-number');
    expect(await fs.readFile(sidecarPath, 'utf8')).toContain('issue1.fountain');

    await fs.writeFile(scriptPath, 'INT. A - DAY\n\nNo pages now.\n', 'utf8');
    await reindexFile(store, scriptPath, 'script');
    await expect(fs.access(sidecarPath)).rejects.toThrow();
  });
});
