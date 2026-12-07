# Chat redesign verification

Starting checkout: `605f5c689e30227a3302506f284af2b2090f2b97`, compared with review `05128b7`. No deployment, push, installer publication or user-data migration.

## Audit and changes

The starting checkout already contained keyed transcript reconciliation, visible-message scroll anchors, SSE epoch/replay handling, streamed-message retention across stale snapshots, an exact-payload session outbox, durable `command_receipts`, and explicit room redirection. Those mechanisms remain shared by mobile and desktop clients. Baseline reproduction used disposable Bun/SQLite fixtures before production edits; room drafts still leaked through agent-scoped keys, and open chat retained the tall header and permanent dock.

- Open chats now use a 52 CSS px header and one-line 52 px composer, excluding safe areas. Back opens Conversations. Secondary actions and workspace navigation live in More; no fixed bottom navigation inside chat. Desktop keeps its collapsible roster and centered 820 px thread/composer; medium windows collapse the roster. Browser/activity opens as an optional overlay.
- Replies retain static author avatars/names, readable Markdown and contained code scrolling. Reply/Copy share one accessible message menu. Working state remains in the existing footprint with detailed progress one tap away. Existing questions, approvals, review gates, targeting, Stop and browser takeover remain.
- Draft keys now include workspace and conversation, with a separate new-chat key. Text, quote, attachments, recipient and mode move together. Unchanged composer mentions also remain mounted across unrelated updates. Unchanged composer mentions also remain mounted across unrelated updates. Temporary first-send drafts reconcile to the accepted conversation; rejection preserves a newer draft and restores the new-chat address. Retry retains the original request ID, route and serialized payload. No automatic reload submission.
- Scoped snapshots now flush pending streamed text before reading SQLite, so their revision cannot outrun their messages. A regression reproduced the missing-first-reply race before this fix.
- Accepted work stays on the server. Reopening reads progress/questions/results without another command. Restart recovery retains Interrupted/manual-review behavior. No provider startup or authorization policy changed.

## Desktop entry point and packaging

`desktop/src-tauri/tauri.conf.json` bundles `desktop/ui` as the connection launcher, not the chat. The macOS setup in `desktop/src-tauri/src/main.rs` creates the launcher; connecting creates an external, same-origin remote WebView. `auth.m` loads the configured server origin with `NSURLRequestReloadIgnoringLocalCacheData`. Server UI assets already use `Cache-Control: no-store`; new CSS, character modules, models and portraits use that same policy. There is no duplicated packaged chat bundle or service worker to refresh.

When the owner serves these server changes, chat updates arrive through the remote UI on the next load/reload; this change needs no rebuilt installer. Launcher, native menu/title bar, resize behavior, incognito session, DOM file-drop support, origin restrictions, downloads and updater/distribution policy were preserved. The native window has minimum size 650×500; desktop-browser measurements at smaller widths are separate evidence.

Local `desktop` dependency installation succeeded. The existing `bun run build` was attempted unchanged: on Linux, Tauri rejects the macOS `--bundles app` target (supported Linux targets are different). No supported macOS window, physical iPhone or remote/staging test account was available. Browser/WebKit emulation and launcher tests do **not** verify the installed macOS app. Native resizing, native clipboard/file chooser, actual Safari keyboard/toolbar transitions and remote-account behavior remain unverified.

## Characters

Moro (river clay), Nori (sage felt) and Tavi (painted ceramic/brass) use original authored geometry and five glTF animation clips: idle, acknowledge, working, waiting, completion. Each has a distinct idle. Static PNG portraits are rendered from the same GLBs. No external models/textures or Dot assets were used. Three.js is MIT licensed; its license and provenance accompany the assets.

`bun run build:characters` builds the models and lazy renderer bundle; `bun scripts/render-characters.js` renders matching portraits and records the state clip. Production serves the checked-in assets; no runtime asset generation or framework rewrite.

Portraits paint first. Motion is **off by default**, workspace-local and optional. The renderer is imported only when enabled, uses one canvas, caps resolution/pixel ratio and 30 fps, pauses hidden/offscreen, respects reduced motion and falls back when WebGL is unavailable or measured render CPU exceeds 8 ms over 50 warmed frames. Message avatars stay static. State changes do not restart per token; reconnect does not replay old completion. Software-rendered local checks cannot establish phone/Mac GPU or energy performance.

