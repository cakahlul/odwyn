# Development and verification

[Back to Odwyn](../README.md) · [Setup](SETUP.md)

Odwyn uses Bun HTTP/SQLite, native HTML/CSS/JavaScript and Playwright with Chromium-compatible browsers and Firefox. `server.js` handles routes, `runtime.js` executes tasks and workflows, and `store.js` persists state. `credentials.js` encrypts provider keys and redacts managed secrets. Login, origin validation, request limits, file path validation and the browser’s public-network proxy remain enforced.

Browser and desktop WebView clients receive workspace change notifications through authenticated SSE at `/api/events?workspace=…`; Oddy uses `/api/oddy/events` while its panel is open. Text updates coalesce over 50 ms and carry the current reply directly in `chat` events, without fetching the workspace state. Other changes invalidate the existing revision-aware state snapshots. Clients retain newer streamed text when a slower snapshot arrives. SSE uses epoch-scoped sequence IDs and a bounded replay buffer. Reconnects replay retained events or request a scoped snapshot. Commands still use HTTP requests; provider transports stay native. Proxies must pass streaming responses without buffering; responses include `X-Accel-Buffering: no`. `/api/state` returns bounded summaries; `conversationId` adds the latest 50 messages. `/api/conversations/:id/messages?before=…` pages older history. Settings and full tool definitions use their own endpoints.

Chat updates reuse message rows and preserve the reader’s visible message when streaming or prepending history. The workspace-scoped session outbox retains the exact serialized request for uncertain delivery; Retry reuses its `requestId`. Owner messages and job summaries expose that ID so HTTP and SSE can reconcile in either order. Room message requests that interrupt active work must explicitly include `redirect: true`; ordinary Send never cancels a discussion. Creating a room prepares available provider transports or SDK imports in the background, without starting inference or changing tool authorization.

Chat uses the same remote UI in browsers and the macOS wrapper; the wrapper bundles only its connection launcher. See [chat redesign verification](CHAT-REDESIGN.md) for packaging, screenshots and measured limits. `bun run build:characters` rebuilds the original GLBs and lazy renderer; `bun scripts/render-characters.js` regenerates matching portraits and the state clip. Character motion is optional and off by default.

Run `bun run test` for the regression suite. Each test file runs in a separate process to keep browser and SQLite handles local. Focused checks use `bun test test/<name>.test.js`. Browser checks require installed Chromium; `bun run browser:install` installs it.

`bun run check:settings`, `bun run check:workflows` and `bun run check:browser` exercise the UI with disposable data. `bun run check:codex` uses real subscription inference and consumes allowance.

`test/access-removal.test.js` covers removal of old access tables, preservation of history and handoff packages, credential migration, repeat opens and transaction rollback when a provider key is unavailable.

Terminal tools execute host commands under the service user. Native provider command tools remain disabled; use the application’s terminal/browser tools and selected interaction mode. Keep `.env`, data and provider homes private. Back up SQLite and its local `broker.key` together with the service stopped.

`records.js` stores messages, entity metadata, attachments, provider sessions, and settings in SQLite tables. `room-records.js` stores artifacts, versions, reviews, and handoffs. Streaming saves touch changed message rows. The former `state.value` workspace blob is read only during migration, then dropped.

`memory.js` combines SQLite FTS5 with optional sqlite-vec retrieval. `embeddings.js` shares one local Node worker across workspaces; each workspace keeps its own index. Missing model files, worker failures, retrieval deadlines, and unavailable vector extensions retain keyword recall. `bun run setup:memory` explicitly installs the model; normal startup never downloads it.

Run `bun test test/records.test.js test/memory.test.js test/storage-api.test.js test/storage-migration.test.js` for migration preservation, source-version/deletion races, model-free fallback, durable command deduplication, and the 100,000-message bootstrap check. See the [setup guide](SETUP.md#storage-migration-and-backups) before migrating real data.
