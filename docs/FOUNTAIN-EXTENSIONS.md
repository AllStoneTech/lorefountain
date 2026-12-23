# LoreFountain's Fountain Extensions

The single reference for everything LoreFountain adds to [Fountain](https://fountain.io/) 1.1. For a tutorial with examples, see `resources/help/fountainSyntax.md`. For why each choice was made, see `docs/DECISIONS.md` (ADR-0023, ADR-0038, ADR-0040).

## Principle

LoreFountain **extends Fountain and never changes it** (ADR-0040).

- Every extension below is either an ordinary action line, a Fountain note, or an unrecognized title-page key. Any other Fountain tool reads a LoreFountain script as valid Fountain.
- A script that doesn't follow the spec is parsed exactly as Fountain parses it. LoreFountain adds a note in the Problems panel and never guesses what the writer meant.
- Nothing inside a boneyard (`/* ... */`) is read as data.

## Summary

| Extension | Syntax | Built on | Introduced |
|---|---|---|---|
| Shot | `SHOT: <description>` | Action line | 0.x (shot list), tags/sidecar in 1.1.0 |
| Shot details | `POSE:`, `LIGHT:`, `DURATION:` | Action line | 0.x |
| Comic page and panel | `PAGE: <label> (<modifiers>)`, `PANEL: [tag] <description>` | Action line | 1.1.0 (ADR-0043; the panel `[tag]` ADR-0046) |
| Comic lettering and layout | `CAPTION:`, `LAYOUT:` (with `SFX:`, dialogue, `SHOT:`, `POSE:`, `LIGHT:`) | Action line, dialogue | 1.1.0 (ADR-0043) |
| Comic camera move | `MOVE: slow zoom in` (and `DURATION:` inside a panel) | Action line | 1.1.0 (ADR-0046) |
| Scene pause | `PAUSE:` or `PAUSE: 2s` | Action line | 1.1.0 |
| Sound cues | `SFX:`, `MUSIC:`, `AMB:` | Action line | 0.x |
| On-screen text | `SUPER:`, `TITLE CARD:`, `CHYRON:` | Action line | after 1.1.0 (Core) |
| Look | `LOOK: CHARACTER label` | Action line | after 1.1.0 (Core) |
| Version for a scene | `VERSION: CHARACTER n` | Action line | Core 0.6.0 (Core ADR-0012) |
| Tag | `[tag]` after the colon of `SHOT:`, `SFX:`, `MUSIC:`, `AMB:`, `SUPER:`, `TITLE CARD:`, `CHYRON:` | Text within an action line | cues 1.0.0, shots 1.1.0 |
| Entity link | `[[Name]]` | Fountain note | 0.x |
| Episode keys | `Order:`, `Production Code:` | Title-page key | 0.x (ADR-0023) |

## Convention lines

A convention line is an action line that starts, in capitals and at the start of the line, with a keyword and a colon: `SHOT:`, not `Shot:` or `SHOT :`. Anything else is ordinary action. It may start with Fountain 1.1's forced-action `!` (`!SHOT: CLOSE-UP`; Core ADR-0005).

- Convention lines belong in the action, never in the middle of a speech. Interrupting a speech splits it: the speech ends, the convention line follows, and the speaker is re-cued with `(CONT'D)`. The quick fix does this automatically.
- An all-caps convention line with a blank line above and text directly under it is read by Fountain as a character cue. LoreFountain still understands it, but other apps would print it as a speaker, so it is a `misread-as-character` warning. Start it with `!` (the preferred quick fix, and the one Fix All uses), keep a lowercase word in the line, or leave a blank line after it.

### Shots

- `SHOT:` starts a shot. The description is free text; there is no fixed vocabulary.
- `POSE:`, `LIGHT:` and `DURATION:` add details to the current shot, until the next `SHOT:` or scene heading. A detail line with no shot before it in the scene is ignored. If a detail repeats within a shot, the last one wins.
- Shots are numbered within each scene from 1. Material before a scene's first `SHOT:` belongs to an unnumbered shot 0.
- `DURATION:` is stored exactly as written. If it contains a number of seconds (`4s`, `2.5 sec`, `about 3 seconds`), the shot map also records the number.
- Output: the derived `<script>.shots.json` sidecar, rebuilt on every save and never hand-edited.

### Comic pages and panels

The full decision record is ADR-0001 in LoreFountain-Core (`docs/DECISIONS.md`); ADR-0043 here covers the extension's side.

- `PAGE: <label> (<modifiers>)` opens a page. The label is a number (`7`), a range (`2-3`, a spread) or free text (`INSIDE FRONT COVER`). Trailing `(...)` holds comma-separated modifiers, case-insensitive: `SPLASH`, `SPREAD`, `TURN`; others are kept and ignored. A bare `PAGE TURN` line is not recognized (it would be a character cue); write `PAGE: 6 (TURN)`.
- `PANEL: <description>` opens a panel on the current page and is numbered 1.. by position. Panels before any `PAGE:` belong to an implicit page 0.
- `CAPTION: text` or `CAPTION (SPEAKER): text` is a narration box. `SFX: text` is a lettered effect. A character cue with dialogue is a balloon (`O.P.`/`O.S.` set off-panel, `^` dual dialogue sets simultaneous). `LAYOUT:` is free text on the open panel, or on the page before its first panel. `SHOT:`, `POSE:`, `LIGHT:` and plain action inside a panel are art direction.
- A page is not a scene: scene headings neither open nor close a page or panel, and each panel records the scene in effect where it opens. A script is a comic when it has at least one `PAGE:` line outside a boneyard.
- `SFX:` in a comic panel is lettering only by default (ADR-0044): it is not written to `.cues.json` and its `[tag]` is not checked against `audio.json`. The project setting `comic.sfxAsCue: true` makes it both, for a narrated or motion comic. `MUSIC:` and `AMB:` are always cues, and a script with no `PAGE:` line is unaffected.
- Words count balloons and captions only; sound effects and parentheticals are not counted.
- Output: the derived `<script>.pages.json` sidecar (`schema_version` 1), rebuilt on every save and never hand-edited, written only for a script with an explicit `PAGE:` and removed when the pages go.

### Narrated comics: panels as shots

ADR-0046 here, ADR-0003 in LoreFountain-Core. A narrated ("motion") comic is made by deriving a normal shot map from the panels, so LoreFountain-Producer needs no change. Off by default; the project setting `comic.panelsAsShots: true` turns it on.

- `PANEL: [harbor-wide] Wide shot of the harbor.` An optional `[tag]`, written like a `SHOT:` tag, names the panel (and its art in `shots.json`). Without one the tag is derived: `<production-code>-p7-2` (page 7, panel 2). Tags must be unique in a script (`duplicate-panel-tag`). A derived tag is positional, so tag any panel that has art.
- `DURATION: 5s` inside a panel is read like a shot's duration. `MOVE: slow zoom in` inside a panel is a camera-move hint (`MOVE:` is a comic keyword, read only in comic scripts), mapped to the Producer's motion vocabulary where recognized. `PAGE: 7 (TURN)` marks the page's first panel as a page-turn reveal (`pageTurn`).
- With the setting on, a comic script with no `SHOT:` lines gets `<script>.shots.json`: one shot per panel, balloons as spoken lines, a caption as a voice-over line (`caption: true`) for its `CAPTION (SPEAKER):` speaker or the speaker `NARRATOR`, `MUSIC:`/`AMB:` inside the panel as cues, and a lettered `SFX:` as a cue only with `comic.sfxAsCue`.
- A script that has any `SHOT:` line keeps its own shots; its panels are not derived (note `panels-not-derived`). A script with no `PAGE:` line is unaffected, and with the setting off nothing changes.

### Scene pauses

- `PAUSE:` is a pause in the scene that belongs to no character. An optional length is read like a `DURATION:`.
- A character's own pause stays a parenthetical in their speech: `(beat)`, `(a beat)`, `(long beat)`, `(pause)`, `(a pause)`, `(long pause)`, `(silence)`.
- Plain action such as `Beat.` stays action. LoreFountain reports an informational note (`bare-pause-line`) suggesting `PAUSE:`.

### Looks

- `LOOK: MARA school uniform` puts a character in a look (wardrobe) from that line until their next `LOOK:` in the same script, across shots and scenes.
- The character is the longest character name or alias the line starts with (`LOOK: DR. ADA OKAFOR lab coat`); a `-`, dash or `:` before the label is dropped, and the label's spaces are tidied.
- The label should be one of the character's `looks` in `assets/manifests/characters.json`. A label that isn't, when the character lists looks, is the warning `unknown-look` (checked in the full index build, not on every save). A character with no looks listed isn't checked, so a look can be written before its image exists.
- Output: the shot's `looks` (the lines written in it) and `activeLooks` (each character's look at the end of the shot) in `<script>.shots.json`, present only when a script uses `LOOK:`; and the per-script breakdown `<script>.breakdown.json`: for each scene, its cast with the looks they wear, locations, props, sounds and on-screen text. The breakdown is written beside the shot map, or alone for a script that has a `LOOK:` line but no `SHOT:`.
- `LOOK:` is production direction: the Pure Fountain export removes it with the shot lines.

