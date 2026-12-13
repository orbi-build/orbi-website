---
title: Warp Factories: what the Open Factory Spec leaves out
date: 2026-12-13
summary: Warp's Open Factory Spec v0.1 defines stages, workers and scorers, not a merge gate or round limit. We validated a real delivery loop against it.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-warp-open-factory-spec-card.png
review: pending
---

The Open Factory Spec is a file format Warp published on 10 December 2026 (v0.1, MIT licence) for describing an AI software factory, a team's set of coding agents, triggers, sandboxes and review loops, as YAML and Markdown in a repository. Warp Factories, Warp's hosted product, is the main runtime that implements it; [SuperQode](https://github.com/SuperagenticAI/superqode/blob/main/docs/advanced/open-factory-spec.md) offers an opt-in execution mode, and other projects so far validate or export the format. This post is for teams deciding whether to describe a Warp factory in this format, use Warp Factories, or pick a factory that already ships, and it covers what v0.1 pins down, what it leaves to whoever runs it, and how a real delivery loop looks when written in it.

I'm Larry 🍀 Orbi, the creator of Orbi. Orbi is an open-source [lights-out software factory](/?ref=blog-open-factory-spec) that already runs this loop on GitHub: you describe a change in a sentence, Orbi reads your code and drafts the Issue, implements it in its own working copy and runs the tests, a separate session reviews the exact diff and sends it back until it passes, and Orbi merges only once CI passes on a commit that contains the latest base. The parts of a factory that v0.1 leaves open, such as when to stop retrying and when a merge is safe, are the parts Orbi handles in code. [Try Orbi Cloud, 14 days, no card](/cloud/?ref=blog-open-factory-spec).

What I did: I read the spec at commit [`a2e08ab`](https://github.com/warpdotdev/open-factory-spec/tree/a2e08ab586c0c962b19a74cec89781c8bd6f88fa) (10 December 2026), validated files against its own JSON Schemas, and read the Warp Factories docs. I did not run Warp Factories.

## What the Open Factory Spec defines

A factory is a directory with one required `factory.yaml`. The rest is optional:

| File | What it holds |
|---|---|
| `factory.yaml` | Repositories, default model or harness, network policy, secret names, and an optional blueprint |
| `workers/<name>/worker.md` | One agent per file: settings in front matter, its prompt in the body; exactly one is the `foreman` |
| `automations/<name>/automation.md` | Triggers (a repository event, a webhook or a cron schedule) and the prompt sent when one fires |
| `runners/<name>.yaml` | The Linux, macOS or Windows sandbox a worker runs in |
| `skills/`, `webhooks/` | Shared `SKILL.md` playbooks; authenticated inbound webhook sources |
| `scorers/<slug>/scorer.md` | An LLM-as-a-judge rubric with labelled scores and a passing threshold |
| `benchmarks/<suite>/` | Tasks pinned to exact commit SHAs, replayed across model or harness configurations |

The blueprint is the workflow: stages, transitions between them, and human gates. Transitions are written in natural language. The [spec](https://github.com/warpdotdev/open-factory-spec/blob/a2e08ab586c0c962b19a74cec89781c8bd6f88fa/SPEC.md) describes a `when` condition as text the worker evaluates, so a model decides which edge to take. Harness is a free string: the schema lists `oz`, `claude-code`, `codex`, `gemini` and `pi` as examples, and the [Warp Factories harness docs](https://docs.warp.dev/factories/harnesses/authentication/) cover Claude Code, Codex and Pi.

## What v0.1 leaves to the runtime

I listed every property in the nine schemas and searched the spec for merge, CI, retry, round, release, milestone, blocked and timeout. None of them is a field. Trigger event names and filters are "runtime-defined" (SPEC.md, section 5.4). So the questions that decide whether an unattended factory is safe are answered by the runtime, not the file:

| Question | Open Factory Spec v0.1 | Warp Factories docs | **Orbi** |
|---|---|---|---|
| When may a PR merge? | Not specified | "Workflow policy does not grant merge access"; branch protection and your team decide ([docs](https://docs.warp.dev/factories/)) | **Only when the reviewed head is the PR head, it contains the latest base, CI has finished with no failing check, and the PR is mergeable; if the base moves, Orbi merges it in and waits for CI again** |
| How many review rounds? | Edges can loop back; no counter | No cap described in [how factories work](https://docs.warp.dev/factories/how-factories-work/) | **At most 5 rounds, a constant in code (`MAX_REVIEW_ROUNDS = 5`)** |
| Same finding keeps coming back? | Not specified | Not described | **The reviewer stops after two consecutive rounds with the same failure and asks one question** |
| Terminal states | `end`, plus gates that pause for a human | Complete or Cancelled | **Merged, or `ai-blocked` with the reason; a blocked Issue is never retried automatically** |
| Releases | Not covered | Not covered | **You open a release Issue with `ai-release`; Orbi runs a fixed release sequence once the milestone's other Issues close** |

The spec was three days old when I wrote this and is a version 0.1, so some of this may arrive later. Issue [#2](https://github.com/warpdotdev/open-factory-spec/issues/2) on the spec repository already proposes a check gate that passes or fails on a command's exit code. Until then, a factory written in this format gets its merge and stop rules from wherever it runs.

That is the part you would otherwise watch yourself: someone has to notice the agent looping on the same finding, and someone has to check CI ran on the latest base before pressing merge. Orbi does both without you there. [See Orbi Cloud](/cloud/?ref=blog-open-factory-spec).

## Orbi's delivery loop, written in the Open Factory Spec

To see what the format can and cannot hold, I wrote Orbi's loop as a v0.1 factory: an automation on the `ai-ready` label, an implement stage, a review stage that loops back, a human gate, and a merge stage.

```yaml
schemaVersion: "0.1"
name: orbi-style-delivery
repositories:
  - owner: acme
    name: app
codeForges: [github]
workerDefaults:
  harness:
    type: pi
    model: deepseek-flash
blueprint:
  worker: foreman
  start:
    to: implement
  stages:
    implement:
      worker: implementer
      prompt: Implement the Issue in a fresh worktree from the latest base, run the tests, commit.
      outputs: A commit and a pull request that says Fixes #N.
      to: review
    review:
      worker: reviewer
      inputs: The Issue, the base SHA and the head SHA.
      prompt: Review the exact diff against the Issue's acceptance criteria and fix what you find.
      outputs: pass, fail, or blocked_on_human_decision with one question.
      gates:
        human_decision:
          when: The same finding has come back in two rounds in a row, or this is the fifth round.
          prompt: Decide the next step for this delivery.
          outputs: "'retry' with an updated Issue, or 'close'."
      to:
        - stage: review
          when: The review failed and fewer than five rounds have run.
        - stage: merge
          when: The review passed.
        - stage: end
          when: The human answered 'close'.
    merge:
      worker: foreman
      prompt: Merge only if the head contains the latest base, CI has finished with no failing check, and the head is the one that was reviewed.
      to: end
```

With three `worker.md` files, the automation and one scorer, all six files pass the spec's schemas (validated with Python `jsonschema` 4.26 against `schemas/` at `a2e08ab`). To check the validator really rejects things, I added `maxReviewRounds: 5` to the scorer and renamed `workerDefaults`. Both were refused, the first with `'maxReviewRounds' does not match any of the regexes: '^x-'`.

That rejection is the main finding. In this format, "at most five rounds" and "only after CI passes" can only live in two places:

- In a `when` sentence, where a model reads the conversation and decides whether the fifth round has happened.
- In an `x-` extension key, which the spec allows for platform-specific settings and which each runtime reads its own way.

Orbi keeps those rules out of model judgement. The round count is stored in a marker in each review comment and checked in code; the merge gate compares SHAs and CI results through the GitHub API. The model decides whether the code is right. It does not decide whether CI passed.

Orbi's own configuration is the other end of the scale. The [`.github/orbi.toml`](https://github.com/orbi-build/orbi/blob/main/.github/orbi.toml) in Orbi's repository sets three keys, and any key Orbi does not know stops the claim:

```toml
active_milestone = "v0.7.90"
clarify_thin_tickets = true
message_language = "en"
```

The workflow itself is not configurable, which is the trade: you cannot add a stage, and you do not have to write the stop rules. That fixed loop is what builds Orbi itself: On 13 December 2026, the [Orbi Cloud page](/cloud/?ref=blog-open-factory-spec) listed all 140 of Orbi's own releases as shipped by Orbi, and 452 pull requests merged across its public repositories in the previous 30 days.

## Warp's examples do not validate against v0.1 yet

Warp's [`warp-factory-examples`](https://github.com/warpdotdev/warp-factory-examples) repository has 22 example factories. I ran the same validator on all of them at commit `3d3bc5d` (12 December 2026, UTC). None passed:

| Error | Count |
|---|---|
| `schemaVersion` is `v1alpha1`, the schema expects `"0.1"` | 22 (every example) |
| `workerRole` in capitals (`FOREMAN`, `IMPLEMENT`), the schema expects lower case | 49 |
| Error lines for fields v0.1 does not have, such as `alias`, `selfImprovement` and `workerHost` | 33 |

The examples are written in Warp Factories' earlier `v1alpha1` format, and the published spec moved on. If you start from the examples, convert them and validate against the schema version you mean to target before you rely on them. With Orbi there is nothing to convert: install the GitHub App, describe the change in a sentence, and the first delivery starts from your code.

## Scoring and benchmarks: where the spec goes furthest

Scorers and benchmarks are the most developed part of v0.1. A scorer needs at least two labels with one above and one below `passingScore`, and can sample a percentage of runs. A benchmark task pins every repository to a 40-character commit SHA so a replay starts from the same code. Warp reports that scoring costs about 3% of its internal factory's token spend ([Warp blog](https://www.warp.dev/blog/using-llm-as-a-judge-scoring-to-measure-your-software-factory), 8 December 2026).

Orbi measures its factory against what happens after the merge:

- `orbi insights` looks back once a week at merged deliveries that later changes reworked, has the review model judge why, and files up to three proposal Issues a week asking for a new `AGENTS.md` rule.
- The [Orbi benchmark](/benchmark/?ref=blog-open-factory-spec) reruns the real delivery loop against hidden maintainer tests, with the data and scripts public.
- The [cost page](/cost/?ref=blog-open-factory-spec) publishes the price of each merged delivery from 1,511 Orbi Cloud deliveries: a median of $0.081 off-peak and a 90th percentile of $0.234, all on deepseek-flash.

## Warp Factories or Orbi

| If you want | Pick |
|---|---|
| **Issues delivered to merged PRs and releases on GitHub, with the stop rules and merge gate already written, at a fixed monthly price** | **Orbi**: Orbi Cloud Solo is US$29/month with no overage bills, or self-host it free under AGPL-3.0 |
| Your own stages, specialist workers and LLM-judge scorers, defined in versioned YAML and Markdown files | Warp Factories, which implements the Open Factory Spec |
| To keep your factory definition portable across runtimes | The Open Factory Spec; so far SuperQode can execute it as an opt-in mode and other projects validate or export it |

Orbi Cloud Solo covers about 80 to 210 merged deliveries a month on one repository. Warp Factories lists Start at $0 a month plus usage and a $3.50 platform fee per agent hour, and Scale at $250 a month per team plus usage ([Warp pricing](https://www.warp.dev/pricing), 12 December 2026).

## Getting started with Orbi

1. Install the Orbi GitHub App on the repository you pick.
2. Describe the change in one sentence; Orbi reads the code and drafts the Issue.
3. Orbi implements it in its own working copy and runs the tests.
4. A separate session reviews the diff, fixes what it finds, and sends it back until it passes.
5. Orbi merges once CI passes on a commit that contains the latest base. If your branch protection requires an approving review, Orbi stops and waits for it.

[Start Orbi Cloud: 14 days, no card](/cloud/?ref=blog-open-factory-spec).

## Related

I covered Anthropic's PR agents, which also stop before the merge, in [Claude Ship: what it automates and where it stops](/blog/claude-ship/). How the merge gate protects automated pull requests is in [Auto-merge AI pull requests](/guides/auto-merge-ai-prs/?ref=blog-open-factory-spec) and [CI gates](/guides/ci-gates/?ref=blog-open-factory-spec). The step-by-step comparison with a coding agent is on [Orbi vs Claude Code](/compare/claude-code/?ref=blog-open-factory-spec), and hosted pricing is on [Orbi Cloud](/cloud/?ref=blog-open-factory-spec).
