# Baseline coverage inventory

Static audit of f38e31a including generated markup. Dynamic IDs appear as patterns. State entries identify selectors and hooks for review, not runtime test results.

## desktop/ui/index.html

- States — error, status

- Components — brand, field, mascot, sign-in, sign-in-panel, tagline, wordmark

## desktop/ui/launcher.js

- States — Error, error, failure, status

## public/app.js

- States — Download, Error, Load, Loading, Reload, Uploading, activeStatuses, agent-slot-status, agents-empty, aria-busy, attachment-loading, busy, composer-status, connectionError, data-load-conversations, data-load-messages, data-status, data-upload, error, failed, failedDraft, handleError, image-preview-status, isPendingRequest, load, loadConversations, loadProviderModels, loadedScope, loading-state, loadingMessages, memory-status, messagesLoaded, onerror, onload, payload, pending, pendingAttachments, pendingSend, provider-status, refreshPending, reload, rename-status, room-status, run-status, schedule-status, search-empty, settings-status, sidebar-empty, status, updateMemoryStatus, updatePendingStops, updateSendStatus, uploaded, uploading, usageError

- Actions — agent, agent-action, agent-id, answer-job, bubble, cancel, close-agent, conversation, custom-step, home-search, library-search, load-conversations, load-messages, manage-agent, mascot-toggle, mention-agent, mention-link, message-id, move-action, new-chat, open-agent-history, open-agents, output-agent, output-id, output-kind, output-remove, preview-file, quote, remove-action, remove-attachment, request, room-agent, room-disclosure, schedule-open, select-agent, settings-section, show-activity, status, stop-room, upload, view

- Components — agent-menu, agent-menu-actions, agent-slot, agent-slot-name, agent-slot-note, agent-slot-status, agents-empty, attachment-chip, attachment-file-icon, attachment-info, attachment-loading, attachment-preview, attachment-remove, bubble-avatar, bubble-close, bubble-restore, delete-agent, field-hint, icon-button, loading-state, room-agent-option, room-initial, room-list-item, room-member, room-output-row, room-review-choice, room-role-row, search-empty, search-result, secondary-button, sidebar-agent, sidebar-agent-row, sidebar-empty, text-button

## public/audit-ui.js

- Forms — audit-filters

- States — Loading, busy, error, load, pending, status

- Actions — audit-id, audit-page, event-page

- Components — audit-entry, audit-page, primary-button, secondary-button

## public/browser-ui.js

- States — Error, browser-empty, browser-location-status, browser-preview-status, conversation-browser-status, emptyMarkup, error, frameBusy, handleError, loading, locationLoaded, mac-control-status, status

- Actions — browser-controls, dialog, key, odwyn-computer, restore-browser, scroll

- Components — browser-dialog, browser-empty, secondary-button

## public/character-renderer.js

- States — GLTFLoader, load, loadAsync, loadVersion, loader, loaders

## public/characters-ui.js

- States — character-motion-status, failed, lastStatus, load, loaded, loading, modelLoading, pending, status

- Actions — chat-portrait

## public/characters.js

## public/chat-composer.js

## public/connections-ui.js

- Dialogs and sheets — connection-editor, connection-import-dialog, connection-test-dialog

- Forms — connection-form, connection-import-form, connection-test-form

- States — busy, connection-error, connection-import-error, error, handleError, reload, status

- Actions — connection-auth, connection-authorize, connection-close, connection-delete, connection-edit, connection-local, connection-remote, connection-test, connection-test-close, connection-types

- Components — collection, collection-heading, collection-toolbar, connection-result, eyebrow, field-hint, form-footer, icon-button, modal, modal-fields, modal-top, primary-button, secondary-button, workflow-actions, workflow-check, workflow-row

## public/conversation-reports-ui.js

- Dialogs and sheets — report-dialog

- States — Download, Error, aria-busy, download, downloaded, error, failed, report-download, report-status, status

- Components — eyebrow, icon-button, modal, modal-top, primary-button, report-actions, secondary-button

## public/curl-import.js

