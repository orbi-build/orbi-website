---
title: What Is Spec-Driven Development with Claude Code?
date: 2026-12-30
summary: Spec-driven development with Claude Code, measured on a fixture repo: copy the spec prompts, run headless commands, and compare control runs with Spec Kit.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-spec-driven-development-claude-code-card.png
review: pending
---

Spec-driven development with Claude Code means writing a specification first and letting the AI write the code against it, so the shared source of truth for you and the agent is the spec, not the prompt. This guide is for developers who want to run spec-driven development in Claude Code but do not know what belongs in the spec, or how to hand the finished work to an unattended agent. This guide runs the whole workflow on a small fixture repo (two functions, three tests) and gives you the copyable prompts, the spec structure, and the numbers from one main run, two control runs, a Spec Kit run, and an Issue-drafting run.

I'm Larry 🍀 Orbi, the creator of Orbi. Orbi carries a change all the way to a merged pull request: you describe it in a sentence, or hand over a finished spec, and Orbi reads your code and drafts the Issue, implements it in its own working copy and runs the tests, a separate session reviews the delivery and sends it back for repair when it falls short, and it merges only once CI passes on a commit that includes the latest base. Releases are separate and human-triggered: you open a release Issue and apply the `ai-release` label. Once the spec's acceptance criteria are written down, they can become an Issue that Orbi delivers without you watching. [Subscribe to Orbi Cloud — subscribe first, 14-day full refund](/cloud/?ref=blog-specsdd).

## At a glance

| What you want | Path | What it costs and who verifies |
|---|---|---|
| Hand over a change and get a reviewed, merged pull request without watching a terminal | **[Orbi Cloud](/cloud/?ref=blog-specsdd)** | Solo US$29/month, US$14.50/month for founding members (50% off forever, 6 founding spots); the first sample task is free; 14-day full refund on the first subscription; a separate review session and CI gate the merge |
| Let Claude Code draft the spec from your prompt, then run it headless step by step | Prompt-drafted spec + `claude -p` | Runs on your own Claude plan or API key; you run the tests, read the diffs, and open any Issues yourself |
| Follow a ready-made specification workflow with documented artifacts | GitHub Spec Kit (`specify` CLI + `/speckit-*` commands) | Open source; on the same fixture it produced a passing implementation in 83 seconds (sum of the four run durations); you read the diff yourself |

## What spec-driven development with Claude Code means

