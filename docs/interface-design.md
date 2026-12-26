# Odwyn conversation workspace

Research: [xAI’s Grok Bot design case study](https://x.ai/news/designing-grok-bot), reviewed October 20, 2026. The article describes a persistent bot roster, recognizable identity, state through motion, and optional computer access. Its external CSS assets returned 403 during visual research; this implementation follows its documented interaction model, not a claimed pixel match.

## Structure

- Persistent desktop agent roster with actual latest-message previews and working/attention states. Switching agents restores their existing conversation and draft. Live updates preserve roster focus.
- Separate transcript canvas, compact agent identity header, primary computer access, and one overflow menu. Workspace switching lives in the desktop rail and mobile menu; mobile Home keeps it in the header.
- Chat control capsules fit their buttons; the centered agent name is a plain label. Room identity retains its interactive details control.
- Home is an inbox and work list, replacing the prior avatar-card dashboard. Mobile keeps labeled navigation and uses full-width sheets for conversations, agents, and tools.
- Original 3D avatars and navigation assets remain. Their motion communicates activity; hover, press, menu, sheet, and agent transitions are short and respect reduced motion.

## Shared components

`public/workspace.css` replaces the rejected redesign block. It defines the roster, shell, transcript, composer, forms, settings, appearance preview, tools, collections, agent management, search, approval/error states, browser, and Oddy panel. Linen and charcoal palettes use semantic tokens. Native disclosure triangles become plus/minus affordances while retaining keyboard behavior. Existing dock preference, themes, permissions, and room workflows remain available.

## Evidence

`test/conversation-workspace.test.js` checks stylesheet delivery, agent switching/drafts, live roster focus, keyboard menus, computer focus return, dialogs, and responsive layouts. Existing focused tests cover themes/contrast, mobile sheets, rooms, attachments, tutorial entry points, and workspace isolation. Screenshots are in `artifacts/conversation-workspace-*.png`.

Physical-device Safari and software-keyboard behavior require device testing; viewport emulation does not establish those results.

## Material and motion contract

`workspace.css` owns shared spacing, typography, 44px mobile form actions, focus rings and glass component materials. Reading surfaces remain quiet; navigation, composer, menus and dialogs use the floating/elevated glass tokens. `theme.js` supplies validated palette, opacity, blur, border, reflection and motion values through CSS custom properties. `theme.css` owns the Studio editor and its scoped live preview. See [Theme Studio](themes.md) for inheritance and persistence.

Press feedback uses the shared short duration; component transitions use `--duration`, `--ease` and `--spring`. The moving dock indicator and menus use transforms rather than continuously animating blur. Minimal motion and system reduced motion suppress transitions, ambient movement and pressed-button deformation. Character animation remains an independent preference.

Controls use their visible text as their accessible name wherever possible. Icon-only controls keep explicit names; collapsed workspace/search controls use their contextual title as a fallback. Oddy's transcript is keyboard focusable when it scrolls. Reports retain full-height mobile reading space and reachable retry/download actions.

`bun run check:accessibility` scans the isolated synthetic product with WCAG A/AA rules. `PRODUCT_MODE`, `PRODUCT_WIDTH`, `PRODUCT_FROM` and `PRODUCT_TO` can bound a capture run; each `coverage.json` records its range and completion. Automated checks do not certify glass contrast over every possible background or replace screen-reader/device testing.

## Control-system cleanup

The former raised-control rules are removed from `style.css`. Foundation layout and specialized behavior sit in a lower CSS cascade layer; `workspace.css` owns component appearance so old selector specificity cannot reinstate the previous skin. Shared checkbox/radio/range/select styling, compact palette choices, room and approval surfaces, workflow nodes, and collections now use the same visual system. Native semantics, keyboard operation, reduced motion, forced-color controls, and 3D avatar rendering remain intact. Browser assertions guard against gradients and inset shadows returning to primary controls.
