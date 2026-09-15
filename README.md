# Pensieve

A local space to capture thoughts, find what you know, and turn ideas into action—with Jarvis on demand.

Tell Jarvis:

> Hey Jarvis, take a note: We should revisit the onboarding flow next week.

Pensieve saves your words as a note. Open it, edit it, connect it to other ideas, or undo the capture. Notes, tasks, conversations, and boards share one **Library**.

Pensieve is under active development. The main interface runs in a browser or an Electron desktop window. An optional terminal interface is also included.

## Start here if you're not a developer

### What is Pensieve?

Think of Pensieve as a personal collection of thoughts with an assistant you can call when you need help.

| Place | What you do there |
| --- | --- |
| **Jarvis** | Capture a thought, ask a question, or request an action |
| **Library** | Browse everything, or filter to notes, tasks, conversations, and boards |
| **Tasks** | Organize work on a Kanban board |
| **Boards** | Sketch and arrange ideas on a canvas |
| **Graph** | Explore links between items |
| **History** | Inspect recorded changes |

A **note** is one kind of item. The **Library** is the whole collection. A **vault** is the folder that holds a collection on your computer.

### Getting it running

This repository currently provides a source-based setup and a command for building a **Linux AppImage**. It does not provide a documented one-click Windows or macOS installer workflow.

- **If someone has provided you with a packaged Linux build:** launch that application. The packaged desktop app starts its own local backend.
- **If you're starting from this repository:** follow [Run from source](#run-from-source), or ask someone comfortable installing development tools to help with that one-time setup.

You do not need to learn Git or Markdown to start capturing thoughts. Those are the file and history tools Pensieve uses underneath.

### Your first five minutes

1. Open **Jarvis** and enter:
   > Take a note: Ask about the launch timeline at our next meeting.
2. Use **Open** on the saved receipt to read the note. **Undo** removes the capture if it has not been edited.
3. Open **Library** to find it again. Library search also looks inside item content.
4. Use **Write** to edit the note, then **Save**. You can also use **Ctrl+S** or **Cmd+S**.
5. Use **New → Task** to create work to track, or **New → Whiteboard** to create a visual board.
6. Call Jarvis from anywhere with **Ctrl+K** or **Cmd+K**.

You can also capture with `/note Your thought here`. Explicit note capture works without an AI model.

### Turning on AI help

AI replies can use **Ollama**, **GitHub Copilot**, **OpenAI**, or **Anthropic**. Ollama is the default local option; the other providers receive the conversation and retrieved note excerpts. Embeddings still run locally through Ollama.

Ask the person helping with setup to:

1. Install and start Ollama.
2. Install a model capable of generating chat replies.
3. Optionally install `nomic-embed-text` for searching by meaning.
4. Open the **Assistant settings** gear, choose a chat model, and select **Save settings**.

There are two different model jobs:

| Model | Purpose |
| --- | --- |
| **Chat model** | Writes Jarvis's replies |
| **Embedding model** | Helps retrieve related information by meaning; it does not write replies |

The chat picker excludes embedding-only models. **Automatic** selects the first verified chat-capable model.

In **Assistant settings**, you can also add instructions such as “Keep answers concise” or “Use Australian English.” Preferences are saved for the current vault on this device. **Reset assistant** restores the default name, local provider, and instructions; select **Save settings** to apply it. It does not delete saved credentials or change the embedding model.

If Ollama is offline, you can still capture notes and use the workspace. Retrieval can fall back to keywords and links. Use **Refresh connection** after starting Ollama or installing a model; settings shows the embedding model's availability separately.

### Personalize the assistant and choose a provider

Open the **Assistant settings** gear:

- **Assistant name:** change Jarvis to a name of your choice. Labels, future assistant replies, and capture phrases use the new name. For example, “Hey Atlas, take a note: …”. The original Jarvis phrase and /note still work.
- **Chat provider:** choose Ollama, GitHub Copilot, OpenAI API, or Anthropic API. For cloud providers, enter a credential and use **Check connection & load models**, or enter an exact model ID. Save to apply the selection.
- **Custom instructions:** set your preferred response style.
- **Semantic search → advanced:** select an installed Ollama embedding model. **Save & rebuild embeddings** applies the new model and rebuilds its vectors. Reopen settings to see progress or retry a failed rebuild. Keyword and link retrieval remains available.

OpenAI and Anthropic require API keys with model access. GitHub Copilot uses the official SDK and a GitHub token with **Copilot Requests** permission for an account with Copilot access. Provider usage limits and billing apply; a subscription to a separate chat application is not an API key.

Credentials are saved only on the backend, in the current vault's settings file with owner-only permissions on supported filesystems. They are never returned through settings responses or stored in browser storage. They are **not encrypted on disk**; protect backups of the state directory. Leave the password field blank to retain a credential, or use the removal checkbox.