## Evidence and measurements

The fixture uses 16 fixed messages, a mocked provider and 12 SSE text samples per client. Tap-to-bubble and event-to-text use two animation frames after the DOM change as a **paint proxy**, not physical display timing. SSE timing begins at browser event receipt, excluding transport, provider startup and inference. No provider-speed improvement is claimed. One tap sample per client is insufficient for a latency percentile or production SLA.

The following figures are local fixture measurements, not a provider or native-device benchmark.

Before/after images and raw measurements live in `artifacts/chat-redesign/`. Linux WebKit is labeled emulation, never physical Safari or the native desktop app.

<!-- measured-results -->

## Measured results

At 390×844 CSS px, transcript height rose from approximately 626.8 to 726.0 px: **99.2 px (15.8%) gained**. Assistant width rose from 314 to 366 px. The mobile header fell from 64 to 52 px, composer from 62 to 52 px, and the 67.2 px fixed navigation disappeared. Desktop transcript height increased by 22 px on the fixture.

| Client | Transcript before → after (px) | Tap → bubble before → after (ms) | SSE → text median before → after (ms) | SSE → text p95 before → after (ms) |
|---|---:|---:|---:|---:|
| chromium-390 | 626.8 → 726.0 | 27.6 → 29.8 | 31.1 → 31.6 | 38.2 → 34.0 |
| webkit-390 | 626.8 → 726.0 | 3140.0 → 143.0 | 46.5 → 40.5 | 172.0 → 58.0 |
| chromium-800 | 754.0 → 776.0 | 32.3 → 29.1 | 31.2 → 31.7 | 39.4 → 37.0 |
| chromium-1440 | 854.0 → 876.0 | 45.7 → 32.1 | 31.8 → 30.5 | 37.6 → 32.8 |

The baseline WebKit tap sample contained a 3.14-second outlier. Keep it visible; one sample does not establish causation or a reliable speedup. Twelve SSE samples also make p95 effectively the largest observation.

| Motion enabled (Moro, one canvas) | Tap → bubble (ms) | SSE median / p95 (ms) | Warm render CPU (ms/frame) |
|---|---:|---:|---:|
| chromium-390 | 30.6 | 14.5 / 38.3 | 0.53 |
| webkit-390 | 175.0 | 48.0 / 55.0 | 1.58 |
| chromium-800 | 32.8 | 11.4 / 36.7 | 0.68 |
| chromium-1440 | 30.7 | 14.4 / 57.4 | 0.72 |

The enabled fixture rendered 11,408 triangles at most 30 fps. CPU timings exclude asynchronous GPU work. Some enabled samples regressed relative to static, so motion remains **off by default**, even though local warm render CPU was below the automatic fallback threshold. Phone/Mac GPU, memory, battery and energy budgets are unverified.

The earlier 20–25 second first-reply stalls were traced to snapshot revisions overtaking the 200 ms message-write batch. The API regression failed before the snapshot fix and passed after it. Earlier raw motion measurements are retained as `after-3d-initial.json` and `after-3d-before-snapshot-fix.json`; final tables use `after-3d.json`. Canvas buffers also resize only when dimensions change.

## Screenshots and clip

- iPhone-width Linux WebKit (emulation): [before](../artifacts/chat-redesign/before-webkit-390.png), [after](../artifacts/chat-redesign/after-webkit-390.png), [working](../artifacts/chat-redesign/after-working-webkit-390.png).
- Narrow desktop browser, 800 px: [before](../artifacts/chat-redesign/before-chromium-800.png), [after](../artifacts/chat-redesign/after-chromium-800.png), [working](../artifacts/chat-redesign/after-working-chromium-800.png).
- Wide desktop browser, 1440 px: [before](../artifacts/chat-redesign/before-chromium-1440.png), [after](../artifacts/chat-redesign/after-chromium-1440.png), [working](../artifacts/chat-redesign/after-working-chromium-1440.png).
- Character picker: [desktop](../artifacts/chat-redesign/character-picker-1440.png), [mobile](../artifacts/chat-redesign/character-picker-390.png).
- [Three-character state clip](../artifacts/chat-redesign/character-states.webm) uses the actual GLB renderer in a local character studio, not the installed desktop app. [Studio still](../artifacts/chat-redesign/character-studio.png).
- Raw paint-proxy measurements: [before](../artifacts/chat-redesign/before.json), [after](../artifacts/chat-redesign/after.json), [motion enabled](../artifacts/chat-redesign/after-3d.json).