- States — Empty, Error, payloads, show-error

- Actions — ascii, binary, raw, urlencode

## public/customize.js

- States — appearance-preview-status, customize-status, error, handleError

- Actions — avatar-preset, color-for, custom-step, profile-step, specialty

- Components — agent-skill-option, avatar-option, character-option, field-hint, palette-option, tone-option

## public/diagram-renderer.js

- States — Error, error, startOnLoad, suppressErrorRendering

## public/diagram.html

## public/diagrams.js

- States — Download, Error, diagram-status, download, onerror, onload, pending, status

## public/index.html

- Destinations — audit, connections, files, home, knowledge, routines, runs, skills, workflows

- Dialogs and sheets — agents-dialog, browser-takeover-dialog, customize-dialog, image-preview, rename-dialog, room-dialog, room-header, schedule-dialog, search-dialog, settings-dialog, tools-dialog, workspace-create-dialog

- Forms — browser-location, browser-navigate, browser-type, composer, customize-form, preferences-form, rename-form, room-form, schedule-form, workspace-create-form

- Popovers — chat-workspace-menu, chat-workspace-open, conversation-menu-open, workspace-home, workspace-menu

- States — Reload, appearance-preview-status, browser-empty, browser-location-status, character-motion-status, composer-status, customize-status, download, empty-browser-art, empty-cursor, image-preview-status, mac-control-status, memory-status, nav-status, provider-status, rename-status, room-status, run-status, schedule-status, settings-status, status, status-dot, workspace-create-status, workspace-homes-status, workspace-picker-status, workspace-sharing-status

- Actions — chat-nav, chat-portrait, color-for, custom-step, home-search, icon, key, mascot-toggle, move-action, navigation, new-chat, open-agents, profile-step, remove-action, scroll, settings-panel, settings-section, share-setting, view

- Components — access-buttons, account-box, account-logo, activity-list, agent-alert, agent-dock, agent-rail, agent-roster, agent-skills, agent-workspace, appearance-color-fields, appearance-custom, appearance-materials, appearance-preview, appearance-preview-chat, appearance-preview-composer, appearance-preview-label, appearance-preview-mark, appearance-preview-message, appearance-preview-rail, appearance-toggle, assignment-pagination, assignment-search, attachments, avatar-choices, avatar-colors, avatar-feature-choices, avatar-presets, brand, brand-dot, brand-word, breadcrumb, browser-address, browser-closed, browser-control-row, browser-empty, browser-heading, browser-heading-icon, browser-keys, browser-location, browser-location-actions, browser-location-coordinates, browser-location-remember, browser-panel, browser-toggle-label, browser-viewport, character-choices, character-motion, chat-identity, chat-name, chat-preferences-title, check-label, color-hex, composer, composer-area, composer-footnote, connection, control-state, conversation-actions, conversation-controls, conversation-edit-actions, conversation-menu, conversation-title, dock-icon, dock-item, dock-preferences, dock-region, dock-reveal-button, dock-separator, dock-tooltip, empty-browser-art, empty-cursor, eyebrow, field-hint, form-columns, form-footer, header-actions, history, icon-button, image-preview, image-preview-body, image-preview-header, key-symbol, library-actions, library-browse, library-heading, library-rooms, library-search, login-instructions, main, mark-body, mark-edge, mark-face, mark-features, modal, modal-description, modal-fields, modal-top, nav-status, navigation, navigation-choice, navigation-choice-art, new-chat, new-chat-label, optional-label, palette-choices, palette-field, panel-footer, panel-note, panel-tabs, permission-picker, plus, primary-button, product-mark, profile-controls, profile-footer, profile-hint, profile-layout, profile-preview, profile-sidebar, profile-steps, profile-top, prompt-editor, provider-usage, quoted-message, rail-heading, rail-search, range-endpoints, reply-agent, reply-example, reply-preferences, room-details-actions, room-details-chevron, room-details-open, room-discussion-row, room-identity, room-list, room-members, room-members-heading, room-mentions, room-participants, room-review-choice, room-symbol, roster-heading, schedule-action, schedule-action-buttons, schedule-call-hint, schedule-inputs, schedule-task-field, secondary-button, selected, send-button, settings-appearance, settings-layout, settings-scroll, settings-steps, shell, sidebar-agent-list, sidebar-collapse, skip-link, specialty-presets, sr-only, status-dot, takeover-controls, takeover-form, text-button, toast, tone-choices, tool-card, topbar, view, workspace-chevron, workspace-dock, workspace-home-picker, workspace-menu, workspace-menu-footer, workspace-menu-heading, workspace-monogram, workspace-override, workspace-switcher

