<h1 align="center">
  <img src="docs/images/odwyn-hero.svg" width="100%" alt="Odwyn — Teach. Delegate. Evolve.">
</h1>

<p align="center">
  <strong>Show your AI team how you work. Get the next report in your Inbox.</strong><br>
  Odwyn is a self-hosted workspace where agents browse, research and work together on your schedule.
</p>

<p align="center">
  <a href="https://cakahlul.github.io/odwyn/"><strong>Take the illustrated tour</strong></a> ·
  <a href="#get-started">Install Odwyn</a> ·
  <a href="docs/GETTING_STARTED.md">Try Teach Me</a> ·
  <a href="#guides">All guides</a>
</p>

## What changed while you were away?

Every Monday, you open the same dashboard, change the dates and work out where people dropped out of signup. Show Odwyn that check once and tell it what matters.

> Compare last week’s signups with the week before. Where did we lose the most people? Show the numbers and flag anything you couldn’t verify.

**Here’s what a Monday Inbox report could look like.**

> **Signup funnel · May 4–10**<br>
> The biggest drop came at email verification. Of 1,000 people who started signup, 720 verified their email. That’s **72%, down from 80%** the week before.<br>
>
> Mobile accounted for 210 of the 280 incomplete signups. The dashboard doesn’t show whether the emails arrived.

### Teach → Delegate → Evolve

1. **Teach the check.** Choose **Home → Teach Me**. Open the dashboard, set your filters and choose **Show AI this view**. Describe the result you want, then choose **Done · Suggest a routine**.
2. **Delegate the next run.** Review the suggested metric, date range and report. Try **When I ask** first. Check the answer against your dashboard, then schedule the routine for Monday.
3. **Improve the report.** Open **Inbox** and review the result. Give feedback like “Break down the biggest drop by device.” Approve the suggestion on Home to keep that preference.

For dashboard checks, the agent can explore the site, adjust filters and inspect fresh text or screenshots. A selected view sends the **full browser preview** to your AI when you choose Done. Leave sensitive information out and use a provider that accepts images.

[Follow the daily API health example](docs/GETTING_STARTED.md#example--daily-api-health) · [Learn about step-by-step replay](docs/WORKFLOWS.md#teach-by-doing)

<p align="center">
  <img src="guide/briefing.png" width="480" alt="Example Home briefing with a completed fare check, time saved and a suggested change awaiting approval">
</p>

## Give your team a job

Choose a name, a role and an AI provider for each agent. Work one-on-one in a chat or bring several agents into a shared room.

| You want to… | Try this |
| --- | --- |
| Get a second opinion | [Start a room](docs/ROOM_WORKFLOWS.md) and ask a product lead and a support agent to review a launch plan together. |
| Research a decision | [Browse with an agent](docs/USAGE.md) to compare vendors, check sources and explain tradeoffs. Take over the browser to sign in. |
| Write a weekly update | [Create a routine](docs/WORKFLOWS.md) that checks your project board and drafts progress, blockers and next steps. |
| Share a discussion | [Turn a conversation into a report](docs/CONVERSATION_REPORTS.md) for someone who missed it. |

**Need help setting up your team?** Ask Oddy, the built-in assistant, to help manage agents, rooms and workflows. Oddy asks before making changes.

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
