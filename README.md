# Workflow [Experimental]

A bb plugin page for delegating work and keeping track of it.

- **Inbox** in three sections: Needs you, In progress, Done. Only root threads
  appear; sub-threads roll up under their root. An item leaves Needs you only
  when you act on it: reply, mark it done, archive it, or its PR merges or closes.
- **New task**: describe the work in a sentence. A cheap, fast dispatcher agent
  picks the project, provider and model, and starts the work with
  `bb thread spawn`.
- **Thread view**: bb's own live chat, with status, branch and PR in the header.

Product notes are in [PRODUCT.md](PRODUCT.md); early mockups are in
[docs/mockups](docs/mockups).

## Install

```sh
npm install
bb plugin install ~/code/bb-plugins/bb-plugin-workflow --yes
```

Reinstall after changes, or run `bb plugin dev .` to rebuild and reload on save.

## Settings

Settings → Workflow: the dispatcher's provider and model (bb's own picker) and
its instructions (Markdown, with a preview).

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
- `app.tsx`: the page, settings section, commands and icons.
- `lib/inbox.ts`: the rules that sort threads into the three sections.
- `components/workflow/`: inbox, thread detail, compose view and settings.
