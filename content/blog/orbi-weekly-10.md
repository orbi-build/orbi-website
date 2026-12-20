---
title: Orbi weekly #10: see why merged work gets reworked
date: 2026-12-11
summary: New: delivery reviews. Every week Orbi shows which merged deliveries were reworked, and why.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-orbi-weekly-10-card.png
mirror: orbi-weekly-10
series: newsletter
---

This is issue 10 of the Orbi weekly email as it went to subscribers on 11 December 2026. Prices, free allowances and screens are as of that day; see [Orbi Cloud](/cloud/?ref=blog-nl10) for how things stand now.

Hi, I'm Lawrence. You tell Orbi what you want changed: it writes the request, an AI agent writes the code, a separate AI reviews it, and Orbi merges and ships a release. New this week: delivery reviews, which sort the rework on merged deliveries by cause.

[Open Orbi and connect a repository →](/cloud/?ref=blog-nl10)

Sign in with GitHub, connect a repository and say what you want changed. Once Orbi's deliveries are merged, the review shows up on your status page every week.

## How delivery reviews work

When a merged delivery gets changed again, the cause decides what to do about it. If the requirement wasn't clear, the next request needs more detail. If Orbi got it wrong, Orbi needs a rule. If the requirement changed or the code was tidied up, that's a normal adjustment and needs nothing. Until now, telling these apart meant going through pull requests one by one.

Orbi looks at the deliveries merged into each repository over the last 4 weeks, counts how many times they were changed again, sorts them by those causes (a changed requirement and a cleanup both count as a normal adjustment), and puts the result on a review card on your status page. Normal adjustments are only counted; they never become suggestions.

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl10/review-card-en.png" alt="The &quot;Orbi reviewed recent deliveries&quot; card on the status page: deliveries merged into orbi-build/orbi in the last 4 weeks were changed 396 more times afterwards, 41 because the requirement was not clear enough, 7 because Orbi did not do it right and 348 because of a normal adjustment, followed by a &quot;See the full review&quot; link; orbi-build/orbi-website was changed 68 times; orbi-build/pi-mcp-extension had no changes after merge." width="1121" height="790" loading="lazy">
<figcaption>Screenshot of the orbi.build status page on Dec 11, showing the reviews of our own repositories</figcaption>
</figure>

When the same cause shows up in at least two different deliveries, Orbi files a suggestion ticket that names the rule to add. Press "Let Orbi do this" on the card and it makes the change.

Our engine repository used it this week. The review found two requests that didn't say what to do if an action is interrupted halfway, and suggested a new rule for writing requests ([#2658](https://github.com/orbi-build/orbi/issues/2658)). Orbi finished it the same day, and it shipped in v0.7.90.

Reviews are on by default, run once a week and count toward your account usage. You can turn them off per repository in settings.

## Other updates

- The status page now has a "Write a request" button at the top.
- When drafting a request, Orbi also follows the repository's AGENTS.md and CLAUDE.md.
- Raw events from GitHub no longer go into our database; they are kept in separate storage and deleted after 30 days.
- From Dec 4 to 10, Orbi merged 75 pull requests in our own repositories and shipped 20 releases.

## This week's articles

New:

- [Antigravity vs Cursor: modes, sandboxes, CI runs](https://orbi.build/blog/antigravity-vs-cursor/?ref=blog-nl10)
- [Kiro vs Claude Code: headless tests and real limits](https://orbi.build/blog/kiro-vs-claude-code/?ref=blog-nl10)

Retested and rewritten:

- [Cline vs Claude Code (2026): tested on the same model](https://orbi.build/blog/cline-vs-claude-code/?ref=blog-nl10)
- [OpenCode vs Claude Code (2026): price, models, tests](https://orbi.build/blog/opencode-vs-claude-code/?ref=blog-nl10)
- [Cursor alternatives (2026): what each is best for](https://orbi.build/blog/cursor-alternatives/?ref=blog-nl10)
- [Claude --dangerously-skip-permissions (YOLO), tested](https://orbi.build/blog/claude-code-yolo-mode/?ref=blog-nl10)
- [Best Pi extensions for unattended runs: 20 tested](https://orbi.build/blog/best-pi-extensions/?ref=blog-nl10)

Past issues: [Orbi weekly archive](https://orbi.build/guides/newsletter/?ref=blog-nl10). Questions? Find me in the user group: [Join the Orbi Telegram group →](https://t.me/+kJRTTpFGBRU0M2Y9)

Lawrence  
Founder, Orbi

## Related

- Previous issue: [Orbi weekly #9: not sure what to change? Orbi](/blog/orbi-weekly-9/)
- Next issue: [Orbi weekly #11: we published all our delivery data](/blog/orbi-weekly-11/)
- [Orbi weekly, every issue](/guides/newsletter/)
- [How Orbi compares with other coding agents](/compare/)
- [Orbi Cloud](/cloud/?ref=blog-nl10)
