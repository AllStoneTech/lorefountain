/**
 * LoreFountain extension entry point.
 *
 * Owns one {@link WorkspaceIndex} per open workspace folder — built from disk
 * on activation and kept current by a file watcher — the
 * `lorefountain.reindexWorkspace` command for a manual, safe full rebuild
 * (Spec §2.2, §23), the `lorefountain.initializeWorkspace` command that
 * scaffolds a brand-new project's standard folders and config file, and the
 * hover (§6) + wikilink completion (§6, §13.2) providers, each individually
 * toggleable via `lorefountain.hover.enabled`/`lorefountain.completion.enabled`
 * (ADR-0003 — never depend on Better Fountain, but let a user defer to it).
 *
 * The extension activates on `workspaceContains:**\/*.fountain`, the presence
 * of `lorefountain.config.json` (ADR-0006), or opening any document with the
 * `fountain` language id — but a completely fresh, empty workspace has none
 * of those yet. Command Palette invocation activates an extension regardless
 * of `activationEvents`, so `initializeWorkspace` is the bootstrap path for
 * that case. Multi-root workspaces get one independent index per folder.
 *
 * Also listens for `.fountain` renames/moves (`vscode.workspace.onDidRenameFiles`)
 * to relocate a script's cue sidecar alongside it — the sidecar is a
 * separate file next to the script, so a plain filesystem rename wouldn't
 * otherwise carry it along (`cues/sidecar.ts`'s `relocateCueSidecar`).
 */

import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { registerCheckFileUpdatesCommand } from './commands/checkFileUpdates';
import { registerCheckForUpdatesCommand } from './commands/checkForUpdates';
import { registerEntityCreationCommands } from './commands/createEntity';
import { registerCreateScriptCommand } from './commands/createScript';
import { registerExportScriptCommand } from './commands/exportScript';
import { registerExportTranscriptCommand } from './commands/exportTranscript';
import { registerInstallDemoCommand } from './commands/installDemo';
import { registerLicensingCommands } from './commands/licensing';
import { registerMigrateExistingLoreCommand } from './commands/migrateExistingLore';
import { registerNoteCommands } from './commands/notes';
import { registerStyleBibleCommand } from './commands/styleBible';
import { registerReferenceCommands } from './commands/renameEntity';
import { registerStructuredSearchCommand } from './commands/structuredSearch';
import { registerTryLoreFountainCommand } from './commands/tryLoreFountain';
import { scaffoldAgentFilesIfAbsent } from './config/agentFiles';
import { writeDefaultConfigIfAbsent } from './config/configFile';
import { detectExistingCoreFolders } from './config/existingFolders';
import { scaffoldReadmesIfAbsent } from './config/readmeFiles';
import { migrateStoryOverviewName, scaffoldStoryOverviewIfAbsent } from './config/storyOverview';
import { getWorkspaceFolders } from './config/workspaceConfig';
import { relocateCueSidecar } from './cues/sidecar';
import { relocateShotSidecar } from './shots/sidecar';
import { relocatePageSidecar } from './comics/sidecar';
import { WorkspaceIndex } from './index/workspaceIndex';
import type { IndexStore } from './index/store';
import { getLicenseStatus, getOrCreateDeviceId } from './licensing/licenseState';
import { isPromoActive } from './licensing/promoConfig';
import { registerFeedbackCommand } from './commands/feedback';
import { registerTelemetryCommands } from './commands/telemetryCommands';
import { createFountainHoverProvider } from './providers/hoverProvider';
import { createWikilinkCompletionProvider } from './providers/completionProvider';
import { registerHelpCommands } from './providers/helpPanel';
import { ScriptsTreeProvider } from './providers/scriptsTreeProvider';
import { openSettingsPanel } from './providers/settingsPanel';
import { createManifestEditorProvider, MANIFEST_EDITOR_VIEW_TYPE } from './providers/manifestEditorProvider';
import { createStoryCardEditorProvider, STORY_CARD_VIEW_TYPE } from './providers/storyCardEditorProvider';
import { createStoryOverviewEditorProvider, STORY_OVERVIEW_VIEW_TYPE } from './providers/storyOverviewEditorProvider';
import { createStyleBibleEditorProvider, STYLE_BIBLE_VIEW_TYPE } from './providers/styleBibleEditorProvider';
import { WorldTreeProvider } from './providers/worldTreeProvider';
import { ScriptDiagnostics } from './providers/scriptDiagnostics';
import { registerScriptQuickFixes } from './providers/scriptQuickFixes';
import { registerFixScriptFormattingCommand } from './commands/fixScriptFormatting';
import { registerTagAllShotsCommand } from './commands/tagAllShots';
import { registerApplyShotPlanCommand } from './commands/applyShotPlan';
import { registerOpenInProducerCommand } from './commands/openInProducer';
import { askProjectType, maybePromptProjectType, registerSetProjectTypeCommand } from './commands/projectType';
import { maybeOfferGeneratedFilesNotice } from './commands/generatedFilesNotice';
import { captureInstallState, maybeShowProjectSummary, maybeShowWhatsNew } from './commands/upgradeNotices';
import { checkGitSafety } from './safety/gitSafetyBanner';
import { maybeShowTelemetryConsentPrompt } from './telemetry/consent';
import { flushSessionUsageFlags } from './telemetry/events';
import { sendQueuedTelemetry, TELEMETRY_SEND_INTERVAL_MS } from './telemetry/sendTelemetry';
import { isTelemetryOptedIn } from './telemetry/telemetryConfig';
import { setSessionTier } from './telemetry/telemetryState';
import { registerTrackedCommand } from './telemetry/trackedCommands';

