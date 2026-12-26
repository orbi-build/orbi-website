---
title: Copilot CLI vs Claude Code: same model, same task
date: 2026-12-15
updated: 2026-12-26
summary: Copilot CLI vs Claude Code, same model, one bug: with permissions granted both fixed it in headless mode; in default runs both blocked writes and exited 0.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-copilot-cli-vs-claude-code-card.png
mirror: copilot-cli-vs-claude-code
---

GitHub Copilot CLI and Claude Code are two terminal coding agents: you give them a task in plain language, and they read your repository, edit files, and run commands to finish it. This Copilot CLI vs Claude Code comparison runs both on the same model (`deepseek-flash`) and the same one-line bug-fix task, headless with `-p`, on 15 December 2026. Both agents fixed the bug with the same one-line diff in under 10 seconds once you grant write and shell permissions; out of the box, the permission layer blocked both tools' writes in headless mode, and both still exited with code 0. If you are choosing between the two, or wiring one into a script or CI job, you get a decision table, the measured headless results and the flags that change them, the context-file rules, and current pricing.

I'm Larry 🍀 Orbi, the creator of Orbi. Neither tool watches over the change after it is written. You still check the diff, rerun the tests independently, and decide whether to merge, whether you ran the agent interactively or from a script. Orbi takes that part on as well. You describe a change in a sentence; Orbi drafts the GitHub Issue from your code, implements it in its own working copy, has a separate session review it, and merges once your CI passes. If what you want is to hand off a task and get a reviewed, merged pull request back, [start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-copilot-cli). Its engine is Pi, an open-source agent, so it doesn't wrap Copilot CLI or Claude Code.

## Copilot CLI vs Claude Code at a glance

| What you want | Tool | Notes |
|---|---|---|
| **Hand off a task and get a reviewed, merged PR without watching** | **[Orbi Cloud](/cloud/?ref=blog-copilot-cli)** | **Subscribe first: 14-day full refund; Solo $29/month, $14.50 for founding members while places last (orbi.build/cloud/, checked 2026-12-15)** |
| Pair live in the terminal, or run headless against GitHub's models, with `/delegate` handing tasks to the Copilot cloud agent | GitHub Copilot CLI 1.0.126 | Free plan includes CLI and agent-mode usage (limited); BYOK for your own model key |
| Pair live in the terminal, or run headless with fine-grained permission modes and plugins with `/orbi:`-style commands | Claude Code 2.1.331 | Needs a paid Claude plan (Pro, Max, Ultra, Team or Enterprise), an Anthropic API key, or Bedrock/Vertex AI/Foundry; BYOK via `ANTHROPIC_BASE_URL` |

## How I ran the test

The fixture is a tiny Node package with one deliberate bug: `discountPrice(cents, percent)` divides the percentage by 10 instead of 100 and skips rounding. Its four unit tests start at 1 pass / 3 fail (I ran them to confirm). The two agents received the same prompt (`p-fix.txt`): "Fix the bug in src/price.js so that npm test passes. Do not change the tests."

Both agents were pointed at the same model, `deepseek-flash`, through DeepSeek's Anthropic-compatible endpoint: Copilot CLI via `COPILOT_PROVIDER_*` environment variables, Claude Code via `ANTHROPIC_BASE_URL` and `ANTHROPIC_AUTH_TOKEN`. Holding the model constant, the differences below are what these two CLIs did on the same task, each under its own configuration. Before the experiment, each tool answered a one-line smoke prompt, which confirmed the wiring.

Each run got a fresh copy of the fixture, a timer, and the recorded exit code. Two positive checks verified what each run actually did: a read-only prompt (list the files in `src/`) and a write prompt (create `PONG.md` containing `pong-7f3a`). Each tool passed both checks. The fix run was repeated once per tool; the diff and the test results were identical across repeats.

Both tools print a warning that they don't recognize `deepseek-flash`'s token-counting behavior (Claude Code assumes a 1m-token context window). The warnings didn't affect correctness in any run, but token totals are not comparable across the two tools, so I don't report them.

## Both fix the bug in headless mode, with the same diff

With permissions granted (`--permission-mode bypassPermissions` for Claude Code, `--allow-all` for Copilot CLI), both agents did the job:

