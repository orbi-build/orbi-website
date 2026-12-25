---
title: Orbi weekly #12: see where your request stands in
date: 2026-12-25
summary: One click shows where your request stands, and one link shows what Orbi has merged in your public repositories.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-orbi-weekly-12-card.png
mirror: orbi-weekly-12
series: newsletter
---

This is issue 12 of the Orbi weekly email as it went to subscribers on 25 December 2026. Prices, free allowances and screens are as of that day; see [Orbi Cloud](/cloud/?ref=blog-nl12) for how things stand now.

Hi, I'm Lawrence, and I'm building Orbi. You say in one sentence what you want changed; Orbi writes it up as a request, one AI writes the code, another reviews it, and Orbi merges and ships a release. This issue covers two recent features I hadn't told you about, and two new versions for people who host Orbi themselves.

[Sign in with GitHub and connect a repository →](/cloud/?ref=blog-nl12)

Once it's connected, one sentence about what you want changed is enough.

## See where your request stands in one click

After you hand over a request, the main button is now "View progress". It opens your task history, where you can follow the request from queued to coding, review and merge. The page updates by itself. A user suggested this one.

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl12/progress-v2-en.gif" alt="The request page says Handed off to Orbi; clicking View progress opens the task history, which shows the status of that request." width="1200" height="832" loading="lazy">
<figcaption>Recorded in our test repository, a small todo app, with the waiting cut out</figcaption>
</figure>

## One page for all your public repositories

Add your GitHub username to orbi.build/proof/ and you get a page you can send to anyone. It lists how many deliveries Orbi has merged in each repository. Open a repository, then any delivery, and you see its receipt: review rounds, runtime and roughly what the AI cost.

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl12/proof-en.gif" alt="The public delivery page for orbi-build: 873 deliveries across 11 public repositories; then the receipt for one of them: runtime 1 hour 44 minutes, estimated AI cost at most $1.11, 1 review round, released in v0.7.94." width="1200" height="886" loading="lazy">
<figcaption>Our own page; click to open it (cost estimated at DeepSeek's list price)</figcaption>
</figure>

Private repositories, and any you have unlisted, don't appear.

## Self-hosting: less GitHub quota used, and a pause before the disk fills up

Two versions came out this week, both with ideas from a user who runs 14 Orbi deployments on one GitHub account:

- [v0.7.94](https://docs.orbi.build/release-v0.7.94): looking for work used to mean 13 separate requests for open Issues each round. Now it is one. Cleaning up old directories and checking the sub-issues of a large request also take fewer reads.
- [v0.7.95](https://github.com/orbi-build/orbi/releases/tag/v0.7.95): when the disk is nearly full, Orbi stops taking new work, clears old directories left by closed Issues, and carries on once there is room.

If you installed with the install script's default settings, Orbi moves to the latest release by itself. If you pinned a version, change it to v0.7.95 as described under [update channels](https://docs.orbi.build/operations#engine-source-update-channel).

## Updated this week

- [Autonomous coding agent, open source, to release](https://orbi.build/guides/autonomous-coding-agent/?ref=blog-nl12) (much longer now: how far each tool goes, one real delivery step by step, and how to choose)
- [Orbi vs Claude Code, and Claude Code alternatives compared](https://orbi.build/compare/claude-code/?ref=blog-nl12) (adds Goose, Amp and IBM Bob)
- [Cursor vs Claude Code](https://orbi.build/blog/cursor-vs-claude-code/?ref=blog-nl12) and [OpenCode vs Cursor](https://orbi.build/blog/opencode-vs-cursor/?ref=blog-nl12) (updated now that Cursor is called Grok Build)

Past issues: [Orbi weekly archive](https://orbi.build/guides/newsletter/?ref=blog-nl12). Is there something you'd like Orbi to do differently? Reply to this email, or find me in the user group: [Join the Orbi Telegram group →](https://t.me/+kJRTTpFGBRU0M2Y9)

Happy holidays,

Lawrence  
Founder, Orbi

## Related

- Previous issue: [Orbi weekly #11: we published all our delivery data](/blog/orbi-weekly-11/)
- [Orbi weekly, every issue](/guides/newsletter/)
- [How Orbi compares with other coding agents](/compare/)
- [Orbi Cloud](/cloud/?ref=blog-nl12)
