---
title: Claude Code GitHub Actions：从 @claude 评论到发版
summary: 讲清 Claude Code GitHub Actions 在 Issue 和 PR 上能做什么、停在哪一步，以及一张 ai-ready 票怎么交给 Orbi，走到合并和发版。
lang: zh
mirror: claude-code-github-actions
published: 2026-12-02
updated: 2026-12-02
---

Anthropic 提供了一个 GitHub Action，把你的仓库工作流变成 Claude Code 的运行环境：在 Issue 或 PR 评论里 @claude，Claude 读代码、改代码、提交 commit，过程中在评论里更新进度。这页先讲清楚它做什么、做到哪一步为止，再讲同一张 issue 要走到「独立评审、等 CI 通过的合并、带 tag 的 GitHub Release」还差什么。后半段是 Orbi 的交付线，而 Orbi 用的编码 agent 是 Pi，不是 Claude Code。

下文每一条关于这个 action 的事实都附了 Anthropic 文档或 action 仓库的链接和核对日期：2026-12-02。权限和触发方式会变，依赖之前先回原文看一眼。

## Claude Code GitHub Actions 是什么

[Claude Code GitHub Actions](https://code.claude.com/docs/en/github-actions) 是一个在你的仓库里运行 Claude Code 的 GitHub Action。在 Issue 或 PR 评论里 @claude，Claude 就读代码、实现改动并推 commit；也可以给它一个 `prompt`，让它在你接的任何 GitHub 事件上自动跑。它建在 Claude Agent SDK 之上，代码在 [anthropics/claude-code-action](https://github.com/anthropics/claude-code-action)，MIT 许可。（[Claude Code — GitHub Actions](https://code.claude.com/docs/en/github-actions)，核对日期：2026-12-02；[action 仓库](https://github.com/anthropics/claude-code-action)，核对日期：2026-12-02。）

## 安装这个 action

两条路都要求你是仓库管理员。

**快速安装。** 在要接的仓库里运行 `claude`，然后执行 `/install-github-app`。它会带你安装 Claude GitHub App、选择要加的 workflow，并存下一个凭据：Claude Console 的 API key，或者用 `claude setup-token` 生成的 OAuth token（花的是 Claude 订阅）。装完它推一个带 workflow 文件的分支，并在 GitHub 上打开一个待创建的 pull request；你创建并合并这个 PR，workflow 才生效。快速安装只支持 remote 在 github.com 上的仓库。（[快速安装](https://code.claude.com/docs/en/github-actions)，核对日期：2026-12-02。）

**手动安装。** 先在仓库上装 [Claude GitHub App](https://github.com/apps/claude)，把 `ANTHROPIC_API_KEY` 或 `CLAUDE_CODE_OAUTH_TOKEN` 加成 Actions secret，再把 [examples/claude.yml](https://github.com/anthropics/claude-code-action/blob/main/examples/claude.yml) 复制进 `.github/workflows/`。这个文件本身就是能跑的 workflow，不是示意：照原样用的话，它在 Issue 或 PR 评论里回应 @claude，用 `anthropic_api_key` 认证。用订阅 token 的话，这一步的 `with:` 换成 `claude_code_oauth_token`，读的是 `CLAUDE_CODE_OAUTH_TOKEN` 这个 secret。（[手动安装](https://code.claude.com/docs/en/github-actions)，核对日期：2026-12-02。）

这个文件，去掉注释和可选输入之后是这样：

```yaml
name: Claude Code
on:
  issue_comment:
    types: [created]
  pull_request_review_comment:
    types: [created]
  issues:
    types: [opened, assigned]
  pull_request_review:
    types: [submitted]
jobs:
  claude:
    if: |
      (github.event_name == 'issue_comment' && contains(github.event.comment.body, '@claude')) ||
      (github.event_name == 'pull_request_review_comment' && contains(github.event.comment.body, '@claude')) ||
      (github.event_name == 'pull_request_review' && contains(github.event.review.body, '@claude')) ||
      (github.event_name == 'issues' && (contains(github.event.issue.body, '@claude') || contains(github.event.issue.title, '@claude')))
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
      issues: write
      id-token: write
      actions: read
    steps:
      - name: Checkout repository
        uses: actions/checkout@v6
        with:
          fetch-depth: 1
      - name: Run Claude Code
        id: claude
        uses: anthropics/claude-code-action@v1
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
```

凭据写在 action 这一步的 `with:` 里：API key 用 `anthropic_api_key`，订阅 token 用 `claude_code_oauth_token`。[examples/claude.yml](https://github.com/anthropics/claude-code-action/blob/main/examples/claude.yml) 里带的是 `anthropic_api_key` 那一行；用订阅就把那一行换成 `claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}`。两个都没有的 workflow，[在 Claude 启动前就失败](https://github.com/anthropics/claude-code-action/blob/main/base-action/src/validate-env.ts)，核对日期：2026-12-02。

## 什么会触发一次运行

它按 workflow 判断模式，不看某个开关。

- **交互模式**：workflow 没给 `prompt`。Claude 等触发词（默认 `@claude`）出现在 Issue 或 PR 评论、PR review，或者新建 Issue 的正文和标题里，然后在你触发的那条 Issue 或 PR 上回复，并持续更新同一条评论。
- **自动化模式**：workflow 给了 `prompt`。Claude 不等 @ 提及，事件一到就跑。结果默认写进 workflow 运行日志；只有 prompt 明确让它发评论、并且它有能发评论的工具时，才会出现在 Issue 或 PR 上。

两种模式开始前都要过两道检查：Issue 和 PR 事件上，触发的人需要有 write 权限（要用自己 `github_token` 的话，`allowed_non_write_users` 可以放行指定账号）；所有事件上，机器人账号都会被拒，除非列进 `allowed_bots`，免得机器人之间互相触发成环。任何一道检查不过，这次运行直接失败。（[交互模式与自动化模式](https://code.claude.com/docs/en/github-actions)，核对日期：2026-12-02。）

## 需要哪些权限

workflow 本身要放开这一步用到的权限：`contents`、`pull-requests`、`issues` 的 write 用来改代码和发评论，`id-token: write` 给 action 默认的 GitHub App 认证，`actions: read` 让 Claude 能读 PR 上的 CI 结果。

Claude GitHub App 是所有接 GitHub 的 Claude 功能共用的，所以装上它拿到的是整套权限，不是 action 用到的那三项：Actions、Checks、Contents、Discussions、Issues、Pull requests、Workflows、仓库创建与 hooks 都是读写，另外还有只读的 Administration、Dependabot alerts、Members、Merge queues、Metadata、Statuses。GitHub 不允许只接受其中一部分。组织只想要最小集合时，按 action 的 setup 指南自建一个只含 Contents、Issues、Pull requests 的 GitHub App。（[GitHub App 权限](https://code.claude.com/docs/en/github-actions)，核对日期：2026-12-02；[setup 指南](https://github.com/anthropics/claude-code-action/blob/main/docs/setup.md)，核对日期：2026-12-02。）

## 它停在哪一步

它准备改动，但不负责把改动走完。action 自己的能力清单写明了 Claude 不能做的事：提交正式的 PR review、批准 PR、往别的分支推、发多条评论，以及合并、rebase 或推 commit 之外的任何分支操作——最后一条原文写的是「指示 Claude 不做」，不是没给它工具。它能做的是在一个分支上建好 commit 并给出一个预填好的 PR 创建页，或者直接推到已打开 PR 的分支上。（[Capabilities and limitations](https://github.com/anthropics/claude-code-action/blob/main/docs/capabilities-and-limitations.md)，核对日期：2026-12-02。）

所以最佳实践那条落点在人身上：「只给 workflow 它需要的权限，合并前先看 Claude 改了什么。」（[GitHub Actions 最佳实践](https://code.claude.com/docs/en/github-actions)，核对日期：2026-12-02。）

Anthropic 另一个独立产品 Code Review 在 PR 打开或变化时评审，不用你维护 workflow：它贴行内评论、一条总结和一个 check run，并明确「评审本身既不批准也不阻止这个 pull request」；只有仓库的 Claude Approvals 策略引用它时，结果才算进批准。（[Claude Code — Code Review](https://code.claude.com/docs/en/code-review)，核对日期：2026-12-02。）

这些页面里没有打 tag、也没有发布 GitHub Release 的步骤。会拦住合并的评审、等最新基线上 CI 通过才合并、以及发版，仍然是你自己的事。

## 把票交给 Orbi

[Orbi](https://github.com/orbi-build/orbi) 是一个开源 runner，从 action 停下的地方接手。打了 `ai-ready` 的 Issue 就是队列条目：Orbi 认领它，在 worktree 里实现，开 pull request，用另一个会话独立评审，等最新基线上 CI 通过再合并，并记录结果。发版任务——同时带 `ai-ready` 和 `ai-release` 的 Issue——按里程碑的版本号打 tag、发布 GitHub Release。它的编码 agent 是 Pi，不会把你现有的 Claude Code 会话接过来当执行引擎。（[Orbi workflow](https://docs.orbi.build/workflow)，核对日期：2026-12-02；[Orbi 怎么搭在 Pi 上](/zh/guides/pi-coding-agent/)。）

| 环节 | Claude Code GitHub Actions | Orbi |
| --- | --- | --- |
| 谁来改 | Claude，在 workflow 的运行器上 | Pi，在隔离的 worktree 里 |
| 谁来评审 | Claude 发评论；action 不能提交正式 review | 另一个审查会话，结论绑定到它审的那个提交 |
| 谁来合并 | 你，看过改动之后 | runner，在最新基线上 CI 通过之后 |
| 打 tag 与发布 | 不属于这个 action | 发版任务发布 tag 和 GitHub Release |

## 在 Claude Code 里直接交票

Orbi 自己有 Claude Code 插件，写票这一步就留在你已经在的终端里。clone 一次，按会话加载：

```bash
git clone --depth 1 https://github.com/orbi-build/orbi ~/orbi-plugin-src
claude --plugin-dir ~/orbi-plugin-src/integrations/claude-plugin
```

然后两个命令完成交接：`/orbi:ship` 把会话里的任务写成带背景、验收标准和范围外事项的 Issue，你确认后以 `ai-ready` 标签创建；`/orbi:status` 列出这个仓库的交付 Issue 和对应的 pull request。插件用的是你已经登录的 `gh` CLI；它背后的两个 skill（`write-ai-ready-issue` 和 `suggest-ai-ready-issues`）在任何仓库都能用，不要求这个仓库由 Orbi 交付。（[插件与集成](https://docs.orbi.build/ecosystem)，核对日期：2026-12-02；该页的步骤于 2026-11-27 在 Linux 上用 Claude Code 2.1.331 跑过。）

## 交付用哪个模型

Orbi 跑的是 Pi 会话；provider 和 model 来自 runner 的 `orbi.toml`，外加一个 Pi `models.json` 形状的 provider 文件。仓库在 [`templates/pi-providers`](https://github.com/orbi-build/orbi/tree/main/templates/pi-providers) 里按接入方式各给了一个文件。OpenRouter 那个——[openrouter.json](https://github.com/orbi-build/orbi/blob/main/templates/pi-providers/openrouter.json)——指向 `https://openrouter.ai/api/v1`，`api` 是 `openai-completions`，key 从 `$OPENROUTER_API_KEY` 读；里面的模型就是你自己写进副本的那几个。

provider 文档对这个模板给出的证据是免费模型目录，核对于 2026-09-08，并没有测过经 OpenRouter 跑 Claude 模型。所以这条路是你自己验证的配置，不是文档里的既有配对：把模板复制成 `.orbi/pi-providers.json`，把 [OpenRouter 目录](https://openrouter.ai/api/v1/models)里你要的模型 ID 原样加进 `models`，在 `orbi.toml` 里选一个，派发前跑 `orbi check --config orbi.toml`。2026-12-02 那天，这个目录里有 31 个 `anthropic/` 开头的 ID，包括 `anthropic/claude-sonnet-5.5` 和 `anthropic/claude-opus-5.5`；目录是动态的，用之前重新核一遍 ID。不管你把模型接到哪，真正跑的 agent 都是 Pi，不是 Claude Code。（[Providers](https://docs.orbi.build/providers)，核对日期：2026-12-02。）

## 从这里开始

自己装 runner：[orbi-build/orbi](https://github.com/orbi-build/orbi)；也可以让 [Orbi Cloud](/zh/cloud/?ref=seo-claude-code-github-actions) 替你跑同一套 runner。Orbi 和这个 action 逐项怎么比，见 [Orbi 与 Claude Code 对比](/zh/compare/claude-code/)；从标签到带 tag 的发布整条路径，见 [Issue 到发版](/zh/guides/issue-to-release/)。

## 来源与核对日期

- [Claude Code — GitHub Actions](https://code.claude.com/docs/en/github-actions)：安装、两种模式、触发检查、workflow 与 App 权限、最佳实践。核对日期：2026-12-02。
- [Claude Code — Code Review](https://code.claude.com/docs/en/code-review)：评审发什么，以及它本身不批准也不阻止 PR。核对日期：2026-12-02。
- [anthropics/claude-code-action](https://github.com/anthropics/claude-code-action)：action 仓库，MIT 许可。核对日期：2026-12-02。
- [examples/claude.yml](https://github.com/anthropics/claude-code-action/blob/main/examples/claude.yml)：上面照抄的可用 workflow，去掉了注释和可选输入。核对日期：2026-12-02。
- [base-action/src/validate-env.ts](https://github.com/anthropics/claude-code-action/blob/main/base-action/src/validate-env.ts)：没有 `anthropic_api_key` 或 `claude_code_oauth_token` 时失败的那道凭据检查。核对日期：2026-12-02。
- [Capabilities and limitations](https://github.com/anthropics/claude-code-action/blob/main/docs/capabilities-and-limitations.md)：Claude 不能做什么，以及它怎么准备 pull request。核对日期：2026-12-02。
- [Setup guide](https://github.com/anthropics/claude-code-action/blob/main/docs/setup.md)：只含 action 用到的那三项权限的自建 GitHub App。核对日期：2026-12-02。
- [Orbi workflow](https://docs.orbi.build/workflow)：认领、开 PR、独立评审、合并与发版任务。核对日期：2026-12-02。
- [插件与集成](https://docs.orbi.build/ecosystem)：Orbi 的 Claude Code 插件。核对日期：2026-12-02。
- [Providers](https://docs.orbi.build/providers) 与 [openrouter.json](https://github.com/orbi-build/orbi/blob/main/templates/pi-providers/openrouter.json)：OpenRouter provider 文件。核对日期：2026-12-02。
- [OpenRouter 模型接口](https://openrouter.ai/api/v1/models)：2026-12-02 当天列出的 Anthropic 模型 ID。核对日期：2026-12-02。

## 更新记录

- 2026-12-02：第一版。action 的安装、触发、权限和边界都在当天从上面的原文核对；Orbi 那一半来自引擎文档。