## public/knowledge-ui.js

- Dialogs and sheets — knowledge-editor

- Forms — knowledge-form

- States — Error, busy, error, handleError, load

- Actions — knowledge-delete, knowledge-edit

- Components — collection, collection-heading, collection-toolbar, eyebrow, field-hint, form-footer, icon-button, modal, modal-fields, modal-top, primary-button, secondary-button, workflow-actions, workflow-row

## public/oddy-ui.js

- Forms — oddy-form

- States — Error, Uploaded, Uploading, activeStatuses, aria-busy, busy, connectionError, error, errorMessage, loading, nextPending, nonempty, oddy-empty, oddy-pending, oddy-status, onerror, pending, pendingKey, refreshPending, status, statusLabels, uploading, uploads

- Actions — oddy-decision, oddy-example, oddy-remove, settings-section

- Components — composer, composer-toolbar, danger-button, icon-button, oddy-context, oddy-decisions, oddy-empty, oddy-file, oddy-header, oddy-heading, oddy-menu, oddy-menu-items, oddy-messages, oddy-newline-hint, oddy-pending, oddy-provider-settings, oddy-status, oddy-working, secondary-button, send-button, sr-only, text-button, typing-dots

## public/profile.js

- States — Error, empty, error

- Actions — character, look

- Components — avatar-eyes, avatar-mouth, avatar-orbit-

## public/room-policy.js

- States — pendingAgentIds, pendingArtifactIds, pendingOutputIds, pendingOwnerApproval, pendingReviewerIds, status

## public/room-work-ui.js

- Dialogs and sheets — room-handoff-dialog

- Forms — room-handoff-form

- States — deliverable-status, download, error, handleError, handoffError, pending, pendingOutputIds, room-handoff-error, status

- Actions — conversation, proposal, room-disclosure, room-owner, room-publish, room-start

- Components — deliverable-count, deliverable-label, deliverable-status, deliverable-symbol, disclosure-chevron, disclosure-hint, field-hint, icon-button, modal, modal-top, primary-button, room-deliverable, room-deliverable-content, room-deliverables, room-deliverables-list, room-file, room-owner-review, room-work, room-work-actions, room-work-choice, secondary-button, text-button

## public/tutorials.js

- States — download, loaded, reloading, status, tutorial-settings-status

- Actions — manage-new, settings-section

- Components — check-label, field-hint, primary-button, secondary-button, text-button, tutorial-actions, tutorial-shade

## public/ui.js

- States — Download, Error, Loading, Uploading, activeStatuses, answer-empty, aria-busy, download, error, failed, handleError, isPendingRequest, loading, onerror, onload, payload, pendingRequests, request-status, result-response-status, showPendingRequests, status, statusLabels, upload

- Actions — icon, result-job, result-message, save-receipt

- Components — answer-empty, answer-facts, answer-review, answer-section-title, answer-summary, answer-summary-title, auth-actions, auth-heading, auth-symbol, badge, card-category, card-image-fallback, card-media, eyebrow, field-hint, icon, mascot, mascot-eyes, message-text, primary-button, product-card, product-detail, product-grid, product-label, product-link, product-name, product-price, receipt-actions, receipt-copy-note, receipt-document, result-response, result-response-footer, result-response-notes, result-response-status, review-context, review-heading, review-item, review-item-choice, review-item-details, review-items, review-severity, secondary-button, table-scroll, toast-dismiss, toast-message, toast-symbol

