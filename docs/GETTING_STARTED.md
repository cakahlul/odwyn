# Your first routine

[Illustrated tour](https://cakahlul.github.io/odwyn/) · [Workspace handbook](USAGE.md) · [Installation](SETUP.md)

Imagine checking train fares every Friday. You want the cheapest return fare, the departure time and a link. You want to buy the ticket yourself.

Open Odwyn in a web browser and choose your agent. If you have no workspace yet, ask your host for a link or [set one up](SETUP.md).

## Teach a search

1. Choose **Home → Teach a task**. Open a travel website or find it with **Search via SearXNG** if your host has enabled search.
2. Click the destination box in the preview. Enter a city in the typing box and choose **Type**. Click the website’s search button.
3. Find words on the results page that should appear every time. Enter them under **Expected visible text** and choose **Check**.
4. Choose **Review workflow**. Check each step and give the workflow a name. Use an agent step if you need a written comparison. A recorded click alone won’t compare prices.
5. Choose **Save and run**. Try a different destination. Read each request before approving it and check the result in workflow history.

![A sample recording with five steps](../guide/teach.png)

**You’re on a live website.** Undo removes a recorded instruction. It cannot reverse a purchase or submission. Use **Pause** for private actions and **Add handoff** when a person needs to sign in on each run. Typed values are left out of the recording. Check page addresses, labels and visible text before saving. Run inputs and results can appear in history.

## Delegate the Friday check

Choose **Home → Assign a routine** or **Save and schedule** in the workflow editor. Pick an agent, select the saved workflow and fill in the inputs. You can also give your agent a job in plain language.

> Every Friday, compare morning trains to Brighton. Put the cheapest return fare first. Include the departure time and source link. Flag fares under £40. Don’t buy a ticket.

Choose your first Friday, select **Every week** and use **Ask me** for the first runs. Enter the minutes you expect to save each time, or leave that blank. Choose **Set routine**. Keep the computer hosting Odwyn awake and online. Approval requests pause the work until you respond.

## Review and improve

![Sample briefing with a fare comparison and a suggestion awaiting approval](../guide/briefing.png)

- Open **Home**. Choose a result to see the conversation. **Mark as read** clears the displayed batch and keeps your history. The seven-day estimate adds the minutes you entered for each successful run.
- Choose **Feedback** on a result or **Give feedback** in a reply’s menu. Mark it helpful or suggest a change like “Include return times too.” Keep the routine-only option selected to limit the change to that job.
- Choose **Approve** or **Dismiss** on Home. Approved preferences guide the agent’s responses. Edit recorded actions in **Workflows**.
- Open **Responsibilities & experience** to see each agent’s work, edit a routine or forget a preference.

## When a website changes

If Odwyn pauses, read the request before taking control. For a renamed button, select **Suggest a correction with my next click** and click the replacement. Hand back control and reply **Done**. Approve the change on Home only if it should apply next time. For a verification screen, complete it yourself if the site permits. Stop if unsure. Check for any submissions before retrying.

[More about recording and recovery](WORKFLOWS.md#teach-by-doing) · [Set up local search](SETUP.md#local-web-search)
