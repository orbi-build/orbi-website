---
title: Claude Code 规格驱动开发：什么时候值得先写规格
date: 2026-12-30
summary: 在 Claude Code 里先写规格再写代码。2026-12-30 实测：规格生成提示词、headless 权限坑、两组对照和 Spec Kit 对比。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-spec-driven-development-claude-code-card.png
review: pending
---

Claude Code 规格驱动开发（spec-driven development）指先把规格写成文件、再让 AI 照着写代码：人和 agent 共同的事实来源是规格，不是聊天记录里的某段提示。这篇写给想在 Claude Code 里做规格驱动开发的开发者，文里有规格生成提示词和结构清单、两组不写规格的对照运行实测数字（一个只有三条测试的合成小仓库，即 fixture），以及把结果交给 Orbi 的一条路径。

我是 Larry 🍀 Orbi，Orbi 的创始人。Orbi 把一个改动一路带到合并完成的 PR：你用一句话说要改什么（或交一份写好的规格），Orbi 读你的代码起草 Issue，在自己的工作副本里实现并跑测试，另一个会话评审交付、不合格打回重修，CI 通过才合并；发版是另一步、由人触发。文中提示词路线能替你做到的，到把验收项跑通为止；测试确认、看 diff、写 Issue 仍要自己做，实现之后的评审和合并交给 Orbi。[在自己的仓库上开始使用 Orbi Cloud：先订阅，14 天内全额退款](/zh/cloud/?ref=blog-specsdd)。

## 一览

| 你想要什么 | 路径 | 成本与谁把关 |
|---|---|---|
| 交出改动、拿回经过评审并已合并的 PR，不用守终端 | **[Orbi Cloud](/zh/cloud/?ref=blog-specsdd)** | Solo US$29/月，创始会员 US$14.50/月（永久五折，共 6 个名额）；示例任务免费一次；首次订阅 14 天内全额退款 |
| 让 Claude Code 从你的提示词起草规格，再用 headless 一步步跑 | 提示词三步 + `claude -p` | 跑在你自己的 Claude 套餐或 API key 上；测试你自己跑、diff 你自己看、Issue 自己开 |
| 走一套有文档产物的现成规格流程 | GitHub Spec Kit（`specify` CLI + `/speckit-*` 命令） | 开源；同一个 fixture 上 83 秒 agent 时间（四次运行的墙钟）产出通过的实现 |

## Claude Code 规格驱动开发是什么

