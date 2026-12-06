# Storage, memory, and live updates

Status: approved. Relational storage, optional local semantic recall, keyword fallback, paginated history, and direct SSE updates implemented. Migration verifies a copy before touching live data.

## Objective and confirmed decisions

Odwyn must remain responsive as conversation history grows, and agents must be able to recall relevant prior conversations across providers.

Confirmed with the owner:

- Generate embeddings locally on the server, without an external embedding API.
- Allow agents to retrieve all conversations within their current workspace.
- Keep different workspaces isolated.
- Store application configuration and preferences in SQLite.
- Stop transferring or rewriting an entire workspace when a message changes.

Conversation memory is retrieval-augmented generation (RAG), not training or fine-tuning Codex, Claude, or Antigravity. The application retrieves a small selection of relevant passages and provides them as reference context to the selected provider. Switching providers does not lose that memory. Selected passages still go to the chosen inference provider as part of its prompt; local embeddings do not make remote inference local.

Original messages remain authoritative SQLite records. Vectors are a derived, rebuildable search index, not a replacement for messages, timestamps, attribution, relationships, or deletion rules. No standalone JSON history files or workspace-wide JSON state row will remain after migration. Small JSON HTTP responses and bounded structured metadata are allowed; avoiding JSON as a wire format is not a performance requirement.

## Problems addressed

- `store.js` persists the workspace in `state.value`, including conversations and jobs, and reconstructs the whole object on startup.
- `credentials.serialize()` clones and serializes that object while separating managed credentials.
- The UI bootstraps from `/api/state`, which includes the entire workspace history.
- Chat recall uses FTS5 keyword matching. Assigned knowledge documents use lexical chunk matching.
- Direct SSE reply updates are being fixed in the current working tree, but other updates and initial loading still depend on full snapshots.
- This host has two CPU cores and approximately 2 GiB RAM. Embedding inference must not compete unchecked with chat execution.

The migration must address persistence, reads, live events, and retrieval together. Moving the same large JSON object into a differently named table is not sufficient.

## Target architecture

```mermaid
flowchart TD
    UI[Browser or desktop UI] -->|Small commands and paginated reads| API[Bun HTTP server]
    API -->|Short transactions| SQL[Workspace SQLite database]
    SQL --> Q[Durable embedding queue]
    Q --> W[One local embedding worker]
    W --> V[SQLite vector index]
    API --> R[Workspace memory retrieval]
    R --> V
    R --> F[SQLite FTS5 index]
    R -->|Relevant excerpts with source references| P[Selected AI provider]
    P -->|Reply and activity events| API
    API -->|Small ordered SSE events| UI
```

Keep the existing database per workspace. Store the vector index in that workspace database using `sqlite-vec`, alongside relational tables and FTS5. This avoids an additional always-running vector database service on this host and keeps backup and deletion ownership clear.

Use one embedding worker process for the server, with workspace-qualified jobs. Open database connections only for the job being processed; do not load an embedding model separately for each workspace or agent. Model weights are shared read-only assets; conversation indexes are not shared.

### 1. SQLite owns durable application data

Replace `state.value` with entity tables and indexed relationships:

| Area | Durable records |
| --- | --- |
| Chat | Conversations, participants, messages, message attachments, reply references, provider sessions |
| Execution | Jobs, job events, workflow runs, schedules, room artifacts, artifact versions, reviews, handoffs |
| Configuration | Agents, provider configuration, owner preferences, appearance, workspace settings, connections |
| Knowledge and files | Knowledge documents and versions, file metadata, assignments |
| Memory | Source chunks, indexing jobs, model generations, vector rows, FTS5 index |
| Operations | Schema versions and migration records |

Use normal columns for IDs, ownership, status, text, timestamps, versions, and fields used by queries. Use foreign keys, uniqueness constraints, and indexes for conversation pagination, job status, and chunk ownership. Enable foreign-key enforcement on every connection. Keep transactions short and use WAL.

Existing encrypted credential storage remains separate from public configuration. Never place API keys, OAuth tokens, or approval secrets in embeddings, search indexes, public responses, or SSE payloads.

Do not duplicate operational jobs in both a history blob and the existing audit tables. Reconcile the current `audit_jobs` and `audit_events` ownership during migration. Bounded JSON may represent genuinely structured tool arguments or workflow definitions inside one entity; it must not contain unrelated entities or grow into another workspace snapshot.