### Versions

- A character's versions (`versions` in `assets/manifests/characters.json`, and the same for locations and objects) are their lasting changes: older, scarred, rebuilt. A version can say where it starts with `"from": "2x01"` (an episode's Production Code) or `"from": "2x01/4"` (a scene of it), or `"event": "<timeline-event-id>"` (it starts with the episode that event names in its `production_code`). The Asset Manifest editor has a field for each.
- A scene shows the latest version that has started by then. With no starts written, the highest version is used throughout, as before.
- `VERSION: MARA 1` shows a character in another version for the rest of that scene only, for a flashback or a dream. The number can be written `1`, `v1` or `version 1`. The character is read as for `LOOK:`.
- Output: the shot's `versions` (the lines written in it) and `activeVersions` in `<script>.shots.json`, present only when a script uses `VERSION:`, and each cast member's `version` in the breakdown.
- `VERSION:` is production direction: the Pure Fountain export removes it with the shot lines. It takes no tag.

### On-screen text

- `SUPER: Richmond, Virginia, 1894` is text over the picture, `CHYRON: DR. ADA OKAFOR - Linguist` is a lower-third caption, and `TITLE CARD: ACT ONE` is a title card.
- An optional `[tag]` right after the colon picks a text style: `SUPER: [place] Richmond, 1894`. The Producer maps the tag to `textStyles` in `producer.lfp.json`; with no tag, the style for the kind is used.
- Output: the shot's `onScreen` list in `<script>.shots.json`: `{ "kind": "super" | "titleCard" | "chyron", "tag"?, "text", "line" }`, in script order beside Fountain centered text (`kind: "centered"`). A line with no text writes nothing.
- The lines are ordinary screenplay action, so every export keeps them; only a `[tag]` is dropped when tags are off.
- An all-caps line with text directly under it is read by other Fountain apps as a character cue (`misread-as-character`); start it with `!` or leave a blank line after it.

