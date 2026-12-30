# Responsibilities

[Workspace guide](USAGE.md)

## Assign a responsibility

Choose **Assign responsibility** on Home, in an agent’s menu or saved profile, or from chat with a draft instruction. Oddy can also propose a schedule in conversation. Review the assignment before saving.

**Responsibilities use Always approve**, including existing assignments and linked workflows. Ordinary browser actions and permitted connection calls run unattended. A linked workflow with terminal access can run host commands. Sensitive browser actions, human review steps and reply approvals still apply.

To stop future runs, open **Home → Responsibilities & experience**, select the assignment, choose **Delete** and confirm. This removes open commitments and keeps past results.

> Every morning check incoming orders. If stock looks low, run the inventory check for that product. Report shortages and suggest what to reorder.

1. Choose the agent, describe the outcome and set the first run and repeat interval. The default is **Complete the task and report the result**. Leave optional sections closed for a simple assignment. Odwyn must be running with an available AI provider.
2. Under **Websites, connections and workflows**, add starting addresses or let the agent find relevant pages. These addresses guide browsing. They do not restrict which sites it can visit. Use browser takeover for sign-in.
3. Select connections to restrict direct calls. An empty selection allows the agent to call any enabled workspace connection. Set up new ones in **Tools → Connections**. Automatic reads have separate permissions.
4. Optionally select one individual workflow. Describe when it should run. Each time, the owner agent checks whether it is needed and can supply inputs or skip it. The workflow uses its own agents and tools with Always approve. Its final output goes back to the owner for the same report. Review and save the responsibility again after changing the workflow. Only select workflows you trust to run with agent-supplied inputs.
5. **Bring in other agents** lets you choose eligible collaborators. Enable selective delegation for the owner to choose among them on each run. Otherwise they review in order and share findings. **Notifications and follow-ups** controls alerts, quiet hours and deadlines.

Edit on Home or pause in Routines. Recurring intervals start at 15 minutes.

### Optional replies

Choose a draft or approval option under **What should the agent deliver?** For approved replies, add trusted HTTPS conversation prefixes ending in a slash, such as `https://support.example.org/tickets/`. Leave these blank to disable sending.

