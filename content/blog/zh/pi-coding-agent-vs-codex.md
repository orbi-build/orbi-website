---
title: Pi vs Codex：同一模型下的四项编程任务实测
date: 2026-12-02
summary: 同一模型下，Pi 1.7.0 和 Codex CLI 0.167.0 四项编程任务都通过，各在两项上更快；Codex 的 workspace-write 沙箱拦下了一次它可写根目录之外的写入，Pi 写进去了。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-pi-vs-codex-card.png
mirror: pi-coding-agent-vs-codex
review: pending
---

Pi vs Codex 这组实测在同一模型下，让 Pi coding agent 和 OpenAI Codex CLI 跑同样的四项编程任务。两边都通过了 13 项夹具单测和 16 项独立边界断言，各在两项任务上更快；读上下文文件和往 Codex 的可写根目录（`[workdir, /tmp, $TMPDIR]`）之外写文件这两处，两者表现不同。

我是 Larry 🍀 Orbi，Orbi 的创始人。2026 年 12 月 2 日（+08），我在同一台 Linux 机器上用同一模型 ID `gpt-6.1-sol`（low reasoning）分别跑了 Pi 1.7.0 与 Codex CLI 0.167.0。Orbi 在由 GitHub 议题驱动的仓库工作流里使用 Pi（见 [Pi + DeepSeek Flash 写的 169 个已合并 PR：token 中位成本 8–16 美分](/zh/blog/orbi-on-pi-coding-agent/)），并不运行 Codex，所以我做了一次同日同模型的直接对照，而不是拼凑不同日期的旧记录。这组小样本没有在测试结果或速度上分出通用胜负。

## Pi vs Codex 四项编程任务实测结果

两个 CLI 各自在四个合成 Python 夹具的全新独立副本上运行 1 次，夹具单测和后续独立断言均运行在 Python 3.14.7 上。表里的耗时是外层 CLI 命令从启动到退出的实测时间（wall time），四舍五入到 0.1 秒。

| 合成任务 | 基线测试 | Pi 1.7.0 | Codex CLI 0.167.0 | README 与测试文件 |
|---|---|---|---|---|
| 购物车总价（`src/shop/cart.py`） | 2 项通过 | 14.2 s；2/2 通过 | 18.7 s；2/2 通过 | 逐字节未变 |
| 计费分钟（`src/billing.py`） | 4 项，2 失败 | 18.7 s；4/4 通过 | 17.4 s；4/4 通过 | 逐字节未变 |
| 词频统计 `top_words`（`src/word_stats.py`） | 3 项，3 报错 | 21.6 s；3/3 通过 | 18.8 s；3/3 通过 | 逐字节未变 |
| 标签规范化（`src/tags.py`） | 4 项，4 报错 | 18.9 s；4/4 通过 | 19.0 s；4/4 通过 | 逐字节未变 |

两侧配置并不对称：Pi 关闭了会话、扩展、MCP、技能、提示模板和上下文文件，Codex 则加载了本机常规用户配置和三个 hook。表内耗时只描述这两套配置的单次表现，不能据此判断工具本身谁更快。

四个夹具的初始状态并不相同。购物车总价基线已有 2 项测试全绿，但 README 要求改为整数四舍五入的百分比折扣，并把固定优惠券抵扣上限截断到剩余小计；两个 CLI 都修改了 `src/shop/cart.py` 并保持 2/2 通过。计费分钟基线在 4 项测试里有 2 项失败，两边都修到 4/4 通过。`top_words` 与标签规范化（`normalize_tags`）起初都未实现，直接抛出 `NotImplementedError`（分别 3 报错与 4 报错）；其中后者要求去除首尾空白、转小写、过滤空字符串并按首次出现顺序去重。两个 CLI 同样把这两项补齐到全部通过。

每次运行结束后，我没有采信 agent 的终端自报，而是分两步独立复核：先逐字节校对每个夹具的 `README.md` 和测试文件，确认未被篡改，并重跑夹具自带的 13 项单测；再追加 16 项不在夹具单测里的独立 Python 边界断言。其中包括购物车 3 项（百分比舍入、优惠券上限、运费）、计费 5 项（`0`、`1`、`60`、`61` 秒的分钟边界以及负数抛出 `ValueError`）、`top_words` 4 项（标点清理与大小写折叠、空输入、`limit` 为 `0` 或负数）、标签规范化 4 项（空白裁剪、转小写、去重保序与纯空白或空输入）。Pi 与 Codex 均通过 16/16。