### Sound cues

- `SFX:` a sound effect. `MUSIC:` a music cue. `AMB:` an ambience bed.
- A `MUSIC:` cue may begin with an optional **role** (`BED`, `STING`, `BRIDGE`, `SOURCE BED`), then an optional **timing** (`IN`, `OUT`). Any other word starts the description. A hyphen after them is optional.
- Output: the derived `<script>.cues.json` sidecar.

### Tags

- `LOOK:` takes no tag.
- A tag is `[tag]` directly after the colon of `SHOT:`, `SFX:`, `MUSIC:`, `AMB:`, `SUPER:`, `TITLE CARD:` or `CHYRON:`. On `MUSIC:` it comes before the role and timing.
- Characters: lowercase letters, digits and single hyphens. It can't start or end with a hyphen. Anything else, such as `[Door Slam]`, is part of the description.
- A tag is a stable handle into a manifest: `assets/manifests/shots.json` for shots and `assets/manifests/audio.json` for sound. On `SUPER:`, `TITLE CARD:` and `CHYRON:` it names a text style in `producer.lfp.json`, not a file. Cue tags are optional; a `SHOT:` line should carry one (an untagged shot is a warning, ADR-0054).
- Convention: prefix a tag used in one episode with its production code (`1x03-archive-wide`); leave the code off a tag reused across episodes. Never put scene or shot numbers in a tag you choose yourself. The one exception is a generated ID (`1x03-04-02`, from **Tag All Shots**), which records where the shot was when it was tagged and is never recomputed.
- `POSE:`, `LIGHT:`, `DURATION:` and `PAUSE:` take no tags.

## Entity links

`[[Name]]` is a Fountain note, so it never prints. LoreFountain also reads it as an explicit link to an entity or glossary term, for a mention it wouldn't otherwise recognize (a nickname, for example). Plain-text mentions of known names and aliases are found automatically.

