---
title: Pi 和 Claude Code 对比：同一模型实测 Pi coding agent
date: 2026-11-01
updated: 2026-12-03
review: pending
summary: 2026-12-03 同模型重测 Pi 1.7.0 与 Claude Code 2.1.331：空任务输入 1,539 对 11,462，--bare 降到 1,183，附美元成本、退出码、迁移与订阅计费。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-pi-vs-claude-code-card.png
series: pi
---

Pi 是开源终端编程 agent，Claude Code 是 Anthropic 的终端编程 agent。我用同一模型做了 Pi vs Claude Code 对比，供要为脚本或无人值守任务挑工具的开发者参考。文章汇总 token 用量、美元成本、失败时的退出码、上下文文件迁移和 Claude 订阅计费。2026 年 12 月 3 日，我用 DeepSeek V4.1 Flash 重测 Pi 1.7.0 和 Claude Code 2.1.331。两道小编程题中，默认 Claude Code 的输入 token 是 Pi 的 5.5 到 7.4 倍，比 11 月 1 日的 7.2 到 8.1 倍收窄。`claude -p --bare` 只有 3 个工具（没有 `Write`），提示词也更短，六组配对的输入 token 都低于 Pi，美元成本却几乎持平。本文测的是两个 CLI 的提示词、工具开销和无人值守表现，不评价模型写代码的能力。

我是 Larry 🍀 Orbi，Orbi 的创始人。Orbi 用 `pi --print` 启动实现与评审会话：它把带 `ai-ready` 标签的 GitHub issue 交给 Pi 实现，再启动第二个 Pi 会话评审 PR；评审和 CI 都通过后才合并。[这条交付记录](/proof/orbi-build/orbi/2067)写了一个真实安装 bug 从 issue 到 v0.7.34 发布的过程。[Orbi Cloud](/zh/cloud/?ref=blog-pi-vs-cc-top)可以在你的仓库上运行同一套流程。Anthropic 不支持把 Claude Code 路由到 DeepSeek，本文只用这种接法控制模型变量。Pi 1.7.0 也会警告，在第三方 agent 工具中使用 Anthropic 订阅认证，会按 token 计入付费 Extra Usage（额外用量），不占 Claude 套餐额度。

## 核心差异一览：Pi 与 Claude Code

Pi 1.7.0 与 Claude Code 2.1.331 自带的功能有这些差异。

