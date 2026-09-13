# Pensieve

Local, Git-backed second brain for notes, tasks, chats, and whiteboards.

Pensieve stores everything as plain Markdown in `vault/`. YAML frontmatter is the schema. Git is the database. There is no proprietary store and nothing to sync except the repo itself.

## Features

- **Flat vault** — every item is a `.md` file in `vault/`
- **Notes** — Markdown editor with live preview and Obsidian-style `[[wiki-links]]`
- **Tasks + Kanban** — `type: task` files with `todo` / `in_progress` / `done` status
- **Whiteboards** — infinite [tldraw](https://tldraw.dev) canvases stored as `type: diagram`
- **Agent sessions** — local Ollama chat, persisted as `type: chat` notes
- **Graph** — force-directed map of wiki-links across the vault
- **Git audit** — auto-commit on save, plus manual checkpoints
- **Desktop + TUI** — Electron shell and an Ink terminal UI

## Quick start

```bash
npm install
npm run dev
```

That starts the Express API on `http://localhost:3001` and the Vite client on `http://localhost:3000`.

| Script | What it does |
| --- | --- |
| `npm run dev` | API + web UI together |
| `npm run dev:server` | API only (`tsx watch`) |
| `npm run dev:client` | Vite only |
| `npm run build` | Typecheck + production bundle |
| `npm run tui` | Terminal UI (`tsx tui/index.tsx`) |
| `npx pensieve` | Same TUI via the `tui/cli.js` bin (requires `tsx`) |
| `npm test` | Unit tests (Vitest) |
| `npm run desktop` | Electron window (expects the API) |
| `npm run build:desktop` | Linux AppImage via electron-builder |

Optional: run [Ollama](https://ollama.com) on `localhost:11434` if you want the agent drawer and session view.

## Vault format

Every file is Markdown with YAML frontmatter:

```md
---
title: "Welcome to Pensieve"
type: note
status: active
createdAt: "2026-07-29T21:00:00Z"
updatedAt: "2026-07-29T21:00:00Z"
tags: ["pensieve", "guide"]
keywords: ["welcome"]
links: ["architecture.md"]
---

Link other files with [[architecture.md]].
```

`type` is one of `note`, `task`, `chat`, or `diagram`. The UI labels diagrams as **Whiteboards**.

Wiki-links (`[[filename.md]]`) are parsed on save and become graph edges plus backlinks.

### Tasks

```yaml
type: task
status: todo          # backlog | todo | in_progress | done
priority: medium      # low | medium | high | urgent
due: "2026-08-20"
```

The Kanban board is just those files grouped by `status`. Dragging a card writes the new status back to frontmatter and commits it.

### Whiteboards

Whiteboards are the same vault files. The body keeps wiki-links (so boards show up in the graph) and a fenced `json` block with the tldraw snapshot:

    ---
    title: System Architecture Whiteboard
    type: diagram
    status: active
    tags: [diagram, whiteboard, architecture]
    links: [welcome.md, architecture.md]
    ---

    [[welcome.md]]
    [[architecture.md]]

    ```json
    { "document": { "store": {} }, "session": {} }
    ```

Create one from **Board** in the header, or from **Whiteboards** in the sidebar. Save writes the snapshot into the markdown file and auto-commits it, same as a note.

## Layout

```
pensieve/
├── src/                 React web UI
│   ├── components/      Vault, Kanban, Whiteboards, Graph, Git, Agent
│   └── api.ts           Client for /api/*
├── server/              Express API
│   ├── vaultService.ts  Read / write / parse vault markdown
│   ├── graphService.ts  Wiki-link graph
│   ├── gitService.ts    Auto-commit + checkpoints
│   └── agentService.ts  Ollama + memory index
├── vault/               Your files (the source of truth)
├── tui/                 Ink terminal client
└── electron/            Desktop wrapper
```

## Linking and the graph

- Write `[[welcome.md]]` or `[[welcome]]` in any note, task, chat, or whiteboard
- The graph colors notes (purple), tasks (cyan / green when done), chats (indigo), and whiteboards (violet)
- Click a node to open it in the matching view

## Git

The **vault** is its own Git repository (`vault/.git`). The app repo at the project root is only for Pensieve source code.

Saving a note, task, chat, or whiteboard stages that file **inside `vault/`** and commits it. If the working tree is clean, the save is skipped — no empty commits.

```
Update welcome - 2026-08-15 14:02:11
```

**Checkpoint** stages everything under `vault/` (never the app source tree) and commits only when there are changes. The Git Audit view lists vault history.

Override the vault location with `PENSIEVE_VAULT_DIR` (used by tests).

## Agent task creation

The agent will not create a task because you said "add task tracking" in a sentence. Tasks are created only when:

- you run an explicit `/task Title of the work` command, or
- the model emits a structured fence:

````
```pensieve-action
{"action":"create_task","title":"Title of the work","status":"todo","priority":"medium"}
```
````

## Tests

```bash
npm test
```

Covers wiki-link parsing, vault index/backlinks (no full re-read on each open), vault-scoped git, skipped empty commits, and the agent task-creation guards.

## License

Private project. See `package.json` for author info.

## Data safety and production checks

- New items use UUID filenames and an exclusive-create endpoint; an existing name returns HTTP 409.
- Kanban changes only task status and preserves the body and other metadata.
- Vault files are flat Markdown files. Nested paths, traversal, and symlink entries are rejected.
- Proposals belong to a specific vault. Acceptance checks the original file hash and existence, rejects stale proposals, and requires a real Git commit. Failed commits restore the reviewed file when it has not been edited again.
- Indexes, embeddings, memory, and proposals are stored separately for each vault under `.pensieve/vaults/<vault-path-hash>/`. Existing unscoped cache files are left untouched; caches rebuild. Legacy pending proposals must be regenerated so their vault and reviewed input are known.
- Packaged Electron starts the backend on an available loopback port, waits for readiness, and loads the UI from that same origin. User notes and configuration live in Electron's writable user-data directory; the app does not bundle the developer vault.

Run `npm test` for isolated regression tests, and `npm run test:production` for a build plus a disposable-vault startup/API smoke test. Tests do not contact Ollama or use your configuration.
