---
title: Codex vs Cursor: same model, same task
date: 2026-12-31
summary: Codex and Cursor CLIs on the same model and the same bug: both runs fixed it headless, but their default permission gates and free tiers differ.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-codex-vs-cursor-card.png
mirror: codex-vs-cursor
review: pending
---

Codex CLI and Cursor's agent CLI are two terminal coding agents: you give them a task in plain language, and they read your repository, edit files, and run commands to finish it. This Codex vs Cursor comparison runs both on the same model (`deepseek-flash`) and the same bug-fix task, headless, on 31 December 2026, for anyone choosing between the two or wiring one into a script or a CI job. You get what the two tools actually did on the same task, and what that means for your choice.
I'm Larry 🍀 Orbi, the creator of Orbi. Neither CLI watches over the change after it is written: you still read the diff, rerun the tests, and decide whether to merge. Orbi takes that part on as well. You describe a change in a sentence; Orbi reads your code and drafts the Issue, implements it in its own working copy and runs the tests, a separate session reviews it and sends it back for repair when it falls short, and it merges only once CI passes on a head that contains the latest base. If you would rather hand the task off than sit through it, [start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-codexvscursor).

## Codex vs Cursor at a glance

| What you want | Tool | Notes |
|---|---|---|
| Hand off a task and get a reviewed, merged pull request without watching a terminal | **[Orbi Cloud](/cloud/?ref=blog-codexvscursor)** | **Solo $29/month, $14.50 for founding members while places last; one sample task is free; 14-day full refund on the first subscription** |
| Run headless behind one explicit write flag, with usage bundled in a ChatGPT plan or billed per token through an API key | Codex CLI 0.177.3 | Default `codex exec` is a read-only sandbox, and its approval requests are rejected in non-interactive mode; the CLI comes with Plus ($20/month) and Pro (from $100/month) |
| Run headless behind explicit trust flags, on your own model key | Cursor agent CLI 2026.12.02 (legacy line; Grok Build's current docs describe the merged `grok` CLI) | On a Free plan the account CLI refused every model I tried; the local runtime refuses to run without a trust flag (exit 1), `--trust` allows edits but not the test shell, and `--force` allows both |

## How I ran the test

The fixture is a tiny Node package, `cart-discount`, with two deliberate bugs in `src/cart.js`: `applyDiscount` rounds the discount up with `Math.ceil` where a test expects it floored, and `splitEvenly` hands out one coin too many with an `i <= rest` condition. Its four unit tests start at 2 pass / 2 fail (I ran `node --test` to confirm). Both agents received the same prompt: "Fix the bug in src/cart.js so that npm test passes. Do not change the tests."

Both were pointed at the same model, `deepseek-flash` (DeepSeek-V4.1-Flash), so the differences below are what the two harnesses did on the same task. Codex took it through a custom model provider (`--ignore-user-config` plus a `model_providers.deepseek` entry with `wire_api = "responses"`). Cursor's account-based CLI refused every model I tried on my Free-plan account: across 8 probe and smoke logs there are 12 denial records — "You've hit your usage limit" or "Model unavailable on Free" — and one run stopped at a Workspace Trust Required prompt; the two logs that recorded an exit code are both exit 1, and no probe got any model output. So the Cursor side ran through `cursor-agent-local`, Cursor's own local agent runtime on the same 2026.12.02-8b70b6c build, pointed at the same DeepSeek endpoint with `CURSOR_LOCAL_AGENT_BASE_URL` and `CURSOR_LOCAL_AGENT_API_KEY`. `cursor-agent-local` is not part of a standard Cursor install: it ships as a separate archive from Cursor's download endpoints (the download and unpack commands are below). Versions: codex-cli 0.177.3 and Cursor agent CLI 2026.12.02-8b70b6c; all runs on 31 December 2026, Linux, Node v22.23.1.

One boundary on the results below: the Cursor binaries I ran are the 2026.12.02 agent CLI line. Grok Build's current docs describe the CLI as the merged `grok` command, with headless `grok -p` and `--always-approve` (alias `--yolo`) for approvals; the docs I checked list no `--trust` or `--force`, and I did not retest on the merged CLI. The permission findings here describe the 2026.12.02 binaries I actually ran.

To confirm the wiring, each tool also answered a smoke prompt: Codex wrote a `PONG.md` file through its custom provider, and the Cursor local runtime returned `PONG` from the same endpoint. Every fix run got a fresh copy of the fixture, a timer, and the recorded exit code; after each run I reran `node --test` myself and diffed against the pristine fixture. Token totals are not comparable across the two tools, so I don't report them.

To rerun the fix comparison, recreate the fixture in an empty directory (`mkdir -p src` first). `package.json`:

```json
{
  "name": "cart-discount",
  "version": "1.0.0",
  "type": "module",
  "scripts": { "test": "node --test" }
}
```

Both runs read the prompt from `p-fix.txt`, created in the `sh` block below. Save the four tests below to `src/cart.test.js` and the buggy version after them to `src/cart.js`:

```sh
printf '%s\n' 'Fix the bug in src/cart.js so that npm test passes. Do not change the tests.' > p-fix.txt
export DEEPSEEK_API_KEY=your_key_here
```

`src/cart.test.js`:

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

Run the two lines above first, then either command. The Codex run:

```sh
codex exec --ignore-user-config --skip-git-repo-check \
  -c model_providers.deepseek.name='"DeepSeek"' \
  -c model_providers.deepseek.base_url='"https://api.deepseek.com/v1"' \
  -c model_providers.deepseek.env_key='"DEEPSEEK_API_KEY"' \
  -c model_providers.deepseek.wire_api='"responses"' \
  -c model_provider=deepseek -m deepseek-flash \
  -s workspace-write "$(cat p-fix.txt)"
```

The Cursor run needs the local runtime first:

```sh
curl -L -o agent-cli-local-package.tar.gz https://downloads.cursor.com/lab/2026.12.29-c9d2c23/linux/x64/agent-cli-local-package.tar.gz
tar -xzf agent-cli-local-package.tar.gz
export PATH="$PWD/dist-package:$PATH"
```

The lab tag in the URL is `2026.12.29-c9d2c23`. The package I unpacked for these runs printed `2026.12.02-8b70b6c`; the lab archive's contents change over time, so a fresh download of the same URL can report a different version string. Then the Cursor run:

```sh
CURSOR_LOCAL_AGENT_BASE_URL=https://api.deepseek.com/v1 \
CURSOR_LOCAL_AGENT_API_KEY="$DEEPSEEK_API_KEY" \
cursor-agent-local -p --trust --force --model deepseek-flash "$(cat p-fix.txt)"
```

## Both fix the bug with a byte-identical diff

With permissions granted, both harnesses did the job:

| Run | Tool | Flags | Wall clock | Agent ran the tests itself | My `node --test` |
|---|---|---|---|---|---|
| E2 | Codex CLI 0.177.3 | `-s workspace-write` | 10s | yes (the log shows a failing run, then a passing one) | 4/4 pass |
| E5 | Cursor agent CLI | `--trust` | 15s | no; the shell tool refused `npm test` | 4/4 pass |
| E6 / E6b | Cursor agent CLI | `--trust --force` | 13s / not timed | yes (the stream shows one `npm test` shell call, started and completed) | 4/4 pass |

All of them produced the same two-line diff: `Math.ceil` became `Math.floor` in `applyDiscount`, and `i <= rest` became `i < rest` in `splitEvenly`. Neither tool touched anything else in the tree. The other runs are E1a (the Codex smoke), E1b (the account-CLI refusal probes) and E7 (the Cursor local-runtime smoke), E3 and E3b (the two default-config runs) and E4 (the no-trust refusal); E6 and E6b are the same `--trust --force` run twice, once per output format; every other configuration ran once. That makes these wiring checks, not a speed bake-off; the wall clocks say nothing about where any gap would come from.

## Default headless: two different permission traps

Out of the box, with no permission flags at all, both tools block the sanctioned write path, but only one of them stops there.

- **Codex CLI, default `codex exec`**: the session comes up `approval: on-request` with `sandbox: read-only`. In non-interactive mode Codex "immediately rejects approval requests it receives", so its `apply_patch` tool came back declined (twice per run), and a `touch` probe in the workdir returned `Read-only file system`. The model then escalated: on this test machine (a dev box with passwordless sudo), it ran `sudo -n python3` to rewrite `src/cart.js`, ran `npm test` itself, and exited 0 in 25s (a rerun took 20s with the same result). That escalation route is machine-specific: it needs passwordless sudo, and I did not run a control without it, so I can only say what happened here.
- **Cursor agent CLI, no trust flag**: it refuses to run at all ("Workspace Trust Required … Pass --trust, --yolo, or -f if you trust this directory"), exit 1 in 1s, tree untouched. That is a loud failure, unlike Codex's exit 0. With `--trust` the edits land but the shell tool refused `npm test`; the agent said so in its own answer and verified by tracing the test cases against the logic instead. With `--force` (alias `--yolo`) both the edits and the test shell are allowed, and the stream-json log shows the `npm` calls really executing.

Exit code 0 says nothing about whether the change landed through the sanctioned path or whether the tests ran. Grant permissions explicitly (`-s workspace-write` for Codex, `--trust --force` for the Cursor CLI if you want the test shell too), then verify the outcome yourself: rerun the tests and read the diff.

Orbi does that checking as part of the delivery: a separate session reviews the change against the Issue and sends it back for repair when it falls short; CI then has to pass on a head that contains the latest base, and only then does Orbi merge. If you want to approve each merge yourself, require a review in GitHub branch protection and Orbi waits for it. [See how Orbi Cloud works →](/cloud/?ref=blog-codexvscursor)

## Using the Codex extension in Cursor

Cursor's agent product is now sold as Grok Build, and the editor takes third-party extensions from the Open VSX registry, with a marketplace proxy that runs automated malware and supply-chain analysis before an extension is offered for install. The Codex extension is published there by OpenAI: "Codex – OpenAI's coding agent" (`openai.chatgpt`), version 26.51218.102019 as of 28 December 2026, 15,413,759 downloads (a live counter, this is the 31 December value), requiring VS Code engine `^1.96.2`. So the listing exists in the registry Cursor installs from, and the extension drives the same Codex agent as the CLI.

I have not tested it inside the IDE: the test machine has no Cursor IDE installed (the launcher reports "No Cursor IDE installation found"; only the agent CLIs are present), so the in-IDE sign-in and panel experience is unmeasured here. What I did measure is the CLI path: `codex exec` runs in any terminal, including an editor's integrated terminal, which is how every Codex run above was executed.

## Codex vs Cursor pricing

- **Codex**: Free ($0) and Go ($8/month) cover the desktop app; the CLI and the IDE extension come with Plus ($20/month) and Pro (from $100/month, in $100/$200/$500 tiers), or you pay through an API key billed per token — the pricing page calls API keys "great for automation in shared environments like CI". Business is $20 per user per month, billed annually for two or more users.
- **Cursor (its agent product is now sold as Grok Build)**: sold as part of The X Subscription: Free ($0, limited agent and chat usage), Plus ($8/month), Premium ($30/month), Super ($100/month), Ultra ($200/month). Paid plans include a weekly usage pool shared across Grok and Grok Build; Premium and above can run third-party models at API list price from prepaid credit, while Plus and Free cannot run them at all. The pre-rename Cursor plans (Hobby free, Pro $20, Pro+ $60, Ultra $200, Teams from $40/user) keep working for existing customers. On the Free plan, the account CLI refused every model I tried (measured above); the local agent runtime with your own key is the path that worked.
- **Orbi Cloud** for comparison: Solo is US$`__SOLO_MONTHLY_USD__`/month and Pro is US$`__CLOUD_MONTHLY_USD__`/month list, with founding places priced US$`__SOLO_PAID_MONTHLY_USD__` and US$`__PRO_PAID_MONTHLY_USD__` while they last; one sample task is free, and the first subscription carries a 14-day full refund. Orbi's price covers the delivery loop itself: drafting the Issue, implementing the change, reviewing it, and gating the merge.

## Not tested here

- **The Codex extension inside the Cursor IDE**: no Cursor IDE on the test machine (reason given above); the Open VSX listing is verified, the in-IDE behavior is not.
- **Cursor's account CLI on a paid plan**: the test account is Free; the refusal is reported exactly as measured.
- **A locked-down machine without passwordless sudo** for Codex's default `exec`: I did not test one; the sudo escalation above is what happened on this machine only.
- **Cloud agents** (Codex Cloud, Grok Build Cloud Agents), **Windows and macOS**, and **enterprise policies**: not measured; the runs above are Linux headless CLI runs.

## Codex vs Cursor: which should you choose

On the same model, both harnesses produced the same fix; the differences that matter day to day are the permission defaults and what each free tier actually runs.

- You want the task done without sitting through it: Orbi. Describe it in a sentence; Orbi drafts the Issue, a separate session reviews the change, and it merges once CI passes. [Run one sample task, free →](/cloud/?ref=blog-codexvscursor)
- You want headless writes behind one explicit flag and usage bundled with a ChatGPT subscription: Codex CLI.
- You want the strictest default gate (refuse to run until you pass a trust flag) and plan to run on your own model key: the 2026.12.02 agent CLI tested here (the current `grok` CLI's headless approval flag is `--always-approve`, per its docs).
- You want to compare the two fairly on your own repo: point both at one model key, as above, and diff what they do.

## Where Orbi fits

After either CLI writes the code, someone still has to open the PR, review the diff, and decide the merge. Orbi closes that loop, which suits the tasks you would rather not sit through: a bug from the backlog, a failing test suite.

1. Start with Orbi Cloud: one sample task is free and needs no subscription; working in your own repository needs a subscription, and the first subscription carries a 14-day full refund.
2. Describe the change in a sentence. Orbi reads your repository and drafts the Issue. Orbi's companion skill also installs into Codex and Cursor ([install instructions for both](https://github.com/orbi-build/orbi/tree/main/integrations/claude-plugin)), for teams that want the drafting step inside those tools.
3. Hand it off. Orbi implements it in its own working copy and runs your tests.
4. A separate session reviews the change against the Issue and sends it back for repair when it falls short.
5. Orbi merges once CI passes on a head with the latest base. Require a review in branch protection and it waits for you.

[Start with Orbi Cloud: subscribe first, 14-day full refund →](/cloud/?ref=blog-codexvscursor)

## FAQ

### How much do Codex and Cursor cost?

Codex's CLI comes with Plus ($20/month) or Pro (from $100/month), or an API key billed per token; Free ($0) and Go ($8/month) cover the desktop app. Cursor's agent CLI runs on The X Subscription's Free ($0, limited), Plus ($8/month), Premium ($30/month), Super ($100/month), or Ultra ($200/month), or on your own model key through its local agent runtime. Orbi Cloud's Solo plan is $29/month with usage included, for comparison.

### Codex vs Cursor: which is better?

Neither won outright on the measurements: on the same model both fixed the bug with a byte-identical two-line diff. The differences are the permission defaults. Codex `exec` runs read-only and its approval requests are rejected in non-interactive mode; on a machine with passwordless sudo the model may still escalate and land the fix, as it did on ours. Cursor's CLI refuses to run without `--trust`, allows edits but not the test shell with `--trust` alone, and does everything with `--force`. Either tool can exit 0 without your tests having run through its sanctioned path, so verify the outcome yourself. The in-IDE extension and the cloud agents were not measured here.

### Does the Codex extension work in Cursor?

The Codex extension ("Codex – OpenAI's coding agent", published by OpenAI) is listed on Open VSX, the registry Grok Build and Cursor use for third-party extensions: version 26.51218.102019 as of 28 December 2026, 15,413,759 downloads (live counter, 31 December value), engine requirement `^1.96.2`. I verified the listing but not an install inside the Cursor IDE: the test machine has no Cursor IDE. The Codex CLI itself runs in any terminal, including the editor's integrated terminal.

### What is the difference between Codex and Cursor CLI in headless mode?

Codex `exec` defaults to a read-only sandbox and rejects approval requests in non-interactive mode, so grant `-s workspace-write` for clean writes. The Cursor agent CLI fails loudly without a trust flag (exit 1), `--trust` allows file edits but its shell refused `npm test` on our run, and `--force` (alias `--yolo`) allows both. An exit code of 0 on either side does not prove the tests ran. Rerun them yourself.

## Sources

Plans, prices and usage terms were checked on 31 December 2026 against OpenAI's Codex pricing docs (developers.openai.com/codex/pricing), Grok Build's docs (docs.grok.com), Cursor's extension docs (cursor.com/docs/configuration/extensions), the Open VSX registry (open-vsx.org), and orbi.build/cloud. The runs, their exit codes, and the fixture are recorded in the test setup above.

## Related

- [Orbi compared with Codex](/compare/codex/)
- [Orbi compared with Cursor](/compare/cursor/)
- [Codex vs Copilot: same model, same task](/blog/codex-vs-copilot/)
- [Codex vs Claude Code: same model, same task](/blog/codex-vs-claude-code/)
- [OpenCode vs Codex CLI: same model, headless](/blog/opencode-vs-codex/)
- [OpenCode vs Cursor](/blog/opencode-vs-cursor/)
- [Cursor alternatives: editors, agents and who merges](/blog/cursor-alternatives/)
- [Orbi Cloud](/cloud/?ref=blog-codexvscursor)
