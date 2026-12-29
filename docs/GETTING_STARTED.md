# Your first routine

[Illustrated tour](https://cakahlul.github.io/odwyn/) · [Workspace handbook](USAGE.md) · [Installation](SETUP.md)

## Teach Me in three steps

1. Open **Tools → Teach Me** or use the shortcut on Home. Describe the result you want, enter the website and choose **Start demonstration**. Demonstrate your usual task. For a signup funnel, open the dashboard, choose the events and filter the dates. Show both periods in a table if you want a comparison.
2. Choose **Done · Suggest a routine**. Your AI sees the goal, site names, step labels and any views you selected. Review its suggestions. Leave “Last 7 days” as a repeated click if the site already moves the dates. For date fields, use **7 days ago** through **Yesterday** for seven complete days.
3. Check the report question and frequency. **Save and choose time** opens the schedule for confirmation. Check the agent, permissions and first run before choosing **Set routine**. **When I ask** saves a task you can run on demand.

**Guide the AI on a specific screen.** Open **What to focus on** after a step. The latest step is selected, or you can pick an earlier one. Try “Read the Success rate card for checkout in Production. Ignore Staging. Flag anything below 99.9%.” Select **Show AI this view** on the relevant screen if a picture will help. Notes are saved with the lesson and sent to your AI. Leave out sensitive details. Review the notes when you choose **Done**.

Return to **My lessons** to try or schedule a saved lesson. **Zoom in** makes small labels readable. **Type, scroll or go back** opens the browser controls. Open **Recording details** for step checks and manual editing.

![New lesson in Teach Me](../guide/lesson.png)

**For a weekly update**, open your team board, filter the week and show the relevant work. Try “Draft a short Friday update for leadership. Include completed work, risks, next steps and named owners. Flag missing details.” The draft appears in the conversation. Nothing is emailed automatically.

### Choose how the agent gets data

For a dashboard check or daily percentage report, choose **How should I get the data?** when reviewing your demonstration. For an existing lesson, open **Workflows → Run**. You can change the choice for that run without recording again.

Open **Teach Me** and choose a saved connection or show the task in the browser. With **Try connections first**, your agent can switch tools at each step. For example, it can query Datadog, inspect a spreadsheet in the browser and return to Datadog for missing details.

If the agent asks which tool to use, give a specific answer like “Use the browser for the spreadsheet.” Select **Remember my answer** to reuse it on future runs of this task. This saves a preference. New sites and spreadsheet updates still need approval.

- **Try connections first** lets the agent look for a matching saved connection. If it cannot do the work, the agent can use the browser where permitted.
- **Connections only** keeps the browser closed during execution. Use this when both the source and destination have compatible connections.
- **Browser only** disables saved connections for that run. Agent restrictions still apply.

For example, an agent whose skill requires Datadog MCP can query that connection, then use the browser for Google Sheets. Keep the default for this combination. Check the proposed request and approve only the data and operation you intended. If a connection needs sign-in, open **Tools → Connections**. A declined request stops that route.

The saved choice applies to scheduled runs. Connection calls can pause for your approval. Recorded actions and manual handoffs still follow their original steps.

### Example — daily API health

Open Datadog APM and select the production service. Show yesterday’s success rate. Choose **Show AI this view** while the card is visible. Each selected view sends the whole preview to your AI on **Done**. Skip sensitive views. Use a model that accepts images.

Try “Every morning, report yesterday’s checkout API success rate. Compare it with the previous day and flag missing data.” Confirm the service, environment, metric and **Yesterday**. Choose **When I ask** for a trial. Check the answer against the dashboard before scheduling it.

The agent uses the reviewed address to identify the dashboard. It can query a saved connection or, when permitted, inspect the site and take screenshots. Calendar ranges follow workspace time. The last 24 hours is a rolling window. Results still depend on the agent interpreting the right card and dates. Sign in before teaching. Adding a handoff or an exact text check keeps the recorded steps.

### Write daily percentages into Google Sheets

In **Teach Me**, describe yesterday’s report. Put each metric on its own line, then name the destination. For example,

> Check yesterday’s API success rates.<br>
> Login<br>
> Email delivery<br>
> Then write the results in the Reports spreadsheet.

Open the dashboard, show the relevant cards and open the Google Sheet. Stay signed in to both. Use the focus notes to identify cards and the exact sheet tab. Check **Required percentages** before saving. Use **Workflows → Run** to see what the agent will check.

For compatible lessons, Odwyn uses the recording as guidance. Each run needs a fresh reading for every item. The agent can inspect screenshots when text is missing. Check the proposed tab, MM-DD-YYYY date, row names, cell addresses and percentages before approving. Odwyn skips matching cells, stops on conflicts and reads back the values after reload. If interrupted, check for partial edits before retrying. An **Incomplete** run needs your attention.

Use a single source dashboard and a Google Sheet with one date per column and one service per row. The agent can use [compatible saved sheet requests](WORKFLOWS.md#connected-reports) or the browser. Manual handoffs, custom workflow steps and exact text checks keep their original behavior.

**For step-by-step replay**, ask for an event name each time, enter a public fixed value once, or choose a moving date. Dates use the workspace time zone and YYYY-MM-DD format. A prompt for a value pauses the run. The AI writes from the final page’s visible text during replay. A chart drawn only as an image may need its table view. Check the first result before relying on a schedule.

## Pick up where you left off

Home shows up to three recent discussions with the latest reply or status. **Recent conversations & rooms** lists your chats and rooms together by last activity. Choose **Last 5**, **10**, **15** or **20**. Odwyn saves the choice for this workspace across devices.

## Catch up in Inbox

Choose the **Inbox** icon in the top bar. Its badge counts unread updates and shows **99+** above 99.

- **Routine reports** collects scheduled results.
- **Agent messages** shows updates sent specifically to Inbox. Ordinary replies stay in chat. Try “Check these fares and send me an Inbox update if the price drops below £40.”
- **Needs you** shows requests and issues. Open one to respond in the original conversation.

Select individual items or choose **Select page**, then **Mark as read** or **Delete**. Deleting removes only the Inbox entries. Your conversations, schedules and outstanding decisions stay intact.

## Walk through a search manually

Open Odwyn in a web browser and choose your agent. If you have no workspace yet, ask your host for a link or [set one up](SETUP.md).

## Teach a search

1. For this manual example, open **Agent computer → Take control → Teach Me**. Open a travel website or find it with **Search via SearXNG** if your host has enabled search.
2. Click the destination box in the preview. Enter a city in the typing box and choose **Type**. Click the website’s search button.
3. Find words on the results page that should appear every time. Enter them under **Expected visible text** and choose **Check**.
4. Choose **Edit steps manually**. Check each step and give the workflow a name. Use an agent step if you need a written comparison. A recorded click alone won’t compare prices.
5. Choose **Save and run**. Try a different destination. Read each request before approving it and check the result in workflow history.

![A sample recording with five steps](../guide/teach.png)

**You’re on a live website.** Undo step restores supported browser changes and removes the step and its selected previews. If it cannot restore the page, it asks before removing just the instruction. It cannot reverse a purchase or submission. Use **Pause** for private actions and **Add handoff** when a person needs to sign in on each run. Typed values are left out of the recording. Check page addresses, labels and visible text before saving. Run inputs and results can appear in history.

## Delegate the Friday check

Choose **Home → Assign a routine** or **Save and schedule** in the workflow editor. Pick an agent, select the saved workflow and fill in the inputs. You can also give your agent a job in plain language.

> Every Friday, compare morning trains to Brighton. Put the cheapest return fare first. Include the departure time and source link. Flag fares under £40. Don’t buy a ticket.

Choose your first Friday, select **Every week** and use **Ask me** for the first runs. Enter the minutes you expect to save each time, or leave that blank. Choose **Set routine**. Keep the computer hosting Odwyn awake and online. Approval requests pause the work until you respond.

In **Teach Me**, choose **Delegate to** when reviewing the lesson. A trial lets you try another agent once. To change who runs an existing schedule, open **My lessons → Edit assignment** and save the new agent. Check the transfer box only if you want to carry over approved routine preferences. Changing the goal or actions starts fresh.

## Review and improve

An agent can learn during a run without waiting for feedback. For example, a “24h” label alone cannot confirm yesterday. On the next check, Odwyn can remind the same agent to inspect the time picker and timezone. The agent still needs fresh evidence and may ask if the dates remain unclear.

Open **Inbox → Suggested improvements**. A suggestion might say “Use the production card and compare the same weekdays.” Check the source conversation, then approve or dismiss the suggestion in Inbox or on Home. Approval applies to future runs. To stop using a hint or preference, open **Home → Responsibilities & experience → Forget**.

![Sample briefing with a fare comparison and a suggestion awaiting approval](../guide/briefing.png)

- Open **Home**. Choose a result to see the conversation. **Mark as read** clears the displayed batch and keeps your history. The seven-day estimate adds the minutes you entered for each successful run.
- Choose **Feedback** on a result or **Give feedback** in a reply’s menu. Mark it helpful or suggest a change like “Include return times too.” Keep the routine-only option selected to limit the change to that job.
- Choose **Approve** or **Dismiss** on Home. Approved preferences guide the agent’s responses. Edit recorded actions in **Workflows**.
- Open **Responsibilities & experience** to see each agent’s work, edit a routine or forget a preference.

## When a website changes

If Odwyn pauses, read the request before taking control. For a renamed button, select **Suggest a correction with my next click** and click the replacement. Hand back control and reply **Done**. Approve the change on Home only if it should apply next time. For a verification screen, complete it yourself if the site permits. Stop if unsure. Check for any submissions before retrying.

[More about recording and recovery](WORKFLOWS.md#teach-by-doing) · [Set up local search](SETUP.md#local-web-search)