let outputChannel: vscode.OutputChannel;
let extensionContext: vscode.ExtensionContext;
/** Set once during `activate()` (via `getOrCreateDeviceId`); read by `deactivate()`'s best-effort telemetry flush, which can't itself `await` an async lookup. */
let cachedDeviceId: string | undefined;
const indexes = new Map<string, WorkspaceIndex>();
let hoverRegistration: vscode.Disposable | undefined;
let completionRegistration: vscode.Disposable | undefined;
let treeProvider: WorldTreeProvider;
let scriptsTreeProvider: ScriptsTreeProvider;
/** Problems-panel diagnostics for scripts, fed by every folder's `WorkspaceIndex` (ADR-0039). */
let scriptDiagnostics: ScriptDiagnostics | undefined;
/** Fires whenever any workspace folder's index changes — the pro module (if loaded) subscribes once via `ProActivationContext.onIndexChanged` to refresh its own views, without `extension.ts` needing to know anything about what those views are. */
const indexChangeEmitter = new vscode.EventEmitter<void>();

/**
 * Called by VS Code when the extension is activated. Async because deciding
 * whether the pro tier activates now waits on {@link getLicenseStatus}
 * (currently instant — see `licensing/validateLicense.ts`'s stub — but
 * written so a real network-backed check drops in without restructuring
 * this function).
 *
 * @param context - The extension context provided by the VS Code host.
 */
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  // Must come first: it reads 1.0's device id before activation creates one.
  const installState = captureInstallState(context);
  extensionContext = context;
  outputChannel = vscode.window.createOutputChannel('LoreFountain');
  context.subscriptions.push(outputChannel);
  scriptDiagnostics = new ScriptDiagnostics();
  context.subscriptions.push(scriptDiagnostics);
  registerScriptQuickFixes(context);
  registerFixScriptFormattingCommand(context, outputChannel);
  registerTagAllShotsCommand(context, outputChannel);
  registerApplyShotPlanCommand(context, outputChannel);
  registerOpenInProducerCommand(context, outputChannel);
  void maybeShowWhatsNew(context, installState);

  context.subscriptions.push(
    registerTrackedCommand(context, 'lorefountain.reindexWorkspace', () => void rebuildAllWorkspaceIndexes()),
    registerTrackedCommand(context, 'lorefountain.initializeWorkspace', () => void initializeWorkspace()),
    registerTrackedCommand(context, 'lorefountain.openSettings', () => void openSettings()),
  );
  registerEntityCreationCommands(context, pickTargetWorkspaceFolder);
  registerCreateScriptCommand(context, pickTargetWorkspaceFolder);
  registerNoteCommands(context, pickTargetWorkspaceFolder);
  registerStyleBibleCommand(context, pickTargetWorkspaceFolder, () => treeProvider.refresh());
  registerReferenceCommands(context, outputChannel, findStoreForFolder);
  registerExportScriptCommand(context);
  registerExportTranscriptCommand(context);
  registerStructuredSearchCommand(context, outputChannel, pickTargetWorkspaceFolder, findStoreForFolder);
  registerTryLoreFountainCommand(context);
  registerInstallDemoCommand(context);
  registerSetProjectTypeCommand(context, pickTargetWorkspaceFolder);
  registerMigrateExistingLoreCommand(context, pickTargetWorkspaceFolder);
  registerCheckFileUpdatesCommand(context, outputChannel, pickTargetWorkspaceFolder);
  registerCheckForUpdatesCommand(context);
  registerLicensingCommands(context);
  registerHelpCommands(context);
  registerFeedbackCommand(context);
  registerTelemetryCommands(context, outputChannel);

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      STORY_CARD_VIEW_TYPE,
      createStoryCardEditorProvider(findStoreForDocument),
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
  );

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      MANIFEST_EDITOR_VIEW_TYPE,
      createManifestEditorProvider(findStoreForDocument),
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
  );

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      STORY_OVERVIEW_VIEW_TYPE,
      createStoryOverviewEditorProvider(),
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
  );

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      STYLE_BIBLE_VIEW_TYPE,
      createStyleBibleEditorProvider(),
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
  );

  treeProvider = new WorldTreeProvider(findStoreForFolder);
  context.subscriptions.push(vscode.window.registerTreeDataProvider('lorefountain.worldView', treeProvider));

  scriptsTreeProvider = new ScriptsTreeProvider(findStoreForFolder);
  context.subscriptions.push(
    vscode.window.createTreeView('lorefountain.scriptsView', {
      treeDataProvider: scriptsTreeProvider,
      dragAndDropController: scriptsTreeProvider,
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidRenameFiles((event) => {
      for (const { oldUri, newUri } of event.files) {
        if (oldUri.fsPath.toLowerCase().endsWith('.fountain')) {
          void relocateCueSidecar(oldUri.fsPath, newUri.fsPath);
          void relocateShotSidecar(oldUri.fsPath, newUri.fsPath);
          void relocatePageSidecar(oldUri.fsPath, newUri.fsPath);
        }
      }
    }),
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders((event) => {
      for (const removed of event.removed) {
        disposeIndexFor(removed);
      }
      for (const added of event.added) {
        void addIndexFor(added);
      }
    }),
  );

  updateProviderRegistrations();
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        event.affectsConfiguration('lorefountain.hover') ||
        event.affectsConfiguration('lorefountain.completion')
      ) {
        updateProviderRegistrations();
      }
    }),
  );

  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    void addIndexFor(folder);
  }

  context.subscriptions.push(indexChangeEmitter);

  await activateProTier(context);

  const deviceId = await getOrCreateDeviceId(context);
  cachedDeviceId = deviceId; // for deactivate()'s best-effort flush, which can't itself await this lookup
  void maybeShowTelemetryConsentPrompt(context);
  void flushAndSendTelemetry(context, deviceId); // flush whatever survived the last session
  const telemetryFlushInterval = setInterval(() => void flushAndSendTelemetry(context, deviceId), TELEMETRY_SEND_INTERVAL_MS);
  context.subscriptions.push({ dispose: () => clearInterval(telemetryFlushInterval) });
}

