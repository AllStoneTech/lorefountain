<!-- lorefountain-docs-version: 9 -->
# LoreFountain — Script-Writing Reference

Read this before creating or editing any `.fountain` file under `scripts/`.

`scripts/` here means this project's actual scripts folder — check `AGENTS.md`'s "Folder names" section for how to find its real name if this project doesn't use the default.

## Standard Fountain, nothing more

Scripts are 100% standard Fountain — scene headings, character cues, dialogue, parentheticals, transitions. Nothing LoreFountain-specific is required to make linking to the world work, and scripts stay fully portable to any other Fountain tool.

LoreFountain *extends* Fountain with a few plain-English prefix lines (`SFX:`, `MUSIC:`, `AMB:`, `SHOT:`, `POSE:`, `LIGHT:`, `DURATION:`, `PAUSE:`, and for comics `PAGE:`, `PANEL:`, `CAPTION:`, `LAYOUT:`, `MOVE:`) written as ordinary action lines, but it never changes how standard Fountain is read. Follow the Fountain spec exactly; when a script breaks it, LoreFountain parses it the way Fountain does and warns, rather than guessing what was meant.

### Dialogue blocks and pauses

In Fountain a blank line ends a dialogue block. Keep a character's whole speech, including any parentheticals, together with no blank lines inside it:

```
MARA
I found it.
(beat)
It was down here the whole time.
```

If you put a blank line before `(beat)`, Fountain reads the `(beat)` and everything after it as action, not dialogue. Every Fountain tool will show it that way, and `node agents/validate.js` reports it as `orphaned-parenthetical`. If a `SHOT:` or other line has to interrupt a speech, end the dialogue block there and repeat the character cue with `(CONT'D)` afterwards:

```
MARA
I found it.

SHOT: [1x01-key-insert] INSERT, the Key on the workbench

MARA (CONT'D)
It was down here the whole time.
```

An all-caps convention line with a blank line above it and text directly under it (`SHOT: CLOSE-UP` with `POSE: MARA KNEELS` under it) is read by every other Fountain app as a character cue, with the lines under it as dialogue. LoreFountain still reads it correctly, but `node agents/validate.js` warns about it as `misread-as-character`. Start such a line with Fountain's forced-action `!` (`!SHOT: CLOSE-UP`): every Fountain app then reads it as action and doesn't print the `!`. A lowercase word in the line, or a blank line after it, also works. Don't add `!` to lines that don't need it.

There are two kinds of pause, and they're written differently:

- **A character's own pause** is a parenthetical inside their dialogue: `(beat)`, `(a beat)`, `(long beat)`, `(pause)`, `(a pause)`, `(long pause)` or `(silence)`. It's performance direction for that speaker.
- **A scene pause**, a silence that belongs to the scene rather than to anyone speaking, is a `PAUSE:` line with an optional length: `PAUSE:`, `PAUSE: 2s`, `PAUSE: long`. Don't write a bare `Beat.` action line for this; it stays ordinary action, and the validator notes it as `bare-pause-line`.

### Looks

`LOOK: CHARACTER label` puts a character in a wardrobe look from that line until their next `LOOK:` in the same script, across shots and scenes: `LOOK: MARA school uniform`. Use the character's name or alias and a label from their `looks` in `assets/manifests/characters.json` (the validator warns on one that isn't). Write it where the change happens, on its own line with a blank line after it (or start it with `!`), and only when the look changes: it carries forward on its own.

`VERSION: CHARACTER n` shows a character in another of their `versions` (in `characters.json`) for the rest of that scene only, for a flashback or a dream: `VERSION: MARA 1`. Lasting changes (older, scarred) aren't written in the script: the version says where it starts (`from` or `event` in the manifest).

### On-screen text

Text over the picture is written with `SUPER:` (a place and date, for example), `CHYRON:` (a lower third, usually a name and role) and `TITLE CARD:`. Each may take a `[tag]` right after the colon that names a text style (`textStyles` in `producer.lfp.json`); leave it off to use the default for the kind. Put each on its own line, with a blank line after it (or start it with `!`), so other Fountain apps don't read an all-caps line as a character cue. Don't use `> TEXT <` centered text for these: it stays a plain on-screen line with no kind.

```
SHOT: [1x01-richmond-wide] WIDE, the capitol at dawn

SUPER: [place] Richmond, Virginia, 1894

CHYRON: DR. ADA OKAFOR - Linguist
```

