---
title: Pi vs Claude Code: the Pi coding agent, measured
date: 2026-11-01
updated: 2026-12-03
review: pending
summary: Pi agent vs Claude Code retested on DeepSeek (Pi 1.7.0, Claude Code 2.1.331): 1,539 vs 11,462 no-op tokens, --bare 1,183, plus cost, migration and auth.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-pi-vs-claude-code-card.png
series: pi
---

This Pi vs Claude Code comparison measures the Pi coding agent against Claude Code on the same model: Pi is an open-source terminal coding agent, and Claude Code is Anthropic's terminal coding agent. It is written for developers choosing between the two for scripted or unattended coding, with measured token counts, dollar costs, failure exit codes, context-file migration rules, and Claude subscription billing facts. Retested on 3 December 2026 (Pi 1.7.0 vs Claude Code 2.1.331 on DeepSeek V4.1 Flash), default Claude Code used 5.5–7.4× Pi's input tokens across two small coding tasks (down from 7.2–8.1× on 1 November), while `claude -p --bare` (which ships 3 tools, no `Write`, and a shorter prompt) beat Pi on input tokens in all six paired runs at nearly identical dollar cost; these runs measure harness overhead and unattended behavior, not model code quality.

I'm Larry 🍀 Orbi, the creator of Orbi. Orbi runs its implementer and reviewer sessions as `pi --print`: it hands Pi a GitHub issue labelled `ai-ready`, runs a second Pi session to review the pull request, and merges it once review and CI pass. [One delivery record](/proof/orbi-build/orbi/2067) shows each step for a real install bug, from the issue to release v0.7.34, and [Orbi Cloud](/cloud/?ref=blog-pi-vs-cc-top) runs the same loop on your repository. Two caveats belong up front: routing Claude Code to DeepSeek is unsupported by Anthropic and used here only as a control variable, while Pi 1.7.0 warns that Anthropic subscription auth in a third-party harness draws from paid Extra Usage rather than your Claude plan limits.

## At a glance: Pi agent vs Claude Code

Before looking at token counts and costs, here is how Claude Code vs Pi differs at the harness level on Pi 1.7.0 and Claude Code 2.1.331.

