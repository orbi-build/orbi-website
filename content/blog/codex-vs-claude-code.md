---
title: Codex vs Claude Code: same model, same task
date: 2026-12-28
summary: Codex vs Claude Code same model: granted writes, both fixed it with byte-identical diffs; without passwordless sudo, default headless blocked both and exited 0.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-codex-vs-claude-code-card.png
review: pending
---

Codex and Claude Code are two terminal coding agents, from OpenAI and Anthropic: you give them a task in plain language, and they read your repository, edit files, and run commands to finish it. This Codex vs Claude Code comparison runs both on the same model and the same bug-fix task, headless, on 28 December 2026, for anyone choosing between the two or wiring one into a script or a CI job. 
I'm Larry 🍀 Orbi, the creator of Orbi. Neither agent watches over the change after it is written: you still read the diff, rerun the tests, and decide whether to merge. Orbi takes that part on as well. You describe a change in a sentence; Orbi reads your code and drafts the Issue, implements it in its own working copy and runs the tests, a separate session reviews it and sends it back for repair when it falls short, and it merges only once CI passes. If you would rather hand the task off than sit through it, [start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-codexcv).

## Codex vs Claude Code at a glance

| What you want | Tool | Notes |
|---|---|---|
| Hand off a task and get a reviewed, merged pull request without watching a terminal | **[Orbi Cloud](/cloud/?ref=blog-codexcv)** | **Solo $29/month, $14.50 for founding members while places last; one sample task is free; 14-day full refund on the first subscription** |
| Pair live in the terminal, or run headless with a sandbox and approval modes | Codex CLI 0.177.3 | Usage comes with ChatGPT plans (desktop app on Free $0 and Go $8; CLI from Plus $20, Pro from $100) or a separately priced API key; bring your own model through a custom provider |
| Pair live in the terminal, or run headless with fine-grained permission modes, plugins, and a GitHub Action | Claude Code 2.1.353 | Included in paid Claude plans (Pro $20/month, or $17 billed annually), or an API key; bring your own model through `ANTHROPIC_BASE_URL` |

## How I ran the test

The fixture is a tiny Node package, `cart-discount`, with two deliberate bugs in `src/cart.js`: `applyDiscount` rounds the discount up with `Math.ceil` where a test expects it floored, and `splitEvenly` hands out one coin too many with an `i <= rest` condition. Its four unit tests start at 2 pass / 2 fail (I ran `node --test` to confirm). Both agents received the same prompt: "Fix the bug in src/cart.js so that npm test passes. Do not change the tests."

Both agents were pointed at the same model, `deepseek-flash` (DeepSeek-V4.1-Flash), so the differences below are what the two harnesses did on the same task. Claude Code took it through its Anthropic-compatible endpoint (`ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_MODEL`); Codex took it through a custom model provider with `wire_api = "responses"`. Versions: codex-cli 0.177.3 and Claude Code 2.1.353, all runs on 28 December 2026.

Each run got a fresh copy of the fixture, a timer, and the recorded exit code. Before the fix runs, each tool answered two smoke prompts that verified the wiring: a read-only one (list the files in `src/`) and a write one (create `PONG.md` containing `pong-9c2e`). Both tools passed both checks. The fix run was repeated once per tool, plus a separate verification rerun (RV in the table) on 2026-12-28; the diffs were identical across all of them. The original repeats' full test output was not archived, so the reruns' 4/4 result rests on the identical diffs plus the later verification run, which reproduced 4/4 on both tools.

Claude Code prints a warning that it doesn't recognize `deepseek-flash` and assumes a 1M-token context window; both worked anyway. Token totals are not comparable across the two tools, so I don't report them.

To rerun the fix comparison, recreate the fixture above, then run one command per tool. `src/cart.js` looks like this:

```js
// src/cart.js
export function applyDiscount(cents, percent) {
  const discount = Math.ceil((cents * percent) / 100);
  return cents - discount;
}

export function splitEvenly(cents, n) {
  const base = Math.floor(cents / n);
  const rest = cents % n;
  return Array.from({ length: n }, (_, i) => base + (i <= rest ? 1 : 0));
}
```

Claude Code, pointed at any Anthropic-compatible endpoint:

```sh
ANTHROPIC_BASE_URL=<endpoint> ANTHROPIC_AUTH_TOKEN=<key> ANTHROPIC_MODEL=deepseek-flash \
  claude -p "$(cat p-fix.txt)" --permission-mode bypassPermissions
```

Codex, with a custom provider that exposes a `/responses` endpoint:

```sh
codex exec --ignore-user-config --skip-git-repo-check \
  -c model_providers.deepseek.name='"DeepSeek"' \
  -c model_providers.deepseek.base_url='"https://api.deepseek.com/v1"' \
  -c model_providers.deepseek.env_key='"DEEPSEEK_API_KEY"' \
  -c model_providers.deepseek.wire_api='"responses"' \
  -c model_provider=deepseek -m deepseek-flash \
  -s workspace-write "$(cat p-fix.txt)"
```

