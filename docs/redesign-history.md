# Odwyn redesign log

Baseline f38e31a. See [all static surfaces and dynamic actions](inventory.md), [themes](themes.md), [asset production](assets.md), [rendering](rendering.md).

## Coverage tracker

- [x] Audit repository, dependencies, headless host and clean test fixtures. Baseline screenshots at 390 and 1280 px. No reference attachments were present. Inspected the live application in an isolated workspace.
- [x] Review cascade, launch sequence, state refresh, popovers and draft management. Earlier styles had repeated modal controls, small tracked labels and conflicting dock rules. Most dialogs use native focus and Escape handling. Streaming patches message rows. New work must preserve those paths.
- [x] First pass on glass materials, motion tokens, typography and fallback rules.
- [x] First pass on scoped Theme Studio, migration and safe import, local images, contrast and saved presets.
- [x] First pass on workspace shell, Home, agent roster, history, search, chat identity and composer.
- [x] Initial master and runtime models, portraits, multi-angle renders, neutral, silhouette, wire, normals, animation and lighting inspection.
- [x] Initial character editor and adaptive graphics integration.
- [x] First pass on Tools and connections, workflow canvas, settings, shared mobile dialogs, Oddy and desktop sign-in.
- [ ] Refine model surfaces, animation, stage, graphics and portrait fallback.
- [ ] Validate navigation, scroll, drafts, activity, toolbar, tool library, editor validation, provider configuration and settings.
- [ ] Inspect desktop and mobile states in light, dark, accessibility and custom modes. Check keyboard, touch, long names, empty and failure states.
- [ ] Isolated Bun regression run and browser checks. Compare failures against clean baseline.
- [ ] Final evidence, measurements, known limitations and documentation.

## Reproduce

Run `bun run check:visual` for the isolated application capture. Set `VISUAL_OUTPUT` to change the output directory. The fixture uses generated agent identities and a sample field guide transcript. Character captures use `bun scripts/render-characters.js --review`. Artifacts stay local in ignored directories.

The headless checks exercise Chromium and, where the test calls for it, Playwright WebKit. Physical iPhone keyboard behavior and consumer GPU frame pacing still require device testing. Device-only 3D material overrides apply to live models. Fallback PNGs use each model’s default colorway.

## Design system

The browser shell keeps the existing workspace and conversation APIs. The cascade starts with shared controls in `style.css`. `workspace.css` owns the shell, navigation and product surfaces. `chat.css` owns reading and composing. `stage.css` owns the character studio. `theme.css` and `theme.js` supply semantic colors, materials and motion preferences to these surfaces.

| Surface | Treatment |
|---|---|
| Workspace | Quiet background and restrained separators |
| Transcript | Opaque reading surface with accent-tinted user messages |
| Controls | Shared focus ring, press response and minimum touch targets |
| Dock and composer | Translucent surface with edge shading and backdrop diffusion |
| Menus and editors | Higher-opacity surface with scroll limits and native dismissal |

The dock translates one selection surface across destinations. Character selection and menus use short opacity or transform transitions. System and application reduced-motion preferences suppress decorative movement. Character motion is independently optional.

## Evidence

- Before and after Home, the chat transcript, Theme Studio, workflow editor and accessibility modes are in [application captures](../artifacts/redesign/).
- The [character captures](../artifacts/characters/) contain the final multi-angle renders, close-ups, a software-rendered animation recording and per-character metrics. The reviewed subdirectory preserves the initial review. The current portraits live alongside their GLBs under `public/characters`.
- The isolated application capture covers 14 mobile, desktop, tablet and landscape viewport widths. Latest visual checks include markdown tables, restored composer draft, dark Theme Studio preset, workflow undo and redo, and the appearance editor under high contrast and reduced motion.
- The four master models generated in 10.3 seconds wall time during the regression run. That measurement includes edits being tested in another local process. It reflects build cost on this VPS.

## Remaining verification

The checked-in coverage inventory identifies existing surfaces and actions. Feature-by-feature signoff remains open. In particular, the new theme controls store settings on this browser, and full approval, workflow and provider flows still depend on their existing services. Theme previews estimate contrast over images and glass. The new models use joint animation without inverse kinematics. Advanced graphics controls expose mesh detail, frame target, pixel ratio, antialiasing, shadows and studio reflections. WebGPU and physical-device graphics measurements remain unverified.