- **Browser** uses the signed-in thread directly after approval. No write endpoint is required.
- **API** needs a [compatible reply endpoint](#verified-reply-delivery) in Connections. A read connection alone cannot send a reply. One delivery route applies to the assignment.

## Run without a prompt

In **Connections**, configure an enabled HTTPS REST GET with a fixed URL and no runtime inputs. Choose up to ten under **Read automatically** and confirm when saving. Use read-only credentials and narrow queries. Results go to your AI provider and may reach the selected collaborators. Keep Odwyn running. Access failures surface for review and the scheduler retries at the next interval. After a connection changes, inspect it and save the responsibility again. A result over 8,000 characters makes the review incomplete. Narrow the query before relying on quiet reports.

**Required sources** checks coverage. It grants no access. Browser sessions and additional tool calls may still require sign-in or confirmation.

With [local memory](SETUP.md) enabled and ready, Odwyn compares up to twelve incoming messages of at least twenty characters across different HTTPS hosts in one scheduled briefing. A possible match is a lead for review. It never merges identities or changes a reply destination. Put known aliases in your assignment instructions if needed.

## Act on a briefing

Open Home or Inbox. The owner can suggest a check before you reply. **Investigate and revise** accepts short notes. A revised result requires a source read. **Remember these notes** saves a preference for the assignment. Limit it to the recipient when appropriate. Leave out private and one-time details. Approve, dismiss or forget style suggestions on Home. Learning changes agent guidance without changing model weights or tool permissions.

**Approve and send** asks you to confirm the destination and exact text. For web replies the agent must read the exact thread before drafting. The browser checks the incoming text and compares normalized page text against the prior read before interacting. Changes anywhere on that page may require a fresh review. A change after the check can still race the send. The agent checks the account, latest message and result. On Desktop, native approval and fresh screenshots are required. Use web or an API for drafts longer than 1,000 characters. Browser and desktop tasks depend on the app interface and agent judgment. Verify uncertain deliveries in the original app. Approved send tasks cannot be retried.

**Open commitments** lists promises and follow-ups. Agents should return a stable description, source and deadline or the time an unanswered request began. The next scheduled review checks open commitments and flags deadlines due before the following review. Automatic closure requires a complete review and a quote from the specified source read during that review, such as `OPS-42 Status: Resolved`, matching the tracked ticket. Ambiguous evidence goes to Home for confirmation. Use distinct original message IDs for recurring promises. You can mark it done manually. Changing scope stops old commitments from reaching a new assignment. Deleting a responsibility removes its tracker.

**Inbox → Needs you** prioritizes urgent briefings. Snoozing hides a result from Inbox for one hour. Quiet hours mute briefing alerts without preventing reviews. Repeated snoozes or dismissals can propose a digest or narrower reporting. Three matching completed review requests can produce a schedule suggestion on Home. Approve it before any schedule runs.

## Trigger a review from an event

A trusted integration can post to `/api/schedules/{id}/events` using normal Odwyn authentication, the configured Origin and JSON content type. Include the workspace query parameter when needed. Get the schedule ID from the authenticated state endpoint. Keep owner credentials on your trusted server. Do not give them to a webhook provider.

```json
{"eventId":"support.ticket-324.updated-231"}
```

Use a unique opaque ID of 1–160 letters, digits, periods, underscores, colons or hyphens. Odwyn queues a review on the scheduler’s next tick. It remembers the most recent 100 IDs per assignment, combines events while busy, and preserves the next scheduled time. The agent reads the actual app. No external event text is inserted in its instructions. A provider-specific webhook or relay must call this endpoint. Paused schedules reject events.

## Verified reply delivery

For apps with a compatible adapter, create an enabled REST connection with a fixed HTTPS URL, method POST, JSON body `"{{inputs.request}}"` including the JSON quotes, and credentials in connection settings. Select it under **Approved reply delivery**. This connection is reserved for delivery. A changed connection requires reviewing the responsibility again.

The adapter receives three requests with an operation, threadUrl, recipient, account, messageId and idempotencyKey. The account and messageId must come from the source. Every successful response must echo the four destination fields exactly. Use the service’s actual account and thread state to populate them.

| Operation | Required behavior |
| --- | --- |
| inspect | Return the latest incoming message ID and exact latestMessage. Set canReply to true only for an eligible incoming message. |
| reply | Accept draft and latestMessage. Atomically reject stale threads, account changes, recipient changes and duplicate writes. Persist the idempotency key and return receiptId. |
| receipt | Look up receiptId independently. Return that receiptId, delivered set to true and the exact delivered draft. |

An unverified result stops the task. Check the app before taking further action. The adapter must implement this protocol. A generic messaging API will usually need a translation layer.

**Standing approval** is optional and available only through the adapter. Confirm the exact incoming text, thread, recipient, account and fixed response. It activates after verified delivery, replacing the previous rule on this responsibility. Future identical incoming messages with distinct IDs can receive that fixed response after a complete review and fresh adapter check. The agent cannot substitute its draft. Revoke on Home. Pausing stops new automatic replies. Changing scope clears the rule. Revocation cannot retract an already submitted request.

## Acceptance checks

| Goal | Verification |
| --- | --- |
| Independent reports | Timers, authenticated events, duplicate IDs, busy schedules and Home/Inbox grouping have automated tests. |
| Selected agents | Fixed and selective handoffs, owner-only runs, invalid selections and Oddy proposals are covered. |
| Cross-app follow-up | Exact shared ticket references link related sources while keeping reply destinations separate. Tests cover missing sources, repeat suppression, deadlines and evidence-based resolution. Local semantic suggestions are advisory. Identity across apps needs owner confirmation. |
| Tone and learning | Tests cover edit-derived suggestions and approved notes. Real relationship and language matching need evaluation with representative threads. |
| Delivery | Tests cover simulated browser tools, native action restrictions and a local HTTP service with inspection, one write, receipt checks, repeat rules and revocation. |
| Notifications | Tests cover urgency, snoozing, overnight quiet hours and repeated behavior. Notifications appear inside Odwyn. |

For live acceptance, use dedicated test accounts and a consenting recipient. Check an unchanged thread, a thread changed after drafting, an inaccessible source and the same request in two apps. Confirm that only the intended recipient receives one approved reply. Verify the audit trail and subsequent briefing. No specific external account or production adapter is certified by the local tests.

## One-day live trial

1. Restart Odwyn after updating. Assign one owner and only the collaborators who should see these records. Start hourly in draft mode. Choose two approved data sources, including one outside Google if you want to verify portability.
2. Compare Home and Inbox with the apps at midday and at the end of the day. Record missed requests, duplicates, false links, delayed alerts and unexpected approvals. Check that a sign-in failure surfaces and the next scheduled read succeeds after access returns.
3. Try a formal and a casual conversation. Save a contact-specific correction, check its use on the next draft, then forget it and verify the guidance disappears. Check that another contact stays unaffected.
4. Track a dated promise, an ambiguous update and a verified resolution. Confirm a new occurrence is tracked again.
5. With a consenting test recipient, enable approved replies. Request a check, compare the cited result with the source and approve one reply. Verify one delivery in the intended account and thread. Change a second thread before approval and confirm the browser blocks the stale reply. Pause the assignment and verify no further runs start.