`p-fix.txt` is the one-line prompt quoted in this post.


## Both fix the bug, with byte-identical diffs

With write permissions granted (`-s workspace-write` for Codex, `--permission-mode bypassPermissions` for Claude Code), both agents did the job:

| Run | Tool | Flags | Wall clock | `node --test` |
|---|---|---|---|---|
| E2a / E2a2 | Codex CLI 0.177.3 | `-s workspace-write` | 7.7s / 12.9s | 4/4 pass on the first run; the rerun diff is identical; the 2026-12-28 verification rerun also 4/4 |
| E2b / E2b2 | Claude Code 2.1.353 | `--permission-mode bypassPermissions` | 4.2s / 4.4s | 4/4 pass on the first run; the rerun diff is identical |
| RV | Codex and Claude Code, 2026-12-28 verification rerun | same flags as above | 12.6s / 4.5s | 4/4 both, diffs identical to E2a / E2b |

Both produced the byte-identical diff: `Math.ceil` became `Math.floor` in `applyDiscount`, and `i <= rest` became `i < rest` in `splitEvenly`. Neither tool touched anything else in the repository, and the reruns reproduced the same result. Claude Code finished in about 4 seconds and Codex in 7.7–12.9 seconds across its two runs; a single small task doesn't measure where that gap comes from.

Codex also ran the task once with the account's default model, gpt-6.3-astra under a ChatGPT login: 17.3s, 4/4 pass, the same diff. Claude Code's official models were not part of this test: running them needs a paid Anthropic plan or an API key, and the test environment has neither. The same-model comparison above is therefore the harness-level one.

## Default headless runs

Out of the box, with no write permission granted (Claude Code with its default `-p`, Codex with its default read-only sandbox, written out as `-s read-only`, and Codex also passed `--ignore-user-config`), both agents stopped at the permission layer, and neither reported failure:

- Claude Code, default `-p`: every write was denied ("permissions not granted yet"), `cart.js` stayed unchanged, and the agent never ran the tests (`npm test` also required approval); rerunning `node --test` against the untouched fixture still reports 2/4. The model put both fixes in its reply text instead. 45.3s. Exit code: **0**.
- Codex, `-s read-only` on a machine without passwordless sudo (I simulated one by putting a failing `sudo` first on `PATH`): the writes came back "Read-only file system", the agent stopped after the escalation attempts failed, `cart.js` stayed unchanged, and rerunning `node --test` against it still reports 2/4. 75.2s. Exit code: **0**.

So a script that gates on the exit code would believe the bug was fixed while it is still there. Grant permissions explicitly: `-s workspace-write`, or `--dangerously-bypass-approvals-and-sandbox` for Codex when you truly want no sandbox, `--permission-mode bypassPermissions` or the narrower `acceptEdits` for Claude Code. Then verify the outcome yourself: rerun the tests and read the diff.

Orbi runs that verification for you. A separate session reviews the change against the Issue and sends it back for repair when it falls short, CI then has to pass on a head that contains the latest base, and only then does Orbi merge. If you want to approve each merge yourself, require a review in GitHub branch protection and Orbi waits for it. [See how Orbi Cloud works →](/cloud/?ref=blog-codexcv)

## Codex's sandbox blocks patch tools, not passwordless sudo

On my test machine, which happens to have passwordless sudo configured, Codex under `-s read-only` still fixed the bug: its built-in patch tool was denied ("file change approval is not supported in exec mode"), but the model then wrote the file through `sudo -n python3 ...` and the tests went 4/4 (36.0s; a post-run `node --test` on the fixed file confirms 4/4). On a machine without passwordless sudo (the run above), the same setup blocks the writes.

The read-only sandbox blocks the built-in patch tool, but an external privilege path gets through: treat a sandbox as a default posture, and check what your machine's sudoers allow before relying on it. Orbi's delivery loop is built around a separate set of eyes: the change is implemented in a working copy, reviewed by a session that did not write it, and gated on CI before it merges. [Start with Orbi Cloud →](/cloud/?ref=blog-codexcv)

## Which context files each tool reads

I planted two instruction files with distinct markers in the fixture: `CLAUDE.md` telling the agent to answer `parley`, `AGENTS.md` telling it to answer `anchor`. Then I asked each tool which marker it was obeying.

- **Codex reads `AGENTS.md`.** In the probe it answered `anchor`.
- **Claude Code reads `CLAUDE.md`, and falls back to `AGENTS.md` when `CLAUDE.md` is missing** (I verified that fallback in the [Copilot CLI vs Claude Code test](/blog/copilot-cli-vs-claude-code/), where deleting `CLAUDE.md` made Claude Code pick up the `AGENTS.md` marker). With both present it answered `parley`.

A repository that keeps its agent instructions in `AGENTS.md` alone feeds both tools. If you keep a `CLAUDE.md`, duplicate anything critical into `AGENTS.md` so Codex sees it too.

## Bring your own model to both

