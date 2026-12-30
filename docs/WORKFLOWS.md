# Workflows and skills

[Back to Odwyn](../README.md) · [Your first routine](GETTING_STARTED.md) · [Workspace guide](USAGE.md) · [Development](DEVELOPMENT.md)

## Teach by doing

### Connected reports

Teach Me dashboard checks and daily percentage reports can use enabled REST, GraphQL, unary gRPC and MCP connections. The agent inspects the saved request or tool schema before calling it. Source queries, spreadsheet edits and extra websites follow the chat permission: **Always approve** runs them automatically; other modes ask first. Edits never overwrite a cell that holds a different value. A successful source query can supply fresh evidence without a browser. Inspection alone cannot satisfy the check. The agent needs both calendar boundaries, a matching metric and a percentage from 0 to 100 to capture a connected rate.

For Google Sheets, the saved reader must accept the recorded spreadsheet ID and return formatted row values as a rectangular range such as `Daily!A1:Z100` with a `values` array. Include the row labels and destination cells. Use a GET request for a REST reader. The writer must accept a batch of `data` entries containing `range` and `values`. For saved requests, use `{{inputs.spreadsheetId}}` and `{{inputs.data}}`. The MCP writer receives `spreadsheetId`, `valueInputOption` set to `USER_ENTERED`, and `data`.

Review the cells before approving. Odwyn repeats the read to check for conflicts, writes missing values and verifies them with another read. If the readback fails, inspect the sheet for partial edits before retrying.

**Delegation and learning.** Select an agent in the Teach Me review. Trials default to that agent. Each schedule keeps its own assignment. Explicit agent choices on individual workflow steps still take precedence.

Odwyn records limited execution signals such as an empty search or a chart that needed a screenshot. Matching runs can receive built-in hints automatically. Trial hints follow the same agent and lesson version. Routine hints stay with the assignment. Reassigning starts fresh unless you choose to transfer approved routine preferences. Editing the goal or actions resets routine guidance.

During a delegated task the AI can propose a reusable method for review, even without a question from you. Suggestions depend on the model. They require approval and cannot grant permissions or edit the workflow. Review them in **Inbox → Suggested improvements** or on **Home**. Deleting an Inbox update leaves the suggestion on Home.

For the guided path, use **Tools → Teach Me**. Enter a goal and website, choose **Start demonstration**, then **Done · Suggest a routine**. [See how to review a funnel or draft a weekly report](GETTING_STARTED.md). For dashboard checks, select **Show AI this view** on the relevant cards. Up to four previews stay in this tab until you send the lesson or discard it. The saved agent step contains the reviewed instructions, starting address and time range. A fresh read or screenshot is required after filter interactions. The agent can consult the last completed report for the same workflow and agent with unchanged steps. This does not verify the numbers automatically.

Open **What to focus on** to add an instruction to a recorded step. The AI uses it when suggesting the plan. Dashboard lessons carry the reviewed notes into every run. Step-by-step lessons add a read-only AI check using the visible text or search results from that step. The final report can include those observations. For a chart with no readable text, use a dashboard lesson or switch to table view.

For direct control over every recorded step, follow the manual path below.