## public/views.js

- States — Download, Downloads, Load, Loading, Pending, activeStatuses, activity-empty, collection-empty, conversation-browser-status, data-load-messages, data-status, data-upload, download, empty, empty-symbol, error, failed, home-agent-status, loading, loading-state, messagesLoaded, pending, pendingAgentIds, pendingArtifactIds, pendingCard, pendingOutputIds, pendingReviewerIds, pendingSend, room-discussion-status, room-review-status, run-error, status, task-error, upload

- Actions — agent, answer-job, browser-controls, cancel, conversation, conversation-id, copy, decision, filter, home-search, job, load-messages, look, message-actions, new-chat, open-agent-history, preview-file, quote, request, restore-browser, retry, retry-delivery, room-disclosure, schedule-delete, schedule-edit, schedule-open, schedule-toggle, show-activity, status, stop-room, upload

- Components — activity-empty, activity-item, activity-job, activity-job-heading, activity-marker, answer-file, answer-form, approval-actions, approval-card, approval-heading, approval-icon, approval-preview, approval-target, browser-preview-bubble, collection, collection-empty, collection-heading, collection-toolbar, conversation, conversation-browser, conversation-browser-content, conversation-browser-footer, conversation-browser-url, conversation-start, copy-message, disclosure-chevron, empty-symbol, eyebrow, field-hint, file-chip, file-list, file-row, file-symbol, home, home-actions, home-agent, home-agent-status, home-agents, home-first-step, home-heading, home-item, home-item-action, home-item-copy, home-item-icon, home-section, home-section-heading, home-team, icon-button, loading-state, message-action-menu, message-bubble, message-delivery, message-footer, message-meta, message-owner, message-quote, messages, preview-expand, preview-minimize, primary-button, quote-message, result-files, room-review-card, room-review-content, room-welcome, roster-avatar, roster-copy, roster-preview, roster-title, routine-frequency, routine-list, routine-row, routine-symbol, run-copy, run-error, run-list, run-row, run-symbol, run-title, secondary-button, section-count, segmented, sr-only, task-error, text-button, typing-dots, welcome, workflow-review-options, working-portrait, working-row

## public/workflow-editor.js

- Dialogs and sheets — workflow-editor

- Forms — workflow-form

- States — Error, Uploaded, empty, error, handleError, status, upload, workflow-error

- Actions — input-field, input-index, node, port, wf-add, wf-add-after, wf-add-type, wf-arrange, wf-check, wf-close, wf-edge, wf-field, wf-fit, wf-input, wf-input-add, wf-input-remove, wf-insert, wf-json-apply, wf-output, wf-panel-close, wf-raw-action, wf-remove, wf-room-configure, wf-save-run, wf-select, wf-settings, wf-start, wf-unlink, wf-zoom

- Components — field-hint, icon-button, modal, primary-button, secondary-button, sr-only, workflow-block-choice, workflow-branch-label, workflow-canvas, workflow-canvas-controls, workflow-check, workflow-choice-list, workflow-command, workflow-data, workflow-delete-step, workflow-edge, workflow-editor-actions, workflow-editor-bar, workflow-editor-footer, workflow-editor-identity, workflow-editor-mark, workflow-first-step, workflow-input-row, workflow-link-controls, workflow-mappings, workflow-node, workflow-node-add, workflow-node-select, workflow-node-symbol, workflow-panel, workflow-panel-heading, workflow-port, workflow-response-settings, workflow-workspace

## public/workflows-ui.js

- Dialogs and sheets — skill-editor, workflow-history, workflow-run-dialog

- Forms — skill-form, workflow-run-form

- States — Error, Uploading, aria-busy, download, empty, error, handleError, onerror, onload, run-error, showError, skill-error, status, uploaded, uploading, workflow-empty, workflow-run-error

- Actions — conversation, history-close, library-page, library-search, mention-link, page, run-close, run-remove, skill-close, skill-delete, skill-edit, skill-import, skill-import-folder, skill-new, workflow-command, workflow-delete, workflow-edit, workflow-export, workflow-history, workflow-import, workflow-new, workflow-run

