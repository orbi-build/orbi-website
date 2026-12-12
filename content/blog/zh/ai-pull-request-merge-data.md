---
title: AI agent 开的 PR，有多少不用人改就合并了
date: 2026-12-12
summary: 2,217 次合并交付的数据：92% 一轮评审就合并，1,993 次里 1,992 次没有人工补提交。需要第二轮的那些，多半是测试拦下的，不是评审。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-ai-pull-request-merge-data-card.png
review: pending
---

常有人问：AI 编码 agent 开的 PR，有多少是不用人动手就合并的？现在 Orbi Cloud
合并过的每次交付都公开了，页面在每次合并后重算：
[Orbi 交付数据](/zh/data/)。

截至 2026-12-12 14:35 UTC，页面统计到 **2,217 次合并交付，覆盖 44 个仓库**。

回答这个问题的是三个数字：

- **92%** 一轮评审就合并（有轮数记录的 2,096 次里有 1,938 次）。
- **100%** 合并前分支上没有人工补提交（有值的 1,993 次里 1,992 次，剩下一次四舍五入后看不出来）。
- 每次交付 token 中位数 **7.1M**，按 DeepSeek 高峰牌价约 **$0.17**，agent 工作时长中位数 **33 分钟**。

引用这些数字之前，先看下一节。

## 统计了什么，哪里偏乐观

一次交付，就是 Orbi 接下一个 GitHub Issue，在独立工作目录里实现，由另一个会话评审，然后合并。同一个仓库的同一个 Issue 只算一次。自托管安装上的交付不在内，因为 Orbi Cloud 看不到。

**86% 的交付（1,898 次）来自我们自己的仓库。** 这些 Issue 由熟悉引擎的人写，仓库的 CI 也完整，所以数字偏乐观。页面把两组并排列出：其他用户的仓库一轮评审就合并的比例是 94%，token 中位数 6.1M，成本中位数 $0.15。

「没有人工补提交」指合并前没有别人往交付分支推过代码，不代表没人看过结果。在我们自己的仓库里，PR 没有人审，把关的是另一个模型和 CI。

完整口径、排除项（285 次没有 token 记录，34 次所用模型不在价表）和所有分档都在[数据页](/zh/data/)上。

## 哪些交付需要第二轮

公开的 CSV 列出了公开仓库里的 841 次交付。其中 826 次有轮数记录，**32 次用了两轮或更多**，两次用了三轮。

我们逐条读了这 32 个 PR 的第一轮评审评论，其中 28 条是公开可读的：

| 第一轮没合并的原因 | 次数 |
|---|---|
| 评审没发现 blocker 或 major，但有 CI 检查是红的 | 23 |
| CI 红了，评审查明是一个不相关的不稳定测试 | 1 |
| 评审发现了和 Issue 要求不符的真问题 | 4 |

也就是说，第二轮多半是评审放行了 diff、测试却不同意。这 23 次里有 20 次在引擎仓库，失败的检查 15 次是 macOS 兼容性任务，5 次是主测试任务。修法是真改代码，不是重跑：[PR #2664](https://github.com/orbi-build/orbi/pull/2664) 里第二个会话把一个函数压回了仓库的体积上限内，[PR #2025](https://github.com/orbi-build/orbi/pull/2025) 里修了模拟对象和代码真实调用对不上的测试。评审自己两次拒绝 diff 的一次交付，见[AI 编码 agent 说不之后，交付会怎样？](/zh/blog/what-autonomous-actually-means/)。

四个真正的评审发现，全部来自验收标准写得很具体的官网票：

- 一句引用链接到了人的主页，而不是那句话的原帖（[PR #1241](https://github.com/orbi-build/orbi-website/pull/1241)）。
- 价格卡默认打开的是按年档，访客第一眼看到的不是 Issue 要求的创始会员价（[PR #1239](https://github.com/orbi-build/orbi-website/pull/1239)）。
- 一处 CSS 改动超出了 Issue 只允许改的那一条规则（[PR #1114](https://github.com/orbi-build/orbi-website/pull/1114)）。
- 新标题没通过网站自己的搜索词测试（[PR #1245](https://github.com/orbi-build/orbi-website/pull/1245)）。

改动大小预测不了要不要第二轮。加一个页脚徽章、修按钮下方的间距，各自都用了两轮；而多数引擎改动一轮就合并了。

## 第二轮要多花多少

| 交付 | token 中位数 | 成本中位数 | agent 时长中位数 |
|---|---|---|---|
| 全部 2,217 次 | 7.1M | $0.17 | 33 分钟 |
| 公开的 32 次两轮及以上 | 17.7M | $0.39 | 67 分钟 |

第二轮大约让一次交付的时间和成本翻倍。但结局一样：这 32 次全部合并，没有一次有外部提交。

## 拿数据

- [数据页](/zh/data/)（[English](/data/)），每次合并后重算。
- [latest.json](/data/latest.json)：页面上的全部数字。
- [deliveries.csv](/data/deliveries.csv)：每次公开交付一行。
- 每个结束的月份在 /zh/data/YYYY-MM/ 下有冻结快照。
- 每次公开交付的 Issue、PR 和评审评论，都在[交付记录](/zh/proof/)里。

如果你也在跑把 Issue 变成 PR 的 agent，欢迎把你的数字和我们的放在一起比。

## 相关

Orbi 和 GitHub 自家 agent 在「谁来合并」上的区别，见[Copilot cloud agent 替代：谁来合并 PR](/zh/compare/github-copilot-coding-agent/)；拦下多数第二轮的那些检查怎么配，参考[CI 门禁：CI 里放什么，Orbi 就保证什么](/zh/guides/ci-gates/)。托管版本见 [Orbi Cloud](/zh/cloud/?ref=blog-merge-data)。
