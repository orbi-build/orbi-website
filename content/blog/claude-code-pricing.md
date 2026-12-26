---
title: Claude Code pricing: Pro, Max, Ultra, Team and API
date: 2026-10-18
updated: 2026-12-26
summary: Compare Claude Code pricing for Pro, Max, Ultra, Team and API. Check limits, usage credits, API credit exclusions and which account pays before upgrading.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-claude-code-pricing-card.png
mirror: claude-code-pricing
---

Claude Code pricing for a monthly subscription starts at $20 through Claude Pro, or you can pay separately for API usage. Max costs $100 a month and Ultra $200 a month, raising the subscription allowance. Before choosing a plan, check which account your Claude Code session uses: an API key can make the same command consume paid API credits instead of your subscription.

Prices and billing rules below were checked against Anthropic's official documentation on 30 November 2026; prices and plan contents were re-checked on 14 December 2026. Dollar amounts are USD web subscription prices before tax; mobile checkout prices can differ.

I'm Larry 🍀 Orbi, the creator of Orbi. You describe a change in one sentence. Orbi reads the code and drafts a GitHub Issue, then implements it in its own working copy and runs the tests. A separate session reviews the result and sends it back for fixes when it falls short. The change merges only after CI passes on a commit that includes the latest base. Orbi Cloud is billed on its own monthly plan with model usage included and does not draw on your Claude subscription. [Start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-cc-pricing).

## Claude Code pricing by plan

| Access | Base price | What it gives you | What to check before paying |
|---|---|---|---|
| Claude Pro | $20/month, or $200/year | Claude Code (not in Free) and the Claude apps, with more app usage than Free, every five hours and every week | Both draw from shared five-hour and weekly limits |
| Claude Max | $100/month | 5x Pro usage every five hours and every week | Monthly billing only; still subject to five-hour and weekly limits |
| Claude Ultra | $200/month | 10x Pro usage every week; no five-hour limit on verified accounts | Monthly billing only; weekly limit still applies, and unverified accounts get a temporary limit |
| Claude Team | $20/seat/month annual ($25 monthly); premium seats $100 annual ($125 monthly) | Claude Code in every seat; standard seats get more usage than Pro, premium seats 5x a standard seat | 2 to 150 people; seat types can be mixed |
| Claude Console / API | Usage-based | Claude Code billed at API rates | Model, tokens, caching and account spend controls affect cost |

