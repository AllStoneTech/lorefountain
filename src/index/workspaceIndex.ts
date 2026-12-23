/**
 * Per-workspace-folder index lifecycle: owns the sql.js {@link IndexStore} for
 * one workspace folder, builds it from disk, and keeps it current via
 * `vscode.FileSystemWatcher`s scoped to that folder's `world/` and `scripts/`
 * trees (Spec §2.2 — "incremental updates on file save"). This is the
 * `vscode`-facing activation glue on top of the pure `src/index/build.ts`
 * logic; it is not covered by the vitest unit suite (that would require the
 * extension host — @vscode/test-electron, not yet set up) and should be
 * exercised manually via the F5 Extension Development Host until that lands.
 */

import * as path from 'node:path';
import * as vscode from 'vscode';
import { readAudioManifest } from '../assets/audioManifest';
import {
  readCharacterAssetManifest,
  readLocationAssetManifest,
  readObjectAssetManifest,
  readVoiceAssetManifest,
} from '../assets/entityManifest';
import type { ReadManifestFileResult } from '../assets/manifestFile';
import { readShotManifest, SHOT_MANIFEST_LABEL } from '../assets/shotManifest';
import { getWorkspaceFolders } from '../config/workspaceConfig';
import { isNonEntityDoc } from 'lorefountain-core/project/files';
import { STYLE_BIBLE_FILE_NAME } from 'lorefountain-core/model/styleBible';
import { checkStyleBible } from './styleCheck';
import { removeCueSidecar } from '../cues/sidecar';
import type { ScriptIssueEntry, ScriptIssueSink } from '../diagnostics/scriptIssues';
import { removeShotSidecar } from '../shots/sidecar';
import { removePageSidecar } from '../comics/sidecar';
import { buildIndexFromDisk, reindexFile, removeFileFromIndex, type IndexBuildSummary, type ProjectAssetManifests } from './build';
import { createSqlJsIndexStore } from './sqlJsStore';
import type { IndexStore } from './store';

type WorldFileKind = 'entity' | 'glossary' | 'event' | 'skip';

