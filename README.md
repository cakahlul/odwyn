<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/odwyn-night.webp">
    <img src="docs/images/odwyn-day.webp" width="100%" alt="Odwyn — Help with the oddly specific.">
  </picture>
</h1>

<p align="center">
  <strong>Odwyn is a self-hosted workspace for AI agents you can teach.</strong><br>
  Show one agent how to check a dashboard. Ask three to review a release. Get one morning briefing.
</p>

<p align="center">
  <a href="#get-started"><strong>Install</strong></a> ·
  <a href="#manual">Manual</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="https://cakahlul.github.io/odwyn/">Tour</a> ·
  <a href="#guides">Guides</a>
</p>

> Every Friday, find a direct return from London to Brighton for Saturday. I need to arrive before 10 am. Flag anything under £40. Don’t book.

<picture>
  <source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/images/home-mobile-midnight.webp">
  <source media="(max-width: 600px)" srcset="docs/images/home-mobile-linen.webp">
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-midnight.webp">
  <img src="docs/images/home-linen.webp" width="100%" alt="Odwyn Home. Moro found an 08:15 train for £32 return. A suggestion to include the last train home awaits approval.">
</picture>

<p align="center"><em>Sample workspace · Moro found a £32 return. You decide whether to include the last train home every week.</em></p>

## Get started

