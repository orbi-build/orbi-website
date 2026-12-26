---
title: How to check and reset Codex usage limits
date: 2026-10-17
updated: 2026-12-26
summary: Codex usage limits use five-hour and weekly windows set by plan. Check them on the Usage page or with /status, see when they reset, and keep runs going.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-codex-usage-card.png
mirror: codex-usage-limits
---

Codex usage limits are the allowance included with your ChatGPT plan. On most plans it is measured in a five-hour window, a weekly window, or both. Your remaining balance and reset times are on the [Codex usage dashboard](https://chatgpt.com/codex/settings/usage) (Settings → Usage), and `/status` shows your remaining limits inside a CLI session. If you hit a limit mid-turn, Codex lets the agent keep working on that turn, subject to fair-use limits. After that you wait for the reset, use a reset or credits if your account has them, or switch the CLI to API billing.

Every OpenAI fact below links to the official page it comes from. Most were retrieved on 17 October 2026; the December 2026 change, the credits section and the plan-end section were checked on 23 November 2026. OpenAI changes these terms often, so your own Usage page wins whenever it disagrees with this post.

I'm Larry 🍀 Orbi, the creator of Orbi. Orbi turns a one-sentence request into merged code: it reads your code and drafts the Issue, implements it and runs the tests in its own working copy, gets it reviewed by a session that did not write the code, fixes what the review finds, and merges only once CI passes on a commit that contains the latest base. Where it meets this post is the allowance: model usage on Orbi Cloud is included in the monthly price (Solo is US$29 a month), so it does not spend your Codex limits, and when it runs out new deliveries pause instead of billing overage. [Start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-codex-usage).

## How Codex usage limits work

If you also use ChatGPT Work, a separate feature from ordinary ChatGPT chat, it spends from the same allowance: OpenAI says Work inside ChatGPT "uses the same pricing, credits, and usage limits as Codex." How fast a message spends it depends on the model, the context it carries, reasoning, tool use, and whether the task runs locally or in the cloud. Cloud tasks may use more than local messages. [Codex pricing FAQ](https://learn.chatgpt.com/docs/pricing#what-are-the-usage-limits-for-my-plan)

Which windows apply depends on the plan:

| Plan | Five-hour window | What else to know |
|---|---|---|
| Plus, Business Standard | Yes | Weekly limits may also apply |
| Pro ($100, $200 or $500 a month) | None at the moment | The allowance is still finite, and a weekly limit can apply |
| Business Premium | None | Five times the included Work and Codex usage of a Standard seat; check Usage for any weekly limit |
| Enterprise and Edu with flexible pricing | No fixed rate limits | Usage draws on workspace credits |
| Enterprise and Edu without flexible pricing | As on Plus, for most features | Per-seat limits match Plus; check with your workspace admin |

Free and Go also include Codex, on GPT-6 Luna in the desktop app (subject to rollout); check their limits on the Usage page. Sources: [Codex pricing FAQ](https://learn.chatgpt.com/docs/pricing#what-are-the-usage-limits-for-my-plan), [managing usage in Work and Codex](https://help.openai.com/en/articles/20001516-managing-usage-with-gpt-6-astra-in-work-and-codex), [ChatGPT Business models and limits](https://help.openai.com/en/articles/12003714-chatgpt-business-models-and-limits), [ChatGPT Business FAQ](https://help.openai.com/en/articles/8542115-chatgpt-business-general-faq).

OpenAI does not publish a fixed message count for any plan. Its estimate table for Plus and Business Standard gives a range per model instead: 15 to 160 local messages per five hours on GPT-6.1 Sol, and 350 to 3,000 on GPT-6 Luna. The page calls these estimates, "not fixed message limits." Fast mode spends included usage at 2.5 times the rate of Standard speed, and Ultrafast at 8 times. [Codex pricing FAQ](https://learn.chatgpt.com/docs/pricing#what-are-the-usage-limits-for-my-plan)

A change is coming in December 2026. OpenAI says that from then on, the allowance on Plus, Pro and Business plans "will be shared across ChatGPT and Codex" and measured in tokens, so heavy agent work in ChatGPT and in Codex will draw on one balance. Instant chat will not draw from it. Settings → Usage will show the combined remaining usage and reset times, and once it runs out the options stay the same: wait for the reset, upgrade, or buy credits. [Understanding ChatGPT and Codex usage limits](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-usage-limits)

## How to check your Codex usage limit

1. Open Settings → Usage, or go straight to the [usage dashboard](https://chatgpt.com/codex/settings/usage). It shows what is left and when each limit resets.
2. Make sure you are looking at the account and workspace your agent runs under. On ChatGPT web, the profile menu shows the active account and workspace. In a terminal, `codex login status` only tells you the sign-in method: `Logged in using ChatGPT` or `Logged in using an API key`. The CLI uses whichever account last ran `codex login` under its `CODEX_HOME` (the folder where Codex keeps its login and settings, `~/.codex` by default); if you are not sure which one that was, sign in again. [Authentication](https://learn.chatgpt.com/docs/auth)
3. Inside a running CLI session, `/status` shows your remaining limits along with the active model and token usage. `/usage daily`, `/usage weekly` and `/usage cumulative` show how many tokens the account has used, which is a different number from what is left. Plain `/usage` opens a menu that can also redeem an available reset. [Slash commands](https://learn.chatgpt.com/docs/cli/slash-commands), [where to see your limits](https://learn.chatgpt.com/docs/pricing#where-can-i-see-my-current-usage-limits)
4. Note which allowance is empty: the five-hour window, the weekly window, or your credits. When both windows apply, an empty one blocks you even if the other still has room, so a refreshed five-hour window does not help while the weekly one is used up.

OpenAI suggests checking the dashboard every week or two. If usage runs higher than you expected, try a smaller model or a tighter task scope. [Codex pricing FAQ](https://learn.chatgpt.com/docs/pricing#where-can-i-see-my-current-usage-limits)

## How to reset a Codex usage limit

Every limit resets on its own schedule. The options below get you going sooner, and not every account has them. OpenAI support does not hand out extra resets. If Settings → Usage shows no reset you can use, refresh the page and confirm you are in the right account and workspace. If a promotion says you should have one and it still does not show, contact support so they can check it. [How banked Codex resets work](https://help.openai.com/en/articles/20001498-how-banked-codex-resets-work)

### Wait for the scheduled reset

Where a five-hour limit applies, the window does not start at a fixed time of day. Your first Work or Codex message after the previous window ends starts the next one, and the window ends five hours later. Hit the limit one hour into a window and you wait for the rest of that window, about four hours; the Usage page shows the exact time. The weekly window resets at the time shown on your Usage page. [Managing usage in Work and Codex](https://help.openai.com/en/articles/20001516-managing-usage-with-gpt-6-astra-in-work-and-codex)

### Use a banked reset, if you have one

Some accounts receive a banked reset as a promotion. It is saved until you use it or it expires. In Settings → Usage, look for "1 reset available" or "Full reset", check which limits it covers and when it expires, then confirm. A full banked reset refreshes the five-hour and weekly windows that apply to you and moves your weekly reset date; the Usage page shows the new one. In the CLI, `/usage` can redeem an available reset too. [How banked Codex resets work](https://help.openai.com/en/articles/20001498-how-banked-codex-resets-work)

### Buy an instant reset, if offered

Eligible personal Plus and Pro accounts may see "Buy an instant reset" in the desktop app's Usage settings, or an offer after reaching the weekly limit. Reaching only the five-hour limit does not bring up that offer. A purchased reset restores the five-hour and weekly allowances that apply right away and cannot be saved for later. OpenAI describes it as pulling your normal weekly allowance forward, not as a separate extra allowance: you get a fresh week now. Your new weekly period starts with your first Work or Codex request after the reset, and the next automatic weekly reset comes seven days after that request. [Paid weekly resets](https://help.openai.com/en/articles/20001507-paid-weekly-work-and-codex-rate-limit-resets)

### Buy credits or upgrade

Plus and Pro users can buy credits to keep working after the included allowance runs out, without changing plans; [how long Codex credits last](#how-long-codex-credits-last) below covers what a balance buys. Business, Edu and Enterprise workspaces on flexible pricing buy workspace credits instead ([what happens when you hit usage limits](https://learn.chatgpt.com/docs/pricing#what-happens-when-you-hit-usage-limits)). The other route is a plan with a larger allowance; the [Pro plans page](https://help.openai.com/en/articles/9793128-about-chatgpt-pro-plans) compares the tiers.

### Check for Luna Reserve

Some personal Plus and Pro accounts, chosen by OpenAI, get Luna Reserve: after regular usage runs out, a separate allowance with its own limit lets them keep working on a Luna model. When regular usage runs out, look for a Luna Reserve notice or a moon icon in the usage warning; if none appears, your account probably does not have it. [Luna Reserve](https://help.openai.com/en/articles/20001499-luna-reserve-in-codex-and-chatgpt-work)

## How long Codex credits last

Credits are a separate balance from your included allowance. Codex spends the included five-hour and weekly allowance first and draws on credits only after that runs out. Buy them, and see the balance and recent usage, in Settings → Usage in ChatGPT or Usage & Billing in the Codex app. [Credits on personal plans](https://help.openai.com/en/articles/12642688-using-credits-for-flexible-usage-in-chatgpt-personal-plans)

There is no fixed number of credits per message. OpenAI prices credits per million tokens, by model, with separate rates for fresh input, cached input and output. A few rows of its Standard-speed table: [Token rates](https://learn.chatgpt.com/docs/pricing)

| Model | Input | Cached input | Output |
|---|---|---|---|
| GPT-6.2 Astra | 200 | 10 | 1,000 |
| GPT-6.1 Sol | 50 | 2.5 | 250 |
| GPT-6 Luna | 2.5 | 0.25 | 12.5 |

*Credits per 1 million tokens, Standard speed.*

<!--@credits-calculator-->

To turn a balance into a number of tasks, price one task. Say a task sends 50,000 fresh input tokens, 150,000 cached input tokens and gets 10,000 output tokens back. On GPT-6.1 Sol that costs 2.5 + 0.375 + 2.5, about 5.4 credits. The same task on GPT-6 Luna costs about 0.29 credits. Paid from credits, Fast mode doubles the cost on these models (against included usage it counts 2.5 times, as noted earlier), and Ultrafast (offered on GPT-6.1 Sol, not Luna) costs more again. At those example rates, 1,000 credits cover about 186 such tasks on GPT-6.1 Sol, or about 3,480 on GPT-6 Luna. OpenAI does not publish a single price per credit; purchase prices and discounts depend on your plan, and checkout shows the price before you pay. Your own tasks will differ from this example, so take the per-task figure from your recent usage on the Usage page and divide your balance by it.

Four rules worth knowing before you buy:

- **They expire.** Credits expire 12 months after purchase and do not roll over; credits bought in Japan after 13 November 2026 expire after 180 days.
- **They are not refundable**, apart from cases required by law or contract and a short list of exceptions such as a verified billing error.
- **The balance can go negative.** A task that starts with a positive balance can finish below zero if other usage drains it at the same time; the next purchase pays that off first.
- **They are not API credits.** They do not pay for API-key usage, and they are a separate balance from the US-dollar ChatGPT wallet that gift cards top up.

Credits work across Codex, ChatGPT Work, Word, Excel and PowerPoint on the same account. A saved instruction such as "ask me before using credits" does not add an approval step: once the included allowance is used up, Codex spends available credits automatically. If you also turn on automatic reload, OpenAI buys more whenever the balance falls below the minimum you set. [Credits on personal plans](https://help.openai.com/en/articles/12642688-using-credits-for-flexible-usage-in-chatgpt-personal-plans)

## What happens when your ChatGPT plan ends

After an ordinary cancellation, paid features stay available until the end of the current billing period; if OpenAI refunds that last charge, the access it paid for normally ends earlier. You cancel where you subscribed: in ChatGPT under Settings → Billing, or in the Apple or Google store. [Canceling your ChatGPT subscription](https://help.openai.com/en/articles/7232927-canceling-your-chatgpt-subscription)

Three balances behave differently, so check each one in Settings → Usage before the period ends:

- **Included allowance** comes with the plan. OpenAI does not describe any carry-over, so plan on losing what is left when the plan ends.
- **Purchased credits** keep their 12-month expiry. OpenAI's FAQ for Free and Go accounts says you "may still be able to view and use an existing credit balance," which suggests a balance can outlast the plan. Check your own Usage page rather than assuming it.
- **Banked resets** carry the expiry date shown next to them in Settings → Usage, and that date is the deadline to redeem one. OpenAI does not extend or replace resets that expire. [How banked Codex resets work](https://help.openai.com/en/articles/20001498-how-banked-codex-resets-work)

## Keep a long Codex run from stopping at the limit

If you reach a limit during an active turn, OpenAI says the agent "will be able to continue working on that turn, subject to fair use limits." The next turn needs allowance again. What happens to work queued behind it depends on the script or runner calling Codex. I have not tested what `codex exec` returns when a ChatGPT allowance runs out, so have the script stop on any non-zero exit and check the Usage page. Do not rely on the exit code alone: before starting the next task, check that the last one produced what it should, such as a commit or an output file. [What happens when you hit usage limits](https://learn.chatgpt.com/docs/pricing#what-happens-when-you-hit-usage-limits)

Orbi does that checking for you: every delivery ends in a pull request, an independent session reviews and repairs it, and it merges only when CI passes on the latest base. One that does not pass waits on the PR for you. [Start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-codex-usage).

### Spend less of the allowance per task

Switching to another model does not give back allowance you already used, because it is one shared pool (Luna Reserve, above, is a separate allowance, not a refund). A lighter model makes what is left last longer, as the Sol and Luna ranges above show. Run routine work on it with `codex exec -m gpt-6-luna "..." </dev/null` from inside a Git repository (the API section below explains why), leave Fast mode off, keep `AGENTS.md` short, and turn off MCP servers the task does not need, since each one adds context to every message. [Managing usage in Work and Codex](https://help.openai.com/en/articles/20001516-managing-usage-with-gpt-6-astra-in-work-and-codex), [making limits last longer](https://learn.chatgpt.com/docs/pricing#what-can-i-do-to-make-my-usage-limits-last-longer)

### Move the run to API billing

The CLI, IDE extension and desktop app can sign in with an OpenAI API key instead of ChatGPT. That usage is billed through your OpenAI Platform account at standard API rates and does not touch your plan's allowance. OpenAI recommends API-key sign-in for programmatic jobs such as CI. The trade-offs: Codex cloud and cloud features such as GitHub code review and Slack need ChatGPT sign-in, and the models you get are the ones your key can use. [Authentication](https://learn.chatgpt.com/docs/auth), [feature availability](https://learn.chatgpt.com/docs/pricing)

First create an API key in the [OpenAI Platform dashboard](https://platform.openai.com/api-keys) and export it in your shell as `OPENAI_API_KEY` (read the value from your secret store, or run `read -rs OPENAI_API_KEY && export OPENAI_API_KEY`, then paste the key and press Enter, which keeps it off the screen and out of shell history). Without `export`, the script cannot see it. Then give the API login its own `CODEX_HOME`, so it does not replace the ChatGPT login you use interactively. Save this as `codex-api-login.sh` and run it with `bash codex-api-login.sh`. Do not run it with `sh`, which may not support `pipefail`, and do not paste it into an interactive shell, where `set -e` would close the shell on the first error:

```bash
#!/usr/bin/env bash
set -euo pipefail
: "${OPENAI_API_KEY:?set OPENAI_API_KEY to an OpenAI Platform API key first}"
export CODEX_HOME="$HOME/.codex-api"
mkdir -p "$CODEX_HOME"
printenv OPENAI_API_KEY | codex login --with-api-key
codex login status
codex exec --skip-git-repo-check -m gpt-6-luna "Reply with the single word OK" </dev/null
```

On 17 October 2026 I ran this on Linux with Codex CLI 0.163.0, with a made-up key, because I did not want to bill a real one for a test:

- With `OPENAI_API_KEY` unset or empty, the script stopped at the third line with exit code 1.
- Without the `mkdir`, Codex refused to start because the `CODEX_HOME` directory did not exist.
- With the made-up key, `codex login --with-api-key` printed "Successfully logged in", and `codex login status` reported an API-key login. Only the test request caught the bad key: it failed with `401 Unauthorized` and `invalid_api_key`, and the script exited 1.
- In my first version the last line had no `</dev/null`. Run from a pipe, `codex exec` printed "Reading additional input from stdin..." and waited until my timeout killed it.

The same request under my ChatGPT login printed `OK` and exited 0. I have not run the success path with a real API key.

For the real unattended runs:

- Set the same `CODEX_HOME` on every Codex command, including the one in your runner or crontab. The `export` in the script only lasts for that script. The API-key login then stays in effect as long as nothing signs in again or changes the login settings.
- Run from inside a Git repository. Outside one, `codex exec` stops with "Not inside a trusted directory and --skip-git-repo-check was not specified", which is why the test script passes that flag. Inside a freshly created Git repository, the check passed with the new, empty `CODEX_HOME`.
- Keep `</dev/null` on every `codex exec`, for the reason in the last test above.
- `$HOME/.codex-api` starts empty, so it does not have the approval, sandbox and other settings from your usual `~/.codex/config.toml`. Copy only the keys you need, leave out login and provider settings such as `forced_login_method`, and run the test request again. For runs that edit the repository, you can set the sandbox on the command line instead; the [Codex YOLO mode post](/blog/codex-yolo-mode/) shows what each mode allows.
- Cron starts with a much shorter `PATH` than your terminal. Set `PATH` at the top of the crontab so it includes the directory of `codex` and, if you installed Codex with npm, the directory of `node` too: the npm `codex` command is a Node script.
- If your key cannot use `gpt-6-luna`, use a model it can in the test request and in your jobs.
- The key is stored in `auth.json` inside `$HOME/.codex-api` (or your OS credential store), so treat that folder like a password.

Put together, the command for one cron job looks like this:

```bash
cd /path/to/repo && CODEX_HOME="$HOME/.codex-api" codex -a never exec -m gpt-6-luna --sandbox workspace-write "Run the tests and fix the failures." </dev/null
```

Keep the same `-m` as in your test request; without it, Codex picks its default model. With the made-up key in a fresh Git repository, this command reached the API and exited 1 with the same `401`, so it parses and runs as written. Before you hand the job to cron, try one small task that has to write a file.

Codex can also leave OpenAI billing entirely: define another provider that speaks the Responses API under `model_providers.<id>` in `config.toml` and select it with `model_provider`, or use `--oss` to run a local model through Ollama or LM Studio. [Configuration reference](https://learn.chatgpt.com/docs/config-file/config-reference)

### Put a hard cap on API spend

A spend alert only sends a notification, and API traffic keeps going. To stop at a monthly cap, open Organization limits in the OpenAI Platform dashboard (or Project settings → Limits), choose Edit spend limit, enter the amount, turn on "Enforce a hard limit" and save. Requests past the cap return a 429 error with `organization_spend_limit_exceeded` or `project_spend_limit_exceeded`. Enforcement is not instantaneous, so recorded spend can go slightly over. API rate limits and your prepaid balance still apply too. [OpenAI spend limits](https://developers.openai.com/api/docs/guides/spend-limits)

## Codex vs Claude Code usage limits

Codex and Claude Code both meter paid plans with five-hour and weekly windows; which windows apply depends on the tier, and the table lists the exceptions. Once capped you wait for the reset, upgrade, spend a separate paid balance, or switch to API-key billing. Neither vendor publishes a fixed message count per plan, so comparing Claude Code vs Codex usage limits comes down to window rules, where to check usage, and overflow paths. Claude facts below come from Anthropic's official pages, checked on 7 December 2026.

| Area | Codex | Claude Code |
|---|---|---|
| Windows | Five-hour and/or weekly by plan; no five-hour window on Pro ([How Codex usage limits work](#how-codex-usage-limits-work)) | Pro/Max: five-hour + weekly; Ultra: weekly, and verified Ultra has no five-hour window; Team/Enterprise seats: rolling five-hour + weekly shared with Claude chat and Cowork; Max/Ultra add a separate weekly limit for Fable models ([usage limits](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work), [paid plans](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan), [costs](https://code.claude.com/docs/en/costs#claude-for-teams-and-enterprise)) |
| Shared pool | Codex already shares one allowance with ChatGPT Work; OpenAI says its December 2026 change will extend the shared, token-metered balance to ChatGPT and Codex on Plus/Pro/Business (re-checked 7 Dec 2026; [same section](#how-codex-usage-limits-work)) | claude.ai, Claude Code, and Claude Desktop draw on the same limit ([usage limits](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work)) |
| Check usage | Settings → Usage; CLI `/status`, `/usage` ([check limits](#how-to-check-your-codex-usage-limit)) | claude.ai Settings → Usage; CLI `/usage`, `/usage-credits` ([costs](https://code.claude.com/docs/en/costs)) |
| At the limit | Active turn finishes (fair use); wait, banked/instant reset, credits, upgrade, or API key ([resets](#how-to-reset-a-codex-usage-limit), [API billing](#move-the-run-to-api-billing)) | Hitting the five-hour limit mid-response may briefly finish the step in progress (the "wrapping up" grace applies up to once per weekly period on Pro, and at each five-hour limit on Max); then wait (auto-resume from v2.1.234), upgrade, usage credits, or API key ([paid plans](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan), [errors](https://code.claude.com/docs/en/errors#youve-hit-your-session-limit)) |
| Extra balance | Purchased credits, 12-month expiry, not API credits ([credits](#how-long-codex-credits-last)) | Usage credits (formerly extra usage), separate from monthly API credits ([API credits](https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans)) |

On Claude Code usage limits, the five-hour window starts with your first message and resets five hours later. The weekly limit resets at a fixed day and time on your account regardless of when you start. [Usage limits](https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work) On claude.ai, Settings → Usage shows session usage and the weekly reset time. In Claude Code, `/usage` displays plan bars, session tokens, and activity breakdowns (Pro, Max, Ultra, Team, and Enterprise), and `/usage-credits` manages overflow credits, but that command is unavailable under API-key sign-in. [Manage costs](https://code.claude.com/docs/en/costs)

When capped, Claude Code prints "You've hit your session limit" or "You've hit your weekly limit" with the reset time. [Errors](https://code.claude.com/docs/en/errors#youve-hit-your-session-limit) Switching models with `/model` does not restore a seat-based session or weekly window, but for a model-family cap such as an Opus or Sonnet limit, switching outside that family does keep you working. [Manage costs](https://code.claude.com/docs/en/costs#when-a-developer-asks-about-a-limit) From v2.1.234, an interrupted task in an open session can wait and resume after the reset; you pick that wait in `/rate-limit-options`, and organizations control automatic starts with the `autoContinueAtUsageLimit` managed setting. [Manage costs](https://code.claude.com/docs/en/costs#when-a-developer-asks-about-a-limit) Console, Bedrock, Vertex, and Microsoft Foundry API keys are pay-as-you-go with no subscription usage-window cap, so spend keeps accumulating unless you set spend limits in Console or your cloud billing dashboard (watch `/cost` in session). [Models and limits](https://support.claude.com/en/articles/14552983-models-usage-and-limits-in-claude-code)

Beyond the plan allowance, both sides have extra balance, and the rules differ. Codex draws purchased credits only after the included allowance runs out ([How long Codex credits last](#how-long-codex-credits-last)). On Claude, if you turn on usage credits in Settings → Usage and keep funds in the balance, capped requests continue at standard API rates ("Now using credits"), billed separately. The monthly spend limit is optional; you can set it to unlimited. Auto-reload for usage credits works only on the web. [Usage credits](https://support.claude.com/en/articles/12429409-manage-usage-credits-for-paid-claude-plans) Max, Ultra, and Team plans also include monthly Claude Platform API credits: $100 on Max, $200 on Ultra, and $20 per Standard or $100 per Premium seat on Team, pooled across the team and capped at $500 a month. They stay separate and do not cover interactive Claude Code or usage credits in Claude, Claude Code, or Claude Cowork. [Monthly API credits](https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans)

## Use your Codex subscription with Orbi

Orbi is an open-source runner that takes GitHub Issues through review and merge to a tagged release without someone watching it. Its agent is Pi, an open-source coding agent, not Codex CLI, so the Codex login steps above do not configure it. Pi has its own sign-in for a ChatGPT/Codex subscription, through its `openai-codex` provider. Once Pi is signed in, a self-hosted Orbi can run on that subscription with two settings in its config. I ran the Pi commands below on 7 December 2026 with Pi 1.7.0.

### Sign Pi in to your Codex subscription

1. Install Pi on the machine that runs Orbi and sign in as the same OS user that runs the Orbi service. With no `pi_providers` set, Orbi starts Pi with that user's own `~/.pi/agent` directory, so Pi reads the login stored in its `auth.json` ([source](https://github.com/orbi-build/orbi/blob/main/src/orbi/pi_session.py)). A login made under a different OS user is not seen.
2. Sign in. This opens the ChatGPT sign-in page in your browser:

   ```bash
   pi auth login openai-codex
   ```

   On a server with no browser, add `--no-browser`; Pi's help says it then uses another sign-in method, such as a device code. Inside an interactive Pi session, `/login codex` does the same thing.
3. Check the login:

   ```bash
   pi auth check --provider openai-codex --model gpt-6-luna --json
   ```

   On my machine it printed `{"status":"ready","provider":"openai-codex","authType":"oauth"}` and exited with 0. `"authType":"oauth"` means Pi is using the subscription login, not an API key. Leave out `--credentials` in a shared terminal; it prints the token.
4. Send one real request. It uses a small slice of your allowance:

   ```bash
   pi -p --provider openai-codex --model gpt-6-luna --no-tools "Reply with exactly: OK"
   ```

   Mine answered `OK`. If this fails, Orbi will fail the same way, so fix it here first.

### Point Orbi at it

In `<deploy_home>/orbi.toml`, select the provider and model, and leave out `pi_providers`. `openai-codex` is built into Pi, so it needs no provider file and no `OPENAI_API_KEY`:

```toml
# No pi_providers = ... line.
pi_provider = "openai-codex"
pi_model = "gpt-6-luna"
max_concurrency = 1   # optional: 1 is the default
```

`pi --list-models` shows the model IDs Pi knows for `openai-codex`. On 7 December, Pi 1.7.0 listed `gpt-6-luna`, `gpt-6-sol`, `gpt-6.1-sol` and others. Pick one your plan can use. Orbi's review step uses the same provider and model unless you also set `review_pi_provider` and `review_pi_model` ([configuration reference](https://docs.orbi.build/configuration)). Orbi's [provider guide](https://docs.orbi.build/providers) records a run on this provider (with an older model, `gpt-5.6-luna`) that opened [orbi-build/orbi#487](https://github.com/orbi-build/orbi/pull/487) in 4 minutes 6 seconds on 7 September 2026.

### What it spends and when it stops

- Every Orbi run, coding and review alike, draws on the same windows as your own Codex sessions. An unattended queue can use up the five-hour or weekly window you wanted for your own work, so start with `max_concurrency = 1` and watch Settings → Usage for the first few Issues.
- When OpenAI refuses a request because the allowance is used up, the Pi session fails with that error. Orbi does not move to API billing or to another provider on its own. You wait for the reset, or change `pi_provider` and `pi_model` to a provider that bills by API key ([self-hosted guide](/guides/self-hosted-coding-agent/?ref=blog-codex-usage)).
- If the login expires or you disconnect the app in ChatGPT, run `pi auth login openai-codex` again. Switching providers does not repair it.
- Keep `auth.json` out of the repository, Issues, PR bodies and logs.

Pi has a second subscription sign-in, Sign in with ChatGPT through its `openai` provider; the [provider guide](https://docs.orbi.build/providers) recommends it for a new Orbi install and keeps `openai-codex` for an existing Codex setup. Both spend your plan allowance, not API credit. The [guide to running Codex on your GitHub Issues](/guides/codex-github-issues/?ref=blog-codex-usage) walks through the whole line, from one label on an Issue to a tagged release. The [cost page](/cost/?ref=blog-codex-usage) lists what 1511 Orbi deliveries, each an Issue taken to a merged PR, cost on DeepSeek up to 24 November 2026 (median $0.081 off-peak), with the limits of that sample. Those are DeepSeek prices, not an estimate of OpenAI API costs.

### Skip the setup: use Orbi Cloud

Orbi Cloud runs the same delivery line on machines we operate. Model usage is included in the monthly price, so it needs no sign-in to your Codex plan and spends none of its limits.

1. Sign in with GitHub and install the Orbi GitHub App on only the repositories you pick.
2. Describe the change in a sentence or two. Orbi reads your code and drafts the Issue in a minute or two; work starts only after you confirm it.
3. Orbi implements it in its own working copy, runs the tests and opens a PR.
4. A session that did not write the code reviews it, fixes what falls short and reruns the tests.
5. The reviewed code merges once CI passes on a commit that contains the latest base. To approve merges yourself, require an approving review in branch protection and Orbi waits for it.

[Start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-codex-usage)

## Related

- [Codex YOLO mode: what runs without approval](/blog/codex-yolo-mode/)
- [Compare Orbi and Codex](/compare/codex/?ref=blog-codex-usage)
- [Orbi Cloud](/cloud/?ref=blog-codex-usage)