/** Flush this session's hover/completion usage flags into the queue, then send everything queued — the two always happen together except in `deactivate()`, which can't await the flush. */
async function flushAndSendTelemetry(context: vscode.ExtensionContext, deviceId: string): Promise<void> {
  await flushSessionUsageFlags(context);
  await sendQueuedTelemetry(context, deviceId, isTelemetryOptedIn);
}

/**
 * Decide whether the pro tier actually activates, and register it (or an
 * explanatory placeholder) accordingly. Two independent gates, both must
 * pass: the `pro/` submodule must be bundled at all (unchanged from
 * ADR-0024), and either the public-launch promo is still active
 * ({@link isPromoActive}, ADR-0033/`licensing/promoConfig.ts`) or a valid
 * license key is on file (per {@link getLicenseStatus}, backed by a real
 * call to the AllStoneTech.com endpoint — see `licensing/validateLicense.ts`).
 *
 * @param context - The extension context to register disposables against.
 */
async function activateProTier(context: vscode.ExtensionContext): Promise<void> {
  const proModule = loadProModule();
  if (!proModule) {
    // No submodule access to lorefountain-pro (or nothing built there yet)
    // — nothing to click through to fix, so no command attached.
    setSessionTier('free');
    registerProPlaceholders(context, {
      message: 'LoreFountain Pro required — Continuity Management is a paid-tier feature.',
    });
    return;
  }

  if (isPromoActive()) {
    // Public-launch promo: skip the license check entirely rather than call
    // an endpoint whose answer wouldn't change the outcome anyway.
    setSessionTier('pro');
    proModule.activate({
      extensionContext: context,
      outputChannel,
      getStoreForFolder: findStoreForFolder,
      onIndexChanged: indexChangeEmitter.event,
    });
    return;
  }

  let licenseStatus: Awaited<ReturnType<typeof getLicenseStatus>>;
  try {
    licenseStatus = await getLicenseStatus(context);
  } catch (err) {
    // Never let a license-check failure take down the rest of activation —
    // same "never throw" posture as loadProModule/parseEntityFile/etc.
    // elsewhere in this codebase. Falls back to "unlicensed" so the
    // placeholder below always registers something, rather than leaving
    // lorefountain.continuityView with no provider at all.
    outputChannel.appendLine(`[LoreFountain] License check failed: ${errorMessage(err)}`);
    licenseStatus = undefined;
  }

  if (licenseStatus?.valid) {
    setSessionTier('pro');
    proModule.activate({
      extensionContext: context,
      outputChannel,
      getStoreForFolder: findStoreForFolder,
      onIndexChanged: indexChangeEmitter.event,
    });
    return;
  }

  setSessionTier('free');
  const message = licenseStatus
    ? `LoreFountain Pro: license not valid${licenseStatus.reason ? ` (${licenseStatus.reason})` : ''} — click to enter a new key.`
    : 'LoreFountain Pro: click to enter your license key and unlock Continuity Management.';
  registerProPlaceholders(context, { message, command: 'lorefountain.enterLicenseKey' });
}

