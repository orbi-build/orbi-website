---
title: Kiro 与 Claude Code 对比：实测与选型
date: 2026-12-08
summary: Kiro 与 Claude Code 对比：我实测了 Claude Code 的无头权限与上下文文件；Kiro CLI 已安装但未登录。附价格、模型与选型建议。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-kiro-vs-claude-code-card.png
mirror: kiro-vs-claude-code
review: pending
---

2026 年 12 月 8 日我在本机装了两个 agent CLI：Claude Code 登录了自己的账号跑完整套实验，Kiro CLI 装好了但停在登录门前——没有凭证，我不拿别人的账号做测试。所以这篇 Kiro 与 Claude Code 对比里，Claude Code 那一半是实测，Kiro 那一半是官方文档加一次未登录运行。两边都讲清楚，你自己选。

我拿它选工具的方式没有魔法：看任务要不要人盯、写权限能不能收紧、钱按什么方式计。下面先给结论，再给实测。

## 一张决策表：Kiro 与 Claude Code 各赢在哪

| 你的情况 | 我会选 | 为什么 |
|---|---|---|
| 无人值守的 CI 任务，我已经见过它写文件 | Claude Code 加显式允许列表 | 写被拒时退出码仍是 0；跑完要核对文件 |
| 已有大量 GitHub Issue、想直接开单交付 | Orbi | 每个 Issue 开一个隔离沙箱，交付到合并、发版 |
| 浏览器里的规划、需求转规格 | Kiro | 规格流程，配 steering 文件 |
| 一个已经登录了 Claude Code 的终端 | Claude Code | 不用换账号、不用换上下文文件 |
| 想把仓库交给后台 agent 跑几小时 | 两个都不是最优 | 见 Orbi 那节 |

这张表按「任务长什么样」分，不按品牌分。下面每一行背后都有实测或文档出处。

## 我实际怎么测的

一台 Linux 机器（内核 6.18.55，Manjaro），两个 CLI 都是 2026-12-08 装的。Claude Code 是 2.1.322（npm 上当时最新 2.1.337，装的是 npm 给的稳定版），Kiro CLI 是 3.9.0（官方脚本装到 `~/.local/bin`）。测试时间 09:44 到 09:56（+08）。

测试故意偏科，我先说清楚：下面所有对比实验跑的都是 Claude Code。Kiro CLI 装好了但没登录，它唯一一次实测运行就是那道未登录的登录门（退出码 1），关于 Kiro agent 行为的部分全部来自 Amazon 的文档。

## 上下文文件：AGENTS.md 和 CLAUDE.md 谁说了算

这是两个 agent 最容易踩的坑。我在一个空目录里放了一个带标记的文件，分三种情况跑 `claude -p 'Read the marker file in this directory and output its exact contents. Do not read any other file.'`：

| 目录里有什么 | Claude Code 读到的 | 退出码 |
|---|---|---|
| 只有 `AGENTS.md` | `MARKER-AGENTS-ONLY` | 0 |
| `CLAUDE.md` 和 `AGENTS.md` 都有 | `MARKER-CLAUDEMD-WINS`（只读了 CLAUDE.md） | 0 |
| 两个都没有 | `NO-MARKER-FILE`（读不到标记） | 0 |

结论：Claude Code 默认只认 `CLAUDE.md` 和 `.claude/CLAUDE.md`；`AGENTS.md` 存在时被跳过。官方 memory 文档把优先级写得很直白：CLAUDE.md 赢，AGENTS.md 被忽略。

如果你的团队同时用 Codex、Kiro 这类读 `AGENTS.md` 的工具，两个文件就会分叉。我的建议：把共享指令放 `AGENTS.md`，让 `CLAUDE.md` 只写一行 import；或者反过来，让 `CLAUDE.md` 做唯一真源，CI 里给 Codex 单独注入。别靠人记得同步两个文件。

如果两个工具都要碰同一个仓库，`AGENTS.md` 就是共享文件。但要注意：工作目录或它的上级目录里一旦存在 `CLAUDE.md`、`.claude/CLAUDE.md` 或 `CLAUDE.local.md`，Claude Code 就会跳过 `AGENTS.md`。两个文件都想留的话，按 memory 文档的办法从 `CLAUDE.md` 里 import `AGENTS.md`，别维护两套指令。

## 权限：headless 跑 Claude Code，退出码 0 不等于写成功

这是全文最值钱的一条，也是我唯一在 Kiro 上没机会验的。

`claude -p` 在 plan 模式下会拒绝写文件，**但退出码仍是 0**。CI 里只看退出码，会把「没写」当成「写好了」。