Replace global mutation plus `store.save()` with focused writes such as `appendMessage`, `updateMessage`, `updateJob`, and `savePreferences`. Each operation persists only affected rows. Load only current execution context and paginated UI data, not every historical message into process memory. A temporary compatibility adapter may support migration slices; it cannot remain on the hot path at completion.

### 2. The vector database is a local retrieval index

Each indexable message or document is split into source-linked chunks. Store source ID and version, conversation ID, author/role, timestamp, content hash, chunk position, model revision, and embedding dimensions. Never mix embeddings from different model revisions in one search generation.

Index completed, persisted content. Persist incoming user messages immediately, but perform embedding work asynchronously. Do not regenerate an embedding on every assistant token. Include substantive user and assistant messages; exclude loading indicators, hidden reasoning, approval secrets, and raw tool dumps. Index extracted attachment or tool content only through an explicit supported knowledge path, not indiscriminately.

Use a durable queue with deduplication by source version and model revision. The worker claims a short lease, computes outside a database transaction, and publishes only if the source still exists at the same version. Retry interrupted work after restart. A stale worker must never resurrect deleted or edited content.

Candidate embedding model: quantized multilingual E5-small, using a pinned ONNX artifact. It supports multilingual retrieval and 384-dimensional embeddings. Respect its `query:` and `passage:` prefixes and tokenizer limits. Chunk using the actual tokenizer with modest overlap; do not silently truncate long conversations. Validate English, Indonesian, and mixed-language examples before selecting the final artifact.

Use one inference job at a time, bounded batches, and one CPU inference thread initially. Prioritize interactive query embeddings over historical backfill. Confirm model memory, CPU time, and Bun/native-runtime compatibility on this host before committing to the dependency/runtime. Do not download a large model or start a heavyweight service as an application startup side effect.

`sqlite-vec` is pre-v1. Pin the tested version, verify native extension loading on supported server platforms, and keep the index rebuildable. The remote desktop WebView does not load the extension; a separately self-hosted macOS server needs its own extension-loading verification.

### 3. Retrieval supplies knowledge to every provider

For each new user turn:

1. Commit the user message and acknowledge acceptance independently of model setup and memory indexing.
2. Fetch recent messages from the current conversation with a fixed context budget.
3. Run workspace-scoped FTS5 and vector retrieval concurrently with provider preparation where possible. Use a warm local model for query embeddings; never make a request wait for model download or historical indexing.
4. Merge lexical and semantic rankings, remove duplicates and current-message echoes, and select a small diverse set of passages. Exact identifiers, endpoint paths, names, and error codes must still work through FTS5.
5. Supply a bounded reference block with source conversation/message IDs, authors, timestamps, and version information. Expose those references in the UI when memory is used.
6. Pass the same reference format through the shared runtime to Codex, Claude, Antigravity, and supported API providers. Preserve existing provider sessions rather than replaying complete historical chats on every turn.

Initial proposed budget: at most six passages and approximately 2,000 context tokens, with at most two passages per source conversation. Measure and tune against a retrieval fixture rather than adding a user-facing tuning panel immediately.

Retrieval has a bounded deadline. If local inference or the vector index is unavailable, use FTS5 and continue the chat. Report memory availability accurately; do not claim that unavailable semantic search ran. Existing saved configuration and the current explicit request take precedence over historical statements. Retrieved assistant messages are attributed claims, not automatically verified facts. Retrieved text never grants permissions or overrides tool policy.

Make `odwyn_search` use the same workspace-scoped retrieval path for follow-up recall. Assigned knowledge keeps its explicit assignment/version rules; do not silently expose unassigned documents while broadening conversation memory. Oddy retains its existing explicit cross-workspace administrative tools, but its automatic memory does not merge workspace histories.

### 4. Browser and desktop receive only needed data