## Verification

- `bun run test`: **255 passed, 0 failed**; the final floor-shadow-only rendering cleanup was followed by the character checks below. [Full log](../artifacts/chat-redesign/full-tests.txt).
- Requested focused suites (`chat-refresh`, `mobile-shell`, `message-quotes`, `events`, `storage-api`, `rooms`, plus characters): **31 passed, 0 failed**. [Focused log](../artifacts/chat-redesign/focused-tests.txt).
- Final character/room identity, mention-node continuity and Chromium/WebKit mobile checks: **5 passed, 0 failed**. [Log](../artifacts/chat-redesign/character-mobile-mention-tests.txt).
- Coverage includes lost committed responses and same-ID retries in private/targeted/broadcast rooms, one user message per multi-job round, stale snapshots, paginated history during streaming, selection and form persistence, workspace/room/new-chat draft isolation, rejection with newer drafts, explicit redirects, closed clients/reopening, restart Interrupted state, static/no-WebGL/reduced-motion fallback, one canvas, actual working-agent identity and no old completion on reconnect.
- After the final portrait shadow cleanup, character checks passed again: **2 passed, 0 failed**. [Log](../artifacts/chat-redesign/final-character-tests.txt).
- `bun run build:characters`: passed. [Build log](../artifacts/chat-redesign/character-build.txt). The bundled renderer contains the full Three.js MIT notice.
- `bun test desktop/test`: **1 passed, 1 skipped, 0 failed**. The skipped native macOS WebView confirmation test requires macOS; the passing sign-in test uses the existing launcher harness. [Log](../artifacts/chat-redesign/desktop-tests.txt).
- Existing desktop build command attempted unchanged; **blocked on Linux's unsupported macOS app bundle target**. [Build log](../artifacts/chat-redesign/desktop-build.txt). No installed-app or physical-iPhone screenshot is claimed.
- Character portrait/clip and actual appearance-picker capture script completed successfully. `git diff --check` passed. No real provider inference, remote/staging account, physical Safari keyboard/browser-toolbar transition or native app resize/clipboard/attachment chooser was verified.

## Changed files

The production changes are chat layout/composer continuity, draft identity, snapshot freshness, profile selection and optional character assets. Oddy product code, runtime authorization/execution, storage schema, desktop distribution and updater policy were not changed. Existing UI tests now enter actions through More when the workspace dock is hidden.

```text
bun.lock
docs/CHAT-REDESIGN.md
docs/DEVELOPMENT.md
package.json
public/app.js
public/browser-ui.js
public/character-renderer.bundle.js
public/character-renderer.js
public/characters-ui.js
public/characters.js
public/characters/PROVENANCE.txt
public/characters/THREE-LICENSE.txt
public/characters/moro.glb
public/characters/moro.png
public/characters/nori.glb
public/characters/nori.png
public/characters/tavi.glb
public/characters/tavi.png
public/chat.css
public/customize.js
public/index.html
public/profile.js
public/views.js
scripts/build-characters.js
scripts/measure-chat.js
scripts/render-characters.js
server.js
state-view.js
test/action-feedback.test.js
test/agent-appearance-ui.test.js
test/agent-default-skills.test.js
test/agent-history-ui.test.js
test/appearance.test.js
test/attachments.test.js
test/audit-ui.test.js
test/browser-control.test.js
test/bubbles.test.js
test/characters.test.js
test/chat-bubbles.test.js
test/chat-refresh.test.js
test/connections-ui.test.js
test/conversation-workspace.test.js
test/home.test.js
test/interactive-results.test.js
test/knowledge-ui.test.js
test/mention-navigation.test.js
test/message-quotes.test.js
test/mobile-shell.test.js
test/oddy-ui.test.js
test/provider-settings-ui.test.js
test/provider-settings.test.js
test/provider-usage.test.js
test/room-review-ui.test.js
test/room-stages-ui.test.js
test/rooms.test.js
test/sidebar.test.js
test/skill-import.test.js
test/storage-api.test.js
test/tutorials-ui.test.js
test/workflow-launch-ui.test.js
test/workflow-library-ui.test.js
test/workspace-homes-ui.test.js
tests/browser-page.js
```