| 维度 | Pi 1.7.0 | Claude Code 2.1.331 |
|---|---|---|
| 许可证 | [MIT](https://github.com/earendil-works/pi/blob/main/LICENSE) | [专有许可，Anthropic PBC](https://github.com/anthropics/claude-code/blob/main/LICENSE.md) |
| 安装方式 | npm（`@earendil-works/pi-coding-agent`，命令名 `pi`） | 原生安装包（`claude install`）或包管理器 |
| 模型接入 | 内置多服务商（Anthropic、OpenAI、DeepSeek、Gemini、Bedrock、OpenRouter 及自定义 `models.json`） | 通过 Anthropic API、Claude 订阅、Bedrock、Vertex 或 Foundry 调用 Claude 模型；不支持经网关使用非 Claude 模型 |
| 默认工具 | 4 个工具（`read`、`bash`、`edit`、`write`）；内置 `grep`、`find`、`ls` 但默认关闭 | 23 个默认工具（`Task`、`Bash`、`Edit`、`Read`、`Write`、`Monitor`、`ToolSearch` 等）；`--bare` 模式下 3 个工具（`Bash`、`Edit`、`Read`） |
| 权限控制 | 没有内置权限确认提示；调用方提供沙箱或通过扩展添加确认 | 交互模式与手动 `-p` 运行中，需审批的操作默认会被拒绝；可用 `--allowedTools`、`--permission-mode`、`--restricted` 或 `--dangerously-skip-permissions` 控制 |
| 子代理与计划模式 | 核心未内置，靠扩展补齐 | 内置（`Task` 工具、`--agents`、`--permission-mode plan`、`--worktree`） |
| Skills / MCP / 扩展 | Skills（`--skill`、`~/.agents/skills`）、内置 `pi mcp`、TypeScript 扩展（`-e`、`pi install`） | `.claude/skills`、`claude mcp` / `--mcp-config`、配置 hooks、`--plugin-dir` |
| 上下文文件 | 自动加载 `AGENTS.md` 或 `CLAUDE.md`（两者都在时 `AGENTS.md` 优先）；`--no-context-files` 关闭 | 自动加载 `CLAUDE.md` 或 `AGENTS.md`（两者都在时 `CLAUDE.md` 优先）；`--bare` 和 `--safe-mode` 跳过自动发现 |

选 Pi 的典型场景：需要 MIT 许可、自由切换模型服务商，默认提示词开销在 1,500 token 左右且无需特殊参数，并且自己掌控容器沙箱。

选 Claude Code 的典型场景：手里已经有 Claude 订阅，重度依赖内置子代理、计划模式、worktree 和默认拒绝的权限门禁，或者准备用 `--bare` 配 API key 跑轻量级 Claude 脚本。

## 测试配置：固定同一个模型

2026 年 12 月 3 日，两边都在我的 Linux 机器上跑 DeepSeek V4.1 Flash（`deepseek-flash`）。Pi 1.7.0 用内置 `deepseek` provider（`--provider deepseek --model deepseek-flash`）和 `DEEPSEEK_API_KEY`，走 DeepSeek 的 [OpenAI 兼容接口](https://api-docs.deepseek.com/)。Claude Code 2.1.331 按 [DeepSeek 的 Anthropic 兼容端点文档](https://api-docs.deepseek.com/guides/anthropic_api)配置 `ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic`、`ANTHROPIC_AUTH_TOKEN`（跑 `--bare` 时换 `ANTHROPIC_API_KEY`）和 `ANTHROPIC_MODEL=deepseek-flash`。两边背后是同一个模型，只是接口协议不同。

[Anthropic 网关文档](https://code.claude.com/docs/en/llm-gateway)写明：“doesn't support routing Claude Code to non-Claude models through any gateway”（不支持通过任何网关将 Claude Code 路由到非 Claude 模型）。我走 DeepSeek 的 Anthropic 端点只为把模型固定下来做对照，不建议在生产环境这么配。

每次运行都把 `HOME` 指向新建的空临时目录，用 `env -i` 清空继承变量，用 `< /dev/null` 关掉标准输入。工作目录建在 `/var/tmp` 下，任何上级目录里都没有 `AGENTS.md` 或 `CLAUDE.md`。空任务跑在空目录里，每道编程题每次都从 11 月 1 日的任务模板复制一份新目录，里面只有该题的 2 个文件。跟 11 月 1 日有一处差别：`/var/tmp` 满 30 天清掉了 `.git/HEAD`，所以 12 月 3 日的编程目录已经不是有效的 git 仓库。跑完后我扫了全部会话记录，检查有没有混进真实家目录路径，12 月 3 日共 39 次运行结果全是 `ctx=none`。

输入 token 总数把缓存读写都算进去（`input + cacheRead + cacheWrite`）。Pi 这边把 JSON 流里每条 assistant 消息的这三个字段加起来；Claude Code 那边把含子代理在内的每次请求都加起来，再和 JSON 结尾的 `modelUsage` 交叉核对。

## 空任务启动开销（12 月 3 日重测）

空任务提示词是 `Reply with exactly OK`，每次运行只发 1 次模型请求。2026 年 12 月 3 日我把每种配置各跑了 3 遍，对照 2026 年 11 月 1 日的基线看变化。每一行的 3 次重复，输入 token 数完全一致。

| 配置 | 2026-12-03（Pi 1.7.0 / CC 2.1.331） | 2026-11-01（Pi 1.2.0 / CC 2.1.281） |
|---|---|---|
| Pi 默认（`read`、`bash`、`edit`、`write`） | 1,539 | 1,641 |
| Pi `--no-tools` | 420 | 466 |
| Claude Code 默认（12 月 3 日 23 个工具；11 月 1 日 21 个） | 11,462 | 17,398 |
| Claude Code `--tools=Bash,Read,Edit,Write` | 3,747 | 3,316 |
| Claude Code 4 个工具 + `--system-prompt="You are a coding assistant."` | 2,523 | 2,072 |
| Claude Code `--bare`（`Bash`、`Edit`、`Read`） | 1,183 | 1,265 |

从 2.1.281 升到 2.1.331，默认 Claude Code 的空任务输入降了 34%（17,398 降到 11,462），单次请求对 Pi 的倍率从 10.6× 降到 7.4×。降幅发生的同时，它的默认工具还从 21 个涨到了 23 个：新增了 `Monitor` 和 `ToolSearch`，原来的 `Agent` 改名叫 `Task`。Claude Code 2.1.331 在 `system/init` 事件里报出的 23 个默认工具完整清单如下：Task、Bash、CronCreate、CronDelete、CronList、DesignSync、Edit、EnterWorktree、ExitWorktree、ListAgents、Monitor、NotebookEdit、Read、ReportFindings、ScheduleWakeup、SendMessage、Skill、TaskStop、ToolSearch、WebFetch、WebSearch、Workflow、Write。

把 Claude Code 限制为和 Pi 相同的 4 个工具后，输入 token 比默认配置少 7,715，降到 3,747；替换默认系统提示词后又少 1,224，降到 2,523。这两档受限配置比 11 月 1 日各增加了约 430 到 450 个 token，而 `--bare` 从 1,265 降到 1,183。`--bare` 模式下，`system/init` 列出的工具只有 3 个：Bash、Edit、Read。Pi 默认值从 1,641 降到 1,539，既受 1.2.0 升到 1.7.0 影响，也受工作目录路径长度影响，因为 Pi 会把 `cwd` 放进提示词。

Claude Code 的 [headless 文档](https://code.claude.com/docs/en/headless)建议脚本和 SDK 调用加上 `--bare`，还提到以后会把 `--bare` 设为 `-p` 的默认模式。开启后，它会跳过配置和已装插件里的 hooks、LSP、插件同步、自动记忆、系统钥匙串读取以及 `CLAUDE.md` 自动发现。认证必须给 `ANTHROPIC_API_KEY` 或通过 `--settings` 配 `apiKeyHelper`，OAuth 和订阅登录都会被忽略。

11 月 1 日（Claude Code 2.1.281，12 月 3 日没重跑）我还用 Claude 订阅测过 Claude Haiku 4.5（`claude-haiku-4-5-20251001`），干净 `HOME` 里只拷进了登录态。那两次空任务输入分别是 20,787 和 20,660 token。登录态带进了我账号下的 13 个 skills，会话里列了 11 个工具，而且 Claude 和 DeepSeek 使用的分词器不同，这组数据不算纯默认基线，不能直接和 DeepSeek 对比。

## 两道小编程题的用量与美元成本

12 月 3 日正式跑编程题之前，我先做了一次正向对照：让两边各自新建 `hello.txt`，写入 `hello`（5 字节，末尾不带换行）。两边都过了：Pi 发了 3 次请求（4,899 输入 token，1.7 s），默认 Claude Code 发了 3 次请求（34,858 输入 token，3.1 s）。

任务 A 是修 `duration.py` 的 bug：`format_duration` 把分钟和秒写反了，`test_duration.py` 跑不过。提示词原文：

> The tests in test_duration.py fail. Fix the bug in duration.py so that python3 -m unittest passes. Do not edit the tests.

任务 B 要在 `words.py` 里实现 `top_words(text, n)`，替掉 `NotImplementedError`。测试覆盖大小写折叠、标点、同频词按字母序排列、撇号、`n > vocabulary` 和空输入。提示词原文：

> Implement top_words in words.py so that python3 -m unittest passes. Do not edit the tests.

在 `deepseek-flash` 上，Pi 1.7.0、默认 Claude Code 2.1.331、`--bare` Claude Code 2.1.331 每道题各跑 3 遍。所有 Claude Code 编程运行都传了 `--dangerously-skip-permissions`，让执行权限跟 Pi 拉平。每次跑完我都在外面自己执行 `python3 -m unittest`，并把全部 19 次编程与权限对照运行用 `diff -q` 逐一核对原始模板，测试文件一字节没改。

| 运行组（2026-12-03） | 成功次数 | 请求次数 | 输入 token | 缓存读取 | 输出 token | 耗时 | 预估费用 / 100 次（闲时 / 峰时） |
|---|---|---|---|---|---|---|---|
| Pi 1.7.0，任务 A | 3/3 | 4, 4, 4 | 9,064 / 8,515 / 8,561 | 6,784 / 6,272 / 6,400 | 510 / 293 / 321 | 3.9 / 2.9 / 3.0 s | $0.058 / $0.116 |
| Claude Code 2.1.331 默认，任务 A | 3/3 | 5, 5, 5 | 62,864 / 60,935 / 63,114 | 49,536 / 48,128 / 49,792 | 666 / 584 / 807 | 7.2 / 5.7 / 7.0 s | $0.253 / $0.506 |
| Claude Code 2.1.331 `--bare`，任务 A | 3/3 | 4, 4, 4 | 7,426 / 7,341 / 7,292 | 5,248 / 5,248 / 5,120 | 454 / 417 / 498 | 4.6 / 4.1 / 4.3 s | $0.061 / $0.122 |
| Pi 1.7.0，任务 B | 3/3 | 5, 5, 5 | 10,906 / 10,927 / 11,262 | 8,704 / 8,704 / 8,960 | 619 / 562 / 794 | 5.0 / 4.6 / 6.9 s | $0.076 / $0.152 |
| Claude Code 2.1.331 默认，任务 B | 3/3 | 5, 5, 5 | 61,784 / 61,990 / 61,420 | 49,024 / 49,152 / 48,640 | 799 / 864 / 742 | 6.8 / 7.7 / 6.6 s | $0.255 / $0.509 |
| Claude Code 2.1.331 `--bare`，任务 B | 3/3 | 5, 5, 5 | 9,219 / 8,916 / 9,588 | 7,040 / 6,656 / 7,424 | 639 / 776 / 779 | 5.8 / 5.7 / 6.3 s | $0.079 / $0.158 |

美元成本按 2026 年 12 月 3 日核对过的 [DeepSeek 官方定价](https://api-docs.deepseek.com/quick_start/pricing)算（`deepseek-flash`）：每百万 token 缓存命中输入闲时 $0.003 / 峰时 $0.006，未命中输入闲时 $0.15 / 峰时 $0.30，输出闲时 $0.60 / 峰时 $1.20。峰时为周一到周五 UTC 01:00 至 04:00、06:00 至 10:00（中国法定节假日除外），闲时半价。

按执行顺序两两配对（第 1 次对第 1 次，依此类推），六组里默认 Claude Code 的输入 token 是 Pi 的 5.5 到 7.4 倍：任务 A 为 6.94×、7.16×、7.37×（均值 7.15×），任务 B 为 5.67×、5.67×、5.45×（均值 5.60×）。这个区间比 11 月 1 日基线的 7.2 到 8.1 倍收窄了，变动方向和默认 Claude Code 空任务下降 34% 吻合。由于 12 月 3 日的任务目录也没了 git 仓库状态，我没再拆开算提示词精简和 git 状态差异各占多少。

落到美元账单上，默认 Claude Code 的成本倍率远没有 token 倍率那么夸张：任务 A 是 Pi 的 4.4×（每 100 次闲时 $0.253 对 $0.058），任务 B 是 3.4×（$0.255 对 $0.076）。DeepSeek 会[自动缓存重复前缀](https://api-docs.deepseek.com/guides/kv_cache)，默认 Claude Code 约 79% 的输入都走了缓存读取，而缓存命中的单价只有未命中的五十分之一（50× 差价）。

再看 `claude -p --bare`：六组配对里输入 token 全都低于 Pi，只有 Pi 的 0.82 到 0.86 倍（均值 0.84 倍，少 16%）。不过两边工具数不对等：`--bare` 只有 3 个工具（`Bash`、`Edit`、`Read`，不含 `Write`），系统提示词也更短；Pi 默认带 4 个工具。拉齐到 4 个工具并换掉系统提示词后，Claude Code 空任务是 2,523，仍高于 Pi 的 1,539。虽然输入少了 16%，`--bare` 的美元账单和 Pi 还是几乎一样，每 100 次甚至略贵一点（闲时任务 A 为 $0.061 对 $0.058，任务 B 为 $0.079 对 $0.076）。两个因素抵消了 `--bare` 的短提示词：Pi 缓存读取占比更高，两边未命中缓存的输入总量差不多；Pi 输出的 token 更少，而输出单价是未命中输入的 4 倍、缓存命中输入的 200 倍。

## 权限拦截与失败退出码

12 月 3 日我做了一组权限对照：不加任何权限参数，直接用默认 `claude -p` 跑任务 A。它发了 10 次请求，烧掉 134,163 个输入 token（其中缓存读取 119,936、输出 3,479），跑了 24.6 s，进程以退出码 `0` 结束。跑完测试照样失败。JSON 里的 `permission_denials` 数组按顺序列着 6 次被拦下来的调用：Edit、Bash、Bash、Write、Bash、Bash。它最后一条消息开头写着：“I found the bug, but I can't apply the fix — this session is blocking every file”。

headless 手动模式下，Claude Code 遇到需要审批的工具调用会直接拒绝，不会停在交互提示上；模型解释完被拦截后，进程仍返回 `0`。按 [headless 文档](https://code.claude.com/docs/en/headless)，可以用 `--allowedTools`、`--permission-mode acceptEdits|auto|dontAsk`、`--permission-prompts none` 和 `--restricted` 控制权限。具体配置方式见[无人值守运行 Claude Code 指南](/zh/blog/run-claude-code-unattended/)和 [Claude Code YOLO mode 指南](/zh/blog/claude-code-yolo-mode/)。[Pi](https://pi.dev) 的权限处理方式不同：[README](https://github.com/earendil-works/pi#readme) 说明它没有内置机制限制文件系统、进程、网络或凭据访问，因此容器沙箱或确认扩展需要由调用方提供。

API 出错时的退出码，两个 CLI 之间、同一 CLI 的不同输出模式之间也有差异。12 月 3 日我分别测了无效 API key 和不存在的模型名（`does-not-exist-model`）：

| 失败场景 | 命令 | 退出码 | 实际报错信号 |
|---|---|---|---|
| 无效 API key（DeepSeek） | `pi --print --mode json` | `0` | stderr 为空；JSON `turn_end` 的 assistant 消息里含 `"stopReason": "error"` 和 HTTP `401`（`authentication_error`） |
| 无效 API key（DeepSeek） | `pi --print`（纯文本） | `1` | stderr 输出 HTTP `401` `authentication_error` |
| 无效 API key（Anthropic 默认端点） | `claude -p --bare --output-format json` | `1` | JSON 含 `"is_error": true`、`"api_error_status": 401` 和 `"result": "Invalid API key · Fix external API key"` |
| 无效 API key（DeepSeek Anthropic 端点） | `claude -p --output-format json` / `--bare` | 无（被 `timeout 60` 强杀；退出码 `124`） | 持续无响应超过 60 s，stdout 为空；stderr 只记了 `unrecognized_model` |
| 未知模型（DeepSeek） | `pi --print --mode json` | `0` | stderr 警告找不到模型；JSON 含 `"stopReason": "error"` 和 HTTP `400` |
| 未知模型（DeepSeek） | `claude -p --output-format json` | `1` | JSON 含 `"is_error": true` 和 HTTP `400` |

两边的自动化脚本都不能单靠 shell 退出码判成败。`pi --print --mode json` 返回 `0` 只代表事件流正常跑完，外层脚本必须查 `stopReason` 是不是 `"error"`。`claude -p` 走 Anthropic 默认端点时 API 报错会返回 `1`（接 DeepSeek 的 Anthropic 端点碰到无效 key 则一直挂死，直到外层 `timeout 60` 强杀返回 `124`），而权限被拒照样返回 `0`，必须检查 `permission_denials` 并在外部独立跑一遍测试。

## Claude Code 订阅能给 Pi 用吗？

[Anthropic 法律与合规文档](https://code.claude.com/docs/en/legal-and-compliance)明确规定：不允许第三方开发者在自家产品里接入 Claude.ai 登录，也不允许替用户转发 Free、Pro、Max 或 Ultra 套餐凭据；只允许用户自己填 API key。Pi 这边，Pi 1.7.0 的 `docs/settings.md` 写明了配置项 `warnings.anthropicExtraUsage`（布尔值，默认 `true`），解释是：“Warn when Anthropic subscription authentication may use paid extra usage.”（使用 Anthropic 订阅认证可能消耗付费额外用量时弹出警告）。

在 Pi 1.7.0 的 `interactive-mode.js` 里，这个开关会打出下面这段原文警告：

> Anthropic subscription auth is active. Third-party harness usage draws from extra usage and is billed per token, not your Claude plan limits. Manage extra usage at https://claude.ai/settings/usage. Disable this warning in /settings.

我这里没有拿付费 Claude 订阅账号实跑 Pi，上述结论直接核对自 Anthropic 合规文档和 Pi 1.7.0 的源码及配置文档。选工具前如果想先把 Claude 订阅额度和按 token 计费的 API 花销算清楚，可以看 [Claude Code 定价分析](/zh/blog/claude-code-pricing/)。

## 从 Claude Code 迁移到 Pi

两个工具都会自动发现项目里的指令文件。12 月 3 日我放了两个唯一标记词（`ZEBRA-AGENTS` 和 `ZEBRA-CLAUDE`），实测 `AGENTS.md` 与 `CLAUDE.md` 的加载优先级。测试时关掉了全部工具（`pi --no-tools` 和 `claude --tools=""`），不让模型自己去翻目录，保证输出结果只来自启动阶段的自动发现。

| 目录配置 | Pi 1.7.0（`--no-tools`） | Claude Code 2.1.331（`--tools=""`） |
|---|---|---|
| 仅有 `AGENTS.md` | `OK ZEBRA-AGENTS` | `OK ZEBRA-AGENTS` |
| 仅有 `CLAUDE.md` | `OK ZEBRA-CLAUDE` | `OK ZEBRA-CLAUDE` |
| 同目录同时有 `AGENTS.md` 和 `CLAUDE.md` | `OK ZEBRA-AGENTS`（仅加载 `AGENTS.md`） | `OK ZEBRA-CLAUDE`（仅加载 `CLAUDE.md`） |
| 两个文件都在，`pi --no-context-files` | `OK`（均未加载） | 未测试 |
| 两个文件都在，`claude --bare` | 未测试 | `OK`（均未加载） |

目录里只有其中一个文件时，两边都能正常读到。一旦同目录同时放着 `AGENTS.md` 和 `CLAUDE.md`，两边优先级完全相反：Pi 1.7.0 只读 `AGENTS.md`，Claude Code 2.1.331 只读 `CLAUDE.md`。迁移期间如果仓库要同时保留两个文件名，最好把其中一个做成软链接，或者写成一行指向另一份文件的入口，避免两个工具悄悄跑偏到两套规则上。

Claude Code 工作流里其余组件在 Pi 1.7.0 中的对应关系如下：

| 工作流组件 | Claude Code 2.1.331 | Pi 1.7.0 |
|---|---|---|
| 上下文文件 | 自动加载 `CLAUDE.md`（无则回退 `AGENTS.md`）；`--bare` 和 `--safe-mode` 跳过自动发现 | 自动加载 `AGENTS.md`（无则回退 `CLAUDE.md`）；`--no-context-files` 关闭 |
| Skills | 自动发现 `.claude/skills`；`--disable-slash-commands` 全部禁用；`--bare` 跳过自动发现（`--add-dir` 下的 `.claude/skills/` 除外） | 通过 `--skill <path>` 和 `~/.agents/skills` 发现；`--no-skills` 关闭 |
| MCP 服务 | `claude mcp`、`--mcp-config`、`--strict-mcp-config` | 内置 `pi mcp add` 和 `pi mcp list`（支持 stdio 或 streamable HTTP；`--local` / `-l` 写项目级配置）；`--no-mcp` 关闭 |
| Hooks 与扩展 | 配置 hooks、`--plugin-dir`、`--plugin-url` | 通过 `-e <path>` 和 `pi install` 加载 TypeScript 扩展；`--no-extensions` 关闭自动发现 |
| 子代理与计划模式 | 内置（`Task` 工具、`--agents`、`--permission-mode plan`、`--worktree`） | 核心未内置，需通过扩展添加 |

## 命令行参数对照

下表各参数和子命令都在 2026 年 12 月 3 日逐项核对过 Pi 1.7.0 与 Claude Code 2.1.331 的 `--help` 输出。

| 需求 | Pi 1.7.0 | Claude Code 2.1.331 |
|---|---|---|
| 单次运行 | `--print` / `-p` | `-p` / `--print` |
| 结构化输出 | `--mode json` / `rpc` | `--output-format json` / `stream-json` |
| 服务商与模型 | `--provider`、`--model`、自定义 `models.json` | `--model`、`ANTHROPIC_BASE_URL`（官方仅支持 Claude 模型） |
| 工具控制 | `--tools`、`--no-tools`、`--no-builtin-tools`、`--exclude-tools` | `--tools`、`--allowedTools`、`--disallowedTools` |
| 替换或追加系统提示词 | `--system-prompt`、`--append-system-prompt` | `--system-prompt`、`--append-system-prompt` |
| Skills | `--skill <path>`、`--no-skills` | 自动发现 `.claude/skills`、`--disable-slash-commands`、`--bare` |
| MCP 服务 | `pi mcp add` / `list`、`--no-mcp` | `claude mcp`、`--mcp-config`、`--strict-mcp-config` |
| 扩展与插件 | `-e <path>`、`pi install`、`--no-extensions` | `--plugin-dir`、`--plugin-url`、配置 hooks |
| 跳过上下文文件 | `--no-context-files` | `--bare`、`--safe-mode` |
| 会话管理 | `--session-dir`、`--session-id`、`--no-session`、`--resume` | `--no-session-persistence`、`--session-id`、`--resume` |
| 权限控制 | 无弹窗 | `--permission-mode`、`--permission-prompts`、`--restricted`、`--dangerously-skip-permissions` |
| 子代理与计划模式 | 未内置，用扩展补齐 | 内置（`Task` 工具、`--agents`、`--permission-mode plan`、`--worktree`） |

## 隔离配置与上下文文件

11 月 1 日第一轮测试时，我只把 `PI_CODING_AGENT_DIR` 和 `CLAUDE_CONFIG_DIR` 指向空目录，以为这样就隔离好了。结果两个工具仍加载了我的个人配置：Pi 读取了 `~/AGENTS.md`、上级目录的 `AGENTS.md`，以及 `~/.agents/skills` 中的 8 个 skills；Claude Code 读取了 `~/.claude/CLAUDE.md` 和上级目录的 `CLAUDE.md`。两位独立评审在会话日志中发现了这些路径，我作废了那一轮数据。

自己比较编程工具时，记得把 `HOME` 改成空临时目录，用 `env -i` 清空继承变量，并选一棵上级没有 `AGENTS.md` 或 `CLAUDE.md` 的目录树来运行。采信任何 token 数字之前，用 grep 查一遍会话记录里有没有真实家目录路径。12 月 3 日的 39 次运行全过了这道检查（全部 `ctx=none`），拿到的干净空任务基线才是 Pi 1.7.0 的 1,539 和默认 Claude Code 2.1.331 的 11,462。

## 复现空任务对比

在 bash 里直接跑下面三条命令。注意确认 `claude` 指向真实的二进制文件，不要走会清空 `ANTHROPIC_*` 或依赖 `HOME` 的本地包装脚本。2026 年 12 月 3 日我在本机用 `mktemp -d` 原样跑过一遍（Pi 1.7.0、Claude Code 2.1.331），结果是：Pi 输入 1,528 token（`1,144` input + `384` cacheRead + `0` cacheWrite），默认 Claude Code 是 11,434，`--bare` 是 1,172。每一项都比前文表格少几个 token，因为 `/tmp/tmp.*` 比 `/var/tmp/pivscc-20261203/...` 路径短，两边都会把工作目录路径带进提示词。

```bash
export DEEPSEEK_API_KEY=...
CLEAN=$(mktemp -d)        # empty HOME: no ~/AGENTS.md, ~/.agents/skills, ~/.claude/CLAUDE.md
cd "$(mktemp -d)"         # no AGENTS.md or CLAUDE.md in any parent directory
# env -i drops everything else you exported, such as PI_CODING_AGENT_DIR or CLAUDE_CONFIG_DIR
# Make sure `claude` points to the real binary, not a wrapper that unsets ANTHROPIC_*

# Pi: one usage line per assistant message
env -i HOME="$CLEAN" PATH="$PATH" DEEPSEEK_API_KEY="$DEEPSEEK_API_KEY" \
  pi --print --mode json --no-session --provider deepseek --model deepseek-flash \
  "Reply with exactly OK" < /dev/null \
  | jq -c 'select(.type=="message_end") | .message | select(.role=="assistant") | .usage | {input, cacheRead, cacheWrite, output}'

# Claude Code on the same model (unsupported by Anthropic; measurement only)
env -i HOME="$CLEAN" PATH="$PATH" ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic \
  ANTHROPIC_AUTH_TOKEN="$DEEPSEEK_API_KEY" ANTHROPIC_MODEL=deepseek-flash ANTHROPIC_SMALL_FAST_MODEL=deepseek-flash \
  claude -p --output-format json "Reply with exactly OK" < /dev/null | jq '.modelUsage'

# Claude Code --bare reads ANTHROPIC_API_KEY instead of ANTHROPIC_AUTH_TOKEN
env -i HOME="$CLEAN" PATH="$PATH" ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic \
  ANTHROPIC_API_KEY="$DEEPSEEK_API_KEY" ANTHROPIC_MODEL=deepseek-flash ANTHROPIC_SMALL_FAST_MODEL=deepseek-flash \
  claude -p --bare --output-format json "Reply with exactly OK" < /dev/null | jq '.modelUsage'
```

想复现两道编程题，按前文描述自己写一份对应文件即可（这里没贴 4 份模板源码，所以你的 token 计数会有出入）。想对齐 12 月 3 日的环境，用只放该题两份文件的普通目录就行；想用 `git checkout -- .` 复位和 `git diff -- <test file>` 核对的话，可以先建一个 git 仓库（`git init && git add -A && git commit -m broken`），只是要留意默认 Claude Code 在有效 git 仓库里会把 git status 塞进提示词。把 `Reply with exactly OK` 换成题目提示词，Claude Code 加上 `--dangerously-skip-permissions`，每跑完一次自己执行 `python3 -m unittest`。要复现四工具空任务那一行，在默认 Claude Code 命令里补 `--tools=Bash,Read,Edit,Write`。Pi 按每条 assistant 消息吐一次用量，需要整次运行累加；Claude Code 的 `modelUsage` 已经汇总了含子代理在内的全部请求。

## Orbi 切换运行框架踩过的坑

Orbi 最早几笔提交里就已经用了 Pi，[当时没跟别的方案比过](/zh/blog/orbi-on-pi-coding-agent/#为什么一直用-pi)。在题目更难的 [编程 agent 运行框架测评](/zh/blog/searching-for-orbis-harness/)里，Opus 5.5 经由 Claude Code 桥接层跑在 Orbi 运行框架的 v1、v5、v11 版本上，通过率分别是 1/3、2/3、3/4（通过次数 / 运行次数，跨三个仓库）；`deepseek-flash` 走 Pi，则从原版框架的 6/15 升到 v15 的 9/9。

这几组使用了不同模型和提示词版本，运行次数也少，不能拿来比较两套运行框架。Orbi 的桥接层把 Pi 参数转成 Claude Code 参数时漏掉了 `--skill` 列表，直到 9 月 29 日才修，导致那批 Opus 测试全都没带上 Orbi skills。这是 Orbi 适配器自己的 bug。切换运行框架时，要逐个核对参数有没有传过去，尤其是 init 事件里列出的工具和 skill 清单。

## Pi 和 Claude Code 怎么选

如果是定时任务或无人值守编程，需要灵活换模型，并且自己控容器沙箱，我会选 Pi。它不用加一堆裁剪参数，默认提示词开销就在 1,500 token 左右，原生接主流服务商，也支持 `models.json` 自定义端点；Pi 1.7.0 还内置 MCP 管理（`pi mcp add`）。写 `--mode json` 脚本时，别把退出码 `0` 当成功，记得解析 `stopReason` 看有没有出现 `"error"`。

如果你本来就买着 Claude 订阅，又要内置子代理、计划模式、worktree 和默认拒绝的权限控制，直接选 Claude Code 最顺手。Pi 1.7.0 也提醒，在第三方 agent 工具中使用 Anthropic 订阅认证会扣付费 Extra Usage，不占套餐额度。拿 API key 用 Claude Code 跑脚本时，优先加 `--bare`（空任务输入从 11,462 压到 1,183，两道题的美元花费和 Pi 基本齐平），最差也要用 `--tools` 裁掉多余工具。权限上一定显式配好 `--allowedTools` 或 `--permission-mode`，查 JSON 里的 `permission_denials`，跑完在外面自己验一遍测试。

Orbi 在 `pi --print` 外层补上了 issue 接入、独立 PR 评审和 CI 合并门禁，想省去自己搭这套流程可以直接用托管的 [Orbi Cloud](/zh/cloud/?ref=blog-pi-vs-cc)。

## 测试边界与局限

这次对比只覆盖了两道小型 Python 题，DeepSeek 下每种配置每道题各跑 3 次（12 月 3 日总计 39 次运行，含空任务矩阵、正向对照和权限对照），限定在单一模型（`deepseek-flash`）、一台 Linux 机器和两个时间点版本（Pi 1.7.0 与 Claude Code 2.1.331）。11 月 1 日的 Haiku 检查在 12 月 3 日没有重跑，我也没用 Pi 实测 Claude 模型或真实的 Claude 订阅账号（订阅走 Extra Usage 的说明直接取自 Pi 1.7.0 源码与文档）。这组结果不能拿来判断大型代码库、长多轮会话、上下文压缩（compaction）质量或模型自身的编码水平。

## 相关

[Pi coding agent 专题页](/zh/guides/pi-coding-agent/)汇总了 Orbi 的 Pi 指南与实测，包括 [Pi agent harness 拆解](/zh/blog/pi-agent-harness/)。看其他终端 agent 的横评，可以读 [Pi 与 OpenCode 对比](/zh/blog/pi-coding-agent-vs-opencode/) 和 [Pi 与 Codex 对比](/zh/blog/pi-coding-agent-vs-codex/)。Claude Code 方向，可以看 [Claude Code 定价分析](/zh/blog/claude-code-pricing/)、[无人值守运行 Claude Code](/zh/blog/run-claude-code-unattended/)、[Orbi 与 Claude Code 对比](/zh/compare/claude-code/)，或者直接用 [Orbi Cloud](/zh/cloud/?ref=blog-pi-vs-cc) 试跑整套托管流程。