1. In the web app, choose **Agent computer → Take control → Teach Me** for manual recording. In a guided demonstration, expand **Recording details**. Everything you do on the website happens live, including submissions.
2. Navigate to a page or use **Search via SearXNG** with [local search](SETUP.md#local-web-search) enabled. Selecting a result records its site and position among matching results. Each run uses a fresh query. Use the address bar for a fixed destination.
3. Click controls and type into labeled fields. Searches and typed values become named, required inputs. To check that an action worked, enter public text that should appear on the page and choose **Check**. Odwyn verifies it immediately and waits up to five seconds for it during replay.
4. Use **Pause** for private actions that should stay out of the workflow. Use **Add handoff** when the owner should repeat an action, such as sign-in, on each run. After performing it, choose **Resume**. **Undo step** can restore navigation, tab selection, scrolling, text edits, checkboxes and dropdown selections. If the view changed or the action cannot be restored, you can keep the step or remove only the instruction. Undo cannot retract submissions or reverse saved changes.
5. Choose **Edit steps manually** to hand back control. Click any block to change its target, inputs, expected site or text. You can insert approval, agent, output or other blocks in the editor. Correct ambiguous targets and name the workflow.
6. Choose **Save and run** for a supervised trial in **Ask me** mode. Supply fresh nonsecret input values. Review the recorded results under workflow history. **Save and schedule** opens a routine with this workflow selected. Choose inputs, timing and permissions before confirming. Later runs follow their selected interaction mode.

Odwyn resolves controls from the current page by site, tag and label, so moving a control does not change its target. If the site is missing or a control cannot be identified uniquely, Odwyn pauses for the owner. Take control, complete the named step, hand back, then reply **Done**. Any other reply stops that recovery. Failed checks stop the run. Check for side effects before retrying.

When a button has been renamed, choose **Suggest a correction with my next click** during recovery and click the replacement. Hand back and reply **Done**. Review the change on Home. Approval updates the saved workflow for future runs. Undo is available under **Responsibilities & experience** until the workflow changes again.

Recordings support 60 steps and 30 inputs. Reloading the same tab during takeover restores the recording paused when session storage is available. Save the workflow before closing the tab. Browser profiles are separate per workspace and engine.

Typed values, URL queries and fragments are omitted from the draft. Recognized sensitive controls and unsupported actions become handoffs. Labels, URL paths and check text can contain private information. Review them before saving. Inputs and browser outputs can appear in run history. Always enter credentials through manual takeover.

## Build a workflow

Open **Tools → Workflows** and choose **New workflow**, edit a saved workflow, or import a JSON definition.

Add steps with **+**, drag nodes to arrange them, and connect output ports to input ports. Click a node to configure its agent, instructions, skills, tools, or action. Conditions have True/False ports. Select a connection to delete it; Fit, zoom, and Arrange help navigate the canvas.

Workflow settings hold launch inputs and the execution limit. Connecting back to an earlier step creates a bounded loop. Runs execute in individual chats and retain their definition and skill snapshots.

| Block | Behavior |
| --- | --- |
| AI agent | Runs custom instructions with selected tools and text or JSON output. |
| Browser | Uses the workspace browser and selected interaction mode. |
| Terminal | Runs a host command in the workspace folder. |
| Condition | Compares values without executing expressions. |
| Human review | Pauses for owner instructions and optional item selection. |
| Output | Displays mapped text or JSON in chat. |
| Room stage | Runs a configured room goal with participants, deliverables, reviewers, and optional owner approval. |

Workflow steps use their selected tools and the task’s interaction mode. Native Codex MCP tools are available only when the step enables MCP. Enable **Connections** to call workspace REST, GraphQL, gRPC or MCP connections through the shared connection tool; skills can reference saved connections by name.

## Run commands

Give the workflow a command and invoke it from chat:

```text
/research Odwyn
$research Odwyn
/research {"topic":"Odwyn","audience":"engineering"}
```

Plain arguments fill the first input. Multiple inputs use JSON. Missing required inputs pause for an answer. Typing `/` or `$` shows available commands; Run opens an input form.

## Map data between steps

Use references such as:

```text
{{inputs.topic}}
{{steps.research}}
{{steps.research.findings}}
{{steps.review.answer}}
{{steps.review.selected}}
{{run.visits}}
```

A reference occupying the entire value retains its JSON type; embedded references become text. Missing references fail the step. Terminal references must stay outside shell quotes and heredocs; the runner quotes mapped values as shell arguments.

## Create or import a skill

Skills are reusable named instructions. Select them on agent steps, assign them as agent defaults, or invoke their `/command` or `$command` in chat. The chat shows the submitted command; the agent receives expanded instructions.

Choose **Import skill** for a single `SKILL.md` up to 30,000 bytes. Its YAML frontmatter needs a `name` and can include a `description` and `command`. Choose **Import folder** to include up to 100 resource files totaling 5 MiB alongside a root `SKILL.md`. Check the folder for secrets before uploading. Review the draft and resolve command conflicts before saving. Importing never overwrites an existing skill.

Skill names can be up to 80 characters. Descriptions and instructions can each be up to 20,000 characters. Workflow and skill commands must be unique. When moving definitions between workspaces, update agent and skill IDs.

## Interactive results

On an AI agent or Output node, open **Interactive response**. Set the returned array field, button text, and follow-up instructions. Leaving instructions empty keeps the result read-only.

The result shows selectable records. Submitting sends selected records, owner notes, and original result context to the producing agent as a new task in the same chat after the workflow finishes. It does not resume the workflow or authorize unrelated actions. Selections and notes survive reload; a result can be submitted once.

Use a **Human review** block when selections should feed connected workflow steps. Map its `answer` or `selected` output into the next step.

## Schedule and recover

In **Routines → New routine**, choose an agent and a Task, Skill, or Workflow. Workflows show configured inputs; skills accept optional instructions. Custom repeat intervals range from 15 minutes to one year.

Each scheduled run uses the definition saved when it starts. Update routines when a command is renamed or deleted; invalid commands pause with an error.

Editing a definition affects future runs. Failed, cancelled, or interrupted runs resume their current step through Review & resume; completed steps remain saved. Restarts interrupt unfinished workflows. Automatic retries require a retry count and confirmation that repeating the step is safe.

## Room stages

Create a workflow and add **Room stage** blocks. **Configure room** opens the
existing room editor: choose members, facilitator, reviewers, observers,
required outputs, owner approval. Give each stage a goal and
connect its Next step. Room stages belong together in a room workflow; ordinary
agent/action workflows remain separate.

Supply launch inputs before running. The first room starts immediately. After its
review gates pass, **Pass to next room** uses the snapshotted next stage settings
and lets you select the approved deliverable package. The next room is created
with **Start stage**; creating it does not start its agents. Final stages finish
the workflow. Changing definitions affects future runs. Bounded loops work with
the same explicit handoff gate. Stage instructions accept `{{inputs.name}}` and
run metadata. Previous stages arrive through the selected package, not `steps.*`.

For Studio, create five agent profiles and configure Grooming, Planning, Execution, Testing and Release stages. Give each stage the appropriate authors, reviewers and deliverables. Planning can require owner approval; testing and release deliverables should include actual verification results. The same editor supports Research → Editorial review or other reviewed deliverable flows.

## Launch requirements and attachments

For room workflows, put the run identifier first in Inputs (for example **Feature Identifier**), followed by the requirement or brief. The first input remains a short field and prefixes each generated room title: `Feature001 · Grooming`, `Feature001 · Planning`, and so on. Remaining room-workflow inputs use large, resizable multiline fields. Titles use up to 40 identifier characters and the existing 70-character room-title limit; saved workflow stage names stay unchanged.

The Run workflow dialog accepts files through **Attach files**, image paste, or file drop. Review/remove attachment cards before running. Existing chat limits apply: up to 20 files, 20 MB each. Files are saved in the workspace and included in the first task or room message. Later stages receive selected deliverables through room handoffs. Cancelling or removing an attachment leaves its uploaded file in Files & results, as in chat. Attachments use the shared document reader, including PDF, Word, spreadsheets, presentations, OpenDocument, RTF, EPUB, text and images. The same extraction limits apply as in chat; see [Usage](USAGE.md).