Install [Bun](https://bun.sh/) **1.4.2 or newer** and the CLI for your chosen provider, or use an OpenAI-compatible API. Run Odwyn under a dedicated, non-admin account. **Terminal commands run directly on the host with that account’s permissions.**

```sh
git clone https://github.com/cakahlul/odwyn.git
cd odwyn
bun install --frozen-lockfile
bun run browser:install
bun run setup
bun start
```

1. Open [http://127.0.0.1:4317](http://127.0.0.1:4317). Sign in with `ODWYN_USER` and `ODWYN_PASSWORD` from `.env`. Setup creates this private file on first run and preserves it on later runs.
2. Choose **AI provider** and a model. Set your timezone in **Preferences**. Choose **Continue to first agent** and give your agent a name and focus.
3. Return to **Settings → AI provider** to finish connecting. Each agent can use the workspace default or its own provider.

| Provider | How to connect |
| --- | --- |
| **Codex** | Install the Codex CLI. Choose **Connect** and follow the ChatGPT sign-in prompts. |
| **Claude Code** | Install Claude Code. Choose **Connect**, open the link, then paste the code into **Complete sign-in**. |
| **Antigravity CLI** | Run `agy` as the Odwyn host user. Sign in with a personal Google subscription, set **AI Credit Overages** to **Never**, then choose **Refresh** in Odwyn. |
| **OpenAI-compatible API** | Enter the base URL, model and API key if needed. The endpoint must support Chat Completions and function tools. |

[Provider setup](docs/SETUP.md#connect-a-provider) · [Remote hosting](docs/SETUP.md#deploy-on-a-vps) · [macOS Desktop](desktop/README.md) · [Upgrading](#upgrading-an-existing-installation)

### Try one task

Open **New chat**, leave **Ask me** selected and paste this example. You only need your connected provider.

```text
Use only these direct returns.
London to Brighton, Saturday

Leave   Arrive   Return   Fare
08:15   09:20    18:40    £32
08:40   09:48    19:10    £38

I must arrive before 10 am.
Which is cheaper and by how
much?
```

You should get **08:15, £32 return, saving £6**. Try “What if I can’t leave before 08:30?” The answer should switch to **08:40, £38**. To check live fares each Friday, [teach the search](#teach-me) or [schedule a task](#routines).

## Manual

| What you want to do | Where to start |
| --- | --- |
| Set up a project and choose who works on it | [Agents and workspaces](#agents-and-workspaces) · [Oddy](#oddy) |
| Research a question or work on a file | [Chats and files](#chats-and-files) · [Browser and terminal](#browser-and-terminal) · [Connections](#connections) |
| Show how you check a dashboard | [Teach Me](#teach-me) · [Skills and knowledge](#skills-and-knowledge) |
| Get several opinions and one reviewed result | [Rooms](#rooms) · [Workflows](#workflows) |
| Run a regular check or put someone in charge of follow-ups | [Routines](#routines) · [Responsibilities](#responsibilities) |
| See what happened and improve the next run | [Inbox and feedback](#inbox-and-feedback) · [Activity and reports](#activity-and-reports) |

### Agents and workspaces

Use the workspace picker to separate projects. Each workspace has its own agents, chats, files, connections and browser profiles. In **Agents → Add agent**, build a team of up to five. Give each a focus, such as checking fares or finding accessible routes. Different agents can work in separate conversations at the same time.

- **Profile** assigns automatic skills and knowledge. **Replies** sets tone, language, length and personal context. **AI provider** overrides the workspace model and reasoning effort where supported.
- **Appearance** lets you edit an avatar or choose Classic, Moro, Nori, Kiko, Lumi or Tavi. Rotate the 3D preview, change its finish or try **Custom creation** with “a tall blue rabbit.” Odwyn [sculpts supported characters locally](docs/assets.md#custom-creation-on-the-local-server).
- **Settings → Appearance** switches between sidebar and dock, adjusts motion and graphics quality, and opens [Theme Studio](docs/themes.md) through **Custom theme**. Save light and dark palettes, glass effects and backgrounds for the app, workspace or agent. Studio themes stay in this browser. Export JSON to move colors to another device.

In **Settings → Preferences**, set your name, language, timezone, currency and what agents should remember. Use **Workspaces** to manage names and deletion. **Sharing** links selected defaults across workspaces. Sharing provider defaults includes the API key and requires your owner password.

### Oddy

Open **Oddy** with <kbd>Ctrl</kbd> / <kbd>⌘</kbd> + <kbd>Shift</kbd> + <kbd>O</kbd> from any screen. Try “Set up a room for Moro and Nori to review my itinerary” or “Which runs are waiting for me?”

Oddy can inspect saved work across workspaces, even while agents are busy. It asks for one-time approval before making changes, starting work or stopping a job. Review the target workspace before approving. Oddy uses the first workspace’s provider unless you set one under **Settings → AI provider → Oddy**. For a walkthrough of the current screen, choose the **?** button. Hide or reset tours in **Settings → Tutorials**.

### Chats and files

Choose an agent, state the goal and give any constraints. Use **Enter** to send and **Shift + Enter** for a new line. Quote a reply or selected passage to follow up. Minimize a chat to a floating bubble, or find it again in **Chats** with **Ctrl/⌘ + K**. Home keeps recent chats and rooms together.

Attach, paste or drop files into a chat. **Tools → Files & results** keeps uploads, screenshots, downloads and agent-created files. Removing an attachment from a draft leaves the upload there.

<details>
<summary><strong>Supported files and answer formats</strong></summary>

Chats, rooms, Oddy and workflow launches accept up to 20 files of 20 MB each. Odwyn can read images, text PDFs, Word, Excel, PowerPoint, OpenDocument, RTF, EPUB, CSV, TSV, JSON, Markdown and other UTF-8 text. Use `.xlsx` or `.pptx` for older spreadsheets and slides. Scanned documents need OCR first. [Document extraction limits](docs/USAGE.md) apply.

Answers can include Markdown tables, code, comparison cards, review findings and downloadable receipts. Ask for a Mermaid diagram to expand it, inspect the source or download an SVG.

</details>

### Browser and terminal

Open **Computer** in a chat to watch the workspace browser. Choose **Take control** for passwords, MFA or verification. Navigate, type, scroll or set a location for the current HTTPS site. Remembering a location shares it across the workspace browser. Choose **Hand back** to continue. **Close browser** closes all tabs but keeps the profile and cookies.

| Permission | What the agent can do |
| --- | --- |
| **Ask me** | Read pages and navigate. Ask before interactions such as clicking or typing, terminal commands and ordinary connection calls. |
| **Safe actions** | Also perform low-risk browser actions such as filtering results. Terminal commands still need approval. |
| **Always approve** | Run host commands, connection calls and spreadsheet edits automatically. Google Chat connections keep their own approval setting. Detected payment and credential interactions still prompt. |

Choose the mode under **Message options** before sending. Detection can miss the effect of a button. Keep **Ask me** for unfamiliar tasks. Commands start in the workspace folder and can access whatever the server user can access.

<details>
<summary><strong>Browser engines, web search and Mac control</strong></summary>

- **Settings → Preferences → Workspace browser** offers Obscura (default, saves cookies per workspace), Chromium and [Ungoogled Chromium](docs/SETUP.md#community-browser). Finish active work and hand back control before switching. Each engine has separate sign-ins.
- For web search, set `ODWYN_SEARXNG_URL` and restart. The [bundled Docker Compose service](docs/SETUP.md#local-web-search) runs SearXNG only. Its upstream engines receive your queries.
- [Odwyn Desktop for macOS](desktop/README.md) connects to the same server. Under **Computer → This Mac**, check Computer Control before using local folders, the shell, apps or your default browser. Approve each action in the native dialog. Window capture needs macOS 14 or later. Approved screenshots and command output pass through your server to the provider.

</details>

### Connections

Open **Tools → Connections** to save a REST request, GraphQL query or mutation, unary gRPC call or Model Context Protocol (MCP) server. Agents in the workspace can use an enabled connection by name.

1. Create a connection or choose **Import cURL** to parse a request locally. Map variable values with `{{inputs.id}}`. Put secrets in authentication or secret headers, never in the URL or body.
2. For MCP, choose Streamable HTTP, legacy SSE or a trusted local process over stdio. If using OAuth, save and choose **Sign in** in Odwyn’s managed browser.
3. Check the destination and method. **Test** and **Explore tools → Run** make real calls and can change data. Start with a read. Then ask, “Use the Support connection to summarize ticket 42.”

The browser proxy blocks private network destinations. Owner-configured connections can reach private services. [Connection examples and limits](docs/USAGE.md#connections)

### Teach Me

Turn a demonstration into a workflow you can try, edit and schedule. Use the web app for browser teaching.

1. Open **Tools → Teach Me**. Enter a goal and starting site, then choose **Start demonstration**. If you already have a connection, select it instead and choose **Review lesson**.
2. Demonstrate a search or filter. In **What to focus on**, write “Compare total return fares, including fees.” For visual dashboards, **Show AI this view** selects up to four full previews for an image-capable provider.
3. Choose **Done · Suggest a routine**. Review the steps, notes, changing dates and report question. Pick an agent under **Delegate to**, choose **When I ask**, then **Confirm and save**. Choose **Run with Ask me** to check the result against the source.
4. In **My lessons**, choose **Try it**, **Schedule** or **Edit assignment**. For a weekly plan, check the first run, permissions and inputs before **Set routine**.

> [!IMPORTANT]
> The demonstration happens on a live site. **Undo step** cannot undo a submission. Pause before private actions. **Done** shares the goal, site names, step labels, notes and selected previews with your AI provider. Review them for sensitive details.

<details>
<summary><strong>Replay exact steps, check dashboards or update Google Sheets</strong></summary>

- **Exact steps.** Open **Recording details** to check expected visible text, add a human handoff or edit the steps manually. Use a fixed public value, a moving date or **Ask me each run**. Typed values stay out of the recording, but saved inputs and run history can contain sensitive data.
- **Dashboard checks.** Name the metric, environment and time range. “Yesterday” uses the workspace calendar. “Previous 24 hours” moves with the clock. **Try connections first** lets the agent switch between an API and the browser. **Connections only** or **Browser only** restricts the route. Change it for one run in **Workflows → Run**.
- **Daily percentages.** List one metric per line, show the source dashboard and open the destination Google Sheet. Check **Required percentages**. Review the tab, date, row labels, cell addresses and values before approving. Odwyn skips matching cells, stops on conflicts and reads the sheet again after writing. Inspect partial edits if a run is incomplete.

[Daily API health example](docs/GETTING_STARTED.md#example--daily-api-health) · [Google Sheets walkthrough](docs/GETTING_STARTED.md#write-daily-percentages-into-google-sheets) · [Connected reports](docs/WORKFLOWS.md#connected-reports)

</details>

### Skills and knowledge

**Skills describe how to work.** Open **Tools → Skills → New skill**, name it “Fare check,” enter `fare-check` as the command and write “Compare total prices including fees. Flag missing return times.” Save and type `/fare-check` or `$fare-check` in chat. You can also [import a SKILL.md or folder](docs/WORKFLOWS.md#create-or-import-a-skill).

**Knowledge supplies reference material.** Under **Tools → Knowledge**, create or import a text or Markdown document, such as your travel policy. Search the library and edit the document as it changes. Assign both skills and documents in the agent’s **Profile** to use them automatically on future tasks, including room replies.

### Rooms

Choose **New room**, name it and invite two to five agents. Send a shared goal, address one agent with `@name`, or redirect an active discussion with an update. Participants take turns. **Stop discussion** stops the room’s work.

> Nori, plan an accessible route from the station to the pier. Tavi, check the return timetable. Moro, give me one itinerary and flag any unverified connections.

Under **Roles and review gates**, choose a facilitator, reviewers and observers. Assign required documents or files to authors. Contributors confirm the shared result. Reviewers approve exact versions. Revisions reopen review, and observers can comment without blocking completion. Require your own approval if you want the final say before files appear in the room.

### Workflows

Choose **Tools → Workflows → New workflow**. Add inputs, connect blocks and select each block to configure it. For example, have an **AI agent** compare fares, pause for **Human review** and show the selected journey in **Output**. Use **Browser** or **Terminal** for actions and **Condition** for branches. Set an execution limit for loops.

- Map values with `{{inputs.destination}}` or `{{steps.review.selected}}`. Choose **Allowed tools** for each AI step. Enable **Connections** for saved workspace requests.
- Use **Save and run** for a trial. Launch again by command or **Run**, with inputs and optional files. Inspect step results in **Workflow runs → Details**. Export or import a workflow as JSON.
- **Interactive response** on an AI agent or Output block lets you select records and send notes as a follow-up task. Use **Human review** for decisions that feed the next step of the same run.
- For a [multi-stage room workflow](docs/ROOM_WORKFLOWS.md), connect only **Room stage** blocks. After review, **Pass to next room** carries selected approved versions, the shared result, next plan and open questions. Choose **Start stage** in the destination or enable automatic advancement.

### Routines

Use **Home → Assign a routine** to run a task once or repeatedly. Pick the agent, add tasks and skills in order, or schedule one workflow on its own. Set inputs, first run, repeat interval and permissions. Custom intervals range from 15 minutes to one year. Choose **Set routine**.

Keep the host online. In **Tools → Routines**, inspect scheduled results, edit or pause an assignment, or enable it again. If you estimated minutes saved per run, Home totals those estimates for successful runs over the last seven days.

### Responsibilities

Use **Home → Assign responsibility** when an agent should decide what needs attention over time. You can also start from an agent’s profile, a draft in chat or a proposal from Oddy.

**Responsibilities use Always approve**, including existing assignments and linked workflows. Ordinary browser actions and permitted connection calls run unattended. A linked workflow with terminal access can run host commands. Sensitive browser actions, human review steps and reply approvals still apply.

To stop future runs, open **Home → Responsibilities & experience**, select the assignment, choose **Delete** and confirm. This removes open commitments and keeps past results.

> Check open support tickets every hour. If a customer asks about availability, run the stock check. Draft a reply and remind me about any delivery dates we promised.

1. Choose an owner, outcome, first run and interval. Start with a report or drafts. Add collaborators in order or let the owner choose who to involve on each run.
2. Add starting websites, selected connections and an optional individual workflow. Explain when to use it. The owner can supply inputs, run it or skip it. The workflow keeps its own agents and tools.
3. Set quiet hours, alerts and follow-up deadlines. Review **Open commitments** on Home. Odwyn looks for evidence that a promise was fulfilled, flags uncertain cases and lets you mark them done.

<details>
<summary><strong>Automatic reads, event triggers and approved replies</strong></summary>

- Starting URLs guide browsing. They do not restrict it. Selecting connections limits direct calls. Leaving the list empty lets the agent call any enabled workspace connection.
- **Read automatically** allows up to ten approved fixed HTTPS GET requests without runtime inputs. Use read-only credentials. **Required sources** checks coverage without granting access. After changing a connection or linked workflow, review and save the assignment again.
- A [trusted integration](docs/RESPONSIBILITIES.md#trigger-a-review-from-an-event) can submit a unique event ID to queue an extra review. The agent fetches the current source. Keep owner credentials on your server.
- For replies, choose **Investigate and offer replies for approval** and enter trusted HTTPS conversation prefixes ending in `/`. Leaving them blank disables sending. Choose **Investigate and revise** to request another check, or verify the recipient, thread and exact text before **Approve and send**.
- Send through the signed-in browser or a [compatible reply adapter](docs/RESPONSIBILITIES.md#verified-reply-delivery). Only the adapter supports optional standing approval for an identical incoming message and fixed reply in the same account, thread and recipient. Revoke it on Home. Check uncertain deliveries in the original app before taking further action.

</details>

### Inbox and feedback

Open **Inbox** for **Routine reports**, direct **Agent messages**, **Suggested improvements** and **Needs you**. Ordinary replies stay in chat. Open a request to answer in context, snooze a briefing for an hour or mark a batch as read. Deleting an Inbox entry leaves the conversation and pending decision intact.

Choose **Feedback** on a result or **Give feedback** on a reply. Mark it helpful or suggest a change, such as “Always include the last direct train home.” Limit the change to this routine if needed. Approve or dismiss suggestions on Home or in Inbox. **Remember my answer** saves a clarification for the same decision on future runs.

Odwyn can also apply built-in hints, such as checking the time picker when a chart says only “24h.” Review or forget hints and preferences under **Home → Responsibilities & experience**. Learning changes guidance. It grants no new permissions.

### Activity and reports

- **Computer → Activity** shows what the agent is doing in this chat. **Tools → Task runs** lists active and past jobs. Open a run to review the result or resume interrupted work.
- **Tools → Audit log** filters by agent and date. Expand a task for events, provider, model, elapsed time including waits, token counts and available costs. Reported charges and estimated API equivalents are labeled separately.
- In a chat or room, choose **Export report**. Review the summary of findings, decisions, open questions and next steps. Download the [PDF](docs/CONVERSATION_REPORTS.md) before closing the preview. Odwyn leaves the conversation unchanged and sends the report to nobody.

## FAQ

<details>
<summary><strong>Does self-hosting keep everything on my machine?</strong></summary>

Odwyn stores conversations, files, browser profiles and SQLite indexes on your host. Your chosen AI provider receives prompts and relevant context, which can include extracted file text, tool results, page content and images. Websites and connections receive the requests you make. You can use a local OpenAI-compatible endpoint with tool support.

</details>

<details>
<summary><strong>Can agents see each other’s chats?</strong></summary>

Yes, within one workspace. Agents can recall earlier conversations even after a provider change. Use separate workspaces for unrelated projects. Oddy has cross-workspace access, and host commands run under the same operating-system account. Workspaces are for organizing one owner’s projects.

</details>

<details>
<summary><strong>Do I need a separate subscription for every agent?</strong></summary>

Agents can inherit a workspace provider or use different ones. Check the provider’s terms, usage limits and billing. **Settings → AI provider → Usage & limits** shows available quota information. Audit estimates do not predict your subscription bill.

</details>

<details>
<summary><strong>Why does an agent still say “Connect provider”?</strong></summary>

Save the provider first. Check whether the agent overrides the workspace default. Make sure the CLI is on the server user’s PATH, then choose **Connect** or **Refresh**. For an API, check the base URL, model and key. If discovery fails, choose **Enter model manually…**. [Connection help](docs/SETUP.md#connect-a-provider)

</details>

<details>
<summary><strong>Can I close the tab? What if a routine is late?</strong></summary>

Web tasks can continue with the tab closed while the server stays awake and online. Check **Routines** for a paused schedule and **Inbox → Needs you** for approvals, missing inputs or expired sign-ins. The first run uses your device’s local time. Report periods and quiet hours use workspace time. Local Mac actions need a connected Desktop session.

</details>

<details>
<summary><strong>What if a site changes or asks me to verify?</strong></summary>

Take control and complete permitted verification yourself. For a renamed button, choose **Suggest a correction with my next click**, click the replacement, hand back and reply **Done**. Review the correction on Home before it changes future runs. [Recording and recovery](docs/WORKFLOWS.md#teach-by-doing)

</details>

<details>
<summary><strong>Can I resume after a crash or an incomplete report?</strong></summary>

Open the original task and inspect the site, files or spreadsheet for partial changes. Use **Review & resume** where offered. A workflow keeps completed steps and resumes the interrupted one. Approved sends cannot be retried. Verify delivery in the original thread. [Recovery guide](docs/WORKFLOW_RECOVERY.md)

</details>

<details>
<summary><strong>How do I enable local conversation memory?</strong></summary>

SQLite keyword search works immediately. For semantic search, install Node.js 24 LTS, allow about 130 MB for the model and at least 768 MiB of extra RAM, then run `bun run setup:memory`. Set `ODWYN_MEMORY_ENABLED=1` in `.env` and restart. Check **Settings → Preferences** as history indexes in the background. Keyword search remains available if the model fails. [Memory setup](docs/SETUP.md#local-conversation-memory)

</details>

<details>
<summary><strong>Can I access Odwyn away from home?</strong></summary>

The server listens on loopback. For remote access, use an HTTPS endpoint, set `ODWYN_ORIGIN` to its exact origin without a trailing slash and restart. If remote writes fail, check the origin and port. [VPS and tunnel setup](docs/SETUP.md#deploy-on-a-vps)

</details>

<details>
<summary><strong>What happens when I delete a chat?</strong></summary>

Deleting a conversation removes it from eligible recall. The workspace audit log survives chat and agent deletion. Deleting the workspace removes its audit database too. Stop active tasks first. You can rename the first workspace, but you cannot delete it.

</details>

## Upgrading an existing installation

Check `bun --version` and run `bun upgrade` if it’s older than 1.4.2. Finish active tasks, stop Odwyn and back up `.env`, the entire data directory and any separate Codex home. **Keep each SQLite database with its matching `broker.key`.** Protect backups like credentials.

<details>
<summary><strong>Check a storage migration before applying it</strong></summary>

Read the [migration and recovery guide](docs/SETUP.md#storage-migration-and-backups). With Odwyn stopped, test a copy in a new directory outside live data.

```sh
bun run migrate:storage ./data ../odwyn-migration-check
```

Inspect the report. To apply the migration, use another new backup directory.

```sh
bun run migrate:storage ./data ../odwyn-storage-backup --apply
```

Migration backups cover databases and keys. Keep the full backup for attachment bytes, browser profiles and repositories. If you installed the local model, you can rebuild its index while stopped with `bun run memory:index ./data`.

</details>

## Guides

| For | Read |
| --- | --- |
| Your first lesson | [Illustrated tour](https://cakahlul.github.io/odwyn/) · [Step-by-step examples](docs/GETTING_STARTED.md) |
| Daily use | [Workspace handbook](docs/USAGE.md) · [Responsibilities](docs/RESPONSIBILITIES.md) · [PDF reports](docs/CONVERSATION_REPORTS.md) |
| Repeatable work | [Workflows and skills](docs/WORKFLOWS.md) · [Room handoffs](docs/ROOM_WORKFLOWS.md) · [Recovery](docs/WORKFLOW_RECOVERY.md) |
| Personalization | [Theme Studio](docs/themes.md) · [Character workshop](docs/assets.md) |
| Hosting | [Setup and deployment](docs/SETUP.md) · [Configuration](.env.example) · [macOS Desktop](desktop/README.md) |
| Development | [Code and tests](docs/DEVELOPMENT.md) · [Storage and memory](docs/STORAGE_AND_MEMORY_ARCHITECTURE.md) |

<p align="center">
  <img src="public/mark.svg" width="44" alt=""><br>
  <strong>Odwyn</strong> · Help with the oddly specific.<br>
  <a href="#get-started">Get started</a> · <a href="#manual">Back to the manual</a>
</p>
