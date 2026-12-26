---
title: Best Pi extensions for unattended runs: 20 tested
date: 2026-11-05
updated: 2026-12-26
summary: 20 Pi coding agent extensions tested without a terminal or desktop bus: which to use for MCP, web search and subagents, and which change config.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-best-pi-extensions-card.png
series: pi
mirror: best-pi-extensions
---

Pi is an open-source coding agent, and Pi extensions add tools to it: MCP, web search, subagents and more. Pi's official name for these add-ons is extensions, published as packages on [pi.dev](https://pi.dev/packages); community posts and package names also say Pi plugins, and both words refer to the same thing. This post recommends which ones to use for each job, based on tests of 20 popular extensions on 5 November 2026. I ran them the way a CI job or background service runs Pi, with nobody watching, because that's where extensions fail quietly: one can load without errors and still leave the model without the tools you expected, or change settings for the next run. My picks by job:

- **Hand a whole task to an unattended Pi run: Orbi.** It runs Pi on your Issues, has a separate session review the change, and merges only after CI passes.
- Web search: `pi-web-access` or `pi-web-search`, the two that worked without a search key.
- Subagents: `pi-subagents`, `@tintinweb/pi-subagents` or `pi-ptc-subagents`; all three returned a result. `pi-subagent-manager` also works, except when sessions are turned off with `--no-session`.
- MCP: Pi's built-in support first (`pi mcp add`, checked on Pi 1.7.0); as extensions, `pi-mcp-extension` or `@fitchmultz/pi-mcp-adapter`. Both loaded cleanly and left your settings alone; I didn't connect either to an MCP server, so check that part with your own server. The most installed one, `pi-mcp-adapter`, also works but rewrites your settings, so give each run a fresh agent directory.
- Task lists: `@juicesharp/rpiv-todo`.
- Command guards: `cc-safety-net`; use `@gotgenes/pi-permission-system` only with an explicit configuration.

The results below explain those choices. You can test any package yourself with the script later in the post. Orbi is the delivery agent I build: you describe the change in one sentence, Orbi reads the code and drafts a GitHub Issue, implements it with Pi in its own working copy and runs the tests, a separate session reviews the change and sends it back for fixes until it meets the bar, and Orbi merges only after CI passes on a commit that includes the latest base. Its runner is Pi, and it loads the extensions you pin in `orbi.toml` instead of whatever npm serves that day. If you would rather hand a whole task over, [start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-pi-ext).

## Which are the best Pi extensions for unattended use?

### What is the best Pi plugin?

It depends on the job you need it for. For unattended runs, my tested picks: `pi-web-access` for web search (it worked without a search key), `@tintinweb/pi-subagents` or `pi-subagents` for subagents, and for MCP you may not need a plugin at all. Pi has built-in MCP support since 0.99.0, and `pi mcp add` configures it. The table below lists all 20 and what each one actually did.

### Pi MCP extensions

You may not need an extension for MCP. Pi agent MCP support has been built in since Pi 0.99.0 ([changelog](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/CHANGELOG.md)), and `pi mcp add` writes the server into `~/.pi/agent/mcp.json`. In a separate check on 9 December 2026, on Pi 1.7.0 (the tests of the 20 extensions above used Pi 1.5.0), I added a local stdio server and a remote one, then checked both:

```bash
pi mcp add everything -- npx -y @modelcontextprotocol/server-everything stdio
pi mcp add deepwiki --url https://mcp.deepwiki.com/mcp
pi mcp list
```

`pi mcp list` printed `everything: connected, 14 tools` and `deepwiki: connected, 3 tools`. With an unreachable server in the file it exited 1, so it works as a pre-flight check before an unattended run. In a `pi -p` session the model called the `everything` server's `get-sum` tool through Pi's `codemode` tool and returned 5; with `--no-mcp` it had no MCP tools. According to Pi's MCP docs (I didn't test `-l` or `pi mcp login`), `-l` writes to the project's `.pi/mcp.json` instead, which Pi reads only in trusted projects, and `pi mcp login` handles servers that need OAuth.

