---
title: Orbi 周报 #9：没想好改什么，也能直接开工
date: 2026-12-04
summary: 没想好改什么也能开工：Orbi 读完仓库列出几件事，点一项就排上队。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-orbi-weekly-9-card.png
mirror: orbi-weekly-9
series: newsletter
---

这是 2026 年 12 月 4 日发给订阅者的 Orbi 周报第 9 期原文。文中的价格、免费额度和界面以发出那天为准，现在的情况见 [Orbi Cloud](/zh/cloud/?ref=blog-nl09)。

您好，我是 Lawrence，在做 Orbi。您说一句想改什么，Orbi 先把它写成需求，再让 AI 写代码、另一个 AI 评审，最后合并发版。这周起，还没想好改什么，也能直接开工。

[写一个需求 →](/zh/cloud/?ref=blog-nl09)

用 GitHub 登录，写一句话就行；没想好就写「帮我看看这个项目还能改点啥」。还没连仓库的，会先带您连上。

## 没想好改什么，也能开工

以前得先说清楚要改什么。现在在「写需求」页只写一句「帮我看看这个项目还能改点啥」，Orbi 也会先读一遍您的仓库，列出几件能做的事，每件附一句理由。在测试用的待办小应用里，它列了「双击编辑标题」「清空整表前先确认」「按截止日期排序」等四件事。

点其中一行的「让 Orbi 做这个」，Orbi 就照这件写需求、建 Issue、排上队，不用再确认草稿；都不合适，就在下面的框里自己写一句。之后照常是 AI 写代码、另一个 AI 评审，评审通过后才合并。

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl09/pick2-zh.gif" alt="写需求页：上方是用户发的一句「帮我看看这个项目还能改点啥」，下面是「挑一个开始」卡，列出双击编辑标题、改已有待办的优先级和日期、清空整表前先确认、按截止日期排序四件事，每件带一句理由和一个「让 Orbi 做这个」按钮；点「清空整表前先确认」那一行的按钮后，Orbi 起草，页面显示「已交给 Orbi」，Issue #40 排队中。" width="780" height="775" loading="lazy">
<figcaption>测试仓库（一个待办小应用）实录：发出那句话约半分钟后出现这张卡；点「清空整表前先确认」那一行的按钮，Issue 就建好排上队</figcaption>
</figure>

## 自己部署的，命令行也一样

引擎 v0.7.70 起，`orbi draft "帮我看看这个项目还能改点啥"` 也会先读仓库、列出几件能做的事。回一句要哪件，Orbi 就照它写好需求；按回车，Issue 就建好、排上队了。

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl09/cli-zh.gif" alt="终端里执行 orbi draft &quot;帮我看看这个项目还能改点啥&quot;：Orbi 说读了 app.py、测试、CI 和 README，列出 farewell 兜底、补充 README、CI 加静态检查、多版本测试矩阵四件事；在 Your answers 后输入「farewell 兜底」，Orbi 写出需求，按回车后建出 Issue #13。" width="720" height="735" loading="lazy">
<figcaption>本机自部署实录：选了第一项「farewell 兜底」（给 farewell 函数补上空名字兜底），建出 Issue #13</figcaption>
</figure>

## 截图里的「这个」，Orbi 先看图

上周起，需求可以附截图。现在写「把这个按钮改成绿色」，Orbi 会先在截图里找是哪一个；图里有好几个都对得上，才会问您指的是哪个。

## 改了基础分支，需求跟着走

把项目的基础分支从 main 换成别的分支以后，之后开工的需求和还在评审的 PR 都按新分支走，不用重新提交。换分支那一刻正在写代码的需求会停下，状态页写清接下来的两种做法。

## 其他更新

- GitHub 的接口额度用完时，需求会等下一轮接着做，不再算失败；已经通过的评审也不会重来一遍。
- 状态页的「需要您处理」只算真要您动手的需求，顶部数字和任务记录里的筛选一致。
- 自己部署的：在 Claude Code 里两条命令就能装上 Orbi 插件，Cursor 也能用，做法见[插件与集成](https://docs.orbi.build/zh/ecosystem)。
- 过去一周，Orbi 在我们自己的各个仓库里合并了它开的 129 个 PR；Orbi 引擎和 Orbi Cloud 一共发了 23 个版本。

## 这周的文章

- [Claude Code 团队和 Orbi 怎样让 agent 审查循环停下来](https://orbi.build/zh/blog/claude-code-team-code-review/?ref=blog-nl09)
- [Pi vs Codex：同一模型下的四项编程任务实测](https://orbi.build/zh/blog/pi-coding-agent-vs-codex/?ref=blog-nl09)
- [AI 该不该批准 PR？在合并这一步把关](https://orbi.build/zh/blog/should-ai-approve-pull-requests/?ref=blog-nl09)
- [Pi 和 Claude Code 对比：同一模型重新实测](https://orbi.build/zh/blog/pi-coding-agent-vs-claude-code/?ref=blog-nl09)

往期周报都在官网：[Orbi 周报合集](https://orbi.build/zh/guides/newsletter/?ref=blog-nl09)。

有问题来用户群找我。[加入 Orbi Telegram 用户群 →](https://t.me/+kJRTTpFGBRU0M2Y9)

Lawrence  
Orbi 创始人

## 相关

- 上一期：[Orbi 周报 #8：写需求可以附截图了，同事按 GitHub 权限一起用](/zh/blog/orbi-weekly-8/)
- 下一期：[Orbi 周报 #10：每周复盘一次，看交付合并后为什么返工](/zh/blog/orbi-weekly-10/)
- [Orbi 周报合集](/zh/guides/newsletter/)
- [Orbi 和其他编程 agent 的对比](/zh/compare/)
- [Orbi Cloud](/zh/cloud/?ref=blog-nl09)