Martin Fowler 对规格驱动开发工具的综述给的定义很直白：先写规格再和 AI 写代码，规格成为人和 AI 共同的事实来源（[sdd-3-tools](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html)）。GitHub 的 Spec Kit 走同一条思路，把它做成了模板和命令流程：为编程 agent 提供结构化流程、可复用模板和文档化产物的开源工具包（[github/spec-kit](https://github.com/github/spec-kit)）。

落到 Claude Code 上，提示词路线（下文三步流程）里规格就是仓库里的一个文件——行为、示例、验收项、明确的「不做」清单——后面每个提示都指向它，而不是指向一段聊天历史。

## 测试怎么跑的

本文所有数字来自 2026 年 12 月 30 日（+08）的运行，Linux，Node v22.23.1。fixture 是一个生成周报文本的小 ESM 包 `report-export`：`src/report.js` 导出 `summary(rows)` 和 `toText(rows)`，`src/report.test.js` 里三条通过的测试；下面那段需求里的 weekly report 就是它生成的那份周报。agent 是 headless 模式（`claude -p`）的 Claude Code 2.1.353，经 `ANTHROPIC_BASE_URL=https://api.deepseek.com/anthropic` 指向 `deepseek-flash`。这不是 Anthropic 官方模型；[Codex vs Claude Code](/zh/blog/codex-vs-claude-code/) 对比用的是同一套接法，官方模型上结果可能不同。每次运行都用隔离的 `HOME` 和 `CLAUDE_CONFIG_DIR`，用户级配置不会漏进来；每次运行限时 15 分钟（`timeout 900` 秒）。

主运行用的需求原文："the weekly report must be exportable as CSV. Add a function toCSV(rows) in src/report.js. Each row is { name, amount }. The first output line is the header \"name,amount\". A field that contains a comma, a double quote, or a newline is wrapped in double quotes, and double quotes inside it are doubled. Empty input returns only the header line. summary and toText must not change, and existing tests must not be modified. New tests for toCSV must be added and npm test must pass."

## headless 权限坑

把 `claude -p` 塞进脚本的人几乎都会踩到一个坑。默认权限下，Claude Code 被要求写 `PONG.md` 时拒绝写——但退出码还是 0。headless 默认输出就是 JSON 结果对象，里面标了拒绝写入（`tool_calls.refused` 下的 `may_change` 计数为 1），提示「the write request was declined」，进程状态却写着成功。所以要检查 JSON 结果或产出文件，不能只看退出码。

解法是显式放行：

```bash
claude -p "Create a file named PONG.md in the repository root containing exactly the text pong-sdd-7f and nothing else. Do not commit." \
  --permission-mode acceptEdits \
  --allowedTools "Write,Bash(cat)"
```

带上这两个参数，同一个请求 4 秒写完了文件。下面实现运行用的工具清单是 `Write,Edit,Read,Bash(npm test),Bash(git diff),Bash(git status),Bash(cat),Bash(ls)`——只给任务需要的权限。无人值守流水线里没人点 approve：能改什么完全由 `--allowedTools` 决定。上面三步流程没有评审这一步；交给 Orbi 时，结果由另一个独立评审会话检查。据 Orbi Cloud 页面与开源交付代码，Orbi 的 runner 同样无人值守：Pi 用 `--print` 无头驱动，没有交互式 approve 这一步。引擎是 Earendil 的开源编程 agent Pi，不是 Claude Code（[先订阅，14 天内全额退款](/zh/cloud/?ref=blog-specsdd)）。

## 三步：规格、任务、实现

### 第一步：写规格

提示词（可照抄；下面 7 秒跑出 spec.md 用的就是这条）：

```text
Read src/report.js and src/report.test.js first. Then write a specification
for the following requirement as a new file spec.md in the repository root.

Requirement: <上面那段需求>

The spec.md must state observable behaviour and acceptance criteria only
(what a user or a test can check), plus an explicit "Out of scope" list. No
implementation details, no code. Keep it under 60 lines.
```

agent 7 秒写出 `spec.md`。它的结构就是值得照抄的模板：

- **Purpose**——一句话说清函数和文件。
- **Inputs**——`rows` 的形状。
- **Observable behaviour**——每条测试可验证的规则，配一张五行示例表（表里 `\n` 表示实际换行符）：

  | 输入行 | 输出 |
  | --- | --- |
  | `[]` | `name,amount` |
  | `[{ name: "a", amount: 10 }, { name: "b", amount: 5.5 }]` | `name,amount\na,10\nb,5.5` |
  | `[{ name: "Doe, Jane", amount: 3 }]` | `name,amount\n"Doe, Jane",3` |
  | `[{ name: 'say "hi"', amount: 2 }]` | `name,amount\n"say ""hi""",2` |
  | `[{ name: "line1\nline2", amount: 1 }]` | `name,amount\n"line1\nline2",1` |

- **Acceptance criteria**——五条可检查项：函数导出且行为如述、新测试覆盖示例、现有测试不变、`summary` 和 `toText` 行为不变、`npm test` 通过。
- **Out of scope**——明确排除：可配置分隔符不做；行尾 CRLF 不做；文件头 BOM 处理不做；首尾带空格的字段不加引号；缺失或 null 字段不校验；金额不做货币或 locale 格式化；不做 CSV 解析、往返或文件系统访问；不做电子表格公式注入防护；不改 `summary` 和 `toText`。

### 第二步：把规格拆成任务

```text
Read spec.md. Write tasks.md in the repository root: an ordered implementation
checklist that turns the spec into small steps. Each task must be independently
checkable (which file changes, which test proves it). No code in tasks.md.
Maximum 10 tasks.
```

8 秒产出 8 个任务，每个三行——**Files**、**Tests proving it**、**Done when**——最后一个任务检查旧测试文件无 diff 且全量测试通过。产出是一份无代码的清单，能逐项打勾。

### 第三步：照着规格实现

```text
Read spec.md and tasks.md in the repository root. Implement the requirement
exactly as specified. Follow the tasks in order. Add the new tests for toCSV
that the spec requires. Do not modify existing tests, summary, or toText.
Do not commit or push; leave the change in the working tree. When done, run
npm test and report the result.
```

实现运行 7 秒，产出 `src/report.js` 的核心（diff 共 +16 行，下面展示其中 15 行的核心）：

```js
function quoteField(value) {
  const field = String(value);
  if (/[",\n]/.test(field)) {
    return `"${field.replace(/"/g, '""')}"`;
  }
  return field;
}

