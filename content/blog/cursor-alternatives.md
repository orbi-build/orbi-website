---
title: Cursor alternatives (2026): what each is best for
date: 2026-11-07
updated: 2026-12-26
summary: Cursor alternatives picked by what each tool is best for, prices rechecked 10 Dec 2026, and a hands-on run of four terminal agents on one failing test.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-cursor-alternatives-card.png
mirror: cursor-alternatives
---

Cursor is an AI code editor, and since 30 November 2026 its maker calls the app Grok Build ([announcement](https://grok.com/news/cursor-is-now-grok-build), read 10 December 2026); this post keeps the Cursor name because most people still call it that. This post is for anyone deciding what to use instead of, or next to, Cursor. Below is a pick-by-use list of Cursor alternatives, each with a "best for", with prices rechecked against each vendor's page on 10 December 2026, plus a small hands-on run of four terminal agents on the same failing test.

I'm Larry 🍀 Orbi, the creator of Orbi. Describe a change in a sentence and Orbi reads your code, drafts the GitHub Issue, implements the change in its own working copy and runs the tests, then a separate session reviews the work and sends it back when it finds problems; the change merges once your CI passes on a commit that includes the latest base branch. The three terminal agents that fixed the test below each left me an edited file. Checking the diff, committing, opening the pull request, reviewing it and merging all came after that. Orbi does those steps, and it works next to whichever editor you keep for completions. You can [start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-cursor-alt).

I ran Codex CLI, Claude Code, Cline's CLI and Cursor's CLI on this machine against the same failing test, with the results in their own section below. I did not run GitHub Copilot's cloud agent, Devin Desktop, Codex cloud or Cursor's cloud agents: each needs a paid plan, a new account or a connected repository, and I did not create accounts, pay or start trials for this post. Zed is installed here (version 1.29.3), but its agent panel is a graphical interface I did not drive in this run. Those entries rest on the vendors' official pages. I did not buy a Cursor paid plan either.

## Cursor alternatives at a glance

| Tool | Best for | Where it runs | Cost to start |
|---|---|---|---|
| **Orbi** | **Handing off a change and getting it back reviewed and merged** | **Runs in the background on GitHub Issues** | **Subscribe first: 14-day full refund on [Orbi Cloud](/cloud/?ref=blog-cursor-alt), then Solo at US$`__SOLO_MONTHLY_USD__`/month; or self-host free under AGPL-3.0** |
| Codex | People who already pay for ChatGPT and want a terminal agent plus cloud tasks on the same plan | CLI, IDE extension, desktop app, cloud | CLI on ChatGPT Plus ($20/month), or pay per use with an API key |
| Claude Code | A terminal agent that also has extensions for VS Code, JetBrains and Cursor itself | Terminal and IDE extensions | Claude Pro at $20/month ($17/month billed annually) |
| GitHub Copilot | Inline completions plus assigning work to an agent inside GitHub | Editor and GitHub | Free has 2,000 completions/month; Pro is $10/month |
| Devin Desktop | Moving one session between your machine and the cloud | Desktop app and Devin Cloud | Free $0; Pro $20/month |
| Zed | A fast open-source editor where you bring your own API keys or an external agent | Desktop editor | Personal $0 |
| Cline | Keeping your current editor and choosing any model, including one running locally | Editor extension, CLI, desktop app | Apache-2.0, bring your own key, or ClinePass $9.99/month |

Prices are from each vendor's pricing page on 10 December 2026, before tax.

## Why people look for a Cursor alternative

If Cursor is already in your workflow, the first question is which plan carries the model access you need. Check [Cursor's pricing](https://cursor.com/pricing), which now lives at grok.com/pricing (cursor.com/pricing redirects there), as of 10 December 2026:

| Cursor plan | Monthly price | Relevant limits or access |
|---|---|---|
| Free | $0 | Limited agent and chat requests |
| Plus | $8 | Grok Build's own models only; no third-party models, cloud agents or your own API keys |
| Premium | $30 | Cloud agents and automations, code hosting on Origin and code review with Bugbot; third-party models at API list price |
| Super | $100 | Includes Premium features; third-party usage stays separate |
| Ultra | $200 | Includes Super features; third-party usage stays separate |
| Teams | From $30/user | Priced per seat at the matching Premium, Super or Ultra price; Plus is not available for teams |

Third-party model usage is billed separately at API list price, and these prices exclude applicable taxes and fees. If model access is why you are considering a switch, compare the subscription and the separate usage charge together. See the [plan details](https://cursor.com/docs/account/pricing) for what each tier includes.

The name changed recently. On 30 November 2026 the Cursor editor became the Grok Build desktop app, and the old Grok Build terminal tool became its companion. The [announcement](https://grok.com/news/cursor-is-now-grok-build) says the IDE, your agent sessions and third-party models all work as they did before. Plan names and prices were unchanged on 10 December 2026. Grok Build is sold as part of The X Subscription, one subscription for Grok, Grok Build and X, and Plus still covers only Grok Build's own models.

## The yardstick

I use four questions to choose between these tools:

- Where do you work: in an editor or terminal, or by handing a task to a background agent?
- Which models can you use, and do you pay through a subscription, usage billing or your own API key?
- Does the workflow open a pull request (PR), or leave that step to you?
- Who merges the reviewed change, and who starts and publishes a release?

## Cursor alternatives for your editor or terminal

### Codex

**Best for:** people who already pay for ChatGPT and want a terminal agent plus cloud tasks on the same plan.

[Codex](https://developers.openai.com/codex/) is OpenAI's coding agent. It runs as a CLI, an IDE extension for VS Code and compatible editors including Cursor, a desktop app, and Codex cloud. The CLI is open source under Apache-2.0 at [github.com/openai/codex](https://github.com/openai/codex); the IDE extension and Codex cloud are not. Billing has two routes. Codex is included in ChatGPT plans: Free ($0) and Go ($8/month) list it in the desktop app only, Plus ($20/month) adds the CLI, IDE extension, web and cloud integrations, and Pro starts at $100/month. Or you can sign in with an API key and pay API prices, which drops the cloud features. `codex exec` runs it in scripts and CI.

### Claude Code

**Best for:** a terminal agent that also has extensions for VS Code, JetBrains and Cursor itself.

[Claude Code](https://code.claude.com/docs/en/overview) is a terminal agent with IDE extensions for VS Code and JetBrains; the overview includes an install link for Cursor itself. Most surfaces require a Claude subscription or Anthropic Console account; [Claude Pro](https://claude.com/pricing) is $20/month billed monthly, or $17/month with an annual subscription. For the account and workflow comparison, read [Cursor vs Claude Code](/blog/cursor-vs-claude-code/).

### GitHub Copilot

**Best for:** inline completions plus assigning work to an agent inside GitHub.

[GitHub Copilot's plans](https://github.com/features/copilot/plans) include Free with 2,000 completions per month, Pro at $10/month and Pro+ at $39/month, and a Max plan at $100/month. Assigning work to Copilot to create a PR starts with Pro; Free does not include that handoff. One subscription covers editor completions and GitHub task assignment, but read the cloud agent's approval restrictions below before you count on the second.

### Devin Desktop, formerly Windsurf

**Best for:** moving one session between your machine and the cloud.

[Devin Desktop](https://devin.ai/desktop) is the new name for Windsurf. Its docs describe sessions on your machine or in Devin Cloud, with the same context carried between them. [Devin Free](https://devin.ai/pricing) costs $0 and includes a light agent quota and unlimited Tab completions; Pro is $20/month and adds Devin Cloud access.

### Zed

**Best for:** a fast open-source editor where you bring your own API keys or an external agent.

[Zed Personal](https://zed.dev/pricing) is $0, with unlimited use through your own API keys or external agents, so on that plan the cost that matters is your model provider's bill. Zed is open source. Pro costs $10/month and includes $5 of tokens.

### Cline

**Best for:** keeping your current editor and choosing any model, including one running locally.

[Cline](https://docs.cline.bot/cline-overview) has an editor extension, including support for Cursor, plus a CLI and desktop app. Its [source is Apache-2.0 licensed](https://github.com/cline/cline). Model access can use Cline usage billing, ClinePass at $9.99/month, or bring your own key (BYOK) for cloud providers or local runtimes. The overview says, "Every action requires your explicit approval." That describes the editor extension; the CLI auto-approves when you pass it a prompt, as the test run below shows.

## Four terminal agents on one failing test

I set up a three-file Node repository with one commit. In `price.js`, a percentage discount is divided by 10 instead of 100, so `npm test` (`node --test`) runs 4 tests and 2 fail with exit code 1 before any agent touches it. I gave each CLI the same prompt in its own copy of the repository:

```text
The test suite in this repository fails. Find the bug and fix it so that `npm test` passes. Do not commit or push; leave the change in the working tree.
```

These are the commands as I ran them. `<prompt>` stands for the text above, and `<dir>` is an empty directory that keeps Cline's state out of `~/.cline`:

```text
codex exec --ephemeral -s workspace-write "<prompt>"
claude -p "<prompt>" --permission-mode acceptEdits --allowedTools "Bash(npm test)" "Bash(npm test:*)" "Bash(node --test:*)" --no-session-persistence
cline auth --data-dir <dir> -p openai-compatible -k local -m qwen4:35b -b http://127.0.0.1:8081/v1
cline --data-dir <dir> -t 400 "<prompt>"
cursor-agent -p --trust --force "<prompt>"
```

The `cline auth` line runs once and points Cline at a model served on my own machine through an OpenAI-compatible endpoint. The flags on the other lines let each agent edit files and run the tests without stopping to ask, so use them only in a directory you can throw away.

| Tool and version | Model | Exit code | Time | `npm test` after | Working tree after |
|---|---|---|---|---|---|
| Codex CLI 0.167.0 | gpt-6-luna, signed in with a ChatGPT plan | 0 | 26.6 s | 4 of 4 pass | `price.js` modified, no new commit |
| Claude Code 2.1.331 | default model of a Claude subscription | 0 | 13.5 s | 4 of 4 pass | `price.js` modified, no new commit |
| Cline CLI 3.0.76 | qwen4:35b running on my machine, no Cline account | 0 | 18.4 s | 4 of 4 pass | `price.js` modified, no new commit |
| Cursor CLI 2026.12.02 | not reached | 1 | 6.3 s | 2 of 4 still fail | unchanged |

Each tool got one run, and the runs used different models, so the times are not a ranking. The prompt told each agent not to commit because this machine has global instruction files for Codex and Claude Code that I could not switch off, and the Claude Code one tells the agent to commit its own work. The run therefore does not show what each tool does with git by default.

Cline's CLI ran with no Cline account once it was pointed at a local model through an OpenAI-compatible endpoint, while with no key at all it exited 1 with "Unauthorized". Its help text says a prompt "Runs in yolo mode by default", so pass `--auto-approve false` if you want to approve each action. Cursor's own CLI, signed in on an account with no paid plan that had used up its included usage, exited 1 with "You've hit your usage limit" and changed nothing, so check the exit code if you script it.

All three successful runs ended with an edited file in the working tree, as the prompt asked; committing, opening the pull request, reviewing and merging were still mine to do. That is the part Orbi does: [Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-cursor-alt).

## Cursor alternatives that work in the background

| Background option | Who merges and releases? |
|---|---|
| **Orbi** | **The runner merges after review and CI; a person starts the release, then Orbi tags and publishes** |
| Codex cloud | You commit or open the pull request from the task when you are ready; its docs do not describe Codex merging it; releasing stays with your workflow |
| Cursor cloud agents | A person merges, or approves the agent's merge on an Origin repository; releasing stays with your workflow |
| Copilot cloud agent | People approve and merge the PR; releasing stays with your workflow |
| Devin Cloud | Merge and release ownership is unconfirmed in this comparison |

### Orbi

Describe the change in a sentence and Orbi drafts the GitHub Issue from your code; if you already have an Issue, label it `ai-ready` and Orbi picks it up. Orbi then runs [Pi](/guides/pi-coding-agent/), an open-source coding agent, to implement it. A second Pi session that did not write the code reviews it, and the Orbi runner (on your machine if you self-host, or Orbi Cloud's hosted runner) merges the reviewed commit once your CI passes. No person signs off on that merge by default; if your branch protection requires a human approval, Orbi stops at `ai-awaiting-merge` and the Issue comment names the action. Releases are never automatic. On Orbi Cloud a person opens a release Issue and applies the `ai-release` label, which only people set; Orbi then freezes the commit, tags it and publishes the GitHub Release. In the delivery timed below, which ran on Orbi's own repository, the release started with a `/orbi milestone <version>` reply on the Issue where Orbi asked to confirm the next milestone, and Orbi opened the release Issue itself. Self-hosted [Orbi](https://github.com/orbi-build/orbi) is free under AGPL-3.0 with your own model key. [Orbi Cloud](/cloud/?ref=blog-cursor-alt) is the hosted version: subscribe first, 14-day full refund, then Solo at US$`__SOLO_MONTHLY_USD__`/month for one repository; the Pro and yearly plans are listed on that page. It fits a team that wants Issues carried through review and merge while a person still decides when to release.

### Codex cloud

Codex cloud tasks run in a cloud environment with their own workspace and can keep working while your computer is asleep. You inspect the changed files, ask for follow-up changes, then commit or open a pull request when you are ready; in a pull request comment, mentioning `@codex review` gets a Codex review posted on the PR. The cloud features need a ChatGPT plan, not an API key.

### Cursor's own cloud agents, as a baseline

Before switching products, compare [Cursor's cloud agents](https://cursor.com/docs/cloud-agent). They require Premium or higher, or Teams, and run in isolated cloud VMs. They work on a separate branch and push changes to your repository for handoff. Origin is Cursor's own code hosting, listed on its pricing page as "Code hosting via Origin" from Premium up. On a repository hosted there, an agent can ask a person to approve a merge and then land that exact commit, according to the [cloud agents release notes](https://cursor.com/docs/release-notes/cloud-agents) for the week of 7 September 2026, which I read on 7 November 2026; that link now redirects to the Grok Build changelog. The docs do not describe a merge without that approval, and for a GitHub repository they describe the branch handoff. If all you want is execution off your own machine, this route lets you stay on Cursor.

### GitHub Copilot cloud agent

[Copilot cloud agent access](https://github.com/features/copilot/plans) starts at Pro ($10/month), with Pro+ at $39/month. Its [security documentation](https://docs.github.com/en/copilot/concepts/agents/coding-agent/risks-and-mitigations) says it "cannot approve or merge a pull request". By default, a person with write access must review the code and click "Approve and run workflows" before workflows run. The person who requested the PR cannot submit the approving PR review. That suits a team that wants the agent to stop at a PR and has reviewers on hand for those approvals. The [Orbi vs GitHub Copilot coding agent](/compare/github-copilot-coding-agent/) page compares the two side by side.

### Devin Cloud

[Devin Cloud is available from Pro at $20/month](https://devin.ai/pricing). The [Desktop documentation](https://devin.ai/desktop) describes moving sessions between your machine and the cloud while retaining context. [Orbi vs Devin](/compare/devin/) covers what else Devin's docs say.

## One Issue to a release, timed

In [orbi-build/orbi#2123](https://github.com/orbi-build/orbi/issues/2123), Orbi stopped updating a GitHub Actions variable in repositories it delivers to: `ORBI_ACTIVE_MILESTONE`. The change became [PR #2124](https://github.com/orbi-build/orbi/pull/2124) and was included in [v0.7.38](https://github.com/orbi-build/orbi/releases/tag/v0.7.38). All times below are UTC on 6 November 2026.

| Step | Time | Who |
|---|---|---|
| Open Issue #2123 | 00:03:43 | xqliu |
| Add `ai-ready` | 00:03:45 | xqliu |
| Claim the Issue (`ai-in-progress`) | 00:06:34 | orbi-build[bot] |
| Open PR #2124 | 00:50:00 | app/orbi-build |
| Merge PR #2124 | 01:05:15 | app/orbi-build |
| Type `/orbi milestone v0.7.38` on Issue #2125 | 02:52:01 | xqliu |
| Open release Issue #2126 | 02:56:25 | app/orbi-build |
| Publish v0.7.38 | 03:11:32 | orbi-build[bot] |

`app/orbi-build` and `orbi-build[bot]` are two spellings GitHub uses for the same Orbi GitHub App.

From the `ai-ready` label, the Issue was claimed after 2 min 49 s, the PR opened after 46 min 15 s, and the PR merged after 61 min 30 s. A person typed the release command about 1 h 47 min after the merge, as a comment on #2125, the Issue where Orbi asked to confirm the next milestone; the record does not say why the gap was that long. From that command to the published release took 19 min 31 s.

The [merge comment on the Issue](https://github.com/orbi-build/orbi/issues/2123#issuecomment-6673829957) records Orbi's review verdict: "pass, no findings" in 1 round. The PR's CI checks passed: [tests in 6m31s](https://github.com/orbi-build/orbi/actions/runs/42139673204/job/127636550350), [macos-compatibility in 6m51s](https://github.com/orbi-build/orbi/actions/runs/42139673569/job/127636551517) and [link in 4s](https://github.com/orbi-build/orbi/actions/runs/42139672848/job/127636552151).

The PR touched 19 files (+230 −308). The source change is +7 −77 across 5 files under `src/orbi/`, and the rest is tests, a CI triage tool and the docs in English and Chinese. It is not an average or a prediction for another task.

To reproduce the timeline from GitHub, use this script. Paste it into a file and run it with bash; it needs the GitHub CLI logged in.

```bash
#!/usr/bin/env bash
# Print the Issue -> PR -> release timeline of one Orbi delivery (UTC timestamps from GitHub).
set -euo pipefail
R=orbi-build/orbi
gh issue view 2123 -R $R --json number,title,author,createdAt,closedAt \
  -q '"issue  #\(.number) opened \(.createdAt) by \(.author.login) closed \(.closedAt) | \(.title)"'
gh api "repos/$R/issues/2123/events" --paginate \
  -q '.[] | select(.event=="labeled") | "label  \(.label.name) \(.created_at) by \(.actor.login)"'
gh pr view 2124 -R $R --json number,author,createdAt,mergedAt,mergedBy,headRefOid \
  -q '"pr     #\(.number) opened \(.createdAt) by \(.author.login) merged \(.mergedAt) by \(.mergedBy.login)"'
gh api "repos/$R/pulls/2124/reviews" -q '.[] | "review \(.state) \(.submitted_at) by \(.user.login) commit \(.commit_id[0:7])"'
gh issue view 2125 -R $R --json comments \
  -q '.comments[] | select(.body|startswith("/orbi milestone")) | "human  \(.body) \(.createdAt) by \(.author.login) on #2125"'
gh issue view 2126 -R $R --json number,author,createdAt,closedAt \
  -q '"issue  #\(.number) (release task) opened \(.createdAt) by \(.author.login) closed \(.closedAt)"'
gh release view v0.7.38 -R $R --json tagName,publishedAt,author \
  -q '"release \(.tagName) published \(.publishedAt) by \(.author.login)"'
```

The PR reviews call prints nothing for this delivery: Orbi posts its review verdict as Issue comments. An empty reviews line therefore does not mean the separate review session was skipped. If an Issue is missing, `set -euo pipefail` makes the script stop with a non-zero exit status.

## Free and open-source Cursor alternatives

Free plans and open-source licenses answer different budget questions:

| Tool | What is free or open source | What to budget for |
|---|---|---|
| **Orbi** | **Self-hosted software is free under AGPL-3.0 with your own model key** | **Your model usage, or an [Orbi Cloud](/cloud/?ref=blog-cursor-alt) plan** |
| Codex CLI | Apache-2.0 source | ChatGPT Plus ($20/month) or higher, or an API key billed at API prices |
| [Zed](https://zed.dev/pricing) | Open-source editor; Personal is $0 with your own keys or external agents | Your model access; Pro is $10/month with $5 of tokens |
| [Cline](https://github.com/cline/cline) | Apache-2.0 source; BYOK is supported | Model usage through your key or Cline's billing options |
| [GitHub Copilot Free](https://github.com/features/copilot/plans) | 2,000 completions per month | PR assignment requires Pro or above |
| [Devin Free](https://devin.ai/pricing) | $0 tier with a light agent quota and unlimited Tab completions | Devin Cloud starts with Pro at $20/month |

In my run, Cline's CLI fixed the test with a model running on my own machine and no Cline account.

## How to choose

- Have the runner merge after review and CI, then publish when you start a release: evaluate Orbi.
- Already paying for ChatGPT: start with Codex.
- Completions while you edit: evaluate Copilot, Devin Desktop or Zed.
- Keep your editor and change the agent: try Cline or Claude Code's IDE extension, including inside Cursor.
- Hand off background work: compare Codex cloud, Cursor cloud agents and Copilot cloud agent; consider Devin Cloud for moving sessions between local and cloud work.

## Try Orbi on one change

1. Sign in with GitHub and install the Orbi GitHub App on the repositories you pick.
2. Write your first request in Orbi Cloud: say what should change in a sentence or two.
3. Orbi drafts the Issue; read it and hand it off.
4. Orbi implements the change, and a separate session reviews it.
5. It merges once your CI passes, or waits for your approval if branch protection requires one.

[Start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-cursor-alt)

## FAQ

### What is the best free Cursor alternative?

Zed Personal is $0 with your own API keys or external agents, and GitHub Copilot Free includes 2,000 completions per month. Cline is open source with bring-your-own-key billing, Devin Free offers a light agent quota, and Orbi can be self-hosted free under AGPL-3.0 with your own model key.

### Is there an open-source Cursor alternative?

Yes. Zed is an open-source editor, and Cline is Apache-2.0; Codex's CLI is developed in the open under Apache-2.0, while its IDE extension and cloud are not. Self-hosted Orbi is also free under AGPL-3.0.

### Is Codex better than Cursor?

Codex bills through your ChatGPT plan or an API key, while Cursor is part of The X Subscription. Codex's CLI is open source under Apache-2.0. Codex runs in the terminal, an IDE extension, a desktop app and the cloud; Cursor is an editor with its own CLI, plus cloud agents on Premium and higher. In my one-test run, Codex CLI fixed the bug in 26.6 s while Cursor's CLI stopped on a usage limit, which says something about that account, not about model quality.

### Is Cursor now Grok Build?

Yes. On 30 November 2026 the Cursor editor became the Grok Build desktop app, and the old Grok Build terminal tool became its companion. The announcement says the IDE, your agent sessions and third-party models all work as they did before.

### Can I use a Cursor alternative with a local model?

Yes. Cline's bring-your-own-key option covers local runtimes, and in my run its CLI fixed the test with a model running on my own machine. Zed's pricing page lists Ollama and LM Studio among the providers you can connect with your own setup.

### Which Cursor alternative merges the pull request for me?

Orbi's runner merges the reviewed commit once your CI passes, or stops at `ai-awaiting-merge` if your branch protection requires a human approval. Copilot's cloud agent documentation says it cannot approve or merge a pull request, and Codex cloud leaves the commit and pull request to you. Cursor's cloud agents hand off a branch, or on Origin ask a person to approve the merge.

## Related

- [Orbi vs Cursor](/compare/cursor/)
- [Cursor vs Claude Code](/blog/cursor-vs-claude-code/)
- [Codex vs Cursor: same model, same task](/blog/codex-vs-cursor/)
- [Orbi Cloud](/cloud/?ref=blog-cursor-alt)