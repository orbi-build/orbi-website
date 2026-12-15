---
title: Copilot CLI vs Claude Code：同一模型、同一任务实测
date: 2026-12-15
summary: 同一个模型、同一个改 bug 任务，Copilot CLI 和 Claude Code 无人值守各跑一遍：放行权限后两边都秒修好；不放行时两边都拦下写入，退出码还都是 0。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-copilot-cli-vs-claude-code-card.png
mirror: copilot-cli-vs-claude-code
review: pending
---

GitHub Copilot CLI 和 Claude Code 都是终端里的编程 agent：用一句话布置任务，它们自己读仓库、改文件、跑命令把活干完。这篇 Copilot CLI vs Claude Code 实测在 2026 年 12 月 15 日把两者接到同一个模型（`deepseek-flash`）上，跑同一个改 bug 任务，都用 `-p` 无人值守模式。放行权限后，两边都在 10 秒内用同一行 diff 修好了 bug；不放行时，两边都在无人值守模式下拒绝写入，而且退出码都是 0。

我是 Larry 🍀 Orbi，Orbi 的创始人。这两个工具都只管把活干完，干完之后的核对归你：diff 要看、测试要重跑、合不合你要自己定，不管你是在终端里守着还是用脚本跑。Orbi 把这一段也接了过去：用一句话说要改什么，Orbi 读你的代码起草 GitHub Issue，在自己的工作副本里实现，交给另一个会话评审，CI 通过就合并。如果你要的是把任务交出去、拿回一个评审过、合并好的 PR，[在自己的仓库上试用 Orbi Cloud：14 天，不用绑卡](/zh/cloud/?ref=blog-copilot-cli)。它的引擎是开源 agent Pi，不是在 Copilot CLI 或 Claude Code 外面套壳。

## Copilot CLI vs Claude Code 一览

| 你想要什么 | 工具 | 说明 |
|---|---|---|
| **把任务交出去，拿回评审过、合并好的 PR，不用盯** | **[Orbi Cloud](/zh/cloud/?ref=blog-copilot-cli)** | **试用 14 天，不用绑卡；Solo 档每月 $29（orbi.build/cloud/，2026-12-15 核对）** |
| 在 GitHub 生态里干活，想从终端把任务交给云端 agent（`/delegate`），或接自己的模型 key | GitHub Copilot CLI 1.0.126 | Free 档含 CLI 与 agent 模式用量（有限额）；支持 BYOK |
| 在终端里细粒度控制权限（`acceptEdits`、`dontAsk` 等），插件带 `/orbi:` 命令 | Claude Code 2.1.331 | 需要 Claude 计划（Pro/Max）或 Anthropic API key；`ANTHROPIC_BASE_URL` 可接第三方模型 |

## 实测怎么做的

夹具是一个小 Node 包，里面埋了一个 bug：`discountPrice(cents, percent)` 把百分比除以 10 而不是 100，而且没取整。它的 4 个单测起步是 1 过 3 挂（实跑确认过）。给两个 agent 的任务是同一个文件：修好这个 bug，然后跑 `npm test` 直到全过。

两边接的是同一个模型 `deepseek-flash`，走 DeepSeek 的 Anthropic 兼容端点：Copilot CLI 用 `COPILOT_PROVIDER_*` 环境变量，Claude Code 用 `ANTHROPIC_BASE_URL` 和 `ANTHROPIC_AUTH_TOKEN`。都接同一个模型，模型固定不变，下面的区别就都来自工具本身。正式开跑前，两边各先跑了一条 `PONG-smoke` 提示，确认链路是通的。

每轮都是夹具的全新副本、计时、记退出码。两组正向检查证明任务真的跑起来了，不是空转：一条只读提示（列出 `src/` 下的文件），一条写入提示（创建内容为 `pong-7f3a` 的 `PONG.md`）。两个工具两项都过。修复任务每个工具各跑两遍，结果一致。

先说一个前提：两个工具都告警不认识 `deepseek-flash` 的 token 计数方式（Claude Code 会假设 1m 的上下文窗口）。告警不影响任何一轮的正确性，但两边的 token 总数没法横比，所以本文不报 token 数。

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

`Math.floor` 对上的是「`discountPrice(1999, 50) === 1000`」这条测试（精确值是 999.5）。两个工具都没碰仓库里的其他文件。任务这么小，能看出来的差别是启动开销而不是推理能力：Claude Code 约 5 秒，Copilot CLI 约 8 秒。