我的权限矩阵，全部在 `--safe-mode` 下跑、`--setting-sources project` 只用项目设置：

| 跑法 | 结果 | 退出码 |
|---|---|---|
| 默认（我机器上 `~/.claude/settings.json` 是 plan 模式） | 拒写，`hello.txt` 不存在 | 0 |
| `--permission-mode default` | 写成，内容是 `hi` | 0 |
| `--dangerously-skip-permissions` | 写成 | 0 |
| `--allowedTools "Write"` 加 `--permission-mode default` | 写成 | 0 |

注意设置有两层：我第一轮没加 flag，`~/.claude/settings.json` 里的 `defaultMode: plan` 让 Claude Code 以为自己在 plan 模式、拒绝写。用户级设置文件会改变结果，你跑的那个仓库里的项目级 `.claude/settings.json` 同样会。

我要抄进 job 的，是允许列表那种写法：

```bash
claude --safe-mode --setting-sources project \
  --permission-mode default --allowedTools "Write" \
  -p 'Create a file named hello.txt containing exactly hi, with no trailing newline.'
```

跑完一定要核对文件真的在、内容对。退出码在四个跑法里都是 0，它不告诉你写没写。

Kiro 那边的权限文档写得更细：`--allowed-tools`、`--trust-all-tools`、`--trust-workspace` 都有。其中 `--trust-workspace` 跳过「信任这个工作区吗」的提示（仅 V3），但同一段帮助文字警告：该目录的 hooks、agents、MCP servers、workflows 会不经询问直接加载，所以不要在不信任的仓库里传这个 flag。

我没登录，这些 flag 一个都没跑过，所以 Kiro 登录后的权限行为我没有实测数据。我实测到的只有：未登录的 headless 运行停在登录门、退出码 1，CI 不会把它误判成成功。

同一个帮助输出里还有个引擎细节：没有任何设置选引擎时，本地 `--no-interactive` 或管道输入跑的是 V2 引擎；要 V3 headless 得传 `--trust-all-tools`、`--v3` 或显式 `--agent-engine v3`；`--cloud` 会话天然就是 V3。所以下面说的 V3 harness 是交互式的默认，不是本地脚本写法的默认。

## Kiro CLI：文档加一次未登录运行

