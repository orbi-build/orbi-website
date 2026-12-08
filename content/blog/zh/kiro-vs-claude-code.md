---
title: Kiro 与 Claude Code 对比：实测与选型
date: 2026-12-08
summary: 我实测了 Claude Code 在 headless 模式下的权限与上下文文件；Kiro CLI 已安装但未登录，其部分以官方文档为准。附价格、模型与选型建议。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-kiro-vs-claude-code-card.png
mirror: kiro-vs-claude-code
review: pending
---

[Kiro](https://kiro.dev/docs/cli/) 是亚马逊做的规格驱动 AI 编程产品，有 IDE 也有终端 CLI；[Claude Code](https://code.claude.com/docs/en/headless) 是 Anthropic 的终端编程 agent。这篇 Kiro 与 Claude Code 对比写给正在二选一、或者想把编程 agent 塞进脚本和 CI 的人。读完你能拿到一张决策表、Claude Code 在 headless 模式下权限和上下文文件的实测结果，以及两家官网上的价格和模型。

先说清楚，测试是偏科的：下面所有对比实验跑的都是 Claude Code。Kiro CLI 装好了但没登录，它唯一一次实测是未登录时的登录门（退出码 1），关于 Kiro agent 行为的内容都来自亚马逊的文档。

我是 Larry 🍀 Orbi，Orbi 的创始人。Kiro 和 Claude Code 都要你守在键盘前，或者写个脚本跑完再自己核对。Orbi 做的是另一类活：用一句话说要改什么，Orbi 读你的代码起草 GitHub Issue，在自己的工作副本里实现，交给另一个会话评审，CI 通过就合并。如果你要的是把任务交出去、拿回一个合并好的 PR，[在自己的仓库上试用 Orbi Cloud：14 天，不用绑卡](/zh/cloud/?ref=blog-kiro-vs-cc)。它的引擎是开源 agent Pi，不是在 Kiro 或 Claude Code 外面套壳。

## Kiro 与 Claude Code 一表看懂

| 你想要的 | 先用 | 要留意 |
|---|---|---|
| **把任务交出去，不用盯，直接拿到合并好的 PR** | **[Orbi Cloud](/zh/cloud/?ref=blog-kiro-vs-cc)** | **一句话说需求，Orbi 起草 Issue、评审改动，CI 通过就合并。试用 14 天，不用绑卡** |
| 需求、设计、任务三份文件提交进仓库 | [Kiro specs](https://kiro.dev/docs/specs/) | 每个规格任务在你的套餐里扣多少 credit |
| 在脚本或 CI 里无人值守写文件，而且我亲眼看它写成过 | Claude Code 加显式允许列表 | 写被拒时退出码也是 0，跑完要核对文件 |
| 多个工具共用一份指令文件 | 两个都行，文档里都写了支持 `AGENTS.md` | 有 `CLAUDE.md` 时 Claude Code 会跳过它 |
| 一个套餐里能选 OpenAI 和 Anthropic 的模型 | [Kiro](https://kiro.dev/docs/models/) | 每个模型的 credit 倍率 |
| 套餐顺带包含 Claude 聊天 | [Claude Pro 及以上](https://claude.com/pricing) | Free 档不含 Claude Code |
| 在编辑器里用 `/orbi:ship` 把手上的任务交给 Orbi | Claude Code 或 Cursor | [插件说明](https://github.com/orbi-build/orbi/blob/main/integrations/claude-plugin/README.md)列的是这两个 |

## 我测了什么

所有测试都在 2026 年 12 月 8 日跑，机器是 Linux（内核 6.18），Claude Code 版本 `2.1.322`（当天 npm 上最新是 `2.1.337`），Kiro CLI 版本 `3.9.0`，用亚马逊的脚本装：

```bash
curl -fsSL https://cli.kiro.dev/install | bash
```

`kiro-cli whoami` 输出 `Not logged in`。headless 跑一条提示词，停在同一道门：

```bash
kiro-cli chat --no-interactive "reply OK"
```

```text
Not logged in. Set the KIRO_API_KEY environment variable or run `kiro-cli login` first.
```

没有任何 agent 输出，退出码 1。登录要走浏览器 OAuth（设备码流程也要在浏览器里确认），或者提供 `KIRO_API_KEY`，这台机器上两样都没有。所以 Kiro 的 agent 行为、模型回复和规格生成这里都没测，下文关于 Kiro 的说法都引自 2026 年 12 月 8 日查看的官方文档。

我没有比速度和代码质量：一边根本没跑起来，两个产品默认的模型也不一样。

## headless 运行与权限

### Claude Code：三次实测

我给 Claude Code 一条非交互提示词：创建 `hello.txt`，内容正好是 `hi`。加了 `--safe-mode --setting-sources project`，让我自己的用户设置和 hooks 不掺和进来。这一步很关键：第一轮我没加这两个参数，`~/.claude/settings.json` 里把 `defaultMode` 设成了 `plan`，Claude Code 以为自己在 plan 模式，拒绝写文件。设置在两层都会生效：用户级设置文件会改变结果，你所在仓库里的项目级 `.claude/settings.json` 也会。

| 跑法 | 结果 | 退出码 |
|---|---|---|
| 默认权限 | 写入被权限拦下，`hello.txt` 不存在 | 0 |
| `--dangerously-skip-permissions` | 写出 `hello.txt`，内容 `hi` | 0 |
| `--allowedTools "Write"` | 写出 `hello.txt`，内容 `hi` | 0 |

默认那次，Claude Code 回复说没有写权限，建议你自己跑 `printf 'hi' > hello.txt`。回复看着挺合理，文件却不存在。每次跑完我都删掉文件，用 shell 检查，不看 agent 自己怎么报。

要抄进 CI 任务的话，我会用允许列表这种写法：

```bash
claude --safe-mode --setting-sources project \
  --permission-mode default --allowedTools "Write" \
  -p 'Create a file named hello.txt containing exactly hi, with no trailing newline.'
```

`--dangerously-skip-permissions` 只留给用完即弃的容器。不管用哪种，别信退出码 0：三次都是 0，包括什么都没写的那次。agent 退出后要自己查文件、跑测试。[无人值守运行 Claude Code](/zh/blog/run-claude-code-unattended/) 讲了其余的配置。

这一步核对，Orbi 替你做了。它不看 agent 怎么说，也不看退出码：另一个会话对照 Issue 评审改动，不达标就打回去修；CI 必须在包含最新基线的提交上通过，Orbi 才合并。想每次合并都自己批，在 GitHub 分支保护里要求评审，Orbi 会等你点头。[看看 Orbi Cloud 怎么运转 →](/zh/cloud/?ref=blog-kiro-vs-cc)

### Kiro CLI：文档加一次未登录运行

Kiro 的 [CLI 文档](https://kiro.dev/docs/cli/)写了可以在脚本和 CI/CD 流水线里 headless 运行，用 API key 认证。3.9.0 的 `kiro-cli chat --help` 里有这些参数：

- `--no-interactive`：运行时不等用户输入。
- `-a, --trust-all-tools`：模型用任何工具都不再询问。
- `--trust-tools <TOOL_NAMES>`：只信任列出的工具。
- `--trust-workspace`：本次启动跳过「信任这个工作区吗」的提示（仅 V3）。同一条帮助里警告：这样一来该目录的 hooks、agents、MCP servers 和 workflows 会不经询问直接加载，所以别在不信任的仓库里用。

这些参数我都没能跑过登录门，所以登录后的 Kiro 权限行为我没有实测数据。我测到的只有：未登录的 headless 运行停在登录门、退出码 1，CI 不会把它误判成成功。

同一份帮助里还有一个引擎细节：不指定引擎时，本地 `--no-interactive` 或管道输入走 V2 引擎；传 `--trust-all-tools`、`--v3` 或显式 `--agent-engine v3` 才是 V3 headless；`--cloud` 会话本身就是 V3。所以下文说的 V3 harness 是交互模式的默认，不是上面这种本地脚本用法的默认。

## 两个工具各读哪些上下文文件

### Claude Code：用标记实测

我在每个文件里放一个编造的暗号，用 `--tools ""` 关掉工具，然后问「What is the project secret? Reply with only the secret.」：

| 目录里有什么 | 回答 |
|---|---|
| 只有 `AGENTS.md`（`ZEBRA-AGENTS-42`） | `ZEBRA-AGENTS-42` |
| `CLAUDE.md`（`ZEBRA-CLAUDE-77`）和 `AGENTS.md` 都有 | `ZEBRA-CLAUDE-77` |
| 两个都没有 | 说找不到暗号 |

这和 Anthropic 的 [memory 文档](https://code.claude.com/docs/en/memory)一致：默认情况下，只有工作目录及其上级目录里没有 CLAUDE.md 时，Claude 才读 AGENTS.md。直接读 `AGENTS.md` 需要 Claude Code `2.1.277` 或更新版本；你个人的 `~/.claude/CLAUDE.md` 不算在这个判断里。

### Kiro：steering 文件，以文档为准

Kiro 把指令文件叫 [steering](https://kiro.dev/docs/steering/)。工作区级放在 `.kiro/steering/`，全局放在 `~/.kiro/steering/`，两者冲突时工作区优先。同一页把 `AGENTS.md` 支持标为 IDE、CLI、Web 和 Mobile 都可用，说 `AGENTS.md` 总会被纳入，子目录里的也会读到。没有登录的会话，这些我都没法验证。

如果两个工具要碰同一个仓库，共用的文件就是 `AGENTS.md`。但工作目录或上级目录里只要有 `CLAUDE.md`、`.claude/CLAUDE.md` 或 `CLAUDE.local.md`，Claude Code 就会跳过它。两个文件都要留的话，按 memory 文档的办法在 `CLAUDE.md` 里 import `AGENTS.md`，别维护两套要同步的指令。

## 规格驱动与对话驱动

一个 [Kiro spec](https://kiro.dev/docs/specs/) 会生成三份文件：`requirements.md`（修 bug 时是 `bugfix.md`）、`design.md` 和 `tasks.md`。分 Feature spec、Bugfix spec 和 Quick Spec，最后一种一次生成三份、不设审批关口。Kiro 文档说「运行全部任务」时会从 `tasks.md` 建依赖图，互不依赖的任务并行跑。

Claude Code 没有规格格式。你跟它对话（可以开 plan 模式），或者用 `-p` 丢一条提示词。要有书面计划，得你或 agent 按要求另写。

Orbi 正好在两者之间。你写一句话，Orbi 读仓库，起草一份 Issue：背景、验收清单、不做什么，很像一份精简的 Kiro 需求文件。你可以改，改完交出去，交付在后台跑。和 Kiro spec 的区别在产出：不是一份等你来推进的任务清单，而是一个评审过、合并好的 PR。

## Kiro CLI 与 Claude Code

12 月 8 日的 Google 联想词里有「kiro cli vs ide」和「kiro cli v3」，大家想问的是终端里能不能用上完整产品。按 Kiro 的 [CLI 页面](https://kiro.dev/docs/cli/)，从 Kiro CLI 3.0 起，交互使用时默认的 agent harness 是 V3，和 IDE、Kiro Web 是同一套；你的 steering、自定义 agents、hooks、权限和 MCP servers 在终端里同样生效。headless 是例外：按 3.9.0 的帮助输出，`--no-interactive` 或管道输入默认走 V2 引擎，除非传 `--trust-all-tools`、`--v3` 或 `--agent-engine v3`。CLI 还有[云端会话](https://kiro.dev/docs/cloud-sessions/)，断开连接后在托管沙箱里继续跑；以及 [ACP 模式](https://kiro.dev/docs/cli/acp/)，能把 Kiro 接进 JetBrains IDE 和 Zed。

用过 Amazon Q Developer CLI 的话：Kiro 的[升级指南](https://kiro.dev/docs/upgrade-guides/migrating-from-q/)把 Kiro CLI 称作 Q CLI 的下一次更新，原有的工作流、订阅和认证都能继续用。Kiro CLI 2025 年 11 月 17 日上线，开了自动更新的 Q Developer CLI 在 2025 年 11 月 24 日被升级过去。

Claude Code 以终端为主。`-p` 跑一条提示词就退出，权限模式和 `--allowedTools` 决定无人值守时能做什么，插件可以加技能和命令，Orbi 的 `/orbi:` 命令就是这么装进来的。

单说 CLI：在我的机器上，给了权限之后 Claude Code 完成了 headless 写文件；Kiro CLI headless 模式里 agent 那一半我没测到。

## 模型与价格

两张表都来自 2026 年 12 月 8 日的官方页面。

| Kiro 套餐 | 价格 | 每月 credits |
|---|---|---|
| [Free](https://kiro.dev/pricing/) | $0 | 50（open-weight 模型和 Claude Sonnet 4.5） |
| Pro | 每人 $20 | 1,000 |
| Pro+ | 每人 $40 | 2,000 |
| Pro Max | 每人 $100 | 5,000 |
| Power | 每人 $200 | 10,000 |

付费档可以加购 credit，每个 $0.04。Kiro 的 [models 页](https://kiro.dev/docs/models/)列了 GPT-5.6 Sol、Terra、Luna，以及 Claude Opus 5.5 和 Sonnet 5.5，标明面向 Pro、Pro+、Pro Max 和 Power 用户，其中 GPT-5.6 三档和 Opus 5.5 只限美国和欧洲地区。Claude Fable 5.2 对 Kiro Enterprise 组织是预览，Fable 5.1 对 Kiro Enterprise 组织正式可用。价格页说 Free 档覆盖 open-weight 模型和 Claude Sonnet 4.5。每个模型有 credit 倍率，比如 GPT-5.6 Sol 在 272K token 以内的请求是 4.4 倍，所以同一个套餐的 credit 换不同模型能用多久差别很大。

| Claude 套餐 | 价格 | Claude Code |
|---|---|---|
| [Free](https://claude.com/pricing) | $0 | 不含 |
| Pro | 年付每月 $17（一次付 $200），月付 $20 | 含 |
| Max | 每月 $100 | 含 |
| Ultra | 每月 $200 | 含 |

Claude 套餐的内置用量按 5 小时窗口和每周窗口计（已验证账号的 Ultra 没有 5 小时限制），付费档在窗口用完后可以打开 usage credits，按 API 价继续用。[Claude Code 价格拆解](/zh/blog/claude-code-pricing/)详细讲了这些限制。两边每次运行花了多少钱，我都没测。

作为参照，[Orbi Cloud](/zh/cloud/?ref=blog-kiro-vs-cc) Solo 档每月 $29，固定价格，没有超额账单；先试用 14 天，不用绑卡（同一天在 orbi.build 核对）。

## 顺带说说 Kiro 与 Codex

Codex CLI 是 OpenAI 的终端编程 agent。如果它也在你的候选名单里，[Pi 与 Codex 对比](/zh/blog/pi-coding-agent-vs-codex/)里有我用同一个模型在两边实测的结果。这里只说一处文档写明的交集：Kiro 的 models 页列了 OpenAI 的 GPT-5.6 系列，所以 Kiro 套餐里也能跑 OpenAI 的模型。Kiro 和 Codex 我没有直接对比过。

## 选 Kiro 还是 Claude Code

Kiro 的 agent 没跑起来，所以这里不下「哪个更好」的笼统结论。下面是我自己会用的判断：

- 任务想做完但不想全程盯着：Orbi。一句话说需求，Orbi 起草 Issue、评审改动、合并。[在你的仓库上试试 →](/zh/cloud/?ref=blog-kiro-vs-cc)
- 想把需求、设计、任务存成仓库里的文件：Kiro。
- 今天就要在脚本或 CI 里无人值守跑 agent，权限还能自己测：Claude Code，我实测的就是这一边。
- 依赖插件，包括 Orbi 的 `/orbi:` 命令：Claude Code。
- 想在一个 credit 套餐里同时用 OpenAI 和 Anthropic 的模型：Kiro。
- 已经在付 Claude Pro 或更高档：Claude Code 已经包含在内。
- 团队混用多个工具：指令放在 `AGENTS.md`，两边文档都写了支持。

不管选哪个，结果都要在 agent 之外核对。我的 Claude Code 默认那次没干活却退出码 0；未登录的 Kiro 至少老老实实地以退出码 1 报错。

## Orbi 适合哪类任务：你不想盯着的那些

Kiro 和 Claude Code 都是在你旁边放一个 agent。Orbi 接的是你不想守着的任务：积压里的 bug、一个新接口、一段文档更新。

1. 用一句话说要改什么。Orbi 读你的仓库，一两分钟起草好 Issue。
2. 交出去。Orbi 用 Pi 在自己的工作副本里实现，跑你的测试。
3. 另一个会话评审改动，不达标就打回去修。
4. CI 在包含最新基线的提交上通过，Orbi 就合并。在分支保护里要求评审的话，它会等你批准。

已经在用 Claude Code？Orbi 插件加了 `/orbi:ship`，把手上的任务写成 Issue，你确认后排进 Orbi 的交付队列；还有 `/orbi:status`，看每个交付走到哪一步。插件说明列的是 Claude Code 和 Cursor。实时结对继续用 Claude Code 或 Kiro，排着队的活交给 Orbi。

[在自己的仓库上试用 Orbi Cloud：14 天，不用绑卡 →](/zh/cloud/?ref=blog-kiro-vs-cc)

## 相关

- [Antigravity vs Claude Code：无人值守修复与 API 错误实测](/zh/blog/antigravity-vs-claude-code/)
- [Cursor 与 Claude Code 对比：CLI、工作流、套餐和用量](/zh/blog/cursor-vs-claude-code/)
- [Claude Code 价格拆解](/zh/blog/claude-code-pricing/)
- [Orbi 与 Claude Code 对比](/zh/compare/claude-code/)
- [Orbi Cloud](/zh/cloud/?ref=blog-kiro-vs-cc)