## 默认的无人值守权限会拦住两边，退出码还是 0

更有意思的是不带任何权限参数的默认跑法，这才是 CI 和脚本里常用的调用方式。两边都干不成活，也都没报失败：

- **Claude Code 默认 `-p`**：没写文件、没跑测试。输出说环境「拒绝了 Bash、Edit、Write 权限」，请你去授权。退出码：**0**。
- **Copilot CLI 默认 `-p`**：它试了 `edit`、`sed`、`git apply`、`node --test`、`npm test`，全被权限层拒绝（「没有可用的交互式用户应答」）。工作树没变，它把修法写在了回复文本里。退出码：**0**。这一轮跑了 90.7 秒，大半时间花在反复尝试被拒的命令上。
- **Claude Code `--permission-mode dontAsk`**：模式名就是行为：凡是要弹窗询问的，一律自动拒绝。agent 自述没有写入和 shell 权限，把修法引在了文本里。退出码：**0**。

三种默认配置下，进程都以 0 退出，而仓库还是坏的。脚本如果拿退出码当闸门，就会以为 bug 已经修好了。办法是显式放行：Copilot CLI 用 `--allow-all`（或更窄的 `--allow-tool`/`--deny-tool` 组合），Claude Code 用 `acceptEdits` 加 `--allowedTools`；放行之后，结果还是要自己核：重跑测试、读 diff。

这一步核对，Orbi 替你做了。Orbi 用另一个会话对照 Issue 评审改动，不达标就打回去修；CI 必须在包含最新基线的提交上通过，Orbi 才合并，agent 的退出码不作数。想每次合并都自己批，在 GitHub 分支保护里要求评审，Orbi 会等你点头。[看看 Orbi Cloud 怎么运转 →](/zh/cloud/?ref=blog-copilot-cli)

## 上下文文件：两边各读哪些

我在夹具里埋了三个带不同标记的指令文件：`CLAUDE.md`、`AGENTS.md`、`.github/copilot-instructions.md`，各要求 agent 用一种风格回答，然后问它自己在遵守哪个标记。

- **Copilot CLI 三个都读。**`copilot instruction list` 列出的来源恰好就是这三个：`.github/copilot-instructions.md`、`AGENTS.md`、`CLAUDE.md`。探针那轮，它把三个标记一起引了，风格也混着来。
- **Claude Code 读 `CLAUDE.md`，没有就落到 `AGENTS.md`。**三个都在时，它只遵守 `CLAUDE.md`；把 `CLAUDE.md` 删掉，它改读 `AGENTS.md` 的标记。

实用结论：仓库的 agent 指令写在 `AGENTS.md` 里，两个工具都吃得到；再放一个指向 `AGENTS.md` 的 `CLAUDE.md`，两边就同步了。Copilot CLI 多出来的 `copilot-instructions.md` 是 Claude Code 不读的，用了这个文件的话，要紧内容记得在 `AGENTS.md` 里放一份。

## 两边都能接自己的模型

两个工具都支持第三方模型 key，这次的同模型实测就是靠它：

- Copilot CLI：`COPILOT_PROVIDER_BASE_URL`、`COPILOT_PROVIDER_TYPE`、`COPILOT_PROVIDER_API_KEY`、`COPILOT_MODEL`。GitHub 的 BYOK 文档写明 Copilot CLI（和 Copilot app）支持自定义模型，企业和组织策略可以统一管理或禁用。
- Claude Code：Anthropic 兼容端点用 `ANTHROPIC_BASE_URL` + `ANTHROPIC_AUTH_TOKEN` + `ANTHROPIC_MODEL`。

两边都对不认识的模型 token 计数发了告警，但也都能正常干活。团队想统一模型再比工具，这是最省钱的比法：换 CLI，key 不动。

## GitHub 这一侧：`/delegate` 对 Action

搜 github copilot cli vs claude code 的人，如果关心的是 GitHub 平台这一侧，两边的形态不一样：

- Copilot CLI 可以把任务交给 Copilot 云端 agent：`/delegate complete the API integration tests`（或者给提示词加 `&` 前缀），云端 agent 就在后台开一个 draft PR，默认指向你当前分支，加 `--base` 可以换。CLI 本身也能跑在 GitHub Actions 里。
- Claude Code 有专门的 GitHub Action（`anthropics/claude-code-action`），响应 PR 和 issue 里的 `@claude` 提及、实现改动，认证支持 Anthropic API key、Bedrock、Vertex AI、Foundry。