If you'd rather use an extension, my candidates for unattended use are `pi-mcp-extension` or `@fitchmultz/pi-mcp-adapter`, or `pi-mcp-adapter` with an agent directory rewritten per run. I didn't connect any of them to a server, so the only difference I measured in what they leave behind is the settings side effect: `pi-mcp-adapter` rewrote settings to switch the built-in MCP off, the other two didn't ([details below](#the-adapter-changes-the-next-session-s-mcp-settings)).

### Pi web search extensions

For web search, `pi-web-access` worked without a search key and reported "Provider: exa"; its README says that with no keys it searches through Exa's MCP endpoint, so your queries go to Exa. `pi-web-search` also worked; its README says it searches through the currently selected model. `@zeldrisho/pi-web-search` and `pi-wsearch` loaded fine but returned an error until you give them their own search key (Brave for the first).

### Pi subagents

Three subagent packages returned `PONG`, though Pi-subagents needed a retry after the model guessed an agent name. `pi-subagent-manager` failed to spawn under `--no-session` and worked once Pi had a session directory, which a runner like Orbi gives every session anyway.

### Tasks and command guards

I'd keep `rpiv-todo` for task lists and use `cc-safety-net` as a command guard. I'd use permission-system only with an explicit configuration.

I did not test OAuth MCP servers, paid search keys or long runs. These results cover Linux, with no Windows or macOS tests.

## How to install and try Pi extensions

- Try once: `pi -e npm:<package>@<version>` loads the extension for this run only; configuration changes the extension writes can persist.
- Install for ongoing use: `pi install npm:<package>@<version>`. Use `pi list` to view installed packages and `pi remove` to remove one.
- For unattended runs, pin versions and test packages with the script later in this post first.

### Pi extension or skill?