/**
 * Every plain command (not a tree view) that does nothing but explain/link
 * to licensing when the pro tier isn't active — see
 * {@link registerProPlaceholders}. Each one gets fully replaced by its real
 * registration once `proModule.activate` runs instead (never
 * double-registered: `activateProTier` only calls
 * {@link registerProPlaceholders} on the not-licensed branch).
 */
const GATED_PRO_COMMANDS: readonly string[] = [
  'lorefountain.viewAsOfEpisode',
  'lorefountain.showEntityGraph',
  'lorefountain.exportStoryBible',
  'lorefountain.exportBBCRadioScript',
  'lorefountain.exportCueSheet',
  'lorefountain.exportShotList',
];

/**
 * Register a plain explanatory placeholder instead of leaving the
 * Continuity view showing VS Code's generic "no data provider" error, plus
 * a matching placeholder for every command in {@link GATED_PRO_COMMANDS} —
 * used whenever the pro tier isn't actually active, whatever the reason.
 * When `command` is given (the "no valid license" case, where clicking
 * through actually fixes it), both the tree row and each placeholder
 * command jump straight to it instead of just describing what to do —
 * The project owner flagged the earlier text-only placeholder as unintuitive
 * (2026-07-28): the fix was findable only via the Command Palette, not
 * discoverable from the view itself.
 */
function registerProPlaceholders(context: vscode.ExtensionContext, options: { message: string; command?: string }): void {
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider('lorefountain.continuityView', createContinuityPlaceholderProvider(options)),
  );
  for (const command of GATED_PRO_COMMANDS) {
    context.subscriptions.push(
      registerTrackedCommand(context, command, () =>
        options.command
          ? void vscode.commands.executeCommand(options.command)
          : void vscode.window.showInformationMessage(options.message),
      ),
    );
  }
}

/** Single-leaf placeholder for the Continuity view when the pro tier isn't active — see {@link registerProPlaceholders}. */
function createContinuityPlaceholderProvider(options: { message: string; command?: string }): vscode.TreeDataProvider<string> {
  return {
    getTreeItem: (label: string) => {
      const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
      if (options.command) {
        item.command = { command: options.command, title: 'Enter License Key' };
        item.iconPath = new vscode.ThemeIcon('key');
        item.tooltip = 'Click to enter your LoreFountain Pro license key';
      }
      return item;
    },
    getChildren: () => [options.message],
  };
}