export class WorkspaceIndex implements vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];
  private readonly changeEmitter = new vscode.EventEmitter<void>();

  /** Fires after any rebuild or incremental reindex/removal — e.g. so the TreeView (Phase D4) can refresh. */
  readonly onDidChangeIndex = this.changeEmitter.event;

  private constructor(
    public readonly folder: vscode.WorkspaceFolder,
    public readonly store: IndexStore,
    private readonly outputChannel: vscode.OutputChannel,
    private readonly issueSink: ScriptIssueSink | undefined,
  ) {}

  /**
   * Create and populate an index for a workspace folder, and start watching
   * its `world/` and `scripts/` trees for incremental updates.
   *
   * @param folder - The workspace folder to index.
   * @param outputChannel - Channel to log build issues and watcher activity to.
   * @param issueSink - Optional receiver for per-script issues (the Problems-panel diagnostics).
   * @returns The ready-to-use index (already built once from disk).
   */
  static async create(
    folder: vscode.WorkspaceFolder,
    outputChannel: vscode.OutputChannel,
    issueSink?: ScriptIssueSink,
  ): Promise<WorkspaceIndex> {
    const store = await createSqlJsIndexStore();
    const index = new WorkspaceIndex(folder, store, outputChannel, issueSink);
    await index.registerWatchers();
    return index;
  }

  /** Clear and fully re-walk this folder's `world/`, `glossary/`, and `scripts/` folders. */
  async rebuild(): Promise<IndexBuildSummary> {
    this.store.clear();
    const { folders, configIssue, comic } = await getWorkspaceFolders(this.folder);
    if (configIssue) {
      this.outputChannel.appendLine(`[LoreFountain] ${this.folder.name}: ${configIssue}`);
    }

    const [audio, characters, locations, objects, voice, shots] = await Promise.all([
      readAudioManifest(folders.assets),
      readCharacterAssetManifest(folders.assets),
      readLocationAssetManifest(folders.assets),
      readObjectAssetManifest(folders.assets),
      readVoiceAssetManifest(folders.assets),
      readShotManifest(folders.assets),
    ]);
    this.reportManifestIssue('assets/manifests/audio.json', audio);
    this.reportManifestIssue('assets/manifests/characters.json', characters);
    this.reportManifestIssue('assets/manifests/locations.json', locations);
    this.reportManifestIssue('assets/manifests/objects.json', objects);
    this.reportManifestIssue('assets/manifests/voice.json', voice);
    this.reportManifestIssue(SHOT_MANIFEST_LABEL, shots);

    const assetManifests: ProjectAssetManifests = {
      audio: audio.ok ? audio.manifest : {},
      characters: characters.ok ? characters.manifest : {},
      locations: locations.ok ? locations.manifest : {},
      objects: objects.ok ? objects.manifest : {},
      voice: voice.ok ? voice.manifest : {},
      shots: shots.ok ? shots.manifest : {},
    };

    const summary = await buildIndexFromDisk(
      this.store,
      {
        world: folders.world,
        glossary: folders.glossary,
        timeline: folders.timeline,
        scripts: folders.scripts,
      },
      assetManifests,
      comic,
    );
    this.logSummary(summary);
    await this.logStyleCheck(folders.world);
    this.issueSink?.fullBuild(this.folder.uri.fsPath, scriptIssueEntries(summary));
    this.changeEmitter.fire();
    return summary;
  }

  /** Log a manifest read failure to the output channel, matching `configIssue`'s posture. A missing manifest is not logged — it's the expected starting state. */
  private reportManifestIssue(label: string, result: ReadManifestFileResult<unknown>): void {
    if (result.ok) return;
    this.outputChannel.appendLine(`[LoreFountain] ${this.folder.name}: ${label} (${result.reason}): ${result.message}`);
  }

  dispose(): void {
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
    this.changeEmitter.dispose();
    this.store.dispose();
  }

  private async registerWatchers(): Promise<void> {
    const { folders } = await getWorkspaceFolders(this.folder);

    const worldPattern = new vscode.RelativePattern(vscode.Uri.file(folders.world), '**/*.md');
    const worldWatcher = vscode.workspace.createFileSystemWatcher(worldPattern);
    worldWatcher.onDidCreate((uri) => void this.handleWorldChange(uri, folders.world));
    worldWatcher.onDidChange((uri) => void this.handleWorldChange(uri, folders.world));
    worldWatcher.onDidDelete((uri) => this.handleWorldDelete(uri, folders.world));
    this.disposables.push(worldWatcher);

    const scriptsPattern = new vscode.RelativePattern(vscode.Uri.file(folders.scripts), '**/*.fountain');
    const scriptsWatcher = vscode.workspace.createFileSystemWatcher(scriptsPattern);
    scriptsWatcher.onDidCreate((uri) => void this.handleReindex(uri.fsPath, 'script'));
    scriptsWatcher.onDidChange((uri) => void this.handleReindex(uri.fsPath, 'script'));
    scriptsWatcher.onDidDelete((uri) => {
      removeFileFromIndex(this.store, uri.fsPath, 'script');
      void removeCueSidecar(uri.fsPath);
      void removeShotSidecar(uri.fsPath);
      void removePageSidecar(uri.fsPath);
      this.issueSink?.removed(uri.fsPath);
      this.changeEmitter.fire();
    });
    this.disposables.push(scriptsWatcher);
  }

  private async handleWorldChange(uri: vscode.Uri, worldPath: string): Promise<void> {
    if (isStyleBibleFile(uri.fsPath, worldPath)) {
      await this.logStyleCheck(worldPath);
      this.changeEmitter.fire();
      return;
    }
    const kind = classifyWorldFile(uri.fsPath, worldPath);
    if (kind === 'skip') return;
    await this.handleReindex(uri.fsPath, kind);
  }

  private handleWorldDelete(uri: vscode.Uri, worldPath: string): void {
    const kind = classifyWorldFile(uri.fsPath, worldPath);
    if (kind === 'skip') return;
    removeFileFromIndex(this.store, uri.fsPath, kind);
    this.changeEmitter.fire();
  }

  private async handleReindex(filePath: string, kind: 'entity' | 'glossary' | 'event' | 'script'): Promise<void> {
    // Re-read the comic settings each time so an edit to the config or the VS Code setting applies on the next save.
    const { comic } = await getWorkspaceFolders(this.folder);
    const result = await reindexFile(this.store, filePath, kind, { comic });
    if (!result.ok) {
      this.outputChannel.appendLine(`[LoreFountain] SKIPPED (${result.reason}) ${filePath}: ${result.message}`);
      return;
    }
    for (const warning of result.warnings) {
      this.outputChannel.appendLine(`[LoreFountain] WARNING ${filePath}: ${warning.message}`);
    }
    for (const note of result.notes) {
      this.outputChannel.appendLine(`[LoreFountain] NOTE ${filePath}: ${note.message}`);
    }
    if (kind === 'script') this.issueSink?.saved(filePath, result.warnings, result.notes);
    for (const relation of result.danglingRelations) {
      this.outputChannel.appendLine(
        `[LoreFountain] WARNING ${filePath}: relation "${relation.relationType}" targets unknown entity "${relation.target}".`,
      );
    }
    for (const episode of result.danglingEpisodes) {
      this.outputChannel.appendLine(
        `[LoreFountain] WARNING ${filePath}: arc references unknown episode "${episode.code}".`,
      );
    }
    this.changeEmitter.fire();
  }

  /** Log the style bible's problems and notes (ADR-0045), if the project has one. Nothing is logged for a healthy file. */
  private async logStyleCheck(worldFolder: string): Promise<void> {
    const report = await checkStyleBible(worldFolder, this.folder.uri.fsPath);
    if (report.status === 'malformed') {
      this.outputChannel.appendLine(`[LoreFountain] SKIPPED (${report.reason}) ${report.filePath}: ${report.message}`);
    } else if (report.status === 'ok') {
      for (const note of report.notes) {
        this.outputChannel.appendLine(`[LoreFountain] NOTE ${report.filePath}: ${note}`);
      }
    }
  }

  private logSummary(summary: IndexBuildSummary): void {
    this.outputChannel.appendLine(
      `[LoreFountain] ${this.folder.name}: ${summary.entityCount} entities, ${summary.glossaryCount} glossary terms, ${summary.eventCount} Timeline events, ${summary.scriptCount} scripts indexed.`,
    );
    for (const issue of summary.malformed) {
      this.outputChannel.appendLine(`[LoreFountain] SKIPPED (${issue.reason}) ${issue.filePath}: ${issue.message}`);
    }
    for (const entry of summary.warnings) {
      for (const warning of entry.warnings) {
        this.outputChannel.appendLine(`[LoreFountain] WARNING ${entry.filePath}: ${warning.message}`);
      }
    }
    for (const relation of summary.danglingRelations) {
      this.outputChannel.appendLine(
        `[LoreFountain] WARNING ${relation.filePath}: relation "${relation.relationType}" targets unknown entity "${relation.target}".`,
      );
    }
    for (const episode of summary.danglingEpisodes) {
      this.outputChannel.appendLine(
        `[LoreFountain] WARNING ${episode.filePath}: arc references unknown episode "${episode.code}".`,
      );
    }
    for (const duplicate of summary.duplicateScriptOrders) {
      const where = duplicate.group ? `"${duplicate.group}"` : 'scripts/';
      this.outputChannel.appendLine(
        `[LoreFountain] WARNING: ${duplicate.filePaths.length} scripts in ${where} all claim Order: ${duplicate.order} — ${duplicate.filePaths.join(', ')}`,
      );
    }
    for (const duplicate of summary.duplicateProductionCodes) {
      this.outputChannel.appendLine(
        `[LoreFountain] ERROR: ${duplicate.filePaths.length} scripts share Production Code "${duplicate.productionCode}" — ${duplicate.filePaths.join(', ')}`,
      );
    }
    for (const entry of summary.danglingAssetManifestEntries) {
      this.outputChannel.appendLine(
        `[LoreFountain] ERROR: ${entry.manifestFile} — "${entry.key}" doesn't match any known entity.`,
      );
    }
    for (const issue of summary.versionStartIssues) {
      this.outputChannel.appendLine(`[LoreFountain] WARNING: ${issue.file}${issue.key ? ` "${issue.key}"` : ''}: ${issue.message}`);
    }
    for (const issue of summary.shotManifestIssues.filter((i) => i.severity === 'warning')) {
      this.outputChannel.appendLine(`[LoreFountain] WARNING: ${issue.message}`);
    }
    for (const entry of summary.notes) {
      for (const note of entry.notes) {
        this.outputChannel.appendLine(`[LoreFountain] NOTE ${entry.filePath}: ${note.message}`);
      }
    }
    for (const issue of summary.shotManifestIssues.filter((i) => i.severity === 'info')) {
      this.outputChannel.appendLine(`[LoreFountain] NOTE: ${issue.message}`);
    }
  }
}