但这两条路都不替你做评审、合并这一环：云端 agent 的 draft PR 还是要你审，Action 也要配置它的人盯着。`/delegate` 的行为我只对了 GitHub 官方文档，没有实测：它要真实仓库和 Copilot 订阅席位，测试环境里没有。

## Copilot CLI 与 Claude Code 的价格

两边收费差得比工具本身还多：

- **Copilot CLI**：Free 档（$0）含 CLI 与 agent 模式用量，有月度限额；Pro 每月 $10，Pro+ 每月 $39，Max 每月 $100。付费档上，Copilot CLI 这类 agent 用量消耗 GitHub AI Credits。BYOK 可以绕开它，直接付模型供应商。
- **Claude Code**：跟在 Claude 计划里（Pro 年付每月 $17，月付 $20；Max 每月 $100），或者自带 Anthropic API key 按 token 付。Free 档的功能列表里没有 Claude Code（2026-12-15 核对 claude.com/pricing）。
- 作为参照，[Orbi Cloud](/zh/cloud/?ref=blog-copilot-cli) Solo 档每月 $29，含模型用量，先试用 14 天、不用绑卡（2026-12-15 在 orbi.build/cloud/ 核对）。Orbi 的价格覆盖的是整条交付环：起草 Issue、实现、评审、合并闸门，不只是模型。

## Orbi 插件两边都装得上

Orbi 插件（`orbi-build/orbi`，目录 `integrations/claude-plugin`，v0.1.4）用同一个目录装进两个工具：

```bash
copilot plugin install orbi-build/orbi:integrations/claude-plugin   # Copilot CLI
claude plugin marketplace add orbi-build/orbi && claude plugin install orbi@orbi
```

两条安装命令我都在 2026 年 12 月 15 日实跑过。Copilot CLI 装上了两个 skill（`write-ai-ready-issue`、`suggest-ai-ready-issues`）；Claude Code 装上同样的 skill，外加 `/orbi:ship` 和 `/orbi:status` 命令；插件 README 写明 `/orbi:` 命令在 Claude Code 和 Cursor 里加载。skill 两边都在，意味着任一个终端里描述任务，都能产出 Orbi 形状的 Issue；我核实的是安装和 skill 加载，端到端建 Issue 没有实测，因为那会在真实仓库里建出真 Issue。

## Copilot CLI vs Claude Code：怎么选

- 任务想做完但不想全程盯着：Orbi。一句话说需求，Orbi 起草 Issue、评审改动、CI 通过就合并。[在你的仓库上试试 →](/zh/cloud/?ref=blog-copilot-cli)
- 活在 GitHub 生态里、想从终端把任务甩给云端 agent：Copilot CLI，用 `/delegate`。
- 想在终端里细粒度控制权限（`acceptEdits`、`dontAsk`、`bypassPermissions`）、插件带命令：Claude Code。
- 想公平比 harness：像上面那样把两边接到同一个模型 key 上，diff 它们的行为。

反过来搜 claude code vs copilot cli 的，结论也一样：真正会咬人的是无人值守权限和上下文文件这两处，而这两处都能靠一次性写死的参数解决。

## Orbi 的位置

Copilot CLI 和 Claude Code 都能不让人守着跑，但评审和合并还是你的事。Orbi 把这个环也接了过去，适合你不想全程盯着的活：backlog 里的一个 bug、一套挂掉的测试、一次文档更新。

1. 注册 Orbi Cloud，在选好的仓库上装 Orbi GitHub App。
2. 一句话说要改什么。Orbi 读你的仓库，一两分钟起草出 Issue。
3. 交出去。Orbi 在自己的工作副本里用 Pi 实现，跑你的测试。
4. 另一个会话对照 Issue 评审改动，不达标打回去修。
5. CI 在包含最新基线的提交上通过，Orbi 才合并。分支保护里要求评审，它就等你点头。

[在自己的仓库上试用 Orbi Cloud：14 天，不用绑卡 →](/zh/cloud/?ref=blog-copilot-cli)

## 相关

- [Orbi 与 Claude Code 对比](/zh/compare/claude-code/)
- [Pi vs Codex：同一模型下的四项编程任务](/zh/blog/pi-coding-agent-vs-codex/)：同样的测法对 OpenAI 的 CLI
- [了解 Orbi Cloud](/zh/cloud/?ref=blog-copilot-cli)