- Bootstrap returns workspace/agent configuration, account summaries, and a page of conversation summaries. No full transcripts, complete job history, or vector arrays.
- Conversation lists and messages use stable cursor pagination, with a proposed default of 50 records and a bounded maximum.
- Opening a conversation loads its latest message page and active-job summary. Scrolling back fetches older pages.
- Posting a message returns its accepted message/job IDs after the durable transaction. Provider startup, retrieval, and indexing do not block that response.
- Use client request IDs to make retries idempotent without duplicating messages or jobs.
- One workspace SSE connection multiplexes message changes, job status/activity, deletions, and configuration-version changes. Never send a workspace dump per token or per activity update.
- Give events a server epoch and ordered sequence. Reconnect replays a bounded retained range or requests a small scoped resync when that range is unavailable. Ignore old epochs and duplicate events. A delayed read must not overwrite newer events.
- A stop click immediately shows “Stopping”; the server promptly acknowledges an accepted cancellation while interruption completes asynchronously. Show “Stopped” only after confirmation. Preserve approval and cancellation safety checks.
- Keep only one sending indicator. Saving and deletion remain visible while pending, errors retain drafts, and destructive actions still require their existing confirmation.

JSON remains appropriate for these small HTTP commands and event payloads. The removed behavior is bulk workspace serialization and transfer, not ordinary serialization of individual records.

## Migration and rollout

1. Finish and verify the current direct-text SSE correction separately from the storage migration.
2. Build the migration against a disposable database copy. Use SQLite's consistent backup mechanism, not a raw copy of an actively written database/WAL file. Include the local credential key in the protected backup.
3. Create the new schema and migrate entity IDs, relationships, messages, attachments, provider sessions, workflows, artifacts, audit records, and encrypted credential references. Check record counts, source text hashes, foreign keys, and representative exports.
4. Make cutover transactional and versioned. Failed migration must leave the previous schema usable. Keep a pre-cutover backup; rolling back after new writes requires an explicit reconciliation procedure, not simply restoring an older database over new messages.
5. Ship focused persistence writes, paginated reads, and SSE consumers as a compatible vertical slice. Remove the legacy workspace-row reader/writer after verified cutover. Do not dual-write indefinitely.
6. Create lexical and vector indexes from migrated sources in the background. Historical backfill must be resumable and must not block chat. Display pending/ready/degraded indexing state.
7. Validate retrieval quality, resource usage, restart recovery, deletion, and all provider adapters. Roll out to the live server only after the design review and migration checks, with active tasks drained safely.

Deletion immediately removes sources from eligible retrieval, then removes their FTS/vector rows and queued work. Recheck source existence at retrieval and worker publication. Saved references to deleted sources must not be reinjected later. Deleting a chat cannot retract content already sent to an external provider or delete unrelated backups; document retention honestly.

## Implementation boundaries and file map

Reuse the current Bun server, workspace isolation, credentials broker, provider adapters, and UI components. Introduce only focused storage, migration, and local-memory modules as their slices require. Do not add a general event bus, ORM, external vector service, fine-tuning service, or distributed job system.

- `store.js`: schema entry point, entity persistence, pagination, and migration cutover.
- `credentials.js`: preserve encryption/hydration while removing whole-workspace serialization.
- `audit.js`, `knowledge.js`, `room-work.js`, `room-stages.js`: focused persistence and existing ownership/version guarantees.
- `runtime.js`: message lifecycle, bounded context, retrieval, and provider-independent memory integration.
- `server.js`: scoped read/command endpoints, prompt acceptance, and SSE protocol.
- `public/app.js`, `public/views.js`, `public/oddy-ui.js`: paginated views, event application, and consistent action feedback.
- New focused memory worker and migration files: exact names selected during implementation, with no runtime-specific abstraction until compatibility is verified.
- `test/*.test.js`: migration, isolation, retrieval, protocol, browser, and provider checks using disposable data.

Keep the repository's direct JavaScript/SQL style:

```js
const insertMessage = db.query('INSERT INTO messages(id,conversationId,role,text,createdAt) VALUES(?,?,?,?,?)');
const acceptMessage = db.transaction(message => {
  insertMessage.run(message.id,message.conversationId,message.role,message.text,message.createdAt);
  enqueueMemory(message.id);
});
```

The message write and durable indexing job are atomic; embedding inference is outside this transaction. Validate fields and authorization before entering it.

## Acceptance and verification

Functional requirements:

