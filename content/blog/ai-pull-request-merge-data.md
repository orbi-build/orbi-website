---
title: How often AI agent PRs merge without human changes
date: 2026-12-12
summary: Data from 2,217 merged AI agent deliveries: 92% merged after one review round, and a second round was usually CI stopping the merge, not the reviewer.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-ai-pull-request-merge-data-card.png
review: pending
---

People ask how often an AI coding agent's pull request gets merged without a
human fixing it first. We now publish that number for every delivery Orbi Cloud
has merged, on a page that recomputes after each merge:
[Orbi delivery data](/data/).

As of 2026-12-12 14:35 UTC the page counts **2,217 merged deliveries across 44
repositories**.

Three numbers answer the question:

- **92%** merged after one review round (1,938 of the 2,096 deliveries that
  record a round count).
- **100%** merged with no human commit on the branch (1,992 of 1,993 with a
  value; the one exception rounds away).
- The median delivery used **7.1M tokens** and cost about **$0.17** at
  DeepSeek's peak list price, with **33 minutes** of agent time.

Before you quote those numbers, read the next section.

## What is counted, and what leans optimistic

A delivery is one GitHub Issue that Orbi picked up, implemented in its own
worktree, reviewed in a separate session and merged. Each repository and Issue
pair counts once. Deliveries on self-hosted installs are not counted, because
Orbi Cloud never sees them.

**86% of the deliveries (1,898) come from our own repositories.** Those Issues
are written by people who know what the engine needs, and those repositories
have complete CI. So the numbers lean optimistic. The page shows the two groups
side by side: other users' repositories merged after one round 94% of the time,
with a median of 6.1M tokens and $0.15.

"No human commit" means nobody else pushed to the delivery branch before the
merge. It does not mean nobody read the result. On our own repositories,
nobody reviews the PRs; the second model and CI are the gate.

The full method, the exclusions (285 deliveries without a token record, 34 on
a model with no list price) and every bucket are on [the data page](/data/).

## Which deliveries needed a second round

The public CSV lists 841 deliveries from public repositories. 826 of them
record a round count, and **32 took two rounds or more**. Two took three.

We read the first review comment on each of those 32 pull requests. For 28 of
them the comment is public:

| Why the first round did not merge | Deliveries |
|---|---|
| The reviewer found no blocker or major issue, but a CI check was red | 23 |
| A CI check was red for a reason the reviewer traced to an unrelated flaky test | 1 |
| The reviewer found a real gap against the Issue | 4 |

So the second round was mostly the test suite disagreeing with a reviewer that
had passed the diff. 20 of those 23 were in the engine repository, where the
failing check was the macOS compatibility job 15 times and the main test job 5
times. The fixes were real code
changes, not reruns: in
[PR #2664](https://github.com/orbi-build/orbi/pull/2664) the second session
brought a function back under the repository's size limit, and in
[PR #2025](https://github.com/orbi-build/orbi/pull/2025) it fixed tests whose
fake did not match the call the code really makes. For a delivery where the
reviewer itself refused the diff twice, see
[What an autonomous coding agent does when it says no](/blog/what-autonomous-actually-means/).

The four real review findings all came from website tickets with precise
acceptance criteria:

- A quote linked to a person's profile instead of the post it came from
  ([PR #1241](https://github.com/orbi-build/orbi-website/pull/1241)).
- The pricing card opened on the yearly plan, so the first price a visitor saw
  was not the founding-member price the Issue asked for
  ([PR #1239](https://github.com/orbi-build/orbi-website/pull/1239)).
- A CSS change touched more than the one rule the Issue allowed
  ([PR #1114](https://github.com/orbi-build/orbi-website/pull/1114)).
- New headings failed the site's own test for search terms
  ([PR #1245](https://github.com/orbi-build/orbi-website/pull/1245)).

Size did not predict a second round. Adding a footer badge and fixing the
spacing under a button each took two rounds, while most engine changes merged
in one.

## What a second round costs

| Deliveries | Median tokens | Median cost | Median agent time |
|---|---|---|---|
| All 2,217 | 7.1M | $0.17 | 33m |
| The 32 public ones with 2+ rounds | 17.7M | $0.39 | 67m |

A second round roughly doubles the time and cost of a delivery. It still ends
in a merge with no human commit: all 32 merged with zero outside commits.

## Get the data

- [The data page](/data/) ([中文](/zh/data/)), recomputed after each merge.
- [latest.json](/data/latest.json) with every figure on the page.
- [deliveries.csv](/data/deliveries.csv), one row per public delivery.
- A frozen snapshot of each finished month under /data/YYYY-MM/.
- Every public delivery, with its Issue, PR and review comments, under
  [delivery records](/proof/).

If you run an agent that turns Issues into pull requests, we would like to see
your numbers next to ours.

## Related

How Orbi compares with GitHub's own agent on who merges is in [Orbi vs Copilot cloud agent](/compare/github-copilot-coding-agent/), and the checks that caught most second rounds are set up as described in [CI gates: what you put in CI is what Orbi guarantees](/guides/ci-gates/). The hosted version is [Orbi Cloud](/cloud/?ref=blog-merge-data).