| Run | Tool | Flags | Wall clock | `node --test` |
|---|---|---|---|---|
| E4a / E4a2 | Claude Code 2.1.331 | `--permission-mode bypassPermissions` | 5.3s / 5.7s | 4/4 pass, both runs |
| E4b / E4b2 | Copilot CLI 1.0.126 | `--allow-all` | 7.9s / 8.4s | 4/4 pass, both runs |

Both produced the identical one-line diff:

```js
export function discountPrice(cents, percent) {
  return cents - Math.floor((cents * percent) / 100);
}
```

The `Math.floor` matches the test that expects `discountPrice(1999, 50) === 1000`: the unrounded discount is 999.5 cents, and `Math.floor` keeps the returned price an integer. Neither tool touched anything else in the repository. Claude Code finished in about 5 seconds, Copilot CLI in about 8; a single small task doesn't measure where that gap comes from.

## Default headless permissions block both, and the exit code stays 0

Without permission flags, neither agent could do its job, and neither reported failure:

- Claude Code, default `-p`: no files written, no tests run. Its output says the environment "is blocking all file writes and test runs pending permission approval" and asks you to grant write and test permissions. Exit code: **0**.
- Copilot CLI, default `-p`: it tried `edit`, `sed`, `git apply`, `node --test`, and `npm test`; the permission layer denied every one ("no interactive user response was available"). The working tree stayed unchanged, and it put the fix in its reply text instead. Exit code: **0**. This run took 90.7 seconds, most of it spent retrying denied commands.
- Claude Code `--permission-mode dontAsk`: the mode name tells you the behavior: anything that would prompt is denied automatically. The agent said the mode "denied Bash, Edit, and Write permissions" and quoted the fix in text. Exit code: **0**.

So across the three runs above, the process exits 0 while the bug is still there: a script gating on the exit code would believe it was fixed. The fix is to grant permissions explicitly (`--allow-all`, or a narrower `--allow-tool`/`--deny-tool` set in Copilot CLI; `acceptEdits` plus `--allowedTools` in Claude Code), and then to verify the outcome yourself: re-run the tests, read the diff.

Orbi runs that verification for you. A separate session reviews the change against the Issue and sends it back for repair when it falls short. CI then has to pass on a head that contains the latest base, and only then does Orbi merge. If you want to approve each merge yourself, require a review in GitHub branch protection and Orbi waits for it. [See how Orbi Cloud works →](/cloud/?ref=blog-copilot-cli)

## Which context files each tool reads

I planted three instruction files with distinct markers in the fixture: `CLAUDE.md`, `AGENTS.md`, and `.github/copilot-instructions.md`, each telling the agent to answer in a specific style, then asked which marker it was obeying.

- **Copilot CLI reads all three.** `copilot instruction list` prints exactly those sources: `.github/copilot-instructions.md`, `AGENTS.md`, and `CLAUDE.md`. In the probe, the agent cited all three markers at once and mixed their styles.
- **Claude Code reads `CLAUDE.md`, and falls back to `AGENTS.md`.** With all three present, it obeyed only `CLAUDE.md`. With `CLAUDE.md` deleted, it picked up the `AGENTS.md` marker instead.

A repo that keeps its agent instructions in `AGENTS.md` (with no `CLAUDE.md`, or one that just points at it) feeds both tools. Copilot CLI's extra `copilot-instructions.md` is the one file Claude Code ignores, so if you use that file, duplicate anything critical into `AGENTS.md`.

## Bring your own model to both

Both tools take a third-party model key, which is what made the same-model test possible:

- Copilot CLI: `COPILOT_PROVIDER_BASE_URL`, `COPILOT_PROVIDER_TYPE`, `COPILOT_PROVIDER_API_KEY`, and `COPILOT_MODEL`. GitHub's BYOK docs describe custom models for Copilot CLI (and the Copilot app), with enterprise and organization policies able to manage or disable them.
- Claude Code: `ANTHROPIC_BASE_URL` + `ANTHROPIC_AUTH_TOKEN` + `ANTHROPIC_MODEL` for an Anthropic-compatible endpoint.

Both warned about the unrecognized model's token accounting, and both worked anyway. If you standardize on one model across a team, you can compare harnesses by swapping the CLI and keeping the key.

## Copilot CLI delegation vs the Claude Code Action

On the GitHub side, the two work differently:

