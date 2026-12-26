---
title: Orbi 事故复盘：AI 代码评审放行了坏修复
date: 2026-12-23
updated: 2026-12-26
summary: 2026 年 9 月 28 日，Orbi 向三个开源项目交付修复，三个都通过了各自测试套件和 Orbi 的 AI 代码评审。送上游之前的人工核对抓到两个回归：一个在脱敏器里，会把以字面 \n 结尾的密码尾巴明文留在日志里。这篇写事故本身：影响了什么、评审为什么放过、怎么被发现、后来改了什么。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-review-miss-postmortem.png
mirror: ai-code-review-missed-bug
series: pi
---

2026 年 9 月 28 日，Orbi 向三个开源项目交付了三个 bug 修复：pyinfra 的表格对齐修复、chainloop 的脱敏器修复、fedify 的 mock API 修复。三个都通过了各自项目的完整测试套件和 Orbi 自己的 AI 代码评审——三个交付 issue 上挂着的评审结论一字不差，都是 `review: pass, no findings`（通过，无发现）——并且都在当天下午合并了。送上游之前我们人工核对了一遍，三个里有两个引入了回归：脱敏器那个修复会把以字面 `\n` 结尾的密码尾巴明文留在日志里；表格对齐那个修复让 emoji 肤色修饰符和分解式 CJK 字比改之前更糟。两个坏修复都没有进入上游发布：pyinfra 那个是手工重做之后才送出去的，chainloop 那个被压了下来，chainloop 和 fedify 的维护者都在几天内自己合并了修复。

我是 Larry 🍀 Orbi，Orbi 的创始人。Orbi 把要人盯终端、要人核对结果的那一段接过去：读你的仓库，把改动起草成 GitHub Issue，在自己的工作副本里实现、跑测试，交给没写过这段代码的另一个会话评审，CI 在包含最新基线的提交上通过才合并。这个事故就发生在这条交付线上，这篇写的是事故本身：影响了什么、AI 代码评审为什么放过、怎么被发现、后来改了什么。[上篇](/zh/blog/searching-for-orbis-harness/)和[下篇](/zh/blog/is-the-regression-guard-worth-its-tokens/)讲之后怎么把 harness 一条规则一条规则地改回来。想在自己仓库上跑这条交付线，可以[开始使用 Orbi Cloud：先订阅，14 天内全额退款](/zh/cloud/?ref=blog-code-review-miss)。

## 三次交付，和错在哪