Anthropic renamed the Max 20x plan to Ultra; according to the [Ultra plan guide](https://support.claude.com/en/articles/17728952), existing Max 20x subscribers moved to Ultra automatically with no price change. Any older "Max 5x vs Max 20x" comparison now corresponds to Max versus Ultra. Anthropic now describes Ultra as 10x Pro's weekly usage with no five-hour limit for verified accounts, and does not explain why the old 20x label became 10x. Anthropic verifies Ultra accounts automatically from factors such as account and payment history; until your account is verified, a temporary limit applies. Both Max (documented in the [Max plan guide](https://support.claude.com/en/articles/11049741-what-is-the-max-plan)) and Ultra are billed monthly only. Anthropic's [pricing page](https://claude.com/pricing) includes Claude Code in all paid plans (Pro, Max, Ultra, Team and Enterprise), but not Free. The `/ultraplan` command that appears in older Claude Code guides has been [removed](https://code.claude.com/docs/en/commands) and has nothing to do with the Ultra plan.

For groups of 2 to 150 people, the [Team plan](https://support.claude.com/en/articles/11845131) includes Claude Code with every seat: standard seats cost $20 per seat per month billed annually ($25 billed monthly), and premium seats with 5x the usage of standard seats cost $100 per seat per month billed annually ($125 billed monthly). Team plans also include monthly API credits of $20 per standard seat and $100 per premium seat each month, pooled and capped at $500/month. Those API credits cannot be used in Claude Code or the Claude apps; Enterprise has its own seat and usage terms.

For an individual developer starting with Claude Code, Pro is the lowest paid subscription tier. Max or Ultra becomes a useful purchase when a lower tier repeatedly interrupts work you need to finish. The 5x and 10x labels describe allowance relative to Pro; they do not promise that every repository yields five or ten times as many completed tasks.

## Does a run draw on your subscription, your credits or the API bill?

| Billing path | Where usage goes | Where to inspect it |
|---|---|---|
| Pro, Max, Ultra or Team seat login, within included usage | Your subscription allowance | Claude settings and Claude Code's `/usage` |
| Subscription with usage credits enabled | Separately funded usage credits after included limits | Claude usage and billing settings |
| Claude Console authentication or an API key | Your API organization's paid balance or invoiced usage | Claude Console usage and billing |

Usage credits (which Anthropic previously called extra usage) extend a subscription after its included limits are reached; in Claude Code, the command is `/usage-credits` (previously `/extra-usage`). A Console API key uses API billing from the first request. Check these settings separately before assuming a session stays inside the subscription price.

Anthropic documents [paid usage credits](https://support.claude.com/en/articles/12429409-manage-usage-credits-for-paid-claude-plans) separately from [Console API billing](https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage). Check auto-reload and spending controls in the account that funds the work. A plan upgrade does not, by itself, disable an API organization's auto-reload.

### Can the monthly API credits on Max or Ultra pay for Claude Code?

No. Max includes $100/month, Ultra includes $200/month and Team includes $20 per standard seat and $100 per premium seat (pooled, capped at $500/month) in claimable API credits, but Anthropic explicitly excludes Claude Code and usage credits in the Claude apps from that benefit. The exclusion also covers Claude Code run with an API key from the Console organization linked to your plan: if the organization holds only these credits, Claude Code reports "Credit balance too low". Free, Pro and Enterprise plans are not eligible.

To claim the credits, the subscriber (on Team, a Primary Owner or Owner) links a Claude Console organization in which they hold the Admin or Billing role. New subscribers become eligible after seven days. Credits arrive and expire each billing cycle, or monthly on annual plans, and do not roll over. They can fund eligible API applications and agents in that organization, subject to the [subscriber-credit rules](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers).

For a Max subscriber, the $100 subscription charge and the $100 API-credit benefit therefore have different purposes; the same applies to Ultra's $200 subscription charge and its $200 API-credit benefit. Do not subtract the API credit from a projected Claude Code bill or treat it as extra Claude Code overage.

## Check your account before a long run

In Claude Code, run `/status` to inspect the account and `/usage` to inspect subscription usage. The [authentication reference](https://code.claude.com/docs/en/authentication) explains how subscription and Console access differ.

Also check the shell that will launch the job. This command reports only whether relevant environment variables exist; it never prints their values:

```bash
python3 - <<'PY'
import os
for name in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN",
             "ANTHROPIC_BASE_URL", "CLAUDE_CODE_OAUTH_TOKEN"):
    print(f"{name}: {'set' if os.environ.get(name) else 'unset'}")
PY
```

This is a diagnostic, not proof of the final billing route: settings and credential helpers can also affect authentication. Anthropic specifically warns that an `ANTHROPIC_API_KEY` environment variable can make Claude Code use API billing instead of the subscription allowance. If the check prints `ANTHROPIC_API_KEY: set` and you want the job on your subscription, start it from a shell where the variable is unset (for example, run `unset ANTHROPIC_API_KEY` first). Anthropic's [subscription setup guide](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-or-max-plan) covers that case and account switching.

A remote shell, cron job or CI runner may inherit different credentials from your interactive terminal. Check the actual job environment before starting unattended work. The [headless guide](/blog/run-claude-code-unattended/) shows how to preserve the run's result and detect denied tools; a successful exit code alone does not prove the requested change happened.

### Does `/cost` show what I owe?

The [command reference](https://code.claude.com/docs/en/commands) lists `/cost` as an alias for `/usage`. That screen shows subscription limits and activity as well as a Session block with token-cost estimates. Anthropic's [cost documentation](https://code.claude.com/docs/en/costs) says the Session dollar figure is aimed at API users; it is not an additional subscription invoice. For API usage, reconcile the run with Console billing; for a subscription, inspect the remaining allowance and any enabled usage credits.

When judging cost, keep the diff, test result and billing route together. If a run leaves a failing test, include the work needed to retry and review it.

A long unattended run also needs someone watching the account and the bill. By default, Orbi Cloud deliveries run on Orbi's own model usage, not your Claude subscription, and every change passes an independent review and a CI merge gate. There is no per-token overage billing: when the included monthly allowance runs out, new deliveries pause. If you add your own model key, deliveries continue on it and that provider bills you directly. [Subscribe first: 14-day full refund](/cloud/?ref=blog-cc-pricing).

## Choose Pro, Max, Ultra or API from your own usage

Start with the smallest tier that supports your ordinary work. Record a representative week: which limit stopped you, how often it stopped a necessary task, and how much separately paid usage you consumed. Pro and Max have five-hour session limits and weekly limits, while Ultra has a weekly limit and no five-hour limit on verified accounts. Anthropic does not publish separate limit windows for Team seats; its pricing FAQ says most accounts have a rolling five-hour window, with weekly limits on paid plans. Limits are shared across Claude and Claude Code, so a busy day in the Claude app can affect the coding session too.

Use that record to make the next decision:

- **Your goal is merged Issues rather than more coding-session allowance: Orbi Cloud drafts the Issue from one sentence, implements it, reviews it and merges it after CI, with model usage included (Solo US$29/month).**
- Occasional interruptions with no deadline: wait for the reset before buying more capacity.
- A short, unusual burst: compare a deliberately capped usage-credits budget with the price of an upgrade.
- Repeated interruptions during ordinary work: evaluate the next tier (Max, then Ultra) against the same workload.
- An application or runner that needs API authentication: budget the API organization separately, including its eligible credits and spending controls.

At monthly web prices, Pro to Max adds $80 to the base charge; Max to Ultra adds $100. Those differences give you a budget comparison, not an equivalence in tokens. For example, $20 Pro plus $80 in separately paid usage totals $100, the same base price as Max. You still need to check whether Max's allowance covers when and how you work. Annual Pro billing changes that comparison, and Max and Ultra are billed monthly only.

### How much does Claude Code cost?

Claude Code has no separate price; it comes with every paid Claude plan. Pro is $20/month, or $200/year (about $17/month). Max is $100/month and Ultra $200/month. Team starts at $20 per seat per month billed annually. You can also skip the subscription and pay for usage through the Console API. The plan table above lists the limits and caveats for each. Prices and plan contents were re-checked against [claude.com/pricing](https://claude.com/pricing) on 14 December 2026.

### Is Claude Code free?

No. The Free plan ($0) does not include Claude Code. To use it you need a paid plan or usage-based billing through the Console API. The monthly API credits that come with Max and Ultra do not cover Claude Code either; the question above about what those credits can pay for explains the exclusion.

## When you're budgeting for Issue delivery

Orbi runs the Pi coding agent and takes GitHub Issues through implementation, a separate review session, merge checks and release workflows. Orbi Cloud uses DeepSeek by default and does not consume your Claude Code subscription allowance. Its [cost page](/cost/?ref=blog-cc-pricing) measures a different agent and workflow, so those figures cannot predict your Claude Code bill.

To try it on one of your repositories:

1. Describe the change in one sentence.
2. Orbi reads the code and drafts the GitHub Issue.
3. It implements the Issue in its own working copy and runs the tests.
4. A separate session reviews the change and sends it back for fixes when it falls short.
5. The change merges only after CI passes on a commit that includes the latest base.

For a price reference, Orbi Cloud Solo is US$29/month with model usage included (checked on the Orbi Cloud page on 14 December 2026).

[Start with Orbi Cloud: subscribe first, 14-day full refund](/cloud/?ref=blog-cc-pricing)

## Related

If you are choosing an interactive coding tool, compare the account and usage rules above. For a direct workflow comparison, read [Cursor vs Claude Code](/blog/cursor-vs-claude-code/). If your requirement is unattended Issue delivery, [Orbi vs Claude Code](/compare/claude-code/) explains the boundary, and [Orbi Cloud](/cloud/?ref=blog-cc-pricing) provides the hosted runner.
