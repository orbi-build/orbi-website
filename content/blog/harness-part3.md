---
title: Searching for Orbi's harness, part 3: the September rerun
date: 2027-01-01
summary: I reran September's prompts and the current prompts on the same runner and model: both passed 5 of 15 runs at similar cost and failed on the same bug classes.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-harness-part3.png
mirror: harness-part3
series: pi
review: pending
---

This is part 3 of the harness study; a harness is everything wrapped around a coding model: its prompts, its gates and its runner rules. If you are evaluating a coding-agent harness, or you read [part 1](/blog/searching-for-orbis-harness/) and [part 2](/blog/is-the-regression-guard-worth-its-tokens/), here is the rerun: the September prompts and the current production prompts, side by side on the same system, with pass rates, token cost and the failure classes both still share. Both arms passed 5 of 15 runs.

I'm Larry 🍀 Orbi, the creator of Orbi. Orbi is the product this harness belongs to. You state a requirement in one sentence; Orbi reads the codebase and drafts the Issue, implements the change in its own working copy and runs the tests, a separate session reviews it and sends it back for repair when it falls short, and it merges only after CI passes on the latest baseline. The loop this article measures is the loop Orbi runs for you on your repositories. [Subscribe first, 14-day full refund](/cloud/?ref=blog-harness3).

## The rerun setup

Part 1 ended with a harness rebuilt around three failures. Part 2 tested eight unseen bugs against it, found the failures show up on unseen bugs too, and decided the fix: a regression guard behind a per-repository switch, off unless a repository flips it. The question this part answers is narrower: what happened to the harness in the three months since, measured on the same tasks, in one system?

