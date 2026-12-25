---
title: Orbi 周报 #12：交给 Orbi 的活做到哪了，点一下就知道
date: 2026-12-25
summary: 点一下就看到 Orbi 正在做什么；公开仓库有了总页，一个链接就能发给别人。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-orbi-weekly-12-card.png
mirror: orbi-weekly-12
series: newsletter
---

这是 2026 年 12 月 25 日发给订阅者的 Orbi 周报第 12 期原文。文中的价格、免费额度和界面以发出那天为准，现在的情况见 [Orbi Cloud](/zh/cloud/?ref=blog-nl12)。

您好，我是 Lawrence，在做 Orbi。您说一句想改什么，Orbi 先把它写成需求，再让 AI 写代码、另一个 AI 评审，最后合并发版。这期介绍两个上线不久、还没跟您讲过的功能，还有自己部署的两个新版本。

[用 GitHub 登录，连一个仓库试试 →](/zh/cloud/?ref=blog-nl12)

连好以后，写一句想改什么就行。

## 交出需求后，点一下就能看到进度

在写需求页交出需求后，主按钮现在是「查看进度」。点开是任务记录：排队、写代码、评审、合并，做到哪一步都看得到，页面会自己更新。这个改法是用户提的。

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl12/progress-v2-zh.gif" alt="写需求页显示「已交给 Orbi」，点「查看进度」后进入任务记录，能看到这条需求的状态。" width="1200" height="832" loading="lazy">
<figcaption>在我们的测试仓库（一个待办小应用）里实录，中间等待的时间剪掉了</figcaption>
</figure>

## 您的公开仓库有一个总页，可以直接发给别人

地址是 orbi.build/zh/proof/ 加上您的 GitHub 用户名。Orbi 在每个仓库合并了多少次，一页列清楚；点进仓库再点一条，就是那次交付的小票：评审几轮、用了多久、AI 大概花了多少钱。

<figure class="post-media">
<img src="https://newsletter.orbi.build/img/nl12/proof-zh.gif" alt="orbi-build 的公开交付总页：11 个公开仓库、873 次交付；接着是其中一次交付的小票，用时 1 小时 44 分，AI 费用预估不超过 1.11 美元，评审 1 轮，已随 v0.7.94 发布。" width="1200" height="886" loading="lazy">
<figcaption>我们自己的总页，点图可以打开（费用按 DeepSeek 公开价估算）</figcaption>
</figure>

私有仓库和您关掉收录的仓库都不会列出来。

## 自己部署的：更省 GitHub 额度，磁盘快满会先停

这周发了两个版本，下面这些改进都是一位用户提的，这位用户用一个 GitHub 账号跑 14 套 Orbi：

- [v0.7.94](https://docs.orbi.build/zh/release-v0.7.94)：每轮找活干，原来要列 13 次待办 Issue，现在列 1 次。清理旧目录、检查大需求下面的子需求，读取次数也少了。
- [v0.7.95](https://github.com/orbi-build/orbi/releases/tag/v0.7.95)：磁盘快满时先停下不接新活，清掉已关闭需求留下的旧目录，空间够了自动接着做。

用安装脚本默认配置装的，会自动跟到最新版；锁定了版本的，照[更新通道说明](https://docs.orbi.build/zh/operations#engine-source-更新通道)把版本号改成 v0.7.95。

## 本周更新的文章

- [开源的自主编程 agent，从 Issue 无人值守做到发版](https://orbi.build/zh/guides/autonomous-coding-agent/?ref=blog-nl12)（大幅扩写：各家能做到哪一步、一次真实交付的全过程、怎么挑）
- [Orbi vs Claude Code：审查与交付对比](https://orbi.build/zh/compare/claude-code/?ref=blog-nl12)（新增 Goose、Amp、IBM Bob 三个替代品）
- [Cursor 与 Claude Code 对比](https://orbi.build/zh/blog/cursor-vs-claude-code/?ref=blog-nl12)、[OpenCode vs Cursor](https://orbi.build/zh/blog/opencode-vs-cursor/?ref=blog-nl12)（Cursor 已改名 Grok Build，内容跟着更新）

往期：[Orbi 周报合集](https://orbi.build/zh/guides/newsletter/?ref=blog-nl12)。您也有想让 Orbi 改的地方，直接回这封信，或者来用户群找我：[加入 Orbi Telegram 群 →](https://t.me/+kJRTTpFGBRU0M2Y9)

提前祝您新年快乐。

Lawrence  
Orbi 创始人

## 相关

- 上一期：[Orbi 周报 #11：我们把全部交付数据公开了](/zh/blog/orbi-weekly-11/)
- [Orbi 周报合集](/zh/guides/newsletter/)
- [Orbi 和其他编程 agent 的对比](/zh/compare/)
- [Orbi Cloud](/zh/cloud/?ref=blog-nl12)