- Copilot CLI can hand a task to the Copilot cloud agent: `/delegate complete the API integration tests` (or prefix a prompt with `&`) makes the cloud agent open a draft pull request in the background, targeting your current branch unless you add `--base`. The CLI also runs in GitHub Actions.
- Claude Code has a dedicated GitHub Action (`anthropics/claude-code-action`) that responds to `@claude` mentions on PRs and issues, implements changes, and authenticates via Anthropic API key, Bedrock, Vertex AI, or Foundry.

Neither automation merges on its own: the cloud agent stops at a draft PR that still needs your review, and the Action's workflow file lives in your repository, under your team's control. I verified the `/delegate` behavior against GitHub's documentation only; running it needs a real repository with a Copilot subscription, which I didn't have in the test environment.

## Copilot CLI vs Claude Code pricing

- **Copilot CLI**: the Free plan ($0) supports CLI and agent-mode usage with monthly limits; Pro is $10/month, Pro+ $39/month, Max $100/month. Agent-style usage, including Copilot CLI, consumes GitHub AI Credits on paid plans. BYOK lets you pay your model provider directly instead.
- **Claude Code**: included in all paid Claude plans (Pro at $17/month annual, $20 monthly; Max at $100/month; Ultra at $200/month; Team and Enterprise seats too), or you pay per token through an Anthropic API key, Amazon Bedrock, Google Cloud's Vertex AI, or Microsoft Foundry. The Free plan's feature list does not include Claude Code (checked claude.com/pricing on 2026-12-15).
- **Orbi Cloud** for comparison: Solo is $29/month with model usage included ($14.50/month for life for the first six founding members, while places last), with a 14-day full refund on the first subscription (prices checked on orbi.build/cloud/ on 2026-12-15). Orbi's price covers the delivery loop itself: drafting the Issue, implementing the change, reviewing it, and gating the merge.

## The Orbi plugin installs on both

The Orbi plugin (`orbi-build/orbi`, folder `integrations/claude-plugin`, v0.1.4) installs into both tools from the same directory:

```bash
copilot plugin install orbi-build/orbi:integrations/claude-plugin   # Copilot CLI
claude plugin marketplace add orbi-build/orbi && claude plugin install orbi@orbi
```

I ran both installs on 15 December 2026. Copilot CLI installed the two skills (`write-ai-ready-issue`, `suggest-ai-ready-issues`); Claude Code installed the same skills, and its install folder also carries the `/orbi:ship` and `/orbi:status` command files; the plugin README says the `/orbi:` commands load in Claude Code and Cursor. With the skills installed in both, you can describe a task in either terminal and get an Issue Orbi can deliver, with background, an acceptance checklist and out-of-scope items; I verified the installs and the installed skills, not a full end-to-end Issue creation, which would create a real Issue on a live repository.

## Copilot CLI vs Claude Code: which should you pick

- You want the task done without sitting through it: Orbi. Describe it in a sentence; Orbi drafts the Issue, reviews the change and merges once CI passes. [Try it on your repository →](/cloud/?ref=blog-copilot-cli)
- You live in GitHub's ecosystem and want cloud-agent delegation from the terminal: Copilot CLI, with `/delegate`.
- You want fine-grained permission modes (`acceptEdits`, `dontAsk`, `bypassPermissions`) and plugin commands in the terminal: Claude Code.
- You want to compare harnesses fairly: point both at one model key, as above, and diff what they do.

## Where Orbi fits

Orbi handles the review-and-merge loop both CLIs leave to you, which suits the tasks you would rather not sit through: a bug from the backlog, a failing test suite, a docs update.

1. Sign up for Orbi Cloud and install the Orbi GitHub App on the repository you pick.
2. Describe the change in a sentence. Orbi reads your repository and drafts the Issue in a minute or two.
3. Hand it off. Orbi implements it with Pi in its own working copy and runs your tests.
4. A separate session reviews the change against the Issue and sends it back for repair when it falls short.
5. Orbi merges once CI passes on a head with the latest base. Require a review in branch protection and it waits for you.

[Start with Orbi Cloud: subscribe first, 14-day full refund →](/cloud/?ref=blog-copilot-cli)

## Related

- [Orbi compared with Claude Code](/compare/claude-code/)
- [Pi vs Codex on the same model: 4 coding tasks](/blog/pi-coding-agent-vs-codex/): the same test design against OpenAI's CLI
- [Orbi Cloud](/cloud/?ref=blog-copilot-cli)