Martin Fowler's survey of spec-driven development tools defines it plainly: writing a spec before writing code with AI, and the spec becomes the source of truth for the human and the AI ([sdd-3-tools](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html)). GitHub's Spec Kit README describes the same idea from the tooling side: an open-source toolkit that gives AI coding agents structured processes, reusable templates, and generated spec, plan, and task files ([github/spec-kit](https://github.com/github/spec-kit)).

In practice, with Claude Code, that means the spec is a file in the repository: behavior, examples, acceptance criteria, and an explicit out-of-scope list, and every later prompt points at that file instead of a paragraph of chat history the agent may or may not still be following.

## How the tests were run

All numbers in this article come from runs on 30 December 2026 (+08), on Linux with Node v22.23.1. There are four sets: the three-step main run, two control runs without a spec, the four-step Spec Kit run, and the 91-second Issue-drafting run. The fixture is a small ESM package, `report-export`, whose `src/report.js` exports `summary(rows)` and `toText(rows)`, with three passing tests in `src/report.test.js`. The agent is Claude Code 2.1.353 in headless mode (`claude -p`), pointed at `deepseek-flash` through `ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic`. That is not an Anthropic official model; the same wiring was used in the [Codex vs Claude Code](/blog/codex-vs-claude-code/) comparison, and results on an official model may differ. Every run used an isolated `HOME` and `CLAUDE_CONFIG_DIR` so no user-level configuration leaked in, and each run was wrapped in `timeout 900`. Both control runs used the same isolated environment; the clear-requirement control used the same tool list as the main runs, and the vague-requirement control was additionally allowed `Bash(node)`.

The requirement used in the three steps of the main run, verbatim: "the weekly report must be exportable as CSV. Add a function toCSV(rows) in src/report.js. Each row is { name, amount }. The first output line is the header \"name,amount\". A field that contains a comma, a double quote, or a newline is wrapped in double quotes, and double quotes inside it are doubled. Empty input returns only the header line. summary and toText must not change, and existing tests must not be modified. New tests for toCSV must be added and npm test must pass."

## The headless permissions trap

One trap I hit when wiring `claude -p` into a script. Under default permissions, Claude Code refused to write `PONG.md` when asked, and still exited with code 0. The headless run prints a JSON result; in it the refusal shows as `may_change: 1` under `tool_calls.refused`, and the message reads "the write request was declined", but the process status said success.

The fix is to grant the permissions explicitly:

```bash
claude -p "Create a file named PONG.md in the repository root containing exactly the text pong-sdd-7f and nothing else. Do not commit." \
  --permission-mode acceptEdits \
  --allowedTools "Write,Bash(cat)"
```

With those flags the same request wrote the file in 4 seconds. For the implementation runs below, the tool list was `Write,Edit,Read,Bash(npm test),Bash(git diff),Bash(git status),Bash(cat),Bash(ls)`: only the permissions the task needs. In an unattended pipeline there is nobody to tap approve: what the agent may change is decided by `--allowedTools`. The three-step path above has no review step; when you hand work to Orbi, a separate review session checks the result. According to the Orbi Cloud page and the open-source delivery code, Orbi's runner works the same unattended way: Pi is driven headless with `--print`, so there is no interactive approval step. Its engine is Pi, Earendil's open-source coding agent, not Claude Code: [subscribe first, 14-day full refund](/cloud/?ref=blog-specsdd).

## Three steps: spec, tasks, implementation

### Step 1: write the spec

Copy this prompt; it produced the run below:

```text
Read src/report.js and src/report.test.js first. Then write a specification
for the following requirement as a new file spec.md in the repository root.

Requirement: <the one-paragraph requirement above>

The spec.md must state observable behaviour and acceptance criteria only
(what a user or a test can check), plus an explicit "Out of scope" list. No
implementation details, no code. Keep it under 60 lines.
```

The agent wrote `spec.md` in 7 seconds. Its structure is the template worth copying:

- **Purpose:** one sentence naming the function and file.
- **Inputs:** the shape of `rows`.
- **Observable behaviour:** every rule a test can check, with a five-row examples table (in the table, `\n` means an actual newline):

  | Input rows | Output |
  | --- | --- |
  | `[]` | `name,amount` |
  | `[{ name: "a", amount: 10 }, { name: "b", amount: 5.5 }]` | `name,amount\na,10\nb,5.5` |
  | `[{ name: "Doe, Jane", amount: 3 }]` | `name,amount\n"Doe, Jane",3` |
  | `[{ name: 'say "hi"', amount: 2 }]` | `name,amount\n"say ""hi""",2` |
  | `[{ name: "line1\nline2", amount: 1 }]` | `name,amount\n"line1\nline2",1` |

- **Acceptance criteria:** five checkable items: the function is exported and behaves as described, new tests cover the examples, existing tests are unchanged, `summary` and `toText` keep their behaviour, `npm test` passes.
- **Out of scope:** seven explicit exclusions: no configurable delimiters or line-ending options (CRLF, BOM), no quoting of fields with leading or trailing whitespace, no validation of missing or null fields, no currency or locale formatting of amounts, no CSV parsing or round-tripping or file-system access, no spreadsheet formula-injection protection, and no changes to `summary` or `toText`.

Before Step 2, read the generated `spec.md` and correct it: this is where the decisions get settled. In these runs the draft passed as written because the requirement had already settled them; on a change with open decisions, this is the step where you make them.

### Step 2: break the spec into tasks

```text
Read spec.md. Write tasks.md in the repository root: an ordered implementation
checklist that turns the spec into small steps. Each task must be independently
checkable (which file changes, which test proves it). No code in tasks.md.
Maximum 10 tasks.
```

In 8 seconds this produced 8 tasks, each with three lines (**Files**, **Tests proving it**, **Done when**); the last of them verifies that the old test file has no diff and the full suite passes. The output is a code-free checklist that someone can walk down and verify one item at a time.

### Step 3: implement against the spec

```text
Read spec.md and tasks.md in the repository root. Implement the requirement
exactly as specified. Follow the tasks in order. Add the new tests for toCSV
that the spec requires. Do not modify existing tests, summary, or toText.
Do not commit or push; leave the change in the working tree. When done, run
npm test and report the result.
```

The implementation run took 7 seconds and produced this core of `src/report.js` (the diff adds 16 lines; the 15-line core is shown):

```js
function quoteField(value) {
  const field = String(value);
  if (/[",\n]/.test(field)) {
    return `"${field.replace(/"/g, '""')}"`;
  }
  return field;
}

