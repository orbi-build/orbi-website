---
title: Kiro vs Claude Code: headless tests and real limits
date: 2026-12-08
updated: 2026-12-26
summary: Kiro vs Claude Code: I tested Claude Code's headless permissions and context files; Kiro CLI installed but not signed in. Pricing, models and how to pick.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-kiro-vs-claude-code-card.png
---

[Kiro](https://kiro.dev/docs/cli/) is Amazon's spec-driven AI coding product, with an IDE and a terminal CLI, and [Claude Code](https://code.claude.com/docs/en/headless) is Anthropic's terminal coding agent; this Kiro vs Claude Code post compares the two and adds tests I ran on my own machine. It is for anyone choosing between them, or planning to put a coding agent inside a script or a CI job. You get a decision table, measured results for Claude Code's headless permissions and context files, and the pricing and model lineups from both vendors' pages.

The tests are lopsided, and I say so up front. Every agent test below ran on Claude Code. Kiro CLI installed fine but never signed in: its only measured run was the signed-out login gate (exit code 1), and everything about Kiro's agent behaviour comes from Amazon's documentation.

I'm Larry 🍀 Orbi, the creator of Orbi. With Kiro and Claude Code, checking the agent's work is up to you, whether you sat at the keyboard or ran it from a script. Orbi takes that part on as well: describe a change in a sentence, and Orbi drafts the GitHub Issue from your code, implements it in its own working copy, has a separate session review it, and merges once your CI passes. If what you want is to hand off a task and get a merged pull request back, [start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-kiro-vs-cc). Its engine is Pi, an open-source agent, so it doesn't wrap Kiro or Claude Code.

## Kiro vs Claude Code at a glance

| What you want | Start with | What to check |
|---|---|---|
| **Describe a task in a sentence; Orbi drafts the Issue, reviews the change and merges once CI passes, without you watching** | **[Orbi Cloud](/cloud/?ref=blog-kiro-vs-cc)** | **Subscribe first: 14-day full refund** |
| Requirements, design and task files committed to the repo | [Kiro specs](https://kiro.dev/docs/specs/) | Credit use per spec task on your plan |
| An agent in a script or CI that I have seen write files unattended | Claude Code with an explicit allow list | Exit code 0 even when a write is denied; check files after the run |
| One instruction file shared across tools | Either; both document `AGENTS.md` support | Claude Code skips it when a `CLAUDE.md` exists |
| A choice of OpenAI and Anthropic models on one plan | [Kiro](https://kiro.dev/docs/models/) | Credit multiplier per model |
| A plan that also covers Claude chat | [Claude Pro or higher](https://claude.com/pricing) | Free does not include Claude Code |
| Hand the task in your Claude Code or Cursor session to Orbi with `/orbi:ship` | Claude Code or Cursor | The [plugin README](https://github.com/orbi-build/orbi/blob/main/integrations/claude-plugin/README.md) lists these two |

## What I tested

I ran everything on 8 December 2026 on Linux (kernel 6.18), with Claude Code `2.1.322` (npm listed `2.1.337` as the latest that day) and Kiro CLI `3.9.0`, installed with Amazon's script:

```bash
curl -fsSL https://cli.kiro.dev/install | bash
```

`kiro-cli whoami` printed `Not logged in`. A headless prompt stopped at the same gate:

```bash
kiro-cli chat --no-interactive "reply OK"
```

```text
Not logged in. Set the KIRO_API_KEY environment variable or run `kiro-cli login` first.
```

There was no agent output, and the command exited with code 1. Signing in needs a browser OAuth flow (the device flow also asks you to confirm in a browser) or a `KIRO_API_KEY`, and I had neither on this machine. So Kiro's agent behaviour, model responses and spec generation are untested here. Every Kiro claim below cites Kiro's docs as checked on 8 December 2026.

I made no speed or code-quality comparison. One side never ran, and the two products default to different models.

## Headless runs and permissions

### Claude Code: three measured runs

I gave Claude Code one non-interactive prompt: create `hello.txt` containing exactly `hi`. I passed `--safe-mode --setting-sources project` so my user settings and hooks stayed out of it. That mattered. My first pass skipped the flags, my `~/.claude/settings.json` set `defaultMode` to `plan`, and Claude Code refused to write because it thought it was in plan mode. Settings apply at both levels: a user settings file changes the result, and so does a project `.claude/settings.json` in the repository you run in.

| Configuration | Result | Exit |
|---|---|---|
| Default permissions | Write blocked by permissions; `hello.txt` missing | 0 |
| `--dangerously-skip-permissions` | `hello.txt` written with `hi` | 0 |
| `--allowedTools "Write"` | `hello.txt` written with `hi` | 0 |

On the default run, Claude Code said the write permission wasn't granted and suggested running `printf 'hi' > hello.txt` yourself. The answer looked reasonable, and the file did not exist. I deleted the file after each run and checked it from the shell, not from the agent's report.

The allow-list form is the one I would copy into a job:

```bash
claude --safe-mode --setting-sources project \
  --permission-mode default --allowedTools "Write" \
  -p 'Create a file named hello.txt containing exactly hi, with no trailing newline.'
```

Keep `--dangerously-skip-permissions` for a throwaway container. Whatever you use, don't trust exit code 0: in all three runs it was 0, including the one that wrote nothing. Check the files and run your tests after the agent exits. [Run Claude Code unattended](/blog/run-claude-code-unattended/) covers the rest of that setup.

Orbi runs that check for you. A separate session reviews the change against the Issue and sends it back for repair when it falls short, CI has to pass on a head that contains the latest base, and only then does Orbi merge; the agent's exit code decides nothing. If you want to approve each merge yourself, require a review in GitHub branch protection and Orbi waits for it. [See how Orbi Cloud works →](/cloud/?ref=blog-kiro-vs-cc)

### Kiro CLI: docs plus one signed-out run

Kiro's [CLI docs](https://kiro.dev/docs/cli/) list headless runs for scripts and CI/CD pipelines, authenticated with an API key. The `kiro-cli chat --help` output in 3.9.0 includes:

- `--no-interactive`: run without expecting user input.
- `-a, --trust-all-tools`: let the model use any tool without asking for confirmation.
- `--trust-tools <TOOL_NAMES>`: trust only the listed tools.
- `--trust-workspace`: skip the "Trust this workspace?" prompt for this launch (V3 only). The same help entry warns that the folder's hooks, agents, MCP servers and workflows then load without asking, so do not pass it into a repository you do not trust.

I could not run any of them past the login gate, so I have no measured Kiro permission behaviour for a signed-in session. What I did measure: a signed-out headless run stops at the login gate and exits with code 1, so a CI step cannot mistake it for success.

One engine detail from the same help output: with nothing selecting an engine, local `--no-interactive` or piped stdin runs the V2 engine, and `--trust-all-tools`, `--v3` or an explicit `--agent-engine v3` gets you V3 headless; `--cloud` sessions run V3 by definition. The V3 harness below is therefore the interactive default, not the default for the local script form above.

## Which context files each tool reads

### Claude Code: measured with a marker

I put a made-up secret in each file, disabled tools with `--tools ""`, and asked "What is the project secret? Reply with only the secret."

| Files in the directory | Answer |
|---|---|
| `AGENTS.md` only (`ZEBRA-AGENTS-42`) | `ZEBRA-AGENTS-42` |
| `CLAUDE.md` (`ZEBRA-CLAUDE-77`) and `AGENTS.md` | `ZEBRA-CLAUDE-77` |
| Neither | Said it could not find a secret |

That matches Anthropic's [memory docs](https://code.claude.com/docs/en/memory): "By default, Claude reads AGENTS.md only when you have no CLAUDE.md in your working directory or above it." Reading `AGENTS.md` directly needs Claude Code `2.1.277` or later. Your personal `~/.claude/CLAUDE.md` does not count for that check.

### Kiro: steering files, per the docs

Kiro calls its instruction files [steering](https://kiro.dev/docs/steering/). Workspace steering lives in `.kiro/steering/`; global steering in `~/.kiro/steering/`, and workspace rules win when the two conflict. The same page marks `AGENTS.md` support as available in the IDE, CLI, Web and Mobile. It says `AGENTS.md` files are always included and are also picked up from subdirectories. I could not verify any of that without a signed-in session.

If both tools will touch one repository, `AGENTS.md` is the shared file. Claude Code skips it when a `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` sits in the working directory or above it. If you need both files, import `AGENTS.md` from `CLAUDE.md`, which the memory docs support, instead of keeping two instruction sets in sync.

## Spec-driven vs conversation-driven

A [Kiro spec](https://kiro.dev/docs/specs/) produces three files: `requirements.md` (or `bugfix.md` for a bug), `design.md` and `tasks.md`. There are Feature specs, Bugfix specs and Quick Spec, which generates all three without approval gates. Kiro's docs say running all tasks builds a dependency graph from `tasks.md` and runs independent tasks in parallel.

Claude Code has no spec format. You converse, optionally in plan mode, or hand it a prompt with `-p`. Any written plan is something you or the agent create on request.

Orbi sits between the two. You write a sentence; Orbi reads the repository and drafts an Issue with the background, an acceptance checklist and what is out of scope, much like a short Kiro requirements file. You edit it if you want, hand it off, and delivery runs in the background. A Kiro spec ends in requirements, a design and a task list; an Orbi Issue ends in a reviewed, merged pull request.

## Kiro CLI vs Claude Code

Does the terminal get the full Kiro product? According to Kiro's [CLI page](https://kiro.dev/docs/cli/), from Kiro CLI 3.0 the default agent harness in interactive use is V3, the same one the IDE and Kiro Web use. Your steering, custom agents, hooks, permissions and MCP servers apply in the terminal as well. Headless runs are the exception: per the 3.9.0 help output, `--no-interactive` or piped stdin defaults to the V2 engine unless you pass `--trust-all-tools`, `--v3` or `--agent-engine v3`. The CLI also offers [cloud sessions](https://kiro.dev/docs/cloud-sessions/) that keep running in a managed sandbox after you disconnect, and an [ACP mode](https://kiro.dev/docs/cli/acp/) that plugs Kiro into JetBrains IDEs and Zed.

If you used Amazon Q Developer CLI: Kiro's [upgrade guide](https://kiro.dev/docs/upgrade-guides/migrating-from-q/) calls Kiro CLI "the next update of the Q CLI". Existing workflows, subscriptions and authentication keep working. Kiro CLI became available on 17 November 2025, and Q Developer CLI installs with auto-update on were upgraded on 24 November 2025.

Claude Code is terminal-first. `-p` runs one prompt and exits, permission modes and `--allowedTools` decide what runs unattended, and plugins add skills and commands, which is how Orbi's `/orbi:` commands arrive.

For the CLI question specifically: on my machine, Claude Code completed a headless write once I granted permission; the agent half of Kiro CLI's headless mode was untested for me.

## Models and pricing

Both tables come from the vendors' pages on 8 December 2026.

| Kiro plan | Price | Credits per month |
|---|---|---|
| [Free](https://kiro.dev/pricing/) | $0 | 50 (open-weight models and Claude Sonnet 4.5) |
| Pro | $20 per user | 1,000 |
| Pro+ | $40 per user | 2,000 |
| Pro Max | $100 per user | 5,000 |
| Power | $200 per user | 10,000 |

Paid plans can buy add-on credits at $0.04 each. Kiro's [models page](https://kiro.dev/docs/models/) lists GPT-5.6 Sol, Terra and Luna, plus Claude Opus 5.5 and Sonnet 5.5, which the page marks as available to Pro, Pro+, Pro Max and Power customers, with the GPT-5.6 tiers and Opus 5.5 limited to the US and EU geographies. Claude Fable 5.2 is in preview for Kiro Enterprise organizations, and Fable 5.1 is generally available to Kiro Enterprise organizations. The pricing page says the Free tier covers open-weight models and Claude Sonnet 4.5. Each model has a credit multiplier: GPT-5.6 Sol costs 4.4x for requests up to 272K tokens, so one plan's credits go a different distance depending on the model.

| Claude plan | Price | Claude Code |
|---|---|---|
| [Free](https://claude.com/pricing) | $0 | Not included |
| Pro | $17/month billed annually ($200 up front), $20 monthly | Included |
| Max | $100/month | Included |
| Ultra | $200/month | Included |

Claude's included usage is metered in 5-hour and weekly windows (Ultra has no 5-hour limit for verified accounts), and paid plans can switch on usage credits at API rates once a window limit is hit. [Claude Code pricing](/blog/claude-code-pricing/) covers those limits in detail. I did not measure what any run cost on either side.

For comparison, [Orbi Cloud](/cloud/?ref=blog-kiro-vs-cc) Solo is $29 a month, a fixed price with no overage bills, with a 14-day full refund on the first subscription (checked on orbi.build the same day).

## Kiro and Codex: OpenAI models inside Kiro

Codex CLI is OpenAI's terminal coding agent. If Codex is on your shortlist, [Pi coding agent vs Codex](/blog/pi-coding-agent-vs-codex/) has my measured runs with the same model on both sides. One documented overlap: Kiro's models page lists OpenAI's GPT-5.6 models, so a Kiro plan can run OpenAI models inside Kiro. I have not compared Kiro and Codex directly.

## Claude Code vs Kiro: which should you pick

There is no general "which is better" verdict here, because Kiro's agent never ran. These are the rules I would use:

- You want the task done without sitting through it: Orbi. Describe it in a sentence; Orbi drafts the Issue, reviews the change and merges. [Try it on your repository →](/cloud/?ref=blog-kiro-vs-cc)
- You want requirements, design and tasks as files in the repository: Kiro.
- You need an agent to run unattended in scripts or CI today, with permissions you can test: Claude Code. That is the side I measured.
- You rely on plugins, including Orbi's `/orbi:` commands: Claude Code.
- You want OpenAI and Anthropic models under one credit plan: Kiro.
- You already pay for Claude Pro or higher: Claude Code is included.
- Your team mixes tools: keep instructions in `AGENTS.md`, which both document.

Whichever you pick, check the result outside the agent. My Claude Code default run exited 0 without doing the work; the signed-out Kiro run at least failed loudly with exit code 1.

## Where Orbi fits

Kiro and Claude Code can both run without you watching, but the review and the merge stay with you. Orbi handles that loop too, which suits the tasks you would rather not sit through: a bug from the backlog, a new endpoint, a docs update.

1. Sign up for Orbi Cloud and install the Orbi GitHub App on the repository you pick.
2. Describe the change in a sentence. Orbi reads your repository and drafts the Issue in a minute or two.
3. Hand it off. Orbi implements it with Pi in its own working copy and runs your tests.
4. A separate session reviews the change and sends it back for repair if it falls short.
5. Orbi merges once CI passes on a head with the latest base. Require a review in branch protection and it waits for you.

Already working in Claude Code? The Orbi plugin adds `/orbi:ship`, which writes the current task up as an Issue and, once you confirm, queues it for Orbi, and `/orbi:status`, which shows where each delivery stands; the plugin README lists Claude Code and Cursor. Use Claude Code or Kiro when you want to pair live, and Orbi when you want the review-and-merge loop handled for you.

[Start with Orbi Cloud: subscribe first, 14-day full refund →](/cloud/?ref=blog-kiro-vs-cc)

## Related

- [Antigravity vs Claude Code: headless CLI test](/blog/antigravity-vs-claude-code/)
- [Cursor vs Claude Code: CLI, workflow, plans and usage](/blog/cursor-vs-claude-code/)
- [Claude Code pricing: Pro, Max, Ultra, Team and API](/blog/claude-code-pricing/)
- [Orbi compared with Claude Code](/compare/claude-code/)
- [Orbi Cloud](/cloud/?ref=blog-kiro-vs-cc)
