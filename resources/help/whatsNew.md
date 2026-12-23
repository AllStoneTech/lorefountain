# What's New in LoreFountain 1.2

## Characters that change over the story

A version in the Asset Manifest editor can now say where it starts: an
episode (`2x01`), a scene (`2x01/4`) or a Timeline event. Every scene from
then on uses it. For a flashback, `VERSION: MARA 1` shows another version
for the rest of that scene. LoreFountain warns about a version number the
character doesn't have, and a start it can't place.

## Open in Producer

The camera button at the top of the World view opens your project in
LoreFountain-Producer, if it's installed, or offers the page to get it.

## Apply Producer Shot Plan

If you use LoreFountain-Producer, its Shot Planner can propose where the
shots change in scenes you wrote without `SHOT:` lines. The Producer uses
an approved list without touching your script; **LoreFountain: Apply
Producer Shot Plan** writes it into the script as `SHOT:` lines when you
want them there, after showing you each change.

## Tag All Shots

Every `SHOT:` line is now expected to carry a `[tag]`. An untagged shot is a
warning, and so is a scene whose opening has no `SHOT:` line to carry one.
**LoreFountain: Tag All Shots** (also a quick fix) writes IDs such as
`[1x03-04-02]` for this script or the whole project, after showing you the
changes. A tag is written once and never changes, so adding a shot later
renumbers nothing. A scene that opens with only sound cues isn't flagged.

## Looks: who's wearing what

`LOOK: MARA hospital-gown` puts a character in one of their `looks` from
`characters.json` until their next `LOOK:` line. Every script also gets a
generated `<script>.breakdown.json`: each scene's cast and their looks,
locations, props, sounds and on-screen text.

## On-screen text

`SUPER:`, `TITLE CARD:` and `CHYRON:` lines, each with an optional `[tag]`,
are highlighted, have snippets, and are carried into the shot sidecar.

## Cue extensions

`(V.O., FILTERED — not Lucien)` under a character cue is now a warning. The
quick fix moves `V.O.`, `O.S.`, `O.C.` and `FILTERED` onto the cue line,
where Fountain expects them, and keeps the rest as a parenthetical.

## Coming soon: LoreFountain-Producer

Your shots, cues, panels and pronunciations already describe a production.
LoreFountain-Producer, a separate desktop app coming soon, will turn them
into narrated video, audio drama and narrated comics. LoreFountain itself
keeps no AI features. [Learn more and join the waitlist](https://www.allstonetech.com/lorefountain/producer?source=lorefountain).

## Also in 1.2

- Continuity Overview lines are clickable (Pro).
- **Check for LoreFountain File Updates** reviews each file on its own, so
  one failing file no longer stops the rest.
- A one-time note says which files LoreFountain regenerates and don't need
  to be kept in version control, with an offer to add them to an existing
  `.gitignore`.

# Also new since 1.0: LoreFountain 1.1

## Shot maps: link every shot to its image

A `SHOT:` line can now carry a **`[tag]`**, the same kind of handle sound
cues already use:

```
SHOT: [1x01-basement-wide] WIDE, establishing — LUCIEN's basement office
SHOT: [archive-ident] WIDE, abstract — the recurring ident
```

The tag points into a new file, `assets/manifests/shots.json`, which says
which still or clip fills that shot (and, for a still, how it should move).
Prefix an episode's shots with its production code (`1x01-...`), leave the
prefix off shots you reuse across episodes, and never put scene or shot
numbers in a tag — those change whenever you insert a shot.

Every script with shots also gets a `<script-name>.shots.json` file next to
it, rebuilt on every save: each shot's lines, what's heard in it, who and
what it mentions, and the cues that start in it. It's there for video tools;
you never need to edit it.

## Two kinds of pause

- **A character's own pause** stays a parenthetical in their dialogue:
  `(beat)`, `(pause)`, `(long beat)`...
- **A pause in the scene** is a new line: `PAUSE:`, or `PAUSE: 2s` with a
  length.

## Quick fixes for script formatting

Script problems now show in the **Problems** panel and as squiggles in the
editor, not only in the LoreFountain output.

The most common one: in Fountain, a blank line ends a character's speech.
A `(beat)` after a blank line, and everything after it, is read as action,
so every Fountain tool shows it that way. Put your cursor on the warning and
press **Ctrl+.** (**Cmd+.** on a Mac) for a one-click fix:

- **Join to the previous speech** removes the blank line.
- **Re-cue the speaker** adds `NAME (CONT'D)` when a `SHOT:` or other line
  has to sit in the middle of the speech.
- **Replace with PAUSE:** turns a standalone `Beat.` line into a scene pause.

**Fix All Script Formatting Issues** (Command Palette) applies every safe fix
across your project at once. You'll see each change in a preview first and
can untick any you don't want; nothing changes until you apply it.

## What kind of project is this?

LoreFountain now asks, once per project, what you are writing: a feature
screenplay, a TV series, a **serialized universe** (a long-running series
whose arcs carry across seasons), an audio drama, a comic, a novel, or a
tabletop campaign. Your answer is saved as one line, `project_type`, in
`lorefountain.config.json`; nothing else in the file changes. It records and
recommends. It never switches anything off. Skip the question and you are not
asked again on your own. Change it any time with **LoreFountain: Set Project
Type**, and read what each type means in **Project Type: What It Means**.

## Also

- **A Fountain syntax tutorial and quick reference**: every Fountain
  element and every LoreFountain convention, with an example of each. Open
  it with **LoreFountain: Fountain Syntax: Tutorial and Quick Reference**,
  or from the **…** menu on the Scripts view or any open script.
- **Check for LoreFountain Updates** is now in the Command Palette, and at
  the bottom of the World view's **…** menu with the other update items.
- Line numbers after long action blocks are now correct, which also fixes
  where cues land in the Pro Cue Sheet and BBC Radio Script exports.
- This page opens by itself once after each feature update. You can turn
  that off in Settings: **LoreFountain › Notifications**.

Reopen this page any time from the World view's **…** menu → **What's New**,
or with **LoreFountain: What's New** in the Command Palette.