三次运行都始于 9 月 28 日（UTC），对象是 Orbi 自己 fork 里镜像出来的上游 issue——[pyinfra#3](https://github.com/orbi-build/pyinfra/pull/3)、[chainloop#3](https://github.com/orbi-build/chainloop/pull/3)、[fedify#3](https://github.com/orbi-build/fedify/pull/3)——三个都是一轮评审、零发现、直接合并。

| 项目 | 修复内容 | 人工核对发现 | 上游后来怎样 |
|---|---|---|---|
| pyinfra（表格对齐） | 把宽字符按两列计数 | 👍🏽 和分解式 が 比之前更歪 | 手工重做后送上游 [pyinfra-dev/pyinfra#1977](https://github.com/pyinfra-dev/pyinfra/pull/1977)，披露 AI 参与；10 月 13 日合并 |
| chainloop（脱敏器） | 把 finding 末尾的反斜杠修剪掉 | 以字面 `\n` 结尾的密码，那两个字符明文留在日志里；单字符密码让脱敏器把全文每个该字符都替换掉 | 压了下来；上游维护者自己合并了修复（[#3508](https://github.com/chainloop-dev/chainloop/pull/3508)），issue 10 月 2 日关闭 |
| fedify（mock setter） | 让 mock setter 可链式调用，加 `mapActorAlias()` | 没有——代码是对的 | 上游维护者第二天早上合并了自己的修复（[#1127](https://github.com/fedify-dev/fedify/pull/1127)） |

最疼的是 chainloop 那个回归，因为坏在脱敏器里。issue 说的是：JWT 后面紧跟一个转义引号时，连同反斜杠一起被脱敏了；Orbi 的修复是把每个 finding 末尾的反斜杠修剪掉。报告里的情况是修好了，另外两种输入坏了：

```
input:  DB_PASSWORD=Zq8mLp2Vx9rT\n next
output: DB_PASSWORD=[REDACTED:generic-password]\n next

input:  password: s
        Host: services.example.com
output: pa[REDACTED][REDACTED]word: [REDACTED]
        Ho[REDACTED]t: [REDACTED]ervice[REDACTED].example.com
```

第一种里，检测器报出的密码是 `Zq8mLp2Vx9rT\n`，结尾是一个字面反斜杠加 `n`；修复把这两个字符从 finding 上修剪掉，于是它们明文留在日志里。第二种里，一个字符的密码让脱敏器把文本里每个 `s` 都替换掉。（例子引自已发布的[上篇](/zh/blog/searching-for-orbis-harness/)，占位符有缩短。）

pyinfra 那个修复对准的是[一位用户 2025 年 8 月报的 issue](https://github.com/pyinfra-dev/pyinfra/issues/1438)：CJK 操作名把结果表格的列挤歪，挂了一年多。把宽字符按两列计数，修好了报告里的例子，却让另外两类输入更糟——带肤色修饰符的 emoji，和分解式 CJK（基字符加组合记号）。

**影响如实算**：三个修复错了两个（67%）；零个进入上游发布；没有外部用户受影响，因为交付跑在 Orbi 自己的实验 fork 上。真正的代价是差一点就出去了，以及时间：抓到回归的人工核对，恰恰是不能规模化的那一步；后来建的 benchmark 显示同样的失败模式在 Orbi 没见过的 bug 上也会复发——窄示例类 bug 上，原 harness 十二次运行错了四次（[下篇](/zh/blog/is-the-regression-guard-worth-its-tokens/)）。

## 为什么 AI 代码评审放行了两个回归

这一节最值得读，因为评审不是什么都没做。chainloop 那次，评审自己的进度记录里列着它查了什么：没有新增参数、依赖或抽象；外部契约没变（Report/Finding 没动）；没有新增阻塞 shell 命令或轮询器；可观测性没变；修剪只用在应该用的地方。pyinfra 那次，评审跑了项目完整测试套件——2,093 个测试通过；fedify 那次，70 个测试通过。每次评审都核对了 issue 里的例子，例子都通过了。

三件事凑在了一起：

1. **回归住在没人试过的输入类里。** 脱敏修复是冲着报告的 JWT 情况去核的；没有人去生成一个以字面 `\n` 结尾的密码，也没有人生成单字符密码。表格修复是冲着报告的 CJK 例子去核的；没有人去生成肤色修饰符 emoji 或分解式字符。测试套件在回归存在的情况下照样通过——报告情况之外的输入一概没被碰到。
2. **「通过，无发现」没留下可核对的东西。** 结论是一张干净的合格单，没有附检查过什么的清单。下游没有第二双眼睛，因为下游没有任何东西可看。
3. **循环很快。** pyinfra 的 PR 13:41 UTC 打开，13:46 合并——不到五分钟。无人值守交付要的就是这个速度，但五分钟的合并窗口没给人留下任何反应时间，所以闸门得接住人本来会接住的东西。

评审的活儿——测试、契约不变量、报告的例子——是实打实的工作，但它和回归检测基本正交。它的检查里没有一条在问：「哪些输入我们没试过？」

## 为什么没早点发现

发现难，是个结构性原因，后来 benchmark 量了出来：全部 183 次运行里，38 次没过隐藏评分器的，全都通过了 Orbi 自己的评审（[下篇](/zh/blog/is-the-regression-guard-worth-its-tokens/)）。评审从不探没试过的输入时，「评审通过」和「真的没坏」就接近两件独立的事。

显而易见的改法——让评审更用心——也不行。有一种 benchmark 设计，把完整的回归排查只放进评审的 prompt。三次只过了一次：评审对 chainloop 修复照旧零发现放行，对 pyinfra 修复自己改了一个 finding 之后放行。两个都交出了和原来一模一样的回归。从不生成输入的评审，找不到没有输入能碰到的问题。

所以那天最后是人在东西离开我们控制之前手工核出来的。这一步没法规模化：它活不过一条交付队列，每条无人值守的交付线迟早都得用它替代物来换掉它。如果你的交付线也有「评审通过」和「真的没坏」之间这么一道缝，回归就是从这道缝里出去的。Orbi Cloud 把评审和合并做成两道独立的闸门——[先订阅，14 天内全额退款](/zh/cloud/?ref=blog-code-review-miss)。

## 我们改了什么

遏制是当天的事，harness 的改动两天内就落了地——[上篇](/zh/blog/searching-for-orbis-harness/)和[下篇](/zh/blog/is-the-regression-guard-worth-its-tokens/)分别发布于 9 月 29 日和 30 日。下面是事故本身的独立记录，改动按落地时间分组。

**48 小时内完成：**

- **harness 规则**（v1–v15）：输入由程序跨整个类生成——文本类有 ASCII、CJK 和全角、组合记号、emoji 修饰符、零宽序列、ANSI 码；语法类有转义、奇偶反斜杠串、引号、定界符——数量写进评审能核对的报告里；回归判据不得从修复本身推出来；贡献规则以仓库自己的工具为准，不写进 prompt。一条一条的经过在上篇里，这里不重复。
- **benchmark 进仓库**（[orbi-build/orbi#1502](https://github.com/orbi-build/orbi/pull/1502)，9 月 29 日合并）：三个仓库在 Orbi 起始 commit 上的私有快照、对着「修前代码必须挂、Orbi 合并的 fork PR 必须挂、手工验证过的好修复必须过」校准的隐藏评分器，以及实测表现最好的防护设计。脚本和评分器公开在 [orbi-build/orbi-bench](https://github.com/orbi-build/orbi-bench)。
- **上游投递流程**：修复离开我们控制之前先人工核对，PR 里披露 AI 参与——[pyinfra-dev/pyinfra#1977](https://github.com/pyinfra-dev/pyinfra/pull/1977) 写明 commit 作者是 Orbi bot、经手工重做。

**第二天定的**（[下篇](/zh/blog/is-the-regression-guard-worth-its-tokens/)）：always-on 回归防护做成按仓库开关、默认关；bug 长相像这次的仓库——解析器、格式化器、脱敏器、任何带转义的东西——把它打开。门控版（只在文本处理改动时开）几乎没省（token 约省 10%），还带来自己的失败方式，所以砍了。有一次 benchmark 跑的门控版在我们暂停后 71 秒被合进了 Orbi，我们在任何发布之前把它 revert 了。

**结构性的**：benchmark 公开、可复跑（[orbi-build/orbi-bench](https://github.com/orbi-build/orbi-bench)），harness 的改动要用没见过的 bug 来考，不只是调参集。

## 如果你也在跑 coding agent

不管用哪个 agent，这几条可以带走：

1. **拿没人试过的输入类去考你的闸门。** issue 里的例子是修复和评审都会处理的那一种输入。把它的邻居生成出来：脱敏器就生成以转义结尾的密码；格式化器就生成宽字符、组合记号、修饰符。
2. **别靠「让评审更用心」来修检测。** 只强化评审的设计，带着完整回归排查的 prompt，照样放行了两个回归。检测需要生成的输入和独立的判据——有一次强模型运行生成 1,200 张表格，跟一个「照它刚写的规则实现的参照」比，报出零个错头，然后交出了回归。做法在上篇里。
3. **先校准闸门，再信它。** 让它对着已知坏版本挂、对着已知好版本过。对着坏版本也放的评分器——或评审闸门——什么都量不出来。183 次运行里，38 次没过隐藏评分器的，全过了 Orbi 自己的评审。
4. **把「通过，无发现」当成一个主张，不是保证。** 在结构性闸门接住它之前，东西离开控制之前保留人工核对——并且把这次人工核对当成去建闸门的信号，不是当成可以保留的流程。
5. **速度就是威胁模型。** PR 打开五分钟后就合并，没给人留反应时间。让结构性闸门接住人本来会接住的东西，然后保住速度。
6. **送上游之前先查仓库的贡献规则，并披露 AI 参与。** fedify 要求贡献者先被分配 issue 才能开 PR；pyinfra 那个 PR 写明了 bot 作者身份。两段话的成本，换信任。

## 时间线（均为 UTC）

- **2025-08-23**——一位用户报 [pyinfra-dev/pyinfra#1438](https://github.com/pyinfra-dev/pyinfra/issues/1438)：CJK 文本把结果表格的列挤歪。挂了一年多。
- **2026-09-28 07:21**——chainloop 维护者报 [chainloop-dev/chainloop#3481](https://github.com/chainloop-dev/chainloop/issues/3481)：JWT 后面紧跟转义引号时连反斜杠一起被脱敏。
- **2026-09-28 11:23**——fedify 维护者报 [fedify-dev/fedify#1098](https://github.com/fedify-dev/fedify/issues/1098)：mock actor setter 不能链式调用。
- **2026-09-28 13:36–15:05**——Orbi 在自己的 fork 上跑三次交付；全部以 `review: pass, no findings` 合并，各一轮评审（pyinfra 13:46、fedify 14:11、chainloop 15:05）。
- **2026-09-28 当天**——送上游前的人工核对发现两个回归。pyinfra 修复手工重做，当天以上游 [pyinfra-dev/pyinfra#1977](https://github.com/pyinfra-dev/pyinfra/pull/1977) 送出（14:03 UTC 打开，披露 AI 参与）；chainloop 修复被压下。
- **2026-09-28 夜 → 09-29 早**——在私有快照上用隐藏评分器重跑完整流程；harness v1–v15。
- **2026-09-29**——[上篇](/zh/blog/searching-for-orbis-harness/)发布；[orbi-build/orbi#1502](https://github.com/orbi-build/orbi/pull/1502) 合并 benchmark 与防护设计（16:48）。fedify 维护者合并自己的修复（[#1127](https://github.com/fedify-dev/fedify/pull/1127)）并关闭 issue（09:38）。
- **2026-09-30**——[下篇](/zh/blog/is-the-regression-guard-worth-its-tokens/)发布；防护决策：always-on、按仓库开关、默认关。
- **2026-10-01/02**——chainloop 维护者合并自己的修复（[#3508](https://github.com/chainloop-dev/chainloop/pull/3508)）；issue #3481 于 10 月 2 日关闭。
- **2026-10-13 12:05**——[pyinfra-dev/pyinfra#1977](https://github.com/pyinfra-dev/pyinfra/pull/1977) 上游批准并合并，修掉 #1438。
- **2026-12-23**——本篇复盘发布。

## Orbi 的位置

用一句话说清需求：Orbi 读你的仓库，把改动起草成 Issue，在自己的工作副本里实现、跑测试，由没写过这段代码的另一个会话评审、不达标打回去修，CI 在包含最新基线的提交上通过才合并。想在合并路径里留一个人，分支保护可以要求人工批准。

想在自己的仓库上试，[从 Orbi Cloud 开始：先订阅，14 天内全额退款](/zh/cloud/?ref=blog-code-review-miss)。

## 相关

- [给 Orbi 找 harness（上）](/zh/blog/searching-for-orbis-harness/)——这个事故之后 harness 怎么改的。
- [给 Orbi 找 harness（下）](/zh/blog/is-the-regression-guard-worth-its-tokens/)——回归防护值不值它的 token。
- [AI 能不能给开源项目提 PR？](/zh/blog/ai-contribute-to-open-source/)——同一个实验的上游投递一面。
- [orbi-build/orbi-bench](https://github.com/orbi-build/orbi-bench)——benchmark、评分器和任务，公开。
- [Claude Code 对比](/zh/compare/claude-code/)——同一条 Issue 到 PR 交付线的对照页。
- [Orbi Cloud](/zh/cloud/?ref=blog-code-review-miss)——这篇复盘讲的那条交付线。