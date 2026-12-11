# Workflow [Experimental]

A bb plugin page for delegating work and keeping track of it.

- **Inbox** in three sections: Needs you, In progress, Done. Only root threads
  appear; sub-threads roll up under their root. An item leaves Needs you only
  when you act on it: reply, mark it done, or archive it. Only you move a thread
  to Done; a PR that merges or closes never does it for you.
  A new unread reply brings a done item back, so an old "done" can't hide a new
  question. Sub-threads don't interrupt you: their parent handles them.
  A thread that's idle but still running a background command stays in In
  progress unless it has a question for you.
- **New task**: describe the work in a sentence. A cheap, fast dispatcher agent
  picks the project, provider and model, and starts the work with
  `bb thread spawn`. If you already know the project, pick it: the dispatcher
  still routes the work (and chooses the model) but doesn't reconsider the
  project. "Choose model" skips the dispatcher: the work starts directly in
  the chosen project (Personal if none) with that provider and model, as a
  normal thread that shows up in the inbox like any other.
- **Pinned**: pinned threads (bb's own pin, from a row's menu) sit in a
  Pinned section above everything else, in both layouts and in the sidebar
  inbox, in bb's pin order, and leave their usual place. In the workstream
  layout you can pin a workstream too (the pin button on its row, on hover);
  pinned workstreams lead the section. bb can't pin a thread section, so this
  pin is the plugin's own. A workstream whose one thread is pinned shows just
  that thread's row.
- **Workstreams**: group threads by what they're for ("Verse", "Passkeys").
  A workstream is one of bb's own thread sections, so `bb thread section`
  and `--section` on `bb thread spawn` / `update` manage them too. The layers
  button in the inbox header switches to a workstream layout with the same
  three status sections: each open workstream is one row in the most urgent
  section of its threads (the board's column rule), showing its name, its
  note, its counts ("2 need you · 1 working") and the latest activity time;
  threads in no workstream are ordinary rows in their own section, "New
  workstream" stays at the top, and closed workstreams stay in a collapsed
  "Closed" section below. Clicking a workstream row opens a resizable
  column beside the thread you were on: its name, note and counts, Close once
  everything is done or Reopen, and its threads grouped Needs you / In progress
  / Done. Picking a thread opens it in the main pane and the column stays until
  you close it (its X). The sidebar inbox shows the same rows, and a workstream
  row there opens the same column. On a phone the workstream is its own screen. Move
  a thread from its row menu. New task has a workstream picker: Auto lets the
  dispatcher file the work (or send it to a thread already in that
  workstream), or pick one, or name a new one. A new thread or reply in a
  closed workstream reopens it.
- **Board**: a second page, next to Workflow, with every open workstream as a
  card in Needs you, Working or Done: the most urgent column of its threads.
  A card shows the workstream's note, its counts and one line per thread
  (click to open it on the Workflow page). A settled card offers Close. Threads
  in no workstream make one "No workstream" card.
- **Images**: paste or drop screenshots (or files) onto the New task box. They
  upload through bb's attachment pipeline and travel with the delegation, so
  the worker thread sees the image. The dispatcher passes them on with
  `bb thread spawn --image`.
- **Pull requests**: every PR a thread opened (from its own `gh pr create`
  or `dev pr open` runs), not just the one on its current branch, with state read through your
  `gh` login. Inbox rows show one PR's number and state, or "N PRs" with a dot
  per PR in its state's color.
- **Thread view**: bb's own live chat, under a header with status, details
  (project, branch, agent, when it started, what routed it) and its PRs,
  and a Threads tab in bb's side panel (show or hide it) with the thread's family:
  the dispatcher that routed it, its parents and every sub-thread. Any of them
  opens in place; back and forward work as usual.
- **Archived**: archived roots in a section below Done that starts collapsed.
  A dispatcher is archived once it hands off but also hidden, so it stays out
  of the Archived section and bb's own archived list; its workers link back to
  it from their thread view ("Routed by → Dispatcher").

Product notes are in [PRODUCT.md](PRODUCT.md); early mockups are in
[docs/mockups](docs/mockups).

- **On a phone** (narrower than 768px): one screen at a time. The inbox, a
  thread or New task, each with Back to the inbox. A thread's details and PRs
  fold under "Details", archive and Mark done are in the long-press menu, and
  the hover-only controls (PR card, row Archive button) are left out.

- **Sidebar inbox (experiment)**: the inbox can stand in for bb's sidebar
  thread list, so it stays beside any page. Rows open in Workflow, or in bb's
  own thread view (Settings → Workflow → Sidebar inbox); the page drops its own
  inbox column while it's showing. Turn it on or off under Settings →
  Appearance → Sidebar, or with
  `bb settings ui set sidebar.threadListProvider '"workflow/inbox"'`.

## Install

```sh
npm install
bb plugin install ~/code/bb-plugins/bb-plugin-workflow --yes
```

Reinstall after changes, or run `bb plugin dev .` to rebuild and reload on save.

## Settings

Settings → Workflow: the dispatcher's provider and model (bb's own picker) and
its instructions (Markdown, with a preview). The "New task" model override
starts from the dispatcher's model and is chosen per task, not saved.

## Shortcuts

bb commands, listed in the palette (⌘⇧P) and rebindable in Keyboard settings:

| Keys | Action |
| --- | --- |
| ⌘⌥N | New task |
| ⌘⌥J / ⌘⌥K | Next / previous inbox item |
| ⌘⌥E | Mark done |
| ⌘⌥B | Show or hide the inbox |
| ⌘⌥F | Search the inbox |

In the inbox list, J/K or ↑/↓ move; Esc closes a thread.

## Layout

- `server.ts`: dispatch, done state, dispatcher config, linking dispatchers to the threads they start.
- `server/pull-requests.ts`: finds the PRs each thread opened and reads their state.
- `lib/contract.ts`: the RPC contract and schemas shared by server and app.
- `app.tsx`: the page, settings section, commands and icons.
- `lib/inbox.ts`: the rules that sort threads into the three sections.
- `components/workflow/`: inbox, thread detail, compose view and settings.