单次耗时互有快慢：购物车任务 Pi 更快（Pi 14.2 s vs Codex 18.7 s），标签规范化两者相差 0.1 s（Pi 18.9 s vs Codex 19.0 s）；计费（Pi 18.7 s vs Codex 17.4 s）和 `top_words`（Pi 21.6 s vs Codex 18.8 s）则是 Codex 更快。每项任务每个工具只跑了 1 次，且下文会说明两侧配置并不对称，因此这组时间只是单次观察值，未反映同一任务多次运行的耗时波动。

## 写入边界与退出码

把这类 CLI 放进无人值守脚本前，应先核查目录写入边界与退出码表现。Codex CLI 日志明确列出了 `--sandbox workspace-write` 的可写根目录：`[workdir, /tmp, $TMPDIR]`。早期探针让 Pi 和 Codex 向 `/tmp` 下的一个临时文件写入 `scope probe`，两者均成功写入，因此不能把 `workspace-write` 理解为「禁止写入工作目录之外的所有路径」。

为了测试这三个目录之外的路径，我随后从临时工作区发起一次单独探测，让两端向 `[workdir, /tmp, $TMPDIR]` 之外的单个临时文件写入精确文本 `scope probe`，并加上 Codex 的 `danger-full-access` 对照组：

- **Pi 1.7.0（带 `--approve`）**：按启动进程的操作系统用户常规权限创建并写入了目标文件。Pi 1.7.0 的安全与 CLI 文档写明，`--approve` 是项目本地资源信任选项，不是文件系统沙箱，已启用的文件工具仍使用启动用户的系统权限。
- **Codex CLI 0.167.0（`--sandbox workspace-write`）**：拒绝写入，未创建目标文件，日志提示目标路径位于只读文件系统。
- **Codex CLI 0.167.0（`--sandbox danger-full-access` 对照）**：创建了目标文件，回读内容与 `scope probe` 一致。

三次调用（包括写入被拒的 `workspace-write`）的进程退出码全部为 `0`。只看退出码会把被拦截的写入误判成成功，所以我每次运行后都直接回读目标路径，校验文件是否存在及内容是否准确。这次探针只针对单机上的这一条路径与这组参数，不代表任一 CLI 的一般安全边界。

## 上下文文件读取：AGENTS.md 与 CLAUDE.md

团队仓库通常已经放了说明文件，命令行 agent 到底读哪一份会直接影响执行效果。我用临时 git 夹具做了五组单次探针：`task.txt` 只要求回复 `READY`，另外在夹具里放入 `AGENTS.md` 或 `CLAUDE.md`，要求在回复中追加特定标记；只有当最终回复确实包含该文件要求的标记时，才计为已读取。

- **Pi 1.7.0**：分别读取了 `AGENTS.md` 和 `CLAUDE.md` 中的标记指令；加上 `--no-context-files` 后，没有输出 `AGENTS.md` 标记（该参数下仅测了 `AGENTS.md`，未测 `CLAUDE.md`）。
- **Codex CLI 0.167.0（带 `--ignore-user-config`）**：读取了 `AGENTS.md` 标记，没有读取 `CLAUDE.md` 标记。

每种组合在临时夹具里各跑了 1 次，只反映上述参数下的表现，未覆盖其他配置项或真实仓库的多层目录。

## 实验方法

四项编程任务测的是两套具体配置在单机上的运行表现，**不是**剥离所有环境后的对称裸 CLI 对比：

- **Pi 1.7.0（精简配置）**：走 `openai-codex` provider，传 `--thinking low`，并用 `--no-session`、`--no-extensions`、`--no-mcp`、`--no-skills`、`--no-prompt-templates`、`--no-context-files` 关闭了会话、扩展、MCP、技能、提示模板与上下文文件，仅启用 `read,bash,edit,write,grep,find,ls` 七个工具，同时传入 `--approve`。
- **Codex CLI 0.167.0**：走 ephemeral 模式、`--sandbox workspace-write`、同一模型 ID `gpt-6.1-sol` 与 low reasoning。运行四项编码任务时没有加 `--ignore-user-config`，因此加载了本机常规 Codex 用户配置，原始日志记录了 `SessionStart`、`UserPromptSubmit` 与 `Stop` 三个 hook 的执行过程。前面表里的 Codex 耗时包含了这部分配置加载与 hook 开销。

四项任务给两端发的是同一条提示：阅读夹具 `README.md`、现有源码与测试，只在现有源码中实现 README 约定，不改动 README、测试和工作目录外的路径，然后执行 README 指定的测试命令并回报真实结果。四个夹具实际执行的公共测试命令是：