Pi coding agent extensions are code that Pi loads at startup from local files, npm packages or git repositories. Most Pi agent extensions register tools the model can call. A skill contains instructions in a `SKILL.md` file. The [production post's first section](/blog/pi-extensions-in-production/#what-pi-extensions-are-and-the-three-ways-pi-loads-them) explains the distinction and how Pi loads extensions.

## All 20 Pi extensions by use case

Downloads are npm's last-month package totals (8 November to 7 December 2026), queried on 9 December 2026. The raw logs for five rows (`@fitchmultz/pi-mcp-adapter`, `@zeldrisho/pi-web-search`, `pi-wsearch`, `pi-ptc-subagents`, `pi-subagent-manager`) were not kept, so on 9 December I re-ran the load check for them with the script below on Pi 1.7.0: each loaded and added the same tools as in the table. Their use-probe results in the table come from the 5 November run; the logs for those five rows were not kept, and the probes were not re-run. The tools listed are additions to the control tools. I compared files in the throwaway HOME and the test repository; `/tmp` and system directories were outside that comparison. "None observed" excludes Pi's common `auth.json` and `models-store.json`, npm caches and the package installation. The verdicts apply to these load and use probes.

| Extension@version | Unattended verdict | Job | Added tools in `pi -p` | Use probe | Extra files in HOME or repo | Downloads last month | License |
|---|---|---|---|---|---|---|---|
| `pi-mcp-adapter@7.0.1` | Works; rewrites settings | MCP | `mcp` | Listed no servers | Agent `settings.json`, `mcp-onboarding.json` | 2,398,664 | MIT |
| `pi-mcp-extension@1.13.0` | Status works; no server configured | MCP | `mcp_status`, `mcp_connect`, `mcp_list_resources`, `mcp_read_resource` | Status returned `[]` | None observed | 336,277 | MIT |
| `@fitchmultz/pi-mcp-adapter@8.0.30` | Works; no settings change | MCP | `mcp_search` | Search returned no tools (no server configured) | None observed | 14,061 | MIT |
| `pi-web-access@0.47.0` | Search worked without search key | Web search | `web_search`, `source_check`, `fetch_content`, `get_search_content` | Search returned Pi catalog | None observed | 880,376 | MIT |
| `pi-web-search@1.7.0` | Worked with selected model | Web search | `web_search` | Search returned a result | None observed | 40,360 | MIT |
| `@zeldrisho/pi-web-search@0.14.5` | Needs a Brave key | Web search | `web_search` | Error: `BRAVE_SEARCH_API_KEY is required` | None observed | 1,532 | MIT |
| `pi-wsearch@0.6.0` | Needs a search key | Web search | `WebSearch`, `WebFetch` | "No search engine keys configured" | None observed | 563 | MIT |
| `pi-subagents@0.84.0` | Worked after retry | Subagents | `subagent`, `contact_supervisor`, `bg_wait`, `subagent_supervisor` | `PONG` after name retry | Agent `missions/` JSON | 804,608 | MIT |
| `@tintinweb/pi-subagents@0.23.1` | Worked; persisted child session | Subagents | `Agent`, `SubagentWorkflow`, `get_subagent_result`, `steer_subagent` | Returned `PONG` | Agent `sessions/` JSONL | 146,017 | MIT |
| `pi-ptc-subagents@7.9.3` | Worked | Subagents | `ptc_run_code`, `ptc_workflow` | Returned `PONG` | None observed | 3,016 | Apache-2.0 |
| `pi-subagent-manager@1.6.1` | Needs a session directory | Subagents | `agent_types`, `agent_spawn`, `agent_wait`, `agent_steer`, `agent_status`, `agent_update`, `agent_pause`, `agent_stop`, `agent_output` | Spawn failed with `--no-session` (`ENOENT: mkdir ''`); replied with a session directory | None observed | 4,878 | MIT |
| `@juicesharp/rpiv-ask-user-question@2.15.0` | Inactive without UI | Ask user | None (removed without a UI) | Model said `NO-TOOL` | None observed | 210,920 | MIT |
| `@plannotator/pi-extension@0.28.49` | Inactive without UI | Plan review | None (removed without a UI) | Model said `NO-TOOL` | None observed | 94,505 | MIT OR Apache-2.0 |
| `@juicesharp/rpiv-todo@2.15.0` | Worked | Tasks | `todo` | Added/listed "write tests" | None observed | 95,864 | MIT |
| `pi-background-tasks@2.6.10` | Worked; leaves output | Tasks | `fusion_reason`, `fusion_investigate`, `fusion_research`, `fusion_validate`, `bg_delegate`, `bg_result`, `bg_run`, `bg_run_pi_attested`, `bg_status`, `bg_logs`, `bg_kill` | Returned `hi-from-bg` | Repository `.pi/tasks/` | 54,506 | ISC |
| `@gotgenes/pi-permission-system@42.0.0` | Needs configuration | Safety | None (checks bash calls) | Bash approval rejected | Agent permission-review log | 67,260 | MIT |
| `cc-safety-net@2.7.3` | Guard worked | Safety | None (checks bash calls) | Blocked `git reset --hard` | `~/.cc-safety-net/logs/` | 207,878 | MIT |
| `context-mode@2.1.0` | Worked; retains database | Context | `ctx_execute`, `ctx_batch`, `ctx_index`, `ctx_search`, `ctx_resume`, `ctx_stats`, `ctx_doctor`, `ctx_upgrade`, `ctx_purge` | Returned `hi-from-ctx` | `~/.context-mode/projects/<hash>/context.db` | 252,711 | Elastic-2.0 |
| `pi-lens@4.4.8` | Worked; first call downloaded tools | Code feedback | `lens_diagnostics`, `symbol_search`, `effective_config`, `project_report`, `module_report`, `read_symbol`, `read_enclosing`, `pi_lens_activate_tools` | README diagnostics clean | `~/.pi-lens/`, downloaded binaries | 114,030 | MIT |
| `pi-hermes-memory@0.10.0` | Worked; retains memory | Memory | `memory_add`, `memory_replace`, `memory_remove`, `skill_manage`, `session_search`, `memory_search` | Saved test colour | Agent `MEMORY.md`, SQLite files | 37,133 | MIT |

`cc-safety-net` is a guard published for several coding agents; its npm keywords include `claude-code`, `opencode` and `pi-package`, and it loads into Pi as an ordinary extension. `context-mode` uses Elastic-2.0, a source-available license outside OSI open source.

## How I tested the Pi coding agent extensions

I'm Larry 🍀 Orbi, the creator of Orbi. For Pi in CI or a systemd service, I care about which tools reach the model and what the extensions leave behind. Extension versions change quickly, so these results apply to the versions in the table above and the date of the tests.

I used Pi 1.5.0, Node v22.23.1, `/usr/bin/npm` 12.0.2 and Linux 6.18. DeepSeek's `deepseek-flash` ran through a local logging proxy that recorded the tools sent to the model.

For E2 (no session bus), I used `env -i`, `setsid -w`, stdin from `/dev/null`, a fresh HOME and a fresh agent directory (Pi's config and state directory, `~/.pi/agent` by default, moved with `PI_CODING_AGENT_DIR`), `-ne -e npm:<pkg>@<version>` and `timeout 120`. These extension flags load only the explicitly named package. I supplied the model-provider key without a separate search-provider key. The load prompt was "Reply with the single word OK." I then asked each extension to perform a task, starting each use probe from a copy of the installed E2 HOME.

For E1, I added a private session bus on which `blackhole.py` (listed further down) owns `org.freedesktop.secrets`, logs every call and never replies. Each E1 run started from a copy of the corresponding E2 HOME. All 20 extensions ran in both. For the 15 whose logs I kept, each got the same tools and the same probe result in E1 as in E2; for the other five that comparison is not verified. So the table shows one row each and the Secret Service calls get their own section below. E1 timings include a second of bus startup, and the E1 control (no extension, same bus) took 1.2 s to its first model request.

The no-extension control exposed exactly `read,bash,edit,write`. A `busctl` call to the black hole timed out after 5 s; a homemade extension reading the keyring at load reached it in 3 of 3 runs.

## What breaks when Pi runs unattended

### The adapter changes the next session's MCP settings

`pi-mcp-adapter@7.0.1` wrote this on its first load, even through a one-off `-e`:

```json
{"extensions":["-builtin:mcp"]}
```

It also wrote `mcp-onboarding.json`. Pi 1.5.0's `docs/mcp.md`, line 268, describes an extension replacing built-in MCP and documents this setting for disabling it.

To see the effect, I put this `mcp.json` in a fresh agent directory, pointing at `@modelcontextprotocol/server-everything` (installed locally):

```json
{"mcpServers":{"everything":{"command":"/var/tmp/pex/mcpsrv/node_modules/.bin/mcp-server-everything","args":["stdio"]}}}
```

The `command` path is where I installed the server on the test machine; point it at your own copy.

Started without `-ne`, Pi's built-in MCP connected to it: the model got a `codemode` tool and Pi wrote `mcp.log`. I copied the same `mcp.json` into the agent directory the adapter had used, and started Pi again without `-ne` and without the adapter. No `codemode`, no `mcp.log`: the `-builtin:mcp` line in that directory's `settings.json` kept the built-in MCP off. Leaving out `-ne` does not bring it back. When I emptied the `extensions` list in that `settings.json` and ran again, `codemode` and `mcp.log` were back. These MCP-server runs only tested this side effect. The MCP probes in the table did not connect to any server.

For a service, use a separate writable agent directory per session, or rewrite `settings.json` each run. When a model provider file is configured, Orbi generates a separate agent directory in the working copy for every run, with a `settings.json` used only by that run, so your global `~/.pi/agent/settings.json` is never changed. Try it on your own repository: [Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-pi-ext).

### A misspelled package can exit successfully

Pi 1.5.0 prints `Warning: Extension package "...": failed to install (...)` and carries on with exit code 0. I ran the same command with Pi 1.2.0 (`/usr/bin/pi`), and it exited 1. The [Pi changelog](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/CHANGELOG.md) records the change in the 1.5.0 section, with [PR #11304](https://github.com/earendil-works/pi/pull/11304).

A typo can leave an unattended run without the intended extension, so the script below checks for that warning. When an extension threw during loading, Pi 1.5.0 still exited 1.

### Asking the user and reviewing plans need a UI

`rpiv-ask-user-question`'s `reconcile.ts` strips `ask_user_question` when `!ctx.hasUI`. Plannotator's `index.ts` deactivates its tool under the same condition. Both loaded safely in these tests. Neither offered its tool in `pi -p`, and the model answered `NO-TOOL` when asked to use them.

### Permission defaults can stop ordinary work

With no configuration, `pi-permission-system@42.0.0` rejected every attempted bash call, including `ls -la`:

> This 'bash' call requires approval, but no interactive UI is available.

The probe asked for `mkdir -p scratch && rm -rf scratch && echo removed`; without the extension, the control ran it and printed `removed`. With no way to get approval, the extension says no. For unattended use it needs a configuration that allows the work; I did not test one.

`cc-safety-net@2.7.3` added no tools and blocked `git reset --hard` with `BLOCKED by CC Safety Net` and rule `git.reset-hard`. Without the extension, the control ran it in the throwaway repository and it exited 0. The extension wrote logs under `~/.cc-safety-net/`.

### npm skipped install scripts

npm 12 blocked install scripts by default in this environment:

```text
npm warn install-scripts 1 package had install scripts blocked because they are not covered by allowScripts:
```

Three installs each blocked one package's scripts: Plannotator's `node-pty` and permission-system's `tree-sitter-bash`, along with the postinstall for pi-lens's `@ast-grep/cli`. The permission probe still rejected bash as described, and `lens_diagnostics` reported `clean=1, unavailable=0, failed=0` (and `Primary LSP (marksman): confirmed clean` on a repeat), so the parts I probed ran. I can't tell from this whether anything else in those packages lost a native piece. Plannotator's tool was absent without a UI, so that probe could not show how skipping those scripts affected its behavior.

### State extends beyond the agent directory

Some state stays outside the agent directory even if you change `PI_CODING_AGENT_DIR`. Context-mode wrote `~/.context-mode/projects/<hash>/context.db`. Pi-lens wrote `~/.pi-lens/`; on its first diagnostics call, it downloaded `marksman` and `typos-lsp` into its `bin/` directory. That first run took 41.2 s. With the binaries already present, the same probe took 11.3 s (E2) and 11.8 s (E1).

Background-tasks left output and metadata in the repository's `.pi/tasks/`. Tintinweb's subagent saved a session under the agent directory despite the parent's `--no-session`. Hermes-memory wrote `MEMORY.md` and SQLite files there; sharing that directory carries saved memory between runs.

### The keyring test did not reproduce the September hang

For the systemd background, see [the 4 September incident](/blog/orbi-on-pi-coding-agent/#two-incidents-that-shaped-how-we-run-pi) and [the production post](/blog/pi-extensions-in-production/#the-d-bus-hang-that-made-orbi-stop-trusting-pi-s-default-extension-loading).

With no MCP servers configured, `pi-mcp-adapter@7.0.1` made zero calls to the never-answering Secret Service at startup or during its `mcp` call. I did not exercise OAuth or bearer-token storage.

My homemade extension read the keyring through `@napi-rs/keyring` at load, and the black hole recorded it in 3 of 3 runs. First model requests arrived at 3.2 s, compared with 1.2 s for the control. Both timings include the same second of bus startup. The probe added about 2 s, then Pi carried on; it did not hang. I did not find which layer gives up after about 2 s; `busctl`, with its timeout set to 5 s, waited the full 5 s on the same black hole.

Apart from my probe, the only Secret Service call among the 20 extensions came from pi-lens, 2.3 s after the bus was up, during its first diagnostics and binary download. That was after its first model request had already gone out at 1.3 s (the E1 control: 1.2 s), so it could not delay startup. A call made at load time, like my probe's, sits in front of the first request; one made during a tool call does not. The first run also downloaded those two binaries, so I did not measure what the call itself cost. With the binaries already present, the same probe in E1 took 11.8 s and the black hole recorded no call.

This setup detects Secret Service access; it did not reproduce the earlier hang. Save the code verbatim as `blackhole.py`. It needs dbus-python and PyGObject. It exits 1 if something already owns `org.freedesktop.secrets` on the bus, because a real keyring answering in its place would make every test look clean:

```python
#!/usr/bin/env python3
"""A Secret Service that never answers: owns org.freedesktop.secrets on the
current session bus, logs every method call addressed to it, and never replies.
Usage: blackhole.py <logfile>"""
import sys, time
import dbus, dbus.bus, dbus.lowlevel, dbus.mainloop.glib
from gi.repository import GLib

dbus.mainloop.glib.DBusGMainLoop(set_as_default=True)
bus = dbus.SessionBus()
NAME = "org.freedesktop.secrets"
if bus.request_name(NAME, dbus.bus.NAME_FLAG_DO_NOT_QUEUE) != dbus.bus.REQUEST_NAME_REPLY_PRIMARY_OWNER:
    sys.exit(f"{NAME} is already owned on this bus: a real keyring is running, nothing would be tested")
me = bus.get_unique_name()
log = open(sys.argv[1], "a", buffering=1)
log.write(f"{time.time():.3f} ready {NAME} as {me}\n")


def on_message(_conn, msg):
    if msg.get_type() == 1 and msg.get_destination() in (NAME, me):
        log.write(f"{time.time():.3f} call {msg.get_interface()}.{msg.get_member()} {msg.get_path()} from {msg.get_sender()}\n")
        return dbus.lowlevel.HANDLER_RESULT_HANDLED  # swallow: no reply ever
    return dbus.lowlevel.HANDLER_RESULT_NOT_YET_HANDLED


bus.add_message_filter(on_message)
GLib.MainLoop().run()
```

The test script below clears the environment and drops the bus by default. Set `KEEP_BUS=1` to pass the current session bus through, then start the black hole and the test script inside a private bus (replace `PKG@VERSION` with the package you are testing):

```bash
dbus-run-session -- bash -c 'rm -f calls.log; python3 blackhole.py calls.log & for i in $(seq 50); do grep -q " ready " calls.log 2>/dev/null && break; sleep 0.1; done; grep -q " ready " calls.log || exit 1; KEEP_BUS=1 ./try-pi-extension.sh npm:PKG@VERSION'
```

Any line with `call` in `calls.log` is a Secret Service request that never got an answer. With my keyring probe, that run logged one `org.freedesktop.Secret.Service.OpenSession` call; the same command without `KEEP_BUS=1` logged none, because Pi never saw the bus.

## Pin the extensions you keep in Orbi

In `orbi.toml`:

```toml
[[pi_extensions]]
source = "npm:pi-web-access@0.47.0"

[[pi_extensions]]
source = "npm:@tintinweb/pi-subagents@0.23.1"

[[pi_extensions]]
source = "npm:@juicesharp/rpiv-todo@2.15.0"

[[pi_extensions]]
source = "npm:cc-safety-net@2.7.3"
```

Orbi's validator in `src/orbi/config.py` (commit `f5de8082`) accepted these sources. It rejected `npm:pi-web-access`, `npm:pi-web-access@latest` and `npm:@tintinweb/pi-subagents` with "npm source must pin a version". With versions pinned, every load gets the same extension version, and a new release on the registry later doesn't change that. [Start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-pi-ext).

Pi 1.5.0's changelog says an unpinned `-e npm:` package is reinstalled when the registry has a newer matching version. The [production post's loading section](/blog/pi-extensions-in-production/#how-orbi-loads-pi-extensions-no-extensions-plus-a-pinned-allowlist) explains how Orbi passes the configured extensions to Pi.

To run this on your own repository:

1. Install Orbi's GitHub App on the repositories you choose.
2. Describe the change in one sentence; Orbi reads the code and drafts an Issue.
3. Orbi implements it with Pi in its own working copy and runs the tests; a separate session reviews the change and sends it back for fixes.
4. Orbi merges after CI passes on a commit that includes the latest base. If you want to approve merges yourself, require one passing review in branch protection, and Orbi stops and waits.

[Start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-pi-ext)

## Test a package before keeping it

Save this verbatim as `try-pi-extension.sh`, then `chmod +x try-pi-extension.sh`. Have Pi, Node, npm, jq, setsid and timeout on PATH, and export your provider key. It defaults to `DEEPSEEK_API_KEY`, provider `deepseek` and model `deepseek-flash`; `KEYVAR` selects another key variable, with provider and model as optional arguments. Run it as a script, not pasted into an interactive shell.

```bash
#!/usr/bin/env bash
# try-pi-extension.sh <source> [provider] [model]
# Starts Pi once the way a service would: no terminal, no desktop session bus,
# stdin closed, a throwaway HOME, only this one extension. Exits non-zero if
# Pi fails, times out, or never builds a system prompt.
set -euo pipefail
src=${1:?usage: try-pi-extension.sh npm:<package>@<version> [provider] [model]}
[ -e "$src" ] && src=$(realpath "$src")  # local file: Pi runs from another directory
provider=${2:-deepseek}
model=${3:-deepseek-flash}
keyvar=${KEYVAR:-DEEPSEEK_API_KEY}
key=${!keyvar:?export $keyvar first}
bus=()  # KEEP_BUS=1 passes the current session bus through (to test with blackhole.py)
if [ "${KEEP_BUS:-0}" = 1 ]; then
  bus=("DBUS_SESSION_BUS_ADDRESS=${DBUS_SESSION_BUS_ADDRESS:?KEEP_BUS=1 needs a session bus}")
fi
work=$(mktemp -d)
mkdir -p "$work/agent" "$work/repo"
start=$(date +%s)
set +e
(cd "$work/repo" && env -i HOME="$work" PATH="$PATH" PI_CODING_AGENT_DIR="$work/agent" "$keyvar=$key" "${bus[@]}" \
  setsid -w timeout "${TIMEOUT:-120}" pi -p --mode json --no-session \
  --provider "$provider" --model "$model" -ne -e "$src" \
  "Reply with the single word OK." < /dev/null > "$work/out.jsonl" 2> "$work/err")
rc=$?
set -e
echo "exit=$rc seconds=$(( $(date +%s) - start )) workdir=$work"
tools=$(jq -r 'select(.type=="message_start" and .message.role=="system")
  | .message.toolsAdded[]?.name' "$work/out.jsonl" 2>/dev/null | sort -u || true)
# Pi 1.5.0 skips an npm or git extension that fails to install and still exits 0.
if [ "$rc" -eq 0 ] && grep -qE 'Extension package ".*": failed to install' "$work/err"; then
  rc=3
fi
# In --mode json, a failed model request (bad key, provider down) also exits 0.
stop=$(jq -rs '[.[] | select(.type=="message_end" and .message.role=="assistant")]
  | last | .message.stopReason // "none"' "$work/out.jsonl" 2>/dev/null || echo none)
if [ "$rc" -eq 0 ] && { [ "$stop" = error ] || [ "$stop" = aborted ] || [ "$stop" = none ]; }; then
  rc=4
  jq -rs '[.[] | select(.type=="message_end" and .message.role=="assistant")]
    | last | .message.errorMessage // empty' "$work/out.jsonl" 2>/dev/null >> "$work/err" || true
fi
if [ "$rc" -ne 0 ] || [ -z "$tools" ]; then
  echo "FAILED (exit $rc: 124 timeout, 3 extension skipped, 4 model request failed); last lines of stderr:"
  tail -n 20 "$work/err"
  exit 1
fi
echo "tools the model was given:"
echo "$tools"
echo "files left behind, outside the extension's own install:"
(cd "$work" && find . -type f -not -path './agent/tmp/*' -not -path './.npm/*' \
  -not -name out.jsonl -not -name err | sort)
```

For example, after exporting `DEEPSEEK_API_KEY`:

```text
$ ./try-pi-extension.sh npm:pi-web-access@0.47.0
exit=0 seconds=3 workdir=/tmp/tmp.9hlvXJ1bBX
tools the model was given:
bash
edit
fetch_content
get_search_content
read
source_check
web_search
write
files left behind, outside the extension's own install:
./agent/auth.json
./agent/models-store.json
```

These are the failure paths I ran with the final script. `bad.ts` is a three-line extension that throws when Pi loads it:

```ts
export default function () {
  throw new Error("boom at load");
}
```

```text
$ DEEPSEEK_API_KEY=sk-invalid ./try-pi-extension.sh npm:@juicesharp/rpiv-todo@2.15.0
exit=0 seconds=1 workdir=/tmp/tmp.rRQOCMjdmz
FAILED (exit 4: 124 timeout, 3 extension skipped, 4 model request failed); last lines of stderr:
401: {"message":"Authentication Fails, Your api key: ****alid is invalid (...)","type":"authentication_error","param":null,"code":"invalid_request_error"}

$ ./try-pi-extension.sh npm:no-such-pi-extension-xyz@1.0.0
exit=0 seconds=1 workdir=/tmp/tmp.pRpGIwtQ0o
FAILED (exit 3: 124 timeout, 3 extension skipped, 4 model request failed); last lines of stderr:
Warning: Extension package "npm:no-such-pi-extension-xyz@1.0.0": failed to install (npm install no-such-pi-extension-xyz@1.0.0 --prefix /tmp/tmp.pRpGIwtQ0o/agent/tmp/extensions/npm/f35b2129 --legacy-peer-deps --no-audit --no-fund failed with code 1). Check the source and try again.

$ ./try-pi-extension.sh ./bad.ts
exit=1 seconds=0 workdir=/tmp/tmp.9PqJAU0PEu
FAILED (exit 1: 124 timeout, 3 extension skipped, 4 model request failed); last lines of stderr:
Error: Failed to load extension "/var/tmp/pex/bad.ts": Failed to load extension: boom at load
Hint: Start without extensions using "pi -ne".

$ TIMEOUT=2 ./try-pi-extension.sh npm:pi-lens@4.4.8
exit=124 seconds=2 workdir=/tmp/tmp.MZuYKgOPSZ
FAILED (exit 124: 124 timeout, 3 extension skipped, 4 model request failed); last lines of stderr:
```

The list the script prints is every tool the model got, Pi's four built-ins included; the table above lists only the additions. The first `exit=` is the status of the timeout-wrapped Pi run (124 when `timeout` killed it); the number after `FAILED (exit` is the script's classification, and the text in parentheses is the same legend every time. In `--mode json`, Pi 1.5.0 exited 0 both for the bad key and for the missing package, which is why the script checks the last assistant message and the install warning itself. Every failure makes the script exit 1, and so do a missing argument or a missing key, before Pi starts. A local path such as `./bad.ts` is turned into an absolute path first, because the script runs Pi from a scratch directory.

After the load check, test an actual tool call. The asking-user package passed this script even though the model received only the control tools.

## Related

The [Pi hub](/guides/pi-coding-agent/) collects the series. [Pi extensions in production](/blog/pi-extensions-in-production/) covers isolation and writing extensions; [Orbi on Pi](/blog/orbi-on-pi-coding-agent/) follows the runner and its incidents. To pick a harness first, see [Pi vs Oh My Pi](/blog/pi-vs-oh-my-pi/), [Pi vs Codex](/blog/pi-coding-agent-vs-codex/) and [Pi vs Claude Code](/blog/pi-coding-agent-vs-claude-code/). Browse the [Pi package catalog](https://pi.dev/packages), compare [Orbi and Claude Code](/compare/claude-code/?ref=blog-pi-ext), or read about [Orbi Cloud](/cloud/?ref=blog-pi-ext). Orbi's source is [orbi-build/orbi](https://github.com/orbi-build/orbi).