The full-detail GLBs contain 30–93 thousand triangles. The low variants contain 7–16 thousand. See the asset workshop for exact counts. During the 560 px SwiftShader video runs, observed mean frame intervals ranged from 1.65 to 3.94 seconds with other local checks running. Only four or five frame intervals were captured per character during that measurement. These values describe capture conditions on the host.

The regression run on the earlier isolated redesign snapshot reached 270 passing tests. It recorded failures in character motion, WebKit mobile shell, Oddy, room stages, rooms, routines and the desktop dock and workspace navigation. Oddy and workspace switching passed separate reruns. The character motion test passed on the updated build with compact chat meshes. The individual headless browser and workflow checks use synthetic fixtures. Workflow checks and the application capture passed.

Five fresh Chromium contexts per revision reached the first enabled Home roster from a local synthetic workspace at median 585 ms on f38e31a and 543 ms on the redesigned snapshot. Ranges were 480–968 ms and 489–818 ms. A workspace settings rerun passed both Knowledge and workspace-home tests, and the studio save, discard and room-speaker tests passed independently after renderer updates. These were isolated VPS checks. The full regression has no clean run on the integrated revision.

A later targeted run passed the mobile shell tests in Chromium and WebKit. Conversation history groups recent rows by local date, including across pagination. The character studio test now exercises the pose selector while animation is paused. Mobile table verification checks stacked labels and contained cell widths at 320 px.

The browser sweep exposed an approval rendering bug. Live updates reused one button for several decisions because the buttons shared a request ID. Each decision now retains a distinct element and keyboard focus across updates. The Home reload test also passed after the conversation URL began updating before the cross-agent transition.

Home and Conversations now share a server-side activity timestamp derived from messages and runs. Completed-run activity stays available when event details are omitted from the response, and conversation pagination follows the same activity order. The API regression test covers completed-run activity and the next-page cursor.

The full browser sweep passed after updating its takeover and minimized-workspace checks. It exercised agent management, permissions, drafts, uploads, browser takeover, and 320–1440 px layouts using isolated fixtures. Dynamic connection, knowledge, skill and workflow dialogs now place titles beside their close controls. A full regression run recorded 279 passing tests and one palette styling failure. After replacing the inset shadow with a border, the failing roster test passed twice. A subsequent targeted run also passed Home, Knowledge and Connections. The complete browser sweep and visual capture passed.

Library search controls now retain a visible field, keyboard focus ring and mobile-sized text across Connections, Knowledge, Skills and Workflows. The Connections and Knowledge browser tests passed again after the change. The Connections list and editor were visually reviewed at desktop and mobile widths.

Home and the floating agent roster prioritize pending owner input over a newer queued task. Browser tests cover this ordering together with agent status, draft restoration, and minimized agent controls.

The latest pass replaces the competing palette picker with Theme Studio presets and a custom-theme entry. Dimensional dock icons use the selected accent. The mobile chat has floating, theme-responsive controls, and Home has a compact agent-focused header. Character camera and zoom are saved per agent and model on this device. Synthetic Chromium and WebKit mobile checks passed; screenshots of the updated Home, settings and dark chat were inspected. This is not a completed redesign of every screen. The prompt-based character control makes bounded variations of existing models, not arbitrary new 3D characters; Kiko also needs further modeling refinement.

The latest full test run reached all 87 test files and reported four failures: two tests referenced the retired palette, one focused a hidden settings control, and a connection dialog briefly exceeded its viewport during animation. The tests were updated for the visible controls, the animation was corrected, and all four affected test files passed individually afterward. A further full-suite run on those final changes has not yet been completed.

The visual capture passed after the mobile dock fix and the 320 px Home and dark chat images were inspected. The browser sweep was migrated to the visible Theme Studio controls and passed its synthetic end-to-end flows, including agent switching, browser takeover and mobile layouts.

The next pass gives Settings and the agent editor discoverable mobile section navigation and clearer focus states. Workflow keyboard movement and connection deletion now participate in Undo. The workflow inspector and controls were inspected with synthetic fixtures at 320 and 390 px; the workflow and visual checks passed. A legacy agent palette now takes precedence over application or workspace Studio colors, while an explicit agent Studio theme wins. This compatibility change and navigation during agent switching have focused automated coverage. A complete final suite run remains in progress.