### Transitions

Fountain only recognizes a transition on its own when it's uppercase, has a blank line before and after, and ends in `TO:` (`CUT TO:`, `DISSOLVE TO:`). Any other transition, including `FADE IN:`, `FADE OUT.`, `FADE TO BLACK.` and `CUT TO BLACK.`, must start with `>` (`> FADE OUT.`), or other Fountain apps read it as action. The validator notes a missing `>` as `unforced-transition`.

Put extensions such as `V.O.`, `O.S.` or `FILTERED` on the character cue line (`THE ARCHIVE (V.O.) (FILTERED)`), not inside a parenthetical. Only cue-line extensions are recognized as extensions.

Do not write an extension as a separate parenthetical under the cue (`(V.O., reading)`, `(V.O., FILTERED — not Lucien)`). Fountain only reads extensions on the cue line, so the validator reports it as `cue-extension-parenthetical`. Move only the extension tokens up and keep the rest as an ordinary parenthetical:

```
THE ARCHIVE (V.O.) (FILTERED)
(not Lucien)
Hello.
```

A parenthetical of only extensions is removed; the extensions go before any `(CONT'D)`. A parenthetical like `(V.O. reading aloud)`, with no comma or dash after the extension, is ambiguous: the validator still reports it, but it is never rewritten automatically, so fix it by hand. The extension's quick fix and **Fix All Script Formatting Issues** do the safe cases.

## Folder structure: one folder per script

Each script gets its own folder, one level under an optional season folder: `scripts/Season 01/1x03-the-reveal/1x03-the-reveal.fountain`. Everything else about that episode — its cue and shot sidecars, and anything a writer drops in (audio, images, notes) — lives alongside it in that same folder. LoreFountain has no awareness of what those other files are; they're just along for the ride, the same as anything in `imports/`.

A project with no seasons at all can skip that layer: `scripts/1x01-pilot/1x01-pilot.fountain` is just as valid.

