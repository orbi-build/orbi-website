---
title: Cursor 替代品（2026）：7 个工具各适合做什么
date: 2026-11-07
updated: 2026-12-26
summary: 按用途挑选的 Cursor 替代品清单，价格是 2026 年 12 月 10 日重新核对的，另附在同一道失败测试上实跑四个终端 agent 的结果。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-cursor-alternatives-card.png
mirror: cursor-alternatives
---

Cursor 是一款 AI 代码编辑器，2026 年 11 月 30 日起它的开发商把应用改名为 Grok Build（[公告](https://grok.com/news/cursor-is-now-grok-build)，我 12 月 10 日读过）。大家还是习惯叫它 Cursor，下文沿用这个名字。这篇写给正在考虑换掉 Cursor、或者想在 Cursor 旁边配一个工具的人。下面是一份按用途选的 Cursor 替代品清单，每个工具都标了适合做什么；价格是 2026 年 12 月 10 日对着各家官网重新核过的，另外我在同一道失败的测试上实跑了四个终端 agent。

我是 Larry 🍀 Orbi，Orbi 的创始人。用一句话描述改动，Orbi 会读你的代码、起草 GitHub Issue、在自己的工作副本里实现改动并跑测试，再由另一个会话评审，发现问题就打回去修；CI 在包含最新基线分支的提交上通过后，改动才合并。下面实测里修好测试的三个终端 agent，交给我的都是一个改好的文件。看 diff、提交、开 PR、评审、合并都在这之后，这部分 Orbi 替你做掉，它可以和你继续用来补全的编辑器搭配。[先订阅，14 天内全额退款](/zh/cloud/?ref=blog-cursor-alt)，把 Orbi Cloud 接到你自己的仓库上。

我在这台机器上用 Codex CLI、Claude Code、Cline CLI 和 Cursor CLI 跑了同一道失败的测试，结果放在下面单独一节。GitHub Copilot 的云端 agent、Devin Desktop、Codex cloud 和 Cursor 的云端 agent 我没有跑：它们要么要付费套餐，要么要新账号或接入仓库，而我没为这篇文章注册账号、付费或开试用。Zed 这台机器上装了（1.29.3 版），但它的 agent 面板是图形界面，这次没有操作。这些条目依据的是各家的官方页面。Cursor 的付费套餐我也没买。

## Cursor 替代品速查表

| 工具 | 适合做什么 | 在哪里跑 | 起步费用 |
|---|---|---|---|
| **Orbi** | **交出一个改动，拿回评审过并合并好的结果** | **在后台运行，接手 GitHub Issue** | **在 [Orbi Cloud](/zh/cloud/?ref=blog-cursor-alt) 先订阅，14 天内全额退款，之后 Solo 每月 `__SOLO_MONTHLY_USD__` 美元；或在 AGPL-3.0 下自部署，免费** |
| Codex | 已经在为 ChatGPT 付费、想要终端 agent 加云端任务跑在同一个套餐里的人 | CLI、IDE 扩展、桌面应用、云端 | ChatGPT Plus（每月 20 美元）含 CLI，或用 API key 按量付费 |
| Claude Code | 终端 agent，同时有 VS Code、JetBrains 和 Cursor 的扩展 | 终端和 IDE 扩展 | Claude Pro 每月 20 美元（按年付每月 17 美元） |
| GitHub Copilot | 编辑器里的行内补全，加在 GitHub 里把任务分派给 agent | 编辑器和 GitHub | Free 每月 2,000 次补全；Pro 每月 10 美元 |
| Devin Desktop | 把一个会话在本机和云端之间搬来搬去 | 桌面应用和 Devin Cloud | Free 0 美元；Pro 每月 20 美元 |
| Zed | 快的开源编辑器，自带 API key 或接外部 agent | 桌面编辑器 | Personal 0 美元 |
| Cline | 保留现在的编辑器，模型随便选，包括跑在本地的 | 编辑器扩展、CLI、桌面应用 | Apache-2.0，自带 key，或 ClinePass 每月 9.99 美元 |

价格取自各家 2026 年 12 月 10 日的定价页，不含税。

## 为什么要找 Cursor 替代品

Cursor 已经在你的工作流里的话，头一个问题通常是哪个套餐能给你需要的模型。截至 2026 年 12 月 10 日，[Cursor 的定价页](https://cursor.com/pricing)会跳到 grok.com/pricing：

| Cursor 套餐 | 月费 | 相关的限制或权益 |
|---|---|---|
| Free | 0 美元 | agent 和聊天请求次数有限 |
| Plus | 8 美元 | 只能用 Grok Build 自家模型；没有第三方模型、云端 agent，也不能自带 API key |
| Premium | 30 美元 | 云端 agent 和自动化、Origin 上的代码托管、Bugbot 代码评审；第三方模型按 API 标价另付 |
| Super | 100 美元 | 含 Premium 功能；第三方用量另算 |
| Ultra | 200 美元 | 含 Super 功能；第三方用量另算 |
| Teams | 每人 30 美元起 | 按席位计价，对应 Premium、Super 或 Ultra 的价格；团队没有 Plus |

第三方模型的用量按 API 标价另收，上面这些价格不含税费。如果你想换工具是为了能用更多模型，就把订阅费和单独的用量费加在一起比。每个套餐具体包含什么，见[套餐详情](https://cursor.com/docs/account/pricing)。

名字是最近改的。2026 年 11 月 30 日，Cursor 编辑器变成了 Grok Build 桌面应用，原来的 Grok Build 终端工具成了它的配套。[公告](https://grok.com/news/cursor-is-now-grok-build)说 IDE、你的 agent 会话和第三方模型都和以前一样能用。截至 2026 年 12 月 10 日，套餐名和价格没变。Grok Build 打包在 The X Subscription 里卖，一份订阅覆盖 Grok、Grok Build 和 X；Plus 仍然只含 Grok Build 自家模型。

## 我用哪几个问题来比较

- 你在哪儿干活：编辑器或终端里，还是把任务交给后台 agent？
- 能用哪些模型，费用走订阅、按量计费，还是自带 API key？
- 这个工作流会开拉取请求（PR），还是把这一步留给你？
- 评审过的改动由谁合并，发版由谁发起、谁发布？

## 编辑器或终端里的 Cursor 替代品

### Codex

**适合：** 已经在为 ChatGPT 付费，想让终端 agent 和云端任务都算在同一个套餐里的人。

[Codex](https://developers.openai.com/codex/) 是 OpenAI 的编码 agent。它有 CLI、面向 VS Code 和兼容编辑器（包括 Cursor）的 IDE 扩展、桌面应用，还有 Codex cloud。CLI 在 [github.com/openai/codex](https://github.com/openai/codex) 以 Apache-2.0 开源；IDE 扩展和 Codex cloud 不开源。计费有两条路。一是走 ChatGPT 套餐：Free（0 美元）和 Go（每月 8 美元）只在桌面应用里提供，Plus（每月 20 美元）加上 CLI、IDE 扩展、网页和云端集成，Pro 从每月 100 美元起。二是用 API key 登录、按 API 价格付费，但那样就没有云端功能。写脚本和跑 CI 用 `codex exec`。

### Claude Code

**适合：** 想用终端 agent，又想在 VS Code、JetBrains 或 Cursor 里装扩展的人。

[Claude Code](https://code.claude.com/docs/en/overview) 是终端 agent，也有 VS Code 和 JetBrains 的 IDE 扩展；概览页里还有装在 Cursor 里的链接。大多数用法需要 Claude 订阅或 Anthropic Console 账号。[Claude Pro](https://claude.com/pricing) 按月付每月 20 美元，按年付每月 17 美元。账号和工作流上的区别见 [Cursor 对比 Claude Code](/zh/blog/cursor-vs-claude-code/)。

### GitHub Copilot

**适合：** 想要编辑器里的行内补全，又想在 GitHub 里把任务分派给 agent 的人。

[GitHub Copilot 的套餐](https://github.com/features/copilot/plans)里，Free 每月 2,000 次补全，Pro 每月 10 美元，Pro+ 每月 39 美元，Max 每月 100 美元。把任务交给 Copilot 去开 PR，从 Pro 起；Free 不含这个交接。一份订阅同时覆盖编辑器补全和 GitHub 任务分派，但指望后者的话，先看下面云端 agent 一节的审批限制。

### Devin Desktop，原来的 Windsurf

**适合：** 想把同一个会话在本机和云端之间来回搬的人。

[Devin Desktop](https://devin.ai/desktop) 是 Windsurf 的新名字。官方文档介绍会话可以跑在本机或 Devin Cloud，同一份上下文在两边带着走。[Devin Free](https://devin.ai/pricing) 0 美元，含少量 agent 额度和不限次数的 Tab 补全；Pro 每月 20 美元，增加 Devin Cloud 使用权限。

### Zed

**适合：** 想要一个速度快的开源编辑器，模型用自己的 API key 或外部 agent 的人。

[Zed Personal](https://zed.dev/pricing) 0 美元，用自带的 API key 或外部 agent 时不限次数，所以这个套餐下真正要紧的成本是模型供应商的账单。Zed 是开源的。Pro 每月 10 美元，含 5 美元的 token 额度。

### Cline

**适合：** 想保留现在的编辑器、模型自己挑（包括跑在本地的模型）的人。

[Cline](https://docs.cline.bot/cline-overview) 有编辑器扩展，支持的编辑器包括 Cursor，还有 CLI 和桌面应用。它的[源码是 Apache-2.0 许可](https://github.com/cline/cline)。模型可以走 Cline 的按量计费、每月 9.99 美元的 ClinePass，或自带 key（BYOK）连云端服务商或本地运行时。概览页写着 "Every action requires your explicit approval"，意思是每个动作都要你明确批准。这说的是编辑器扩展；CLI 带提示词运行时默认自动批准，下面的实测里能看到。

## 四个终端 agent 修同一道失败的测试

我建了一个三文件的 Node 仓库，提交了一次。`price.js` 里百分比折扣除以了 10 而不是 100，所以在任何 agent 动手之前，`npm test`（`node --test`）跑 4 个测试、挂 2 个，退出码 1。我在仓库各自的副本里给每个 CLI 同一段提示词：

```text
The test suite in this repository fails. Find the bug and fix it so that `npm test` passes. Do not commit or push; leave the change in the working tree.
```

这些是我实际跑的命令。`<prompt>` 是上面那段文字，`<dir>` 是一个空目录，用来把 Cline 的状态挡在 `~/.cline` 外面：

```text
codex exec --ephemeral -s workspace-write "<prompt>"
claude -p "<prompt>" --permission-mode acceptEdits --allowedTools "Bash(npm test)" "Bash(npm test:*)" "Bash(node --test:*)" --no-session-persistence
cline auth --data-dir <dir> -p openai-compatible -k local -m qwen4:35b -b http://127.0.0.1:8081/v1
cline --data-dir <dir> -t 400 "<prompt>"
cursor-agent -p --trust --force "<prompt>"
```

`cline auth` 那行只跑一次，把 Cline 指向我自己机器上通过 OpenAI 兼容端点提供的模型。其他行的参数让每个 agent 不用停下来问就能改文件、跑测试，所以只在扔得掉的目录里用。

| 工具和版本 | 模型 | 退出码 | 用时 | 跑完的 `npm test` | 跑完的工作树 |
|---|---|---|---|---|---|
| Codex CLI 0.167.0 | gpt-6-luna，用 ChatGPT 套餐登录 | 0 | 26.6 秒 | 4 个全过 | `price.js` 有改动，没有新提交 |
| Claude Code 2.1.331 | Claude 订阅的默认模型 | 0 | 13.5 秒 | 4 个全过 | `price.js` 有改动，没有新提交 |
| Cline CLI 3.0.76 | 跑在我机器上的 qwen4:35b，没有 Cline 账号 | 0 | 18.4 秒 | 4 个全过 | `price.js` 有改动，没有新提交 |
| Cursor CLI 2026.12.02 | 没跑到 | 1 | 6.3 秒 | 4 个里还挂 2 个 | 无改动 |

每个工具只跑了一次，用的模型也不同，所以用时不是排名。提示词里让每个 agent 不要提交，是因为这台机器上有 Codex 和 Claude Code 的全局指令文件，这次关不掉，其中 Claude Code 那份会让 agent 自己提交改动。所以这次实测说明不了各工具默认怎么处理 git。

Cline CLI 通过 OpenAI 兼容端点指到本地模型后，不用 Cline 账号就能跑；而一个 key 都没有时，它退出码 1，报 "Unauthorized"（未授权）。它的帮助文本写着提示词 "Runs in yolo mode by default"，即默认以 yolo 模式运行，想逐个批准动作就加 `--auto-approve false`。Cursor 自己的 CLI 用一个没有付费套餐、额度已用完的账号登录，退出码 1，报 "You've hit your usage limit"（已达用量上限），什么也没改；写进脚本的话要检查退出码。

三次成功的运行都按提示词的要求，把改好的文件留在工作树里；提交、开 PR、评审、合并还是我的事。这部分 Orbi 替你做：[先订阅，14 天内全额退款](/zh/cloud/?ref=blog-cursor-alt)。

## 后台干活的 Cursor 替代品

| 后台选项 | 谁合并、谁发版？ |
|---|---|
| **Orbi** | **runner 在评审和 CI 通过后合并；人发起发版，Orbi 打 tag 并发布** |
| Codex cloud | 你准备好时自己提交或开 PR；文档没写 Codex 会合并；发版沿用你的流程 |
| Cursor 云端 agent | 人来合并；托管在 Cursor 自家 Origin 上的仓库，也可以由人批准后让 agent 合并；发版沿用你的流程 |
| Copilot 云端 agent | 由人批准并合并 PR；发版沿用你的流程 |
| Devin Cloud | 这次比较尚未确认合并和发版归谁 |

### Orbi

用一句话描述改动，Orbi 会根据你的代码起草 GitHub Issue；已经有写好的 Issue，给它打上 `ai-ready` 标签，Orbi 就会接手。Orbi 接着运行开源编码 agent [Pi](/zh/guides/pi-coding-agent/)来实现。另一个没写过这段代码的 Pi 会话做评审。你的 CI 通过后，Orbi runner（自部署时跑在你的机器上，用 Orbi Cloud 时是托管的 runner）合并评审过的那版提交。默认没有人在合并前签字；如果分支保护要求人工批准，Orbi 会停在 `ai-awaiting-merge`，并在 Issue 评论里写明要做什么。发版从不自动发生：在 Orbi Cloud 上，由人开一张发版 Issue 并打上 `ai-release` 标签（这个标签只有人能打），Orbi 随后锁定提交、打 tag、发布 GitHub Release。下面计时的那次交付跑在 Orbi 自己的仓库上，发版是在 Orbi 请人确认下一个里程碑的那张 Issue 上回复 `/orbi milestone <version>` 发起的，发版 Issue 由 Orbi 自己开。自部署的 [Orbi](https://github.com/orbi-build/orbi) 在 AGPL-3.0 下开源，软件免费，模型 key 自备。[Orbi Cloud](/zh/cloud/?ref=blog-cursor-alt) 是托管版：先订阅，14 天内全额退款，之后 Solo 每月 `__SOLO_MONTHLY_USD__` 美元，接 1 个仓库；Pro 和年付套餐写在那个页面上。适合想把 Issue 一路带到评审和合并、发版时机仍由人定的团队。

### Codex cloud

Codex cloud 任务跑在云端环境里，有自己的工作区，你的电脑合上盖它也继续干。你检查改动的文件、要求后续修改，准备好时自己提交或开 PR；在 PR 评论里提到 `@codex review`，就会有一条 Codex 评审发到 PR 上。云端功能要 ChatGPT 套餐，API key 不行。

### 先拿 Cursor 自己的云端 agent 作参照

换产品之前，先比较 [Cursor 云端 agent](https://cursor.com/docs/cloud-agent)。它要 Premium 或更高套餐，或者 Teams，跑在隔离的云端虚拟机里，在单独的分支上工作，把改动推到你的仓库交接。Origin 是 Cursor 自家的代码托管，定价页写作 "Code hosting via Origin"，即通过 Origin 提供代码托管，Premium 起。仓库托管在那里的话，据 [2026 年 9 月 7 日当周的云端 agent 更新记录](https://cursor.com/docs/release-notes/cloud-agents)（我 11 月 7 日读过，这个链接现在跳到 Grok Build 的 changelog），agent 可以请人批准合并，然后合入批准时对应的那版提交。文档没写跳过批准的合并流程；GitHub 上的仓库，文档写的是推分支交接。只想把执行移出自己机器、不离开 Cursor 的话，这条路就够了。

### GitHub Copilot 云端 agent

[Copilot 云端 agent](https://github.com/features/copilot/plans) 从 Pro（每月 10 美元）起可用，Pro+ 每月 39 美元。它的[安全文档](https://docs.github.com/en/copilot/concepts/agents/coding-agent/risks-and-mitigations)写明它 "cannot approve or merge a pull request"，即不能批准或合并拉取请求。默认要一个有写入权限的人评审代码、点击 "Approve and run workflows"，工作流才会跑。让 Copilot 开这个 PR 的人，不能提交批准该 PR 的评审。适合希望任务停在 PR、仓库里也有人做审批的团队。两者的逐项对比见 [Orbi 对比 GitHub Copilot coding agent](/zh/compare/github-copilot-coding-agent/)。

### Devin Cloud

[Devin Cloud 从 Pro 起可用，每月 20 美元](https://devin.ai/pricing)。[Desktop 文档](https://devin.ai/desktop)介绍了本机和云端之间保留上下文、搬动会话的用法。Devin 文档还写了哪些、没写哪些，见 [Orbi 对比 Devin](/zh/compare/devin/)。

## 一次从 Issue 到发版的真实交付记录

[orbi-build/orbi#2123](https://github.com/orbi-build/orbi/issues/2123) 要求 Orbi 停止向它交付的仓库更新 GitHub Actions 变量 `ORBI_ACTIVE_MILESTONE`。改动进入 [PR #2124](https://github.com/orbi-build/orbi/pull/2124)，并随 [v0.7.38](https://github.com/orbi-build/orbi/releases/tag/v0.7.38) 发布。下表全部是 2026 年 11 月 6 日的 UTC 时间。

| 步骤 | UTC 时间 | 执行者 |
|---|---|---|
| 创建 Issue #2123 | 00:03:43 | xqliu |
| 打上 `ai-ready` | 00:03:45 | xqliu |
| 认领 Issue（`ai-in-progress`） | 00:06:34 | orbi-build[bot] |
| 创建 PR #2124 | 00:50:00 | app/orbi-build |
| 合并 PR #2124 | 01:05:15 | app/orbi-build |
| 在 Issue #2125 输入 `/orbi milestone v0.7.38` | 02:52:01 | xqliu |
| 创建发版 Issue #2126 | 02:56:25 | app/orbi-build |
| 发布 v0.7.38 | 03:11:32 | orbi-build[bot] |

`app/orbi-build` 和 `orbi-build[bot]` 是 GitHub 对同一个 Orbi GitHub App 的两种写法。

换成北京时间，都是 2026 年 11 月 6 日：08:03:45 打标签，09:05:15 合并，10:52:01 输入发版命令，11:11:32 发版。

从 `ai-ready` 标签算起，2 分 49 秒后 Issue 被认领，46 分 15 秒后开出 PR，61 分 30 秒后合并。合并约 1 小时 47 分钟后，人才在 #2125 的评论里输入发版命令；#2125 是 Orbi 开出来请人确认下一个里程碑的 Issue。记录里看不出这段间隔为什么这么长。从输入命令到发布完成，花了 19 分 31 秒。

[Issue 上的合并评论](https://github.com/orbi-build/orbi/issues/2123#issuecomment-6673829957)记录的评审结果是「pass, no findings」，1 轮通过，没有发现问题。PR 的 CI 检查均通过：[tests 用时 6 分 31 秒](https://github.com/orbi-build/orbi/actions/runs/42139673204/job/127636550350)、[macos-compatibility 用时 6 分 51 秒](https://github.com/orbi-build/orbi/actions/runs/42139673569/job/127636551517)、[link 用时 4 秒](https://github.com/orbi-build/orbi/actions/runs/42139672848/job/127636552151)。

这个 PR 改了 19 个文件，新增 230 行、删除 308 行。源码只在 `src/orbi/` 下 5 个文件里新增 7 行、删除 77 行，其余是测试、一个 CI 故障分诊工具，以及中英两版文档。它不能当成平均耗时，也不能用来预测另一个任务。

要从 GitHub 复查这条时间线，把下面的脚本存成文件，用 bash 运行。需要先登录 GitHub CLI，输出时间为 UTC。

```bash
#!/usr/bin/env bash
# Print the Issue -> PR -> release timeline of one Orbi delivery (UTC timestamps from GitHub).
set -euo pipefail
R=orbi-build/orbi
gh issue view 2123 -R $R --json number,title,author,createdAt,closedAt \
  -q '"issue  #\(.number) opened \(.createdAt) by \(.author.login) closed \(.closedAt) | \(.title)"'
gh api "repos/$R/issues/2123/events" --paginate \
  -q '.[] | select(.event=="labeled") | "label  \(.label.name) \(.created_at) by \(.actor.login)"'
gh pr view 2124 -R $R --json number,author,createdAt,mergedAt,mergedBy,headRefOid \
  -q '"pr     #\(.number) opened \(.createdAt) by \(.author.login) merged \(.mergedAt) by \(.mergedBy.login)"'
gh api "repos/$R/pulls/2124/reviews" -q '.[] | "review \(.state) \(.submitted_at) by \(.user.login) commit \(.commit_id[0:7])"'
gh issue view 2125 -R $R --json comments \
  -q '.comments[] | select(.body|startswith("/orbi milestone")) | "human  \(.body) \(.createdAt) by \(.author.login) on #2125"'
gh issue view 2126 -R $R --json number,author,createdAt,closedAt \
  -q '"issue  #\(.number) (release task) opened \(.createdAt) by \(.author.login) closed \(.closedAt)"'
gh release view v0.7.38 -R $R --json tagName,publishedAt,author \
  -q '"release \(.tagName) published \(.publishedAt) by \(.author.login)"'
```

这次交付的 PR reviews 查询没有输出，因为 Orbi 把评审结论写在 Issue 评论里。空结果不代表跳过了独立评审会话。如果查询的 Issue 不存在，`set -euo pipefail` 会让脚本以非零状态退出。

## 免费和开源的 Cursor 替代品

免费套餐和开源许可回答的是两种不同的费用问题：

| 工具 | 免费或开源的部分 | 还要算什么钱 |
|---|---|---|
| **Orbi** | **自部署软件在 AGPL-3.0 下免费，模型 key 自备** | **模型用量，或 [Orbi Cloud](/zh/cloud/?ref=blog-cursor-alt) 套餐** |
| Codex CLI | Apache-2.0 源码 | ChatGPT Plus（每月 20 美元）或更高套餐，或按 API 价格计费的 API key |
| [Zed](https://zed.dev/pricing) | 开源编辑器；Personal 0 美元，自带 key 或外部 agent | 模型费用；Pro 每月 10 美元，含 5 美元 token 额度 |
| [Cline](https://github.com/cline/cline) | Apache-2.0 源码；支持 BYOK | 自己 key 的模型用量，或 Cline 的计费选项 |
| [GitHub Copilot Free](https://github.com/features/copilot/plans) | 每月 2,000 次补全 | 分派任务开 PR 要 Pro 或更高套餐 |
| [Devin Free](https://devin.ai/pricing) | 0 美元套餐，少量 agent 额度，不限次数的 Tab 补全 | Devin Cloud 从每月 20 美元的 Pro 起 |

在我这次的实测里，Cline CLI 用跑在自己机器上的模型修好了测试，而且没有 Cline 账号。

## 怎么选

- 想让 runner 在评审和 CI 后合并，等你发起发版再发布：看 Orbi。
- 已经在为 ChatGPT 付费：从 Codex 开始。
- 写代码时要补全：比较 Copilot、Devin Desktop 和 Zed。
- 想保留编辑器、只换 agent：试 Cline 或 Claude Code 的 IDE 扩展，包括装在 Cursor 里。
- 想把活交给后台：比较 Codex cloud、Cursor 云端 agent 和 Copilot 云端 agent；Devin Cloud 适合在本机和云端之间搬会话。

## 拿一个改动试用 Orbi

1. 用 GitHub 登录，在你挑的仓库上安装 Orbi GitHub App。
2. 在 Orbi Cloud 里写第一条需求：用一两句话说清要改什么。
3. Orbi 起草 Issue；你读一遍，交给它。
4. Orbi 实现改动，另开会话评审。
5. 你的 CI 通过就合并；分支保护要求人工批准的话，它等你批准。

[先订阅，14 天内全额退款](/zh/cloud/?ref=blog-cursor-alt)

## 常见问题

### 最好的免费 Cursor 替代品是什么？

Zed Personal 0 美元，配自带的 API key 或外部 agent；GitHub Copilot Free 每月含 2,000 次补全。Cline 开源、自带 key 计费，Devin Free 有少量 agent 额度，Orbi 可以在 AGPL-3.0 下自部署，软件免费，自备模型 key。

### 有开源的 Cursor 替代品吗？

有。Zed 是开源编辑器，Cline 是 Apache-2.0；Codex 的 CLI 以 Apache-2.0 公开开发，IDE 扩展和云端不开源。自部署的 Orbi 也在 AGPL-3.0 下免费。

### Codex 比 Cursor 好吗？

Codex 走 ChatGPT 套餐或 API key 计费，Cursor 包在 The X Subscription 这份订阅里；Codex 的 CLI 以 Apache-2.0 开源；Codex 跑在终端、IDE 扩展、桌面应用和云端，Cursor 是编辑器，自带一个 CLI，云端 agent 要 Premium 起。我这次一题实测里，Codex CLI 26.6 秒修好 bug，Cursor CLI 卡在用量上限上，这说明的是那个账号的状态，和模型质量无关。

### Cursor 现在是 Grok Build 了吗？

是。2026 年 11 月 30 日，Cursor 编辑器变成 Grok Build 桌面应用，原来的 Grok Build 终端工具成了它的配套。公告说 IDE、你的 agent 会话和第三方模型都和以前一样能用。

### 能用本地模型跑 Cursor 替代品吗？

能。Cline 的自带 key 选项覆盖本地运行时，我这次实测里它的 CLI 就是用跑在我自己机器上的模型修好测试的。Zed 的定价页也把 Ollama 和 LM Studio 列在可连接的服务商里。

### 哪个 Cursor 替代品替我合并 PR？

Orbi 的 runner 在你的 CI 通过后合并评审过的提交；分支保护要求人工批准的话，它停在 `ai-awaiting-merge`。Copilot 云端 agent 的文档写明它不能批准或合并 PR；Codex cloud 把提交和 PR 留给你。Cursor 云端 agent 推分支交接，或在 Origin 上请人批准合并。

## 相关

- [Orbi 对比 Cursor](/zh/compare/cursor/)
- [Cursor 对比 Claude Code](/zh/blog/cursor-vs-claude-code/)
- [Codex vs Cursor：同一个模型、同一个任务](/zh/blog/codex-vs-cursor/)
- [Orbi Cloud](/zh/cloud/?ref=blog-cursor-alt)