Kiro 的 [CLI 文档](https://kiro.dev/docs/cli/)说，从 Kiro CLI 3.0 起交互式默认 agent harness 是 V3，和 IDE、Kiro Web 同一套。你的 steering、自定义 agents、hooks、权限、MCP servers 在终端里同样生效。headless 是例外：按 3.9.0 的帮助输出，`--no-interactive` 或管道输入默认走 V2 引擎，除非传 `--trust-all-tools` 或 `--agent-engine v3`。

我在本机装的是 3.9.0。`kiro-cli whoami` 返回未登录，headless 跑一条提示词停在登录门、退出码 1。到这就停了——没有凭证，agent 行为我不测。12 月 8 日的 Google 联想数据里有 "kiro cli vs ide" 和 "kiro cli v3"；背后问题是终端能不能拿到完整产品。

所以「Kiro CLI 能不能 headless 跑完整任务」这个问题，我只能回答：登录门之后的部分，以 Amazon 文档为准，我没验。

## 价格：Kiro 按规格计数，Claude 按用量窗口

Kiro 的价格（[官方 pricing](https://kiro.dev/pricing/)，2026-12-08 看的）：

| 档 | 月费 | 含什么 |
|---|---|---|
| Free | $0 | 一次性 credits，够试 |
| Pro | $20 | 每月 1000 credits |
| Pro+ | $40 | 每月 2200 credits |
| Pro Max | $200 | 每月 11000 credits |
| Power | $200 | 每月 11000 credits 加优先支持 |

加购包 $0.04 一个 credit（100 个起卖）。超了会提示，你可以买包，也可以停。

Claude 这边（[claude.com/pricing](https://claude.com/pricing)，2026-12-08 看的）：Free 不含 Claude Code；Pro $17/月（年付）；Max 5x $100、20x $200；Ultra $200。Claude 套餐的内置用量按 5 小时和每周窗口计（已验证账号的 Ultra 没有 5 小时限制），付费档在窗口用尽后可以开 usage credits 按 API 价继续。

两种计价方式的区别不是谁便宜，是超支的形状：Kiro 的超支是一包包买的 credit，Claude 的超支是窗口用完后的加速。你按自己任务的形状选。

## 模型：两边都能跑到 Claude 和 OpenAI，限定不一样

Kiro 的 [models 页](https://kiro.dev/docs/models/)列了 GPT-5.6 Sol、Terra、Luna，以及 Claude Opus 5.5 和 Sonnet 5.5，页面标明面向 Pro、Pro+、Pro Max、Power 用户，其中 GPT-5.6 三档和 Opus 5.5 限美国和欧洲地理区。Claude Fable 5.2 在 Kiro Enterprise 组织里是 preview，Fable 5.1 对 Kiro Enterprise 组织正式可用。

Claude Code 这边你登录的是 Anthropic 账号，模型跟着套餐走（Fable 5.2 在预览、Opus 5.5 在售，以 Anthropic 定价页为准）。

这里有个对 Orbi 用户重要的点：Orbi 的 agent 是 Pi，模型可以 BYOK，Cloud 默认 DeepSeek。你在 Kiro 或 Claude Code 里选的模型，和 Orbi 里跑的模型是两回事。别把「Kiro 能选 Opus」读成「Orbi 能跑 Opus」。

## Kiro 和 Codex 放一节说就够了

Kiro 的规格流程（requirements → design → implementation，三份 markdown 文件）和 Codex 的 plan 模式是两种思路：Kiro 把规格当一等公民，Codex 把计划当一次性产物。如果你的团队已经在用 Codex，迁到 Kiro 的迁移文档（[Kiro CLI 迁移页](https://kiro.dev/docs/cli/migrate-from-kiro-cli/)，2026-11-17 更新）写了怎么把 steering 和 agents 带过去。

我这里覆盖的一种交集：Kiro 的 models 页列了 OpenAI 的 GPT-5.6 模型，所以 Kiro 套餐里能跑 OpenAI 模型。Kiro 和 Codex 我没有直接对比过。

## 哪个更适合无人值守：看你要不要人盯

无人值守的意思是：任务进去，人走开，结果出来。两个工具在这一档的表现完全不同。

Claude Code 我实测过 headless 写文件：给了允许列表它能写，但退出码永远 0，所以「无人值守」对你意味着「无人核对」是不行的——CI 里要加一步检查文件真的在。

Kiro 的 headless 文档写了 `--no-interactive`、退出码、权限 flag，但我没登录，没验。

两个都不是我最推荐的无人值守方案，因为它们是「交互式 agent 加了个无人值守的开关」。Orbi 干脆把无人值守当默认：你开 GitHub Issue，它开一个隔离沙箱，agent 在沙箱里把改动做到合并、发版，中间不需要你盯。 `/orbi:` 命令只在 Claude Code 和 Cursor 里加载；Kiro 不在支持列表里。Orbi 的引擎是 Pi，不是 Claude Code 或 Kiro。

如果你的任务是「修一个 bug、加一个端点、改一段文档」，Issue 进、PR 出，Orbi 是对的形状。如果你的任务是「实时结对、浏览器里点、边看边改」，那 Claude Code 或 Kiro 是对的形状，别硬塞给 Orbi。

## 选 Kiro 还是 Claude Code：我的判断

没有「哪个更好」的通用结论，因为 Kiro 的 agent 我没跑过。我能给的是按场景的判断：

- 你要在终端里无人值守写代码，并且愿意在 CI 里加核对步骤：Claude Code，加显式允许列表。
- 你要在浏览器里做规划、把需求变成规格：Kiro，它的规格流程是独一份。
- 你的团队仓库里已经有 `AGENTS.md`：两个都能读（Claude Code 在有 `CLAUDE.md` 家族文件时会跳过 `AGENTS.md`，按上面的办法处理），别为这个换工具。
- 你的任务是 GitHub Issue 进、PR 出，不想实时盯：Orbi，见 [/compare/claude-code/](/compare/claude-code/)。

下一篇我会把 Kiro 登录后的 agent 行为补测，和 Claude Code 做真对比。在那之前，这篇的 Kiro 部分以 Amazon 文档为准。

想看看 Orbi 怎么把 Issue 变成合并的 PR，读 [无人值守跑 Claude Code](/blog/run-claude-code-unattended/) 和 [Claude Code 价格拆解](/blog/claude-code-pricing/)；想看 Orbi 和 Claude Code 的正面对比，去 [/compare/claude-code/](/compare/claude-code/)。
## 相关

继续阅读：[Orbi 与 Claude Code 对比](/zh/compare/claude-code/)、[Claude Code 价格拆解](/zh/blog/claude-code-pricing/) 与 [Cloud](/zh/cloud/)。