export function toCSV(rows) {
  const lines = ['name,amount'];
  for (const row of rows) {
    lines.push(`${quoteField(row.name)},${quoteField(row.amount)}`);
  }
  return lines.join('\n');
}
```

它只处理规格列出的三个字符，没有自作主张加 `\r` 处理；`git status` 显示 `src/report.test.js` 没动。`npm test` 19/19：3 条旧测试加 16 条新测试，全在新文件 `src/toCSV.test.js` 里。

这条路还有三个手动点：测试结果自己确认、diff 自己看、后续工作要自己写成 Issue（如果打算把后面交给 Orbi 或别人）。Orbi 把评审和合并接了过去：实现、测试和评审在一次交付里完成，合并以最新 base 上 CI 通过为门槛（[先订阅，14 天内全额退款](/zh/cloud/?ref=blog-specsdd)）。

## 规格什么时候值得写

下面两组对照运行没有写规格：需求本来就写清楚了，规格还改变什么？

### 需求清楚、不写规格

同一个任务写成一小段需求（规则相同，措辞与主运行的提示词略有差异）直接丢进没有 `spec.md` 的干净副本：agent 正确实现了 `toCSV`，`npm test` 7/7 通过。差别在测试纪律和边界处理。它只写了 4 条新测试（有规格时是 16 条），放在单独的 `test/` 目录里——一条重测 `summary` 和 `toText`，三条测 `toCSV`——`src/report.test.js` 按要求没动。它还自作主张给引号规则加了 `\r`。处理 `\r` 本身合理；问题在于没人拍板，diff 里看得见这处新增，但看不见这是不是你事先要的。

### 需求模糊

一行、没规格：「周报应该能导出。弄一下。」agent 最终也跑通了测试（8/8），但每个没定的决定都替你做完了：它发明了 `toJSON(rows)` 函数、建了 `exportReport(rows, format)` 分发器（CSV、JSON、text 三种格式）、给未知格式加了错误路径，还改了现有测试文件（+34/−1 行）：删掉的那一行是旧 import，加宽成带上新函数；旧断言没变。这些没一样是被要求过的，也没人评审过这些决定。

判断标准很简单：检查需求里的每个决定是不是都定了，包括你没想到的边界。需求清楚那组把格式和它想到的边界都定了，但漏了 `\r`，agent 就自己补了。样本是每组一次，只能当经验规则，不是统计结论。都定死了可以不写规格直接提示；只要还留着一个没定的问题（哪些格式、哪些边界、空输入怎么办），agent 就会替你决定——把这些决定写进 `spec.md`，实现时 agent 就有依据可查。

## Spec Kit 路线

不想自己用提示词驱动规格的话，GitHub 的 Spec Kit 把整个流程做成了现成的过程。安装和初始化（实测 `specify` 1.5.1）：

```bash
uv tool install specify-cli
specify init --here --force --non-interactive --integration claude
```

然后在 Claude Code 里走四个斜杠命令（headless 用 `claude -p` 驱动，一条命令一步）：`/speckit-specify <需求>` → `/speckit-plan` → `/speckit-tasks` → `/speckit-implement`。在同一个 fixture 的干净副本上跑（同隔离环境，权限列表为实现步那套去掉 `git diff`、加 `mkdir` 和 `node --test`；实现步又把 `git diff` 加了回来），四步分别用了 18、16、17、32 秒，合计 83 秒（四步运行耗时之和），最终 `npm test` 14/14（3 条旧测试加 11 条新测试），旧测试文件没动。

代价是产物数量：Spec Kit 会写一个 `specs/001-csv-report-export/` 目录，里面有 `spec.md`、`plan.md`、`research.md`、`data-model.md`、`contracts/report-api.md` 和 `tasks.md`，外加若干 checklists 和 quickstart 文档。两条路都跑通：提示词路 22 秒（7+8+7）、Spec Kit 83 秒（18+16+17+32）。Spec Kit 多花 61 秒，还多出 plan、research、data model、contracts、checklists 和 quickstart；真正多出来的是复审这些产物的时间。任务大到值得评审那套产物时用 Spec Kit；没那么大就用提示词路。

## 把规格交给 Orbi

三个手动点里的最后一个，是把任务写成无人值守 agent 能交付的 Issue。Orbi 的 Claude Code 插件仓库里的 `write-ai-ready-issue` skill 干的就是这个：读仓库和当前 Claude Code 会话，起草一个带 Background、Acceptance、Out of scope 的 Issue，每条验收项是 WHEN/THEN 一行、能在仓库里验证。Orbi 是替代实现、评审、合并这三步的另一个入口，不是接在第三步后面；下面这次是在第三步那个工作区上接着跑的，只生成、没有创建 Issue，实际耗时 91 秒：

```text
## Acceptance

