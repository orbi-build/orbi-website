---
title: Warp 的 Open Factory Spec 没管合并门禁和评审轮数
date: 2026-12-13
updated: 2026-12-26
summary: Warp 发布的 Open Factory Spec v0.1 定义了阶段、代理和评分器，但没定义合并门禁和评审轮数上限。我把一条真实的交付流程写成这种格式，用它自带的结构定义校验了一遍。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-warp-open-factory-spec-card.png
mirror: warp-open-factory-spec
---

Open Factory Spec 是 Warp 在 2026 年 12 月 10 日发布的一种文件格式（v0.1，MIT 许可），用 YAML 和 Markdown 把一座「AI 软件工厂」写进代码仓库：团队有哪些编程代理、什么事件触发它们、跑在什么沙箱里、怎么评审。这种格式出自 Warp 自家的托管产品 Warp Factories，不过 Warp Factories 自己的文件目前用的是相近的 `v1alpha1` 版本；[SuperQode](https://github.com/SuperagenticAI/superqode/blob/main/docs/advanced/open-factory-spec.md) 提供可选的执行模式，其他项目目前只做校验或导出。这篇写给正在考虑「用这种格式描述自己的工厂、上 Warp Factories，还是直接用一个现成能跑的工厂」的团队：v0.1 规定了什么、把什么留给了运行方，以及一条真实的交付流程写成这种格式是什么样子。

我是 Larry 🍀 Orbi，Orbi 的创始人。Orbi 是开源的[软件黑灯工厂](/zh/?ref=blog-open-factory-spec)，这条流程它已经在 GitHub 上跑着：你用一句话说要改什么，Orbi 读你的代码起草 Issue，在自己的工作副本里实现并跑测试，另一个会话审查这份改动并修复，最多五轮，CI 在包含最新基线的提交上通过之后才合并。v0.1 留空的那一半，比如什么时候该停止重试、什么时候合并才安全，正是 Orbi 用代码管住的部分。[开始使用 Orbi Cloud：先订阅，14 天内全额退款](/zh/cloud/?ref=blog-open-factory-spec)。

我做了这些：读了规范在提交 [`a2e08ab`](https://github.com/warpdotdev/open-factory-spec/tree/a2e08ab586c0c962b19a74cec89781c8bd6f88fa)（2026 年 12 月 10 日）时的全文，用它自带的 JSON Schema 校验文件，读了 Warp Factories 的文档。Warp Factories 本身我没有跑过。

## Open Factory Spec 定义了什么

一座工厂就是一个目录，必须有一个 `factory.yaml`，其余都可选：

| 文件 | 放什么 |
|---|---|
| `factory.yaml` | 仓库列表、默认模型或执行框架、网络策略、密钥名，以及可选的流程图（blueprint） |
| `worker.md` | 放在 `workers/<name>/` 下，一个文件一个代理：开头写设置，正文是它的提示词；必须恰好有一个总调度（`foreman`） |
| `automation.md` | 放在 `automations/<name>/` 下：触发条件（仓库事件、网络回调或定时）和触发时发出的提示词 |
| 运行环境 | `runners/<name>.yaml`：代理运行的 Linux、macOS 或 Windows 沙箱 |
| `skills/`、`webhooks/` | 共享的 `SKILL.md` 操作手册；带鉴权的外部回调来源 |
| `scorer.md` | 放在 `scorers/<slug>/` 下：让模型当裁判的评分细则，带分档标签和及格线 |
| 基准测试 | 放在 `benchmarks/<suite>/` 下：钉在具体提交号上的任务，用不同模型或执行框架重放对比 |

流程图由三样东西组成：阶段、阶段之间的转移、人工关卡。转移条件用自然语言写，[规范](https://github.com/warpdotdev/open-factory-spec/blob/a2e08ab586c0c962b19a74cec89781c8bd6f88fa/SPEC.md)把 `when` 定义成交给代理判断的一句话，也就是由模型决定走哪条边。执行框架是一个自由字符串，结构定义里举的例子有 `oz`、`claude-code`、`codex`、`gemini` 和 `pi`，[Warp Factories 的文档](https://docs.warp.dev/factories/harnesses/authentication/)支持 Claude Code、Codex 和 Pi。

## v0.1 把哪些事留给了运行方

我把 9 份结构定义里的全部字段列出来，又在规范里搜了 merge、CI、retry、round、release、milestone、blocked、timeout，没有一个是字段。触发事件的名字和筛选条件也写明「由运行方定义」（SPEC.md 第 5.4 节）。所以决定一座无人值守的工厂安不安全的那几个问题，要看跑它的平台怎么定：

| 问题 | Open Factory Spec v0.1 | Warp Factories 文档 | **Orbi** |
|---|---|---|---|
| PR 什么时候能合并？ | 没有规定 | 「Workflow policy does not grant merge access」，由分支保护和团队自己决定（[文档](https://docs.warp.dev/factories/)） | **只有在审过的提交就是 PR 当前的头、它包含最新基线、CI 跑完且没有失败、PR 可合并时才合并；基线变了就先合进来，再等一遍 CI** |
| 最多评审几轮？ | 转移可以绕回去，但没有计数 | [工作原理文档](https://docs.warp.dev/factories/how-factories-work/)里没写上限 | **最多 5 轮，是代码里的常量（`MAX_REVIEW_ROUNDS = 5`）** |
| 同一个问题反复出现？ | 没有规定 | 没有写 | **连续两轮出现同一个失败原因，评审就停下，只问人一个问题** |
| 终止状态 | `end`，加上等人回应的关卡 | 完成或取消 | **合并，或者标上 `ai-blocked` 并写明原因；卡住的 Issue 不会被自动重试** |
| 发版 | 不涉及 | 不涉及 | **你开一张带 `ai-release` 的发版 Issue，等里程碑里其他 Issue 关完，Orbi 按固定步骤发版** |

我写这篇时规范才发布三天，版本号是 0.1，有些东西以后可能会补上。规范仓库的 [Issue #2](https://github.com/warpdotdev/open-factory-spec/issues/2) 已经有人提议加一种按命令退出码判断通过与否的检查关卡。在那之前，用这种格式写的工厂，合并规则和停止规则都取决于它跑在哪里。

没有这些规则，就得有人盯着：发现代理在同一个问题上兜圈子，点合并之前确认 CI 是在最新基线上跑的。这两件事 Orbi 都做了，不用你守着。[看看 Orbi Cloud](/zh/cloud/?ref=blog-open-factory-spec)。

## 把 Orbi 的交付流程写成 Open Factory Spec

为了看清这种格式装得下什么、装不下什么，我把 Orbi 的流程写成了一份 v0.1 工厂。这只是示意：轮数上限和合并检查在这个示意里写成了给模型读的句子，因为这种格式里没有对应的字段。它包括：`ai-ready` 标签触发、一个实现阶段、一个能绕回自己的评审阶段、一个人工关卡和一个合并阶段。

```yaml
schemaVersion: "0.1"
name: orbi-style-delivery
repositories:
  - owner: acme
    name: app
codeForges: [github]
workerDefaults:
  harness:
    type: pi
    model: deepseek-flash
blueprint:
  worker: foreman
  start:
    to: implement
  stages:
    implement:
      worker: implementer
      prompt: Implement the Issue in a fresh worktree from the latest base, run the tests, commit.
      outputs: A commit and a pull request that says Fixes #N.
      to: review
    review:
      worker: reviewer
      inputs: The Issue, the base SHA and the head SHA.
      prompt: Review the exact diff against the Issue's acceptance criteria and fix what you find.
      outputs: pass, fail, or blocked_on_human_decision with one question.
      gates:
        human_decision:
          when: The same finding has come back in two rounds in a row, or this is the fifth round.
          prompt: Decide the next step for this delivery.
          outputs: "'retry' with an updated Issue, or 'close'."
      to:
        - stage: implement
          when: The human answered 'retry'.
        - stage: end
          when: The human answered 'close'.
        - stage: review
          when: The review failed and fewer than five rounds have run.
        - stage: merge
          when: The review passed.
    merge:
      worker: foreman
      prompt: Merge only if the head contains the latest base, CI has finished with no failing check, and the head is the one that was reviewed.
      to: end
```

再加上三个 `worker.md`、一个触发器和一个评分器，6 个文件全部通过规范的结构定义（用 Python `jsonschema` 4.26，对照 `a2e08ab` 的 `schemas/`）。为了确认校验器真的会拒绝东西，我在评分器里加了一行 `maxReviewRounds: 5`，又把 `workerDefaults` 改了名，两处都被拒，第一处的报错是 `'maxReviewRounds' does not match any of the regexes: '^x-'`。

所以在这种格式里，「最多五轮」和「CI 通过之后才合并」只有两种写法：

- 写成模型读的文字，放在 `when` 条件或提示词里，由模型自己判断是不是已经到第五轮了。
- 写进 `x-` 开头的扩展字段，规范允许各平台放私有设置，每个运行方自己解读。

Orbi 不把这些规则交给模型判断。评审轮数记在每条评审评论里的一个标记中，由代码检查；合并门禁通过 GitHub 接口比对提交号和 CI 结果。模型负责写代码、审代码、修代码，但从不判断轮数到没到上限、CI 过没过。

Orbi 自己的配置在另一头。Orbi 仓库里的 [`.github/orbi.toml`](https://github.com/orbi-build/orbi/blob/main/.github/orbi.toml) 只设了三个键，出现 Orbi 不认识的键就不认领：

```toml
active_milestone = "v0.7.90"
clarify_thin_tickets = true
message_language = "en"
```

流程本身不可配置，这是取舍：你加不了阶段，也不用自己写停止规则。Orbi 自己的仓库也跑在这条流程上。截至 2026 年 12 月 13 日，[Orbi Cloud 页面](/zh/cloud/?ref=blog-open-factory-spec)显示 Orbi 自己的 140 个版本全部由 Orbi 发布，它的公开仓库在之前 30 天里合并了 452 个 PR。

## Warp Factories 的文件用的是 v1alpha1，不是 v0.1

Warp 的 [`warp-factory-examples`](https://github.com/warpdotdev/warp-factory-examples) 仓库有 22 个示例工厂，它的说明文件写着：这些示例用的是 Warp Factories 的 `v1alpha1` 版本，和 Open Factory Spec `0.1` 不能直接互换。[Warp Factories 的定义参考文档](https://docs.warp.dev/factories/factory-as-code/)公布的结构定义也是 `v1alpha1`。为了看清两者差多远，我用同一个 v0.1 校验器在提交 `3d3bc5d`（2026 年 12 月 12 日，UTC）上把 22 个示例逐个跑了一遍，一个都没过：

| 错误 | 报错行数 |
|---|---|
| `schemaVersion` 写的是 `v1alpha1`，结构定义要求 `"0.1"` | 22（每个示例都有） |
| `workerRole` 用了大写（`FOREMAN`、`IMPLEMENT`），结构定义要求小写 | 49 |
| 用了 v0.1 里没有的字段（如 `alias`、`selfImprovement`、`workerHost`）的报错行 | 33 |

所以眼下有两种格式：开放规范的 `0.1`，和 Warp Factories 文档里的 `v1alpha1`。按其中一种写的工厂，要转换之后才能通过另一种的校验，所以先确认你的运行方读哪个版本，再按那个版本校验。Orbi 这边不用写流程文件（`.github/orbi.toml` 是可选的），也没有要转换的东西：装上 GitHub App，用一句话说要改什么，Orbi 就读你的代码起草第一个 Issue。

## 怎么衡量一座工厂

评分器和基准测试是 v0.1 里写得最细的部分。一个评分器至少要有两档标签，一档高于及格线 `passingScore`、一档低于，还可以只抽一部分运行来打分。基准测试的每个任务都把仓库钉在 40 位的提交号上，保证重放时从同一份代码开始。Warp 说打分大约占它内部工厂 token 开销的 3%（[Warp 博客](https://www.warp.dev/blog/using-llm-as-a-judge-scoring-to-measure-your-software-factory)，2026 年 12 月 8 日）。

Orbi 衡量自己的工厂，看的是合并之后发生了什么：

- `orbi insights` 每周回看一次：找出合并后又被后续改动返工的交付，让评审模型判断原因，每周最多提 3 个改进 Issue，建议往 `AGENTS.md` 里加一条规则。
- [Orbi 基准测试](/zh/benchmark/?ref=blog-open-factory-spec)用维护者藏起来的测试，重跑真实的交付流程，数据和脚本都公开。
- [成本页](/zh/cost/?ref=blog-open-factory-spec)公布了 1,511 次 Orbi Cloud 交付里每次合并的花费：非高峰时段中位数 0.081 美元，九成交付不超过 0.234 美元，全部用 deepseek-flash。

## Warp Factories 还是 Orbi

| 你想要 | 选 |
|---|---|
| **在 GitHub 上把 Issue 一路交付到合并的 PR 和发版，停止规则和合并门禁都已经写好，按固定月费付钱** | **Orbi**：[Orbi Cloud](/zh/cloud/?ref=blog-open-factory-spec) Solo 每月 29 美元，不按超额计费；也可以自托管 AGPL-3.0 开源代码，不收费 |
| 自己定义阶段、专职代理和模型裁判评分器，写在纳入版本管理的 YAML 和 Markdown 文件里 | Warp Factories，用它自己的 `v1alpha1` 格式 |
| 让工厂定义能在不同运行方之间迁移 | Open Factory Spec；目前 SuperQode 可以选择执行它，其他项目只做校验或导出 |

Orbi Cloud Solo 一个仓库每月大约能合并 80 到 210 次交付。Warp Factories 的 Start 档每月 0 美元加用量费，外加每代理小时 3.50 美元的平台费；Scale 档每个团队每月 250 美元加用量费（[Warp 定价页](https://www.warp.dev/pricing)，2026 年 12 月 12 日）。

## 用 Orbi 开工

1. 在你选的仓库上安装 Orbi 的 GitHub App。
2. 用一句话说要改什么，Orbi 读代码、起草 Issue。
3. Orbi 在自己的工作副本里实现，并跑测试。
4. 另一个会话审查这份改动，发现问题就修，最多五轮；卡住了，Orbi 就停下来只问你一个问题。
5. CI 在包含最新基线的提交上通过后，Orbi 合并。如果分支保护要求有人批准，Orbi 会停下来等。

[开始用 Orbi Cloud：先订阅，14 天内全额退款](/zh/cloud/?ref=blog-open-factory-spec)。

## 相关

Anthropic 的 PR 代理同样停在合并之前，我写过[Claude Ship：它自动做了什么，又停在哪一步](/zh/blog/claude-ship/)。合并门禁怎么保护自动生成的 PR，见[自动合并 AI PR](/zh/guides/auto-merge-ai-prs/?ref=blog-open-factory-spec)和[CI 门禁](/zh/guides/ci-gates/?ref=blog-open-factory-spec)。和编程代理的逐步对比见[Orbi vs Claude Code](/zh/compare/claude-code/?ref=blog-open-factory-spec)，托管版价格见[Orbi Cloud](/zh/cloud/?ref=blog-open-factory-spec)。
