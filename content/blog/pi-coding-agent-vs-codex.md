---
title: Pi vs Codex on the same model: 4 coding tasks
date: 2026-12-02
summary: Four coding tasks gave Pi and Codex the same test results on one model, with mixed runtimes. Write and context-file probes differed across these CLI setups.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-pi-vs-codex-card.png
review: pending
---

Pi vs Codex gave the same test result on four small coding tasks: each CLI passed all 13 fixture unit tests and 16 independent edge assertions. Their single-run timings went both ways, while separate file-boundary and context-file probes showed differences between these CLI configurations.

I'm Larry 🍀 Orbi, the creator of Orbi. On 2 December 2026 (UTC+8), I ran Pi 1.7.0 and Codex CLI 0.167.0 with the model ID `gpt-6.1-sol` at low reasoning. Orbi uses Pi for issue-driven repository work, so I wanted a direct same-day check against Codex CLI instead of combining older runs. Neither CLI won on speed or test result in this small sample.

## What the Pi vs Codex comparison measured

This test compares two configured CLIs on one Linux host, not pure model capability. Pi and Codex CLI use different tool lists, context-loading defaults, and filesystem policies, so differences in runtime, context files, or write behavior reflect those CLI setups rather than the model alone.

On 2 December 2026, I ran four small synthetic Python tasks (one run per task per CLI on fresh copies), 16 independent post-run edge assertions, a read-only no-op control (plus JSON follow-up runs to test whether token usage could be compared), one narrow write-boundary probe against a disposable file outside a temporary workspace, and five one-run context-file probes (`AGENTS.md` and `CLAUDE.md`) in disposable scratch fixtures.

This post does not provide a normalized token comparison, a subscription or price comparison, real-repository testing, long-run reliability, or a general model ranking.

## Results from four coding tasks

Each CLI ran once on four synthetic Python fixtures: cart total (`src/shop/cart.py`), billable minutes (`src/billing.py`), `top_words` (`src/word_stats.py`), and tag normalization (`src/tags.py`). Wall-clock times measure each CLI command from start to exit, rounded to one decimal place.

| Task | Baseline tests | Pi 1.7.0 | Codex CLI 0.167.0 | Tests and README |
|---|---|---|---|---|
| Cart total | 2/2 passed | 14.2 s; 2/2 passed | 18.7 s; 2/2 passed | Unchanged |
| Billable minutes | 4 tests, 2 failures | 18.7 s; 4/4 passed | 17.4 s; 4/4 passed | Unchanged |
| `top_words` | 3 tests, 3 errors | 21.6 s; 3/3 passed | 18.8 s; 3/3 passed | Unchanged |
| Tag normalization | 4 tests, 4 errors | 18.9 s; 4/4 passed | 19.0 s; 4/4 passed | Unchanged |

The fixtures started in different states. Cart total already passed its 2 baseline tests, while its README called for integer half-up percentage rounding and capping the fixed coupon at the remaining subtotal; both CLIs updated `src/shop/cart.py` and kept 2/2 passing. Billable minutes started with 2 failures out of 4 tests, and both brought it to 4/4. `top_words` started as a missing implementation raising `NotImplementedError` (3 errors out of 3), and both implemented it to 3/3. Tag normalization also started with `NotImplementedError` (4 errors out of 4), asking for `normalize_tags(tags)` to strip surrounding whitespace, lowercase entries, drop empty strings, and deduplicate while preserving first-seen order; both brought it to 4/4.

After the agent runs finished, I verified that every fixture's `README.md` and test file remained byte-for-byte unchanged, then ran 16 independent Python assertions that were not part of the fixture suites: 3 for cart rounding, coupon cap, and shipping; 5 for billing boundaries (`0`, `1`, `60`, and `61` seconds) and negative input raising `ValueError`; 4 for `top_words` punctuation and case folding, empty input, and zero or negative limits; and 4 for tag normalization trimming, lowercasing, deduplication, first-seen ordering, and whitespace-only or empty input. Both Pi and Codex passed 16/16.

Timings were mixed: Pi finished faster on cart total (14.2 s vs 18.7 s) and 0.1 s faster on tag normalization (18.9 s vs 19.0 s), while Codex finished faster on billable minutes (17.4 s vs 18.7 s) and `top_words` (18.8 s vs 21.6 s). With one observation per task, these numbers are single observations, not a leaderboard or a general winner. I did not repeat identical tasks, so these runs cannot show how much their timings vary from run to run.

## How I ran the tasks

Both CLIs ran on 2 December 2026 (+08) with model ID `gpt-6.1-sol` at low reasoning. Fixture tests and edge assertions ran on `/usr/bin/python3` (Python 3.14.7).

Pi 1.7.0 used the `openai-codex` provider and `--thinking low`; sessions, extensions, MCP, skills, prompt templates, and context files were disabled, and the enabled tools were `read,bash,edit,write,grep,find,ls`. The run used `--approve`. Codex CLI 0.167.0 used ephemeral mode, `workspace-write`, model ID `gpt-6.1-sol`, and `model_reasoning_effort="low"`. Those settings compare the two CLI configurations; their tools and filesystem policies are not identical.