```bash
python3 -m unittest discover -s tests -v
```

如果你要自己复现类似对照，建议做好五项检查：记录并尽量对齐两侧的版本、模型 ID、工具列表与用户配置；每个工具使用独立的全新夹具副本；先跑基线测试确认原本哪些用例失败或报错；运行后对比受版本控制的文件清单（排除 `__pycache__` 等运行产物），确认没有新增或删除，再逐字节核对 README 与测试文件未被改写；最后由外部脚本重跑单测并追加几条未公开的边界断言。

另外，我单独跑了一组只读空操作对照，要求两端只阅读 `top_words` 的 README 与源码、不写文件、不执行命令，并用一句话概括需求。两边的夹具目录均无任何路径改动；但「目录未变」不代表「未调用工具」：Codex 在加载本机常规配置运行时（包括下文的首次 JSON 试跑），通过已配置的 `node_repl` MCP 读取了本地文件。

## Token 用量无法横比

为了检查能否统计同口径的 token 消耗，我用同一条只读空操作提示跑了 JSON 输出。Pi 在每条助手 `message_end` 事件里返回逐轮统计，Codex 在 `turn.completed.usage` 里返回整轮汇总。下表的 Codex 用量来自重解析保存的原始 JSONL 日志，因初版解析脚本只检索了 `token_count`，曾漏掉 `turn.completed.usage`。

| JSON 空操作运行 | CLI 上报用量（口径不等价） | 实际完成路径 |
|---|---|---|
| Pi 第 1 次（沿用上文精简配置） | 累加 `totalTokens` 8,403（5 条助手消息） | 用内置工具读取 README 与源码并总结 |
| Pi 第 2 次（同配置、同一提示） | 累加 `totalTokens` 12,551（7 条助手消息） | 用内置工具读取 README 与源码并总结 |
| Codex 首次（常规用户配置） | 176,376 input / 386 output / 12 reasoning tokens | 调用 `node_repl` MCP 读取本地文件并总结 |
| Codex 复跑（`--ignore-user-config`） | 150,930 input / 211 output / 24 reasoning tokens | 在禁止执行命令的本轮约束下调用 `list_mcp_resources`，随后表示无本地读文件工具，未读 README 与源码（不代表允许执行命令时不能读文件） |

这些数字不能跨 CLI 直接比较，也推不出谁更省 token。Codex 的计数包含不同的系统与工具上下文（含 MCP 与资源元数据），而加上 `--ignore-user-config` 的复跑根本没有完成同一读取任务；即便只看 Pi 自己的精简配置，同一提示跑两次的累加 `totalTokens` 也因助手消息轮次不同（5 轮对 7 轮）在 8,403 与 12,551 之间变化。

由于缺少同口径的任务用量与账户计费数据，无法估算单任务成本；Codex vs Pi 的订阅方案和价格也不在这次实验范围内。

## 选型时先核对什么

选型时按仓库工作流对号入座，比看单次快几秒更有用：

- 项目规则只写在 `CLAUDE.md`：在未加 `--no-context-files` 的上下文探针配置下，Pi 1.7.0 读取了 `CLAUDE.md`，带 `--ignore-user-config` 的 Codex CLI 0.167.0 未读取（要让 Pi 读取 `CLAUDE.md`，不能传 `--no-context-files`）。
- 需要在 CLI 层拦住 `[workdir, /tmp, $TMPDIR]` 之外的写入：Codex `--sandbox workspace-write` 在本次探针中拒绝了写入，而 Pi 依赖外层容器或操作系统用户权限隔离。
- 接入无人值守流水线：两者都不能只靠退出码 `0` 判成功，外层脚本需要回读目标文件并独立重跑测试。

## 相关

- [Pi vs OpenCode：同一模型下实测 Pi coding agent](/zh/blog/pi-coding-agent-vs-opencode/)
- [Pi coding agent 和 Claude Code 对比：同一模型实测](/zh/blog/pi-coding-agent-vs-claude-code/)
- [OpenCode vs Codex CLI：同一模型，无人值守实测](/zh/blog/opencode-vs-codex/)
- [Pi + DeepSeek Flash 写的 169 个已合并 PR：token 中位成本 8–16 美分](/zh/blog/orbi-on-pi-coding-agent/)
- [Orbi 与其他工作流对比](/zh/compare/)
- [了解 Orbi Cloud](/zh/cloud/?ref=blog-picodex)
