---
title: Orbi 周报 #11：我们把全部交付数据公开了
date: 2026-12-20
summary: 2,281 次合并交付，每次中位成本 $0.17，92% 一轮评审就合并。数字、方法和局限都在一页上。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-orbi-weekly-11-card.png
mirror: orbi-weekly-11
series: newsletter
---

这是 2026 年 12 月 20 日发给订阅者的 Orbi 周报第 11 期原文。文中的价格、免费额度和界面以发出那天为准，现在的情况见 [Orbi Cloud](/zh/cloud/?ref=blog-nl11)。

您好，我是 Lawrence，在做 Orbi。您说一句想改什么，Orbi 先把它写成需求，再让 AI 写代码、另一个 AI 评审，最后合并发版。这周我们把 Orbi Cloud 上全部合并交付的数据放到了一个公开页面上，好坏都摆出来。

[用 GitHub 登录，连一个仓库试试 →](/zh/cloud/?ref=blog-nl11)

写一句想改什么就行。下面这些数字，就是这套流程跑出来的。

## 公开交付数据页：每次交付花多少、过不过得了评审

选一个 AI 编程工具，最想知道的往往是两件事：跑一次要花多少钱，交出来的东西能不能直接合并。以前我们只能拿几个例子说，现在全部数据都在 [orbi.build/zh/data/](https://orbi.build/zh/data/?ref=blog-nl11) 上：

- **样本：** 2,281 次合并交付，来自 49 个仓库，从 9 月 16 日第一次合并算起。
- **成本：** 每次交付中位 $0.17，九成在 $0.47 以内（按 DeepSeek 公开牌价估算，实际以您的模型账单为准）。
- **评审：** 92% 一轮评审就合并；有记录的交付里，没有一次需要人在合并前再补提交。
- **时长：** agent 运行时间中位 33 分钟。

页面也写明了局限：85% 的交付来自我们自己的仓库，需求写得细、CI 也全，所以这些数字偏乐观。私有仓库只计入总数和中位数，不单独列出。公开仓库的每一次交付都能在 [/proof/](https://orbi.build/zh/proof/?ref=blog-nl11) 上逐条查。

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl11/data-zh.gif" alt="Orbi 公开交付数据页 /data/：首屏是 2,281 次交付、49 个仓库、成本中位 $0.17、92% 一轮评审合并；往下是成本、运行时长和交付过程三张表；最后是方法与局限，写明 85% 来自我们自己的仓库。" width="1200" height="852" loading="lazy">
<figcaption>orbi.build/zh/data/ 实截（12 月 18 日数据），从上到下：总数、成本与评审、方法与局限</figcaption>
</figure>

## 月可用率 99.5% 写进承诺，安全做法也公开了

这周起，Orbi Cloud 承诺月可用率 99.5%，以公开的 [status.orbi.build](https://status.orbi.build/) 为准，中英文首页都写上了。

[/trust/](https://orbi.build/zh/trust/?ref=blog-nl11) 也新加了「怎么运行」一节，把我们做了什么、没做什么都写清楚：有健康告警；评论和日志里的密钥会被遮掉；只有对仓库有写权限或管理员权限的人能指挥交付；发版前可以设人工确认（默认关）。也写明了现在还没做到的：会话有完整的网络访问，没有沙箱或命令白名单。

## 自己部署的：新命令 orbi explain、orbi config

开源引擎这周发了 [v0.7.91](https://docs.orbi.build/zh/release-v0.7.91)、[v0.7.92](https://docs.orbi.build/zh/release-v0.7.92)、[v0.7.93](https://docs.orbi.build/zh/release-v0.7.93) 三个版本，主要是给自己部署的人排查问题用的命令：

- `orbi explain `（新命令）：这张票现在能不能被接走，接不了就列出每一条原因；还列出它每次交付的结局和 PR，正在交付的票会不会被续上、为什么。
- `orbi config`（新命令）：每个仓库每项设置实际生效的值，标明来自仓库里的设置、本机配置还是默认值。只读，不改任何东西。
- `orbi doctor`：最后多一行结论，部署需要处理时退出码不同，脚本好判断；还会列出本机装了哪几套部署、各管哪些仓库、能并发几个、占了几个。
- `orbi status --json`：显示每个并发位正在做哪张票、下一张会接哪张。所有带 `--json` 的命令输出格式统一，带版本号。
- 只读命令在仓库目录里运行时，如果本机正好有一套部署对应这个仓库，会自己找到它，不用再带 `--config`（v0.7.92）。

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl11/explain-v3.gif" alt="终端里执行 orbi explain 13：输出 Issue #13 的标题、链接和 ai-ready 标签，接着是 claim: not claimable，原因 outside_active_milestone：这张票没挂里程碑，当前里程碑是 v0.1.1。" width="1200" height="550" loading="lazy">
<figcaption>本机自部署实录：#13 打了 ai-ready 却一直没人接，原因是没挂到当前里程碑 v0.1.1</figcaption>
</figure>

这几个版本还处理了 5 个问题，都是一位在自己所有项目上部署 Orbi 的用户查运行记录后报给我们的，比如把同时交付数从 2 调到 1 时，同一个工作目录里可能再起一个交付（[#2699](https://github.com/orbi-build/orbi/issues/2699)），GitHub 因为限流拒绝请求后，同一轮扫描里还在继续读（[#2717](https://github.com/orbi-build/orbi/issues/2717)）。v0.7.93 修了 `orbi setup` 在输入结束时报错退出。`explain`、`config`、`doctor`、`status` 的用法见[运维文档](https://docs.orbi.build/zh/operations)。

## 其他更新

- 12 月 11 日到 17 日，Orbi 在我们自己的仓库里合并了 61 个 PR，发了 11 个版本。

## 本周文章

新文章：

- [AI agent 开的 PR，有多少不用人改就合并了](https://orbi.build/zh/blog/ai-pull-request-merge-data/?ref=blog-nl11)
- [Warp 的 Open Factory Spec 没管合并门禁和评审轮数](https://orbi.build/zh/blog/warp-open-factory-spec/?ref=blog-nl11)
- [Copilot CLI vs Claude Code：同一模型、同一任务实测](https://orbi.build/zh/blog/copilot-cli-vs-claude-code/?ref=blog-nl11)

更新的旧文章和对比页：

- [Claude Code 价格：Pro、Max、Ultra、Team 和 API 怎么付费](https://orbi.build/zh/blog/claude-code-pricing/?ref=blog-nl11)（补了几个常见的计费问题）
- [Jules 与 Claude Code 对比：分支、PR 和合并归谁](https://orbi.build/zh/compare/jules/?ref=blog-nl11)（新增 Jules 与 Claude Code 一节，写明 Jules 12 月 31 日关停）
- [Orbi vs Hermes Agent：助理与交付对比](https://orbi.build/zh/compare/hermes-agent/?ref=blog-nl11)（新增 Hermes Agent 与 Claude Code 一节）

往期：[Orbi 周报合集](https://orbi.build/zh/guides/newsletter/?ref=blog-nl11)。有问题可以来用户群找我：[加入 Orbi Telegram 群 →](https://t.me/+kJRTTpFGBRU0M2Y9)

Lawrence  
Orbi 创始人

## 相关

- 上一期：[Orbi 周报 #10：每周复盘一次，看交付合并后为什么返工](/zh/blog/orbi-weekly-10/)
- 下一期：[Orbi 周报 #12：交给 Orbi 的活做到哪了，点一下就知道](/zh/blog/orbi-weekly-12/)
- [Orbi 周报合集](/zh/guides/newsletter/)
- [Orbi 和其他编程 agent 的对比](/zh/compare/)
- [Orbi Cloud](/zh/cloud/?ref=blog-nl11)