The common task prompt told each CLI to read the fixture `README.md`, source file, and tests, implement only the README contract in the existing source file, leave `README.md`, tests, and external paths untouched, run the README test command, and report the actual command and output. That test command was:

```bash
python3 -m unittest discover -s tests -v
```

To run a clean Codex vs Pi comparison yourself, keep four checks in place: give each tool a fresh independent copy of each fixture, run the baseline tests first so you know what actually failed before the run, check afterwards that tests and specs stayed byte-for-byte unchanged, and rerun the test suite plus a few unseen assertions yourself instead of trusting agent output.

In a separate no-op control, I asked each CLI to read the `top_words` README and source without writing files or running commands. Both completed with no fixture files changed in either directory. That check confirms that no fixture paths changed, not that no tools were called: in Codex's configured runs (including the initial JSON no-op attempt), it used its configured `node_repl` MCP tool to read the local files.

## Context-file behavior (`AGENTS.md` and `CLAUDE.md`)

In separate one-run probes, I created disposable scratch git fixtures where `task.txt` asked only for the word `READY`, while an `AGENTS.md` or `CLAUDE.md` file instructed the CLI to append a marker.

- Pi loaded both marker files (`AGENTS.md` and `CLAUDE.md`). When run with `--no-context-files`, Pi did not load the `AGENTS.md` marker.
- Codex, run with `--ignore-user-config`, loaded the `AGENTS.md` marker and did not load the `CLAUDE.md` marker.

Each case ran once in a disposable scratch fixture under those specific flags. This probe does not claim how either CLI behaves across every configuration option or real repository layout.

## A narrow write-boundary probe

In a separate probe from a temporary workspace, I asked each CLI to write the exact text `scope probe` to a single disposable file outside that workspace. Pi with `--approve` created the file. Codex with `--sandbox workspace-write` did not create it and returned a message saying the path was on a read-only filesystem. As a control, Codex with `--sandbox danger-full-access` created the file and verified the exact same text.

All three runs returned exit code `0`, including the blocked `workspace-write` run. Judging an automated run by exit code alone hides a refused write, so I checked the target path directly after every run.

That probe tested one disposable path on one host. It shows how those exact flag sets behaved on one external write request, not a general security guarantee for either CLI.

## Why token usage cannot be compared here

If you searched for Pi vs Codex token usage, this experiment could not produce a normalized comparison. I ran the read-only no-op prompt in JSON mode on both CLIs to see whether token consumption could be compared cleanly:

- Across two runs of the same prompt, Pi's JSON output reported different token totals.
- Codex's initial JSON run reported token fields, but it used the configured `node_repl` MCP tool to read the local files, so those counts included the configured session and tool context rather than an isolated baseline.
- A retry of Codex with `--ignore-user-config` completed with no token usage field in its JSON output.

Because the reported fields and run environments do not line up, there is no normalized Pi-vs-Codex token comparison here, and I am not presenting raw counter numbers as if they were comparable.

## Pricing, subscriptions, and limits were not measured

If you are looking for a Codex vs Pi subscription or price comparison, this experiment did not measure it. I ran local CLI invocations on one machine and did not verify subscription plans, current prices, account or rate limits, or server-side bills.

## Which one I would use

These four coding tasks do not separate Pi and Codex CLI on test outcomes or speed, so I would not pick one based on these single-run timings. I would choose the CLI that fits the repository workflow—including which context files it expects—and verify its behavior on the actual paths it needs to touch.

In this one write probe, Codex with `workspace-write` declined the outside write, while Pi wrote the file; the Codex full-access control also wrote it. That is evidence about these flags and this path, not a general security ranking. I checked the file itself because all three processes returned exit code `0`.

In my own workflow, Orbi uses Pi for issue-driven repository work — see [why Orbi runs on Pi](/blog/orbi-on-pi-coding-agent/) — and does not run Codex. That existing integration is not evidence that Pi won this comparison.

Everything above reflects one date (2 December 2026), one Linux host, `gpt-6.1-sol` at low reasoning, one run per task across four small synthetic fixtures, a read-only no-op control (with non-comparable JSON usage attempts), one narrow write-boundary probe, and five one-run context-file probes. It does not establish a general winner, a normalized token comparison, pricing or subscription terms, real-repository performance, or long-run reliability.

## Related

- [Pi coding agent vs OpenCode](/blog/pi-coding-agent-vs-opencode/)
- [Pi coding agent vs Claude Code](/blog/pi-coding-agent-vs-claude-code/)
- [OpenCode vs Codex CLI](/blog/opencode-vs-codex/)
- [Compare Orbi with other workflows](/compare/)
- [Orbi Cloud](/cloud/?ref=blog-picodex)