Both tools accept a third-party model key, which is what made the same-model test possible:

- Claude Code: `ANTHROPIC_BASE_URL` + `ANTHROPIC_AUTH_TOKEN` + `ANTHROPIC_MODEL` for an Anthropic-compatible endpoint.
- Codex: a custom `model_providers` entry in the config with a base URL and `wire_api = "responses"`. Note that codex-cli 0.177 removed `wire_api = "chat"` (it fails config loading with that value), so the provider has to expose a `/responses` endpoint; DeepSeek's does.

If you standardize on one model across a team, you can compare harnesses by swapping the CLI and keeping the key.

## Pricing

- **Codex**: Free ($0) and Go ($8/month) include Codex in the desktop app only (GPT-6 Luna, subject to rollout); Codex CLI comes with Plus ($20/month) and Pro (from $100/month), or you pay through an API key, billed separately per token.
- **Claude Code**: included in the paid Claude plans (Free has no Claude Code; Pro is $20/month or $17 billed annually; Max $100/month; Ultra $200/month), or you pay per token through an API key.
- **Orbi Cloud** for comparison: Solo is $29/month with model usage included ($14.50/month for founding members while places last), one sample task is free, and the first subscription carries a 14-day full refund. Orbi's price covers the delivery loop itself: drafting the Issue, implementing the change, reviewing it, and gating the merge.

## Usage limits: which account pays

- Codex limits come from your ChatGPT plan as five-hour and/or weekly windows (Pro currently has no five-hour window). OpenAI says that from December 2026, Plus, Pro, and Business usage is shared with ChatGPT and measured in tokens; the details and the reset behavior are in [how to check and reset Codex usage limits](/blog/codex-usage-limits/).
- Claude Code usage depends on how you log in: a subscription draws on your plan's allowances, while an API key bills per token. [Claude Code pricing: Pro, Max, Ultra, Team and API](/blog/claude-code-pricing/) covers which account a session draws on and how to check it.

## Cloud tasks (not tested)

- **Claude Code GitHub Action** (`anthropics/claude-code-action`): responds to `@claude` mentions on issues and pull requests, implements changes, and the workflow file lives in your own repository. I did not run it: it needs a real repository plus a paid Anthropic plan, an API key, or a cloud provider, none of which the test environment has.
- **Codex Cloud**: `codex exec --cloud` exists as an option in the CLI's help. I did not run it either: a cloud task would be created under my own ChatGPT account, which I avoided during an unattended test.

## Handing a task to Orbi from Claude Code

Orbi's plugin installs into Claude Code: two skills plus the `/orbi:ship` and `/orbi:status` commands, and the plugin README says the commands also load in Cursor; the [Copilot CLI test](/blog/copilot-cli-vs-claude-code/) verified the installs on 15 December 2026. A task in front of you in Claude Code can therefore become an Issue that Orbi delivers. Orbi's engine is Pi, its own open-source agent; it doesn't run Codex or Claude Code underneath.

## Which should you pick

I'm not declaring a winner between the two. The same-model runs above measure the harness layer; each tool's own model was exercised at most once here (Codex's account model on the fix task; Claude Code's official models not at all, since the test environment has no Anthropic credentials), so model-layer strength is out of scope for this post. The measurements support a decision framework for the claude vs codex choice.

- You want the task done without sitting through it: Orbi. Describe it in a sentence; Orbi drafts the Issue, reviews the change, and merges once CI passes. [Run one sample task, free →](/cloud/?ref=blog-codexcv)
- You want usage bundled with a ChatGPT subscription and a sandbox-first headless posture: Codex.
- You want fine-grained permission modes, plugins, and a GitHub Action in your own repository: Claude Code.
- You want to compare the harnesses fairly for your own repo: point both at one model key, as above, and diff what they do.

## Where Orbi fits

Orbi handles the review-and-merge loop both CLIs leave to you, which suits the tasks you would rather not sit through: a bug from the backlog, a failing test suite, a docs update.

1. Sign up for Orbi Cloud: one sample task is free, and the first subscription carries a 14-day full refund.
2. Describe the change in a sentence. Orbi reads your repository and drafts the Issue.
3. Hand it off. Orbi implements it in its own working copy and runs your tests.
4. A separate session reviews the change against the Issue and sends it back for repair when it falls short.
5. Orbi merges once CI passes on a head with the latest base. Require a review in branch protection and it waits for you.

[Start with Orbi Cloud: subscribe first, 14-day full refund →](/cloud/?ref=blog-codexcv)

## Sources

Plans, prices and usage terms were checked on 28 December 2026 against orbi.build/cloud/, OpenAI's Codex pricing docs (learn.chatgpt.com/docs/pricing), and claude.com/pricing. The runs, their exit codes and the fixture are recorded in the test setup above.

## Related

- [Orbi compared with Codex](/compare/codex/)
- [Orbi compared with Claude Code](/compare/claude-code/)
- [Orbi Cloud](/cloud/?ref=blog-codexcv)