Server environment credentials are also supported: **OPENAI_API_KEY**, **ANTHROPIC_API_KEY**, and **COPILOT_GITHUB_TOKEN**. Removing a saved credential does not remove an environment credential.

Copilot runs in a temporary isolated workspace with direct tools, memory, and config discovery disabled. Pensieve retains control of task creation and proposal acceptance. Existing conversation titles are preserved when the assistant is renamed.

### Saving and keeping your work

- Notes use **Save** unless you enable **Autosave** in **Properties**.
- Typing entered while a save is running stays in the editor as an unsaved change.
- If another editor changes the file first, Pensieve rejects your stale save and keeps your draft. Copy your changes before reopening the latest version.
- **Save before changing views or opening another item.** Unsaved drafts are not recovered after internal navigation.
- Git history records changes locally. It is **not an off-device backup**. Back up your vault, including its hidden `.git` folder, and the Pensieve state folder if you want to preserve settings and pending proposals.

You can configure a Git remote through the vault menu. Remote synchronization is an explicit operation.

### Voice input

Where supported, the microphone button starts dictation. You still submit the resulting text to Jarvis.

“Hey Jarvis” is a supported phrase in a capture request; it is **not an always-listening wake word**. Dictation depends on your browser's speech-recognition support and permissions. It is not guaranteed to run locally or offline.

## Run from source

### Prerequisites

- **Node.js 24** and npm; this is the runtime used for development checks.
- **Git**, available on your PATH.
- Optional: **Ollama** for model-backed replies and embeddings.

Clone the repository and install its locked dependencies:

```bash
git clone https://github.com/iggydotdev/pensieve.git
cd pensieve
npm ci
npm run dev
```

Open **http://localhost:3000**. The development API runs on **http://localhost:3001**. Keep the terminal running while using the app; press **Ctrl+C** to stop it.

Pensieve stores default development data in `vault/` and configuration in `.pensieve/`, relative to the project directory. The vault has its own Git repository, separate from the application source repository.

If Git reports a missing identity, configure a name and email for the vault repository:

```bash
git -C vault config user.name "Your Name"
git -C vault config user.email "you@example.com"
```

Replace those examples with the identity you want attached to your local history.

### Desktop and terminal interfaces

To open the development app in Electron, leave `npm run dev` running and use a second terminal:

```bash
npm run desktop
```

To build the configured Linux desktop package:

```bash
npm run build:desktop
```

Output goes to `dist-desktop/`. A packaged app starts the backend on an available loopback port and serves the UI from the same origin. Its default data lives under Electron's user-data directory rather than inside the installed application.

The optional Ink terminal interface runs with:

```bash
npm run tui
```

The TUI is a separate, more limited interface. It does not have full feature parity with the browser and desktop UI.

### Available commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the API and browser UI together |
| `npm run dev:server` | Start only the development API |
| `npm run dev:client` | Start only Vite |
| `npm run build` | Type-check and build the client and server |
| `npm run desktop` | Open Electron against the running development UI |
| `npm run build:desktop` | Build the configured Linux AppImage |
| `npm run tui` | Start the terminal interface |
| `npm test` | Run the regression suite |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:production` | Build and run disposable-vault production smoke checks |

`npm run preview` previews the Vite client output only; it does not start the backend or configure the development API proxy.

## Jarvis and retrieval

Jarvis combines keyword matching, links between documents, and optional dense embeddings. `nomic-embed-text` is the default embedding model, accessed through Ollama.

To install that embedding model on a machine with Ollama:

```bash
ollama pull nomic-embed-text
```

Chat models are discovered through their reported capabilities. Model discovery does not block the workspace, and Ollama requests have timeouts. Embedding availability is rechecked after temporary failures; refreshing the connection can rebuild missing embeddings without requiring another Git commit.

There are different action paths:

- **Explicit note capture** saves the supplied text directly, without asking a model to rewrite it.
- **Explicit `/task Task title` requests** can create a task directly.
- **Model-generated task actions** can also create tasks.
- **Proposed document changes** are presented for review before acceptance.

Accepting a proposal checks that its original file version is still current. Stale proposals must be regenerated. This review mechanism does not mean that every Jarvis action requires approval.

Connection discovery and contradiction detection include heuristics. Treat suggestions as prompts to review your information, not proof that two documents conflict.

## Configuration and storage

Set environment variables before starting the backend; restart it after changing them.

| Variable | Default | Purpose |
| --- | --- | --- |
| `OLLAMA_URL` | `http://localhost:11434` | Ollama service address |
| `JARVIS_EMBED_MODEL` | `nomic-embed-text` | Embedding model |
| `JARVIS_MODEL` | `qwen2.5:latest` | Model used by the knowledge-service synthesis path; distinct from the chat preference in settings |
| `PENSIEVE_VAULT_DIR` | `./vault` | Override the active vault directory |
| `PENSIEVE_STATE_DIR` | `./.pensieve` | Configuration and auxiliary state directory |
| `PORT` | `3001` | Backend port |
| `PENSIEVE_STATIC_DIR` | Unset | Built client directory to serve from the backend |