/** Whether a path is the style bible: `style.lf.md` (any case) directly inside the world folder. */
function isStyleBibleFile(filePath: string, worldPath: string): boolean {
  return (
    path.basename(filePath).toLowerCase() === STYLE_BIBLE_FILE_NAME &&
    path.dirname(path.resolve(filePath)) === path.resolve(worldPath)
  );
}

/**
 * Classify a changed file path within `world/` as an entity, a glossary
 * term, a Timeline event, or something to skip: the reserved `notes/`
 * subfolder (per Spec §13.4 — notes are deliberately never indexed), any
 * scaffolded `README.md`, `world/OVERVIEW.md` (the Story Overview,
 * ADR-0029) and any `*.lf.md` project document such as `world/style.lf.md`
 * (ADR-0045/0047) — see `build.ts`'s module doc comment on why all are
 * excluded everywhere).
 */
function classifyWorldFile(filePath: string, worldPath: string): WorldFileKind {
  if (isNonEntityDoc(filePath)) return 'skip';
  const relative = path.relative(worldPath, filePath);
  const [firstSegment] = relative.split(path.sep);
  if (firstSegment === 'glossary') return 'glossary';
  if (firstSegment === 'timeline') return 'event';
  if (firstSegment === 'notes') return 'skip';
  return 'entity';
}

/**
 * Collect each script's warnings and notes from a full build, for the
 * Problems-panel diagnostics.
 *
 * @param summary - The full build's summary.
 * @returns One entry per file that has any warning or note.
 */
function scriptIssueEntries(summary: IndexBuildSummary): ScriptIssueEntry[] {
  const byFile = new Map<string, ScriptIssueEntry>();
  const entryFor = (filePath: string): ScriptIssueEntry => {
    let entry = byFile.get(filePath);
    if (!entry) {
      entry = { filePath, warnings: [], notes: [] };
      byFile.set(filePath, entry);
    }
    return entry;
  };
  for (const { filePath, warnings } of summary.warnings) {
    entryFor(filePath).warnings = warnings;
  }
  for (const { filePath, notes } of summary.notes) {
    entryFor(filePath).notes = notes;
  }
  return [...byFile.values()];
}