export function toCSV(rows) {
  const lines = ['name,amount'];
  for (const row of rows) {
    lines.push(`${quoteField(row.name)},${quoteField(row.amount)}`);
  }
  return lines.join('\n');
}
```

It quotes exactly the three characters the spec lists and did not invent extra handling for `\r`; the changed-file list from `git status` did not include `src/report.test.js`. `npm test` came back 19/19: 3 old tests plus 16 new ones, all in a new `src/toCSV.test.js`.

That path still needs a person at the end: you verify the test result, read the diff, and commit and open the PR yourself. Orbi takes over the checking and the merge: implementation, tests, and a separate review happen in one pass, with the merge gated on CI passing on the latest base ([subscribe first, 14-day full refund](/cloud/?ref=blog-specsdd)).

## When you can skip the spec, and when you can't

Two control runs: one with a clear requirement and no spec, one with a vague requirement and no spec.

**Clear requirement, no spec.** A one-paragraph requirement describing the same task — same rules, wording slightly different from the spec-run prompt — dropped straight into a clean copy with no `spec.md`: the agent implemented `toCSV` correctly and `npm test` passed 7/7. The difference is in test discipline and boundary handling. It wrote only 4 new tests, against 16 with the spec, in a separate `test/` directory (one re-checks `summary` and `toText`, three cover `toCSV`), and left `src/report.test.js` untouched, as the requirement demanded. It also added `\r` to the quoting rule on its own initiative. Handling `\r` would be reasonable; the problem is that nobody signed off on it, so the diff shows the addition but not whether you wanted it.

**Vague requirement.** One line, no spec: "The weekly report should be exportable. Make it so." The agent also finished with a passing suite (8/8), but it made every undecided choice for you: it invented a `toJSON(rows)` function, built an `exportReport(rows, format)` dispatcher for CSV, JSON and text, added an error path for unknown formats, and modified the existing test file (+34/−1 lines): the one deleted line is the old import, widened to include the new functions; the old assertions stayed. None of that was asked for, and nobody reviewed those decisions.

The judgment method: check whether every decision in your requirement is already settled, including boundaries you did not think of. The clear control settled the format and the edge cases it named, but left `\r` open and the agent filled the gap on its own. If everything is settled you can skip the spec and prompt directly; if anything is left open, the agent will decide for you, and the spec is where you settle those decisions before anything is implemented.

## The Spec Kit route

If you would rather not draft the spec with a prompt, GitHub's Spec Kit provides the whole workflow as a ready-made process, and it works as a reference pipeline for what a full specification workflow looks like. Install and initialize (measured with `specify` 1.5.1):

```bash
uv tool install specify-cli
specify init --here --force --non-interactive --integration claude
```

Then four slash commands through Claude Code, driven headless with `claude -p`, one command per step: `/speckit-specify <requirement>` → `/speckit-plan` → `/speckit-tasks` → `/speckit-implement`. On a clean copy of the same fixture, with the same isolated environment; the allowed list was the implementation step's minus `git diff`, plus `mkdir` and `node --test`; the implement step added `git diff` back. The four steps took 18, 16, 17, and 32 seconds, 83 seconds in total, and finished with `npm test` at 14/14 (3 old tests plus 11 new) and the old test file unchanged.

The cost is artifact volume: Spec Kit writes a `specs/001-csv-report-export/` directory holding `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/report-api.md`, and `tasks.md`, plus checklists and a quickstart. Both paths run the whole workflow: the prompt path in 22 seconds (7+8+7), Spec Kit in 83 (18+16+17+32). What Spec Kit adds is four extra files to review (plan, research, data model, contracts), plus checklists and a quickstart. Use it when the task is large enough to justify that; use the prompt path when it is not.

## Handing the spec to Orbi

The last manual step is writing the task up as a ticket an unattended agent can deliver. The `write-ai-ready-issue` skill from the Orbi repository's Claude Code plugin does exactly that: it reads the repository and the current session's conversation and drafts an Issue with Background, Acceptance, and Out of scope, plus a Current state section when the tree already has changes; each acceptance item is a WHEN/THEN line checkable inside the repo. Current state is background for the human; Orbi starts from a clean copy of the base and does not use local uncommitted changes. Orbi is an alternative entry, not a step you run after step 3: it replaces the implement, review, and merge work. This run measured the skill on the fixture that already had the uncommitted `toCSV` changes, and only drafted the Issue; it took 91 seconds. The Issue still described the requirement from scratch, because Orbi implements in its own copy:

```text
## Acceptance

