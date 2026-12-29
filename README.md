<h1 align="center">
  <img src="docs/images/odwyn-hero.svg" width="100%" alt="Odwyn — Your AI team, one workspace.">
</h1>

<p align="center">
  <strong>Your own workspace for a team of AI agents.</strong><br>
  Research a question, work through a decision together or delegate a recurring task. Self-host Odwyn and choose the AI behind each agent.
</p>

<p align="center">
  <a href="https://cakahlul.github.io/odwyn/"><strong>Take the illustrated tour</strong></a> ·
  <a href="#get-started">Install Odwyn</a> ·
  <a href="docs/USAGE.md">Workspace guide</a> ·
  <a href="#guides">All guides</a>
</p>

## What would you like to work on?

| Start with | Try asking |
| --- | --- |
| **[An agent](docs/USAGE.md)** | “Read our onboarding notes and draft a welcome email for a new teammate.” |
| **[A room](docs/ROOM_WORKFLOWS.md)** | “Have product, engineering and support review this launch. Bring me one recommendation and list the disagreements.” |
| **[Browser research](docs/USAGE.md)** | “Compare these three vendors. Link to the evidence for each price and flag missing terms.” |
| **[Teach Me](docs/GETTING_STARTED.md)** | “Watch how I check signup conversion. Next time, tell me which step lost the most people.” |
| **[A routine](docs/WORKFLOWS.md)** | “Every Friday, turn our project board into a short update with risks and owners.” |
| **[A report](docs/CONVERSATION_REPORTS.md)** | Turn a long conversation into a document for teammates who missed it. |

![Odwyn’s agents, shared browser, rooms, skills, routines and activity log](docs/images/odwyn-features.svg)

### Build a team for each project

Give each agent a role, an AI provider and access to the knowledge it needs. Save instructions as skills. Chat with one agent or invite several into a room to work on a shared result.

**Ask Oddy** for help setting up your workspace. It can manage agents, rooms and workflows with your approval.

### Show a task in Teach Me

1. Open **Tools → Teach Me**. Describe the result you want, enter a website and select **Start demonstration**.
2. Work as usual. Choose **Show AI this view** to include a full preview of an important chart or dashboard. Leave out private data.
3. Choose **Done**, review the plan and pick an agent under **Delegate to**. Try it once, then schedule it. Change the assignment in **My lessons**.

### See what your agent learns

If a dashboard shows only “24h”, Odwyn can remind the agent to check the exact dates and timezone next time. Agents can also suggest better ways to work after a discovery or a clarification. Review these in **Inbox → Suggested improvements**. Choose **Approve** to use the suggestion on future runs or **Dismiss** to skip it.

Open **Teach Me** and choose a saved connection or show the task in the browser. With **Try connections first**, your agent can switch tools at each step. For example, it can query Datadog, inspect a spreadsheet in the browser and return to Datadog for missing details.

For [dashboard checks and daily reports](docs/GETTING_STARTED.md#choose-how-the-agent-gets-data), Odwyn tries enabled workspace connections first. Choose **Connections only** to keep the browser closed during a run.

For daily percentages, list one metric per line and show the destination Google Sheet. [Review the exact cells before writing](docs/GETTING_STARTED.md#write-daily-percentages-into-google-sheets). Odwyn checks the saved values after reload.

[Walk through a daily API check](docs/GETTING_STARTED.md#example--daily-api-health) · [Explore workflows and skills](docs/WORKFLOWS.md)

### Catch up in Inbox

Find routine reports, direct agent updates and decisions waiting for you. Ordinary replies stay in chat. Give feedback such as “Break down changes by device” and review suggested preferences on Home.

<p align="center">
  <img src="guide/briefing.png" width="480" alt="Example Home briefing with a completed fare check, time saved and a suggested change awaiting approval">
</p>

## Get started

Install [Bun](https://bun.sh) **1.4.2 or newer** and choose an [AI provider](docs/SETUP.md#connect-a-provider). For Codex, Claude Code or Antigravity, install the corresponding CLI. You can also use an OpenAI-compatible API.

```sh
git clone https://github.com/cakahlul/odwyn.git
cd odwyn
bun install --frozen-lockfile
bun run browser:install
bun run setup
bun start
```

Open [Odwyn on your computer](http://127.0.0.1:4317), sign in with the credentials saved in `.env`, connect your provider and create your first agent.

**First task to try** — Ask your agent to compare two public pages you know well. Check its sources and try taking over the browser before scheduling any work.

> [!IMPORTANT]
> Terminal commands run with the server user’s permissions. Use a dedicated, ordinary user account. For remote access, follow the [VPS deployment guide](docs/SETUP.md#deploy-on-a-vps).

## What stays on your server?

Each workspace has its own conversations, files and browser sessions. Agents in the same workspace can recall one another’s conversations. Your chosen AI provider receives task prompts, relevant excerpts and any page content or images shared for the task. Provider usage limits and charges apply.

- **Browser and search** — Choose a [community browser or Firefox](docs/SETUP.md#community-browser). Connect [self-hosted SearXNG](docs/SETUP.md#local-web-search) for web search.
- **Approvals and activity** — Choose an interaction mode, answer questions and review task activity, elapsed time and available usage costs in the audit log.
- **Memory** — SQLite keyword search works out of the box. Optional local indexing helps agents find related conversations even when the wording differs.

<details>
<summary><strong>Enable local conversation memory</strong></summary>

Install Node.js 24 LTS, then run the following command to download and verify the multilingual model. Allow about 130 MB of disk space and at least 768 MiB of additional RAM. A GPU is optional.

```sh
bun run setup:memory
```

Set `ODWYN_MEMORY_ENABLED=1` in `.env` and restart Odwyn. Existing history is indexed in the background. Check **Settings → Preferences** for status. If the model is unavailable, keyword search still works.

[Memory setup and troubleshooting](docs/SETUP.md#local-conversation-memory) · [How storage works](docs/STORAGE_AND_MEMORY_ARCHITECTURE.md)

</details>

## Upgrading an existing installation

Check `bun --version` and run `bun upgrade` if you’re below 1.4.2. Older versions can hang during browser automation. Read the [migration and recovery guide](docs/SETUP.md#storage-migration-and-backups) before changing the storage schema.

<details>
<summary><strong>Migrate an existing database</strong></summary>

Stop Odwyn first. Back up each workspace database together with its matching `broker.key`. Use a **new backup directory** for the migration.

```sh
bun run migrate:storage ./data ../odwyn-storage-backup --apply
```

The migration checks a copy before applying changes. It removes the obsolete workspace JSON row and old search index. Keep the recovery backup with its databases, keys and migration report.

If you installed the local model, you can finish indexing while Odwyn is stopped.

```sh
bun run memory:index ./data
```

Otherwise, skip indexing and start Odwyn normally.

</details>

## Guides

| Start here | What you’ll find |
| --- | --- |
| [First steps](docs/GETTING_STARTED.md) | Teach a task, schedule it and find the result. |
| [Workspace guide](docs/USAGE.md) | Chats, agents, rooms, Inbox, Oddy and the audit log. |
| [Workflows and skills](docs/WORKFLOWS.md) | Reusable instructions, approvals and recurring work. |
| [Setup and deployment](docs/SETUP.md) | Providers, browser choices, backups and troubleshooting. |
| [Odwyn Desktop for macOS](desktop/README.md) | Use your Mac’s shell, folders and default browser with native approvals. |
| [Development](docs/DEVELOPMENT.md) | Architecture, local development and tests. |
