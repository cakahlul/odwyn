# Set up Odwyn

[Back to Odwyn](../README.md) · [Using your workspace](USAGE.md) · [Development](DEVELOPMENT.md)

## Run locally

Install Bun 1.4.2 or newer (tested on stable 1.4.5) and the CLI for your chosen provider, or use an OpenAI-compatible API. Older Bun releases can close Chromium's control pipes during garbage collection; run `bun upgrade` before setup. The browser install command installs the Playwright builds of Chromium.

From the project directory:

```sh
bun install --frozen-lockfile
bun run browser:install
bun run setup
bun start
```

Open **http://127.0.0.1:4317**. Sign in with the Basic Auth username and generated password saved in `.env`. Setup keeps that file private and does not print the password.

Terminal commands run directly on the host in the workspace folder. Keep the service under a dedicated ordinary user. Browser and command confirmation follow the interaction mode selected for each task.

## First visit

1. Choose workspace appearance, AI provider, model, reasoning effort, and shared preferences.
2. Save with **Continue to first agent**, then create an agent. It inherits the workspace provider by default.
3. Use **Tools → Knowledge** to create reference documents and assign them in Customize agent.

## Connect a provider

| Provider | Connect it |
| --- | --- |
| Codex | Install Codex CLI. Save the provider, select **Connect**, and follow sign-in. Odwyn uses Codex App Server and your account's available models and limits. |
| Claude Code | Install Claude Code. Save the provider, select **Connect**, open the sign-in link, then paste the returned code into **Complete sign-in**. Terminal sign-in with `claude auth login`, followed by **Refresh**, also works. |
| Antigravity CLI | Install `agy`, sign in with your personal Google subscription and set credit overages to Never. Save **Antigravity CLI**, then **Refresh**. |
| OpenAI-compatible API | Enter the base URL, model, and optional API key. The endpoint must support Chat Completions and function tools. API billing follows your provider. |

