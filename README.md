# Odwyn

**Help with the oddly specific.** A self-hosted workspace for AI agents that research, browse, collaborate, and turn your goals into something useful.

[Take the illustrated tour](https://cakahlul.github.io/odwyn/) · [Get started](#get-started) · [Explore the workspace](docs/USAGE.md) · [Connect your AI provider](docs/SETUP.md#connect-a-provider) · [Development](docs/DEVELOPMENT.md)

![Odwyn: help with the oddly specific. An illustrated example shows agents researching and comparing options for a quiet weekend in Kyoto.](docs/images/odwyn-hero.svg)

## Teach → Delegate → Evolve

Every week you check where customers leave signup. Show Odwyn once and review its plan.

1. **Teach.** On Home, choose **Teach Me**. Open your dashboard, select events and dates, and choose **Show AI this view** to include a dashboard preview. Describe the result you want, then choose **Done · Suggest a routine**.
2. **Delegate.** Review what repeats, what changes and what the report should cover. Choose **Save and choose time** to confirm a schedule.
3. **Evolve.** Choose the [Inbox icon](docs/GETTING_STARTED.md#catch-up-in-inbox) for routine reports, direct agent updates and decisions. Ask for a change like “Show the biggest drop first.” Review the suggestion before your agent remembers it.

![Sample Teach Me suggestion for a weekly signup funnel report](guide/plan.png)

[Follow the walkthrough](https://cakahlul.github.io/odwyn/) · [Read it on GitHub](docs/GETTING_STARTED.md) · [Set up the community browser](docs/SETUP.md#community-browser)

![Sample Home briefing showing a completed train fare check, estimated time saved and a change awaiting approval](guide/briefing.png)

## Fewer loose ends. More finished plans.

Twelve tabs open. Three options left. Still no decision.

Give Odwyn a goal and a little context. Your agents can research the options, discuss the tradeoffs, and bring back a recommendation, draft, or file. Ask a follow-up, change direction, or save the process for next time.

| Try a goal | Work toward a useful result |
| --- | --- |
| “Find a quiet hotel near Shinjuku within my budget.” | A shortlist with sources and tradeoffs. |
| “Have my agents review this launch plan together.” | A shared recommendation, open questions, and next steps. |
| “Check these sources every Monday.” | A scheduled workflow with saved results to review. |

## Make your own little team

Give each agent a name, a role, a personality, and a provider. Add skills for repeatable work and knowledge for the context they need. Chat with one agent, or bring several into a room for a shared task.

![Six parts of Odwyn: customizable agents, browser takeover, collaborative rooms, skills and knowledge, workflows and routines, and activity logs.](docs/images/odwyn-features.svg)

- **[Teach by doing](docs/WORKFLOWS.md#teach-by-doing).** Search with [self-hosted SearXNG](docs/SETUP.md#local-web-search), demonstrate a task in browser takeover, review the generated workflow and try it with new inputs.
- **Browse together.** Choose a [community browser or Firefox](docs/SETUP.md#community-browser) with separate persistent sessions. Take over in a centered browser preview when you need to sign in or handle a page yourself, then hand control back.
- **Remember useful context.** Agents can recall conversations from their workspace across AI providers. Keyword search works out of the box; optional local semantic memory finds related history even when the wording differs.
- **See what happened.** The audit log shows task activity, elapsed time, and available token usage. Provider-reported charges and supported API-equivalent estimates are labelled separately.
- **Ask Oddy.** The platform assistant helps manage agents, rooms, workflows, and workspaces in plain language. It asks for approval before making changes.

## From “could you…” to something you can use

![How Odwyn works: give it a goal, let agents research and discuss using browser and terminal tools, then review the result and approve actions when required.](docs/images/how-odwyn-works.svg)

Choose the interaction mode for each task. Review results, respond to questions, and approve actions when required. Keep separate workspaces for different projects, with their own agents, chats, files, and browser sessions.

## Bring your AI provider

Run Odwyn on your computer or VPS. Connect **Codex**, **Claude Code**, **Antigravity CLI**, or an **OpenAI-compatible API**. Set a workspace default or choose a different provider for an individual agent.

CLI providers use their connected accounts and available limits; API endpoints follow the provider’s billing. [Provider setup and subscription details →](docs/SETUP.md#connect-a-provider)

## Get started

Install [Bun](https://bun.sh) 1.4.2 or newer and your chosen provider’s CLI, or have an OpenAI-compatible API endpoint ready. From the project directory:

```sh
bun install --frozen-lockfile
bun run browser:install
bun run setup
bun start
```

Open **http://127.0.0.1:4317**, sign in with the credentials saved in `.env`, connect your provider, and create your first agent.

Web terminal commands run with the server user’s permissions. Use a dedicated ordinary user for deployment. [Odwyn Desktop on macOS](desktop/README.md) uses the Mac’s shell, folders, and default browser with native approval. [Full setup, authentication, and VPS guide →](docs/SETUP.md)

## Optional local conversation memory

Odwyn works without an embedding model. **SQLite keyword search is the default fallback**; installing a model is optional and never required to save, open, or continue a conversation.

To enable semantic recall, install Node.js 24 LTS (the tested worker runtime), then run:

```sh
bun run setup:memory
```

This explicitly downloads the pinned multilingual embedding model into `data/models/` and verifies it locally. The model cache is about 130 MB; allow at least 768 MiB of additional RAM for its single background worker. GPU access is not required. Add this to `.env`, then restart Odwyn:

```dotenv
ODWYN_MEMORY_ENABLED=1
```

Existing conversation history is indexed in the background. Agents may recall relevant conversations from **any agent in the same workspace**; different workspaces remain isolated. Settings → Preferences shows whether semantic memory is ready, warming up, unavailable, or disabled. Missing model files, a stopped worker, or an unavailable vector extension fall back to keyword search instead of blocking chat. Remove or disable `ODWYN_MEMORY_ENABLED` to run without the model.

Embeddings are generated locally. Only selected relevant excerpts are added to the prompt sent to your chosen AI provider. This is retrieval-based memory, **not training or fine-tuning** that provider. Original messages and configuration live in SQLite tables; the local vector index can be rebuilt from those records. Chat updates use SSE and history is loaded in pages.

See [memory setup and platform notes](docs/SETUP.md#local-conversation-memory) and the [storage architecture](docs/STORAGE_AND_MEMORY_ARCHITECTURE.md).

## Upgrading an existing installation

Check `bun --version` and upgrade to Bun 1.4.2 or newer with `bun upgrade` before upgrading Odwyn. Older Bun versions can hang browser automation after restarting Chromium.

Stop Odwyn before changing the storage schema. Back up the database files and their matching `broker.key` files together. The migration command first checks a migrated copy and verifies original record contents before applying the migration:

```sh
bun run migrate:storage ./data ../odwyn-storage-backup --apply
```

Use a **new backup directory**. It retains consistent copies of every workspace database, credential keys, and a migration report. Do not delete that recovery backup during cleanup. The obsolete workspace JSON row and old search index are removed after conversion; message text, IDs, attachments, rooms, and provider sessions are preserved.

With a local model installed, you can finish historical indexing while the service is stopped:

```sh
bun run memory:index ./data
```

Without a model, skip indexing and start Odwyn normally with keyword search. See [migration and backups](docs/SETUP.md#storage-migration-and-backups) for recovery details.

## Go a little deeper

| Guide | What’s inside |
| --- | --- |
| [Setup](docs/SETUP.md) | Installation, providers, deployment, and backups. |
| [Using Odwyn](docs/USAGE.md) | Agents, rooms, browser controls, Oddy, and audit logs. |
| [Workflows and skills](docs/WORKFLOWS.md) | Reusable instructions, multi-step work, and scheduled routines. |
| [Development](docs/DEVELOPMENT.md) | Architecture, local development, and verification. |
