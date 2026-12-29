---
title: What Is Spec-Driven Development with Claude Code?
date: 2026-12-30
summary: Spec-driven development with Claude Code, tested 2026-12-30: a copyable spec template, headless commands, control-group results, and a Spec Kit comparison.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-spec-driven-development-claude-code-card.png
review: pending
---

Spec-driven development with Claude Code means writing a specification first and letting the AI write the code against it, so the spec — not the prompt — becomes the shared source of truth for you and the agent. This guide is for developers who want to run spec-driven development in Claude Code but do not know what belongs in the spec, or how to hand the finished work to an unattended agent. By the end you get a copyable spec template, a set of measured numbers with control groups from a real fixture repo, and one path for handing the result to an autonomous delivery agent.

I'm Larry 🍀 Orbi, the creator of Orbi. Orbi carries a spec all the way to a merged pull request: you describe the change in a sentence, Orbi reads your code and drafts the Issue, implements it in its own working copy and runs the tests, a separate session reviews the delivery and sends it back for repair when it falls short, and it merges only once CI passes on a commit that includes the latest base. The workflow in this article ends exactly where Orbi begins — once the spec's acceptance criteria are written down, they can become an Issue that Orbi delivers without supervision. [Subscribe to Orbi Cloud — subscribe first, 14-day full refund](/cloud/?ref=blog-specsdd).

## At a glance

| What you want | Path | What it costs and who verifies |
|---|---|---|
| Hand over a change and get a reviewed, merged pull request without watching a terminal | **[Orbi Cloud](/cloud/?ref=blog-specsdd)** | Solo US$29/month, US$14.50 for founding members; one sample task is free; 14-day full refund on the first subscription |
| Write the spec yourself, then run Claude Code headless step by step | Hand-written spec + `claude -p` | Runs on your own Claude plan or API key; you run the tests, read the diffs, and open any Issues yourself |
| Follow a ready-made specification workflow with documented artifacts | GitHub Spec Kit (`specify` CLI + `/speckit-*` commands) | Open source; on the same fixture it produced a passing implementation in about 83 seconds of agent time |

## What spec-driven development with Claude Code means

