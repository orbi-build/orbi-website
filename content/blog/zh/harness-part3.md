---
title: 给 Orbi 找 harness（三）：九月版提示词重跑
date: 2027-01-01
summary: 九月的提示词和当前生产提示词放在同一套 runner、同一个模型上重跑：无 CI 的 9 题基准里，每组 15 个 run，均通过 5 个（5/15），token 中位数：当前版 1.08M、九月版 1.05M，pyinfra 两边都挂；格子小，分不出先后。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-harness-part3.png
mirror: harness-part3
series: pi
review: pending
---

这是给 Orbi 找 harness 系列的第三篇；Orbi 是一个订阅制的编码 agent 服务。harness 是包在编码模型外面的那一层，包括每个角色拿到的 prompt、评审和合并前的检查规则，以及 runner（跑每个任务的那个程序）的配置规则。这篇写给在评估 coding agent harness 的开发者；读过[第一篇](/zh/blog/searching-for-orbis-harness/)和[第二篇](/zh/blog/is-the-regression-guard-worth-its-tokens/)的可以直接看设置和结果。它把九月的提示词和当前生产提示词放在同一套系统上重跑，给你逐题通过率、token 量；本批只追查 pyinfra 的失败原因，其余沿用第二篇的归类。

我是 Larry 🍀 Orbi，Orbi 的创始人。Orbi 用的就是这套 harness：订阅入口是它的托管服务 Orbi Cloud，Orbi 的 runner 和 prompt 源码在 [orbi-build/orbi](https://github.com/orbi-build/orbi)：你说一句需求，Orbi 读代码起草 Issue，在自己的工作副本里实现、跑测试，另一个会话评审；不达标的改动打回去修，CI 在包含最新基线的提交上通过才合并。这篇量的是那条循环里实现和评审的部分，在测评环境里：私有快照仓库、隐藏 oracle、无 CI——[先订阅，14 天内全额退款](/zh/cloud/?ref=blog-harness3)。

## 重跑设置

第一篇结束时，harness 围着三个失败重建过一轮；第二篇拿八个没见过的 bug 测它，发现没见过的 bug 上同样会挂，并定了修法：回归防护按仓库开关启用，启用后常驻，默认不启用。这篇只回答一个更窄的问题：把九月的提示词放进今天的系统、在同一批任务上重跑，读数是什么样。

对照分两组，每组一版提示词。九月版的实现 prompt 是九月底那份 183 行的版本；当前版的实现 prompt 是 197 行的生产提示词，2026 年 12 月 25 日随 [Orbi v0.7.95](https://github.com/orbi-build/orbi/releases) 发布。两组在 2026 年 12 月 27 日跑在同一套系统里（12:47 到 17:26，UTC+8）：这一批用真实的 Orbi runner，每个实例的 toml 由 `ORBI_CONFIG` 指定；引擎是 Pi，也就是 runner 驱动的编码 agent 引擎；实现和评审都用 `deepseek-flash`。run 逐个执行，每题每组 1 到 3 次。排 3 次的是更早批次挂过的题（`pyinfra`、`chainloop`、`fedify`、`dateparser`、`picomatch`），其余六题各跑 1 次。

计划了 11 题：第一篇的三个调参 issue（`pyinfra`、`chainloop`、`fedify`），加第二篇的八个窄例子 bug。结果覆盖其中 9 题，30 个计分 run，每组 15 个。缺的两题是 `chainloop` 和 `fedify`：这两个任务每题每组 3 次、共 12 个实例，全部建不出来，本地快照损坏，git 报 `unable to normalize alternate object path` 和 `fatal: not a tree object`，tar 也解不开归档。其余九题的实例同一天建好、跑完，损坏只限这两套快照。

评分还是那个隐藏评分器：agent 看不到的 oracle 测试、仓库自己的测试套件，加上 lint。通过条件是隐藏 oracle 和仓库套件都过；lint 只在 pyinfra 的评分器里卡通过，其余题不计入。`pyinfra` 多一项检查——上游的 conventional-commits 规则——单独报告，不计入通过率。实例仓库是私有快照；公开的 [orbi-build/orbi-bench](https://github.com/orbi-build/orbi-bench) 仓库里有脚本、任务定义和前两批的结果，没有这批 30 个 run 的记录，所以这批数字不能从它复跑。

防泄漏检查看 agent 有没有去拉上游修复或新版源码，覆盖了 30 个计分 run 的会话；12 次建实例失败在启动会话之前就终止了，没有会话可扫。这些 run 的会话里：一次 run 试图对 doublestar 上游 `git ls-remote`，被环境的防护拦下；一个 goja run 里的两条命令是本地正则实验，会话日志显示它们没有取上游源码。没有实例作废。

每个实例仓库的 GitHub Actions 都关着（查过，`enabled=false`）。两组评审 prompt 都要求 PR 当前头的 GitHub Actions 检查通过才算干净评审，而这些仓库没有 Actions，拿不出这项证据。这批 run 量的是无 CI 条件下的表现，不能直接对应到有 CI 的生产仓库。30 个 run 全部跑完、全部被一个不看 CI 的评分器评分；runner 给每个 run 都开了 PR，并都记成了 `checks=none`。评审会话拿这个做了什么，这批没有分析：会话日志只用于上面的防泄漏扫描，没有做评审行为分析。这是只换 prompt 的对照：它只反映九月 prompt 放到今天系统上的表现，不代表九月整套系统与今天整套系统的对比，而且九月版 prompt 不认识十二月系统的新协议（见「每组 15 个 run 说明不了什么」第 4 条）。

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
| **合计（按 run 计）** | **5/15** | **5/15** |

计数按 run 不按题，两列都在无 CI 仓库上跑（见重跑设置）。评分器本身不看 CI：它直接跑仓库套件和隐藏测试。逐题看没有明显差别：四个翻转里 dateparser 和 marked 偏九月版，picomatch 和 loguru 偏当前版；每格只有一到三次 run，分不出先后。

token 量按每次 run 的中位数看接近：当前提示词 1.08M，九月版 1.05M；两组耗时中位都是 8 分钟；30 个 run 一共用了 251 分钟（均值 8.4），九月版 dateparser 最耗 token 的两个 run 分别花了 10 和 15 分钟。cache read 占当前版 token 的 92%、九月版的 93%。批次总量（当前版 16.3M 对九月版 21.3M）不适合直接对比。这 5.0M 差距里约 2.5M 来自 dateparser。dateparser 内部，九月版总量约 7.9M、当前版约 5.3M，九月版两个 run（3.47M 和 3.25M token）占了九月版 dateparser 总量的大部分；那两个 run 为什么耗了这么多 token，没有查明。另一半差距分散在其余八题上。把 dateparser 整个去掉，总量约是当前版 10.9M 对九月版 13.4M。

## 九月到十二月改了什么

两版 prompt 的差异，一部分是交接协议，另一部分改了 agent 怎么测、怎么圈范围、怎么停：

- 评审轮次有了标记、可以续：`<!-- orbi:comment=review-round -->` 评论、可读的「Orbi review round N」行，和一个 `orbi:scene:v1` 块，评审能从上一轮停下的地方接着来。
- 实现方不许改 PR 正文——runner 只写一次。
- 一个 `CONTRIBUTION_POLICY` 块，把目标仓库自己写下的贡献规则带进 prompt。
- `blocked_on_human_decision` 判定现在带一个 question 字段，卡住时说清在问人什么。
- 覆盖率不再是固定门禁。九月版要求全库行覆盖至少 95%、改动的 Python 代码 100%；当前版要求满足仓库自己声明的覆盖率，不发明阈值。
- 本地跑的角色变了。两组评审 prompt 本来就把 PR 的 GitHub Actions 检查当作合并依据；九月版的实现 prompt 另外要求跑本地全量套件、过覆盖率门禁、把真实 pytest 输出存进 `.orbi/test.log` 供 runner 读取，当前版的实现 prompt 把本地跑降为自验，测试依据仍是 PR 的检查。
- 圈范围和绿灯检查成了硬规则：不改无关的测试或 CI，基线上本来就挂的测试保持挂着。
- 需求不清楚时不再停下。九月版说停下来解释；当前版说取安全的默认值、记成假设、继续交付。
- 九月版有一段 MVP 边界措辞（项目刻意是 MVP，不发明数据库、队列、DAG、守护进程这类东西），当前版删掉了。

当前默认 prompt 完全没有回归防护，九月版同样没有；第二篇的 v15（那批实验用的提示词版本，没发布）里则有一节 Regression guard。把 benchmark 和防护设计收进仓库的那个 PR（[orbi#1502](https://github.com/orbi-build/orbi/pull/1502)，9 月 29 日合并）第二天就被回滚（[orbi#1503](https://github.com/orbi-build/orbi/pull/1503)），因为 Orbi 在挂了 `ai-blocked` 标签的情况下还是合并了它；防护工作留在分支和 benchmark 仓库里。第二篇的计划是把常驻防护做成按仓库的开关、默认关；那个开关没有随任何版本发布，当前发布版本不带任何防护。这批两组都不含守卫。

## 还在挂什么

这一批只有 `pyinfra` 追到了具体测试；其余还在挂的——goja，以及四个翻转载务里输掉的那一组——沿用第二篇的归类、没在本批复核：第二篇里 agent 的修法盖住了 Issue 给的例子，盖不住更宽的输入类。三题两组全过（doublestar、gocsv、markdown-it），四题两边各赢两题，goja 和 pyinfra 两边都挂。

`pyinfra` 的失败钉在两个隐藏测试上，补丁轨迹我没分析。六个 run，每组三个，lint 和仓库自己的套件全过，六个全挂在同样两个隐藏 oracle 测试上：`test_emoji_modifier_not_widened` 和 `test_nfd_combining_mark_not_widened`。两个检查的都是显示宽度：带肤色修饰符的 emoji，和 NFD 分解的组合记号。上游 issue 的标题说的是 CJK 对齐，但挂的点不是 CJK。六个里另有五个挂在单独的 conventional-commits 检查上（commit 标题不合规范），剩下一个通过了这项检查（两个隐藏测试仍挂）；这项单独报告，不在 5/15 里。

在旧的那台 part-1 runner 上，守卫确实修好了 `pyinfra`：第一篇的记录是原版 0/5，第二篇另在 `pyinfra` 上跑过三个守卫变体，各一批 4/4、4/4 和 3/3。那些数字出自旧 runner，只作参考：这批两组都没跑守卫，守卫在当前 runner 上还行不行，这批数据说明不了。

给 harness 做这种评测是研究活：两组提示词要自己搭，批次要在自己的仓库和 oracle 上跑，哪道检查没过要自己核。如果你的目的是把改动发布出去、不是做评测，可以让 Orbi 跑交付循环：说需求，它起草 Issue、实现；独立会话评审，不达标的打回去修；CI 通过才合并。这篇只量了其中实现和评审一段。那个 5/15 是无 CI 基准里的读数，不是 Orbi Cloud 在真实仓库上的交付成功率。先订阅，首次 14 天内全额退款：[Orbi Cloud](/zh/cloud/?ref=blog-harness3)。

## 每组 15 个 run 说明不了什么

1. **没有 CI。** 如前所述，每个实例仓库的 Actions 都关着，两组评审 prompt 都把 PR 的 CI 检查当合并依据，所以这批分数是无 CI 条件下的读数（见重跑设置一节）。
2. **旧 runner 只作参考。** 第一篇、第二篇的数字跑在旧的 part-1 runner 上。这批的一比一对比，用的是九月版 prompt 在当前 runner 上的结果，也就是表里的九月列。
3. **格子小。** 每组 15 次，每题 1 到 3 次。一次 run 就能翻一格，格子排不出两版的先后。
4. **九月 prompt 跑在十二月系统上。** 九月版 prompt 不认识新的交接协议，评审轮次标记、PR 正文规则、贡献策略块它都不认识。测试规则也不同（见「九月到十二月改了什么」里的「本地跑的角色变了」）。没有 CI 时，两组的 CI 证据路径都缺失（见重跑设置）。这里量的是九月的 prompt 放进今天的系统，不是九月的整套系统对今天的整套系统。
5. **丢了两题。** `chainloop` 和 `fedify` 没有计分 run；结果只覆盖计划的 11 题里的 9 题。两题都是更早批次跑过的重跑：第一篇的记录里，原版 harness 在 `chainloop` 上 6 次过 5 次、在 `fedify` 上 4 次只过 1 次。现有数据判断不出把这两题补回来会让 5/15 往哪个方向动。

## 批次到哪里为止

起草那一步不在批次里，因为任务从已有 Issue 起步；CI 合并闸门也不在，因为实例仓库没有 CI。在你自己的仓库上，Orbi 的生产循环还包括起草那一步和 CI 合并闸门；这篇没量这两段。

先订阅——首次订阅 14 天内全额退款：打开 [Orbi Cloud](/zh/cloud/?ref=blog-harness3)，接上你想让它工作的仓库，说一句需求就行。

## 相关

继续阅读：[Claude Code 对比](/zh/compare/claude-code/)；产品页是 [Orbi Cloud](/zh/cloud/?ref=blog-harness3)。第一篇是[给 Orbi 找 harness：我们的评审漏掉了什么](/zh/blog/searching-for-orbis-harness/)，第二篇是[给 Orbi 找 harness（下）：回归防护值不值它的 token](/zh/blog/is-the-regression-guard-worth-its-tokens/)。Orbi 的架构见 [Orbi 跑 Pi](/zh/blog/orbi-on-pi-coding-agent/)。