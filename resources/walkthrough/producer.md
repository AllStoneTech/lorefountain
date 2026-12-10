# From Script to Episode (Coming Soon)

Everything you write in LoreFountain is already production data:

- **`SHOT:` lines and `[tags]`** become a shot list, saved beside each
  script as a `.shots.json` file.
- **Cues** (sound, music, transitions) become a cue sheet in `.cues.json`.
- **Comic pages and panels** become `.pages.json`, with lettering and word
  counts.
- **Characters, pronunciations and the Story Overview** describe who
  speaks, how names are said, and the tone of the whole story.

**LoreFountain-Producer** is a separate app, coming soon, that reads these
files and turns them into narrated video, audio drama and narrated comics.
You bring your own model and voice keys, every run has a spending cap, and
nothing is saved to your project until you approve it.

A narrated episode can also carry a **Presenter Band**: your presenter in a
strip along the bottom of the video, with the shot pictures above and the
spoken words scrolling beside the presenter as the narration plays. The
presenter is an animation, never live video, and needs no paid lip-sync
service. Presenter videos go in `assets/presenter/`.

If you work with an AI assistant, the project's `AGENTS.md` tells it which
files belong to the Producer and points it to the Producer's own guide.

LoreFountain itself doesn't change: it stays a writing tool with no AI
features, and you never need Producer to use it.

[Learn more and join the waitlist](https://www.allstonetech.com/lorefountain/producer?source=lorefountain)
