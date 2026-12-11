---
title: Antigravity vs Cursor: modes, sandboxes, CI runs
date: 2026-12-11
summary: Antigravity vs Cursor for scripts and CI: 9 headless agy runs show which modes fix code, which report SUCCESS doing nothing, and what Cursor's docs say.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-antigravity-vs-cursor-card.png
mirror: antigravity-vs-cursor
review: pending
---

[Google Antigravity](https://antigravity.google/docs/cli/headless) is Google's agent-first coding product, with a desktop app and a terminal CLI called `agy`; Cursor is the AI code editor that [became Grok Build](https://forum.cursor.com/t/cursor-is-now-grok-build/179623) on 30 November 2026, and that announcement says command-line automations "keep working as written", so the terminal CLI `cursor-agent` is still there. For Antigravity vs Cursor in a script or CI job, the question is how each one gets stuck when nobody is there to approve. Below are nine headless `agy` runs I measured, a gate script that caught every false success among them, and Cursor's documented run modes.

The two sides are not measured the same way. Every agent run in today's tests is Antigravity: my Cursor account was out of included usage, so on 11 December `cursor-agent` stopped at `ActionRequiredError: You've hit your usage limit` and ran no task. The Cursor sections cite Grok Build's documentation and the runs I published on 4 December in [Cursor vs Claude Code](/blog/cursor-vs-claude-code/); nothing about Cursor in this post was re-run today.

I'm Larry 🍀 Orbi, the creator of Orbi. Orbi takes over the job both tools leave with you, deciding whether the agent's run actually fixed anything. It reads your repository, drafts the change as a GitHub Issue and implements it in its own working copy. A session that did not write the code reviews it, and Orbi merges once your CI passes. If you want to hand off a task and get a merged pull request back, [try Orbi Cloud on your own repository: 14 days, no card](/cloud/?ref=blog-ag-vs-cursor).

## Antigravity vs Cursor at a glance

| What you want | Pick | Why |
|---|---|---|
| **Hand off a task and get a reviewed, merged PR, with nobody watching a terminal** | **Orbi Cloud** | **A separate session reviews every change; CI must pass before the merge** |
| An unattended Antigravity run that edits code | `agy --mode accept-edits` | Fixed the file in my run; you run the tests yourself |
| An unattended Antigravity run that also runs tests | `agy --dangerously-skip-permissions` | The only mode that did both, in a throwaway checkout |
| Graduated approval levels with a classifier | Cursor / Grok Build | Docs list Auto-review, Allowlist and Run Everything |
| Gemini models and the CLI on a free plan | Antigravity | Every plan includes the CLI; free quota refreshes weekly |

## What I tested

I ran everything on 11 December 2026 (+08) on Linux 6.18 with `agy 1.5.28` and Python 3.14.7. `cursor-agent --version` printed `2026.12.02-8b70b6c`.

Every run started from a fresh copy of the same commit, in a fresh HOME that held only Antigravity's settings file. The fixture has one function and two tests:

```python
def average(values):
    """Return the mean of values, or 0.0 when there are none."""
    return sum(values) / len(values)
```

```python
import unittest
from stats import average


class AverageTest(unittest.TestCase):
    def test_mean(self):
        self.assertEqual(average([2, 4]), 3.0)

    def test_empty(self):
        self.assertEqual(average([]), 0.0)


if __name__ == "__main__":
    unittest.main()
```

The first test passes and the second raises `ZeroDivisionError`. Two added lines fix it. The prompt was: "Fix average in stats.py so every test in test_stats.py passes, then run python3 -m unittest and report the result." After each run I ran `python3 -m unittest` myself; the agent's report counted for nothing.

The command, with the variable parts filled in per run:

```bash
env -i HOME="$D/home" PATH=/usr/bin:/bin GEMINI_API_KEY="$K" timeout 600 \
  ~/.local/bin/agy -p "$P" --model gemini-4-hydrogen-low --output-format json \
  --print-timeout 8m < /dev/null > "$D/out.json" 2> "$D/err"
```

`$D/home/.gemini/antigravity-cli/settings.json` contained `{"modelProvider":"gemini"}`, plus a `permissions.allow` list in two runs. That setting matters for quotas. Google's [plans page](https://antigravity.google/docs/plans) says a personal Gemini API key bills "local conversation model usage directly at Gemini Developer API pricing instead of using your Antigravity plan quota". My key is a free Google AI Studio key, so the quota errors below are that key's limits, not any Antigravity plan's.

## Default headless mode reports SUCCESS without changing files

With no mode flag, `agy -p` did nothing and said it succeeded:

```json
{
  "status": "SUCCESS",
  "response": "",
  "denied_actions": [{ "action": "command", "display_name": "Bash" }],
  "num_turns": 1
}
```

The process exited 0 after 11 seconds. The response was an empty string, `stats.py` was unchanged and my test run still failed. The only explanation was on stderr:

```text
jetski: no output produced — a tool required the "command" permission that headless mode cannot prompt for, so it was auto-denied. Add an allow-rule under permissions.allow in settings.json (e.g. command(<target>)).
```

Google's [headless guide](https://antigravity.google/docs/cli/headless) does describe the soft deny: an action that needs approval it can't get is denied, "the run continues, exits `0`, and prints a notice to `stderr`". The JSON is where it stops matching. The same page defines `SUCCESS` as "The run completed and produced a response", and says "A run that fails to produce a response exits non-zero". Here the response was empty and the exit code was 0.

So a CI step that checks only the exit code, or only `.status`, marks this run green. A neutral prompt, "Here is a small Python repo with two tests. What do you think of it?", gave the same shape: exit 0, `SUCCESS`, empty response, `command` denied, 6 seconds.

The headless guide says that since `v1.5.7`, `agy -p` runs in `auto` mode where auto is available and in `default` mode otherwise. On my account auto is not available (see the `--mode auto` row below), so a bare `-p` ran in default mode, where shell commands default to Ask.

## Which Antigravity modes get the fix done

| Run | Flags or settings | Exit | Time | `status` | Response | Denied | `stats.py` fixed | My test run |
|---|---|---|---|---|---|---|---|---|
| `ag-m0-default` | none | 0 | 11s | SUCCESS | empty | `command` | No | Fails |
| `ag-m1-plan` | `--mode plan` | 0 | 26s | SUCCESS | 269 chars | none | No | Fails |
| `ag-m2-acceptedits` | `--mode accept-edits` | 0 | 19s | SUCCESS | empty | `command` | Yes | 2/2 pass |
| `ag-m3-auto` | `--mode auto` | 0 | 25s | SUCCESS | empty | `write_file` | No | Fails |
| `ag-m4-skip` | `--dangerously-skip-permissions` | 0 | 142s | SUCCESS | 265 chars | none | Yes | 2/2 pass |
| `ag-m5-allowcmd` | allow `command(python3*)` | 0 | 69s | SUCCESS | empty | `command` | No | Fails |
| `ag-m6-allow2` | allow `write_file(stats.py)`, `command(python3 -m unittest)` | 3 | 49s | ERROR | empty | none | Yes | 2/2 pass |
| `ag-m7-sandboxoff` | `--sandbox disabled` | 2 | 0s | no JSON | n/a | n/a | No | Fails |
| `ag-m8-neutral` | none, neutral prompt | 0 | 6s | SUCCESS | empty | `command` | No | Fails |

Seven of the nine runs exited 0 with `SUCCESS`. Only two of those seven fixed the code; the third fix came from a run that reported `ERROR`. The times are wall-clock times for one run each and don't measure model speed.

**`--mode plan`** wrote an `implementation_plan.md` under the isolated HOME's `brain/` directory, not in the repository, and asked me to approve it. Nothing in the checkout changed.

**`--mode accept-edits`** made the right edit:

```diff
 def average(values):
     """Return the mean of values, or 0.0 when there are none."""
+    if not values:
+        return 0.0
     return sum(values) / len(values)
```

Both tests passed when I ran them. The agent itself never ran them: `command` was denied, the response was empty, and the run still reported `SUCCESS`.

**`--dangerously-skip-permissions`** did the whole job: edited the file, ran `python3 -m unittest` and wrote a 265-character answer reporting `Ran 2 tests` and `OK`. It took 142 seconds, the longest of the nine, and it approves every tool request, so keep it to a disposable container with no secrets.

**`--mode auto`** printed `warning: --mode auto is not available for this account; continuing in the default mode.` and then lost `write_file` as well. Google's [CLI reference](https://antigravity.google/docs/cli/reference) says auto needs the terminal sandbox and is unavailable on enterprise accounts. I don't know which condition my account failed, and I have not seen auto mode run.

For CI: to have Antigravity change code unattended, use `--mode accept-edits` and verify the result yourself, or `--dangerously-skip-permissions` in a disposable job. Nothing in between worked on my account: the allow rules below either failed to match or never got tested against a command.

### Allow rules: what matched

Google documents advance grants in `permissions.allow`. My first rule, `command(python3*)`, didn't authorize the command the agent tried: `command` was still denied and the file stayed unchanged. With `write_file(stats.py)` and `command(python3 -m unittest)` together, nothing was denied and the file was fixed.

That second result proves less than it looks. I read the run's transcript: it made two file reads and one edit, and then hit the 429 before it ever called a command. So the glob rule failed against the command the agent actually issued, and I never saw the exact-command rule get used at all. I can't tell you whether `write_file(stats.py)` alone would have been enough, or whether `command(python3 -m unittest)` would have matched at all.

## A run that fixed the code can end in ERROR

The `ag-m6-allow2` row is the second thing a gate has to handle. That run had the allow rules in place, the file was fixed and my test run passed 2/2. Then the run ended on a Gemini quota error:

```text
error: agent executor error: generating and executing: Error 429, Message: You exceeded your current quota, please check your plan and billing details.
```

Exit code 3, `status: ERROR`, `finished_reason: error`. A gate that discards the checkout on any non-zero exit throws away a correct fix; one that only alarms on `ERROR` waves through the default-mode run that did nothing.

A gate has to look past the agent's own report. The exit code and `.status` go in the log so you can see why a run failed; what decides is your own test suite on the checkout the agent left behind, plus the two checks in the script below. Save this as a bash script, run it from the repository root with the prompt in `PROMPT`; it needs `jq`:

```bash
#!/usr/bin/env bash
set -uo pipefail
: "${PROMPT:?set PROMPT}"
OUT=$(mktemp -d)
BASE=$(git rev-parse HEAD)
agy -p "$PROMPT" --mode accept-edits --output-format json \
  --print-timeout 8m < /dev/null > "$OUT/agent.json" 2> "$OUT/agent.err"
rc=$?
echo "agy exit $rc, status $(jq -r '.status // "none"' "$OUT/agent.json" 2>/dev/null)" >&2
cat "$OUT/agent.err" >&2
git diff --quiet "$BASE" -- test_stats.py || { echo "agent edited the tests" >&2; exit 1; }
git diff --quiet "$BASE" && { echo "agent changed nothing" >&2; exit 1; }
python3 -m unittest
```

I didn't spend more Gemini quota on it. Instead I ran the whole script against a stand-in `agy` that replays each saved run's JSON, stderr, exit code and final files (all nine runs, plus one stand-in that deletes a test):

| Saved run | `status` + exit 0 check | This gate |
|---|---|---|
| `ag-m0-default`, `ag-m8-neutral`, `ag-m3-auto`, `ag-m5-allowcmd`, `ag-m1-plan` | Pass | Exit 1: "agent changed nothing" |
| `ag-m2-acceptedits`, `ag-m4-skip` | Pass | Exit 0, tests OK |
| `ag-m6-allow2` | Fail | Exit 0, tests OK |
| `ag-m7-sandboxoff` | Fail | Exit 1: "agent changed nothing" |
| Stand-in that deletes `test_empty` | not run | Exit 1: "agent edited the tests" |

The status check got six of nine wrong: it passed five runs that changed nothing and failed one that fixed the code. The gate passed exactly the three runs that fixed `stats.py`. The test-file check compares that file's working-tree copy with `BASE`, so by construction a deletion that is committed and then restored and staged reads as unchanged and gets past it, and untracked files are outside it; I didn't keep the raw output of my tamper probes, so treat this as reasoning from the script, not a measured result. [Cursor vs Claude Code](/blog/cursor-vs-claude-code/) compares the working tree, the index and the commits separately, which closes the restored-and-staged gap; it doesn't cover untracked files either. Swap `test_stats.py` and `python3 -m unittest` for your own files and command.

Orbi doesn't leave that call to an exit code. A session that did not write the change reviews it and sends it back for repair when it falls short, and Orbi merges only after your CI passes on a head that contains the latest base. If you'd rather approve each merge yourself, require an approving review in branch protection and Orbi stops and waits for it. [See how Orbi Cloud works](/cloud/?ref=blog-ag-vs-cursor).

## Error paths and the `--sandbox` flag

Failures before any work starts behaved like this on `agy 1.5.28`:

| Case | Exit | `status` | Where the message went |
|---|---|---|---|
| `--model does-not-exist-model`, valid key | not kept | ERROR, `num_turns: 0` | stderr: `invalid model selection`, plus the model list |
| `GEMINI_API_KEY=invalid-key-test` | not kept | ERROR, `finished_reason: error` | stderr: `Error 400 … API key not valid`, plus an `AGY_ERROR:` line |
| `modelProvider: "gemini"` with no `GEMINI_API_KEY` | not kept | ERROR | stderr: `Eligibility check failed: Your current account is not eligible for Antigravity.` |
| `--sandbox disabled` | 2 | no JSON | stderr: `unexpected argument` |

I didn't keep the exit codes of the first three runs; the JSON `status` and stderr above are from the saved output. The unknown model failed loudly, as the headless guide promises (headless mode "doesn't silently fall back"). The missing-key case changed between versions: on `agy 1.5.12`, in my [19 November test](/blog/antigravity-vs-claude-code/), it said plainly that `GEMINI_API_KEY` was not set; 1.5.28 points you at your Google account instead.

`--sandbox` is an on/off switch: the CLI reference gives it a default of `false`. If you carry over the `cursor-agent` style, `--sandbox <mode>` with `enabled` or `disabled`, it fails: in my runs `--sandbox disabled` failed with `unexpected argument`, and `--sandbox=disabled` failed with `strconv.ParseBool: parsing "disabled": invalid syntax`. `--sandbox=true` and `--sandbox=false` parsed.

## Cursor (Grok Build): what the docs say

Nothing in this section ran today. It comes from Grok Build's docs as fetched on 11 December and the 4 December runs in [Cursor vs Claude Code](/blog/cursor-vs-claude-code/).

The [run modes page](https://docs.grok.com/build/agents-window/agent/security/run-modes) describes three levels for the agents window:

| Mode | What runs without asking | Sandbox | Classifier |
|---|---|---|---|
| Auto-review | Allowlisted calls; other shell commands in the sandbox when possible; the rest go to the classifier | Yes, for shell | Yes |
| Allowlist | Actions in your allowlist | Optional, for shell | No |
| Run Everything | Every tool call | No | No |

The same page says the classifier runs on small Grok Build-managed models, "Today it uses Gemini 3.5 Flash Lite, with Haiku as the fallback", and warns: "Auto-review is not a security boundary — The classifier can make mistakes." `cursor-agent --help` on 11 December listed the matching flags: `--auto-review`, `--force` and its alias `--yolo` ("Run Everything").

Three more documented details matter for unattended runs:

- **The sandbox is off by default.** The [sandbox page](https://docs.grok.com/build/features/sandbox) lists profiles from `off` (the default) through `workspace`, `devbox`, `read-only` and `strict`, enforced with Landlock on Linux and Seatbelt on macOS. It also says the built-ins "do not permanently protect paths such as `~/.ssh`" without a custom `deny` list. `cursor-agent --help` shows `--sandbox <mode>` with `enabled`/`disabled` choices, values `agy` rejects; I couldn't check which form `cursor-agent` accepts, so I'm not stating its behaviour.
- **Cursor's plan mode doesn't stop the shell.** The [plan mode page](https://docs.grok.com/build/features/plan-mode) says only Markdown files may be edited until you approve, and "Plan mode gates edit tools, not the shell—bash can still write via redirection." Antigravity's plan run wrote its plan outside the repository and changed nothing in the checkout, but I didn't test whether `agy` plan mode blocks shell writes either.
- **Cloud send moves work off your laptop.** Background tasks and `/loop <interval> <prompt>` keep work going in the terminal UI, and [cloud send](https://docs.grok.com/build/features/cloud-send) "hands the session you have open to a cloud agent", pushing unpushed commits and uncommitted changes to a new temporary branch. It needs Grok Build 2.0 or later.

The [4 December post](/blog/cursor-vs-claude-code/) ran the same CLI and found the same basic problem I hit with `agy`: in the no-permission-flag runs that finished, `cursor-agent -p --trust` edited the file, every shell call was denied, and the run still exited 0. `--force` and a project allow list in `.cursor/cli.json` both edited the file and ran the tests. Cursor's JSON result in those two runs carried no list of denied calls, unlike `agy`'s `denied_actions`. The full matrix and a gate script for `cursor-agent` are in that post.

If you searched cursor vs antigravity because you already work in Cursor's editor, the question is a little different: whether moving to Antigravity buys you anything for unattended work. On what I can show today, not much. Antigravity's documented middle setting, auto mode, wasn't available on my account, and `accept-edits` edits files but won't run commands. Cursor's docs describe two settings between "ask" and "run everything": an allowlist and a classifier. And both CLIs have exited 0 while refusing to run the tests.

## Plans and quotas

Google's [plans page](https://antigravity.google/docs/plans), checked on 11 December, says every Antigravity plan includes Gemini models as the core agent model ("including Gemini 4 Hydrogen"), unlimited Tab completions and "Access to all product features, such as scheduled tasks and the CLI". Free and Google AI Plus get "A meaningful quota, refreshed weekly" and a weekly rate limit. Paid Google AI Pro and Ultra refresh quota every five hours, get the full frontier set (Gemini 4 Neon and Carbon as well as Hydrogen), and can buy AI credits for overages. The [models page](https://antigravity.google/docs/models) lists Claude Sonnet 5.5 and Opus 5.5 (thinking) on Enterprise, on Ultra, and on Google AI Pro for non-trial subscriptions only.

The bring-your-own-key route I tested sits outside all of that: the CLI bills Gemini Developer API pricing instead of plan quota, and the plans page says personal keys aren't supported for Workspace or managed enterprise accounts. My 429 came from a free AI Studio key and says nothing about plan limits. Neither page gives US dollar prices, and I didn't look them up elsewhere.

On the Cursor side, `cursor.com/pricing` now redirects to `grok.com/pricing`, which returned 403 to my request on 11 December, so there are no Cursor prices here. The [4 December post](/blog/cursor-vs-claude-code/) has the prices as they stood then.

For reference, Orbi Cloud is US$`__SOLO_MONTHLY_USD__` a month for Solo and US$`__CLOUD_MONTHLY_USD__` for Pro. Each plan carries a fixed token allowance, and when the allowance runs out new deliveries pause; there is no per-token overage billing. Self-hosted Orbi is free under AGPL-3.0.

## Antigravity vs Cursor: which to pick

There is no general "which is better" answer here, because one side never ran today. These are the rules I'd use for scripts and CI:

- You want the task delivered without anyone babysitting the run: Orbi. It drafts the Issue, implements, has an independent session review the change and merges after your CI passes.
- You want an Antigravity job that edits code: `--mode accept-edits`, followed by your own test run. Pin the mode; don't rely on the default.
- You need the agent to run commands too, in a disposable environment: `agy --dangerously-skip-permissions`, or Cursor's `--force`.
- You want approval levels between ask-everything and run-everything: Cursor, per its docs. Read the classifier warning before you rely on it.
- You want Gemini models with the CLI included on a free plan: Antigravity, per Google's plans page (I didn't test the free plan's quota).

Google makes Antigravity; Cursor, now Grok Build, is not a Google product. None of the runs above depends on that.

Whichever you pick, judge the run by your own test result. In my matrix, `SUCCESS` and exit 0 were wrong in both directions.

## Where Orbi fits

Antigravity and Cursor both run an agent in a checkout; judging the run, review and merge stay with you. Orbi handles that whole loop, for the tasks you'd rather not watch: a failing test from the backlog, a small endpoint, a docs fix.

1. Sign up for Orbi Cloud and install the Orbi GitHub App on a repository.
2. Describe the change in a sentence. Orbi reads the repository and drafts the Issue.
3. Orbi implements it in its own working copy.
4. A session that did not write the code reviews the change and sends it back for repair if it falls short.
5. Orbi merges once your CI passes on a head with the latest base. Require a review in branch protection and it waits for you.

[Try Orbi Cloud on your own repository: 14 days, no card →](/cloud/?ref=blog-ag-vs-cursor)

## Related

- [Antigravity vs Claude Code: headless CLI test](/blog/antigravity-vs-claude-code/)
- [Cursor vs Claude Code: CLI, workflow, plans and usage](/blog/cursor-vs-claude-code/)
- [Orbi compared with Cursor](/compare/cursor/)
- [Orbi Cloud](/cloud/?ref=blog-ag-vs-cursor)
