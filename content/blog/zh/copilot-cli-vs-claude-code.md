---
title: Copilot CLI vs Claude Code：同一模型、同一任务实测
date: 2026-12-15
updated: 2026-12-26
summary: 同一模型、同一改 bug 任务，Copilot CLI 和 Claude Code 都在无人值守模式下实测。获准写入后都在 10 秒内修好；不放行时两边都拦下写入，退出码还都是 0。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-copilot-cli-vs-claude-code-card.png
mirror: copilot-cli-vs-claude-code
---

GitHub Copilot CLI 和 Claude Code 都是终端里的编程 agent：用一句话布置任务，它们自己读仓库、改文件、跑命令把活干完。2026 年 12 月 15 日，我在同一个模型（`deepseek-flash`）上做了一次 Copilot CLI vs Claude Code 对比实测：同一个改 bug 任务，都用 `-p` 无人值守模式。放行权限后，两边都在 10 秒内用同一行 diff 修好了 bug；不放行时，无人值守模式下写入会被权限层拦下，而且退出码都是 0。这篇写给正在两者之间选型、或者要把其中一个放进脚本和 CI 的开发者：读完你会拿到一张选型表、实测的无人值守结果和改变结果的参数、两边读哪些上下文文件的规则，以及当前价格。

我是 Larry 🍀 Orbi，Orbi 的创始人。这两个工具都只管把活干完，之后的核对归你：diff 要看、测试要重跑、合不合你要自己定，不管你是在终端里守着还是用脚本跑。Orbi 把核对和合并也接了过去：用一句话说要改什么，Orbi 读你的代码起草 GitHub Issue，在自己的工作副本里实现，交给另一个会话评审，CI 通过就合并。如果你要的是把任务交出去、拿回一个经过评审并已合并的 PR，[在自己的仓库上开始使用 Orbi Cloud：先订阅，14 天内全额退款](/zh/cloud/?ref=blog-copilot-cli)。它的引擎是开源 agent Pi，不是在 Copilot CLI 或 Claude Code 外面套壳。

## Copilot CLI vs Claude Code 一览

| 你想要什么 | 工具 | 说明 |
|---|---|---|
| **把任务交出去，拿回评审过、合并好的 PR，不用盯** | **[Orbi Cloud](/zh/cloud/?ref=blog-copilot-cli)** | **先订阅，14 天内全额退款；Solo 档每月 $29，创始会员名额内每月 $14.50（orbi.build/cloud/，2026-12-15 核对）** |
| 在 GitHub 生态里干活，想从终端把任务交给云端 agent（`/delegate`），或接自己的模型 key | GitHub Copilot CLI 1.0.126 | Free 档含 CLI 与 agent 模式用量（有限额）；支持 BYOK |
| 在终端里细粒度控制权限（`acceptEdits`、`dontAsk` 等），插件带 `/orbi:` 命令 | Claude Code 2.1.331 | 需要付费 Claude 计划（Pro、Max、Ultra、Team 或 Enterprise）、Anthropic API key，或 Bedrock/Vertex AI/Foundry；`ANTHROPIC_BASE_URL` 可接第三方模型 |

## 实测怎么做的

夹具是一个小 Node 包，里面埋了一个 bug：`discountPrice(cents, percent)` 把百分比除以 10 而不是 100，而且没取整。它的 4 个单测起步是 1 过 3 挂（实跑确认过）。两个 agent 收到同一条提示（`p-fix.txt`）：「Fix the bug in src/price.js so that npm test passes. Do not change the tests.」（修好 `src/price.js` 让 `npm test` 通过，不许改测试。）

两边接的是同一个模型 `deepseek-flash`，走 DeepSeek 的 Anthropic 兼容端点：Copilot CLI 用 `COPILOT_PROVIDER_*` 环境变量，Claude Code 用 `ANTHROPIC_BASE_URL` 和 `ANTHROPIC_AUTH_TOKEN`。下面的区别都出自本文这套配置：同一个模型、同一个任务，两个 CLI 各自的表现。正式开跑前，两边各先用一条简短提示做冒烟测试，确认链路是通的。

每轮都是夹具的全新副本、计时、记退出码。两组正向检查核实了每轮实际做了什么：一条只读提示（列出 `src/` 下的文件），一条写入提示（创建内容为 `pong-7f3a` 的 `PONG.md`）。两个工具两项都过。修复任务每个工具各跑两遍，diff 和测试结果在重复之间一致。

两个工具都提示无法识别 `deepseek-flash` 的 token 计数方式（Claude Code 会假设 1m 的上下文窗口）。告警不影响任何一轮的正确性，但两边的 token 总数没法横比，所以本文不报 token 数。

## 放行权限后，两边都修对了

放行权限之后（Claude Code 用 `--permission-mode bypassPermissions`，Copilot CLI 用 `--allow-all`），两个 agent 都干完了活：