The development proxy targets port 3001. If you change the backend port, update the proxy in `vite.config.ts` too.

Multiple vaults can be added and selected through the vault menu. Auxiliary state is separated by vault path under:

```text
.pensieve/
├── config.json
└── vaults/<vault-path-hash>/
    ├── jarvis-settings.json
    ├── index_state.json
    ├── embeddings-<model-hash>.json
    └── ... memory and proposal state
```

The Markdown files are the primary content, and Git stores their history. Settings, caches, and pending proposals also exist outside the vault; a vault-only copy does not preserve all application state.

## File format

Vaults are flat directories of Markdown files with YAML frontmatter:

```markdown
---
title: Launch planning
type: note
status: active
tags: [launch, planning]
keywords: [onboarding]
---

Ask about the timeline. See [[launch-task.md]].
```

| Stored type | UI label |
| --- | --- |
| `note` | Note |
| `task` | Task |
| `chat` | Conversation |
| `diagram` | Board |

Wiki-links such as `[[launch-task]]` and `[[launch-task.md]]` connect items. Links support aliases and contribute to the graph and backlinks.

Tasks use `backlog`, `todo`, `in_progress`, or `done` status. Optional fields include `priority` (`low`, `medium`, `high`, `urgent`) and `due` (a date). Moving a Kanban card changes its status without replacing its body.

Boards store a tldraw snapshot in a fenced JSON block inside the Markdown file. The container is readable text, but interpreting the canvas requires a compatible renderer.

Nested paths, traversal paths, and symlink entries are rejected. Existing Markdown collections with nested folders are not directly supported by the flat-vault model.

## Architecture and development

```text
src/
├── components/          Workspace views
├── hooks/               Dictation and isolated Library search
├── jarvis/              Capture, conversations, settings, and proposals
└── api.ts               Client for /api/*
server/
├── vaultStorage.ts      Path checks, write queue, atomic publication
├── vaultService.ts      Markdown parsing, reads, updates, and search
├── gitService.ts        Git history, checkpoints, and synchronization
├── indexerService.ts    Document indexing and embedding repair
├── embeddingService.ts  Ollama embeddings and vector cache
├── knowledgeService.ts  Retrieval and synthesis
├── agentService.ts      Chat and action handling
├── proposalService.ts   Reviewed document changes
├── jarvisSettings.ts    Vault-scoped assistant preferences
└── server.ts            HTTP API
electron/                Desktop lifecycle and local backend startup
tui/                     Optional terminal interface
tests/                   Service and UI regression tests
scripts/                 Build support and production smoke checks
```

Boards, Tasks, Graph, History, and the note editor load on demand. Library search results are kept separate from the full collection.

File writes are serialized per vault and published atomically. New items use exclusive creation. Ordinary HTTP updates require the original `expectedRaw` contents: a missing revision returns **428**, and a changed or deleted target returns **409**. Successful saves return the acknowledged file revision so the editor can preserve newer typing.

Saving an item writes its content and attempts a file-specific Git commit. Manual checkpoints include pending vault changes. Proposal acceptance requires a successful commit and attempts to restore the reviewed input on commit failure.

### Verification

```bash
npm test
npm run test:production
```

Regression coverage includes save conflicts, delayed saves, task-body preservation, path checks, proposal safety, settings isolation, AI recovery, nonblocking startup, search races, and autosave normalization.

Production smoke checks use disposable vaults to exercise startup, built assets, API behavior, vault switching, settings persistence, and restart. Tests isolate their state and mock Ollama requests; they do not establish live model quality or microphone compatibility.

## Current limitations

- Save before navigating away from an edited item; recovery of unsaved navigation drafts is not implemented.
- Files edited outside Pensieve without a Git commit can leave the knowledge index stale. Use **History → Full Index** to rebuild it.
- Chat model quality and speed depend on the selected provider, model, and (for local inference) hardware.
- Browser dictation support varies; wake-word activation is not implemented.
- Git history and remote synchronization are not automatic off-device backup guarantees.
- Desktop packaging is currently configured for Linux; the TUI has a smaller feature set.

## Provider references

Adapters use the [OpenAI Responses API](https://developers.openai.com/api/docs/guides/text), [Anthropic Messages API](https://platform.claude.com/docs/en/api/messages/create), and [GitHub Copilot SDK](https://github.com/github/copilot-sdk). Automated tests mock provider responses and credentials; live account access and model quality need verification with your own configuration.

## License

This is a private project. No standalone license file is included in this repository. See `package.json` for author information.
