---
title: Orbi weekly #11: we published all our delivery data
date: 2026-12-20
summary: 2,281 merged deliveries, a median of $0.17 each, 92% merged after one review. The numbers, the method and the limits, on one page.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-orbi-weekly-11-card.png
mirror: orbi-weekly-11
series: newsletter
---

This is issue 11 of the Orbi weekly email as it went to subscribers on 20 December 2026. Prices, free allowances and screens are as of that day; see [Orbi Cloud](/cloud/?ref=blog-nl11) for how things stand now.

Hi, I'm Lawrence, and I'm building Orbi. You say in one sentence what you want changed; Orbi writes it up as a request, one AI writes the code, another reviews it, and Orbi merges and ships a release. This week we put the data for every merged delivery on Orbi Cloud on one public page, good and bad.

[Sign in with GitHub and connect a repository →](/cloud/?ref=blog-nl11)

One sentence about what you want changed is enough. The numbers below come from that same flow.

## Public delivery data: what each delivery costs, and whether it passes review

When you pick an AI coding tool, two questions usually matter most: what does a run cost, and can you merge what it hands back? Until now we could only answer with examples. Now all of it is at [orbi.build/data/](https://orbi.build/data/?ref=blog-nl11):

- **Sample:** 2,281 merged deliveries across 49 repositories, counted from the first merge on September 16.
- **Cost:** a median of $0.17 per delivery, and 90% under $0.47 (estimated at DeepSeek's public list price; your model provider's bill is the real number).
- **Review:** 92% merged after one review round, and none of the deliveries with a record needed a human commit before the merge.
- **Time:** a median agent runtime of 33 minutes.

The page also states its limits. 85% of these deliveries come from our own repositories, where requests are written carefully and CI is complete, so the numbers lean optimistic. Private repositories only count toward totals and medians. Every public delivery is listed one by one on [/proof/](https://orbi.build/proof/?ref=blog-nl11).

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl11/data-en.gif" alt="Orbi&#x27;s public delivery data page, /data/: the top shows 2,281 deliveries across 49 repositories, a $0.17 median cost and 92% merged after one review; further down are the cost, runtime and delivery tables; the last part is Method and limits, which says 85% came from our own repositories." width="1200" height="852" loading="lazy">
<figcaption>orbi.build/data/ as of December 18, top to bottom: the totals, cost and review, method and limits</figcaption>
</figure>

## Reliability and security: a 99.5% monthly availability commitment

From this week, Orbi Cloud commits to 99.5% monthly availability, measured publicly on [status.orbi.build](https://status.orbi.build/). It's on the homepage in both languages.

[/trust/](https://orbi.build/trust/?ref=blog-nl11) also has a new "How it runs" section that says what we do and what we don't. Health alerts are on. Secrets are redacted from comments and masked in logs. Only people with write or admin access to the repository can steer deliveries. You can require a confirmation before each release (off by default). It also says plainly what isn't there yet: sessions have full network access, with no sandbox or command allowlist.

## Self-hosting: new commands orbi explain and orbi config

The open-source engine shipped [v0.7.91](https://docs.orbi.build/release-v0.7.91), [v0.7.92](https://docs.orbi.build/release-v0.7.92) and [v0.7.93](https://docs.orbi.build/release-v0.7.93) this week, mostly commands for people who run it themselves and need to see what it is doing:

- `orbi explain ` (new): whether that Issue can be claimed right now, and every reason if it can't. It also lists how each delivery attempt ended, with the PR, and whether an Issue already in delivery would be resumed, and why not.
- `orbi config` (new): every setting's effective value for each repository, and whether it came from the repository's own settings, the host config or the default. Read-only; it changes nothing.
- `orbi doctor` now ends with a one-line verdict and a distinct exit code when the deployment needs attention, so scripts can check it. It also lists every installed deployment with its repositories, capacity and held slots.
- `orbi status --json` shows which Issue each worker holds and which one it will claim next. Every `--json` command now prints one versioned document format.
- Read-only commands run inside a repository checkout find the installed deployment on their own when exactly one deployment matches it, so you can drop `--config` (v0.7.92).

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl11/explain-v3.gif" alt="In a terminal, orbi explain 13 prints Issue #13 with its title, link and the ai-ready label, then claim: not claimable, with the reason outside_active_milestone: the Issue has no milestone and the active one is v0.1.1." width="1200" height="550" loading="lazy">
<figcaption>Recorded on my own self-hosted setup: #13 had ai-ready but was never picked up, because it wasn't in the active milestone, v0.1.1</figcaption>
</figure>

These releases also address five issues reported by a user who runs Orbi on all of their projects and went through their own run logs. One example: lowering max_concurrency from 2 to 1 could start a second delivery in the same working directory ([#2699](https://github.com/orbi-build/orbi/issues/2699)). Another: after GitHub refused a request for rate limits, the pre-claim sweep kept reading within the same run ([#2717](https://github.com/orbi-build/orbi/issues/2717)). v0.7.93 fixes `orbi setup` exiting with an error when input ends. Usage for `explain`, `config`, `doctor` and `status` is in the [operations docs](https://docs.orbi.build/operations).

## Other updates

- From Dec 11 to 17, Orbi merged 61 pull requests in our own repositories and shipped 11 releases.

## This week's articles

New:

- [How often AI agent PRs merge without human changes](https://orbi.build/blog/ai-pull-request-merge-data/?ref=blog-nl11)
- [Warp Factories: what the Open Factory Spec leaves out](https://orbi.build/blog/warp-open-factory-spec/?ref=blog-nl11)
- [Copilot CLI vs Claude Code: same model, same task](https://orbi.build/blog/copilot-cli-vs-claude-code/?ref=blog-nl11)

Updated articles and comparison pages:

- [Claude Code pricing: Pro, Max, Ultra, Team and API](https://orbi.build/blog/claude-code-pricing/?ref=blog-nl11) (new answers to common billing questions)
- [Jules vs Claude Code: who owns the branch, PR and merge](https://orbi.build/compare/jules/?ref=blog-nl11) (new Jules vs Claude Code section, and Jules shuts down on December 31)
- [Orbi vs Hermes Agent](https://orbi.build/compare/hermes-agent/?ref=blog-nl11) (new Hermes Agent vs Claude Code section)

Past issues: [Orbi weekly archive](https://orbi.build/guides/newsletter/?ref=blog-nl11). Questions? Find me in the user group: [Join the Orbi Telegram group →](https://t.me/+kJRTTpFGBRU0M2Y9)

Lawrence  
Founder, Orbi

## Related

- Previous issue: [Orbi weekly #10: see why merged work gets reworked](/blog/orbi-weekly-10/)
- Next issue: [Orbi weekly #12: see where your request stands in](/blog/orbi-weekly-12/)
- [Orbi weekly, every issue](/guides/newsletter/)
- [How Orbi compares with other coding agents](/compare/)
- [Orbi Cloud](/cloud/?ref=blog-nl11)