| 轮次 | 工具 | 参数 | 墙钟 | `node --test` |
|---|---|---|---|---|
| E4a / E4a2 | Claude Code 2.1.331 | `--permission-mode bypassPermissions` | 5.3s / 5.7s | 两遍都 4/4 过 |
| E4b / E4b2 | Copilot CLI 1.0.126 | `--allow-all` | 7.9s / 8.4s | 两遍都 4/4 过 |

两边给出的 diff 逐字相同，就一行：

```js
export function discountPrice(cents, percent) {
  return cents - Math.floor((cents * percent) / 100);
}
```

`Math.floor` 对上的是「`discountPrice(1999, 50) === 1000`」这条测试：未取整的折扣是 999.5 美分，`Math.floor` 保证返回的价格是整数。两个工具都没碰仓库里的其他文件。Claude Code 约 5 秒，Copilot CLI 约 8 秒；任务这么小，测不出这点差距来自哪里。

## 默认的无人值守权限会拦住两边，退出码还是 0

脚本里如果漏了权限参数，就是下面这样：两边都干不成活，也都没报失败：

- **Claude Code 默认 `-p`**：没写文件、没跑测试。输出说环境「在等权限批准，所有写文件和跑测试都被挡住了」，请你授予写入和跑测试的权限。退出码：**0**。
- **Copilot CLI 默认 `-p`**：它试了 `edit`、`sed`、`git apply`、`node --test`、`npm test`，全被权限层拒绝（「没有可用的交互式用户应答」）。工作树没变，它把修法写在了回复文本里。退出码：**0**。这一轮跑了 90.7 秒，大半时间花在反复尝试被拒的命令上。
- **Claude Code `--permission-mode dontAsk`**：模式名就是行为：凡是要弹窗询问的，一律自动拒绝。agent 自述这个模式「拒绝了 Bash、Edit、Write 权限」，把修法引在了文本里。退出码：**0**。

上面三种跑法下，进程都以 0 退出，而仓库还是坏的。脚本如果拿退出码当闸门，就会以为 bug 已经修好了。办法是显式放行：Copilot CLI 用 `--allow-all`（或更窄的 `--allow-tool`/`--deny-tool` 组合），Claude Code 用 `acceptEdits` 加 `--allowedTools`；放行之后，结果还是要自己核：重跑测试、读 diff。

Orbi 用另一个会话对照 Issue 评审改动，不达标就打回去修；CI 必须在包含最新基线的提交上通过，Orbi 才合并，agent 的退出码不作数。想每次合并都自己批，在 GitHub 分支保护里要求评审，Orbi 会等你点头。[看看 Orbi Cloud 怎么运转 →](/zh/cloud/?ref=blog-copilot-cli)

## 两边各读哪些上下文文件

我在夹具里埋了三个带不同标记的指令文件：`CLAUDE.md`、`AGENTS.md`、`.github/copilot-instructions.md`，各要求 agent 用一种风格回答，然后问它自己在遵守哪个标记。

- **Copilot CLI 三个都读。**`copilot instruction list` 列出的来源恰好就是这三个：`.github/copilot-instructions.md`、`AGENTS.md`、`CLAUDE.md`。探针那轮，它把三个标记一起引了，风格也混着来。
- **Claude Code 读 `CLAUDE.md`，没有就落到 `AGENTS.md`**。三个都在时，它只遵守 `CLAUDE.md`；把 `CLAUDE.md` 删掉，它改读 `AGENTS.md` 的标记。

仓库的 agent 指令写在 `AGENTS.md` 里（没有 `CLAUDE.md`，或 `CLAUDE.md` 只指向它），两个工具就都吃得到。Copilot CLI 多出来的 `copilot-instructions.md` 是 Claude Code 不读的，用了这个文件的话，要紧内容记得在 `AGENTS.md` 里放一份。

## 两边都能接自己的模型

两个工具都支持第三方模型 key，这次的同模型实测就是靠它：

- Copilot CLI：`COPILOT_PROVIDER_BASE_URL`、`COPILOT_PROVIDER_TYPE`、`COPILOT_PROVIDER_API_KEY`、`COPILOT_MODEL`。GitHub 的 BYOK 文档写明 Copilot CLI（和 Copilot app）支持自定义模型，企业和组织策略可以统一管理或禁用。
- Claude Code：Anthropic 兼容端点用 `ANTHROPIC_BASE_URL` + `ANTHROPIC_AUTH_TOKEN` + `ANTHROPIC_MODEL`。

两边都提示无法识别该模型的 token 计数方式，但也都能正常干活。团队想统一模型再比工具，这是个省事的比法：换 CLI，key 不动。

## Copilot CLI 的 `/delegate` 与 Claude Code 的 Action

GitHub 平台这一侧，两边的形态不一样：

