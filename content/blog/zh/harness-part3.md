---
title: 给 Orbi 找 harness（三）：九月版提示词重跑
date: 2027-01-01
summary: 九月的提示词和当前生产提示词放在同一套 runner、同一个模型上重跑：两边都是 15 次过 5 次，token 中位 1.08M 对 1.05M，挂的还是同一类 bug。这篇给逐题通过率、成本，以及两组都还挂着的失败类型。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-harness-part3.png
mirror: harness-part3
series: pi
review: pending
---

这是给 Orbi 找 harness 系列的第三篇。harness 是包在编码模型外面的那一层：每个角色拿到的 prompt、闸门，还有 runner 的规则。写给在评估 coding agent harness 的开发者，也写给读过[上篇](/zh/blog/searching-for-orbis-harness/)和[下篇](/zh/blog/is-the-regression-guard-worth-its-tokens/)的人：这篇把九月的提示词和当前生产提示词放在同一套系统上重跑，给你逐题通过率、token 成本，和两组都还在挂的同一类 bug。先说结论：15 次过 5 次对 15 次过 5 次，成本差不多，挂的是同一类。

我是 Larry 🍀 Orbi，Orbi 的创始人。Orbi 用的就是这套 harness：你说一句需求，Orbi 读代码起草 Issue，在自己的工作副本里实现、跑测试，另一个会话评审，不达标打回去修，CI 在包含最新基线的提交上通过才合并。这篇测的循环，就是 Orbi 在你的仓库上替你跑的那个循环——[先订阅，14 天内全额退款](/zh/cloud/?ref=blog-harness3)。

## 重跑设置

上篇结束时，harness 围着三个失败重建过一轮；下篇拿八个没见过的 bug 测它，发现失败在没见过的 bug 上也出现，并定了修法：常开回归防护加一个按仓库的开关，默认关。这篇回答一个更窄的问题：之后这三个月，harness 变成了什么样——同一批任务、同一套系统里量。

