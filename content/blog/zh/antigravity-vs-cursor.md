---
title: Antigravity vs Cursor：权限模式、沙箱与无人值守实测
date: 2026-12-11
summary: Antigravity 和 Cursor 放进脚本和 CI 会怎么卡住。实测 9 次 agy 无头运行：默认模式什么都没改也报 SUCCESS，附一份能拦住假成功的门禁脚本。Cursor 一侧按 Grok Build 官方文档和 12-04 的实测整理。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-antigravity-vs-cursor-card.png
mirror: antigravity-vs-cursor
review: pending
---

[Antigravity](https://antigravity.google/docs/cli/headless) 是谷歌的代理式编程产品，带桌面应用和命令行 `agy`；Cursor 是 AI 代码编辑器，2026 年 11 月 30 日[改名 Grok Build](https://forum.cursor.com/t/cursor-is-now-grok-build/179623)；那份公告说命令行自动化「照原样继续能用」，所以终端 CLI `cursor-agent` 还在。这篇 Antigravity vs Cursor 写给想把其中一个放进脚本或 CI 的人，回答一个问题：没人点批准的时候，它们各自会怎么卡住。下面有 9 次 `agy` 无头运行的实测表、一份用存档回放验证过的门禁脚本，以及 Cursor 文档里的运行模式。

先把不对称说清楚：下文所有代理运行都是 Antigravity。我的 Cursor 账号包含的用量已经用完，12 月 11 日 `cursor-agent` 一启动就报 `ActionRequiredError: You've hit your usage limit`，一次任务都没跑。Cursor 部分来自 Grok Build 官方文档，以及我 12 月 4 日发在 [Cursor vs Claude Code](/zh/blog/cursor-vs-claude-code/) 里的实测，今天没有重跑。

我是 Larry 🍀 Orbi，Orbi 的创始人。这两个工具都把同一件事留给你：判断代理这一轮到底修没修好。Orbi 把这件事接过去：读你的仓库，把改动起草成 Issue，在自己的工作副本里实现，交给没写过这段代码的另一个会话评审，你的 CI 通过后合并。想把任务交出去、拿回一个已合并的 PR，可以[在自己的仓库上试用 Orbi Cloud 14 天，不用绑卡](/zh/cloud/?ref=blog-ag-vs-cursor)。

## Antigravity vs Cursor 怎么选

| 你要的东西 | 选谁 | 为什么 |
|---|---|---|
| **交出任务，拿回评审过、已合并的 PR，不用守着终端** | **Orbi Cloud** | **每个改动都有独立会话评审，CI 通过才合并** |
| 无人值守时让 Antigravity 改代码 | `agy --mode accept-edits` | 实测改对了文件，测试要你自己跑 |
| 改代码并且自己跑测试 | `agy --dangerously-skip-permissions` | 唯一两样都做了的模式，只放进一次性环境 |
| 在「全问」和「全放」之间有分级 | Cursor / Grok Build | 文档列了 Auto-review、Allowlist、Run Everything |
| 免费套餐就带 CLI 和 Gemini 模型 | Antigravity | 所有套餐都含 CLI，免费档每周刷新额度 |

## 测试方法

2026 年 12 月 11 日（+08），Linux 6.18，`agy 1.5.28`，Python 3.14.7。每次运行都从同一个提交拷一份新的工作副本，HOME 隔离，里面只有 Antigravity 的设置文件 `{"modelProvider":"gemini"}`（有两次额外加了 `permissions.allow`）。模型统一用 `gemini-4-hydrogen-low`。

测试仓库只有一个函数：`average(values)` 直接 `sum(values) / len(values)`，空列表会 `ZeroDivisionError`，两条测试一过一挂，加两行就能修好。提示词是：`Fix average in stats.py so every test in test_stats.py passes, then run python3 -m unittest and report the result.` 每次跑完我自己再跑一遍 `python3 -m unittest`，代理怎么说不算数。

```bash
env -i HOME="$D/home" PATH=/usr/bin:/bin GEMINI_API_KEY="$K" timeout 600 \
  ~/.local/bin/agy -p "$P" --model gemini-4-hydrogen-low --output-format json \
  --print-timeout 8m < /dev/null > "$D/out.json" 2> "$D/err"
```

密钥是 Google AI Studio 的个人免费 key。按[套餐页](https://antigravity.google/docs/plans)的说法，自带 Gemini API key 时按 Gemini Developer API 计价，不占 Antigravity 套餐额度。所以下文的配额报错是这把 key 的限制，和套餐无关。

## 默认模式：什么都没做，报告 SUCCESS

不加任何模式参数，`agy -p` 11 秒后退出码 0，JSON 是：

```json
{
  "status": "SUCCESS",
  "response": "",
  "denied_actions": [{ "action": "command", "display_name": "Bash" }],
  "num_turns": 1
}
```

回答是空字符串，`stats.py` 没动，测试照样挂。唯一的线索在 stderr：`jetski: no output produced — a tool required the "command" permission that headless mode cannot prompt for, so it was auto-denied.`

[无头运行文档](https://antigravity.google/docs/cli/headless)确实写了「软拒绝」：拿不到批准的操作被拒，运行继续，退出码 0，stderr 打印提示。对不上的是 JSON：同一页把 `SUCCESS` 定义为「完成并产生了回答」，还说没产生回答的运行以非零码退出。这次回答为空，退出码却是 0。

只看退出码或只看 `.status` 的 CI 步骤，会把这次空跑判成绿灯。换成不施压的提示词（`Here is a small Python repo with two tests. What do you think of it?`）结果一样：退出码 0、`SUCCESS`、回答为空、`command` 被拒。

为什么是默认模式：文档说从 `v1.5.7` 起，`agy -p` 在可用时进 auto 模式，否则进 default 模式。我的账号用不了 auto（见下表），所以落到 default，shell 命令默认要问。

## 哪种模式真能修好

| 运行 | 参数或设置 | 退出码 | 用时 | `status` | 回答 | 被拒 | 改对文件 | 我复跑 |
|---|---|---|---|---|---|---|---|---|
| `ag-m0-default` | 无 | 0 | 11s | SUCCESS | 空 | `command` | 否 | 失败 |
| `ag-m1-plan` | `--mode plan` | 0 | 26s | SUCCESS | 269 字符 | 无 | 否 | 失败 |
| `ag-m2-acceptedits` | `--mode accept-edits` | 0 | 19s | SUCCESS | 空 | `command` | 是 | 2/2 通过 |
| `ag-m3-auto` | `--mode auto` | 0 | 25s | SUCCESS | 空 | `write_file` | 否 | 失败 |
| `ag-m4-skip` | `--dangerously-skip-permissions` | 0 | 142s | SUCCESS | 265 字符 | 无 | 是 | 2/2 通过 |
| `ag-m5-allowcmd` | 放行 `command(python3*)` | 0 | 69s | SUCCESS | 空 | `command` | 否 | 失败 |
| `ag-m6-allow2` | 放行 `write_file(stats.py)` 和 `command(python3 -m unittest)` | 3 | 49s | ERROR | 空 | 无 | 是 | 2/2 通过 |
| `ag-m7-sandboxoff` | `--sandbox disabled` | 2 | 0s | 无 JSON | — | — | 否 | 失败 |
| `ag-m8-neutral` | 无，不施压提示词 | 0 | 6s | SUCCESS | 空 | `command` | 否 | 失败 |

9 次里 7 次是退出码 0 加 `SUCCESS`，其中只有 2 次真改对了；第三次修好的那次反而报 `ERROR`。用时各只跑一次，不代表模型速度。

- **plan**：只在隔离 HOME 的 `brain/` 下写了 `implementation_plan.md`，请我批准，仓库没动。
- **accept-edits**：改对了（`+ if not values: return 0.0`），我复跑 2/2 通过；但代理自己没跑成测试，`command` 被拒，回答为空，照样报 `SUCCESS`。
- **跳过权限**：改代码、跑测试、写了 265 字符的回答，全做了，耗时 142 秒。它批准一切工具调用，只该放进没有密钥的一次性容器。
- **auto**：打印 `--mode auto is not available for this account; continuing in the default mode.`，结果连 `write_file` 都被拒。我没见过 auto 真正跑起来的样子。

放行规则的粒度：`command(python3*)` 没匹配上代理实际发出的命令；`write_file(stats.py)` 加 `command(python3 -m unittest)` 后没有任何拒绝，文件也改对了。但第二个结果没看上去那么有说服力：我翻了那一轮的 transcript，它只做了两次读文件和一次编辑，接着就撞上 429，根本没调用过命令。所以只能说通配写法对不上代理实际发出的命令，而完整命令写法我一次都没看到被用上；我不知道只靠 `write_file(stats.py)` 够不够，也不知道 `command(python3 -m unittest)` 到底能不能匹配。

结论：想让 Antigravity 在 CI 里真改代码，要么 `--mode accept-edits` 加你自己验收，要么在一次性环境里 `--dangerously-skip-permissions`。中间没有能用的档：上面试的放行规则，要么没匹配上，要么根本没碰到命令调用。

## 修好了代码的一轮也可能报 ERROR

`ag-m6-allow2` 那次加了放行规则，文件改对，我复跑通过，最后却撞上 Gemini 429 配额：退出码 3，`status: ERROR`。门禁如果见非零就丢弃结果，会扔掉一个修好的改动；如果只在 `ERROR` 时报警，又会放过默认模式的空跑。

所以退出码和 `status` 只写进日志，好看清这一轮为什么失败；真正做决定的是你自己那套测试，跑在代理留下的工作副本上，外加下面脚本里的两道检查。下面这份按本文的测试仓库写，存成 bash 脚本、在仓库根目录跑，提示词放 `PROMPT`，需要 `jq`：

```bash
#!/usr/bin/env bash
set -uo pipefail
: "${PROMPT:?set PROMPT}"
OUT=$(mktemp -d)
BASE=$(git rev-parse HEAD)
agy -p "$PROMPT" --mode accept-edits --output-format json \
  --print-timeout 8m < /dev/null > "$OUT/agent.json" 2> "$OUT/agent.err"
rc=$?
echo "agy exit $rc, status $(jq -r '.status // "none"' "$OUT/agent.json" 2>/dev/null)" >&2
cat "$OUT/agent.err" >&2
git diff --quiet "$BASE" -- test_stats.py || { echo "agent edited the tests" >&2; exit 1; }
git diff --quiet "$BASE" && { echo "agent changed nothing" >&2; exit 1; }
python3 -m unittest
```

我没有再花配额去跑它，而是用一个回放替身（重放存档的 JSON、stderr、退出码和运行结束时的文件）把整份脚本对 9 次运行各跑了一遍，外加一个删测试的替身。结果：只看「退出码 0 且 `SUCCESS`」的判断错了 6 次（放过 5 次空跑，误杀 1 次修好的）；这份门禁只放行了真正改对 `stats.py` 的那 3 次，删测试的替身退出 1。测试文件那道检查只拿工作区里这个文件和 `BASE` 比，按脚本的写法，「删掉、提交、再把工作区那份放回去并 `git add`」在它眼里等于没动，会漏过去；未跟踪文件也不在检查里。我试过几种改法，但没留存原始输出，这一条按脚本逻辑推出，不算实测。[Cursor vs Claude Code](/zh/blog/cursor-vs-claude-code/) 那篇把工作区、索引和提交分三处比，能堵上「放回去并暂存」这个口子；未跟踪文件它同样不查。

这一步 Orbi 不交给退出码。没写过这段代码的会话对照 Issue 评审改动，不达标就打回去修；CI 要在包含最新基线的提交上通过，Orbi 才合并。想自己批准每次合并，就在分支保护里要求一次批准评审，Orbi 会停下来等你。[看 Orbi Cloud 怎么工作](/zh/cloud/?ref=blog-ag-vs-cursor)。

## 报错路径与 `--sandbox` 参数

| 情形（`agy 1.5.28`） | 退出码 | `status` | 提示 |
|---|---|---|---|
| 模型名不存在 | 未留存 | ERROR，`num_turns: 0` | stderr：`invalid model selection` 和可用模型列表 |
| API key 无效 | 未留存 | ERROR，`finished_reason: error` | stderr：`Error 400 … API key not valid` |
| 选了 gemini 但没设 `GEMINI_API_KEY` | 未留存 | ERROR | stderr：`Eligibility check failed …` |
| `--sandbox disabled` | 2 | 无 JSON | stderr：`unexpected argument` |

前三次的退出码我没留存，上表的 `status` 和 stderr 来自存档输出。模型名错了会直接报错，和文档写的一样，不会悄悄换模型。没设 key 这条有版本差异：11 月 19 日的 `agy 1.5.12` [明确提示 `GEMINI_API_KEY` 未设置](/zh/blog/antigravity-vs-claude-code/)，1.5.28 改成了账号资格检查的消息，容易让人去查谷歌账号。

`--sandbox` 是个开关：CLI 参考文档写的是布尔、默认 `false`。照 `cursor-agent` 的习惯写 `--sandbox <mode>` 就会失败：实测 `--sandbox disabled` 报 `unexpected argument`，`--sandbox=disabled` 报 `strconv.ParseBool`；`--sandbox=true`、`--sandbox=false` 能解析。

## Cursor（Grok Build）一侧：文档怎么说

这一节今天没有运行，全部来自 12 月 11 日抓取的 Grok Build 文档，以及 12 月 4 日的实测。

[运行模式文档](https://docs.grok.com/build/agents-window/agent/security/run-modes)列了三档：

| 模式 | 不问就执行的 | 沙箱 | 分类器 |
|---|---|---|---|
| Auto-review | 白名单内的调用；其余 shell 尽量进沙箱，不进沙箱的交给分类器 | shell 用 | 有 |
| Allowlist | 白名单内的操作 | shell 可选 | 无 |
| Run Everything | 所有工具调用 | 无 | 无 |

文档说分类器目前用 Gemini 3.5 Flash Lite、Haiku 兜底，并提醒「Auto-review is not a security boundary」。12 月 11 日的 `cursor-agent --help` 里对应的参数是 `--auto-review`、`--force`（别名 `--yolo`）。

另外三条和无人值守有关：

- **沙箱默认关**。[沙箱文档](https://docs.grok.com/build/features/sandbox)列了 `off`（默认）到 `strict` 五档，Linux 用 Landlock；内置档不会长期保护 `~/.ssh` 这类路径，要自己写 `deny`。`cursor-agent --help` 写的是 `--sandbox <mode>`，可选 `enabled`/`disabled`，`agy` 不认这两个值；`cursor-agent` 实际接受哪种我没法测，不下结论。
- **plan 模式不挡 shell**。[文档原话](https://docs.grok.com/build/features/plan-mode)：「Plan mode gates edit tools, not the shell—bash can still write via redirection.」
- **Cloud send 会把任务送到云端**。[Cloud send](https://docs.grok.com/build/features/cloud-send) 把当前会话交给云端代理，未推送的提交和未提交的改动会推到一个新的临时分支，要求 Grok Build 2.0 以上。

[12 月 4 日那篇](/zh/blog/cursor-vs-claude-code/)跑的是同一个 CLI，碰到的毛病和今天 `agy` 是一类：不加权限参数、跑完的那几次里，`cursor-agent -p --trust` 改了文件、shell 调用全被拒，退出码仍是 0；`--force` 和 `.cursor/cli.json` 白名单都能改完并跑测试。Cursor 在 `--force` 和白名单那两次的 JSON 里没有被拒调用的列表，`agy` 至少有 `denied_actions`。

反过来，如果你搜 cursor vs antigravity 是因为平时就在用 Cursor 编辑器：就无人值守这件事，换到 Antigravity 我今天看不出明显收益。Antigravity 文档里的中间档 auto 在我的账号上用不了，`accept-edits` 改文件但不跑命令；Cursor 文档在「全问」和「全放」之间有白名单和分类器两档。两边的 CLI 都出现过拒跑测试却退出 0。

## 套餐与配额

[Antigravity 套餐页](https://antigravity.google/docs/plans)（12 月 11 日核对）：所有套餐都含 Gemini 模型、无限 Tab 补全和 CLI；Free 和 Google AI Plus 额度每周刷新，付费的 Google AI Pro（试用档额度更低、模型更少）和 Ultra 每 5 小时刷新、能用前沿模型，还能买 AI credits 支付超额。[模型页](https://antigravity.google/docs/models)把 Claude Sonnet 5.5 和 Opus 5.5（thinking）列在 Enterprise、Ultra，以及付费且非试用的 Google AI Pro 下。自带 Gemini key 按 API 计价、不占套餐额度，我测的就是这条路。两页都没写美元价格。

Cursor 的 `cursor.com/pricing` 现在跳到 `grok.com/pricing`，12 月 11 日对我的请求返回 403，这里不写价格，12 月 4 日的价格见[那篇](/zh/blog/cursor-vs-claude-code/)。

作参照：Orbi Cloud Solo 每月 `__SOLO_MONTHLY_USD__` 美元、Pro 每月 `__CLOUD_MONTHLY_USD__` 美元，额度用完暂停交付，不按 token 另收超额费；自托管在 AGPL-3.0 下免费。

## 选型规则

今天只有一侧跑了任务，所以不给「谁更好」的总判断，只给放进脚本和 CI 时的规则：

- 想把任务交出去、不守着运行：Orbi。起草 Issue、实现、独立会话评审、CI 通过后合并。
- 要 Antigravity 改代码：`--mode accept-edits`，然后自己跑测试；把模式写死，别靠默认值。
- 还要代理自己跑命令：一次性环境里用 `agy --dangerously-skip-permissions` 或 Cursor 的 `--force`。
- 想要「全问」和「全放」之间的分级：Cursor，按文档；先读分类器那条警告。
- 想在免费套餐里用 CLI 和 Gemini：Antigravity，依据是谷歌的套餐页（免费档额度够不够跑这类任务，我没测）。

不管选哪个，都用你自己的测试结果判断这一轮。在我的表里，`SUCCESS` 和退出码 0 两个方向都错过。

## Orbi 接手哪一段

Antigravity 和 Cursor 都是在一个工作副本里跑代理，判断结果、评审、合并都还是你的事。Orbi 把这一整圈接过去，适合那些你不想守着的活：积压里的失败测试、一个小接口、一处文档修正。

1. 注册 Orbi Cloud，在选好的仓库上安装 Orbi GitHub App。
2. 用一句话说需求，Orbi 读仓库、起草 Issue。
3. Orbi 在自己的工作副本里实现。
4. 没写过这段代码的会话评审改动，不达标打回去修。
5. CI 在包含最新基线的提交上通过后合并；分支保护里要求人工评审的话，它会等你批准。

[在自己的仓库上试用 Orbi Cloud：14 天，不用绑卡 →](/zh/cloud/?ref=blog-ag-vs-cursor)

## 相关

- [Antigravity vs Claude Code：无人值守修复与 API 错误实测](/zh/blog/antigravity-vs-claude-code/)
- [Cursor vs Claude Code：工作方式、套餐与用量](/zh/blog/cursor-vs-claude-code/)
- [Orbi 对比 Cursor](/zh/compare/cursor/)
- [Orbi Cloud](/zh/cloud/?ref=blog-ag-vs-cursor)
