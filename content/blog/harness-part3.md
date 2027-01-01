---
title: Searching for Orbi's harness, part 3: September rerun
date: 2027-01-01
summary: I reran September's prompts and the current prompts on one runner and model: each passed 5 of its 15 runs, median tokens similar, and pyinfra failed both.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-harness-part3.png
mirror: harness-part3
series: pi
review: pending
---

This is part 3 of the harness study; a harness is everything wrapped around a coding model: its prompts, its gates and its runner rules. If you are evaluating a coding-agent harness, or you read [part 1](/blog/searching-for-orbis-harness/) and [part 2](/blog/is-the-regression-guard-worth-its-tokens/), this article puts the September prompts and the current production prompts side by side on the same system, with pass rates and token use; the failure section traces pyinfra in this batch and carries part 2's classification for the rest. Each of the two prompt versions passed 5 of its 15 runs across the nine scored tasks.

I'm Larry 🍀 Orbi, the creator of Orbi. Orbi is the product this harness belongs to: you subscribe to Orbi Cloud, its hosted service; Orbi's runner and prompts are public in [orbi-build/orbi](https://github.com/orbi-build/orbi). You state a requirement in one sentence; Orbi reads the codebase and drafts the Issue, implements the change in its own working copy and runs the tests, a separate session reviews it and sends it back for repair when it falls short, and Orbi merges only after CI passes on the latest baseline. This batch measures the implement-and-review part of that loop, in a benchmark environment: private snapshot repositories, hidden oracles, no CI. [Subscribe first, 14-day full refund](/cloud/?ref=blog-harness3).

## The rerun setup

Part 1 ended with a harness rebuilt around three failures. Part 2 tested eight unseen bugs against it, found the failures show up on unseen bugs too, and decided the fix: a regression guard that stays on once a repository flips its switch, and repositories that do not flip it get no guard. The question this part answers is narrower: put the September prompts into today's system, rerun the same tasks, and read the numbers.

Two arms, one per prompt version. The September implementation prompt is the 183-line version from the end of September; the current implementation prompt is the 197-line production prompt, shipped with [Orbi v0.7.95](https://github.com/orbi-build/orbi/releases) on 2026-12-25. Both ran inside the same system on 2026-12-27, from 12:47 to 17:26 (UTC+8): the real Orbi runner, `ORBI_CONFIG` pointing at each instance's own toml, the Pi engine, the coding-agent engine the runner drives, with `deepseek-flash` for both implementing and reviewing. One run at a time, one to three runs per task per arm. The tasks scheduled for three runs are the ones earlier batches had failed on (`pyinfra`, `chainloop`, `fedify`, `dateparser`, `picomatch`); the other six ran once.

Eleven tasks were planned: the three tuning issues from part 1 (`pyinfra`, `chainloop`, `fedify`) and the eight narrow-example bugs from part 2. Results cover nine of them, 30 scored runs, 15 per arm. The two missing, `chainloop` and `fedify`, could not be set up at all: all twelve of their instances, three per task per arm, died on corrupted local snapshots, with git reporting `unable to normalize alternate object path` and `fatal: not a tree object`, and tar rejecting the archives. The other nine tasks' instances built and ran on the same day; the corruption was specific to those two snapshot sets.

Scoring is the same hidden grader as before: lint, the repository's own test suite, and oracle tests the agent never sees. lint gates the pass only on pyinfra's grader; elsewhere a run passes only if the hidden oracle and the repository's own suite pass. pyinfra carries one extra check, a conventional-commits rule from its upstream, which is reported separately and does not count toward the pass rate. The instance repositories are private snapshots; the public [orbi-build/orbi-bench](https://github.com/orbi-build/orbi-bench) repo has the scripts, the task definitions and the results of the two earlier batches, but not the records of these 30 runs, so these 30 runs are not rerunnable from it.

A leak scan looked for runs that had fetched an upstream fix or newer source code; it covered the sessions of the 30 scored runs, because the 12 setup failures ended before an agent session started. Across those sessions: one run tried `git ls-remote` against the doublestar upstream and the environment's protection blocked it; two commands in one goja run were local regex experiments, and the session logs showed they fetched no upstream source. No instance was voided.

GitHub Actions is disabled on every instance repository (checked, `enabled=false`). Both arms' review prompts accept a clean review only after the PR's current-head GitHub Actions checks pass — evidence these repositories cannot provide, for either arm. These runs measure what the same prompts do on repositories without CI, and production repositories with CI are out of scope for this batch. All 30 runs finished and were scored by a grader that never consults CI; the runner opened a PR for every run and logged it with `checks=none` (all 30 runs). What the review sessions made of the missing checks is not established: the session logs went into the leak scan above, and I did not analyze them for review behavior. This is a prompt-only swap: it shows how the September prompts perform inside today's system, not how September's whole system compared to today's, and the September prompts do not know the December system's new protocol (limit 4 below).

## Results

| Task | Current prompt | September prompt |
|---|---|---|
| dateparser (week-date format) | 0/3 | 1/3 |
| picomatch (negated bracket) | 1/3 | 0/3 |
| loguru (negative timestamp) | 1/1 | 0/1 |
| marked (entity in link href) | 0/1 | 1/1 |
| doublestar (class in alternation) | 1/1 | 1/1 |
| gocsv (zero-padded int) | 1/1 | 1/1 |
| goja (class escape then dash) | 0/1 | 0/1 |
| markdown-it (IPv6 host in link) | 1/1 | 1/1 |
| pyinfra (table column widths) | 0/3 | 0/3 |
| **Total (per run)** | **5/15** | **5/15** |

Counts are per run, not per task. Both columns were measured on repositories without CI (see the setup section). The grader itself never consults CI; it runs the repository's suite and the hidden tests directly. Task for task there is no clear difference: dateparser went the September way (current 0/3, September 1/3), picomatch the current way (current 1/3, September 0/3), loguru the current way (current 1/1, September 0/1) and marked the September way (current 0/1, September 1/1), so two flips favor each side. Every flip sits inside a one-to-three-run cell; the sample is too small to call them results.

Median token use per run is similar: 1.08M tokens for the current prompts against 1.05M for the September ones, and a wall-clock median of 8 minutes on both arms. The 30 runs consumed 251 minutes in total (mean 8.4); the two September dateparser runs with the most tokens took 10 and 15 minutes. Cache reads make up 92% of the current arm's tokens and 93% of the September arm's. The batch totals (current 16.3M vs September 21.3M) should not be read as a fair comparison. Dateparser accounts for half the gap between the arms, about 2.5M of 5.0M. Within dateparser, the September arm's total is about 7.9M against about 5.3M for the current arm, and two September runs (3.47M and 3.25M tokens) are most of the September arm's dateparser total; why those two runs are that long is not established. The other half of the gap spreads over the remaining eight tasks, task by task. With dateparser removed the totals are about current 10.9M vs September 13.4M.

## What changed between September and December

The diff between the two prompts splits between handoff protocol and rules for how the agent tests, scopes and stops:

- Review rounds are now marked and resumable: a `<!-- orbi:comment=review-round -->` comment, a readable "Orbi review round N" line, and an `orbi:scene:v1` block, so a review can pick up where the last round left off.
- The implementer must never edit the PR body: the runner writes it once ([orbi#1813](https://github.com/orbi-build/orbi/issues/1813)).
- A `CONTRIBUTION_POLICY` block carries the target repository's own written contribution rules into the prompt ([orbi#2537](https://github.com/orbi-build/orbi/issues/2537)).
- A `blocked_on_human_decision` verdict now carries a question field, so a block says what the human is being asked.
- Coverage is no longer a fixed gate. The September version required line coverage of at least 95% repository-wide and 100% on changed Python ([orbi#234](https://github.com/orbi-build/orbi/issues/234)); the current prompt requires meeting the coverage the repository itself declares, and not inventing a threshold.
- Local runs changed role. Both review prompts already treated the PR's GitHub Actions checks as the merge gate; the September implementation prompt additionally required the full local suite with the coverage gate and the real pytest output in `.orbi/test.log`, which the Runner read, while the current implementation prompt calls local runs the agent's own verification and keeps the PR's checks as the test authority.
- Scope and green checks are now hard rules ([orbi#1980](https://github.com/orbi-build/orbi/issues/1980)): do not edit unrelated tests or CI, and a test that already fails at the base stays failing.
- Unclear requests no longer stop the run ([orbi#2198](https://github.com/orbi-build/orbi/issues/2198)): where the September version said stop and explain, the current prompt says take the safe default, record it as an assumption, and keep delivering.
- The MVP-boundary wording from the September version is gone: that version told the agent the project was intentionally an MVP and named the things not to invent — a task platform, database, queue framework, policy engine, DAG, daemon loop or fallback path.

And the current default prompt contains no regression guard. Part 2's experiments used v15, an unreleased prompt that carried a Regression guard section. The September prompt never had a guard either. The PR that adopted the benchmark and the guard design into the repo ([orbi#1502](https://github.com/orbi-build/orbi/pull/1502), merged September 29) was reverted the next day ([orbi#1503](https://github.com/orbi-build/orbi/pull/1503)) after Orbi merged it despite an `ai-blocked` label; the guard work lives on its branch and in the benchmark repo. Part 2's plan was to ship an always-on guard behind a per-repository switch, off by default; that switch has not shipped in any version, and the current release ships without any guard. Neither arm in this batch contains a guard.

## What still fails

Only pyinfra, below, got traced to specific tests in this batch. The other failures — goja, and the losing arm of each of the four flipped tasks — keep part 2's classification, not re-verified here; in part 2, the agent's fix covered the Issue's example but not the wider input class. Three tasks pass on both arms (doublestar, gocsv, markdown-it); four trade places between the arms, in both directions (the table lists them); goja and pyinfra fail on both.

pyinfra's failure is pinned to two hidden tests, and I did not analyze the patches. All six runs, three per arm, pass lint and the repository's own suite, and all six fail the same two hidden oracle tests, `test_emoji_modifier_not_widened` and `test_nfd_combining_mark_not_widened`. Both check display width: emoji with skin-tone modifiers, and NFD-decomposed combining marks. The upstream issue's title talks about CJK alignment, but the failing points are not CJK. Five of the six runs also fail the separate conventional-commits check (their commit subjects do not follow the convention); the sixth passes it. The check is reported on its own and is not part of the 5/15.

Neither arm carries the guard in this batch, so nothing here tests it. On the old part-1 runner the guard did fix pyinfra: part 1's records show the original harness at 0/5 there, and part 2, which also ran pyinfra, passed 4/4, 4/4 and 3/3 across three guarded variants, one batch each. Those numbers are from that old runner and are for reference only, so I am not claiming the guard still fixes pyinfra on the current runner.

Evaluating a harness like this is a research job: you set up each arm, run your own batch on your own repositories and oracles, and check gate by gate which test failed. If your goal is shipping changes rather than running evaluations, that is the loop Orbi runs for you: state the requirement, and it drafts the Issue, implements, reviews in a separate session and sends it back for repair when it falls short, and merges after CI passes. This batch measured only the implement-and-review part of that loop. That 5/15 is a benchmark reading on hidden oracles without CI, not Orbi Cloud's delivery success rate on real repositories. [Subscribe first, 14-day full refund](/cloud/?ref=blog-harness3).

## What 15 runs per arm cannot say

1. **No CI.** GitHub Actions is disabled on every instance repository (checked, `enabled=false`), so neither arm had the CI evidence its review prompt asks for (see the setup section).
2. **The old runner is reference only.** Part 1's and part 2's numbers ran on the old part-1 runner. The two columns are the like-for-like comparison: both run on the current runner. The September column is the September prompts on today's runner, not comparable with part 1/part 2's old-runner numbers.
3. **Small cells.** Fifteen runs per arm, one to three per task. A single run flips a cell, so the cells cannot reliably rank the two prompts.
4. **September prompts in a December system.** The September prompts do not know the new handoff protocol (review-round markers, the PR-body rule, the contribution-policy block). The test rules differ too: both review prompts made the PR's CI checks the merge gate, but the September implementation prompt additionally required a full local suite with a coverage gate recorded in `.orbi/test.log`, which the current prompt demotes to self-verification. In these CI-less repositories neither arm had its CI evidence path. What this batch measures is the September prompts inside today's system; September's whole system is out of scope.
5. **Two tasks lost.** `chainloop` and `fedify` have no scored runs; the results cover nine of the eleven planned tasks. Both are re-runs of tasks from the earlier batches: part 1's records show the original harness passing `chainloop` 5 of 6 and passing `fedify` only 1 of 4. I cannot tell from the current data which way filling the two back in would move the 5/15.

## Where the batch stops

Drafting is out because the tasks start from an existing Issue; the CI merge gate is out because the instance repositories have no CI. On your repositories Orbi's production loop adds the drafting step and the CI merge gate; this batch measured neither.

Subscribe first: your first subscription carries a 14-day full refund. Open [the Cloud signup page](/cloud/?ref=blog-harness3), connect the repository you want it to work on, and state the first requirement in one sentence.

## Related

Continue with the [Claude Code comparison](/compare/claude-code/); the product page is [Orbi Cloud](/cloud/?ref=blog-harness3). Part 1 is [Searching for Orbi's harness](/blog/searching-for-orbis-harness/); part 2 is [Searching for Orbi's harness, part 2: guard cost](/blog/is-the-regression-guard-worth-its-tokens/). Orbi's architecture is in [Orbi on the Pi coding agent](/blog/orbi-on-pi-coding-agent/).