/**
 * What the free tier hands the pro module at activation — mirrors
 * `lorefountain-pro`'s own `ProActivationContext`, duplicated here rather
 * than imported since that repo isn't always present (see below). Only
 * genuine runtime state goes through this — a pure function/type from the
 * free tier (`extractScenePresence`, `IndexStore`, etc.) is something the
 * pro module can just import directly via a relative path reaching into
 * `../../src/...`, since it's always built nested inside this repo, never
 * standalone.
 */
interface ProActivationContext {
  extensionContext: vscode.ExtensionContext;
  outputChannel: vscode.OutputChannel;
  getStoreForFolder: (folder: vscode.WorkspaceFolder) => IndexStore | undefined;
  /** Fires whenever any workspace folder's index changes, so the pro module can refresh its own views. */
  onIndexChanged: vscode.Event<void>;
}

interface ProModule {
  activate(ctx: ProActivationContext): void;
}

/**
 * Load the compiled paid-tier bundle (`dist/pro.js`), if present. Built
 * from the private `lorefountain-pro` repo, consumed here as a git
 * submodule (`pro/`) — a build with no access to that repo simply never
 * produces this file (see `esbuild.js`), and this returns `undefined`
 * exactly as if no pro module existed, never throwing.
 */
function loadProModule(): ProModule | undefined {
  try {
    // A static `import` would make esbuild try to resolve dist/pro.js at
    // bundle time, defeating the whole point — it may genuinely not exist.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require(path.join(__dirname, 'pro.js')) as ProModule;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'MODULE_NOT_FOUND') return undefined;
    outputChannel.appendLine(`[LoreFountain] Pro module failed to load: ${errorMessage(err)}`);
    return undefined;
  }
}

/**
 * Called by VS Code when the extension is deactivated. Disposes every
 * per-folder index (closing its sql.js database and file watcher) and any
 * registered providers, then makes one best-effort, fire-and-forget attempt
 * to flush any queued telemetry — VS Code gives a deactivating extension
 * only a short window, so this is never awaited and never guaranteed to
 * finish; anything left over just sends on next activation instead (see
 * `telemetry/sendTelemetry.ts`'s doc comment — nothing is lost either way).
 */
export function deactivate(): void {
  for (const index of indexes.values()) {
    index.dispose();
  }
  indexes.clear();
  hoverRegistration?.dispose();
  completionRegistration?.dispose();
  if (cachedDeviceId) {
    void flushAndSendTelemetry(extensionContext, cachedDeviceId);
  }
}

/** Resolve the {@link IndexStore} for a document's workspace folder, if it has one. */
function findStoreForDocument(document: vscode.TextDocument): IndexStore | undefined {
  const folder = vscode.workspace.getWorkspaceFolder(document.uri);
  if (!folder) return undefined;
  return indexes.get(folder.uri.toString())?.store;
}

/** Resolve the {@link IndexStore} for a workspace folder directly (used by the TreeView). */
function findStoreForFolder(folder: vscode.WorkspaceFolder): IndexStore | undefined {
  return indexes.get(folder.uri.toString())?.store;
}

/**
 * (Re)register the hover and completion providers according to their current
 * `lorefountain.*.enabled` settings. Called on activation and whenever either
 * setting changes.
 */
function updateProviderRegistrations(): void {
  const config = vscode.workspace.getConfiguration('lorefountain');

  hoverRegistration?.dispose();
  hoverRegistration = config.get<boolean>('hover.enabled', true)
    ? vscode.languages.registerHoverProvider({ language: 'fountain' }, createFountainHoverProvider(findStoreForDocument))
    : undefined;

  completionRegistration?.dispose();
  completionRegistration = config.get<boolean>('completion.enabled', true)
    ? vscode.languages.registerCompletionItemProvider(
        [{ language: 'fountain' }, { language: 'markdown' }],
        createWikilinkCompletionProvider(findStoreForDocument),
        '[',
      )
    : undefined;
}

