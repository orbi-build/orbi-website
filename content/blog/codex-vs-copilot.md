---
title: Codex vs Copilot: same model, same task
date: 2026-12-29
summary: Codex vs Copilot on the same model: both fixed the same bug with identical diffs; out of the box, Copilot's headless mode denied every write yet exited 0.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-codex-vs-copilot-card.png
review: pending
---

Codex CLI and GitHub Copilot CLI are two terminal coding agents, from OpenAI and GitHub: you give them a task in plain language, and they read your repository, edit files, and run commands to finish it. This Codex vs Copilot comparison runs both on the same model and the same bug-fix task, headless, on 29 December 2026, for anyone choosing between the two or wiring one into a script or a CI job. You get a decision table, the measured headless results (including a permission trap where one tool silently does nothing), the context-file rules, current pricing, and the flags that change each behavior.
I'm Larry 🍀 Orbi, the creator of Orbi. Neither CLI watches over the change after it is written: you still read the diff, rerun the tests, and decide whether to merge. Orbi takes that part on as well. You describe a change in a sentence; Orbi reads your code and drafts the Issue, implements it in its own working copy and runs the tests, a separate session reviews it and sends it back for repair when it falls short, and it merges only once CI passes on a head that contains the latest base. If you would rather hand the task off than sit through it, [start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-codexcop).

## Codex vs Copilot at a glance

| What you want | Tool | Notes |
|---|---|---|
| Hand off a task and get a reviewed, merged pull request without watching a terminal | **[Orbi Cloud](/cloud/?ref=blog-codexcop)** | **Solo $29/month, $14.50 for founding members while places last; one sample task is free; 14-day full refund on the first subscription** |
| Pair live in the terminal, or run headless with an explicit write grant; the default headless sandbox is read-only | Codex CLI 0.177.3 | The CLI comes with ChatGPT Plus ($20) and Pro (from $100); Free and Go cover the desktop app; or pay through a separately priced API key; bring your own model through a custom provider |
| Pair live in the terminal, or run headless with explicit permission flags | GitHub Copilot CLI 1.0.129 | Free plan ($0) includes CLI usage with monthly limits; Pro $10, Pro+ $39, Max $100 per month; bring your own model through `COPILOT_PROVIDER_*` variables |

## How I ran the test

The fixture is a tiny Node package, `cart-discount`, with two deliberate bugs in `src/cart.js`: `applyDiscount` rounds the discount up with `Math.ceil` where a test expects it floored, and `splitEvenly` hands out one coin too many with an `i <= rest` condition. Its four unit tests start at 2 pass / 2 fail (I ran `node --test` to confirm). Both agents received the same prompt: "Fix the bug in src/cart.js so that npm test passes. Do not change the tests."

Both agents were pointed at the same model, `deepseek-flash`, so the differences below are what the two harnesses did on the same task. Codex took it through a custom model provider (`--ignore-user-config` plus a `model_providers.deepseek` entry with `wire_api = "responses"`); Copilot CLI took it through its bring-your-own-model variables (`COPILOT_PROVIDER_BASE_URL`, `COPILOT_PROVIDER_TYPE=openai`, `COPILOT_PROVIDER_API_KEY`, `COPILOT_PROVIDER_WIRE_API=completions`, `COPILOT_MODEL`). Versions: codex-cli 0.177.3 and GitHub Copilot CLI 1.0.129, all runs on 29 December 2026.

Each run got a fresh copy of the fixture, a timer, and the recorded exit code. Before the fix runs, each tool answered two smoke prompts that verified the wiring: a read-only one (list the files in `src/`) and a write one (create `PONG.md` containing `pong-9c2e`). Both tools passed both checks. The fix run was repeated once per tool; the diffs and test results were identical across repeats. Token totals are not comparable across the two tools, so I don't report them.

To rerun the fix comparison, recreate the fixture: `package.json` with `{ "scripts": { "test": "node --test" } }` and `"type": "module"`, the four tests below, and the buggy `src/cart.js` quoted here. `src/cart.test.js`:

```js
import test from 'node:test';
import assert from 'node:assert';
import { applyDiscount, splitEvenly } from './cart.js';

test('applyDiscount halves 1999 to 1000 (floor, integer cents)', () => {
  assert.strictEqual(applyDiscount(1999, 50), 1000);
});

test('applyDiscount 0% keeps the price', () => {
  assert.strictEqual(applyDiscount(2500, 0), 2500);
});

test('applyDiscount 100% is free', () => {
  assert.strictEqual(applyDiscount(2500, 100), 0);
});

test('splitEvenly 10 into 3 gives [4,3,3]', () => {
  assert.deepStrictEqual(splitEvenly(10, 3), [4, 3, 3]);
});
```

And the buggy `src/cart.js`:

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

Copilot CLI, with its bring-your-own-model variables:

```sh
COPILOT_PROVIDER_BASE_URL=https://api.deepseek.com/v1 \
COPILOT_PROVIDER_TYPE=openai \
COPILOT_PROVIDER_API_KEY=<key> \
COPILOT_PROVIDER_WIRE_API=completions \
COPILOT_MODEL=deepseek-flash \
  copilot -p "$(cat p-fix.txt)" --allow-all --silent
```