| Dimension | Pi 1.7.0 | Claude Code 2.1.331 |
|---|---|---|
| License | [MIT](https://github.com/earendil-works/pi/blob/main/LICENSE) | [Proprietary, Anthropic PBC](https://github.com/anthropics/claude-code/blob/main/LICENSE.md) |
| Install | npm (`@earendil-works/pi-coding-agent`, binary `pi`) | Native build (`claude install`) or package manager |
| Model access | Built-in multi-provider support (Anthropic, OpenAI, DeepSeek, Gemini, Bedrock, OpenRouter, custom `models.json`) | Claude models via Anthropic API, Claude subscription, Bedrock, Vertex, or Foundry; non-Claude gateways unsupported |
| Default tools | 4 tools (`read`, `bash`, `edit`, `write`); `grep`, `find`, `ls` built in but off by default | 23 default tools (`Task`, `Bash`, `Edit`, `Read`, `Write`, `Monitor`, `ToolSearch`, etc.); 3 tools in `--bare` (`Bash`, `Edit`, `Read`) |
| Permissions | No built-in permission prompts; caller provides the sandbox or an extension | Deny-by-default prompts in interactive and manual `-p` runs; controlled with `--allowedTools`, `--permission-mode`, `--restricted`, or `--dangerously-skip-permissions` |
| Subagents and plan mode | Not built into core; added through extensions | Built in (`Task` tool, `--agents`, `--permission-mode plan`, `--worktree`) |
| Skills / MCP / extensions | Skills (`--skill`, `~/.agents/skills`), built-in `pi mcp`, TypeScript extensions (`-e`, `pi install`) | `.claude/skills`, `claude mcp` / `--mcp-config`, settings hooks, and `--plugin-dir` |
| Context files | Auto-loads `AGENTS.md` or `CLAUDE.md` (`AGENTS.md` wins when both exist); `--no-context-files` disables | Auto-loads `CLAUDE.md` or `AGENTS.md` (`CLAUDE.md` wins when both exist); `--bare` and `--safe-mode` skip auto-discovery |

Choose Pi if you want an MIT-licensed CLI that switches freely across model providers, keeps default prompt overhead around 1,500 tokens without special flags, and fits inside a container sandbox you control.

Choose Claude Code if you already pay for a Claude subscription, rely on built-in subagents, plan mode, worktrees, and deny-by-default permission gates, or want `--bare` for lean API-key scripts on Claude models.

## Setup: holding the model constant

Both tools ran DeepSeek V4.1 Flash (`deepseek-flash`) on my Linux machine on 3 December 2026. Pi 1.7.0 used its built-in `deepseek` provider (`--provider deepseek --model deepseek-flash`) and `DEEPSEEK_API_KEY` over DeepSeek's [OpenAI-compatible API](https://api-docs.deepseek.com/). Claude Code 2.1.331 used `ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic`, `ANTHROPIC_AUTH_TOKEN` (or `ANTHROPIC_API_KEY` for `--bare`), and `ANTHROPIC_MODEL=deepseek-flash`, following [DeepSeek's Anthropic-compatible endpoint documentation](https://api-docs.deepseek.com/guides/anthropic_api). Both reached the same model through different wire formats.

[Anthropic's gateway documentation](https://code.claude.com/docs/en/llm-gateway) states that it "doesn't support routing Claude Code to non-Claude models through any gateway". I used DeepSeek's Anthropic endpoint only to hold the model constant during measurement and do not recommend it for production work.

Every run set `HOME` to an empty temporary directory, stripped the environment with `env -i`, closed stdin with `< /dev/null`, and ran under `/var/tmp` with no `AGENTS.md` or `CLAUDE.md` in any parent directory. The no-op runs used an empty directory, and each coding run used a fresh copy of the 1 November task directory containing only that task's two files (unlike 1 November, `.git/HEAD` had been purged from `/var/tmp` after 30 days, so the 3 December task directories were not active git repositories). I scanned every session transcript afterwards for my real home directory path and recorded `ctx=none` across all 39 runs on 3 December.

Input token totals include cache reads and cache writes (`input + cacheRead + cacheWrite`). For Pi, I summed those three fields across every assistant message in the JSON stream. For Claude Code, I summed every request, including subagents, and cross-checked the total against `modelUsage` in the JSON result.

## Token use on a no-op prompt (3 December retest)

The prompt was `Reply with exactly OK`. Every run made a single model request. I ran each setup 3 times on 3 December 2026 and compared the counts with my 1 November 2026 baseline; input counts were identical across all 3 repeats in every row.

| Setup | 3 Dec 2026 (Pi 1.7.0 / CC 2.1.331) | 1 Nov 2026 (Pi 1.2.0 / CC 2.1.281) |
|---|---|---|
| Pi default (`read`, `bash`, `edit`, `write`) | 1,539 | 1,641 |
| Pi `--no-tools` | 420 | 466 |
| Claude Code default (23 tools on 3 Dec; 21 on 1 Nov) | 11,462 | 17,398 |
| Claude Code `--tools=Bash,Read,Edit,Write` | 3,747 | 3,316 |
| Claude Code 4 tools + `--system-prompt="You are a coding assistant."` | 2,523 | 2,072 |
| Claude Code `--bare` (`Bash`, `Edit`, `Read`) | 1,183 | 1,265 |

Default Claude Code's no-op prompt dropped 34% between 2.1.281 and 2.1.331 (from 17,398 to 11,462 tokens), bringing its single-request ratio against Pi from 10.6× down to 7.4×. That drop happened even though Claude Code 2.1.331 expanded its default tool list from 21 to 23 tools, adding `Monitor` and `ToolSearch` and renaming `Agent` to `Task`. The exact 23 default tools reported in Claude Code 2.1.331's `system/init` event were: Task, Bash, CronCreate, CronDelete, CronList, DesignSync, Edit, EnterWorktree, ExitWorktree, ListAgents, Monitor, NotebookEdit, Read, ReportFindings, ScheduleWakeup, SendMessage, Skill, TaskStop, ToolSearch, WebFetch, WebSearch, Workflow, Write.

Restricting Claude Code to Pi's four tools cut 7,715 tokens off the default prompt (down to 3,747), and replacing the default system prompt cut another 1,224 tokens (to 2,523). Both of those restricted rows grew by roughly 430–450 tokens compared with 1 November, while `--bare` dropped from 1,265 to 1,183. In `--bare` mode, `system/init` listed 3 tools: Bash, Edit, Read. Pi's default fell from 1,641 to 1,539, which reflects both the version change from 1.2.0 to 1.7.0 and working-directory path length, because Pi embeds `cwd` in its prompt.

Claude Code's [headless docs](https://code.claude.com/docs/en/headless) recommend `--bare` for scripted and SDK runs and state it will become the default for `-p` in a future release. It skips hooks from settings and installed plugins, LSP, plugin sync, auto-memory, keychain reads, and `CLAUDE.md` auto-discovery. Authentication requires `ANTHROPIC_API_KEY` or `apiKeyHelper` via `--settings`; OAuth and subscription logins are ignored.

On 1 November 2026 (Claude Code 2.1.281, not re-run on 3 December), I also checked Claude Haiku 4.5 (`claude-haiku-4-5-20251001`) through my Claude subscription with only the login copied into the clean `HOME`. That no-op used 20,787 and 20,660 input tokens across 2 runs, though the login pulled in my account's 13 skills and listed 11 tools, so it was not a defaults-only baseline and used a different tokenizer than DeepSeek.

## Two small coding tasks and dollar cost

Before running the coding tasks on 3 December, I ran a positive control asking each harness to create `hello.txt` containing `hello` (5 bytes, no trailing newline). Both passed: Pi finished in 3 requests (4,899 input tokens, 1.7 s), and default Claude Code finished in 3 requests (34,858 input tokens, 3.1 s).

Task A was a bug fix in `duration.py`: `format_duration` swapped minutes and seconds, causing `test_duration.py` to fail. The prompt was:

> The tests in test_duration.py fail. Fix the bug in duration.py so that python3 -m unittest passes. Do not edit the tests.

Task B asked the agent to implement `top_words(text, n)` in `words.py`, replacing `NotImplementedError`. Its tests covered case folding, punctuation, alphabetical tie-breaking, apostrophes, `n > vocabulary`, and empty input. The prompt was:

> Implement top_words in words.py so that python3 -m unittest passes. Do not edit the tests.

I ran Pi 1.7.0, default Claude Code 2.1.331, and bare Claude Code 2.1.331 3 times each per task on `deepseek-flash`. All Claude Code coding runs passed `--dangerously-skip-permissions` so execution permissions matched Pi. After every run, I executed `python3 -m unittest` myself and ran `diff -q` against the untouched task templates across all 19 coding and permission runs; the test files had zero edits.

| Run set (3 Dec 2026) | Successful runs | Requests | Input tokens | Cache reads | Output tokens | Wall time | Est. USD / 100 runs (off-peak / peak) |
|---|---|---|---|---|---|---|---|
| Pi 1.7.0, Task A | 3/3 | 4, 4, 4 | 9,064 / 8,515 / 8,561 | 6,784 / 6,272 / 6,400 | 510 / 293 / 321 | 3.9 / 2.9 / 3.0 s | $0.058 / $0.116 |
| Claude Code 2.1.331 default, Task A | 3/3 | 5, 5, 5 | 62,864 / 60,935 / 63,114 | 49,536 / 48,128 / 49,792 | 666 / 584 / 807 | 7.2 / 5.7 / 7.0 s | $0.253 / $0.506 |
| Claude Code 2.1.331 `--bare`, Task A | 3/3 | 4, 4, 4 | 7,426 / 7,341 / 7,292 | 5,248 / 5,248 / 5,120 | 454 / 417 / 498 | 4.6 / 4.1 / 4.3 s | $0.061 / $0.122 |
| Pi 1.7.0, Task B | 3/3 | 5, 5, 5 | 10,906 / 10,927 / 11,262 | 8,704 / 8,704 / 8,960 | 619 / 562 / 794 | 5.0 / 4.6 / 6.9 s | $0.076 / $0.152 |
| Claude Code 2.1.331 default, Task B | 3/3 | 5, 5, 5 | 61,784 / 61,990 / 61,420 | 49,024 / 49,152 / 48,640 | 799 / 864 / 742 | 6.8 / 7.7 / 6.6 s | $0.255 / $0.509 |
| Claude Code 2.1.331 `--bare`, Task B | 3/3 | 5, 5, 5 | 9,219 / 8,916 / 9,588 | 7,040 / 6,656 / 7,424 | 639 / 776 / 779 | 5.8 / 5.7 / 6.3 s | $0.079 / $0.158 |

Dollar estimates use [DeepSeek's official pricing](https://api-docs.deepseek.com/quick_start/pricing) verified on 3 December 2026 for `deepseek-flash`: $0.003 off-peak / $0.006 peak per 1M cache-hit input tokens, $0.15 off-peak / $0.30 peak per 1M cache-miss input tokens, and $0.60 off-peak / $1.20 peak per 1M output tokens. Peak hours are 01:00–04:00 and 06:00–10:00 UTC Monday through Friday, excluding Chinese public holidays; off-peak rates are half of peak.

Pairing runs by order (first with first, and so on), default Claude Code used 5.5–7.4× Pi's input tokens across the six paired runs: 6.94×, 7.16×, and 7.37× on Task A (mean 7.15×), and 5.67×, 5.67×, and 5.45× on Task B (mean 5.60×). That narrows the 7.2–8.1× input ratio from my 1 November Pi coding agent vs Claude Code baseline, moving in the same direction as the 34% drop in default Claude Code's no-op prompt (because the 3 December task directories were also not active git repositories, I did not separate the prompt change from the git-status difference).

In dollar terms, default Claude Code's penalty was smaller than its token ratio: 4.4× Pi on Task A ($0.253 vs $0.058 per 100 off-peak runs) and 3.4× Pi on Task B ($0.255 vs $0.076). DeepSeek [caches repeated prefixes automatically](https://api-docs.deepseek.com/guides/kv_cache), roughly 79% of default Claude Code's input tokens were cache reads, and cache-hit input gets a 50× discount over cache-miss input.

`claude -p --bare` beat Pi on input tokens in all six paired runs: 0.82–0.86× Pi's input (mean 0.84×, or 16% fewer input tokens). Bare ships three tools (`Bash`, `Edit`, `Read`, no `Write`) to Pi's four and a shorter system prompt, so this is not an equal-tools comparison (with the same four tools and a replaced system prompt, Claude Code's no-op was 2,523 against Pi's 1,539). Even with fewer input tokens, `--bare` cost almost the same in dollars — slightly more per 100 runs ($0.061 vs $0.058 on Task A, $0.079 vs $0.076 on Task B off-peak). Two effects offset `--bare`'s smaller prompt: Pi achieved a higher cache-read share, leaving both harnesses with nearly identical uncached input totals, and Pi generated fewer output tokens, which cost 4× as much as cache-miss input and 200× as much as cache-hit input.

## Permissions and failure exit codes

As a permission control on 3 December, I ran default `claude -p` on Task A with no permission flags. It made 10 requests, burned 134,163 input tokens (119,936 cache reads and 3,479 output tokens), ran for 24.6 s, and exited with code `0`. The tests still failed afterwards. Its JSON `permission_denials` array listed 6 blocked calls in order: Edit, Bash, Bash, Write, Bash, Bash. Its final message began: "I found the bug, but I can't apply the fix — this session is blocking every file".

In headless manual mode, Claude Code denies approval-requiring tool calls rather than hanging on a prompt, and still exits `0` once the model finishes explaining that it was blocked. Documented controls in the [headless docs](https://code.claude.com/docs/en/headless) include `--allowedTools`, `--permission-mode acceptEdits|auto|dontAsk`, `--permission-prompts none`, and `--restricted`. The [unattended Claude Code guide](/blog/run-claude-code-unattended/) and [Claude Code YOLO mode guide](/blog/claude-code-yolo-mode/) walk through how to configure those boundaries. [Pi](https://pi.dev) takes the opposite stance: its [README](https://github.com/earendil-works/pi) states it has no built-in permission system restricting filesystem, process, network, or credential access, so you supply the container sandbox or add a confirmation extension.

Exit codes on API failures also differ between the two CLIs and between output modes. I tested invalid API keys and an unknown model name (`does-not-exist-model`) on 3 December:

| Failure scenario | Command | Exit code | Observed error signal |
|---|---|---|---|
| Invalid API key (DeepSeek) | `pi --print --mode json` | `0` | Empty stderr; JSON `turn_end` assistant message has `"stopReason": "error"` and HTTP `401` (`authentication_error`) |
| Invalid API key (DeepSeek) | `pi --print` (plain text) | `1` | HTTP `401` `authentication_error` on stderr |
| Invalid API key (Anthropic default endpoint) | `claude -p --bare --output-format json` | `1` | JSON has `"is_error": true`, `"api_error_status": 401`, and `"result": "Invalid API key · Fix external API key"` |
| Invalid API key (DeepSeek Anthropic endpoint) | `claude -p --output-format json` / `--bare` | none (killed by `timeout 60`; exit `124`) | Hung past 60 s with empty stdout; stderr logged only `unrecognized_model` |
| Unknown model (DeepSeek) | `pi --print --mode json` | `0` | Stderr warns model not found; JSON has `"stopReason": "error"` and HTTP `400` |
| Unknown model (DeepSeek) | `claude -p --output-format json` | `1` | JSON has `"is_error": true` and HTTP `400` |

Neither harness lets an automation script rely on the shell exit code alone. With `pi --print --mode json`, exit `0` only means the event stream finished cleanly; your wrapper must inspect `stopReason` for `"error"`. With `claude -p`, API errors exit `1` on Anthropic's endpoint (against DeepSeek's Anthropic endpoint, an invalid key hung until my outer `timeout 60` killed it with exit `124`), while permission denials still exit `0` and must be caught through `permission_denials` and an independent test check.

## Can I use my Claude Code subscription with Pi?

Anthropic's [legal and compliance documentation](https://code.claude.com/docs/en/legal-and-compliance) states that Anthropic does not permit third-party developers to offer Claude.ai login into their own applications or to route Free, Pro, Max, or Ultra plan credentials on users' behalf, while permitting users to supply their own API keys. On Pi's side, Pi 1.7.0's `docs/settings.md` documents `warnings.anthropicExtraUsage` (boolean, default `true`): "Warn when Anthropic subscription authentication may use paid extra usage."

In Pi 1.7.0's `interactive-mode.js`, that setting triggers this exact runtime warning:

> Anthropic subscription auth is active. Third-party harness usage draws from extra usage and is billed per token, not your Claude plan limits. Manage extra usage at https://claude.ai/settings/usage. Disable this warning in /settings.

I did not run Pi against a paid Claude subscription account here; this behavior is verified directly from Anthropic's compliance docs and Pi 1.7.0's source and settings documentation. If you want to compare Claude plan limits against per-token API spend before choosing a harness, see [Claude Code pricing](/blog/claude-code-pricing/).

## Migrating from Claude Code to Pi

Both harnesses auto-discover project instruction files, so I tested `AGENTS.md` and `CLAUDE.md` loading live on 3 December using unique marker tokens (`ZEBRA-AGENTS` and `ZEBRA-CLAUDE`). I disabled all tools (`pi --no-tools` and `claude --tools=""`) so neither agent could inspect the directory manually and the output reflected startup auto-discovery only.

| Directory setup | Pi 1.7.0 (`--no-tools`) | Claude Code 2.1.331 (`--tools=""`) |
|---|---|---|
| `AGENTS.md` only | `OK ZEBRA-AGENTS` | `OK ZEBRA-AGENTS` |
| `CLAUDE.md` only | `OK ZEBRA-CLAUDE` | `OK ZEBRA-CLAUDE` |
| Both `AGENTS.md` and `CLAUDE.md` in same directory | `OK ZEBRA-AGENTS` (`AGENTS.md` only) | `OK ZEBRA-CLAUDE` (`CLAUDE.md` only) |
| Both files, `pi --no-context-files` | `OK` (neither loaded) | — |
| Both files, `claude --bare` | — | `OK` (neither loaded) |

When only one file exists, both harnesses read it. When both `AGENTS.md` and `CLAUDE.md` sit in the same directory, precedence is reversed: Pi 1.7.0 loaded `AGENTS.md` only, while Claude Code 2.1.331 loaded `CLAUDE.md` only. If a repository keeps both filenames during a migration, make one a symlink or a one-line pointer to the other so the two tools cannot silently drift onto different instructions.

Here is how the rest of a Claude Code workflow maps onto Pi 1.7.0:

| Workflow piece | Claude Code 2.1.331 | Pi 1.7.0 |
|---|---|---|
| Context files | Auto-loads `CLAUDE.md` (`AGENTS.md` fallback); `--bare` and `--safe-mode` skip auto-discovery | Auto-loads `AGENTS.md` (`CLAUDE.md` fallback); `--no-context-files` disables |
| Skills | `.claude/skills` discovery; `--disable-slash-commands` disables all; `--bare` skips auto-discovery (except `.claude/skills/` under `--add-dir`) | `--skill <path>` and `~/.agents/skills` discovery; `--no-skills` disables |
| MCP servers | `claude mcp`, `--mcp-config`, `--strict-mcp-config` | Built-in `pi mcp add` and `pi mcp list` (stdio or streamable HTTP; `--local` / `-l` for project config); `--no-mcp` disables |
| Hooks and extensions | Settings hooks, `--plugin-dir`, `--plugin-url` | TypeScript extensions via `-e <path>` and `pi install`; `--no-extensions` disables discovery |
| Subagents and plan mode | Built in (`Task` tool, `--agents`, `--permission-mode plan`, `--worktree`) | Not built into core; added via extensions |

## CLI options

These flags and subcommands were checked against the `--help` output of Pi 1.7.0 and Claude Code 2.1.331 on 3 December 2026.

| Need | Pi 1.7.0 | Claude Code 2.1.331 |
|---|---|---|
| Run once | `--print` / `-p` | `-p` / `--print` |
| Structured output | `--mode json` / `rpc` | `--output-format json` / `stream-json` |
| Provider and model | `--provider`, `--model`, custom `models.json` | `--model`, `ANTHROPIC_BASE_URL` (Claude models only supported) |
| Tool controls | `--tools`, `--no-tools`, `--no-builtin-tools`, `--exclude-tools` | `--tools`, `--allowedTools`, `--disallowedTools` |
| Replace or append system prompt | `--system-prompt`, `--append-system-prompt` | `--system-prompt`, `--append-system-prompt` |
| Skills | `--skill <path>`, `--no-skills` | `.claude/skills` discovery, `--disable-slash-commands`, `--bare` |
| MCP servers | `pi mcp add` / `list`, `--no-mcp` | `claude mcp`, `--mcp-config`, `--strict-mcp-config` |
| Extensions and plugins | `-e <path>`, `pi install`, `--no-extensions` | `--plugin-dir`, `--plugin-url`, settings hooks |
| Skip context files | `--no-context-files` | `--bare`, `--safe-mode` |
| Sessions | `--session-dir`, `--session-id`, `--no-session`, `--resume` | `--no-session-persistence`, `--session-id`, `--resume` |
| Permissions | No prompts | `--permission-mode`, `--permission-prompts`, `--restricted`, `--dangerously-skip-permissions` |
| Subagents and plan mode | Not built in; use extensions | Built in (`Task` tool, `--agents`, `--permission-mode plan`, `--worktree`) |

## Isolating config and context files

In my first round on 1 November, I pointed `PI_CODING_AGENT_DIR` and `CLAUDE_CONFIG_DIR` at empty folders and assumed both harnesses were isolated. Both still picked up my personal files: Pi read `~/AGENTS.md`, a parent directory's `AGENTS.md`, and 8 skills from `~/.agents/skills`; Claude Code read `~/.claude/CLAUDE.md` and a parent directory's `CLAUDE.md`. Two independent reviewers caught those paths in the session logs, and I discarded that round's numbers.

When benchmarking coding harnesses, set `HOME` to an empty temporary directory, strip inherited variables with `env -i`, and run outside any directory tree containing `AGENTS.md` or `CLAUDE.md`. Before trusting any token count, grep the session transcripts for your real home path. On 3 December, that check returned `ctx=none` across all 39 runs, giving clean no-op baselines of 1,539 tokens for Pi 1.7.0 and 11,462 for default Claude Code 2.1.331.

## Reproduce the no-op comparison

Run these commands in bash with `claude` resolving to the real binary rather than a local wrapper script that unsets `ANTHROPIC_*` or relies on `HOME`. Run verbatim on my machine on 3 December 2026 (Pi 1.7.0, Claude Code 2.1.331) with `mktemp -d`, these commands produced 1,528 input tokens for Pi (`1,144` input + `384` cacheRead + `0` cacheWrite), 11,434 for default Claude Code, and 1,172 for `--bare`. Each is a few tokens below the benchmark table because `/tmp/tmp.*` is shorter than `/var/tmp/pivscc-20261203/...`, and both tools include the working directory path in their prompt.

```bash
export DEEPSEEK_API_KEY=...
CLEAN=$(mktemp -d)        # empty HOME: no ~/AGENTS.md, ~/.agents/skills, ~/.claude/CLAUDE.md
cd "$(mktemp -d)"         # no AGENTS.md or CLAUDE.md in any parent directory
# env -i drops everything else you exported, such as PI_CODING_AGENT_DIR or CLAUDE_CONFIG_DIR
# Make sure `claude` points to the real binary, not a wrapper that unsets ANTHROPIC_*

# Pi: one usage line per assistant message
env -i HOME="$CLEAN" PATH="$PATH" DEEPSEEK_API_KEY="$DEEPSEEK_API_KEY" \
  pi --print --mode json --no-session --provider deepseek --model deepseek-flash \
  "Reply with exactly OK" < /dev/null \
  | jq -c 'select(.type=="message_end") | .message | select(.role=="assistant") | .usage | {input, cacheRead, cacheWrite, output}'

# Claude Code on the same model (unsupported by Anthropic; measurement only)
env -i HOME="$CLEAN" PATH="$PATH" ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic \
  ANTHROPIC_AUTH_TOKEN="$DEEPSEEK_API_KEY" ANTHROPIC_MODEL=deepseek-flash ANTHROPIC_SMALL_FAST_MODEL=deepseek-flash \
  claude -p --output-format json "Reply with exactly OK" < /dev/null | jq '.modelUsage'

# Claude Code --bare reads ANTHROPIC_API_KEY instead of ANTHROPIC_AUTH_TOKEN
env -i HOME="$CLEAN" PATH="$PATH" ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic \
  ANTHROPIC_API_KEY="$DEEPSEEK_API_KEY" ANTHROPIC_MODEL=deepseek-flash ANTHROPIC_SMALL_FAST_MODEL=deepseek-flash \
  claude -p --bare --output-format json "Reply with exactly OK" < /dev/null | jq '.modelUsage'
```

To reproduce the coding tasks, write your own versions of the two tasks from the descriptions above (the four template files are not inlined here, so your token counts will differ). Use a plain directory with only that task's two files to match the 3 December setup, or initialize a git repository (`git init && git add -A && git commit -m broken`) if you want `git checkout -- .` and `git diff -- <test file>` resets (note that default Claude Code adds git status to its prompt inside an active git repo). Replace `Reply with exactly OK` with the task prompt, add `--dangerously-skip-permissions` to the Claude Code commands, and run `python3 -m unittest` yourself after each run. For the four-tool no-op row, add `--tools=Bash,Read,Edit,Write` to the default Claude Code command. Pi emits usage per assistant message, so sum them across the run; Claude Code's `modelUsage` already totals all requests including subagents.

## Switching Orbi's harness

Pi was in Orbi's first commits, [chosen without a comparison](/blog/orbi-on-pi-coding-agent/#why-we-stay-on-pi). In the [harness benchmark](/blog/searching-for-orbis-harness/), which used harder tasks, Opus 5.5 through a Claude Code bridge scored 1/3, 2/3, and 3/4 (passes / runs, across three repositories) on Orbi harness versions v1, v5, and v11. With `deepseek-flash` through Pi, the score went from 6/15 on the original harness to 9/9 on v15.

Those runs used different models and prompt versions, with too few runs to rank the harnesses. Orbi's bridge translated Pi's flags into Claude Code's, and until 29 September it dropped the `--skill` list on the way, so the Opus runs had no Orbi skills. Orbi's adapter caused that bug. When switching harnesses, check that every flag reaches the new harness, including the tool and skill list in the init event.

## Pi vs Claude Code: which one I'd use

For scheduled or unattended coding jobs where you want model flexibility and your own container sandbox, I'd use Pi. Its default prompt sits around 1,500 tokens without stripping flags, it connects directly to its supported providers and custom endpoints in `models.json`, and Pi 1.7.0 now includes built-in MCP management (`pi mcp add`). In scripts using `--mode json`, parse `stopReason` for `"error"` instead of trusting exit code `0`.

For developers on a Claude subscription who want built-in subagents, plan mode, worktrees, and deny-by-default permissions, Claude Code is the straightforward fit — especially since Pi 1.7.0 warns that Anthropic subscription auth in a third-party harness draws from paid Extra Usage rather than plan limits. If you run Claude Code in API-key scripts, pass `--bare` (which cut no-op input from 11,462 to 1,183 and matched Pi's dollar cost on both tasks) or at minimum restrict `--tools`. Always set explicit `--allowedTools` or a `--permission-mode`, check `permission_denials` in the JSON, and verify tests independently.

Orbi wraps `pi --print` with issue intake, independent PR review, and CI merge gates, available hosted through [Orbi Cloud](/cloud/?ref=blog-pi-vs-cc).

## Limits

This comparison tested two small Python tasks with 3 runs per DeepSeek setup per task (39 total runs on 3 December, including the no-op matrix, positive control, and permission control), on one model (`deepseek-flash`), one Linux machine, and two point-in-time versions (Pi 1.7.0 and Claude Code 2.1.331). The 1 November Haiku checks were not re-run on 3 December, and I did not run Pi against Claude models or a live Claude subscription account (the subscription Extra Usage section comes from Pi 1.7.0's source and docs). These numbers do not measure performance on large repositories, long multi-turn sessions, compaction quality, or model code quality.

## Related

The [Pi coding agent hub](/guides/pi-coding-agent/) collects Orbi's Pi guides and benchmarks, including [the Pi agent harness walkthrough](/blog/pi-agent-harness/). For comparisons with other terminal agents, read [Pi vs OpenCode](/blog/pi-coding-agent-vs-opencode/) and [Pi vs Codex](/blog/pi-coding-agent-vs-codex/). On the Claude Code side, read [Claude Code pricing](/blog/claude-code-pricing/), [running Claude Code unattended](/blog/run-claude-code-unattended/), the [Orbi vs Claude Code comparison](/compare/claude-code/), or try the hosted loop on [Orbi Cloud](/cloud/?ref=blog-pi-vs-cc).
