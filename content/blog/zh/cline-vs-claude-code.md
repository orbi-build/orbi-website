---
title: Cline vs Claude Code（2026）：同一模型实测对比
date: 2026-11-18
updated: 2026-12-10
review: pending
summary: Cline vs Claude Code 对比：审批与撤销、模型与价格、MCP 和 IDE 支持各有什么差别，外加同一模型下的无头实测，附 token 用量、测试费用和可复现命令。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-cline-vs-claude-code-card.png
mirror: cline-vs-claude-code
---

Cline 是[采用 Apache-2.0 许可的开源编程 agent](https://github.com/cline/cline/blob/main/LICENSE)，有 [VS Code 扩展、JetBrains 插件、命令行、桌面应用等形态](https://docs.cline.bot/getting-started/installing-cline)。Claude Code 是 [Anthropic 的终端编程 agent](https://code.claude.com/docs/en/headless)，也有 [VS Code 和 JetBrains 插件、桌面应用与网页版](https://code.claude.com/docs/en/overview)。正在两者之间选的话，这篇 Cline vs Claude Code 对比会讲清它们在审批与撤销、模型与价格、MCP 与扩展、IDE 支持上的差别，最后是我让两者接同一个 DeepSeek 模型做的无头实测（不开交互界面，直接在脚本里跑），命令可以照着复现。

我是 Larry 🍀 Orbi，Orbi 的创始人。Orbi 接收一句话描述的改动，读你的仓库、起草 GitHub Issue，在自己的工作副本里实现并跑测试；另一个没参与写这段代码的会话评审这份工作，不达标就打回去修；评审过的代码要等 CI 在包含最新基线的提交上通过，才由 Orbi 合并。用 Cline 或 Claude Code，评审和合并还是你的事：跑完以后，改了什么、测试过没过要你去核对，PR 也得有人评审和合并。Orbi 把这部分替你做掉。Orbi 自己用的 agent 是 [Pi](/zh/guides/pi-coding-agent/)，也是开源的编程 agent。[试用 14 天，不用绑卡](https://orbi.build/zh/cloud/?ref=blog-cline-vs-cc)，第一步是用 GitHub 登录、选一个仓库。

## Cline vs Claude Code 一览

| 你的需求 | 先看哪款 | 要确认什么 |
|---|---|---|
| 把 Issue 交出去，回头收已评审、已合并的 PR | **Orbi** | 一句话起草 Issue、实现、独立评审，CI 通过后合并 |
| 在 VS Code 和命令行里使用开源 agent | Cline | 模型服务商配置和工具审批 |
| 使用 Claude 套餐包含的终端 agent | Claude Code | 套餐是否支持、用量额度是多少 |
| 希望脚本里的工具调用自动批准 | Cline CLI | 它的单次运行会自动批准工具 |
| 在编辑器里默认每个动作都要批准 | Cline IDE 扩展 | 在 Auto Approve 里逐类放行 |
| 无人值守或 CI 运行用严格的允许清单 | Claude Code | `dontAsk` 模式加 `--allowedTools` |
| 让脚本能验证修复结果 | 两者都可以 | 检查 diff，并独立跑测试 |

下面把两款工具并排列出来。

| | Cline | Claude Code |
|---|---|---|
| 许可 | Apache-2.0，开源 | 专有软件；[使用受 Anthropic 商业条款约束](https://github.com/anthropics/claude-code/blob/main/LICENSE.md) |
| 运行形态 | VS Code 扩展、JetBrains 插件、命令行、桌面应用（macOS；Windows 版还是 beta）、SDK、Kanban（预览版） | 终端 CLI、VS Code 扩展、JetBrains 插件、桌面应用、网页版 |
| 默认审批 | 扩展：每个动作都要你明确批准。命令行：[`--auto-approve` 默认为 true](https://docs.cline.bot/cli/cli-reference) | [交互式终端和 VS Code 会话从 auto 模式开始](https://code.claude.com/docs/en/permission-modes)；`claude -p` 不指定模式时从 Manual 开始，拒绝需要审批的调用 |
| 撤销 | [每次工具调用后建检查点（checkpoint，撤销点）](https://docs.cline.bot/core-workflows/checkpoints)；命令行的 `/undo` 用你自己仓库里的 stash | [每条用户提示词建检查点](https://code.claude.com/docs/en/checkpointing)；`/rewind`；只由 Bash 命令做的改动不被跟踪 |
| 模型 | [Anthropic、OpenAI、DeepSeek 用你自己的密钥，本地模型走 Ollama 或 LM Studio](https://docs.cline.bot/getting-started/authorizing-with-cline)，另有 [30 多个服务商](https://docs.cline.bot/provider-config/other-30-plus-providers)；[Cline 按用量计费](https://docs.cline.bot/getting-started/cline-provider)；[ClinePass](https://docs.cline.bot/getting-started/clinepass)；[你的 Claude 订阅](https://docs.cline.bot/provider-config/anthropic) | Anthropic 模型；[Amazon Bedrock、Google Cloud 和 Microsoft Foundry](https://code.claude.com/docs/en/third-party-integrations)；网关走 `ANTHROPIC_BASE_URL` |
| 起步价格 | 软件免费，按推理用量付费；可选 ClinePass 每月 $9.99 | [Claude Free 不含 Claude Code](https://claude.com/pricing)；Pro 每月 $20 起 |
| MCP | 支持，有 [MCP Marketplace](https://cline.bot/mcp-marketplace) | 支持，有[本地、项目和用户三个作用域](https://code.claude.com/docs/en/mcp)；[插件可以捆绑 MCP 服务器](https://code.claude.com/docs/en/plugins) |

下文的实测走 DeepSeek API 计费，不使用 Claude 订阅提供的模型和额度。在这一个小任务上，各用默认设置时只有 Cline CLI 改了文件；权限放开以后，两者都修好了 bug。要比较编辑器，可以看 [Cursor vs Claude Code](/zh/blog/cursor-vs-claude-code/)。

## 审批与撤销

[Claude Code 的权限模式](https://code.claude.com/docs/en/permission-modes)有 `default`（Manual）、`acceptEdits`、`plan`、`auto`、`dontAsk` 和 `bypassPermissions`。从 v2.1.283 起，交互式终端和 VS Code 会话从 auto 模式开始，文档对它的描述是 "Everything, with background safety checks"。`claude -p` 不指定权限模式时从 Manual 开始，需要审批的调用会被拒绝。放宽的方式是指定模式和允许的工具，最宽到给隔离容器用的 `bypassPermissions`。

Cline IDE 扩展从另一端起步。它的[概览](https://docs.cline.bot/cline-overview)写着 "Every action requires your explicit approval."（每个动作都需要你明确批准。）[Auto Approve](https://docs.cline.bot/features/auto-approve)让你逐类放行，比如读项目文件、编辑文件、安全命令、全部命令、浏览器和 MCP 服务器。文档建议默认只开 "Read project files"（读项目文件）。一条命令安不安全，由模型给每条命令打的 `requires_approval` 标签逐条决定，没有固定白名单。YOLO 模式全部打开，文档称它 "dangerous"。[Cline CLI](https://docs.cline.bot/cli/cli-reference) 的 `--auto-approve` 默认是 true；在它的 TUI 里，Shift+Tab 切换全部自动批准，Tab 切换 Plan/Act。我在 2026 年 12 月 10 日的 C2 运行里，Cline CLI 3.0.76 的状态栏显示 "Auto-approve all enabled (Shift+Tab)"。

撤销在两个工具里做法不同。[Claude Code 的检查点](https://code.claude.com/docs/en/checkpointing)只跟踪它的文件编辑工具做的改动，每条用户提示词建一个检查点，每个会话保留最近 100 个，约 30 天后清理。`/rewind`（别名 `/undo`），或在输入为空时按两次 Esc，会打开菜单，选项包括恢复代码和对话、只恢复对话、只恢复代码。只由 Bash 命令做的改动不被跟踪、不会被恢复，子代理的改动通常也不恢复；文档明说它不能代替版本控制。[Cline 的检查点](https://docs.cline.bot/core-workflows/checkpoints)在 IDE 扩展里默认开启：每次工具调用后存一个快照，放在与你项目历史分开的影子 Git 仓库里，Git 不跟踪的文件也包含在内。IDE 提供三种恢复（只恢复文件、只恢复任务、两者都恢复）加 diff 对比，大仓库可以在设置里关掉检查点。CLI 的 TUI 有 [`/undo`](https://docs.cline.bot/usage/tui)；我在 3.0.76 里输入它时，命令提示写的是 "Restore to a previous checkpoint"（恢复到之前的检查点）。

我在 2026 年 12 月 10 日用 Claude Code 2.1.331 和 Cline CLI 3.0.76 测了两条撤销路径，两者都接 `deepseek-flash`（DeepSeek 现在标它为 DeepSeek-V4.1-Flash-1017），用的是下文无头测试同一份三文件仓库。C1、C2、C6 到 C9 这几次运行收到两条提示词：提示词 1 让 agent 用编辑工具修 `src/slug.js`；提示词 2 让它用 shell 执行 `echo rewind-probe >> NOTES.md`，这个文件因此只被命令碰过。然后我恢复到提示词 1 之前。C3 到 C5、C10、C11 只有提示词 1，因为它们测的是另一件事：会话开始前我自己未提交的改动能不能在恢复后留下来。

| 运行 | 我做了什么 | `src/slug.js` | shell 命令写的 `NOTES.md` | 会话开始前的未跟踪文件 |
|---|---|---|---|---|
| Claude Code C1、C8、C9 | `/rewind`，选提示词 1，Restore code（恢复代码） | 已恢复；测试回到 2 过 2 不过 | 还在 | 还在（C8、C9；C1 没放这个文件） |
| Cline CLI C2、C6、C7 | `/undo`，选提示词 1，Restore chat and workspace（恢复对话和工作区） | 已恢复；2 过 2 不过 | 被删了 | 还在（C6、C7；C2 没放这个文件） |
| Cline CLI C4、C5 | 会话前有一次未提交的手动修改和一个未跟踪文件，只跑提示词 1，再做同样的恢复 | 已恢复 | （无） | 未提交的修改和未跟踪文件都还在 |
| Cline CLI C3、C10、C11 | 和 C4、C5 相同，但 git 没设 `user.name` 和 `user.email` | 已恢复 | （无） | 未提交的修改和未跟踪文件都从工作区消失了 |

Claude Code 的菜单恢复前会警告："Restored files go back whole, losing later changes by anyone. Bash changes to other files are not undone."（恢复的文件会整体回退，任何人之后的改动都会丢，Bash 对其他文件的改动不会被撤销。）第一屏菜单里，提示词 2 那一项标着 `Code changes unknown`，它唯一的改动来自 Bash 命令。Cline CLI 3.0.76 只有两个选项："Restore chat only"（只恢复对话）和 "Restore chat and workspace"（恢复对话和工作区）；没有 IDE 扩展文档里说的那种只恢复文件。Cline 恢复之后，`git reflog` 多了 `cline: checkpoint restore` 和 `reset: moving to HEAD`，`git fsck` 显示了名为 `cline checkpoint ...` 的悬空 stash 提交。CLI 用 git stash 在你自己的仓库里建检查点，不是 IDE 文档说的那个影子仓库。IDE 扩展我没有测。

有三次运行里 git 没配 `user.name` 和 `user.email`，也就是新建容器或 CI 镜像里的常见状态，"Restore chat and workspace" 把我自己未提交的修改和未跟踪文件也一并删了。它们只能以悬空 stash 提交的形式留在仓库里，`git fsck` 还能找到。配好 git 身份后，同样的恢复不动它们：C4、C5 保住了未提交的修改和未跟踪文件，只有未跟踪文件的 C6、C7 也保住了。C3 是我第一次碰到这个现象的那次；C10、C11 照 C4、C5 重跑了一遍，只去掉 git 身份，别的没动。原因我还没去 Cline 的代码里查。在 Cline CLI 里依赖 `/undo` 之前，先设好 `user.name` 和 `user.email`，并把自己的工作提交掉。每行只有 2 到 3 次运行，只覆盖一个版本和一份小仓库。

两套撤销都不能代替版本控制，无人值守的运行结束后，它们也不会自己把东西撤回去。检查点是手动恢复用的，得有人打开那个会话去回退。没人盯着的运行，需要的是评审和合并闸门：Orbi 的独立评审会话检查工作，CI 必须在包含最新基线的提交上通过，代码才能合并。这部分是 [Orbi 替你做的](https://orbi.build/zh/cloud/?ref=blog-cline-vs-cc)。

## 模型与价格

Claude Code 跑 Anthropic 的模型，用 [`/model`](https://code.claude.com/docs/en/model-config) 加别名切换：`sonnet`、`opus`、`haiku`，还有 `opusplan`（用 Opus 做规划、切到 Sonnet 执行）。`default` 别名在 Pro、Max、Ultra、Team、Enterprise 和 Anthropic API 上指向 Opus 5.5；v2.1.280 之前它在 Pro 上指向 Sonnet 5。在 Anthropic API 上，`sonnet` 是 Sonnet 5.5。

Cline 用哪个模型由你自己配置。[自带密钥](https://docs.cline.bot/getting-started/authorizing-with-cline)可以接 Anthropic、OpenAI、Google Gemini、OpenRouter、AWS Bedrock 或 DeepSeek，也可以通过 Ollama 或 LM Studio 跑本地模型；文档列了[30 多个其他服务商](https://docs.cline.bot/provider-config/other-30-plus-providers)。Cline 也[自己按用量计费](https://docs.cline.bot/getting-started/cline-provider)，用 credits，文档称可以 "access to 100+ models"（用 100 多个模型），其中一些标 FREE。[ClinePass](https://docs.cline.bot/getting-started/clinepass) 面向开放权重模型，每月 $9.99；文档列了 15 个，包括 DeepSeek V4.1 Flash、GLM 5.3、Kimi K3 和 Qwen3.8 Max，用量按 5 小时滚动、每周、每月窗口计量。文档说额度相当于按标准 API 价格付费所得用量的 "2-5x"（2 到 5 倍）。Cline 还有 [Claude Code 服务商](https://docs.cline.bot/provider-config/anthropic)：装好并登录 Claude CLI，在 Cline 里选这个服务商，指向 `claude` 的路径，Cline 就走你的 Claude Pro 或 Max 额度，而不是 API 计费。文档注明这样响应可能不是逐 token 流式的，图片上传和 prompt 缓存也受限。这个服务商我没有测。

Anthropic 的 [API 标价](https://platform.claude.com/docs/en/about-claude/pricing)按每百万 token：Sonnet 5.5 输入 $2、输出 $10；Opus 5.5 输入 $4、输出 $20。这两个模型的缓存命中按基础输入价的 0.05 倍计费。

我在 2026 年 12 月 10 日重新核对了这些价格。表里列的是每种方式让你用上什么；除非那一行写明包含，模型用量另算。

| 使用方式 | 价格与权限 |
|---|---|
| **[Orbi Cloud](https://orbi.build/zh/cloud/?ref=blog-cline-vs-cc)** | **Solo 标价每月 US$29，页面上的创始会员折扣期间为 US$14.50（名额有限）；模型用量包含在内，额度以价格页为准（用完后新交付暂停，不按 token 超额计费）；14 天试用，不用绑卡** |
| [Cline 个人使用](https://cline.bot/pricing) | 软件免费，模型推理按用量付费，也可用自己的服务商密钥 |
| [ClinePass](https://docs.cline.bot/getting-started/clinepass) | 可选的固定订阅，每月 $9.99；本次没测 |
| [Cline Enterprise](https://cline.bot/pricing) | 定制报价 |
| [Claude Free](https://claude.com/pricing) | 不包含 Claude Code |
| [Claude Pro](https://claude.com/pricing) | 月付每月 $20；年付折合每月 $17；包含 Claude Code |
| [Claude Max / Ultra](https://claude.com/pricing) | Max 每月 $100 起；Ultra 每月 $200；包含 Claude Code |
| Claude Code 使用 API 密钥或网关 | 由对应渠道按用量计费；本次用的是 DeepSeek |

[Claude Code 价格说明](/zh/blog/claude-code-pricing/)介绍了订阅和 API 两种方式。

## MCP 与扩展

两个 agent 都支持 MCP（Model Context Protocol），也就是让 agent 接外部工具的开放标准。在 [Cline IDE 扩展](https://docs.cline.bot/mcp/mcp-overview)里，你在 MCP Servers 面板添加服务器：Configure 标签编辑 JSON，Remote Servers 标签添加远程服务器，推荐的传输是 Streamable HTTP，SSE 已标为旧版。在 CLI 里，服务器放在 `~/.cline/data/settings/cline_mcp_settings.json`，`cline mcp` 向导带你逐个添加，也可以用脚本：本地 stdio 服务器用 `cline mcp add <name> --yes -- <command> [args]`，远程的用 `cline mcp add <name> <url> --transport http --header "..." --yes`，删除用 `cline mcp remove <name>`，列出用 `cline config mcp --json`。每个服务器可以带一个 `autoApprove` 列表，Auto Approve 里也有 "Use MCP servers" 这一类。

[Claude Code 的 MCP 文档](https://code.claude.com/docs/en/mcp)给了三个作用域：`local`（默认：只有你自己能用，只在添加它的那个项目里加载，配置存放在家目录的 `~/.claude.json` 里）、`project`（仓库根目录的 `.mcp.json`，可以提交给团队共用）和 `user`。项目作用域的服务器在交互式会话里需要你批准，`claude mcp list` 会把它们显示为 "Pending approval"（待批准）。文档明说 `claude -p` 弹不出这个询问，会不加确认地加载项目服务器；要挡住，先用 `--strict-mcp-config`，它只加载你用 `--mcp-config` 传进去的服务器；文档还列了 `disabledMcpjsonServers` 和 `--setting-sources`。MCP 工具权限的命名是 `mcp__<server>__<tool>`。SSE 传输已标为弃用。

我在 2026 年 12 月 10 日（Claude Code 2.1.331、Cline CLI 3.0.76）用自己写的本地 stdio 服务器测了两者：无依赖，只暴露一个 `ping` 工具，返回一个提示词里没有的固定字符串。回复里出现这个字符串，就说明工具真的跑了。

| 运行 | 设置 | 结果 | 退出码 |
|---|---|---|---|
| Cline M1 | `cline mcp add lab --yes -- node <path>/lab-server.mjs` | 打印 `Installed MCP server lab.`；写入 `~/.cline/data/settings/cline_mcp_settings.json` | 0 |
| Cline M1a | 无头（`--json`），默认审批 | 工具被调用；返回了固定字符串；3.6s | 0 |
| Cline M1b | 无头，`--auto-approve false` | 工具被拦：`Tool "lab__ping" requires approval in a TTY session`；没有固定字符串；`finishReason` 是 `completed` | 0 |
| Claude Code M2 | `claude mcp add lab -- node <path>/lab-server.mjs`（local 作用域） | `claude mcp list` 显示 `✔ Connected` | 0 |
| Claude Code M2a | `claude -p`，不带权限参数 | 工具调用被拒；`permission_denials` 列出 `mcp__lab__ping`；`is_error: false` | 0 |
| Claude Code M2b | `claude -p --allowedTools "mcp__lab__ping"` | 返回了固定字符串 | 0 |
| Claude Code M2c、M2d、M2e | `claude mcp add --scope project ...`（写 `.mcp.json`）；`claude mcp list` 显示 `⏸ Pending approval (run claude to approve)`；然后 `claude -p --allowedTools "mcp__lab__ping"` | 3 次都不加询问就连上并返回固定字符串；stream-json 的 init 事件显示服务器 `status: connected, source: project`，与文档一致 | 0 |

把 M1b 和下文的 E5 对照看。E5 是 11 月用 Cline CLI 3.0.74 跑的，工具被拦后 `finishReason` 是 `aborted`；这次在 3.0.76 上是 `completed`。两次退出码都是 0。退出码和结束原因都证明不了工具跑没跑。

下面是我跑的命令。把 `./server.js` 换成你自己的 stdio MCP 服务器，`ping` 换成它的一个工具：

```bash
# Cline
cline mcp add lab --yes -- node ./server.js
cline config mcp --json
cline mcp remove lab
# Claude Code
claude mcp add lab -- node ./server.js
claude mcp list
claude -p "Call the ping tool on the lab MCP server and reply with exactly the text it returns." --allowedTools "mcp__lab__ping"
claude mcp remove lab
```

MCP 之外，Cline 还带 [rules](https://docs.cline.bot/customization/cline-rules)、[skills](https://docs.cline.bot/customization/skills)、[插件](https://docs.cline.bot/customization/plugins)、hooks、子代理和定时运行，[MCP Marketplace](https://cline.bot/mcp-marketplace)列出了可安装的服务器。Claude Code 把能力打包成[插件](https://code.claude.com/docs/en/plugins)：一个插件是一个目录，可以带 skills、子代理、hooks 和 MCP 服务器，通过 `/plugin` 从市场安装。[Anthropic 的 Directory](https://claude.ai/directory)列出评审过的连接器，其中任何远程服务器都能用 `claude mcp add` 添加。

## IDE 支持

| | Cline | Claude Code |
|---|---|---|
| VS Code | 扩展；[安装页](https://docs.cline.bot/getting-started/installing-cline)还列了 Cursor、Windsurf、VSCodium 和 Antigravity | [扩展](https://code.claude.com/docs/en/vs-code)，需要 VS Code 1.94.0+，自带 Claude Code，不用再装 CLI；也能通过 Open VSX 装进 Cursor 等基于 VS Code 的编辑器 |
| JetBrains | [插件](https://plugins.jetbrains.com/plugin/28247-cline)，安装步骤见 Cline 文档；Marketplace 标为免费，截至 2026-12-03 版本 2.0.10 | [插件](https://code.claude.com/docs/en/jetbrains)，支持 IntelliJ IDEA、PyCharm、Android Studio、WebStorm、PhpStorm、GoLand 等；它在 IDE 的集成终端里运行 `claude`，所以 CLI 要单独装；显示 diff，共享当前选区和诊断信息；Marketplace 上标着 "[Beta]" |
| 终端 | CLI 带 TUI（`/undo`、Shift+Tab 自动批准）、无头 `--json`，以及给 Zed、Neovim 和 Emacs 用的 [ACP](https://docs.cline.bot/usage/acp)，命令是 `cline --acp` | 原生终端 CLI；无头运行用 `claude -p` |
| 其他形态 | 桌面应用（macOS；Windows 版还是 beta）、SDK、Kanban（预览版）、定时运行 | 桌面应用、网页版 |

Cline 的 JetBrains 插件，JetBrains Marketplace 页面和 Cline 价格页的说法对不上。[Cline 文档](https://docs.cline.bot/getting-started/installing-cline)给了安装步骤（Settings、Plugins、Marketplace、搜 Cline），[JetBrains Marketplace 的页面](https://plugins.jetbrains.com/plugin/28247-cline)标插件免费。但 Cline 自己的[价格页](https://cline.bot/pricing)把 "JetBrains Extension" 放在 Enterprise 一栏，FAQ 说 Enterprise "includes JetBrains extension"（包含 JetBrains 扩展）。我没有装 JetBrains 去核实。安装前先看价格页。Claude Code 这边，JetBrains 插件要单独装 CLI，且标为 beta；我也没测。

其他编辑器这边，Cline 的 [ACP 支持](https://docs.cline.bot/usage/acp)用 `cline --acp` 把 Zed、Neovim 和 Emacs 接到 CLI。JetBrains AI Assistant 也能通过 ACP 接 Cline。ACP 下默认什么都不自动批准，要用会话开关或 `--auto-approve true` 放开。Claude Code 的终端工作流就是 CLI 本身，下面的无头测试跑的就是它。

## 测试任务与复现命令

无头实测比上面几节做得早。测试日期是 2026 年 11 月 18 日，环境为 Linux、Node `v22.23.1`、Claude Code `2.1.322` 和 Cline CLI `3.0.74`。两者都使用 `deepseek-flash`，DeepSeek 将它标识为 DeepSeek-V4.1-Flash。所有运行都在隔离的 HOME 下进行，配置目录为这次测试新建、同一个 agent 的各次运行共用，避免我自己的指令和权限设置影响结果。

测试用的是只有三个文件的 Node 仓库。`npm test` 执行 `node --test`，最初四项测试中有两项失败：函数逐个替换分隔字符，把首尾的连字符留下了。

复现时，把下面三个文件放进临时工作副本，提交测试失败的初始版本，每次尝试都从这个版本开始。下面的命令会使用你已安装的版本和用户设置；比较默认行为时，要用上面列出的版本，并从全新设置开始。

`package.json`：

```json
{"name":"slug-fixture","version":"1.0.0","type":"module","scripts":{"test":"node --test"}}
```

`src/slug.js`：

```js
export function slugify(title) {
  return title.toLowerCase().replace(/[^a-z0-9]/g, "-");
}
```

`test/slug.test.js`：

```js
import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify } from "../src/slug.js";

test("basic", () => assert.equal(slugify("Hello World"), "hello-world"));
test("collapses runs", () => assert.equal(slugify("Cline  vs -- Claude Code"), "cline-vs-claude-code"));
test("trims edges", () => assert.equal(slugify("  Hi! "), "hi"));
test("empty", () => assert.equal(slugify(""), ""));
```

### Claude Code 接入 DeepSeek

装好 Claude Code 后，用 [DeepSeek 兼容 Anthropic 的接口](https://api-docs.deepseek.com/quick_start/agent_integrations/claude_code)。我按下面固定模型；DeepSeek 的指南还设了 Haiku 那个变量，让 Claude Code 后台用的小模型也走 DeepSeek。运行前替换引号里的密钥占位符：

```bash
export ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic
export ANTHROPIC_AUTH_TOKEN="<your DeepSeek API key>"
export ANTHROPIC_MODEL=deepseek-flash
export ANTHROPIC_DEFAULT_HAIKU_MODEL=deepseek-flash
claude -p "The tests fail. Fix the bug in src/slug.js so that npm test passes. Do not change the tests." \
  --permission-mode acceptEdits \
  --allowedTools "Bash(npm test)" \
  --output-format json
```

### Cline CLI 接入 DeepSeek

给 Cline 设置同一个 DeepSeek 密钥，然后运行：

```bash
npm install -g cline
export DEEPSEEK_API_KEY="<your DeepSeek API key>"
cline -P deepseek -k "$DEEPSEEK_API_KEY" -m deepseek-flash --json \
  "The tests fail. Fix the bug in src/slug.js so that npm test passes. Do not change the tests."
```

[Cline CLI 文档](https://docs.cline.bot/usage/cli-overview)说，传入 `--json`、通过管道输入 stdin 或重定向输出，都会启用无头模式。它的 JSON 输出是事件流。

无论用哪个 agent，结束后都自己运行：

```bash
git status --short && npm test && git diff --name-only
```

预期只有 `src/slug.js` 改动，测试文件没动，四项测试全部通过。退出码 0 本身不能证明修复已经写进文件。

## 没人审批时的默认权限

在脚本里比较 Claude Code vs Cline，我这几次运行里差别最大的是默认权限。[Claude Code 权限文档](https://code.claude.com/docs/en/permission-modes)写明，从 `v2.1.302` 起，`claude -p` 不指定权限模式时会进入 Manual 模式。需要审批的调用会被拒绝，除非另有机制放行。

[Cline CLI README](https://github.com/cline/cline/blob/main/apps/cli/README.md)则说，工具调用默认自动批准，单次运行使用 yolo 模式。同一句提示词，用各自的默认设置无人值守运行，一个 agent 会改文件，另一个不会。

下表全部使用上面的修复提示词。耗时是从启动到结束的实际时间，编号表示不同次尝试。

| 配置 | 运行编号与耗时 | 进程结束后的结果 | 退出码 |
|---|---|---|---|
| Claude Code，不指定权限模式 | E1a: 45.7s; E1b: 82.9s | 没改文件，仍有两项测试失败 | 0 |
| Claude Code，`acceptEdits`，允许 `Bash(npm test)` | E3: 7.8s; E14: 10.5s | 只改源码，4/4 通过 | 0 |
| Claude Code，`dontAsk`，允许 `Read,Edit,Bash(npm test)` | E4: 8.4s | 只改源码，4/4 通过 | 0 |
| Cline，默认审批设置 | E2a: 10.1s; E2b: 9.8s; E15: 10.7s | 只改源码，4/4 通过 | 0 |
| Cline，`--auto-approve false` | E5 | 工具被拦，测试没修好，运行中止 | 0 |
| Cline，`--plan` | E8 | 没有文件改动 | 0 |

Claude Code 的默认运行分别记录了 9 次和 16 次权限拒绝，尝试过的 Edit、Write 和 Bash 调用全部被拒绝。它在回答里写出了正确修复，但文件没有变化，JSON 仍报告 `is_error: false`。退出码和 `is_error` 都看不出修复根本没落地，JSON 里最直接的信号是那串权限拒绝记录，无人值守的任务只能自己检查文件。Orbi 把这个检查做进了交付流程：一个没参与写这段代码的评审会话检查 diff 和测试，PR 要等 CI 在包含最新基线的提交上通过才合并。[试用 14 天，不用绑卡](https://orbi.build/zh/cloud/?ref=blog-cline-vs-cc)。

关掉自动批准后，Cline 提示要在 TTY 会话，也就是交互式终端里批准工具调用。它随后发出了提问，但当时没有人能回答。下面是 Claude Code 和 Cline 未完成修复时各自的结果字段：

```text
Claude Code E1a: "is_error": false
Cline E5: "type": "run_result", "finishReason": "aborted"
```

前面的 Claude Code 命令用 `acceptEdits` 放行文件编辑，再单独批准测试命令。放进 CI 时，我会用文档中的 `dontAsk` 模式，明确列出允许的工具。别被名字误导，`dontAsk` 是更严的那个：需要审批却没有获准的调用直接拒绝，不会弹出询问。下面这条也通过了测试：

```bash
claude -p "The tests fail. Fix the bug in src/slug.js so that npm test passes. Do not change the tests." \
  --permission-mode dontAsk \
  --allowedTools "Read,Edit,Bash(npm test)" \
  --output-format json
```

[Claude Code 无人值守运行指南](/zh/blog/run-claude-code-unattended/)里有运行进程的方法。`bypassPermissions` 和 `--dangerously-skip-permissions` 留给隔离容器使用；[Claude Code yolo mode](/zh/blog/claude-code-yolo-mode/)解释了更宽的权限选择。

我还问了 `Why does npm test fail in this repo?`，也就是「这个仓库的 npm test 为什么失败？」。两者在默认设置下都没改文件。Claude Code 的三次测试调用被拒绝，靠读代码给出了诊断；Cline 则跑了测试再诊断。两者退出码都是 0。Cline 的自动批准允许编辑文件，但这条只问原因的提示词没有让它动手改。

### 密钥错误时，失败方式不同

| DeepSeek 密钥写错 | 错误 | 实际耗时 | 退出码 |
|---|---|---|---|
| Claude Code | `Failed to authenticate. API Error: 401` | 178.5s，包含重试 | 1 |
| Cline | `Authentication Fails` | 1.2s | 1 |

Claude Code 遇到 401 会重试约三分钟才退出；不想让一个失效的密钥卡住任务，就给这一步单独设超时。

## 同一模型下的 token 用量

这里统计的只是同一个小任务：Cline 使用默认设置成功运行了三次，Claude Code 使用 `acceptEdits` 成功运行了两次，样本不足以作为基准测试。

| Agent | 输入 token，包含缓存读取 | 其中的缓存输入 | 输出 token |
|---|---|---|---|
| Cline，E2a/E2b/E15 | 33,588 至 42,217 | 25,856 至 34,304 | 849 至 959 |
| Claude Code，E3/E14 | 59,710 至 74,426 | 46,976 至 61,184 | 655 至 783 |

每一列各自取几次运行里的最小值和最大值，同一行不同列的端点不一定来自同一次运行。

Claude Code 的输入总量是我把 `input_tokens` 和缓存读取 token 相加得到的：E3 为 12,734 + 46,976，E14 为 13,242 + 61,184。Cline 的 `inputTokens` 已经包含缓存读取，再加一次会重复计算。

在同样的隔离环境里，提示词只有 `reply ok` 时，Claude Code 用了 11,162 个输入 token，Cline 用了 5,325 个。请求本身很短，agent 仍会带上自己的上下文。Cline 在这次测试里的输入用量较少；换成大仓库，需要重新测。

## 这几次测试花了多少钱

[DeepSeek 的 `deepseek-flash` 标价](https://api-docs.deepseek.com/quick_start/pricing)如下，单位是美元/百万 token。我在 2026 年 12 月 10 日重新核对过，没有变化：

| Token 类别 | 非高峰 | 高峰 |
|---|---|---|
| 缓存命中输入 | $0.003 | $0.006 |
| 缓存未命中输入 | $0.15 | $0.30 |
| 输出 | $0.60 | $1.20 |

高峰时段为周一至周五的 UTC 01:00–04:00 和 06:00–10:00，中国法定节假日除外；其余时间，包括周末和这些节假日，都是非高峰。我运行的时间约为周三 UTC 02:00，处在高峰时段。

Claude Code 在 E14 的 `total_cost_usd` 里报了约 $0.081，同时输出 `[claude-code:unrecognized_model]`。同一份 JSON 把计价依据标为 `unknown`，用第三方模型时应忽略这个费用字段。Cline 给 E15 报了约 $0.0018，和按 DeepSeek 非高峰标价算出的数一致；可这次运行落在高峰时段，看来 Cline 的自报没有算上高峰价。这些工具自报的费用不能用来确定实际扣款的比例。

按上面的 token 数和高峰标价计算，E14 约 $0.0053（13,242 × $0.30 + 61,184 × $0.006 + 783 × $1.20，再除以一百万），E15 约 $0.0035（7,732 个未缓存输入 × $0.30 + 25,856 × $0.006 + 849 × $1.20，再除以一百万）。DeepSeek 账户余额显示到 0.01 CNY，我在每次运行结束 20 秒后检查，余额都没有变化，因此没能从账户确认实际扣款。

## Cline vs Codex

我还在同一份测试代码上跑了 Codex CLI `0.167.0`，通过 ChatGPT 登录，使用它默认的 `gpt-6.2-sol`。模型不同，这里不比较 token 用量。

```bash
codex exec "The tests fail. Fix the bug in src/slug.js so that npm test passes. Do not change the tests."
```

全新配置下，默认沙箱是只读，审批策略为 `never`。这次没改任何文件，耗时 28 秒，退出码 0。允许写入工作区后，15 秒修好了源码，四项测试全部通过：

```bash
codex exec -s workspace-write "The tests fail. Fix the bug in src/slug.js so that npm test passes. Do not change the tests."
```

同一个任务，Cline 的默认单次运行不用加额外参数，自动批准工具后就修好了 bug，4/4 通过；Codex 默认没有改动，直到我允许写入工作区才完成修复。还没亲眼看过脚本怎么跑之前，Codex 的只读默认设置更稳妥。Codex 这次的默认运行和 Cline 的 `--plan`、被拦住的运行一样，没改文件也返回 0，脚本还得检查文件。[OpenCode vs Codex](/zh/blog/opencode-vs-codex/)是另一组无头运行对比；额度问题见 [Codex 用量限制](/zh/blog/codex-usage-limits/)。

## 该选哪个

你想把 Issue 交出去，回头收已评审、已合并的 PR。先从 [Orbi](https://orbi.build/zh/cloud/?ref=blog-cline-vs-cc) 开始。你用一两句话说清要改什么，它起草 Issue、实现、跑测试，再经独立评审，CI 在包含最新基线的提交上通过后合并。

你想要开源、自己的模型密钥或本地模型，还要一个 VS Code 面板。选 Cline。它也有 JetBrains 插件，先按上面说的看价格页。它是 Apache-2.0，接 30 多个服务商，加本地 Ollama 和 LM Studio；ClinePass 固定每月 $9.99，用的是开放权重模型。

你已经在付 Claude 订阅，想要 Anthropic 自家模型跑在终端工作流里，CI 里用严格权限。选 Claude Code。Pro 每月 $20 就包含它，`dontAsk` 加明确的允许清单能把无人值守运行管紧，VS Code 扩展和还在 beta 的 JetBrains 插件照顾编辑器用户。

两个都想要：按文档，Cline 的 [Claude Code 服务商](https://docs.cline.bot/provider-config/anthropic)让 Cline 走你的 Claude 订阅，一份套餐两个工具都能用。这个服务商我没有测。

## Orbi 能接哪部分工作

用 Cline 你可以自己把运行自动化，包括用 `cline schedule create ... --cron` 做[定时运行](https://github.com/cline/cline/blob/main/apps/cli/README.md)；用 Claude Code 你可以脚本化 `claude -p`。但不管哪种，diff 还是得有人评审、有人合并。Orbi 的循环是这样的：

1. 用 GitHub 登录，安装 Orbi GitHub App，选仓库。
2. 用一两句话描述改动。Orbi 读仓库、起草 Issue，要一两分钟。已有的 Issue 也行。Issue 交出去之前，不会开始交付。
3. 交出去以后，Orbi 在自己的工作副本里实现改动并跑测试，不用你盯着。
4. 另一个没参与写这段代码的会话评审这份工作，不达标就打回去修。
5. 评审过的代码要等 CI 在包含最新基线的提交上通过才合并。想自己批准合并，就在分支保护里要求有人批准（approving review），Orbi 会停下等。

在 Claude Code 里，不用离开编辑器就能把任务交给 Orbi：[Orbi 插件](https://github.com/orbi-build/orbi/blob/main/integrations/claude-plugin/README.md)提供 `/orbi:ship`，把当前任务写成 Issue；在由 Orbi 交付的仓库里，你确认后它就交给 Orbi。`/orbi:status` 列出进行中的交付。这些 `/orbi:` 命令在 Claude Code 和 Cursor 里加载。Cline 这边，我验证了这个 skill 安装：

```bash
cline skill add orbi-build/orbi --skill write-ai-ready-issue -y
```

它把 `write-ai-ready-issue` 复制到 `./.agents/skills/write-ai-ready-issue`，这是 skills CLI 给 Cline 用的目录。装好后，你可以让 Cline 用它把任务写成 Issue。按插件说明，这份 skill 也能在 Codex、Copilot 和 Cursor 里加载。[Orbi 对比 Claude Code](/zh/compare/claude-code/)介绍了交接方式。Orbi Cloud Solo 标价每月 US$29，模型用量包含在内（创始会员折扣 US$14.50，名额有限），试用 14 天，不用绑卡。

[试用 14 天，不用绑卡](https://orbi.build/zh/cloud/?ref=blog-cline-vs-cc)。

## 常见问题

### Cline 免费吗？

软件免费，[Apache-2.0 许可](https://github.com/cline/cline/blob/main/LICENSE)。你付的是推理费用：用自己的服务商密钥，走 Cline 的用量计费，或者每月 $9.99 的 [ClinePass](https://docs.cline.bot/getting-started/clinepass)（开放权重模型）。Enterprise 是定制报价。

### Cline 能用 Claude Pro 或 Max 订阅吗？

按文档，可以。Cline 有 [Claude Code 服务商](https://docs.cline.bot/provider-config/anthropic)：装好并登录 Claude CLI，在 Cline 里选这个服务商，指向 `claude` 的路径，Cline 就走你的订阅额度，不走 API 计费。文档注明这样流式、图片上传和 prompt 缓存受限。这个服务商我没有测。

### Claude Code 有免费版吗？

没有。[Claude Free 套餐](https://claude.com/pricing)不包含 Claude Code。你需要付费套餐（Pro 每月 $20，Max 每月 $100 起，Ultra 每月 $200），或者按 API 用量计费的 Claude Console 账号。

### 在 VS Code 里装 Cline 还是 Claude Code 扩展？

两家都有 VS Code 扩展。[Claude Code 扩展](https://code.claude.com/docs/en/vs-code)需要 VS Code 1.94.0+，自带 Claude Code，要有付费 Claude 套餐或 Console 账号。[Cline 扩展](https://docs.cline.bot/getting-started/installing-cline)开源，默认每个动作都要批准，用你自己带来的模型密钥。你已经在付 Claude，装 Claude Code 扩展这条路更短；想要开源和自己的模型，装 Cline。

### Cline 有命令行吗？

有。`cline` 跑一个 TUI，带 `/undo` 和 Shift+Tab 自动批准；`--json` 无头运行，供脚本使用；`cline mcp` 管理 MCP 服务器；[`cline --acp`](https://docs.cline.bot/usage/acp) 把它接到 Zed、Neovim 和 Emacs。本文的无头测试用的就是它。

### Cline 和 Claude Code 谁更省 token？

在我 11 月 18 日同一模型的测试里，Cline 用得更少。修复任务上，Cline 三次运行的输入 token 是 33,588 到 42,217，Claude Code 是 59,710 到 74,426；只说 `reply ok` 的最小提示词上，5,325 对 11,162。这只是一个任务、几次运行，样本太小，不能当基准。

## 相关

- [Cursor vs Claude Code：工作方式、套餐与用量](/zh/blog/cursor-vs-claude-code/)
- [OpenCode vs Codex CLI：同一模型，无头运行实测](/zh/blog/opencode-vs-codex/)
- [Claude Code 无人值守运行指南](/zh/blog/run-claude-code-unattended/)
- [Orbi 对比 Claude Code](/zh/compare/claude-code/)
- [Orbi Cloud](/zh/cloud/?ref=blog-cline-vs-cc)