/**
 * Rename a legacy `world/OVERVIEW.md` to `overview.lf.md` (ADR-0048) on the
 * first run after an update, so existing projects pick up the `.lf.md`
 * convention without the writer doing anything. Never overwrites; reports a
 * conflict if both files exist. A failure (for example a read-only folder) is
 * logged and the legacy name keeps working, since every reader accepts both.
 *
 * @param folder - The workspace folder to migrate.
 */
async function migrateProjectDocumentNames(folder: vscode.WorkspaceFolder): Promise<void> {
  try {
    const { folders } = await getWorkspaceFolders(folder);
    const result = await migrateStoryOverviewName(folders.world);
    if (result.status === 'renamed') {
      outputChannel.appendLine(`[LoreFountain] Renamed ${result.from} to ${result.to} (the .lf.md convention for project documents).`);
      void vscode.window.showInformationMessage(
        `LoreFountain: renamed world/${path.basename(result.from)} to ${path.basename(result.to)}. LoreFountain's own project documents now end in .lf.md; nothing else changed.`,
      );
    } else if (result.status === 'conflict') {
      outputChannel.appendLine(
        `[LoreFountain] WARNING: both ${result.legacyPath} and ${result.currentPath} exist; using the .lf.md one. Merge them and delete the old OVERVIEW.md.`,
      );
    }
  } catch (err) {
    outputChannel.appendLine(`[LoreFountain] Could not rename OVERVIEW.md: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function addIndexFor(folder: vscode.WorkspaceFolder): Promise<void> {
  await migrateProjectDocumentNames(folder);
  try {
    const index = await WorkspaceIndex.create(folder, outputChannel, scriptDiagnostics);
    indexes.set(folder.uri.toString(), index);
    index.onDidChangeIndex(() => {
      treeProvider.refresh();
      scriptsTreeProvider.refresh();
      indexChangeEmitter.fire();
    });
    const summary = await index.rebuild();
    void maybeShowProjectSummary(extensionContext, folder, summary);
    void maybePromptProjectType(extensionContext, folder);
    void maybeOfferGeneratedFilesNotice(extensionContext, folder);
    void checkGitSafetyForFolder(folder);
  } catch (err) {
    outputChannel.appendLine(
      `[LoreFountain] Failed to initialize the index for "${folder.name}": ${errorMessage(err)}`,
    );
  }
}

/**
 * Runs the Spec §13.7 git-safety check for a workspace folder, scoped to
 * folders that already have a `scripts` or `world` folder on disk.
 */
async function checkGitSafetyForFolder(folder: vscode.WorkspaceFolder): Promise<void> {
  const { folders } = await getWorkspaceFolders(folder);
  const hasWorldOrScripts = (await pathExists(folders.scripts)) || (await pathExists(folders.world));
  await checkGitSafety(extensionContext, folder, hasWorldOrScripts);
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fsp.access(target);
    return true;
  } catch {
    return false;
  }
}

function disposeIndexFor(folder: vscode.WorkspaceFolder): void {
  const key = folder.uri.toString();
  indexes.get(key)?.dispose();
  indexes.delete(key);
}

async function rebuildAllWorkspaceIndexes(): Promise<void> {
  if (indexes.size === 0) {
    void vscode.window.showInformationMessage('LoreFountain: no workspace folder is open.');
    return;
  }

  let entityCount = 0;
  let glossaryCount = 0;
  let scriptCount = 0;
  for (const index of indexes.values()) {
    const summary = await index.rebuild();
    entityCount += summary.entityCount;
    glossaryCount += summary.glossaryCount;
    scriptCount += summary.scriptCount;
  }

  void vscode.window.showInformationMessage(
    `LoreFountain: indexed ${entityCount} entities, ${glossaryCount} glossary terms, and ${scriptCount} scripts. ` +
      'See the "LoreFountain" output channel for details.',
  );
}

/**
 * Scaffold a workspace folder's standard folder structure (Spec §5) and write
 * a default `lorefountain.config.json` if one doesn't already exist. This is
 * the bootstrap path for a brand-new project with no config file and no
 * `.fountain` script yet — reachable via the Command Palette even before the
 * extension would otherwise activate.
 *
 * Never touches anything outside `world/` (and its `glossary`/`timeline`/
 * `notes` subfolders), `scripts/`, `imports/` (created empty, never written
 * into again — Spec §13.5's drop-zone is user-owned), `assets/` (also
 * created empty — the manifest files under it are entirely hand-authored,
 * opt-in, never scaffolded), and the root config file. If `world` or
 * `scripts` already exists — a workspace pointed at an
 * existing project, not a blank one — this asks before proceeding, since
 * LoreFountain didn't create that folder and shouldn't silently assume
 * ownership of whatever's already in it (the project owner, 2026-07-24).
 */
async function initializeWorkspace(): Promise<void> {
  const folder = await pickTargetWorkspaceFolder();
  if (!folder) return;

  const { folders } = await getWorkspaceFolders(folder);

  const existingFolders = await detectExistingCoreFolders(folders.world, folders.scripts);
  if (existingFolders.world || existingFolders.scripts) {
    const names = [
      existingFolders.world ? path.basename(folders.world) : undefined,
      existingFolders.scripts ? path.basename(folders.scripts) : undefined,
    ].filter((name): name is string => name !== undefined);

    const proceed = 'Use Existing Folder(s)';
    const choice = await vscode.window.showWarningMessage(
      `LoreFountain found an existing "${names.join('" and "')}" folder in "${folder.name}". ` +
        "LoreFountain never touches anything outside its own folders — proceeding will index what's already there and add only what's missing (a config file, agent instructions and a validator for AI coding tools, READMEs, a Story Overview template, and any of glossary/timeline/notes/imports/assets that don't exist yet).",
      { modal: true },
      proceed,
    );
    if (choice !== proceed) return; // cancelled — nothing written
  }

  await Promise.all(
    [folders.scripts, folders.world, folders.glossary, folders.timeline, folders.notes, folders.imports, folders.assets].map(
      (dir) => fsp.mkdir(dir, { recursive: true }),
    ),
  );
  const wroteConfig = await writeDefaultConfigIfAbsent(folder.uri.fsPath);

  const resourcesPath = path.join(extensionContext.extensionPath, 'resources');
  const folderNames = {
    world: path.relative(folder.uri.fsPath, folders.world) || 'world',
    scripts: path.relative(folder.uri.fsPath, folders.scripts) || 'scripts',
    imports: path.relative(folder.uri.fsPath, folders.imports) || 'imports',
    assets: path.relative(folder.uri.fsPath, folders.assets) || 'assets',
  };
  await scaffoldAgentFilesIfAbsent(resourcesPath, folder.uri.fsPath);
  await scaffoldReadmesIfAbsent(resourcesPath, folder.uri.fsPath, folderNames, folder.name);
  await scaffoldStoryOverviewIfAbsent(resourcesPath, folders.world, folder.name);

  const existingIndex = indexes.get(folder.uri.toString());
  if (existingIndex) {
    await existingIndex.rebuild();
  } else {
    await addIndexFor(folder);
  }

  void vscode.window.showInformationMessage(
    wroteConfig
      ? `LoreFountain: initialized "${folder.name}" — created lorefountain.config.json and the standard folders.`
      : `LoreFountain: standard folders ensured for "${folder.name}" (lorefountain.config.json already existed).`,
  );

  // A brand-new project is asked for its type straight away (ADR-0051). An existing config that
  // already has one is left alone; one without is asked by `maybePromptProjectType` as usual.
  if (wroteConfig) await askProjectType(extensionContext, folder);
  // Once per project (flagged in workspace state), so the index build's call and this one never both show.
  await maybeOfferGeneratedFilesNotice(extensionContext, folder);
}

/** Open the settings webview panel for a target workspace folder, refreshing the World tree after a save. */
async function openSettings(): Promise<void> {
  const folder = await pickTargetWorkspaceFolder();
  if (!folder) return;
  openSettingsPanel(folder, () => treeProvider.refresh());
}

/** Resolve which workspace folder a workspace-scoped command should target. */
async function pickTargetWorkspaceFolder(): Promise<vscode.WorkspaceFolder | undefined> {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    void vscode.window.showErrorMessage('LoreFountain: open a folder or workspace first.');
    return undefined;
  }
  if (folders.length === 1) {
    return folders[0];
  }
  return vscode.window.showWorkspaceFolderPick({ placeHolder: 'Select a workspace folder to initialize' });
}

/** Extract a message from an unknown thrown value. */
function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
