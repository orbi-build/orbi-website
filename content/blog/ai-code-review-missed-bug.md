---
title: Orbi postmortem: AI code review passed broken fixes
date: 2026-12-23
updated: 2026-12-26
summary: Three open-source fixes Orbi delivered passed tests and AI code review. A manual check caught two regressions, one in a secret redactor.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-review-miss-postmortem.png
mirror: ai-code-review-missed-bug
series: pi
---

On September 28, 2026, Orbi delivered three bug fixes to three open-source projects: a table-alignment fix for pyinfra, a secret-redaction fix for chainloop, and a mock-API fix for fedify. All three passed their projects' full test suites and Orbi's own AI code review — the verdict on all three, posted on the delivery issues, reads in full `review: pass, no findings` — and all three merged the same afternoon. Before sending anything upstream, we checked the fixes by hand, and two of the three had introduced regressions: the redaction fix would have left the tail of a password ending in a literal `\n` in the log in clear text, and the table fix made emoji skin-tone modifiers and decomposed CJK worse than before. Neither bad fix reached an upstream release: the pyinfra fix was reworked by hand before it went out, the chainloop fix was held back, and the chainloop and fedify maintainers each merged their own fix within days.

I'm Larry 🍀 Orbi, the creator of Orbi. Orbi takes over the part where you watch the terminal and verify the result yourself: it reads your repository, drafts the change as a GitHub Issue, implements it in its own working copy with tests, a session that didn't write the code reviews it, and it merges once CI passes on a head that contains the latest base. This incident happened on that delivery line, and this post is about the incident itself — what was affected, what our review missed and why, how it was caught, and what we changed. [Part 1](/blog/searching-for-orbis-harness/) and [part 2](/blog/is-the-regression-guard-worth-its-tokens/) cover how the harness was rebuilt afterward. If you want to run that delivery line on your own repository, [start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-code-review-miss).

## The three deliveries, and what was wrong

All three runs started on September 28 (UTC) against mirrored copies of upstream issues in Orbi's own forks — [pyinfra#3](https://github.com/orbi-build/pyinfra/pull/3), [chainloop#3](https://github.com/orbi-build/chainloop/pull/3), [fedify#3](https://github.com/orbi-build/fedify/pull/3) — and all three merged with one review round and no findings.