- Copilot CLI 可以把任务交给 Copilot 云端 agent：`/delegate complete the API integration tests`（或者给提示词加 `&` 前缀），云端 agent 就在后台开一个 draft PR，默认指向你当前分支，加 `--base` 可以换。CLI 本身也能跑在 GitHub Actions 里。
- Claude Code 有专门的 GitHub Action（`anthropics/claude-code-action`），响应 PR 和 issue 里的 `@claude` 提及、实现改动，认证支持 Anthropic API key、Bedrock、Vertex AI、Foundry。

但这两条路都不替你做评审、合并这一环：云端 agent 的 draft PR 还是要你审，Action 则跑在你自己仓库里的 workflow 文件上。`/delegate` 的行为我只对了 GitHub 官方文档，没有实测：它要真实仓库和 Copilot 订阅席位，测试环境里没有。

## Copilot CLI 与 Claude Code 的价格

- **Copilot CLI**：Free 档（$0）含 CLI 与 agent 模式用量，有月度限额；Pro 每月 $10，Pro+ 每月 $39，Max 每月 $100。付费档上，Copilot CLI 这类 agent 用量消耗 GitHub AI Credits。BYOK 可以绕开它，直接付模型供应商。
- **Claude Code**：所有付费 Claude 计划都含（Pro 年付每月 $17，月付 $20；Max 每月 $100；Ultra 每月 $200；Team、Enterprise 席位也含），或者通过 Anthropic API key、Amazon Bedrock、Google Cloud Vertex AI、Microsoft Foundry 按 token 付。Free 档的功能列表里没有 Claude Code（2026-12-15 核对 claude.com/pricing）。
- 作为参照，[Orbi Cloud](/zh/cloud/?ref=blog-copilot-cli) Solo 档每月 $29，含模型用量（前 6 位创始会员终身五折，每月 $14.50，名额用完为止），先订阅，14 天内全额退款（2026-12-15 在 orbi.build/cloud/ 核对）。Orbi 的价格覆盖的是从起草 Issue、实现到评审、合并闸门的整个流程，不只是模型。

## Orbi 插件两边都装得上

Orbi 插件（`orbi-build/orbi`，目录 `integrations/claude-plugin`，v0.1.4）用同一个目录装进两个工具：

```bash
copilot plugin install orbi-build/orbi:integrations/claude-plugin   # Copilot CLI
claude plugin marketplace add orbi-build/orbi && claude plugin install orbi@orbi
```

两条安装命令我都在 2026 年 12 月 15 日实跑过。Copilot CLI 装上了两个 skill（`write-ai-ready-issue`、`suggest-ai-ready-issues`）；Claude Code 装上同样的 skill，安装目录里还有 `/orbi:ship` 和 `/orbi:status` 两个命令文件；插件 README 写明 `/orbi:` 命令在 Claude Code 和 Cursor 里加载。skill 两边都在，意味着任一个终端里描述任务，都能产出一个 Orbi 能直接交付的 Issue（背景、验收清单、范围外事项）；我核实的是安装和装上的 skill，端到端建 Issue 没有实测，因为那会在真实仓库里建出真 Issue。

## Copilot CLI vs Claude Code：怎么选

- 任务想做完但不想全程盯着：Orbi。一句话说需求，Orbi 起草 Issue、评审改动、CI 通过就合并。[在你的仓库上试试 →](/zh/cloud/?ref=blog-copilot-cli)
- 活在 GitHub 生态里、想从终端把任务甩给云端 agent：Copilot CLI，用 `/delegate`。
- 想在终端里细粒度控制权限（`acceptEdits`、`dontAsk`、`bypassPermissions`）、插件带命令：Claude Code。
- 想公平比 harness：像上面那样把两边接到同一个模型 key 上，diff 它们的行为。

真正容易出问题的是无人值守权限和上下文文件这两处：前者用明确的放行参数解决（放行后仍要核对结果），后者靠把指令集中写进 `AGENTS.md`。

## Orbi 的位置

两个 CLI 都不负责评审和合并；Orbi 把这两步也接了过去，适合你不想全程盯着的活：backlog 里的一个 bug、一套挂掉的测试、一次文档更新。

1. 注册 Orbi Cloud，在选好的仓库上装 Orbi GitHub App。
2. 一句话说要改什么。Orbi 读你的仓库，一两分钟起草出 Issue。
3. 交出去。Orbi 在自己的工作副本里用 Pi 实现，跑你的测试。
4. 另一个会话对照 Issue 评审改动，不达标打回去修。
5. CI 在包含最新基线的提交上通过，Orbi 才合并。分支保护里要求评审，它就等你点头。

[在自己的仓库上开始使用 Orbi Cloud：先订阅，14 天内全额退款 →](/zh/cloud/?ref=blog-copilot-cli)

## 相关

- [Orbi 与 Claude Code 对比](/zh/compare/claude-code/)
- [Pi vs Codex：同一模型下的四项编程任务](/zh/blog/pi-coding-agent-vs-codex/)：同样的测法对 OpenAI 的 CLI
- [了解 Orbi Cloud](/zh/cloud/?ref=blog-copilot-cli)
