---
title: Orbi weekly #9: not sure what to change? Orbi
date: 2026-12-04
summary: Not sure what to change? Orbi now reads your repository and suggests a few tasks to start on.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-orbi-weekly-9-card.png
mirror: orbi-weekly-9
series: newsletter
---

This is issue 9 of the Orbi weekly email as it went to subscribers on 4 December 2026. Prices, free allowances and screens are as of that day; see [Orbi Cloud](/cloud/?ref=blog-nl09) for how things stand now.

Hi, I'm Lawrence, and I'm building Orbi. You say in one sentence what you want changed; Orbi writes it up as a request, one AI writes the code, another reviews it, and Orbi merges and ships a release. This week, you can start without knowing what to change.

[Write a request →](/cloud/?ref=blog-nl09)

Sign in with GitHub and write one sentence. If you have nothing in mind, type "not sure what to change, you pick". If no repository is connected yet, Orbi helps you connect one first.

## Not sure what to change? Start anyway

Until now you had to say what to change. Now you can write just "not sure what to change, you pick" on the request page, and Orbi reads your repository first and lists a few things it could do, each with a short reason. On our test todo app it suggested "Edit a title by double-clicking", "Filter by priority" and "Sort by due date".

Click "Let Orbi do this" next to one, and Orbi writes the request, opens the Issue and queues it, with no draft to confirm. If none fit, write your own change in the box below. From there it runs as usual, and Orbi merges only once the review passes.

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl09/pick2-en.gif" alt="Request page: the user&#x27;s message &quot;Not sure what to change, you pick&quot; at the top, and below it a &quot;Pick one to start&quot; card listing three changes, each with a reason and a &quot;Let Orbi do this&quot; button: edit a title by double-clicking, filter by priority, and sort by due date. After the button next to &quot;Filter by priority&quot; is clicked, Orbi drafts, the page shows &quot;Handed off to Orbi&quot;, and Issue #41 is queued." width="780" height="775" loading="lazy">
<figcaption>The card appeared about half a minute after the message; clicking "Let Orbi do this" next to "Filter by priority" opened the Issue and queued it</figcaption>
</figure>

## Self-hosted Orbi does the same on the command line

From engine v0.7.70, `orbi draft "Not sure what to change, you pick"` also reads the repository first and lists a few things it could do. Type the one you want and Orbi writes the request; press Enter and the Issue is created and queued.

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl09/cli-en.gif" alt="A terminal runs orbi draft &quot;Not sure what to change, you pick&quot;. Orbi says it read the repository and lists three changes: make farewell match greet, document farewell in the README, and test all supported Pythons. After &quot;Make farewell match greet&quot; is typed at Your answers, Orbi writes the request, and pressing Enter creates Issue #12." width="720" height="735" loading="lazy">
<figcaption>Self-hosted on my machine: picking the first suggestion, "Make farewell match greet", created Issue #12</figcaption>
</figure>

## Orbi works out what "this" means in a screenshot

Since last week, a request can include screenshots. Now when you write "make this button green", Orbi first finds which button in the screenshot you mean, and only asks when several things in the picture could fit.

## Change the base branch, and your requests follow

After you switch a project's base branch from main to another branch, requests that start afterwards and pull requests still in review use the new branch; you don't need to resubmit anything. A request that is mid-way through coding at the moment of the switch stops, and the status page lays out the two ways to continue.

## Other updates

- When GitHub's API rate limit runs out, a request waits for the next round instead of failing, and a review that already passed is not redone.
- "Needs your action" on the status page counts only the requests that need you, and the count at the top matches the filter in the task history.
- If you self-host, two commands install the Orbi plugin in Claude Code, and it works in Cursor too. See [Plugins and integrations](https://docs.orbi.build/ecosystem).
- Over the past week, Orbi merged 129 of its own pull requests across our repositories, and the Orbi engine and Orbi Cloud shipped 23 releases between them.

## This week's articles

- [How Claude Code and Orbi stop agent review loops](https://orbi.build/blog/claude-code-team-code-review/?ref=blog-nl09)
- [Pi vs Codex on the same model: 4 coding tasks](https://orbi.build/blog/pi-coding-agent-vs-codex/?ref=blog-nl09)
- [Should AI approve pull requests? Gate the merge](https://orbi.build/blog/should-ai-approve-pull-requests/?ref=blog-nl09)
- [Pi vs Claude Code (Pi coding agent): same model, retested](https://orbi.build/blog/pi-coding-agent-vs-claude-code/?ref=blog-nl09)

All past issues are on our site: [Orbi weekly archive](https://orbi.build/guides/newsletter/?ref=blog-nl09).

Questions? Come find me in the user group. [Join the Orbi Telegram group →](https://t.me/+kJRTTpFGBRU0M2Y9)

Lawrence  
Founder, Orbi

## Related

- Previous issue: [Orbi weekly #8: attach screenshots to requests](/blog/orbi-weekly-8/)
- Next issue: [Orbi weekly #10: see why merged work gets reworked](/blog/orbi-weekly-10/)
- [Orbi weekly, every issue](/guides/newsletter/)
- [How Orbi compares with other coding agents](/compare/)
- [Orbi Cloud](/cloud/?ref=blog-nl09)