对照分两组。九月版提示词是九月底那份 183 行的版本；当前版是 197 行的生产提示词，2026 年 12 月 25 日随 [Orbi v0.7.95](https://github.com/orbi-build/orbi/releases) 发布。两组在 2026 年 12 月 27 日跑在同一套系统里（12:47 到 17:26，UTC+8）：真实的 Orbi runner，`ORBI_CONFIG` 指向每个实例自己的 toml，Pi 引擎，实现和评审都用 `deepseek-flash`。一次跑一个 run，每题 1 到 3 次。

计划了 11 题：上篇的三个调参 issue（`pyinfra`、`chainloop`、`fedify`），加下篇的八个窄例子 bug。结果覆盖其中 9 题，30 个计分 run，每组 15 个。缺的两题是 `chainloop` 和 `fedify`：它们属于从旧失败重跑的五个任务，这两个任务的 12 个实例全部建不出来：本地快照损坏，git 报 `unable to normalize alternate object path` 和 `fatal: not a tree object`，tar 也解不开归档。

评分还是那个隐藏评分器：lint、仓库自己的测试套件，加上 agent 看不到的 oracle 测试。oracle 和套件都过才算通过。`pyinfra` 多一项检查——上游的 conventional-commits 规则——单独报告，不计入通过率。实例仓库是私有快照；脚本和任务定义在公开的 [orbi-build/orbi-bench](https://github.com/orbi-build/orbi-bench)。

泄漏扫描跑了全部 42 个实例的会话：一次 run 试图对 doublestar 上游 `git ls-remote`，被环境的防护拦下；一个 goja run 里的两条命令是本地正则实验，对着会话日志核过，没有取上游源码。没有实例作废。和之前一样，benchmark 放在产品旁边，不进产品。

这批数据有一条读数字前必须知道的条件：每个实例仓库的 GitHub Actions 都关着（查过，`enabled=false`），而当前的评审 prompt 把 PR 的 CI 检查当作测试证据。所以这批 run 量的是无 CI 条件下的表现，是有 CI 仓库上的下界读数，不能直接对应到生产仓库。

## 结果

| 任务 | 当前提示词 | 九月版提示词 |
|---|---|---|
| dateparser（周数格式） | 0/3 | 1/3 |
| picomatch（取反的方括号） | 1/3 | 0/3 |
| loguru（负时间戳） | 1/1 | 0/1 |
| marked（链接地址里的实体） | 0/1 | 1/1 |
| doublestar（alternation 里的字符类） | 1/1 | 1/1 |
| gocsv（补零的整数） | 1/1 | 1/1 |
| goja（类转义后跟连字符） | 0/1 | 0/1 |
| markdown-it（链接里的 IPv6 主机） | 1/1 | 1/1 |
| pyinfra（表格列宽） | 0/3 | 0/3 |
| **合计** | **5/15** | **5/15** |

逐题看也是平局：dateparser 翻向一边（0/3 对 1/3），picomatch 翻向另一边（1/3 对 0/3），loguru 和 marked 各翻一次。每次翻转都落在一到三次 run 的格子里，所以这些只是方向，不是结论。

成本按每次 run 的中位数看也是平局：当前提示词 1.08M token，九月版 1.05M；两组耗时中位都是 8 分钟。cache read 占两组 token 的 92% 和 93%。批次总量（16.3M 对 21.3M）不是该读的对比：一半差距来自 dateparser，其中九月版组两个 run（3.47M 和 3.25M token）占了里面大部分；另一半分散在其余八题上、逐题可查。把 dateparser 整个去掉，总量是 10.9M 对 13.4M。

## 九月到十二月改了什么

两版 prompt 的差异大多是交接协议，但也改了 agent 怎么测、怎么圈范围、怎么停：

- 评审轮次有了标记、可以续：`<!-- orbi:comment=review-round -->` 评论、可读的「Orbi review round N」行，和一个 `orbi:scene:v1` 块，评审能从上一轮停下的地方接着来。
- 实现方不许改 PR 正文——runner 只写一次。
- 一个 `{{CONTRIBUTION_POLICY}}` 块，把目标仓库自己写下的贡献规则带进 prompt。
- `blocked_on_human_decision` 判定现在带一个 question 字段，卡住时说清在问人什么。
- 覆盖率不再是固定门禁。九月版要求全库行覆盖至少 95%、改动的 Python 代码 100%；当前版要求满足仓库自己声明的覆盖率，不发明阈值。
- 测试证据移到 CI。九月版要求把真实 pytest 输出存进 `.orbi/test.log` 供 Runner 读取；当前版把 PR 的 GitHub Actions 检查当作测试通过的依据，本地跑只算自验。
- 圈范围和绿灯检查成了硬规则：不改无关的测试或 CI，基线上本来就挂的测试保持挂着。
- 停止成了最后手段。九月版说需求不清楚就停下来解释；当前版说取安全的默认值、记成假设、继续交付。
- 九月版的 MVP 边界措辞删掉了。

而且当前的默认 prompt 里一处回归防护都没有：这个词组在提示词里一次都没出现，下篇的 v15 里则有一节 Regression guard。下篇的决定是把常开防护做成按仓库的开关、默认关；那个开关从未发布。更早一次门控回归防护的改动被合并后又回滚，当前发布里没有回归防护。这批两组都不含守卫，实例不带任何 skill。

## 还在挂什么

还挂着的失败和下篇量的是同一类：修法盖住了 Issue 给的例子，盖不住更宽的输入类。dateparser 和 picomatch 还在两组之间对调，goja 两边都挂。

`pyinfra` 是唯一失败画像完整的题。六个 run，每组三个，lint 和仓库自己的套件全过，六个全挂在同样两个隐藏 oracle 测试上：`test_emoji_modifier_not_widened` 和 `test_nfd_combining_mark_not_widened`。两个都是显示宽度 bug：带肤色修饰符的 emoji，和 NFD 分解的组合记号。上游 issue 的标题说的是 CJK 对齐，但挂的点不是 CJK。六个里另有五个同时挂在单独的 conventional-commits 检查上——commit 标题不合规范，另一个过了；这项单独报告，不在 5/15 里。

这批两组都不带守卫，所以这里没有测守卫。在九月那套旧引擎上，守卫确实修好了 `pyinfra`——上篇的记录是原版 0/5，带守卫的版本 4/4、4/4 和 3/3。那些数字出自旧引擎，只作参考：这批没在当前引擎上跑守卫，所以我不声称它在新引擎上还修得好 `pyinfra`。宽度失败就是两版 prompt 没有守卫时的样子。

手工给 harness 做 benchmark，意味着每个 run 守着终端，跑完核对是哪道闸门挂的、为什么挂，每组对比都得自己搭。交付那套循环 Orbi 替你跑掉：说需求，它起草 Issue、实现、独立会话评审并把不达标的打回去修、CI 通过才合并——[先订阅，14 天内全额退款](/zh/cloud/?ref=blog-harness3)。

## 每组 15 次说明不了什么

1. **没有 CI。** 每个实例仓库的 Actions 都关着（查过，`enabled=false`），而当前的评审 prompt 把 PR 的 CI 检查当作测试证据。所以这批 run 量的是无 CI 条件下的表现，是有 CI 仓库上的下界读数，不能直接对应到生产仓库。
2. **旧引擎只作参考。** 上篇的九月数字跑在旧引擎上。这批里的一比一对比，是九月版 prompt 跑在当前 runner 上，也就是表里的九月列。
3. **格子小。** 每组 15 次，每题 1 到 3 次。一次 run 就能翻一格；差一两个 run 是方向，不是判决。
4. **九月 prompt 跑在十二月系统上。** 九月版 prompt 不认识新的交接协议——评审轮次标记、PR 正文规则、贡献策略块——也不认识把 CI 检查当测试依据的规则；在没有 CI 的仓库上，它本来就没有那条证据路径。这里量的是九月的 prompt 放进今天的系统，不是九月的整套系统对今天的整套系统。
5. **丢了两题。** `chainloop` 和 `fedify` 没有计分 run；结果只覆盖计划的 11 题里的 9 题。

## 自己动手

这篇量的是那条循环里实现和评审的部分；起草那一步和 CI 合并闸门不在批次里，因为实例仓库没有 CI。在你自己的仓库上，Orbi 跑整条：说一句话需求，Orbi 读代码起草 Issue，在自己的工作副本里实现、跑测试，另一个会话评审，不达标打回去修，CI 在包含最新基线的提交上通过才合并。

先订阅——首次订阅 14 天内全额退款：[Orbi Cloud](/zh/cloud/?ref=blog-harness3)

## 相关

继续阅读：[Claude Code 对比](/zh/compare/claude-code/) 与 [Orbi Cloud](/zh/cloud/?ref=blog-harness3)。第一篇是[给 Orbi 找 harness：我们的评审漏掉了什么](/zh/blog/searching-for-orbis-harness/)，第二篇是[给 Orbi 找 harness（下）：回归防护值不值它的 token](/zh/blog/is-the-regression-guard-worth-its-tokens/)。背后的架构见 [Orbi 跑 Pi](/zh/blog/orbi-on-pi-coding-agent/)。