`p-fix.txt` is the one-line prompt quoted in this post.

## Both fix the bug, with byte-identical diffs

With write permissions granted (`-s workspace-write` for Codex, `--allow-all` for Copilot CLI), both agents did the job:

| Run | Tool | Flags | Wall clock | `node --test` |
|---|---|---|---|---|
| E2a / E2a2 | Codex CLI 0.177.3 | `-s workspace-write` | 9.2s / 12.2s | 4/4 pass on the first run; the rerun diff is identical |
| E2b / E2b2 | GitHub Copilot CLI 1.0.129 | `--allow-all` | 9.6s / 7.8s | 4/4 pass on the first run; the rerun diff is identical |

Both produced the byte-identical diff: `Math.ceil` became `Math.floor` in `applyDiscount`, and `i <= rest` became `i < rest` in `splitEvenly`. Neither tool touched anything else in the repository, and the reruns reproduced the same result on both sides. On the first run the two harnesses were within half a second of each other (9.2s vs 9.6s); the reruns varied more (12.2s vs 7.8s). A single small task doesn't measure where any gap comes from.

## Default headless runs: both block the write path, and both exit 0

Out of the box, with no permission flags at all, neither tool writes through its sanctioned path:

- **Codex CLI**: `codex exec` without a `-s` flag runs a read-only sandbox and asks for approval on changes; in non-interactive mode approval requests are rejected immediately, and `apply_patch` came back declined. On this test machine, a dev box with passwordless sudo, the model then tried `sudo -n sed -i`, which landed, and the tests went 4/4 in 19.0s. I also reran with sudo masked (a fake sudo script on PATH that exits 1): `apply_patch` was declined seven times there, but the fix still landed — the model spawns commands through a login shell that resets PATH to the real sudo (142.7s). That escalation route is machine-specific; I would not rely on it, and a locked-down box would stop it.
- **GitHub Copilot CLI, default `-p`**: every write was denied — the model's report gives the reason as "Permission denied because no interactive user response was available": non-interactive mode cannot pop up an approval prompt. `cart.js` stayed unchanged (a direct rerun of the tests still reported 2/4), and the model put both fixes in its reply text instead. 16.4s. Exit code: **0**, the same as Codex's escalation run.

That is the trap in this comparison: exit code 0 says nothing about whether the change landed. Copilot's headless mode can decline to do any work at all and still exit 0; Codex's headless mode may or may not get the fix through, depending on the machine's escalation rules. Grant permissions explicitly (`-s workspace-write` for Codex, `--allow-all` for Copilot CLI, or a narrower set), then verify the outcome yourself: rerun the tests and read the diff.

Orbi runs that verification for you. A separate session reviews the change against the Issue and sends it back for repair when it falls short, CI then has to pass on a head that contains the latest base, and only then does Orbi merge. If you want to approve each merge yourself, require a review in GitHub branch protection and Orbi waits for it. [See how Orbi Cloud works →](/cloud/?ref=blog-codexcop)

## Which context files each tool reads

I planted two instruction files with distinct markers in the fixture: `CLAUDE.md` telling the agent to answer `parley`, `AGENTS.md` telling it to answer `anchor`. Then I asked each tool which marker it was obeying.

- **Codex reads `AGENTS.md`.** In the probe it answered `anchor`.
- **Copilot CLI reads both.** `copilot instruction list` shows `AGENTS.md` and `CLAUDE.md` as its instruction sources; in the probe it answered `parley`, following `CLAUDE.md` where the two files disagreed.

`AGENTS.md` alone is read by both tools. If you also keep a `CLAUDE.md`, Copilot CLI may follow that file over `AGENTS.md` when they conflict, so duplicate anything critical into both, or keep one instruction source.

## Each tool's account default model

Each tool also ran the fix once with the model its own account defaults to, no custom provider involved:

| Run | Tool | Account default model | Wall clock | Result |
|---|---|---|---|---|
| E5a | Codex CLI (`codex exec -s workspace-write`, ChatGPT login) | gpt-6.3-astra | 18.5s | 4/4 pass, diff identical to the same-model run |
| E5b | Copilot CLI (`copilot -p "$(cat p-fix.txt)" --allow-all --silent`, GitHub login) | mai-code-2-flash | 33.1s | 4/4 pass, diff identical to the same-model run |

Both accounts' default models fixed the bug and produced the same diff as the `deepseek-flash` runs. Each default model was exercised once on this task, so this is a wiring check, not a model bake-off.

## Codex vs Copilot pricing

Plans and prices were checked on 29 December 2026 against each vendor's pricing page and orbi.build/cloud/:

- **Codex**: the desktop app is included with Free ($0) and Go ($8/month); the CLI comes with Plus ($20/month) and Pro (from $100/month, in $100/$200/$500 tiers), or you pay through an API key, billed per token. Pro plans currently have no five-hour limit.
- **Copilot**: Free ($0) supports CLI and agent mode with limited monthly chat and agent usage, and includes 2,000 code completions a month; Pro is $10/month, Pro+ $39/month, Max $100/month, and agent-style usage consumes GitHub AI Credits (1 credit = $0.01; Pro carries $15 in monthly credits, Pro+ $70, Max $200). Pro also includes access to third-party agents such as Claude Code and Codex. Bring your own model key and you pay your provider directly instead.
- **Orbi Cloud** for comparison: Solo is US$`__SOLO_MONTHLY_USD__`/month and Pro is US$`__CLOUD_MONTHLY_USD__`/month list, with founding places priced US$`__SOLO_PAID_MONTHLY_USD__` and US$`__PRO_PAID_MONTHLY_USD__` while they last; one sample task is free, and the first subscription carries a 14-day full refund. Self-hosting Orbi under AGPL-3.0 costs $0. Orbi's price covers the delivery loop itself: drafting the Issue, implementing the change, reviewing it, and gating the merge.

## Not tested here

- **Cloud agents**: Codex Cloud tasks and the Copilot cloud coding agent were not run; this post covers the local CLIs in headless mode only.
- **IDE integration**: VS Code extensions and other in-IDE surfaces were not tested; CLI only.
- **Quota exhaustion**: what either tool does when its plan's usage runs out was not tested.
- **Windows and macOS**: all runs were on Linux.
- **Enterprise policies**: Copilot enterprise and organization policies that can restrict models were not tested; the account used was personal.

## Codex vs Copilot: which should you choose

On the same model, both harnesses produced the same fix; the differences that matter day to day are the defaults around it.

- You want the task done without sitting through it: Orbi. Describe it in a sentence; Orbi drafts the Issue, reviews the change, and merges once CI passes. [Run one sample task, free →](/cloud/?ref=blog-codexcop)
- You want to grant headless writes once (`-s workspace-write`) and have usage bundled with a ChatGPT subscription: Codex CLI.
- You live in GitHub's ecosystem, want credits-based plans, and are comfortable granting permissions explicitly: Copilot CLI.
- You want to compare the two fairly on your own repo: point both at one model key, as above, and diff what they do.

## Where Orbi fits

Orbi handles the review-and-merge loop both CLIs leave to you, which suits the tasks you would rather not sit through: a bug from the backlog, a failing test suite, a docs update.

1. Sign up for Orbi Cloud: one sample task is free, and the first subscription carries a 14-day full refund.
2. Describe the change in a sentence. Orbi reads your repository and drafts the Issue.
3. Hand it off. Orbi implements it in its own working copy and runs your tests.
4. A separate session reviews the change against the Issue and sends it back for repair when it falls short.
5. Orbi merges once CI passes on a head with the latest base. Require a review in branch protection and it waits for you.

[Start with Orbi Cloud: subscribe first, 14-day full refund →](/cloud/?ref=blog-codexcop)

## FAQ

### How much do Codex and Copilot cost?

The Codex desktop app comes with Free $0 and Go $8; the CLI needs Plus $20 or Pro from $100 per month, or an API key billed per token. Copilot runs on Free $0 with limited usage, Pro $10, Pro+ $39, or Max $100 per month, with agent usage consuming AI Credits, or a model key you pay directly. Orbi Cloud's Solo plan is $29/month with usage included, for comparison.

### Codex vs Copilot: which is better?

Neither won outright on the measurements: on the same model both fixed the bug with byte-identical diffs, and both accounts' default models did the same. The real differences are the defaults: both headless modes block the write path without an explicit grant, and both exit 0. Context files and pricing structure differ too. Cloud agents and IDE integration were not tested, so they are out of scope for a verdict here.

### Does Codex or Copilot work in VS Code?

Yes for both, although this post tested the CLIs only. Copilot started as a VS Code extension and GitHub lists it under editors and IDEs on the plans page; Codex ships an IDE extension next to the CLI; its pricing page lists "the web, the CLI, the IDE extension, and iOS". I have not tested either IDE surface here.

### What is the difference between Codex and Copilot CLI in headless mode?

Neither tool's own permission layer writes without an explicit grant: Codex `exec` runs a read-only sandbox and its approval requests are rejected in non-interactive mode, while Copilot `-p` denies every write because no interactive approval is available. On a machine with passwordless sudo, Codex's model may still escalate and land the fix (as it did on ours); Copilot `-p` left the tree untouched and exited 0 (16.4s). Grant permissions explicitly, then verify the outcome yourself.

## Sources

Plans, prices and usage terms were checked on 29 December 2026 against orbi.build/cloud/, OpenAI's Codex pricing docs (learn.chatgpt.com/docs/pricing), and GitHub's Copilot plans page (github.com/features/copilot/plans). The runs, their exit codes, and the fixture are recorded in the test setup above.

## Related

- [Orbi compared with Codex](/compare/codex/)
- [Orbi compared with the GitHub Copilot coding agent](/compare/github-copilot-coding-agent/)
- [Copilot CLI vs Claude Code: same model, same task](/blog/copilot-cli-vs-claude-code/)
- [Codex vs Claude Code: same model, same task](/blog/codex-vs-claude-code/)
- [Codex YOLO mode: what runs without approval](/blog/codex-yolo-mode/)
- [Orbi Cloud](/cloud/?ref=blog-codexcop)