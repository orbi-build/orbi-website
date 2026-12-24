---
title: Orbi 周报 #10：每周复盘一次，看交付合并后为什么返工
date: 2026-12-11
summary: 新功能「交付复盘」：每周告诉您，哪些交付合并后又被改了、为什么。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-orbi-weekly-10-card.png
mirror: orbi-weekly-10
series: newsletter
---

这是 2026 年 12 月 11 日发给订阅者的 Orbi 周报第 10 期原文。文中的价格、免费额度和界面以发出那天为准，现在的情况见 [Orbi Cloud](/zh/cloud/?ref=blog-nl10)。

您好，我是 Lawrence。您说一句想改什么，Orbi 写成需求，AI 写代码、另一个 AI 评审，再合并发版。这周新上线「交付复盘」，把合并后又被改的交付按原因分类。

[打开 Orbi，连一个仓库试试 →](/zh/cloud/?ref=blog-nl10)

用 GitHub 登录，连一个仓库，写一句想改什么。Orbi 的交付合并以后，复盘会每周出现在状态页上。

## 交付复盘

交付合并以后又被改，原因不同，处理也不同：需求没写清，下次写需求时要补上；Orbi 没做对，就该给它定条规矩；需求变了或顺手重构，属于正常调整，不用管。以前要分清这些，得自己一个个翻 PR。

现在 Orbi 每周看一遍每个仓库最近 4 周合并的交付，数出之后又被改了几次，按上面三类原因分开，写在状态页的复盘卡上。正常调整只计数，不会变成建议。

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl10/review-card-zh.png" alt="状态页上的「Orbi 复盘了最近的交付」卡：orbi-build/orbi 最近 4 周合并的交付，之后又被改了 396 次，其中 41 次是需求没写清，7 次是 Orbi 没做对，348 次是正常调整，后面有「看完整复盘」链接；orbi-build/orbi-website 被改了 68 次；orbi-build/pi-mcp-extension 合并后都没有再被改过。" width="1121" height="590" loading="lazy">
<figcaption>orbi.build 状态页实截（12 月 11 日），是我们自己几个仓库的复盘</figcaption>
</figure>

同一个原因在至少两个不同的交付里出现，Orbi 会建一张建议票，写明该补哪条规矩；点卡上的「让 Orbi 做这个」，它就去改。

我们的引擎仓库这周就用上了：复盘发现两张需求都没写清「操作中途断了该怎么办」，建议补一条写需求的规矩（[#2658](https://github.com/orbi-build/orbi/issues/2658)）。当天 Orbi 就做完，跟着 v0.7.90 发了版。

复盘默认开启，每周一次，用量计入账户额度，可以在设置页按仓库关掉。

## 其他更新

- 状态页顶部多了「写需求」按钮。
- 起草需求时，Orbi 也照仓库里的 AGENTS.md 和 CLAUDE.md 来。
- GitHub 发来的事件原文不再存进数据库，改放在单独的存储里，30 天后自动删除。
- 12 月 4 日至 10 日，Orbi 在我们自己的仓库里合并了 75 个 PR，发了 20 个版本。

## 这周的文章

新文章：

- [Antigravity vs Cursor：权限模式、沙箱与无人值守实测](https://orbi.build/zh/blog/antigravity-vs-cursor/?ref=blog-nl10)
- [Kiro 与 Claude Code 对比：实测与选型](https://orbi.build/zh/blog/kiro-vs-claude-code/?ref=blog-nl10)

重新实测、改写的旧文章：

- [Cline vs Claude Code（2026）：同一模型实测对比](https://orbi.build/zh/blog/cline-vs-claude-code/?ref=blog-nl10)
- [OpenCode vs Claude Code（2026）：价格、模型与实测](https://orbi.build/zh/blog/opencode-vs-claude-code/?ref=blog-nl10)
- [Cursor 替代品（2026）：7 个工具各适合做什么](https://orbi.build/zh/blog/cursor-alternatives/?ref=blog-nl10)
- [Claude Code 权限全开：--dangerously-skip-permissions 实测](https://orbi.build/zh/blog/claude-code-yolo-mode/?ref=blog-nl10)
- [Pi 扩展推荐：20 个扩展的无人值守实测](https://orbi.build/zh/blog/best-pi-extensions/?ref=blog-nl10)

往期周报：[Orbi 周报合集](https://orbi.build/zh/guides/newsletter/?ref=blog-nl10)。有问题来用户群找我：[加入 Orbi Telegram 用户群 →](https://t.me/+kJRTTpFGBRU0M2Y9)

Lawrence  
Orbi 创始人

## 相关

- 上一期：[Orbi 周报 #9：没想好改什么，也能直接开工](/zh/blog/orbi-weekly-9/)
- 下一期：[Orbi 周报 #11：我们把全部交付数据公开了](/zh/blog/orbi-weekly-11/)
- [Orbi 周报合集](/zh/guides/newsletter/)
- [Orbi 和其他编程 agent 的对比](/zh/compare/)
- [Orbi Cloud](/zh/cloud/?ref=blog-nl10)