- Components — attachment-chip, attachment-file-icon, attachment-info, attachment-preview, attachment-remove, attachments, collection, collection-heading, collection-toolbar, command-suggestions, eyebrow, field-hint, form-footer, icon-button, library-heading, library-pagination, library-results, library-search, library-section, modal, modal-fields, modal-top, primary-button, run-error, secondary-button, skill-mention, workflow-actions, workflow-empty, workflow-row

## public/workspace-homes.js

- States — error, handleError, load, workspace-create-status, workspace-homes-status, workspace-picker-status

- Actions — settings-section, share-setting, workspace-id

- Components — workspace-monogram

## public/workspace-settings.js

- Actions — settings-panel, settings-section

## Appearance


    export const choices = { character:{legacy:'Classic',...Object.fromEntries(Object.entries(characters).map(([key,value])=>[key,value.name]))}, motion:{system:'Follow device',reduced:'Less motion'}, shape:{ squircle:'Pocket', bean:'Bean', orb:'Orbit', cat:'Cat', robot:'Robot', fox:'Fox', bear:'Bear', pebble:'Pebble' }, eyes:{ bars:'Classic', dots:'Dots', happy:'Happy', wink:'Wink', sleepy:'Relaxed', wide:'Curious' }, mouth:{ smile:'Smile', grin:'Grin', o:'Surprised', flat:'Calm', cheerful:'Cheerful' }, accessory:{ none:'None', antenna:'Antenna', spark:'Spark', cap:'Cap', headphones:'Headphones', bow:'Bow', glasses:'Glasses', scarf:'Scarf' }, tone:{ warm:'Warm', crisp:'Direct', playful:'Playful', formal:'Professional', patient:'Patient', coach:'Encouraging' }, language:{auto:'Match my message',en:'English',id:'Bahasa Indonesia',es:'Español',fr:'Français',ja:'日本語'}, detail:{adaptive:'Adapt to the task',brief:'Keep it brief',detailed:'Explain in detail'} };

    export const paletteDetails = {paper:'Light · Warm alabaster glass & terracotta.',fern:'Light · Botanical sage glass & emerald.',harbor:'Light · Arctic glacier glass & sapphire.',rose:'Light · Blush rose quartz & garnet.',clay:'Light · Warm sandstone glass & amber.',graphite:'Dark · Smoked obsidian glass & coral.',midnight:'Dark · Deep navy glass & ice cyan.',cosmos:'Dark · Deep carbon glass & bio-mint.'};

## Responsive variants

- public/chat.css 7 literal colors. (hover:hover), (max-width:1000px) and (min-width:761px) , (max-width:480px), (max-width:760px) , (prefers-reduced-motion:reduce)
- public/style.css 69 literal colors.  (forced-colors:active) ,  (hover:hover) ,  (hover:hover) and (prefers-reduced-motion:no-preference) ,  (max-height:720px) and (min-width:761px) ,  (max-width:1100px) ,  (max-width:1100px) and (min-width:761px) ,  (max-width:1250px) and (min-width:1101px) ,  (max-width:420px) ,  (max-width:480px) ,  (max-width:560px) ,  (max-width:700px) ,  (max-width:760px) ,  (min-width:1650px) ,  (pointer:coarse) ,  (prefers-reduced-motion:reduce) ,  print , (max-width:480px) , (max-width:600px), (max-width:680px) , (max-width:700px) , (max-width:760px)
- public/oddy.css 0 literal colors. (max-width:600px) , (max-width:760px)
- public/workspace.css 7 literal colors.  (max-width:1100px) and (min-width:761px) ,  (max-width:1280px) and (min-width:761px) ,  (max-width:420px) ,  (max-width:480px) ,  (max-width:600px) ,  (max-width:760px) ,  (prefers-reduced-motion:reduce) , (forced-colors:active) , (max-width:360px) , (max-width:480px) , (max-width:700px) , (max-width:760px), (max-width:760px) , (prefers-reduced-motion:reduce)