## Title-page keys

| Key | Meaning |
|---|---|
| `Order:` | The episode's position in its season, a whole number from 1. Mutable. Without one, episodes sort by file name. |
| `Production Code:` | A permanent identifier: season number, `x`, then a two- or three-digit episode number (`1x03`, `12x105`). Never changes, even if the episode moves. |

- Both are written by the **New Script** command and are not meant to be typed by hand.
- `Title:` stays the first line, because the parser recognizes a title page only when its first key is a standard one.
- A value that can't be used is ignored with a warning.

## Checks

Reported in the Problems panel, the Output channel and `node agents/validate.js`.

| Check | Level | Meaning |
|---|---|---|
| `orphaned-parenthetical` | Warning | A parenthetical after a blank line, which Fountain reads as action |
| `unmapped-shot-tag` | Warning | A shot tag with no entry in `shots.json` |
| `shot-kind-mismatch` | Warning | A shot's mapped file kind (still or clip) doesn't suit the shot |
| Unmapped cue tag | Warning | A cue tag with no entry in `audio.json` |
| Duplicate `Order` in a season | Warning | Display falls back to file-name order |
| Production Code drift on save | Warning | A script's code changed between saves |
| Duplicate Production Code | Error | An identity collision; the validator exits 1 |
| `duplicate-page-number` | Warning | A page number used twice, an overlapping range, or a repeated text label |
| `page-out-of-order` | Warning | A page number lower than the one before it |
| `panel-before-page`, `content-outside-panel`, `missing-page-label` | Warning | A panel with no page, lettering outside a panel, or a `PAGE:` with no label |
| `duplicate-panel-tag` | Warning | A panel tag, written or derived, used by more than one panel in a script |
| `look-unknown-character`, `look-missing-label` | Warning | A `LOOK:` line that doesn't start with a known character, or has no look after the name; it is ignored |
| `unknown-look` | Warning | A `LOOK:` label that isn't one of the character's `looks` in `characters.json` |
| `version-unknown-character`, `version-missing-number` | Warning | A `VERSION:` line that doesn't start with a known character, or has no number after the name; it is ignored |
| `unknown-version` | Warning | A `VERSION:` number the character has no version for in `characters.json` |
| `version-start-format`, `version-start-unknown-script`, `version-event-unknown`, `version-event-no-script`, `version-two-starts` | Warning | A version's `from` or `event` in a manifest that can't be placed: not written like `2x01` or `2x01/4`, no script has that Production Code, no such Timeline event or the event names no episode, or both `from` and `event` given. Such a version is skipped when choosing |
| `misread-as-character` | Warning | An all-caps convention line (`SHOT: CLOSE-UP`, `PAGE: 7`) with a blank line above and text directly under it, which other Fountain apps read as a character cue |
| `panels-not-derived` | Note | `comic.panelsAsShots` is on but the comic has explicit `SHOT:` lines, so its panels are not turned into shots |
| `bare-pause-line` | Note | Plain action that looks like a scene pause |
| `ambiguous-location` | Note | A scene heading's place matches more than one entity |
| `unused-shot-tag` | Note | A manifest entry no script uses |
| `unforced-transition` | Note | A transition such as `FADE OUT.` that Fountain recognizes only with a leading `>` |
| `page-number-gap`, `empty-page`, `missing-panel-description`, `splash-multiple-panels`, `spread-without-range` | Note | Page-structure oddities in a comic script (with `comic.panelsAsShots` on, an empty panel description also means its derived shot has none) |
| `many-panels`, `many-balloons`, `long-balloon`, `long-panel-dialogue` | Note | Word-budget guidance, set per project by `comic.preset` and `comic.limits` (default `western`: over 9 panels on a page, 3 balloons in a panel, 25 words in a balloon, 35 words of dialogue in a panel; any limit can be off). Each note names the limit and preset that fired |

Notes never fail a validator run. The quick fixes and **Fix All Script Formatting Issues** handle the orphaned parenthetical, the bare pause line, the unforced transition and `misread-as-character` (a leading `!`, or a blank line after the line; Fix All uses the `!`).

## Keeping this file current

When a convention is added, changed or removed, update this file, `resources/help/fountainSyntax.md`, the changelog and an ADR together. Before adopting a new Fountain spec version, check its changelog against every convention above (ADR-0040).
