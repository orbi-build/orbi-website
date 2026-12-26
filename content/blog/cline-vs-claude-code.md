---
title: Cline vs Claude Code (2026): tested on the same model
date: 2026-11-18
updated: 2026-12-26
summary: Cline vs Claude Code compared on approvals and checkpoints, model pricing, MCP and IDE support, plus a headless test of both agents on the same model.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-cline-vs-claude-code-card.png
mirror: cline-vs-claude-code
---

Cline is an [Apache-2.0 open-source coding agent](https://github.com/cline/cline/blob/main/LICENSE) that runs as a [VS Code extension, JetBrains plugin, CLI, desktop app and more](https://docs.cline.bot/getting-started/installing-cline). Claude Code is [Anthropic's terminal coding agent](https://code.claude.com/docs/en/headless), also available as a [VS Code and JetBrains plugin, desktop app and web client](https://code.claude.com/docs/en/overview). If you are choosing between the two, this Cline vs Claude Code comparison covers approvals and undo, models and pricing, MCP and extensions, and IDE support, and adds my headless test of both on the same DeepSeek model, with commands you can repeat.

I'm Larry 🍀 Orbi, the creator of Orbi. Orbi takes one sentence describing the change you want, reads your repository and drafts the GitHub Issue, implements it and runs tests in its own working copy, and a separate session that did not write the code reviews the work and sends it back for fixes if it falls short. Orbi merges the reviewed code only after CI passes on a commit that contains the latest base. With Cline or Claude Code, the review and the merge are still yours: after a run, you check what changed and whether the tests passed, and someone has to review and merge the PR. Orbi does that part for you. Its own agent is [Pi](/guides/pi-coding-agent/), another open-source coding agent. [Start with Orbi Cloud: subscribe first, 14-day full refund](https://orbi.build/cloud/?ref=blog-cline-vs-cc); you start by signing in with GitHub and picking a repository.

## Cline vs Claude Code at a glance

| Your requirement | Start with | What to check |
|---|---|---|
| An Issue taken to a reviewed, merged PR while you do something else | **Orbi** | Drafts the Issue from one sentence, implements, independent review, merges after CI passes |
| Open-source agent in VS Code and a CLI | Cline | Provider configuration and tool approvals |
| Terminal agent included in your Claude plan | Claude Code | Plan access and subscription allowance |
| Want tools auto-approved in a script | Cline CLI | Its one-shot runs auto-approve tools |
| Approve every action by default in the editor | Cline IDE extension | Release categories one at a time in Auto Approve |
| A strict allow-list for unattended or CI runs | Claude Code | `dontAsk` mode plus `--allowedTools` |
| A fix your script can verify | Either | Inspect the diff and run tests independently |

Here are the two tools side by side.

| | Cline | Claude Code |
|---|---|---|
| License | Apache-2.0, open source | Proprietary; [use is under Anthropic's commercial terms](https://github.com/anthropics/claude-code/blob/main/LICENSE.md) |
| Where it runs | VS Code extension, JetBrains plugin, CLI, desktop app (macOS; Windows in beta), SDK, Kanban preview | Terminal CLI, VS Code extension, JetBrains plugin, desktop app, web |
| Default approvals | Extension: every action needs your explicit approval. CLI: [`--auto-approve` defaults to true](https://docs.cline.bot/cli/cli-reference) | [Interactive terminal and VS Code sessions start in auto mode](https://code.claude.com/docs/en/permission-modes); `claude -p` without a mode starts in Manual and denies calls needing approval |
| Undo | [Checkpoints](https://docs.cline.bot/core-workflows/checkpoints) after each tool call; CLI `/undo` stashes inside your own repository | [Checkpoints per user prompt](https://code.claude.com/docs/en/checkpointing); `/rewind`; changes made only by Bash commands are not tracked |
| Models | [Your own keys for Anthropic, OpenAI and DeepSeek, or local models through Ollama and LM Studio](https://docs.cline.bot/getting-started/authorizing-with-cline), plus [30+ more providers](https://docs.cline.bot/provider-config/other-30-plus-providers); [Cline usage billing](https://docs.cline.bot/getting-started/cline-provider); [ClinePass](https://docs.cline.bot/getting-started/clinepass); [your Claude subscription](https://docs.cline.bot/provider-config/anthropic) | Anthropic models; [Amazon Bedrock, Google Cloud and Microsoft Foundry](https://code.claude.com/docs/en/third-party-integrations); gateways via `ANTHROPIC_BASE_URL` |
| Price to start | Free software, pay for inference usage; optional ClinePass at $9.99/month | [Claude Free does not include Claude Code](https://claude.com/pricing); Pro from $20/month |
| MCP | Yes, with an [MCP Marketplace](https://cline.bot/mcp-marketplace) | Yes, with [local, project and user scopes](https://code.claude.com/docs/en/mcp); [plugins can bundle servers](https://code.claude.com/docs/en/plugins) |

The measurements further down use DeepSeek API billing, outside Claude subscription models and allowances. On one small task, with each tool's defaults, only the Cline CLI edited the file; once permissions allowed it, both fixed the bug. For an editor comparison, see [Cursor vs Claude Code](/blog/cursor-vs-claude-code/).

## Approvals, checkpoints and undo

[Claude Code's permission modes](https://code.claude.com/docs/en/permission-modes) are `default` (Manual), `acceptEdits`, `plan`, `auto`, `dontAsk` and `bypassPermissions`. Since v2.1.283, interactive terminal and VS Code sessions start in auto mode, which the docs describe as "Everything, with background safety checks". `claude -p` without a permission mode starts in Manual, so calls needing approval are denied. You widen access by naming modes and allowed tools, up to `bypassPermissions` for isolated containers.

The Cline IDE extension starts from the other end. Its [overview](https://docs.cline.bot/cline-overview) says "Every action requires your explicit approval." [Auto Approve](https://docs.cline.bot/features/auto-approve) then lets you release categories one at a time, such as reading project files, editing files, safe commands, all commands, the browser and MCP servers. The docs suggest keeping only "Read project files" on by default. Whether a command is safe is decided per command by a `requires_approval` tag from the model, not a fixed whitelist. YOLO mode turns everything on, and the docs call it "dangerous". The [Cline CLI](https://docs.cline.bot/cli/cli-reference) defaults to `--auto-approve true`; in its TUI, Shift+Tab toggles auto-approve all and Tab switches Plan/Act. In my run C2 on 10 December 2026, the Cline CLI 3.0.76 status bar read "Auto-approve all enabled (Shift+Tab)".

Undo works differently in each tool. [Claude Code's checkpointing](https://code.claude.com/docs/en/checkpointing) tracks changes made with its file-editing tools, creates a checkpoint for each user prompt, keeps the last 100 per session, and cleans up after about 30 days. `/rewind` (alias `/undo`), or two Esc presses on an empty input, opens the menu with options to restore code and conversation, conversation only, or code only. Changes made only by Bash commands are not tracked and not restored, subagent changes usually are not restored, and the docs say plainly that this is not a replacement for version control. [Cline's checkpoints](https://docs.cline.bot/core-workflows/checkpoints) are on by default in the IDE extension: a snapshot after each tool call, stored in a shadow Git repository separate from your project history, including files Git does not track. The IDE offers three restores (files only, task only, or both) plus a diff compare, and you can turn checkpoints off in settings for large repositories. The CLI TUI has [`/undo`](https://docs.cline.bot/usage/tui); when I typed it in 3.0.76, the command hint read "Restore to a previous checkpoint".

I tested both undo paths on 10 December 2026 with Claude Code 2.1.331 and Cline CLI 3.0.76, both on `deepseek-flash` (which DeepSeek now labels DeepSeek-V4.1-Flash-1017), in the same three-file fixture as the headless test further down. Runs C1, C2 and C6 to C9 got two prompts: prompt 1 asked the agent to fix `src/slug.js` with its edit tool; prompt 2 asked it to run `echo rewind-probe >> NOTES.md` through the shell, so that file was only ever touched by a command. Then I restored to before prompt 1. Runs C3 to C5, C10 and C11 got prompt 1 only, because they test something else: whether my own uncommitted work from before the session survives the restore.

| Run | What I did | `src/slug.js` | `NOTES.md` from the shell command | Untracked file from before the session |
|---|---|---|---|---|
| Claude Code C1, C8, C9 | `/rewind`, pick prompt 1, Restore code | Restored; tests back to 2 pass, 2 fail | Still there | Still there (C8, C9; C1 had none) |
| Cline CLI C2, C6, C7 | `/undo`, pick prompt 1, Restore chat and workspace | Restored; 2 pass, 2 fail | Deleted | Still there (C6, C7; C2 had none) |
| Cline CLI C4, C5 | One uncommitted manual edit plus an untracked file before the session, prompt 1 only, then the same restore | Restored | (none) | Uncommitted edit and untracked file both still there |
| Cline CLI C3, C10, C11 | Same as C4 and C5, but git had no `user.name` or `user.email` set | Restored | (none) | Uncommitted edit and untracked file both gone from the working tree |

Claude Code's menu warns before it restores: "Restored files go back whole, losing later changes by anyone. Bash changes to other files are not undone." In the first menu, the entry for prompt 2 is labeled `Code changes unknown`; its only change came from a Bash command. Cline CLI 3.0.76 offers only two options, "Restore chat only" and "Restore chat and workspace"; there is no files-only restore like the IDE extension docs describe. After a Cline restore, `git reflog` gained `cline: checkpoint restore` and `reset: moving to HEAD`, and `git fsck` showed dangling stash commits named `cline checkpoint ...`. The CLI builds its checkpoints inside your own repository with git stash, not the shadow repository the IDE docs describe. I did not test the IDE extension.

In three runs where git had no `user.name` or `user.email` configured, which is what you get in a fresh container or CI image, "Restore chat and workspace" also removed my own uncommitted edit and my untracked file. Both survived only as dangling stash commits that `git fsck` could still find. With a git identity set, the same restore left them alone: C4 and C5 kept both the uncommitted edit and the untracked file, and C6 and C7, which had only an untracked file, kept it. C3 is where I first saw this. C10 and C11 then repeated C4 and C5 with the git identity removed and nothing else changed. I have not traced the cause in Cline's code. Set `user.name` and `user.email`, and commit your own work, before you rely on `/undo` in the Cline CLI. These are 2 to 3 runs per row, on one version and one small fixture.

Neither undo system is version control, and neither rolls anything back by itself after an unattended run. A checkpoint is a manual recovery tool: someone has to open the session and rewind. For runs nobody watches, you need a review and a merge gate instead: Orbi's separate reviewer session checks the work and CI must pass on a commit containing the latest base before anything merges. That is the part [Orbi does for you](https://orbi.build/cloud/?ref=blog-cline-vs-cc).

## Models and pricing

Claude Code runs Anthropic's models, and you switch between them with [`/model`](https://code.claude.com/docs/en/model-config) and an alias: `sonnet`, `opus`, `haiku`, or `opusplan`, which plans with Opus and switches to Sonnet for execution. The `default` alias points at Opus 5.5 on Pro, Max, Ultra, Team, Enterprise and the Anthropic API; before v2.1.280 it pointed at Sonnet 5 on Pro. On the Anthropic API, `sonnet` is Sonnet 5.5.

Cline takes models from wherever you point it. [Bring your own key](https://docs.cline.bot/getting-started/authorizing-with-cline) for Anthropic, OpenAI, Google Gemini, OpenRouter, AWS Bedrock or DeepSeek, or run local models through Ollama or LM Studio; the docs list [30+ more providers](https://docs.cline.bot/provider-config/other-30-plus-providers). Cline also [bills usage itself](https://docs.cline.bot/getting-started/cline-provider) in credits, with what the docs call "access to 100+ models" and some marked FREE. [ClinePass](https://docs.cline.bot/getting-started/clinepass) is $9.99/month for open-weight models; the docs list 15 of them, including DeepSeek V4.1 Flash, GLM 5.3, Kimi K3 and Qwen3.8 Max, with usage metered in rolling 5-hour, weekly and monthly windows. The docs put the allowance at "2-5x the usage" you would get paying standard API rates. And Cline has a [Claude Code provider](https://docs.cline.bot/provider-config/anthropic): install and log in to the Claude CLI, pick that provider in Cline, point it at the `claude` path, and Cline runs on your Claude Pro or Max allowance instead of API billing. The docs note that responses may not stream token by token and that image upload and prompt caching are limited this way. I did not test that provider.

Anthropic's [API list prices](https://platform.claude.com/docs/en/about-claude/pricing) per million tokens: Sonnet 5.5 is $2 in and $10 out; Opus 5.5 is $4 in and $20 out. For those two models, cache hits cost 0.05x the base input price.

I rechecked these prices on 10 December 2026. The table shows what each route gives you access to; model usage is billed on top unless the row says it is included.

| Route | Price and access |
|---|---|
| **[Orbi Cloud](https://orbi.build/cloud/?ref=blog-cline-vs-cc)** | **Solo lists at US$29/month, or US$14.50 with the founding-member discount shown on the page while places last; model use included up to the monthly token allowance on the pricing page (new deliveries pause when it runs out, with no per-token overage); subscribe first, 14-day full refund** |
| [Cline for individuals](https://cline.bot/pricing) | Free software; pay for inference usage, including through your own provider key |
| [ClinePass](https://docs.cline.bot/getting-started/clinepass) | Optional $9.99/month flat subscription; not tested here |
| [Cline Enterprise](https://cline.bot/pricing) | Custom pricing |
| [Claude Free](https://claude.com/pricing) | Does not include Claude Code |
| [Claude Pro](https://claude.com/pricing) | $20/month billed monthly; $17/month on annual billing; includes Claude Code |
| [Claude Max / Ultra](https://claude.com/pricing) | Max from $100/month; Ultra $200/month; include Claude Code |
| Claude Code with an API key or gateway | Usage billed through that route; my tests used DeepSeek |

[Claude Code pricing](/blog/claude-code-pricing/) explains the subscription and API routes.

## MCP and extensions

Both agents speak MCP (Model Context Protocol), the open standard for connecting an agent to external tools. In the [Cline IDE extension](https://docs.cline.bot/mcp/mcp-overview) you add servers in the MCP Servers panel: the Configure tab edits JSON, the Remote Servers tab adds remote servers, and Streamable HTTP is the recommended transport with SSE marked legacy. In the CLI, servers live in `~/.cline/data/settings/cline_mcp_settings.json`, a `cline mcp` wizard walks you through adding one, and you can script it: `cline mcp add <name> --yes -- <command> [args]` for local stdio servers, `cline mcp add <name> <url> --transport http --header "..." --yes` for remote ones, `cline mcp remove <name>` to delete, and `cline config mcp --json` to list. Each server can carry an `autoApprove` list, and Auto Approve has a "Use MCP servers" category.

[Claude Code's MCP docs](https://code.claude.com/docs/en/mcp) give three scopes: `local` (the default: private to you, loaded only in the project where you added it, and stored in `~/.claude.json` in your home directory), `project` (a `.mcp.json` in the repository root that you can commit for the team) and `user`. Project-scoped servers need your approval in an interactive session, and `claude mcp list` shows them as "Pending approval". The docs say plainly that `claude -p` cannot show that prompt and loads project servers without asking; to block that, start with `--strict-mcp-config`, which loads only the servers you pass with `--mcp-config`. The docs also list `disabledMcpjsonServers` and `--setting-sources`. MCP tool permissions are named `mcp__<server>__<tool>`. The SSE transport is marked deprecated.

I tested both on 10 December 2026 (Claude Code 2.1.331, Cline CLI 3.0.76) with a local stdio server I wrote myself, dependency-free, exposing a single `ping` tool that returns a fixed string absent from the prompt. If the string shows up in the reply, the tool really ran.

| Run | Setup | Result | Exit |
|---|---|---|---|
| Cline M1 | `cline mcp add lab --yes -- node <path>/lab-server.mjs` | Printed `Installed MCP server lab.`; wrote `~/.cline/data/settings/cline_mcp_settings.json` | 0 |
| Cline M1a | Headless (`--json`), default approvals | Tool called; fixed string returned; 3.6s | 0 |
| Cline M1b | Headless, `--auto-approve false` | Tool blocked: `Tool "lab__ping" requires approval in a TTY session`; no fixed string; `finishReason` was `completed` | 0 |
| Claude Code M2 | `claude mcp add lab -- node <path>/lab-server.mjs` (local scope) | `claude mcp list` showed `✔ Connected` | 0 |
| Claude Code M2a | `claude -p`, no permission flags | Tool call denied; `permission_denials` listed `mcp__lab__ping`; `is_error: false` | 0 |
| Claude Code M2b | `claude -p --allowedTools "mcp__lab__ping"` | Fixed string returned | 0 |
| Claude Code M2c, M2d, M2e | `claude mcp add --scope project ...` (writes `.mcp.json`); `claude mcp list` showed `⏸ Pending approval (run claude to approve)`; then `claude -p --allowedTools "mcp__lab__ping"` | All 3 connected without asking and returned the fixed string; the stream-json init event showed the server `status: connected, source: project`, matching the docs | 0 |

Compare M1b with run E5 further down, which used Cline CLI 3.0.74 in November. There the blocked run ended with `finishReason` `aborted`; here, on 3.0.76, it ended `completed`. Both exited 0. Neither the exit code nor the finish reason proves a tool ran.

These are the commands I ran. Replace `./server.js` with your own stdio MCP server, and `ping` with one of its tools:

```bash
# Cline
cline mcp add lab --yes -- node ./server.js
cline config mcp --json
cline mcp remove lab
# Claude Code
claude mcp add lab -- node ./server.js
claude mcp list
claude -p "Call the ping tool on the lab MCP server and reply with exactly the text it returns." --allowedTools "mcp__lab__ping"
claude mcp remove lab
```

Beyond MCP, Cline ships [rules](https://docs.cline.bot/customization/cline-rules), [skills](https://docs.cline.bot/customization/skills), [plugins](https://docs.cline.bot/customization/plugins), hooks, subagents and scheduling, and its [MCP Marketplace](https://cline.bot/mcp-marketplace) lists servers you can install. Claude Code bundles capabilities into [plugins](https://code.claude.com/docs/en/plugins): one plugin is a directory that can carry skills, subagents, hooks and MCP servers, installed from a marketplace through `/plugin`. [Anthropic's Directory](https://claude.ai/directory) lists reviewed connectors, and any remote server in it can be added with `claude mcp add`.

## IDE support in VS Code and JetBrains

| | Cline | Claude Code |
|---|---|---|
| VS Code | Extension; the [install page](https://docs.cline.bot/getting-started/installing-cline) also lists Cursor, Windsurf, VSCodium and Antigravity | [Extension](https://code.claude.com/docs/en/vs-code) for VS Code 1.94.0+, bundles its own Claude Code so you do not install the CLI; also installable in Cursor and other VS Code-based editors via Open VSX |
| JetBrains | [Plugin](https://plugins.jetbrains.com/plugin/28247-cline) with install steps in the Cline docs; the Marketplace lists it free, version 2.0.10 as of 2026-12-03 | [Plugin](https://code.claude.com/docs/en/jetbrains) for IntelliJ IDEA, PyCharm, Android Studio, WebStorm, PhpStorm, GoLand and more; runs `claude` in the IDE's integrated terminal, so you install the CLI separately; shows diffs, shares the current selection and diagnostics; listed as "[Beta]" on the Marketplace |
| Terminal | CLI with a TUI (`/undo`, Shift+Tab auto-approve), headless `--json`, and [ACP](https://docs.cline.bot/usage/acp) for Zed, Neovim and Emacs via `cline --acp` | Native terminal CLI; headless with `claude -p` |
| Other shapes | Desktop app (macOS; Windows in beta), SDK, Kanban preview, scheduled runs | Desktop app, web |

For Cline on JetBrains, the Marketplace listing and Cline's pricing page disagree. The [Cline docs](https://docs.cline.bot/getting-started/installing-cline) give install steps (Settings, Plugins, Marketplace, search Cline), and the [JetBrains Marketplace listing](https://plugins.jetbrains.com/plugin/28247-cline) marks the plugin free. But Cline's own [pricing page](https://cline.bot/pricing) puts the "JetBrains Extension" in the Enterprise column, and its FAQ says Enterprise "includes JetBrains extension". I did not install JetBrains to settle it. Look at the pricing page before you install. For Claude Code, the JetBrains plugin needs the CLI installed separately and is marked beta; I did not test it either.

For other editors, Cline's [ACP support](https://docs.cline.bot/usage/acp) connects Zed, Neovim and Emacs to the CLI with `cline --acp`. JetBrains AI Assistant can connect to Cline over ACP too. Under ACP nothing is auto-approved by default; you open it up with a session toggle or `--auto-approve true`. Claude Code's terminal workflow is the CLI itself, which is what the headless test below runs.

## The task and commands to repeat it

I ran the headless test on 18 November 2026 on Linux with Node `v22.23.1`, Claude Code `2.1.322` and Cline CLI `3.0.74`. Both used `deepseek-flash`, identified by DeepSeek as DeepSeek-V4.1-Flash. I ran everything under an isolated HOME, with configuration directories created new for this test and shared by all runs of the same agent, so my own instructions and permission settings could not affect the results.

The fixture was a three-file Node repository. `npm test` ran `node --test`; two of four tests initially failed. The function replaced each separator individually and left hyphens at the edges.

Save the files below in a throwaway checkout and commit the failing version. Start each attempt from that version. These short commands use your installed versions and user settings; to compare defaults, use the tested versions and fresh settings described above.

`package.json`:

```json
{"name":"slug-fixture","version":"1.0.0","type":"module","scripts":{"test":"node --test"}}
```

`src/slug.js`:

```js
export function slugify(title) {
  return title.toLowerCase().replace(/[^a-z0-9]/g, "-");
}
```

`test/slug.test.js`:

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify } from "../src/slug.js";

test("basic", () => assert.equal(slugify("Hello World"), "hello-world"));
test("collapses runs", () => assert.equal(slugify("Cline  vs -- Claude Code"), "cline-vs-claude-code"));
test("trims edges", () => assert.equal(slugify("  Hi! "), "hi"));
test("empty", () => assert.equal(slugify(""), ""));
```

### Claude Code through DeepSeek

With Claude Code installed, use [DeepSeek's Anthropic-compatible endpoint](https://api-docs.deepseek.com/quick_start/agent_integrations/claude_code). I pinned the model as follows; DeepSeek's guide also sets the Haiku variable, which keeps Claude Code's smaller background model on DeepSeek too. Replace the quoted key placeholder before running:

```bash
export ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic
export ANTHROPIC_AUTH_TOKEN="<your DeepSeek API key>"
export ANTHROPIC_MODEL=deepseek-flash
export ANTHROPIC_DEFAULT_HAIKU_MODEL=deepseek-flash
claude -p "The tests fail. Fix the bug in src/slug.js so that npm test passes. Do not change the tests." \
  --permission-mode acceptEdits \
  --allowedTools "Bash(npm test)" \
  --output-format json
```

### Cline CLI through DeepSeek

Set the same provider key, then run:

```bash
npm install -g cline
export DEEPSEEK_API_KEY="<your DeepSeek API key>"
cline -P deepseek -k "$DEEPSEEK_API_KEY" -m deepseek-flash --json \
  "The tests fail. Fix the bug in src/slug.js so that npm test passes. Do not change the tests."
```

The [Cline CLI docs](https://docs.cline.bot/usage/cli-overview) say headless mode activates with `--json`, piped stdin or redirected output. Its JSON output is an event stream.

After either agent, run:

```bash
git status --short && npm test && git diff --name-only
```

The expected changed path is `src/slug.js`, with test files untouched and all four tests passing. Exit code 0 alone did not establish that the fix landed.

## Default permissions when nobody approves

For Claude Code vs Cline in a script, the default permissions made the biggest difference in my runs. [Claude Code's permission docs](https://code.claude.com/docs/en/permission-modes) say that since `v2.1.302`, `claude -p` without a permission mode starts in Manual mode. Calls needing approval are denied unless another mechanism allows them.

The [Cline CLI README](https://github.com/cline/cline/blob/main/apps/cli/README.md) says tool calls are auto-approved by default and one-shot runs use yolo mode. So the same prompt, run unattended with each tool's defaults, edits files in one agent and not in the other.

All rows below used the fix prompt printed above. Times are wall time; run IDs identify separate attempts.

| Configuration | Runs and time | Result after the process ended | Exit |
|---|---|---|---|
| Claude Code, no permission mode | E1a: 45.7s; E1b: 82.9s | No edit; two tests still failed | 0 |
| Claude Code, `acceptEdits` and `Bash(npm test)` allowed | E3: 7.8s; E14: 10.5s | Only source changed; 4/4 passed | 0 |
| Claude Code, `dontAsk` and `Read,Edit,Bash(npm test)` allowed | E4: 8.4s | Only source changed; 4/4 passed | 0 |
| Cline, default approvals | E2a: 10.1s; E2b: 9.8s; E15: 10.7s | Only source changed; 4/4 passed | 0 |
| Cline, `--auto-approve false` | E5 | Tools blocked; tests unfixed; aborted | 0 |
| Cline, `--plan` | E8 | No file changed | 0 |

Claude Code's default runs recorded 9 and 16 permission denials. Every attempted Edit, Write or Bash call was denied. It printed the correct fix in its answer, but the file stayed unchanged, and its JSON reported `is_error: false`. Neither the exit code nor `is_error` tells you the fix never landed. The clearest signal in the JSON is the list of permission denials, so an unattended job has to check the files itself. Orbi builds that check into delivery: a reviewer session that did not write the code inspects the diff and tests, and the PR merges only after CI passes on a commit containing the latest base. [Start with Orbi Cloud: subscribe first, 14-day full refund](https://orbi.build/cloud/?ref=blog-cline-vs-cc).

With auto-approval disabled, Cline said its tools needed approval in a TTY session, or interactive terminal. It then asked a question that nobody was there to answer. These fields came from the failed attempts:

```text
Claude Code E1a: "is_error": false
Cline E5: "type": "run_result", "finishReason": "aborted"
```

The Claude Code command above uses `acceptEdits` to allow file edits and separately approves the test command. For CI, I would use the documented `dontAsk` mode and list the allowed tools explicitly. Despite the name, `dontAsk` is the strict option: any call that still needs approval is denied instead of prompting. This command also passed:

```bash
claude -p "The tests fail. Fix the bug in src/slug.js so that npm test passes. Do not change the tests." \
  --permission-mode dontAsk \
  --allowedTools "Read,Edit,Bash(npm test)" \
  --output-format json
```

The [unattended guide](/blog/run-claude-code-unattended/) covers running the process. Reserve `bypassPermissions` or `--dangerously-skip-permissions` for isolated containers; [Claude Code yolo mode](/blog/claude-code-yolo-mode/) explains that broader permission choice.

I also asked, "Why does npm test fail in this repo?" Neither default agent edited files. Claude Code diagnosed from reading despite three denied test calls; Cline ran the tests and diagnosed. Both exited 0. Cline's auto-approval permitted edits, but this diagnostic prompt did not cause one.

### Bad credentials fail differently

| Wrong DeepSeek key | Error | Wall time | Exit |
|---|---|---|---|
| Claude Code | `Failed to authenticate. API Error: 401` | 178.5s, including retries | 1 |
| Cline | `Authentication Fails` | 1.2s | 1 |

Claude Code kept retrying the 401 for about three minutes before it exited, so give the step its own timeout if a stuck credential should not hold up the job.

## Token use on the same model

The token ranges below come from one small task: three successful Cline runs with default approvals and two successful Claude Code `acceptEdits` runs. They are too limited to serve as a benchmark.

| Agent | Input tokens, including cache reads | Cached input subset | Output tokens |
|---|---|---|---|
| Cline, E2a/E2b/E15 | 33,588 to 42,217 | 25,856 to 34,304 | 849 to 959 |
| Claude Code, E3/E14 | 59,710 to 74,426 | 46,976 to 61,184 | 655 to 783 |

Each column shows its own lowest and highest value across the runs, so the endpoints in one column may come from a different run than those in the next.

For Claude Code, I added `input_tokens` and cache-read tokens: E3 was 12,734 + 46,976; E14 was 13,242 + 61,184. Cline's `inputTokens` already includes cache reads, so adding them again would double-count them.

With the minimal prompt `reply ok` in the isolated setup, Claude Code used 11,162 input tokens and Cline used 5,325. The input includes the agent's context even for a prompt this short. Cline used fewer input tokens in this setup; a larger repository still needs its own measurement.

## What the test runs cost

[DeepSeek's `deepseek-flash` list prices](https://api-docs.deepseek.com/quick_start/pricing), per million tokens. I rechecked them on 10 December 2026; they are unchanged:

| Token category | Off-peak | Peak |
|---|---|---|
| Cache-hit input | $0.003 | $0.006 |
| Cache-miss input | $0.15 | $0.30 |
| Output | $0.60 | $1.20 |

Peak hours are 01:00 to 04:00 and 06:00 to 10:00 UTC, Monday through Friday, excluding Chinese public holidays; all other hours, including weekends and those holidays, are off-peak. My runs were around 02:00 UTC on Wednesday, inside a peak window.

Claude Code reported about $0.081 in `total_cost_usd` for E14 while printing `[claude-code:unrecognized_model]`. The same JSON marks its cost basis as `unknown`, so ignore that field with third-party models. Cline reported about $0.0018 for E15. That matches DeepSeek's off-peak price for its token counts, although the run fell inside a peak window, so Cline's figure appears to leave out the peak rate. These tool-reported values do not establish a ratio between actual charges.

Working from the token counts above at peak list price, E14 comes to about $0.0053 (13,242 × $0.30 + 61,184 × $0.006 + 783 × $1.20, per million) and E15 to about $0.0035 (7,732 uncached × $0.30 + 25,856 × $0.006 + 849 × $1.20). The DeepSeek account balance, displayed to 0.01 CNY, had not moved when I checked 20 seconds after each run, so I could not confirm the actual charge from the account.

## Cline vs Codex

I tested Codex CLI `0.167.0` on the same fixture using its default `gpt-6.2-sol` through a ChatGPT login. This was a different model, so there is no token comparison.

```bash
codex exec "The tests fail. Fix the bug in src/slug.js so that npm test passes. Do not change the tests."
```

With fresh configuration, the default sandbox was read-only and approval was `never`. It changed nothing, exited 0 and took 28 seconds. Allowing workspace writes fixed the source and passed all four tests in 15 seconds:

```bash
codex exec -s workspace-write "The tests fail. Fix the bug in src/slug.js so that npm test passes. Do not change the tests."
```

On the same fixture, Cline's default one-shot run needed no extra flag: it auto-approved its tools and fixed the bug (4/4 passing), while Codex's default changed nothing until I allowed workspace writes. Codex's read-only default is the safer one until you have watched a script run. Since Codex's default run here, like Cline's `--plan` and blocked runs earlier, returned 0 without changing a file, the script also needs to check the files. [OpenCode vs Codex](/blog/opencode-vs-codex/) has a separate headless comparison; [Codex usage limits](/blog/codex-usage-limits/) covers allowance questions.

## Which should you choose

You want to hand off Issues and come back to reviewed, merged PRs. Start with [Orbi](https://orbi.build/cloud/?ref=blog-cline-vs-cc). You describe the change in a sentence or two. It drafts the Issue, implements, runs tests, gets an independent review, and merges after CI passes on a commit containing the latest base.

You want open source, your own model keys or local models, and a panel in VS Code. Choose Cline. It has a JetBrains plugin too; check the pricing page first, as noted above. It is Apache-2.0, connects to 30+ providers plus local Ollama and LM Studio, and ClinePass is a flat $9.99/month for open-weight models.

You already pay for a Claude subscription and want Anthropic's own models in a terminal workflow with strict permissions in CI. Choose Claude Code. Pro at $20/month includes it, `dontAsk` plus an explicit allow-list keeps unattended runs tight, and the VS Code extension and the beta JetBrains plugin cover editor users.

You want both. Per the docs, Cline's [Claude Code provider](https://docs.cline.bot/provider-config/anthropic) routes Cline through your Claude subscription, so one plan can drive either tool. I did not test that provider.

## Where Orbi fits

With Cline you can automate runs yourself, including [scheduled runs](https://github.com/cline/cline/blob/main/apps/cli/README.md) via `cline schedule create ... --cron`, and with Claude Code you can script `claude -p`. Either way, someone still has to review the diff and merge. Here is the loop with Orbi, step by step:

1. Sign in with GitHub, install the Orbi GitHub App, and pick the repository.
2. Describe the change in a sentence or two. Orbi reads the repository and drafts the Issue, which takes a minute or two. Existing Issues work too. Nothing is delivered until you hand the Issue off.
3. After the handoff, Orbi implements the change in its own working copy and runs the tests. You do not need to watch.
4. A separate session that did not write the code reviews the work. It sends the work back for fixes when it falls short.
5. CI has to pass on a commit that contains the latest base before the reviewed code merges. If you want to approve merges yourself, require an approving review in branch protection and Orbi stops and waits.

From Claude Code you can hand work to Orbi without leaving the editor: the [Orbi plugin](https://github.com/orbi-build/orbi/blob/main/integrations/claude-plugin/README.md) provides `/orbi:ship`, which writes the current task as an Issue and, in a repository Orbi delivers, hands it to Orbi once you confirm. `/orbi:status` lists the deliveries in progress. Those `/orbi:` commands load in Claude Code and Cursor. For Cline, I verified this skill installation:

```bash
cline skill add orbi-build/orbi --skill write-ai-ready-issue -y
```

It copied `write-ai-ready-issue` into `./.agents/skills/write-ai-ready-issue`, the folder the skills CLI uses for Cline. Once installed, the skill lets you ask Cline to write the task as an Issue. According to the plugin README, the same skill also loads in Codex, Copilot and Cursor. [Orbi compared with Claude Code](/compare/claude-code/) explains the handoff. Orbi Cloud Solo lists at US$29/month with model use included (US$14.50 with the founding-member discount while places last), and the first subscription payment gets a 14-day full refund.

[Start with Orbi Cloud: subscribe first, 14-day full refund](https://orbi.build/cloud/?ref=blog-cline-vs-cc).

## FAQ

### Is Cline free?

The software is free and [Apache-2.0](https://github.com/cline/cline/blob/main/LICENSE). You pay for inference: through your own provider key, through Cline's usage billing, or through [ClinePass](https://docs.cline.bot/getting-started/clinepass) at $9.99/month for open-weight models. Enterprise is custom pricing.

### Can I use Cline with a Claude Pro or Max subscription?

Per the docs, yes. Cline has a [Claude Code provider](https://docs.cline.bot/provider-config/anthropic): install and log in to the Claude CLI, select that provider in Cline and point it at the `claude` path, and Cline runs on your subscription allowance instead of API billing. The docs note limited streaming, image upload and prompt caching this way. I did not test this provider.

### Does Claude Code have a free tier?

No. The [Claude Free plan](https://claude.com/pricing) does not include Claude Code. You need a paid plan (Pro $20/month, Max from $100/month, Ultra $200/month) or a Claude Console account billed by API usage.

### Cline vs Claude Code in VS Code: which extension should I install?

Both ship a VS Code extension. The [Claude Code extension](https://code.claude.com/docs/en/vs-code) needs VS Code 1.94.0+, bundles its own Claude Code, and requires a paid Claude plan or Console account. The [Cline extension](https://docs.cline.bot/getting-started/installing-cline) is open source, asks approval for every action by default, and works with whatever model keys you bring. If you already pay for Claude, the Claude Code extension is the shorter path; if you want open source and your own models, install Cline.

### Does Cline have a CLI?

Yes. `cline` runs a TUI with `/undo` and Shift+Tab auto-approve, `--json` runs headless for scripts, `cline mcp` manages MCP servers, and [`cline --acp`](https://docs.cline.bot/usage/acp) exposes it to Zed, Neovim and Emacs. The headless test in this post uses it.

### Which uses fewer tokens, Cline or Claude Code?

In my 18 November test on the same model, Cline used less. On the fix task, Cline's three runs took 33,588 to 42,217 input tokens against Claude Code's 59,710 to 74,426, and on a minimal `reply ok` prompt, 5,325 against 11,162. That is one small task and a handful of runs, too small to serve as a benchmark.

## Related

- [Cursor vs Claude Code: workflow, plans and usage](/blog/cursor-vs-claude-code/)
- [OpenCode vs Codex CLI: same model, headless](/blog/opencode-vs-codex/)
- [Run Claude Code unattended](/blog/run-claude-code-unattended/)
- [Orbi compared with Claude Code](/compare/claude-code/)
- [Orbi Cloud](/cloud/?ref=blog-cline-vs-cc)