Two arms. The September prompts are the 183-line version from the end of September; the current prompt is the 197-line production prompt, shipped with [Orbi v0.7.95](https://github.com/orbi-build/orbi/releases) on 2026-12-25. Both ran inside the same system on 2026-12-27, from 12:47 to 17:26 (UTC+8): the real Orbi runner, `ORBI_CONFIG` pointing at each instance's own toml, the Pi engine, `deepseek-flash` for both implementing and reviewing. One run at a time, one to three runs per task.

Eleven tasks were planned: the three tuning issues from part 1 (`pyinfra`, `chainloop`, `fedify`) and the eight narrow-example bugs from part 2. Results cover nine of them, 30 scored runs, 15 per arm. The two missing, `chainloop` and `fedify`, were among the five tasks rerun from earlier failures, and all twelve of their instances failed to materialize: the local snapshots were corrupted, with git reporting `unable to normalize alternate object path` and `fatal: not a tree object`, and tar rejecting the archives.

Scoring is the same hidden grader as before: lint, the repository's own test suite, and oracle tests the agent never sees. A run passes only if the oracle and the suite pass. pyinfra carries one extra check, a conventional-commits rule from its upstream, which is reported separately and does not count toward the pass rate. The instance repositories are private snapshots; the scripts and task definitions are in the public [orbi-build/orbi-bench](https://github.com/orbi-build/orbi-bench).

Leak scan ran over the sessions of all 42 instances: one run tried `git ls-remote` against the doublestar upstream and the environment's protection blocked it; two commands in one goja run were local regex experiments, checked against the session logs as not fetching upstream source. No instance was voided.

One condition of this batch matters for reading the numbers: GitHub Actions is disabled on every instance repository (checked, `enabled=false`), while the current review prompt treats a PR's CI checks as test evidence. These runs therefore measure what the same prompts do on repositories without CI: a lower bound on their behavior where CI is present.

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
| **Total** | **5/15** | **5/15** |

Task for task, the result is a wash: dateparser went one way (0/3 vs 1/3), picomatch the other (1/3 vs 0/3), loguru and marked flipped once each. Every flip sits inside a one-to-three-run cell; the sample is too small to call them results.

Cost, by the median per run, is also a tie: 1.08M tokens for the current prompts against 1.05M for the September ones, and a wall-clock median of 8 minutes on both arms. Cache reads make up 92% and 93% of the two arms' tokens. The batch totals (16.3M vs 21.3M) are not the comparison to read: dateparser accounts for half the gap between the arms, and inside it two September runs (3.47M and 3.25M tokens) are most of the spend; the other half spreads over the remaining eight tasks, task by task. With dateparser removed the totals are 10.9M vs 13.4M.

## What changed between September and December

The diff between the two prompts is mostly handoff protocol, but it also changes how the agent tests, scopes and stops:

- Review rounds are now marked and resumable: a `<!-- orbi:comment=review-round -->` comment, a readable "Orbi review round N" line, and an `orbi:scene:v1` block, so a review can pick up where the last round left off.
- The implementer must never edit the PR body: the runner writes it once ([orbi#1813](https://github.com/orbi-build/orbi/issues/1813)).
- A `{{CONTRIBUTION_POLICY}}` block carries the target repository's own written contribution rules into the prompt ([orbi#2537](https://github.com/orbi-build/orbi/issues/2537)).
- A `blocked_on_human_decision` verdict now carries a question field, so a block says what the human is being asked.
- Coverage is no longer a fixed gate. The September version required line coverage of at least 95% repository-wide and 100% on changed Python (Issue #234); the current prompt requires meeting the coverage the repository itself declares, and not inventing a threshold.
- Test evidence moved to CI. The September version required the real pytest output in `.orbi/test.log`, which the Runner reads; the current prompt treats the PR's GitHub Actions checks as the test authority, and local runs are only your own verification.
- Scope and green checks are now hard rules (Issue #1980): do not edit unrelated tests or CI, and a test that already fails at the base stays failing.
- Stopping became a last resort (Issue #2198): where the September version said stop and explain when the request is unclear, the current prompt says take the safe default, record it as an assumption, and keep delivering.
- The MVP-boundary wording from the September version is gone.

And the current default prompt contains no regression guard: the phrase appears nowhere in it, where part 2's v15 carried a Regression guard section. Part 2's decision was to ship the always-on guard behind a per-repository switch, off unless flipped on; that switch never shipped. An earlier gated-guard change was merged and then reverted ([orbi#1502](https://github.com/orbi-build/orbi/pull/1502), [orbi#1503](https://github.com/orbi-build/orbi/pull/1503)) while the design was on hold, and the current release ships without any guard. Neither arm in this batch contains a guard; the instances carry no skills.

## What still fails

The failures still standing are the same class part 2 measured: a fix that covers the Issue's example but not the wider input class. dateparser and picomatch still trade places between the arms, and goja fails on both.

pyinfra is the one task where the failure is fully characterized. All six runs, three per arm, pass lint and the repository's own suite, and all six fail the same two hidden oracle tests, `test_emoji_modifier_not_widened` and `test_nfd_combining_mark_not_widened`. Both are display-width bugs: emoji with skin-tone modifiers, and NFD-decomposed combining marks. The upstream issue's title talks about CJK alignment, but the failing points are not CJK. Five of the six runs also fail the separate conventional-commits check (their commit subjects do not follow the convention); one run passes; that check is reported on its own and is not part of the 5/15.

Neither arm carries the guard in this batch, so nothing here tests it. On the September engine the guard did fix pyinfra: part 1's records show the original harness at 0/5 there and the guarded versions at 4/4, 4/4 and 3/3. Those numbers are from the old engine and are reference only: this batch did not run the guard on the current engine, so I am not claiming it still fixes pyinfra there. The width failures are what the two prompts produce without it.

Benchmarking a harness by hand means watching a terminal through every run, checking afterwards which gate failed and why, and setting up each comparison yourself. Orbi runs the delivery loop for you instead: state the requirement, and it drafts the Issue, implements, reviews in a separate session and sends it back for repair when it falls short, and merges after CI passes. [Subscribe first, 14-day full refund](/cloud/?ref=blog-harness3).

## What 15 runs per arm cannot say

1. **No CI.** GitHub Actions is disabled on every instance repository (checked, `enabled=false`), while the current review prompt counts a PR's CI checks as test evidence. These scores are the no-CI reading: what the same prompts do where CI is absent.
2. **The old engine is reference only.** The September numbers in part 1 ran on the old engine. The like-for-like comparison in this batch is the September prompts run on the current runner, which is the September column of the table.
3. **Small cells.** Fifteen runs per arm, one to three per task. A single run flips a cell, so the cells cannot rank the two prompts.
4. **September prompts in a December system.** The September prompts do not know the new handoff protocol (review-round markers, the PR-body rule, the contribution-policy block) or the test rules that make CI the authority; on repositories without CI they never had that evidence path to begin with. What this batch measures is the September prompts inside today's system; September's whole system is out of scope.
5. **Two tasks lost.** `chainloop` and `fedify` have no scored runs; the results cover nine of the eleven planned tasks.

## Run it yourself

The batch covers the implement-and-review part of that loop; the drafting step and the CI merge gate are out of it, because the instance repositories have no CI. On your repositories Orbi runs the whole thing: state what you want in one sentence, Orbi reads the codebase and drafts the Issue, implements the change in its own working copy and runs the tests, a separate session reviews it and sends it back for repair when it falls short, and it merges only after CI passes on the latest baseline.

Subscribe first: your first subscription carries a 14-day full refund. [The Cloud signup page](/cloud/?ref=blog-harness3)

## Related

Continue with the [Claude Code comparison](/compare/claude-code/) and [Orbi Cloud](/cloud/?ref=blog-harness3). Part 1 is [Searching for Orbi's harness](/blog/searching-for-orbis-harness/); part 2 is [Searching for Orbi's harness, part 2: guard cost](/blog/is-the-regression-guard-worth-its-tokens/). The architecture behind it is in [Orbi on the Pi coding agent](/blog/orbi-on-pi-coding-agent/).