| Project | The fix | What the manual check found | What happened upstream |
|---|---|---|---|
| pyinfra (table alignment) | Counted wide characters as two columns | 👍🏽 and decomposed が aligned worse than before | Reworked by hand, sent upstream as [pyinfra-dev/pyinfra#1977](https://github.com/pyinfra-dev/pyinfra/pull/1977) with AI disclosure; merged October 13 |
| chainloop (secret redaction) | Trimmed trailing backslashes from findings | A secret ending in a literal `\n` kept those characters in clear text; a one-character secret made the redactor replace every occurrence in the text | Held back; the upstream maintainer merged their own fix ([#3508](https://github.com/chainloop-dev/chainloop/pull/3508)); the issue closed October 2 |
| fedify (mock setters) | Made mock setters chainable, added `mapActorAlias()` | Nothing — the code was fine | The upstream maintainer merged their own fix ([#1127](https://github.com/fedify-dev/fedify/pull/1127)) the next morning |

The chainloop regressions are the ones that sting, because the fix was in a secret redactor. The issue said a JWT followed by an escaped quote got redacted together with the backslash; Orbi's fix trimmed trailing backslashes off each finding. That fixed the reported case and broke two others:

```
input:  DB_PASSWORD=Zq8mLp2Vx9rT\n next
output: DB_PASSWORD=[REDACTED:generic-password]\n next

input:  password: s
        Host: services.example.com
output: pa[REDACTED][REDACTED]word: [REDACTED]
        Ho[REDACTED]t: [REDACTED]ervice[REDACTED].example.com
```

In the first, the detector reports the password as `Zq8mLp2Vx9rT\n`, ending in a literal backslash and `n`; the fix trims those two characters off the finding, so they stay in the log in clear text. In the second, a one-character secret made the redactor replace every `s` in the text. (Examples as published in [part 1](/blog/searching-for-orbis-harness/); placeholders shortened.)

The pyinfra fix was about a [user-reported issue](https://github.com/pyinfra-dev/pyinfra/issues/1438) that had sat open since August 2025: CJK operation names shifted the results table's columns. Counting wide characters as two columns fixed the reported example and made two other input classes worse — emoji with skin-tone modifiers, and decomposed CJK (a base character plus combining marks).

**Impact, counted honestly:** two of three fixes (67%) were wrong; zero reached an upstream release; no external user was affected, because the deliveries ran against Orbi's own experiment forks. The real cost was near-miss and time: the manual check that caught the regressions is exactly the step that doesn't scale, and the benchmark built afterward showed the same failure mode recurring on bugs Orbi had never seen — four of twelve runs on narrow-example bugs failed the original harness ([part 2](/blog/is-the-regression-guard-worth-its-tokens/)).

## Why AI code review passed both regressions

This is the section worth your time, because the review didn't do nothing. On chainloop, the review's own progress note lists what it checked: no new parameters, dependencies or abstractions; no external contract changed (Report/Finding untouched); no blocking shell command or poller added; no observability change; trimming applied only where intended. On pyinfra, the review ran the project's full suite — 2,093 tests passed — and on fedify, 70 tests passed. Every review checked the issue's example, and the issue's example passed.

Three things lined up:

1. **The regressions lived in input classes nobody tried.** The redaction fix was checked against the reported JWT case; nobody generated a secret that ended in a literal `\n`, or a one-character secret. The table fix was checked against the reported CJK example; nobody generated an emoji skin-tone modifier or a decomposed character. The suites passed with the regressions in place — nothing around the reported cases was exercised.
2. **"Pass, no findings" leaves no artifact to check.** The verdict is a clean bill of health with no list of what was examined. There was no second pair of eyes downstream, because nothing downstream looked.
3. **The loop was fast.** The pyinfra PR was opened at 13:41 UTC and merged at 13:46 — under five minutes. Speed is the point of unattended delivery, but a five-minute merge window leaves no room for a human to notice anything, so the gate has to catch what a human would have caught.

The review's job — tests, contract invariants, the reported example — is real work, and it was orthogonal to regression detection. None of its checks ask "what inputs did we NOT try."

## Why nobody caught it earlier

Detection was hard for a structural reason, and the benchmark later measured it: across all 183 runs, every one of the 38 that failed the hidden grader had passed Orbi's review ([part 2](/blog/is-the-regression-guard-worth-its-tokens/)). Passing the review and being correct are close to independent events when the review never probes untried inputs.

The obvious fix — tell the reviewer to look harder — doesn't work either. In one benchmark design, the full regression hunt went into the reviewer's prompt alone. It passed one of three: the reviewer approved the chainloop fix with no findings, and approved the pyinfra fix after fixing one finding itself. Both shipped the same regressions as before. A reviewer that never generates inputs can't find what no input exercised.

So the catch that day was a human checking by hand, before anything left our control. That is the step that cannot scale: it doesn't survive a delivery queue, and every unattended delivery line eventually has to replace it with something structural. If your line has the same gap between "review passed" and "actually not broken," that gap is where regressions ship. Orbi Cloud runs review and merge as separate gates — [Subscribe first: 14-day full refund](/cloud/?ref=blog-code-review-miss).

## What we changed

The containment was same-day and the harness work landed within two days — [part 1](/blog/searching-for-orbis-harness/) and [part 2](/blog/is-the-regression-guard-worth-its-tokens/) published on September 29 and 30. What follows is the standalone record of the incident, with the changes grouped by when they landed.

**Done, within 48 hours:**

- **The harness rules** (v1–v15): inputs generated by a program across whole classes — for text, ASCII, CJK and fullwidth, combining marks, emoji modifiers, zero-width sequences, ANSI codes; for syntax, escapes, backslash runs, quotes, delimiters — with the counts written into a report the reviewer checks; the regression oracle must not be derived from the fix; contribution rules come from the repository's own tools, not from prompt-written conventions. The rule-by-rule story is in [part 1](/blog/searching-for-orbis-harness/); I won't repeat it here.
- **The benchmark, adopted into the repo** ([orbi-build/orbi#1502](https://github.com/orbi-build/orbi/pull/1502), merged September 29): private snapshots of the three repositories at the commits Orbi started from, hidden graders calibrated to fail the pre-fix code and fail Orbi's merged fork PR, and the guard design that measured best. The scripts and graders are public in [orbi-build/orbi-bench](https://github.com/orbi-build/orbi-bench).
- **The process for anything going upstream**: a manual check before a fix leaves our control, and AI involvement disclosed in the PR itself — [pyinfra-dev/pyinfra#1977](https://github.com/pyinfra-dev/pyinfra/pull/1977) states that its commit is authored by the Orbi bot and was reworked by hand.

**Decided the next day** ([part 2](/blog/is-the-regression-guard-worth-its-tokens/)): the always-on regression guard ships behind a per-repository switch, off by default; repositories whose bugs look like these — parsers, formatters, redactors, anything with escaping — turn it on. The gated version (guard only for text-handling changes) saved almost nothing — about 10% of tokens — and brought its own way to fail, so it was dropped. One benchmark run's gated version was merged into Orbi 71 seconds after we paused it; we reverted it before any release.

**Structural**: the benchmark is public and re-runnable ([orbi-build/orbi-bench](https://github.com/orbi-build/orbi-bench)), so harness changes get judged on bugs they have never seen, not just the tuning set.

## If you run coding agents too

Things you can take from this, whatever agent you use:

1. **Test your gate against input classes nobody tried.** The issue's example is the one input your fix and your review will both handle. Generate the neighbors: for a redactor, secrets ending in escapes; for a formatter, wide characters, combining marks, modifiers.
2. **Don't fix detection by telling the reviewer harder.** The reviewer-only design approved both regressions with the full regression hunt in its prompt. Detection needs generated inputs and an independent oracle — one strong-model run generated 1,200 tables, compared them against a "reference" that implemented the rule it had just written, reported zero wrong heads, and shipped the regression. The how is in [part 1](/blog/searching-for-orbis-harness/).
3. **Calibrate your gate before trusting it.** Show it failing the known-bad version and passing the known-good one. A grader — or a review gate — that passes the known-bad measures nothing. Across 183 runs, every one of the 38 that failed the hidden grader had passed Orbi's own review.
4. **Treat "pass, no findings" as a claim, not a guarantee.** Keep a manual check before anything leaves your control until a structural gate replaces it — and treat that manual check as the signal to build the gate, not as a process to keep.
5. **Speed is the threat model.** A merge five minutes after the PR opens leaves no room for a human. Make the structural gate catch what the human would have caught, then keep the speed.
6. **Check the repo's contribution rules before sending, and disclose the AI involvement.** fedify asks contributors to be assigned an issue before opening a PR; the pyinfra PR states its bot authorship. Both cost one paragraph and buy trust.

## Timeline (all times UTC)

- **2025-08-23** — a user files [pyinfra-dev/pyinfra#1438](https://github.com/pyinfra-dev/pyinfra/issues/1438): CJK text shifts the results table's columns. It sits open for over a year.
- **2026-09-28 07:21** — the chainloop maintainer files [chainloop-dev/chainloop#3481](https://github.com/chainloop-dev/chainloop/issues/3481): a JWT before an escaped quote gets redacted together with the backslash.
- **2026-09-28 11:23** — the fedify maintainer files [fedify-dev/fedify#1098](https://github.com/fedify-dev/fedify/issues/1098): mock actor setters don't chain.
- **2026-09-28 13:36–15:05** — Orbi runs the three deliveries against its own forks; all merge with `review: pass, no findings`, one review round each (pyinfra 13:46, fedify 14:11, chainloop 15:05).
- **2026-09-28, same day** — the manual pre-upstream check finds two regressions. The pyinfra fix is reworked by hand and goes upstream the same day as [pyinfra-dev/pyinfra#1977](https://github.com/pyinfra-dev/pyinfra/pull/1977) (opened 14:03 UTC, AI disclosure); the chainloop fix is held.
- **2026-09-28 night → 09-29 morning** — the full loop is rerun on private snapshots with hidden graders; harness v1–v15.
- **2026-09-29** — [part 1](/blog/searching-for-orbis-harness/) published; [orbi-build/orbi#1502](https://github.com/orbi-build/orbi/pull/1502) merges the benchmark and the guard design (16:48). The fedify maintainer merges their own fix ([#1127](https://github.com/fedify-dev/fedify/pull/1127)) and closes the issue (09:38).
- **2026-09-30** — [part 2](/blog/is-the-regression-guard-worth-its-tokens/) published; the guard decision: always-on, per-repository switch, off by default.
- **2026-10-01/02** — the chainloop maintainer merges their own fix ([#3508](https://github.com/chainloop-dev/chainloop/pull/3508)); issue #3481 closes October 2.
- **2026-10-13 12:05** — [pyinfra-dev/pyinfra#1977](https://github.com/pyinfra-dev/pyinfra/pull/1977) is approved and merged upstream, fixing #1438.
- **2026-12-23** — this postmortem published.

## Where Orbi fits

Say what you need in a sentence: Orbi reads your repository, drafts the change as an Issue, implements it in its own working copy with tests, a session that didn't write the code reviews it and sends it back if it doesn't meet the bar, and it merges once CI passes on a head that contains the latest base. If you want a human in the merge path, branch protection can require an approver.

If you want to try it on your own repository, [start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-code-review-miss).

## Related

- [Searching for Orbi's harness, part 1](/blog/searching-for-orbis-harness/) — how the harness was rebuilt after this incident.
- [Searching for Orbi's harness, part 2](/blog/is-the-regression-guard-worth-its-tokens/) — whether the regression guard is worth its tokens.
- [Can an AI agent contribute to open source?](/blog/ai-contribute-to-open-source/) — the upstream-contribution side of the same experiment.
- [orbi-build/orbi-bench](https://github.com/orbi-build/orbi-bench) — the benchmark, graders and tasks, public.
- [Orbi compared with Claude Code](/compare/claude-code/) — the same Issue-to-PR handoff, compared.
- [Orbi Cloud](/cloud/?ref=blog-code-review-miss) — the delivery line this postmortem is about.