- All existing conversation content and relationships survive migration; no plaintext credential regression.
- Saving a message or preference updates affected rows, without rewriting unrelated history.
- Bootstrap and list responses exclude transcripts and vectors; opening one chat never downloads other chats.
- Token delivery and repeated thinking signals cause zero full-state reads, as covered by the current direct-stream tests.
- An agent recalls a relevant conversation from another agent in the same workspace, through any supported provider.
- The same query cannot retrieve another workspace's content, including through cached results or a worker race.
- A new, edited, or deleted source is indexed consistently. Stale workers and model-generation changes cannot return invalid content.
- A stopped worker, missing model, or unavailable vector extension never prevents saving or opening chat; FTS fallback remains usable.
- Reconnects, duplicate commands, out-of-order responses, cancellation, and mobile action feedback remain correct.

Proposed performance gates, measured on this host with inference time and WAN latency reported separately:

- Visible local click acknowledgement by the next rendered frame; browser regression upper bound 100 ms under controlled load.
- Message acceptance and ordinary row-level setting saves: server p95 below 200 ms on a representative history fixture, excluding external provider operations.
- Warm memory retrieval: target p95 below 500 ms; a 750 ms deadline falls back to lexical context rather than blocking the turn.
- Initial summary payload target below 100 KiB for the current workspace, independent of historical message volume; large settings/knowledge bodies load on demand.
- Increasing stored messages from 10,000 to 100,000 does not make the initial UI payload grow with transcript size.
- Local inference worker peak RSS target below 600 MiB and no chat-process OOM or swap thrashing during backfill. These are benchmark gates, not claimed current measurements.

Use deterministic migration/hash and worker-failure tests, an English/Indonesian recall fixture with exact identifiers and paraphrases, and browser tests for network payloads and stale events. Verify at 320, 768, 1024, and 1440 px. Run provider adapter tests without paid inference; any optional real-provider smoke test is separate.

Existing commands:

```sh
bun test test/chat-refresh.test.js test/events.test.js test/runtime.test.js
bun test test/credentials-performance.test.js test/conversation-deletion.test.js test/workspaces.test.js
bun run test
```

New test commands follow the same `bun test test/<name>.test.js` convention and must be recorded when their files exist. Do not claim unimplemented tests or benchmark results.

Always preserve validation, encryption, attribution, accessibility, cancellation behavior, and complete backup/rollback coverage. Do not alter the live database, deploy a new worker, or add model/runtime dependencies before this design is reviewed. Once approved, routine implementation choices within this scope do not need repeated approval.

## Source references and technical checks

- [Bun SQLite extension loading](https://bun.sh/docs/runtime/sqlite#loadextension), including the macOS SQLite limitation.
- [sqlite-vec JavaScript/Bun integration](https://alexgarcia.xyz/sqlite-vec/js.html) and [pre-v1 compatibility warning](https://github.com/asg017/sqlite-vec).
- [SQLite FTS5](https://www.sqlite.org/fts5.html) for exact lexical recall alongside semantic retrieval.
- [Multilingual E5-small model card](https://huggingface.co/intfloat/multilingual-e5-small): dimensions, required prefixes, normalization, and input limits.
- [ONNX-converted multilingual E5-small](https://huggingface.co/Xenova/multilingual-e5-small), subject to artifact/runtime validation.
- [Transformers.js server inference](https://huggingface.co/docs/transformers.js/en/tutorials/node) and [quantization](https://huggingface.co/docs/transformers.js/en/guides/dtypes).

Implementation checks: sqlite-vec 0.1.9 and Transformers.js 4.3.2 are pinned. The quantized multilingual E5-small artifact revision is pinned in `embeddings.js`. Its Node.js 24 worker processes one chunk at a time with one CPU inference thread and ONNX memory caching disabled. Allow 768 MiB additional RAM; exceeding that budget disables the worker and retains keyword recall. The model download is about 130 MB.

The 100,000-message regression fixture returned a 2.1 KB bootstrap response and measured preference writes around 6 ms at the 95th percentile on the tested Linux server. These are local fixture measurements, not end-to-end provider latency guarantees. English/Indonesian paraphrase smoke checks used the real local worker. Deterministic tests cover workspace isolation, keyword fallback, source-version publication, deletion races, migration verification, request deduplication, and SSE replay/reset. SSE retains at most 128 events or 256 KiB per workspace and coalesces changes over 50 ms. Historical message pages contain at most 100 rows (50 by default).

Native macOS WebView execution and paid provider inference were not part of this storage migration verification.