**Ask the writer to run "New Script" (Command Palette or the Scripts view's `+` button) instead of creating this structure by hand.** It's a VS-Code-only command — you can't invoke it yourself if you're working through file edits alone — and it does something you can't safely replicate: it counts existing episodes to assign the next `Order` and Production Code automatically, so those values never collide. If you must create a script file directly (no VS Code available at all), follow the folder pattern above and see the title-page fields below — but flag to the writer that you did this by hand so they can double-check the numbers.

## Title-page metadata: `Order` and `Production Code`

A script's standard Fountain title page (the `Key: Value` lines at the very top of the file, ending in a blank line — note it must start with `Title:` or another key Fountain itself recognizes, or none of these fields will be read at all) carries two fields beyond the usual `Title:`:

```
Title: The Reveal
Order: 3
Production Code: 1x03
```

- **`Order`** is this episode's position among its season's siblings — what the Scripts tree view sorts by, and what dragging an episode there rewrites. It's just a number; a writer (or you, if asked) can hand-edit it, but two episodes in the same season claiming the same `Order` is reported as a warning by `node agents/validate.js`.
- **`Production Code`** (`SxEE`, e.g. `1x03`) is meant to be permanent once assigned — real TV production convention: it can stay fixed even after broadcast order or a season assignment changes, specifically so *something* still uniquely identifies the episode no matter what else moves. **Never assign or change this value yourself.** If the writer asks you to renumber or reorganize episodes, leave `Production Code` alone and only touch `Order` (or ask the writer to use "New Script"/the Scripts view for anything new). Two scripts sharing a Production Code is reported as an *error* by the validator, not a warning — it's an identity collision, not just a display ambiguity.

## Linking to the world

Any entity or glossary term's name (or an alias) appearing anywhere in the script — a character cue, an action line, dialogue — is recognized and linked automatically. No special syntax is needed for this.

For a deliberate, explicit link (useful when you want to be unambiguous, or the name is a generic word), wrap it in double brackets: `[[Entity Name]]`.

If a script needs an entity that doesn't exist yet, create the entity file first (see `agents/world-builder.md`), then reference it in the script. Don't invent an entity inline in the script text without also giving it a proper file under `world/` — otherwise it's never indexed, linkable, or reusable elsewhere.

## The cue convention

Audio cues are ordinary action-line prose using a fixed prefix — type the prefix exactly as shown; a typo silently breaks extraction into the cue sidecar.

| Prefix | Meaning | Modifiers |
|---|---|---|
| `SFX:` | Sound effect | — |
| `MUSIC:` | Music cue | Role: `BED`, `STING`, `BRIDGE`, `SOURCE BED` — Timing: `IN`, `OUT` (both independent and optional; either, both, or neither may appear) |
| `AMB:` | Ambience/room-tone bed | — |

Examples: `SFX: metal groaning`, `MUSIC: STING - the reveal`, `MUSIC: BED IN - low, patient, unresolved`.

Every script's cues are parsed automatically into a `<script-name>.cues.json` sidecar file next to it. Never hand-edit that sidecar — it's regenerated from the script on every save (or by `node agents/validate.js` — see below) and any manual edit will be silently overwritten.

This convention is free to use in any project — extraction itself doesn't require a license. **Export Cue Sheet** (LoreFountain Pro), which turns these cues into a working session cue list, does.

### Tagging a cue: linking it to a specific asset

Any `SFX:`, `MUSIC:`, or `AMB:` cue can carry an optional `[tag]` immediately after the prefix — a stable, slug-shaped handle (lowercase letters, digits, and single hyphens only, e.g. `[kola-nuts-clatter]`) into `assets/manifests/audio.json`, which maps that exact tag to the actual licensed/generated file that fulfills it:

```
SFX: [kola-nuts-clatter] kola nuts clatter in a bowl as ORISHA drops one
```

Tag a cue when the writer wants the *same* sound design choice reused every time it recurs across the season, rather than a fresh pick or regeneration each time it appears — a recurring effect (a specific door creak, a character's specific ringtone) or a recurring music cue, not a one-off sound. Reuse the exact same tag string across every script where that same asset should apply; a typo creates a new, disconnected tag rather than erroring, so double-check against `assets/manifests/audio.json`'s existing keys (or ask the writer) before inventing a new one.

An untagged cue is completely normal — tag one only when asked, or when you can tell from context the writer wants this exact sound reused elsewhere. A tagged cue with no matching `assets/manifests/audio.json` entry is reported as a non-blocking warning by `node agents/validate.js`, never an error: the asset may simply not be sourced yet. Never invent or edit `assets/manifests/audio.json` yourself unless the writer explicitly asks — it's hand-authored production data, not something to guess at.

## The shot-list convention

A second, similar plain-English convention — for camera/pre-production breakdown rather than audio:

| Prefix | Meaning |
|---|---|
| `SHOT:` | Starts a new shot — freeform framing/angle/subject description (e.g. `WIDE`, `CLOSE-UP on SANGO`, `OTS`). Deliberately not a fixed vocabulary; shot types combine too freely for a clean enum. |
| `POSE:` | Character pose/action for the currently-open shot. Character names here get the same automatic linking as any other action-line text. |
| `LIGHT:` | Lighting description for the currently-open shot — write it prose/prompt-shaped, since it's meant to double as raw material for an external AI image generator later, not just a note to the crew. |
| `DURATION:` | A duration estimate for the currently-open shot, e.g. `4s`, `~5 seconds`. |

Shots are numbered sequentially within each scene (resetting at every scene heading) — `SHOT:` opens a new shot record; `POSE:`/`LIGHT:`/`DURATION:` set fields on whichever shot is currently open, last value wins if repeated. One of these lines with no `SHOT:` open yet is simply inert, not an error.

Example:
```
SHOT: WIDE, establishing
LIGHT: Cold blue rim light, deep shadow
DURATION: 4s

SHOT: CLOSE-UP on SANGO
POSE: SANGO grips the console, jaw tight
LIGHT: Warm key from below, motivated by the console glow
DURATION: ~3 seconds
```

This convention is free to use in any project — extraction itself doesn't require a license. **Export Shot List** (LoreFountain Pro), which turns these annotations into a CSV/Markdown pre-production breakdown, does.

### Tagging a shot: linking it to a still or clip

A `SHOT:` line can carry an optional `[tag]` right after the prefix, with exactly the same shape as a cue tag (lowercase letters, digits, single hyphens). It's the shot's stable handle into `assets/manifests/shots.json`, which maps the tag to the still or clip that fills the shot:

```
SHOT: [archive-ident] WIDE, abstract — the Archive Presence (recurring ident)
SHOT: [1x01-basement-wide] WIDE, establishing — LUCIEN's basement office
SHOT: MEDIUM, on LUCIEN
```

Every `SHOT:` line should carry a tag: an untagged one is a warning (`untagged-shot`), because per-shot data, files and takes are keyed by the shot's tag. Cue tags stay optional.

Two kinds of tag:

- **Generated IDs.** **LoreFountain: Tag All Shots** (also a quick fix on the warning) writes `<production code>-<scene>-<shot>`, such as `1x03-04-02` (scene 4, shot 2 of episode 1x03; shots before the first scene heading use scene `00`). The numbers say where the shot was *when it was tagged*, and nothing more: once written the tag is an ID and never changes, so inserting a shot later never renumbers its neighbours. A shot added later gets the next free number in its scene. Do not edit a generated tag to "fix" the numbers.
- **Hand-written names.** For a shot worth naming: prefix an episode-specific shot with the production code (`1x01-basement-wide`), and leave the prefix off a recurring shot used across episodes (`archive-ident`). The same tag in several scripts means the same asset. Do not put a scene or shot number in a name you choose yourself: numbers change when shots are inserted, which is exactly why shots are keyed by tag. (A generated ID is the one exception, because it is never recomputed.)

Rules for any tag: never overwrite or change an existing tag, never reuse one within a script (the tool will not generate a duplicate), and keep to the shape above. If you add `SHOT:` lines, write a tag on each, or leave them for **Tag All Shots**.

A scene with content before its first `SHOT:` line (or no `SHOT:` line at all, in a script that uses them) has an opening shot with no line to carry a tag: the validator warns (`untagged-implicit-shot`). Add a `SHOT:` line above that content; Tag All Shots does not insert lines for you.

Repeating a tag within one script is allowed for hand-written names (cutting back to the same image). A tagged shot with no `shots.json` entry is a non-blocking warning (`unmapped-shot-tag`): the image may not exist yet. As with `audio.json`, never create or edit `assets/manifests/shots.json` yourself unless the writer asks.

### The shot sidecar

Every script with at least one `SHOT:` line gets a `<script-name>.shots.json` sidecar next to it, regenerated on every save and never hand-edited; it's removed again if the script loses all its shots. For each shot it records the scene and shot number, the tag, the scene heading broken into parts (INT./EXT., setting, time of day, and any location entities the setting names exactly), the shot's line range, everything heard in it (dialogue with speaker and cue-line extensions, every parenthetical with its wording, both kinds of pause, lyrics, overlapping dual dialogue), its action blocks, its on-screen text (centered text), the transition at its end, each with its line number, the entities its own text mentions, and the line numbers of cues that *start* in it (pointers into `.cues.json`). Text in a scene before its first `SHOT:` is kept as shot 0, so nothing is lost. Downstream tools read this file instead of parsing Fountain.

If a scene heading's setting matches more than one location entity (two "Basement"s), it's left unresolved and noted as `ambiguous-location`. Give one of them a more specific name or alias rather than guessing.

### Comic scripts (pages and panels)

A comic-book script is still plain Fountain. Two more prefix lines give it structure, and everything else is ordinary Fountain. Use them only when the writer is making a comic or graphic novel; a script with no `PAGE:` line is not a comic and is read exactly as before.

| Line | Meaning |
|---|---|
| `PAGE: <label> (<modifiers>)` | Opens a page. The label is a number (`7`), a range for a spread (`2-3`) or free text (`INSIDE FRONT COVER`). Optional trailing `(...)` of comma-separated modifiers, case-insensitive: `SPLASH`, `SPREAD`, `TURN` (a page-turn reveal). Others are kept and ignored. |
| `PANEL: [tag] <description>` | Opens a panel on the current page; the text is the art direction. Panels are numbered 1.. per page by position, so never write the number. The optional `[tag]` is a lowercase slug in brackets, written exactly like a `SHOT:` tag (see "Narrated and motion comics" below). |
| `CAPTION: text` / `CAPTION (SPEAKER): text` | A narration box, optionally in a character's voice. One physical line. |
| `SFX: text` | A lettered sound effect, where the text is the lettering (`SFX: KRAAAW`). |
| Character cue + dialogue | A balloon. Cue extensions are kept; `(O.P.)` / `(O.S.)` mark it off panel; a parenthetical belongs to the speech it sits in. |
| `LAYOUT: text` | Free-text panel layout direction (for the open panel, or the page before its first panel). |
| `SHOT:`, `POSE:`, `LIGHT:` | Inside a panel: camera framing, pose and lighting for the artist. |
| `DURATION: 4s` | Inside a panel: how long the panel is held when the comic is narrated (same lenient parser as for shots). |
| `MOVE: slow zoom in` | Inside a panel: a camera-move hint for the art when it is shown as a still (`slow zoom in`, `slow zoom out`, `slow pan left`, `slow pan right`, `drift`, `held`). Only read in comic scripts. |
| plain action | More artist direction inside a panel. |

```fountain
INT. THE HARBOR - DAWN

PAGE: 7 (SPLASH)

PANEL: Wide shot of the harbor. WINONA stands on the pier.
POSE: Winona, arms folded

CAPTION: Dawn, 1925.

SFX: KRAAAW

WINONA (O.P.)
(whispering)
We should go.
```

Rules to follow:

- **A page is not a scene.** `PAGE:`/`PANEL:` never replace a scene heading. Keep real `INT.`/`EXT.` headings at each change of place or time (a scene heading does not open or close a page or panel); with none, the whole script is one scene.
- **Start `PAGE:` with `!` (or leave a blank line after it), and keep a lowercase word in `PANEL:` text.** Fountain reads an all-caps line with text directly under it as a character cue, so other Fountain apps would print `PAGE: 7` / `PANEL: ...` stacked as a speaker. LoreFountain still reads it correctly and warns: `misread-as-character`. `!PAGE: 7` forces the line as action in every Fountain app. Put each speaker in its own block with a blank line before the cue, and keep a speech and its parentheticals together (no blank lines, as above).
- **Do not write `PAGE TURN` as a line**: an all-caps line is a character cue. Write `PAGE: 6 (TURN)`.
- **`SFX:` is shared with audio only by opt-in.** In a comic panel (from a `PAGE:`/`PANEL:` forward) an `SFX:` line is lettering only: it goes in `.pages.json`, not in `.cues.json`, and a `[tag]` on it is not checked against `audio.json`. A project that makes a narrated or motion comic, where an effect is lettered and heard, sets `comic.sfxAsCue` to `true` in `lorefountain.config.json`; then comic `SFX:` lines are both. `MUSIC:` and `AMB:` are always audio cues. An `SFX:` before any `PAGE:`/`PANEL:`, and in any script with no `PAGE:` line, is an ordinary audio cue.
- **Word budgets are guidance, set per project.** The number of panels per page, balloons per panel, words per balloon and words per panel each produce an info note past a limit, and each note says which limit and preset fired. The limits come from a preset: `western` (the default: 9 panels per page, 3 balloons per panel, 25 words per balloon, 35 words per panel), `manga` (8 panels per page), `european` and `webtoon` (no panels-per-page check), or `custom` (no built-in limits). A project picks one in `lorefountain.config.json` and can override any single limit, or switch it off with `null`: `{"comic": {"preset": "manga", "limits": {"maxWordsPerBalloon": 30, "maxPanelsPerPage": null}}}`. The numbers are rules of thumb from writers' guides, not standards; follow the project's setting and keep lettering short. Do not edit `comic` settings unasked.
- `PAGE:` takes no `[tag]` (pages are identified by number). A `PANEL:` may take one, and should when the panel has art or recorded takes, because the default tag is positional (see below).

Every script with at least one `PAGE:` line gets a `<script-name>.pages.json` sidecar next to it, regenerated on every save and never hand-edited; it is removed again if the script loses all its pages. It holds each page (`index`, `label`, `number`, `modifiers`, `lines`) and each panel (`number`, `description`, `tag`, `durationText`/`durationSeconds`, `moveText`/`motion`, `pageTurn`, `shot`/`pose`/`light`/`layout`, `lettering` in reading order as balloons, captions and sound effects, `scene`, entity ids mentioned in the panel's direction text, and word counts), plus totals and the issues below. Never create or edit it yourself.

`node agents/validate.js` reports a comic script's totals (pages, panels, lettered words) and these checks, none of which fail the run. Warnings: `duplicate-panel-tag`, `duplicate-page-number` (also overlapping ranges and repeated text labels), `page-out-of-order`, `panel-before-page`, `content-outside-panel`, `missing-page-label`, `misread-as-character`. Notes: `page-number-gap`, `empty-page`, `missing-panel-description`, `splash-multiple-panels`, `spread-without-range`, `many-panels`, `many-balloons`, `long-balloon`, `long-panel-dialogue`. Fix the warnings before you finish. Renumbering pages is the writer's decision, so do not renumber unasked.

#### Narrated and motion comics (`comic.panelsAsShots`)

A narrated comic ("motion comic": panel art slides with voice and sound over it) goes to LoreFountain-Producer as a shot map **derived from the panels**. It is off by default; a project turns it on with `"comic": {"panelsAsShots": true}` in `lorefountain.config.json` (do not change `comic` settings unasked). When on, a comic script with **no `SHOT:` lines** gets a `<script-name>.shots.json` with one shot per panel; a script that has any `SHOT:` line keeps its own shots and its panels are not derived (info note `panels-not-derived`). A script with no `PAGE:` line is unaffected.

```fountain
PAGE: 7 (TURN)

PANEL: [harbor-wide] Wide shot of the harbor. WINONA stands on the pier.
DURATION: 5s
MOVE: slow zoom in
MUSIC: [dawn-theme] IN

CAPTION: Dawn, 1925.

WINONA (O.P.)
(whispering)
We should go.
```

- **Tag:** an explicit `PANEL: [harbor-wide]` names the shot. Without one the tag is derived from the production code, page and panel (`1x03-p7-2`, page 7 panel 2), unique within the script; inserting a panel renumbers the later default tags, so tag any panel that has art or takes.
- **Duration and move:** `DURATION:` becomes the shot's `durationText`/`durationSeconds`; `MOVE:` becomes its `motion` (a recognized move becomes `ken-burns-in`, `ken-burns-out`, `pan-left`, `pan-right`, `drift`, `parallax` or `none`; other text passes through as written). Both are ignored outside a panel.
- **Page turn:** the `TURN` modifier sets `pageTurn` on the first panel of that page (the reveal), a hold hint for the Producer.
- **Voice:** each balloon is a spoken line (speaker, extensions, text; parentheticals as directions). A `CAPTION:` is a voice-over line (`V.O.`) with `caption: true`, spoken by its `CAPTION (SPEAKER):` character, or by the speaker `NARRATOR` when plain.
- **Sound:** `MUSIC:` and `AMB:` inside a panel are the shot's cues. A lettered `SFX:` is a cue only when `comic.sfxAsCue` is true.
- A panel with no description is an info note (`missing-panel-description`) saying its derived shot has no picture description. Never edit the sidecar; it is regenerated.

## Adding cues and shots when asked

If the writer asks you to add SFX/MUSIC/AMB cues, SHOT/POSE/LIGHT/DURATION annotations, or PAUSE: lines to a scene — whether one you're writing fresh or one that's already there — write them directly using the conventions above, in the right place in the action. Choose values that fit what the scene already establishes: a `MUSIC:` cue's Role/Timing should match the moment's dramatic shape (a scene closing softly reads as `MUSIC: OUT`, a reveal reads as `MUSIC: STING`, a scene meant to run tense under dialogue reads as `MUSIC: BED IN`), and a `SHOT:`'s framing should match what the action already describes. This is the same editorial judgment you already use writing the action lines themselves — don't wait to be told the exact keyword for every cue, and don't ask the writer to fill them in themselves unless the scene genuinely doesn't give you enough to go on.

## Questions about scenes, presence, or dialogue

If the writer asks something like "which scenes have both X and Y in them" or "every line that mentions the reactor core," tell them to run LoreFountain's "Structured Search" command rather than trying to answer by grepping the scripts yourself — it uses the same scene/mention data the extension already tracks, and will be more reliable than a manual read-through. Likewise, if they want a dialogue-only transcript of a script (cues and action lines stripped, for accessibility or show notes), point them at "Export Transcript" instead of writing one by hand. Both only run inside VS Code — you can't invoke them yourself if you're working through file edits alone.

## Check your own work

After creating or editing any scripts, run `node agents/validate.js` from the project root (this also regenerates every script's cue, shot and page sidecars). It has no VS Code dependency. Fix anything it reports before telling the writer you're done.