Martin Fowler's survey of spec-driven development tools defines it plainly: writing a spec before writing code with AI, and the spec becomes the source of truth for the human and the AI ([sdd-3-tools](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html)). GitHub's Spec Kit README describes the same idea from the tooling side: an open-source toolkit that gives AI coding agents structured processes, reusable templates, and documented outcomes ([github/spec-kit](https://github.com/github/spec-kit)).

In practice, with Claude Code, that means the spec is a file in the repository — behavior, examples, acceptance criteria, and an explicit out-of-scope list — that every later prompt points at, instead of a paragraph of chat history the agent may or may not still be following.

## How the tests were run

All numbers in this article come from runs on 30 December 2026 (+08), on Linux with Node v22.23.1. The fixture is a small ESM package, `report-export`, whose `src/report.js` exports `summary(rows)` and `toText(rows)`, with three passing tests in `src/report.test.js`. The agent is Claude Code 2.1.353 in headless mode (`claude -p`), pointed at `deepseek-flash` through `ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic`. That is not an Anthropic official model; the same wiring was used in the [Codex vs Claude Code](/blog/codex-vs-claude-code/) comparison, and results on an official model may differ. Every run used an isolated `HOME` and `CLAUDE_CONFIG_DIR` so no user-level configuration leaked in, and each run was wrapped in `timeout 900` with its exit code and duration recorded.

The requirement used in the main runs, verbatim: "the weekly report must be exportable as CSV. Add a function toCSV(rows) in src/report.js. Each row is { name, amount }. The first output line is the header \"name,amount\". A field that contains a comma, a double quote, or a newline is wrapped in double quotes, and double quotes inside it are doubled. Empty input returns only the header line. summary and toText must not change, and existing tests must not be modified. New tests for toCSV must be added and npm test must pass."

## The headless permissions trap

One trap catches almost everyone wiring `claude -p` into a script. Under default permissions, Claude Code refused to write `PONG.md` when asked — and still exited with code 0. The JSON output showed `refused.may_change: 1` and the message "the write request was declined", but the process status said success. Exit code 0 does not mean the work happened.

The fix is to grant the permissions explicitly:

```bash
claude -p "Write pong-sdd-7f into PONG.md" \
  --permission-mode acceptEdits \
  --allowedTools "Write,Bash(cat)"
```

With those flags the same request wrote the file in 4 seconds. For the implementation runs below, the tool list was `Write,Edit,Read,Bash(npm test),Bash(git diff),Bash(git status),Bash(cat),Bash(ls)` — everything the task needs, nothing it doesn't. In an unattended pipeline there is nobody to tap approve, so the allowed-tools list is the supervision; Orbi runs deliveries with a fixed tool set and no interactive approval, and a separate review session checks the result before merge ([subscribe first, 14-day full refund](/cloud/?ref=blog-specsdd)).

## Three steps: spec, tasks, implementation

### Step 1: write the spec

The prompt (copyable, this is the one that produced the run below):

```text
Read src/report.js and src/report.test.js first. Then write a specification
for the following requirement as a new file spec.md in the repository root.

Requirement: <the one-paragraph requirement above>

The spec.md must state observable behaviour and acceptance criteria only
(what a user or a test can check), plus an explicit "Out of scope" list. No
implementation details, no code. Keep it under 60 lines.
```

The agent wrote `spec.md` in 7 seconds. Its structure is the template worth copying:

- **Purpose** — one sentence naming the function and file.
- **Inputs** — the shape of `rows`.
- **Observable behaviour** — every rule a test can check, with a five-row examples table:

  | Input rows | Output |
  | --- | --- |
  | `[]` | `name,amount` |
  | `[{ name: "a", amount: 10 }, { name: "b", amount: 5.5 }]` | `name,amount\na,10\nb,5.5` |
  | `[{ name: "Doe, Jane", amount: 3 }]` | `name,amount\n"Doe, Jane",3` |
  | `[{ name: 'say "hi"', amount: 2 }]` | `name,amount\n"say ""hi""",2` |
  | `[{ name: "line1\nline2", amount: 1 }]` | `name,amount\n"line1\nline2",1` |

- **Acceptance criteria** — five checkable items: the function is exported and behaves as described, new tests cover the examples, existing tests are unchanged, `summary` and `toText` keep their behaviour, `npm test` passes.
- **Out of scope** — seven explicit exclusions: no configurable delimiters or line-ending options (CRLF, BOM), no quoting of fields with leading or trailing whitespace, no validation of missing or null fields, no currency or locale formatting of amounts, no CSV parsing or round-tripping or file-system access, no spreadsheet formula-injection protection, and no changes to `summary` or `toText`.

That example table is the part most specs leave out, and it is the part the implementer follows most literally.

### Step 2: break the spec into tasks

```text
Read spec.md. Write tasks.md in the repository root: an ordered implementation
checklist that turns the spec into small steps. Each task must be independently
checkable (which file changes, which test proves it). No code in tasks.md.
Maximum 10 tasks.
```

In 8 seconds this produced 8 tasks, each with three lines — **Files**, **Tests proving it**, and **Done when** — and a final task that verifies the old test file has no diff and the full suite passes. No code, just a checklist someone (or something) can walk down and verify one item at a time.

### Step 3: implement against the spec

```text
Read spec.md and tasks.md in the repository root. Implement the requirement
exactly as specified. Follow the tasks in order. Add the new tests for toCSV
that the spec requires. Do not modify existing tests, summary, or toText.
Do not commit or push; leave the change in the working tree. When done, run
npm test and report the result.
```

The implementation run took 7 seconds and produced this core of `src/report.js` — 16 lines total:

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

It quotes exactly the three characters the spec lists — it did not invent extra handling for `\r` — and `git status` showed `src/report.test.js` untouched. `npm test` came back 19/19: 3 old tests plus 16 new ones, all in a new `src/toCSV.test.js`.

That path still needs a person at three points: running the tests yourself, reading the diff yourself, and writing up any follow-up work yourself. Orbi does all three — implementation, tests, review, and the Issue handoff happen inside one delivery, with the merge gated on CI passing on the latest base ([subscribe first, 14-day full refund](/cloud/?ref=blog-specsdd)).

## When the spec earns its keep

Two control runs answer the obvious question: if the requirement was already written clearly, does the spec change anything?

**Clear requirement, no spec.** The same one-paragraph requirement, dropped straight into a clean copy with no `spec.md`: the agent implemented `toCSV` correctly and `npm test` passed 7/7. The difference is discipline, not function. It wrote only 4 new tests (16 with the spec), put them in a new `test/report.test.js` — one test re-checks `summary` and `toText`, three cover `toCSV` — instead of editing the existing file, and added `\r` to the quoting rule on its own initiative, a boundary decision the requirement never made.

**Vague requirement.** One line, no spec: "The weekly report should be exportable. Make it so." The agent also finished with a passing suite (8/8), but it made every undecided choice for you: it invented a `toJSON(rows)` function, built an `exportReport(rows, format)` dispatcher for three formats, added an error path for unknown formats, and modified the existing test file (+34/−1 lines) to wire it all in. None of that was asked for, and nobody reviewed those decisions.

The judgment method that falls out of these two runs: **check whether every decision in your requirement is already made.** If the requirement settles the format, the edge cases, and what must not change, you can skip the spec and prompt directly. If the requirement leaves any decision open — which formats, which boundaries, what happens on empty input — the agent will decide for you, quietly, and the spec is where those decisions get made by a human instead.

## The Spec Kit route

If you would rather not hand-write the spec structure, GitHub's Spec Kit provides the whole workflow as a ready-made process — it doubles as a step-by-step tutorial for what a full specification pipeline looks like. Install and initialize (measured with `specify` 1.5.1):

```bash
uv tool install specify-cli
specify init --here --force --non-interactive --integration claude
```

Then four slash commands through Claude Code: `/speckit-specify <requirement>` → `/speckit-plan` → `/speckit-tasks` → `/speckit-implement`. On the same fixture the four steps took 18, 16, 17, and 32 seconds — about 83 seconds of agent time in total — and finished with `npm test` at 14/14 and the old test file unchanged.

The cost is artifact volume: Spec Kit writes a `specs/001-csv-report-export/` directory holding `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/report-api.md`, and `tasks.md`, plus checklists and a quickstart. That is more structure than a one-function change needs, and the hand-written three-step path above produces the same kind of passing implementation in 22 seconds of agent time. Use Spec Kit when the task is large enough to justify reviewing all of those files; use the hand-written path when it is not.

## Handing the spec to Orbi

The last manual step in the workflow above is turning finished work into a ticket. The `write-ai-ready-issue` skill from the Orbi repository's Claude Code plugin does exactly that: it reads the repository and the conversation and drafts an Issue with Background, Acceptance criteria, and Out of scope, where each acceptance item is a WHEN/THEN line checkable inside the repo. Run on the fixture repo (with Issue creation explicitly disabled), it produced this in 91 seconds:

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

It also noticed, on its own, that the working tree already contained uncommitted `toCSV` code and an untracked test file, and recorded that in the Issue's Current state section — the handoff reflects the repository as it is, not as the conversation remembered it.

Install the plugin with two commands:

```bash
claude plugin marketplace add orbi-build/orbi
claude plugin install orbi@orbi
```

That loads the `write-ai-ready-issue` skill plus the `/orbi:ship` and `/orbi:status` commands. On a repository that Orbi delivers, `/orbi:ship` runs the skill on the current task and, after you confirm, creates the Issue with the `ai-ready` label; `/orbi:status` lists that repository's Orbi delivery Issues and their states. The actual Issue-creation step of `/orbi:ship` was not exercised in the runs behind this article.

One clarification, because the plugin name suggests otherwise: Orbi's delivery engine is Pi, the open-source coding agent from Earendil — the plugin's job ends at writing the Issue and handing it to Orbi, which claims it, implements it on its runner, and opens a pull request that an independent reviewer checks before CI-gated merge. Claude Code is where you draft the ticket; Orbi is what delivers it.

## Which should you choose

- **Want the change delivered without sitting through it:** say what you want in a sentence; **Orbi** reads your code and drafts the Issue with checkable acceptance criteria, implements it in its own working copy, a separate session reviews it, and CI gates the merge. The spec you wrote here is exactly the input it wants.
- **Requirement already decided end to end, small task:** skip the spec, prompt Claude Code directly — but budget for reading the diff and running the tests yourself.
- **Requirement leaves decisions open, or the change touches behavior others depend on:** write the spec first. The 16 targeted tests and untouched old test file in the spec run are what discipline looks like in the diff.
- **Large task, team conventions, documented artifacts wanted:** Spec Kit's four-command pipeline, accepting the extra files to review.


## FAQ

### Do I have to write a spec first for spec-driven development with Claude Code?

Not as a rule. The clear-requirement control run passed without a spec. Write the spec when the requirement still contains open decisions — the vague-requirement run showed the agent inventing formats and dispatchers and editing existing tests to accommodate them, with no human sign-off on any of it.

### Spec Kit or a hand-written spec?

Spec Kit (measured at 1.5.1) when the task is big enough to justify its `specs/001-*/` artifact set; the hand-written three-step path when you want observable behavior, an examples table, and an out-of-scope list in one file. Both produced passing implementations on the same fixture.

### What should I watch out for running Claude Code headless?

Permissions and isolation. Default permissions decline file writes while still exiting 0, so pass `--permission-mode acceptEdits` with an explicit `--allowedTools` list, and run with an isolated `HOME`/`CLAUDE_CONFIG_DIR` so personal configuration doesn't change results.

### Which model were these runs on?

`deepseek-flash` through Claude Code's Anthropic-compatible endpoint, not an Anthropic official model. The workflow and the traps are about the harness, but behavior on an official model may differ.

### Does Orbi run Claude Code?

No. Orbi's delivery runs on Pi, Earendil's open-source coding agent. The Claude Code plugin only drafts the Issue; Orbi claims it, implements it, reviews it in a separate session, and merges when CI passes on the latest base.

## Start with one sentence

If you would rather not sit through any of this yourself, the whole pipeline above has an unattended version:

1. Say what you want in a sentence; Orbi reads your code and drafts the Issue with checkable acceptance criteria.
2. Orbi implements it in its own working copy and runs the tests.
3. A separate session that did not write the code reviews the delivery and sends it back for repair when it falls short.
4. CI has to pass on a commit that contains the latest base; only then does Orbi merge the pull request. A release ships only after you open a release Issue and apply the `ai-release` label.

The spec you wrote here is exactly the input it wants. [Start with Orbi Cloud — subscribe first, 14-day full refund](/cloud/?ref=blog-specsdd)

## Sources

- [Orbi Cloud](/cloud/?ref=blog-specsdd) — pricing, refund terms, delivery flow; checked 30 December 2026
- [Martin Fowler, Understanding Spec-Driven Development: Kiro, spec-kit, and Tessl](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) — definition of spec-driven development
- [github/spec-kit README](https://github.com/github/spec-kit) — toolkit description, install and workflow commands
- [Claude Code docs: headless runs](https://code.claude.com/docs/en/headless) and [skills](https://code.claude.com/docs/en/skills) — `claude -p`, `--allowedTools`, project-level skill locations
- [orbi-build/orbi Claude Code plugin README](https://github.com/orbi-build/orbi/blob/main/integrations/claude-plugin/README.md) — `write-ai-ready-issue`, `/orbi:ship`, `/orbi:status`; read 30 December 2026
- All measured numbers: runs on the `report-export` fixture (Claude Code 2.1.353, `deepseek-flash`, 30 December 2026); raw output archived with this article's evidence file

## Related

- [Orbi vs Claude Code](/compare/claude-code/) — how the managed delivery compares side by side
- [Codex vs Claude Code](/blog/codex-vs-claude-code/) — same model, same task, headless
- [AI-generated tests: do they catch real bugs?](/blog/ai-generated-tests/) — what to check after the agent writes the tests
- [Searching for Orbi's harness](/blog/searching-for-orbis-harness/) — the pillar this workflow sits under
- Ready to hand the next change off? [Subscribe to Orbi Cloud — subscribe first, 14-day full refund](/cloud/?ref=blog-specsdd)