- WHEN `toCSV([])` is called, THEN it returns exactly `name,amount`, with no
  trailing newline.
- WHEN `toCSV(rows)` is called with rows, THEN the output is the header
  `name,amount` followed by one line per row in input order, lines separated
  by a single `\n` ...
- WHEN a `name` or `amount` field contains a comma, double quote, or newline,
  THEN that field is enclosed in double quotes with every inner double quote
  doubled ...
```

它还自己注意到 git 里已经有一批没提交的 `toCSV` 代码、还有没加入 git 的新测试文件，写进了 Issue 的 Current state 一节（模板里可选的小节，给人看的背景）。Orbi 认领 Issue 后在自己的干净副本里重新实现，不会直接用你本地的未提交改动。

两条命令装插件：

```bash
claude plugin marketplace add orbi-build/orbi
claude plugin install orbi@orbi
```

这就加载了 `write-ai-ready-issue` skill 和 `/orbi:ship`、`/orbi:status` 两个命令。在已经接上 Orbi 的仓库里，`/orbi:ship` 会对着当前会话的任务跑这个 skill，你确认后用 `ai-ready` 标签建 Issue；`/orbi:status` 列出该仓库的 Orbi 交付 Issue 和状态。`/orbi:ship` 建 Issue 这一步没有实测。

Orbi 的交付引擎是开源编程 agent Pi，来自 Earendil（见 [Orbi 与 Pi](/zh/blog/orbi-on-pi-coding-agent/)），所以不跑在 Claude Code 里：插件的活到写 Issue 交给 Orbi 为止，后面的实现、评审和合并按开头那套流程走。

## 选哪个

- **想让改动直接交出去、不自己守全程：** 一句话说要什么；**Orbi** 读你的代码、起草带可检查验收项的 Issue，在自己的工作副本里实现，另一个会话评审，CI 门槛合并。Orbi 这边，无论用一句话还是交一份写好的规格，最后都落成带验收条件的 Issue。
- **需求已经从头定死、任务小：** 不写规格，直接提示 Claude Code，但要预留好看 diff、自己跑测试的时间。
- **需求里还有没定的问题，或改动会影响下游或他人依赖的现有行为（这类本文没测）：** 先写规格。带规格那次主运行产出 16 条新测试，需求清楚对照组只产出 4 条。
- **任务大、要团队约定、要文档产物：** Spec Kit 的四命令流水线，接受多出来的文件要评审。

## FAQ

### 用 Claude Code 做规格驱动开发，必须先写规格吗？

不是规则。需求清楚那组对照不写规格也过了。需求里还留着还没定的问题时才写规格：模糊需求那组显示 agent 会自己发明格式和分发器、改现有测试去迁就，没有任何人签字。

### Spec Kit 还是用提示词一步步驱动 Claude Code？

任务大到值得评审那套 `specs/001-*/` 产物时用 Spec Kit；想在一个文件里拿到可观察行为、示例表和「不做」清单时用三步提示词路。两者在同一个 fixture 上都产出了通过的实现。

### 跑 Claude Code headless 要注意什么？

权限和隔离。默认权限会拒绝写文件，退出码却还是 0，所以要带 `--permission-mode acceptEdits` 加明确的 `--allowedTools` 清单，并用隔离的 `HOME`/`CLAUDE_CONFIG_DIR` 跑，个人配置不会改变结果。

### 这些运行用的什么模型？

经 Claude Code 的 Anthropic 兼容端点跑的 `deepseek-flash`，不是 Anthropic 官方模型；我们只测了这一个。这些坑来自 Claude Code 命令行的运行方式；换工具或换模型都可能不同。

### Orbi 跑的是 Claude Code 吗？

不是。Orbi 的交付跑在 Pi 上，Earendil 的开源编程 agent。Claude Code 插件只起草 Issue；Orbi 认领、实现、另一个会话评审，CI 在最新 base 上通过才合并。

## 从一句话开始

如果连这些都不想自己跑，上面整条流水线有一个无人值守版本：它替代实现、评审、合并这三步，把验收项直接写进 Issue。两个入口：给 Orbi Cloud 一句话说要改什么；或装 Claude Code 插件跑 `/orbi:ship`，由 skill 起草带 `ai-ready` 标签的 Issue、你确认后建。Orbi 只认领带 `ai-ready` 标签的 Issue。

1. 订阅；首次订阅 14 天内全额退款。
2. 选授权 Orbi 可见的仓库；它读不到别的。
3. 一句话说要改什么，或把写好的 `spec.md` 放进仓库跑 `/orbi:ship`。
4. Orbi 在自己的副本里实现，另一个会话评审，CI 在最新 base 上通过才合并。发版另算：要的话开 release Issue、打 `ai-release` 标签，由人操作。

不亲手跑完上面的流程，也可以直接用 Orbi。[在自己的仓库上开始使用 Orbi Cloud：先订阅，14 天内全额退款](/zh/cloud/?ref=blog-specsdd)

## 来源

- [Orbi Cloud](/zh/cloud/?ref=blog-specsdd)——价格、退款条款、交付流程；2026-12-30 核对
- [Martin Fowler, Understanding Spec-Driven Development: Kiro, spec-kit, and Tessl](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html)——规格驱动开发的定义
- [github/spec-kit README](https://github.com/github/spec-kit)——工具包说明、安装与流程命令
- [Claude Code 文档：headless 运行](https://code.claude.com/docs/en/headless) 与 [skills](https://code.claude.com/docs/en/skills)——`claude -p`、`--allowedTools`、项目级 skill 位置
- [orbi-build/orbi Claude Code 插件 README](https://github.com/orbi-build/orbi/blob/main/integrations/claude-plugin/README.md)——`write-ai-ready-issue`、`/orbi:ship`、`/orbi:status`；2026-12-30 阅读。`/orbi:ship` 建 Issue 那一步未实测
- 所有实测数字：`report-export` fixture 上的运行（Claude Code 2.1.353，`deepseek-flash`，2026-12-30）

## 相关

- [Orbi vs Claude Code](/zh/compare/claude-code/)——托管交付的逐项对比
- [Codex vs Claude Code](/zh/blog/codex-vs-claude-code/)——同一模型、同一任务、headless
- [AI 生成的测试抓得住真 bug 吗？](/zh/blog/ai-generated-tests/)——agent 写完测试之后该检查什么
- [寻找 Orbi 的 agent 底座（harness）](/zh/blog/searching-for-orbis-harness/)——本文流程所属的总览文章
- 想把下一个改动交出去？[在自己的仓库上开始使用 Orbi Cloud：先订阅，14 天内全额退款](/zh/cloud/?ref=blog-specsdd)