- WHEN `toCSV([])` is called, THEN it returns exactly `name,amount`, with no
  trailing newline.
- WHEN `toCSV(rows)` is called with rows, THEN the output is the header
  `name,amount` followed by one line per row in input order, lines separated
  by a single `\n` ...
- WHEN a `name` or `amount` field contains a comma, double quote, or newline,
  THEN that field is enclosed in double quotes with every inner double quote
  doubled ...
```

It also noticed, on its own, that the working tree already contained uncommitted `toCSV` code and an untracked test file, and recorded that in the Issue's Current state section.

Install the plugin with two commands:

```bash
claude plugin marketplace add orbi-build/orbi
claude plugin install orbi@orbi
```

That loads the `write-ai-ready-issue` skill plus the `/orbi:ship` and `/orbi:status` commands. On a repository connected to Orbi Cloud, `/orbi:ship` runs the skill on the current task and, after you confirm, creates the Issue with the `ai-ready` label; `/orbi:status` lists that repository's Orbi delivery Issues and their states. I did not test the actual Issue-creation step of `/orbi:ship`.

Orbi's delivery engine is Pi, a separate open-source coding agent from Earendil (not Claude Code), and the plugin's job ends at writing the Issue and handing it to Orbi, which claims it, implements it on its runner, and opens a pull request that a separate review session checks before CI-gated merge.

## Which should you choose

- **Want the change delivered without sitting through it:** say what you want in a sentence; **Orbi** reads your code and drafts the Issue with checkable acceptance criteria, implements it in its own working copy, a separate session reviews it, and CI gates the merge. Put a finished `spec.md` in the repo and run `/orbi:ship`; the skill turns it into the Issue's acceptance criteria.
- **Requirement already decided end to end, small task:** skip the spec, prompt Claude Code directly, but budget for reading the diff and running the tests yourself.
- **Requirement leaves decisions open, or the change touches behavior others depend on:** write the spec first. The spec run produced 16 new tests; the clear control produced 4.
- **Large task, team conventions, documented artifacts wanted:** Spec Kit's four-command pipeline, accepting the extra files to review.


## FAQ

### Do I have to write a spec first for spec-driven development with Claude Code?

By definition, a spec comes first. But the clear-requirement control run passed without one: when the requirement itself settles every decision, prompting directly works. Write the spec when the requirement leaves open decisions: the vague-requirement run showed the agent inventing formats and dispatchers and editing existing tests to accommodate them, with no human sign-off on any of it.

### Spec Kit or prompting Claude Code step by step?

Spec Kit (measured at 1.5.1) when the task is big enough to justify its `specs/001-*/` artifact set; the three-step prompt path when you want observable behavior, an examples table, and an out-of-scope list in one file, or when the change stays inside one or two files. Both produced passing implementations on the same fixture.

### What should I watch out for running Claude Code headless?

Permissions and isolation. Default permissions decline file writes while still exiting 0, so pass `--permission-mode acceptEdits` with an explicit `--allowedTools` list, and run with an isolated `HOME`/`CLAUDE_CONFIG_DIR` so personal configuration doesn't change results.

### Which model were these runs on?

`deepseek-flash` through Claude Code's Anthropic-compatible endpoint, not an Anthropic official model. I only measured this model; I don't know how outputs vary on others.

### Does Orbi run Claude Code?

No. Orbi's delivery runs on Pi, Earendil's open-source coding agent. The Claude Code plugin's job ends at creating the Issue; Orbi claims it, implements it, reviews it in a separate session, and merges when CI passes on the latest base.

## Start with one sentence

If you would rather not sit through any of this yourself, there is an unattended version: it replaces the implement, review, and merge work and writes the acceptance criteria straight into the Issue. There are two entries: hand Orbi Cloud one sentence describing the change, or install the Claude Code plugin and run `/orbi:ship`, where the skill drafts the Issue with the `ai-ready` label for your approval. Orbi only claims Issues labeled `ai-ready`.

1. Subscribe; the first subscription carries a 14-day full refund.
2. Pick the repos Orbi may see; it reads nothing else.
3. Say what you want in a sentence, or put a finished `spec.md` in the repo and run `/orbi:ship`.
4. Orbi implements in its own copy, a separate session reviews, and CI gates the merge on the latest base. A release, if you want one, is separate: open a release Issue and apply the `ai-release` label, which only humans set.

You do not have to finish the workflow above to use Orbi Cloud. [Start with Orbi Cloud — subscribe first, 14-day full refund](/cloud/?ref=blog-specsdd)

## Sources

- [Orbi Cloud](/cloud/?ref=blog-specsdd) — pricing, refund terms, delivery flow; checked 30 December 2026
- [Martin Fowler, Understanding Spec-Driven Development: Kiro, spec-kit, and Tessl](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) — definition of spec-driven development
- [github/spec-kit README](https://github.com/github/spec-kit) — toolkit description, install and workflow commands
- [Claude Code docs: headless runs](https://code.claude.com/docs/en/headless) and [skills](https://code.claude.com/docs/en/skills) — `claude -p`, `--allowedTools`, project-level skill locations
- [orbi-build/orbi Claude Code plugin README](https://github.com/orbi-build/orbi/blob/main/integrations/claude-plugin/README.md) — `write-ai-ready-issue`, `/orbi:ship`, `/orbi:status`; read 30 December 2026
- All measured numbers: runs on the `report-export` fixture (Claude Code 2.1.353, `deepseek-flash`, 30 December 2026)

## Related

- [Orbi vs Claude Code](/compare/claude-code/) — how the managed delivery compares side by side
- [Codex vs Claude Code](/blog/codex-vs-claude-code/) — same model, same task, headless
- [AI-generated tests: do they catch real bugs?](/blog/ai-generated-tests/) — what to check after the agent writes the tests
- [Searching for Orbi's harness](/blog/searching-for-orbis-harness/) — the overview article this workflow sits under
- Ready to hand the next change off? [Subscribe to Orbi Cloud — subscribe first, 14-day full refund](/cloud/?ref=blog-specsdd)