# Odwyn redesign — current completion checklist

**Integrated under PM2.** Local authenticated responses for library.css, workspace.css and app.js matched source after restart. The December 27 run passed 288 tests and failed two. Mobile shell and Theme Studio passed on targeted reruns after fixes.

## Active eight-point delivery

1. [x] Apply shared surfaces across Home, conversations, agent management and workspace libraries.
2. [x] Give primary destinations their own history entries and mobile Settings a category index with draft protection.
3. [x] Review Tools, workflow canvas and node layouts in Chromium.
4. [x] Apply glass and motion preferences to shared navigation and reading controls.
5. [x] Generate workspace-scoped GLB and portrait assets from supported local prompts.
6. [ ] Customized robot portrait checked with WebGL disabled. Reviewed five poses per clip across all six built-in models (150 frames). Inspected 120 crossfade midpoints and 30 reversals. Physical-device playback remains open.
7. [x] Capture browser layouts in artifacts/continued and verify local PM2 delivery.
8. [x] Browser, workflow and visual checks passed. The full run covered 89 files. The two affected files passed separately after fixes.

## Implemented

- [x] Shared typography, spacing, focus, material and motion tokens integrated with the existing frontend.
- [x] Theme Studio presets replace the competing workspace palette picker; Custom opens the Studio.
- [x] Versioned theme import/export, local persistence, palette editing, glass/motion controls and preview.
- [x] Theme-aware dimensional navigation icons and solid rendering when backdrop filters are unavailable.
- [x] Preserve legacy agent palette overrides; explicit Agent Studio themes take precedence.
- [x] Distinct Home overview, readable conversation previews, preserved drafts and activity ordering.
- [x] Floating chat controls/composer, centered identity, open assistant surfaces and responsive rich content.
- [x] Save character camera/orbit/zoom, including still WebGL views with animation disabled.
- [x] Reproducible headless model/export/portrait pipeline; existing Classic identities remain available.
- [x] Improved mobile workflow canvas, inspector, touch targets and keyboard Undo.
- [x] Compact Settings/agent sections and tool libraries; mobile forms retain accessible controls.
- [x] Shared visible-text control names, keyboard-scrollable Oddy transcript and 44px mobile form actions.
- [x] Aligned routine/room headings with close controls and stable mobile agent editor Save/Cancel footer.
- [x] Plain-text previews also remove Markdown table separators, numbered-list markers and fenced-code language labels.
- [x] Minimal/system reduced motion suppresses pressed and hovered button deformation.
- [x] Chat navigation capsules fit their controls; agent identity uses a plain centered label instead of an outlined name pill.

## Earlier snapshot checks (historical evidence)

- [x] Integrate Conversations Back/Forward behavior, contextual history and draft restoration; Chromium and WebKit navigation regressions passed.
- [x] Inspect synthetic captures of core pages, tool libraries, editors, Settings, Audit, Reports, Oddy and desktop launcher.
- [x] Run a final integrated regression/visual pass and record actual results below.
- [x] Complete automated product checks for 136 mobile/desktop light/dark states. This is not exhaustive manual sign-off of every loading/error state or arbitrary theme.

## Requirements still open

- [ ] Complete character surface/articulation refinement and inspect the new outputs (not yet signed off).
- [ ] All character quality gates: close-up anatomy, materials, multiple angles, every animation transition and runtime integration.
- [ ] Physical iPhone Safari keyboard, toolbar, orientation and touch testing; native macOS validation.
- [ ] Consumer-device GPU, battery and long-session memory measurements. VPS software timings cannot establish these.
- [ ] Exhaustive screen-reader and all-theme contrast sign-off, including arbitrary background images.

## Validation evidence

December 27 — Chromium and axe found no automated violations in 37 light mobile and 31 dark desktop states. See `artifacts/a11y-current/coverage.json` and `artifacts/a11y-dark/coverage.json`. These captures precede the last Home layout adjustments. The six transition sheets in `artifacts/characters` use the renderer’s deterministic capture mode. They sample individual frames, so temporal smoothness still needs review on hardware.

The current isolated product matrix completed 136 unique synthetic states across 390px/1280px and Porcelain/Midnight Liquid Glass. It reported no automated WCAG A/AA violations, root/dialog horizontal overflow or application console errors. Axe marked some contrast checks incomplete; this is not a blanket contrast or accessibility certification. Reports and Oddy also passed focused accessibility/interaction tests, including report failure/retry and a small-screen destructive approval.

`artifacts/product/ui-coverage.json` aggregates the completed mobile runs and bounded desktop first/middle/last runs. Interrupted runs are excluded. Actual images reviewed include mobile libraries/editors, agent sections, Settings, Audit, Reports, Oddy, launcher normal/error, desktop Home/Connections/Audit/Conversations/Settings, and the corrected mobile agent footer. Capturing a state does not mean every pixel or every animation frame received manual sign-off. Earlier baseline images remain in `artifacts/redesign/before-*.png` and `artifacts/chat-redesign/before-*.png`.

All 88 regression files passed sequentially in disposable fixtures: 285 tests and 5,380 assertions. `artifacts/ui-regression/summary.json` records the latest completed result for every file; `results.jsonl` preserves the interrupted/resumed batch history. Rooms now assert restoration of the Conversations route after reload. Sidebar checks select visible tool/agent/room content without depending on the removed overriding ARIA labels. No functional assertions were removed. The full static inventory is [inventory.md](inventory.md).

On December 22, `bun run check:workflows` passed editor, skills, approval, command, persistence and responsive checks. `VISUAL_OUTPUT=artifacts/redesign-final bun run check:visual` also passed all 14 viewport sizes (320–1920px, including landscape), draft restoration and workflow Undo/Redo. It produced 19 fresh screenshots, including dark Liquid Glass and emulated higher contrast/reduced motion/reduced transparency. Actual image review covered Home, transcript, Theme Studio, workflow canvas/inspector, tablet/landscape navigation and the appearance editor. These are headless Chromium checks, not physical iPhone or consumer-GPU measurements.

The full `bun run check:browser` scenario then passed: onboarding, settings, providers, agent management, drafts, permissions, conversations, routines, uploads, browser takeover and responsive layouts, with no application console errors. Its settings helper now explicitly selects Appearance before editing theme presets. Following the final chat capsule/name styling cleanup, the conversation workspace and both Chromium/WebKit mobile-shell tests passed again (3 tests, 208 assertions). The full 88-file totals above precede that cosmetic cleanup; the affected chat tests were rerun on the final styles.

The final styles also passed another 14-viewport visual run, with 19 screenshots in `artifacts/redesign-final-polished`. The desktop, mobile light and mobile dark chat captures were actually inspected after the change: left controls now hug their two buttons, the agent name has no decorative capsule, and independent centering remains intact. Command logs are preserved in `artifacts/validation-final/`.

## Reproduce

- `bun run test` — regression suite, sequential files.
- `bun run check:browser` — synthetic end-to-end application workflows.
- `bun run check:workflows` — workflow editor and execution checks.
- `bun run check:visual` — core responsive screenshots and interactions.
- `bun run check:product` — broader screen, dialog, theme and launcher capture.
- `bun run build:characters` — incremental original model/export build.
- `CHARACTER=owl bun scripts/render-characters.js --review` — model-specific headless quality captures.

Use one browser check at a time on this VPS. Checks use disposable directories and isolated ports. Production data and credentials must never enter screenshot fixtures or logs.

Documentation: [themes](themes.md), [assets](assets.md), [rendering](rendering.md).