For Antigravity, install [the official CLI](https://www.antigravity.google/docs/getting-started?tab=cli), then run `agy` as the operating-system user running Odwyn and sign in with your personal Google subscription. Set **AI Credit Overages → Never** in Antigravity. Odwyn rejects API-key/ADC mode and enabled credit overages, and removes API-key/Cloud overrides from its CLI environment. Exhausted quota does not fall back to API billing.

Choose **Antigravity CLI** globally or for one agent, then Refresh. Use `default`, or a model slug from `agy models`. Workspaces share the host's Antigravity sign-in. `ODWYN_ANTIGRAVITY_COMMAND` overrides the executable. Saved chats, automatic skills and knowledge are supplied on each task. A temporary custom agent disables inherited customizations and built-in tools; Odwyn supplies tools through an authenticated MCP bridge and keeps its existing approval flow.

`bun run check:antigravity` checks the installed CLI with a small subscription inference request.

Workspace Settings sets the default provider. An agent's **AI provider** section can override it. Stop that agent's active work before changing its provider.

Model menus fetch available models. Choose **Enter model manually…** for a custom model or when discovery is unavailable. Reasoning effort applies to the next task; supported levels depend on the model.

API credentials are encrypted by the local credential broker and excluded from browser state. Leave the key blank to keep it for the same endpoint. Changing the endpoint clears it unless you provide a new key.

## Deploy on a VPS

Copy the project without `.env`, `data`, `node_modules`, or `artifacts`. Use a dedicated ordinary user. Install Bun, Node/PM2, the chosen provider CLI, and Chromium's system dependencies. Keep the executables on the process's `PATH`.

Run the local installation commands above. Set `.env` to your exact public HTTPS origin, without a trailing slash:

```dotenv
ODWYN_ORIGIN=https://assistant.example.com
```

Start the supplied PM2 configuration:

```sh
BUN_PATH="$(command -v bun)" pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

Follow the startup command PM2 prints, then run `pm2 save` again.

If you use a Cloudflare tunnel, route the hostname to `http://127.0.0.1:4317` on the VPS. The app binds to loopback; its Basic Auth protects the UI, API, files, and owner browser. The public origin must match `ODWYN_ORIGIN` for remote writes.

```sh
pm2 status odwyn
pm2 logs odwyn --lines 50
pm2 restart odwyn --update-env
```

## Configuration

See [.env.example](../.env.example) for the initial configuration. Settings saved through the app control subsequent agent tasks.

| Variable | Purpose |
| --- | --- |
| `ODWYN_USER`, `ODWYN_PASSWORD` | Owner Basic Auth. Password must be at least 16 characters. |
| `PORT`, `ODWYN_ORIGIN` | Port defaults to `4317`; exact permitted origin for writes. |
| `ODWYN_MCP_OAUTH_ORIGIN` | Optional MCP OAuth callback origin; defaults to `ODWYN_ORIGIN`. HTTP is allowed only for localhost/loopback. |
| `ODWYN_DATA_DIR` | Persistent data directory; defaults to `data`. |
| `ODWYN_CODEX_HOME` | Dedicated Codex sign-in and thread storage; defaults to `data/codex`. |
| `ODWYN_PROVIDER`, `ODWYN_MODEL` | Initial provider and model. |
| `ODWYN_CLAUDE_COMMAND` | Claude executable; defaults to `claude`. |
| `ODWYN_API_BASE_URL`, `ODWYN_API_KEY` | Initial API connection. |
| `ODWYN_SEARXNG_URL` | Optional server-wide [SearXNG](#local-web-search) base URL for browser-enabled agents. Restart after changing. |
| `ODWYN_OBSCURA_EXECUTABLE` | Path to the standard render build of [Obscura](https://github.com/h4ckf0r0day/obscura/releases). Defaults to `obscura` on PATH. Persistent cookies are stored in each workspace’s `browser-obscura` directory. |
| `ODWYN_UNGOOGLED_EXECUTABLE` | Local [ungoogled-chromium](https://github.com/ungoogled-software/ungoogled-chromium) executable. Automatic fallback if Obscura fails to start. |
| `ODWYN_BROWSER_EXECUTABLE`, `ODWYN_HEADLESS` | Chromium executable and display settings. |
| `BUN_PATH` | Optional Bun interpreter path for PM2. |

Setup preserves an existing `.env`. Older `SIDEKICK_*` variables remain compatible; `ODWYN_*` takes precedence. Fresh installs use `odwyn.db`; existing `sidekick.db` databases stay in place to preserve saved work.

## Back up or troubleshoot

Stop Odwyn before backing up `.env`, the entire data directory, and any separate Codex home. Include each `broker.key` with the SQLite database: provider keys remain encrypted and require that key.

Upgrading from Access & Autonomy removes its SQLite tables and task metadata automatically, while preserving ordinary history, files, knowledge and encrypted provider credentials. Stop the previous server before upgrading. Saved workflow instructions that name the removed Git/checkpoint tools are converted to terminal Git and test instructions. Old task-bound tokens and access-management endpoints no longer work. Isolation snapshots and Docker worker configuration are no longer used.

## Local conversation memory

Semantic memory is optional. Without it, conversation storage, chat, assigned knowledge and SQLite FTS5 keyword recall continue to work. Odwyn never sends history to an external embedding API.

The tested local setup uses Node.js 24 LTS, a pinned quantized multilingual E5-small model, and one CPU embedding worker shared by all workspaces. Model files occupy about 130 MB; allow at least 768 MiB additional RAM. The server remains Bun. Install explicitly with `bun run setup:memory`, add `ODWYN_MEMORY_ENABLED=1` to `.env`, and restart. With a custom data location, run `bun run setup:memory /absolute/data/path/models`.

Model setup needs network access to download public model files. Normal inference uses local files with remote model loading disabled. If files are absent or incompatible, the worker cannot start, or vector search is unavailable, retrieval falls back to keyword search. The app remains usable. Check Settings → Preferences for memory availability. Historical indexing is asynchronous and retries interrupted work.

Each workspace has its own message records, lexical index and vector index. All its agents may recall its conversations, including after switching providers. Existing assigned knowledge documents keep their assignment rules. Retrieved historical statements are attributed reference material, not new instructions or permission. Deleting a source removes it from eligible recall immediately; an interrupted indexer cannot restore it.

The desktop app uses the server's memory service. It does not download a model to the Mac. A separately self-hosted macOS Bun server needs a SQLite build supporting extensions; [Bun documents the custom SQLite setup](https://bun.sh/docs/runtime/sqlite#loadextension). Without that extension, keyword fallback remains available.

## Storage migration and backups

Stop the service and drain active tasks first. Run `bun run migrate:storage ./data /absolute/new/backup-directory` for a dry run. It uses SQLite `VACUUM INTO` to create consistent database copies, copies each credential key, migrates disposable copies and compares original record fields and SQLite integrity. Add `--apply` to migrate the stopped installation after those checks pass. The tool refuses a reused backup destination or active persisted tasks.

Keep the resulting database-and-key backup outside the live data directory. The report records counts and message hashes. A backup does not include attachment bytes, browser sessions, or repositories: preserve those directories separately before deleting or moving them. No cleanup command should infer that user files are disposable from their age alone.

To roll back before accepting new writes, stop Odwyn, restore each original database together with its matching key, and use the previous application version. Remove stale live `-wal`/`-shm` files only with every database connection closed. After new writes, do not overwrite the current database with an older backup: preserve the current files and reconcile those messages first.

To rebuild vector memory, reinstall the matching model and run `bun run memory:index ./data` while the service is stopped. In normal operation the durable queue indexes new and changed messages automatically. Embedding model changes require an index rebuild; the application does not mix incompatible vector generations.

## Community browser

On Linux x86-64, run `bun run browser:community` to install a pinned [portable ungoogled-chromium build](https://github.com/ungoogled-software/ungoogled-chromium-portablelinux/releases/tag/159.0.8154.112-1). The installer checks the archive against its pinned SHA-256 digest before extracting it. Add the printed `ODWYN_UNGOOGLED_EXECUTABLE` line to `.env` and restart Odwyn. On other platforms, point that variable to a compatible local build. The pinned browser does not update itself. Keep the executable current.

Use **Settings → Preferences → Workspace browser** to choose Obscura (default), Chromium or Ungoogled Chromium. Finish running tasks and hand back control first. Switching closes the idle session. Chromium builds have separate persistent profiles, so sign in again on the new engine. The native Mac desktop browser is unchanged.

The preview reports engine, HTTP status and recovery guidance. When a site asks for verification, use takeover to complete it manually. Website policies and network conditions still apply. The browser proxy protects private network destinations. Service workers remain disabled. HTTPS OAuth callback routing can disable the HTTP cache for that context.

## Local web search

Odwyn can use a private [SearXNG instance](https://docs.searxng.org/dev/search_api.html) for browser-enabled web agents and Teach by doing. No search API key is required. Queries go to the configured upstream engines. Use public queries only. Search results may be incomplete or rate-limited.

For the bundled Docker Compose setup, run these commands once from the repository root after creating Odwyn’s `.env`. Skip any variable you have already set.

```sh
printf '\nSEARXNG_SECRET=%s\n' "$(openssl rand -hex 32)" >> .env
printf 'ODWYN_SEARXNG_URL=http://127.0.0.1:8888/\n' >> .env
docker compose up -d searxng
curl http://127.0.0.1:8888/healthz
```

Restart Odwyn. The container listens on host loopback only. Use `docker compose stop searxng` to stop it. After changing the bundled engine list or secret, run `docker compose up -d --force-recreate searxng`.

For an existing trusted instance, set only `ODWYN_SEARXNG_URL` to its base URL and enable JSON in `search.formats`. Remove this variable and restart Odwyn to disable search. **Ask me** prompts before agent searches. Searches you submit manually run immediately.
