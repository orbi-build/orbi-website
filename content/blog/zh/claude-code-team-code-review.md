---
title: Claude Code 团队和 Orbi 怎样让 agent 审查循环停下来
date: 2026-12-03
updated: 2026-12-26
summary: Claude Code 团队见过一个 PR 在两个 agent 之间来回 50 多轮。Orbi 靠审查方当场修和「重复即停」，不让这类 PR 围着同一个问题打转。本文写这样做的代价，以及 1,963 个 PR 各用了几轮审查。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-claude-code-team-code-review-card.png
mirror: claude-code-team-code-review
---

Claude Code 团队写了一篇文章，讲在 Claude 写了大约 90% 代码之后，他们怎么做代码审查（[How the Claude Code team does code review](https://x.com/addyosmani/status/2114604912520921136)，2026 年 10 月 26 日由 Addy Osmani 发在 X 上，以团队口吻写成）。这篇写给在 agent 的 PR 上跑 AI 审查、又想让审查循环能停下来的工程师，把原文的经验和 Orbi（我在做的开源交付引擎）的做法并排放在一起。文末的审查提示词规则可以直接抄走。文中的数字来自 1,963 个由 Orbi 的 agent 写、Orbi 的审查方放行的已合并 PR。

我是 Larry 🍀 Orbi，[Orbi](https://github.com/orbi-build/orbi) 的创始人。Orbi 是一个开源引擎：拿到打了标签的 GitHub Issue，让 Pi（一个开源编程 agent）写代码（不是 Claude Code；Orbi Cloud 默认用 DeepSeek，也可以填你自己的模型密钥），把 PR 交给一个单独的审查会话，检查通过后合并。我和这个对照有利益关系。讲 Orbi 怎么运转的地方，都指向开源仓库里的具体文件，多数带行号；生产数字来自 Orbi Cloud 的交付回执，只有我能查，其中两个公开仓的部分，你可以用 GitHub 搜索核对 PR 数，也能在每张票下面读到每一轮的审查评论。同一套循环也能跑在你自己的仓库上：[Orbi Cloud，先订阅，14 天内全额退款](/zh/cloud/?ref=blog-review)。

## Claude Code 团队改了什么

原文讲了六层检查，外加回滚：开 PR 前的验证、每个 PR 都过一遍 AI 审查、可以拦住合并的安全审查、CI、按风险分级的人工批准、合并队列和分阶段发布。对 agent 审 agent 最有用的是讲收敛的那一段。他们在 CLI 项目里见过一个 PR，在写代码的 agent 和审查的 agent 之间一晚上来回了 50 多轮，最后是人手动停下的。拿 `git blame` 查审查方反复提的那些问题，大约 59% 落在第一轮就已存在的代码上：按原文的说法，审查系统「很少找到新 bug」，每一轮只是多翻出几个旧的。

他们的改法是：三轮之后，审查方让作者重新考虑方案；之后几轮只审新增的改动；意见写明是哪一类问题，让作者一次改全；报过的问题不再重复报。意见分 Important、Nit、Pre-existing 三种标记，每一条都要么修掉，要么写明理由后关掉。

## 五条经验，Orbi 分别怎么做

下面五条是原文里和 agent 审 agent 有关的部分；合并队列、分阶段发布和回滚不在这次对照里。

| 原文的经验 | Orbi 的做法 | `orbi-build/orbi` 里的出处 |
|---|---|---|
| 用全新的上下文审改动 | 审查方是单独的会话，有自己的提示词，从不接着写代码那个会话往下聊 | `prompts/prompt_review.md` 第 3–5 行 |
| 拿出能跑的证据，不说「做完了」 | 当前 head 上通过的 CI 检查就是测试证据；审查方只在复现失败、或验证自己的修改时才重跑测试 | `prompts/prompt_review.md` 第 221–225、257–261 行 |
| 标出原本就有的问题，不怪到作者头上 | 只报这次改动引入或暴露的问题，每条都要有 `file:line`、触发条件和最小改法 | `prompts/prompt_review.md` 第 226–228 行 |
| 每条意见要么修掉，要么写理由关掉 | Blocker 和 Major 级的问题由审查方在同一个会话里自己修，修完再给出一个结论；Minor 级的可以留着，列在结论里。基础分支上本来就有的失败只报不修，除非票面扩大范围 | `prompts/prompt_review.md` 第 266–274、330–347 行 |
| 给轮次设上限，让审查收敛 | 每次尝试最多五个完成的轮次；连续两轮看到同一个失败，审查方提前停下 | `src/orbi/review_rounds.py` 第 61 行；`prompts/prompt_review.md` 第 63–82 行 |

行号对应 `origin/main` 的 `01b6ed57` 提交。设计上差别最大的是第四行。

## Orbi 的「一轮」指什么

Claude Code 那边的一轮是一个来回：审查方提意见，写代码的 agent 推一个提交，审查方再读一遍。Orbi 的审查方可以直接改代码。发现 Blocker 或 Major 级问题时，它在 PR 分支上改掉，重跑相关测试，推上去，再按票面验收项把改动核一遍，然后才给结论（`prompts/prompt_review.md` 第 264–316 行）。如果它推了修改，引擎会等新 head 上的 CI，通过就合并，不另开一轮。只有三种情况会开下一轮：结论是 `findings`（还有没修掉的 Blocker 或 Major）；`blocked_on_human_decision` 的问题得到回答、重新排队；合并门禁上 CI 失败。合并门禁是合并前的最后一道检查：看 CI 结果、PR 是否落后基础分支、head 有没有变。PR 只是落后于基础分支时，由合并门禁负责同步，不算一轮。

所以 Orbi 的一轮是在一个会话里「审、修、再核」，一个会话里改了几处，回执不会记录。Orbi 的轮数和 Claude Code 的轮数不是同一个单位，下面的数字描述的是 Orbi 的循环，不是两边的比分。

## 1,963 个已合并 PR 的审查轮次

Orbi Cloud 每合并一个 PR 就记一条交付回执：PR、合并提交和审查轮数。2026 年 12 月 3 日查询：9 月 16 日到 12 月 2 日（UTC）共有 2,080 个已合并 PR，其中 117 个没有记录轮次，剩下 1,963 个。假如这 117 个全都用了不止一轮，2,080 个里一轮通过的比例会是 87.8%；按有轮次记录的 1,963 个算是 93.1%。

| | PR 数 | 0 轮 | 1 轮 | 2 轮 | 3–4 轮 |
|---|---:|---:|---:|---:|---:|
| Orbi 自己的组织（14 个仓库） | 1,789 | 0 | 1,663（93.0%） | 101 | 25 |
| 其他 Orbi Cloud 用户（34 个仓库） | 174 | 1 | 164（94.3%） | 8 | 1 |
| 合计 | 1,963 | 1 | 1,827（93.1%） | 109 | 26 |

那条轮数记为零的回执是 9 月份另一位用户仓库里的一个 PR，回执本身没写为什么没有轮次。这张表有五处局限：

- 只算合并了的 PR。没合并的交付不在表里，包括还停在 `ai-blocked` 的、PR 被关掉的。上限是五个已完成的轮次：第五轮通过照样合并，引擎不会开第六轮。公开仓 `orbi-build/orbi` 我能给出更完整的分母：窗口内 Orbi 的 GitHub 应用开了 461 个 PR（按创建时间），合并 454 个，6 个未合并就关了，1 个还开着（GitHub 搜索 `repo:orbi-build/orbi is:pr author:app/orbi-build created:2026-09-16..2026-12-02`，2026 年 12 月 3 日核对）。
- 人介入之后计数会清零。维护者处理完一张 `ai-blocked` 的票、把它放回队列，轮次预算从头算（`src/orbi/review_rounds.py`，Issue #1779）。一个 PR 用完五轮、经人决定后下一轮通过，回执记的是一轮。
- 规则在窗口内改过。这十一周里有 19 次提交改动了审查提示词，比如下面四轮那个例子里的规则，是 10 月 28 日才加的。表里混着好几个版本的设计。
- 大部分是我自己的活。91% 的 PR 在我自己的组织里，票是我按固定格式写的，审查提示词也是在这几个仓库上调出来的。其余 174 个 PR 分散在 34 个仓库里，每个仓库都不多。`orbi-build/orbi` 里，已合并 PR 改动行数（增加加删除，含测试）的中位数是 228 行，十个里有一个超过 1,357 行。
- 审查方默认用同一个模型。Orbi 可以让审查方用和写代码不同的模型（`src/orbi/config.py` 里的 `review_pi_provider` 和 `review_pi_model`），不设就用同一个。审查方是单独的会话，不一定是单独的模型。

更有用的是 PR 为什么被打回。两个公开仓 `orbi-build/orbi` 和 `orbi-build/orbi-website` 的每一条轮次评论我都读了。窗口内这两个仓有 715 个记录了轮次的已合并 PR，其中 26 个用了不止一轮（24 个两轮，2 个三轮），一共打回 28 次。每条轮次评论都发在 PR 对应的票下面，开头是 `Orbi review round <N> for PR #<P>`（或者中文的「Orbi 评审第 N 轮」），用 `gh api --paginate repos/orbi-build/orbi/issues/<issue>/comments`（网站仓换成 `orbi-website`）能看到：

- 20 次是合并门禁上 CI 失败，而审查方那一轮已经给出零个 Blocker、零个 Major。
- 8 次是审查方没在自己会话里修掉的问题（7 个 Major，1 个 Blocker）。

在这两个仓里，多出来的轮次大多来自 CI，不是两个 agent 围着同一批意见来回争。「审查方当场修」也许能解释一部分，但回执分不清这有多少是它的功劳、多少是因为票写得结构化。

当场修有代价：审查方自己改的代码，没有人再审。它给结论前会按审查规则把自己的修改再查一遍，但那是同一个会话自己查自己。兜底都在会话之外：

- 它推的每个提交都要过 CI。
- 合并的必须是 Orbi 最后检查过的那个提交。通常就是结论里写的 head；PR 落后时，是合并门禁在它上面合入基础分支、CI 通过后的提交，这次合入审查方不会再读。
- 修不掉的问题会开新一轮，由一个新会话接手。

这些都拦不住一种情况：修改能过 CI，但错在测试没覆盖的地方。

## 同一个失败重复出现时停下

光有轮次上限，循环还是可能在同一堵墙上把预算烧完。Orbi 的审查方开始审查之前，会先读这次交付前几轮的记录。连续两轮或更多轮看到同一个失败原因，它就不再走同一条修法，而是返回 `blocked_on_human_decision`：带一条说明重复了什么的 Major 意见，再带一个问题，问题有两到四个选项，每个选项都写成一条可以追加到票面的验收项（`prompts/prompt_review.md` 第 63–123 行）。这个判断是审查方读前几轮评论自己做的，引擎本身不数重复次数。

接下来怎么走，取决于问题是什么。如果涉及接受外部贡献者的代码、钱或定价，或者推翻维护者写明的决定，票停在 `ai-blocked` 等人。其他问题里，如果审查方标了推荐选项，引擎会自己采用一次：把那条验收项追加到票面，重新排队，再发一条评论说明选了什么，有异议的话回复另一个选项就行。没有推荐选项，就等人回答。

Claude Code 团队的规则是三轮后让作者重新评估。Orbi 也有次数上限，但它提前停下看的是重复：一直碰到不同的真问题，可以把五轮用完；卡在同一个问题上，两轮就停下来要一次决定，决定之后可以接着跑。

## PR #4166：基础分支变红时的一次四轮交付

数据里最长的是四轮。其中一个是私有仓 `orbi-cloud` 的 PR #4166（改状态页，2026 年 12 月 2 日合并），这个例子里既有我们这里最管用的一条规则，也有上一节说的自动选项。

第 1 轮审查没有意见，但 CI 失败了。第 2 轮，审查方查出失败来自两个跟这个 PR 无关的测试：一个把一次性权益的到期时间写死成 2026 年 12 月 1 日，所以 12 月 2 日开始就过不了；另一个断言了一份失败原因码清单，而 Orbi 引擎刚在自己的主分支上往里加了新码，这个仓库的 CI 拉的正是引擎主分支。两个测试在基础提交上也一样失败。因为它们让这个 PR 的检查一直红着，审查方把它们报成两条 Major 意见并注明是原本就有的问题，拒绝在这个 PR 里改，因为为了让这个 PR 的检查变绿去改无关代码属于越界。它给的修法是先把基础分支清干净：另开一张票，或者由维护者跑修基线的命令。

下一次审查会话开始前，审查方读到前两轮都卡在同一个失败上，就不再重试，返回了 `blocked_on_human_decision`，附一道带推荐答案的选择题：在这张票里一并修掉这两个测试，因为两处都是机械的小改动，而且基础分支对其他所有 PR 也是红的。Orbi 自己采用了这个答案。这次停下不算审查轮次：Orbi 记的是一条「重新排队」评论，所以轮数还是两轮。Orbi 随后把这一条作为新的验收项追加到票面，写明两个测试文件和必须退出码为 0 的命令，再发评论说明选了什么、可以回复别的选项，但不等回复。验收项写进票面之后，改这两个测试就在范围之内了。第 3 轮的审查方自己改掉了两个测试，结论是零个问题，但 CI 仍然是红的。第 4 轮会话的提交把掉下去的分支覆盖率补回 97.5% 以上，删掉一个没用的引入，CI 通过，PR 带着七个提交合并。自动选项不算人工恢复，所以轮次接着往下数，没有清零。

第 2 轮那次拒绝依据的规则，是 2026 年 10 月 28 日加进提示词的。Orbi 的审查提示词规定：只为了让本次交付的检查通过，就删除、跳过或放宽一个无关的现有测试，或者改无关的代码、CI 配置，一律算 Blocker（`prompts/prompt_review.md` 第 213–220 行）。在基础提交上本来就失败的测试保持原样，除非票面另有要求。这就是 Orbi 版本的 Pre-existing 标记：PR 不为旧问题背锅，但也不许把旧问题藏起来。要扩大范围，得在票面上写一条验收项，任何看这张票的人都看得到，维护者也能推翻。

## Orbi 比原文走得更远的地方

- 不为小毛病卡住 PR。结论只要零个 Blocker、零个 Major 就判通过；Minor 级意见会列在结论里，但不拦合并，也不占轮次。意见必须来自这次改动，每条都要有 `file:line` 和能复现的触发条件，不许报猜测性的问题（`prompts/prompt_review.md` 第 226–228、330–331 行）。原文从另一面说了同一件事：一条小意见，人一秒就能关掉，agent 作者却会为它多交一个提交、多走一轮审查。
- 审查方能修的都自己修。原文里，agent 在夜里修掉意见，PR 再过一轮审查。Orbi 的审查方在给结论之前就把 Blocker 和 Major 修掉，修不了或越界不该修的才会占一轮。两个公开仓的 28 次打回里，20 次是审查方已经没有 Blocker 和 Major 可报、CI 却失败了，另外 8 次是它没修掉的意见。
- 看到重复就停，而且决定写在票面上。原文那个 PR 来回 50 多轮后是人手动停的，他们的改法是三轮后让作者重新评估。Orbi 的审查方只要连续两轮看到同一个失败就停下，返回一道选项都是验收项的问题；采用哪个选项，就把哪条追加到票面，维护者看得到，也能换一个回答。
- 用省事的办法让检查变绿算 Blocker。为了让检查通过去删除、跳过或放宽无关测试，在 Orbi 的审查提示词里是最高级别的问题。原文没有写类似的规则。
- Orbi 自己的交付不用人点批准。原文的目标是大多数 PR 最多一个人参与，作者也算在内，低风险的改动也可以由自动审查放行。Orbi 自己的交付在我的仓库里合并不用人点批准，靠 CI、审查结论和 Orbi 最后检查过的那个提交；写票的人仍在环里，下一节那两种例外也仍然会停下来等人。
- 审查方的规则是公开的。审查提示词、轮次上限和合并门禁都在 Orbi 的公开仓库里，每一轮都在票下面留一条评论。

## Claude Code 团队领先 Orbi 的地方

原文里有几层，Orbi 现在还没有：

- Orbi 没有单独的安全审查。安全问题只是同一次审查里 Blocker 的一类（`prompts/prompt_review.md` 第 319 行），不是能独立拦住合并的第二道审查。
- 意见不经过投票筛选。Orbi 每轮只有一个审查方。Claude Code 团队让几个找 bug 的 agent 并行跑，只留下得票够多的意见。
- 人工批准不按风险分级。我的仓库没有分支规则要求批准，Orbi 自己的交付只看门禁就合并，不按改动的风险分级要人批准。有两种情况会停下来等人：外部贡献者的 PR 即使审查通过也永远不自动合并（`src/orbi/review_merge.py`，Issue #842）；分支规则要求批准时，Orbi 等人批准，不会自己批，详见[AI 该不该批准 PR？](/zh/blog/should-ai-approve-pull-requests/)。
- 没有拿过去的事故给审查方打分。Claude Code 团队每天拿引发过事故的 PR 给审查方打分。Orbi 的审查提示词是通过普通的票来改的，还没有这样的评测集。

## 让你自己的 agent 审查方收敛

不管你用不用 Orbi，只要在 agent 的 PR 上跑 AI 审查，下面这些规则都能直接用。每一条现在都在 Orbi 的审查提示词里。当场修需要审查方能往 PR 分支推代码；只读的审查机器人也能用其余几条。保留英文，是因为我用下来，模型照英文提示词做得更稳。

```text
Review the exact diff from <base-sha> to <head-sha>. Do not review a moving HEAD.
Only report findings this diff introduces or exposes. Each finding needs file:line,
a reproducible trigger, actual vs expected, and a minimal fix. No speculative findings.
Blocker = data error, security hole, main path down, irreversible damage.
Major = a functional error in a reasonable scenario, or a broken key contract.
Fix the Blocker and Major findings this diff introduces or exposes yourself,
in this session; rerun the related tests, push, then re-check the diff before
you return a verdict.
Deleting, skipping or weakening an unrelated test to make checks pass is a Blocker.
A failure that also happens on the base is pre-existing: report it, but do not fix it
here unless the Issue's acceptance criteria say so.
Before reviewing, read the previous rounds. If the same failure appears in two
consecutive rounds, stop and ask a human one question instead of trying again.
End with one machine-readable verdict line that names the head SHA you reviewed.
```

它的大意是：只审固定的两个提交之间的改动；只报这次改动带进来的问题，每条要有位置、触发条件、实际与预期、最小改法；本次改动引入或暴露的 Blocker 和 Major 自己当场修，跑测试、推上去、再核一遍；为让检查变绿去动无关测试算 Blocker，基础分支上本来就有的失败只报不修（除非票面验收项要求）；先读前几轮，同一个失败连续两轮就停下来问人；最后输出一行带审查 SHA 的结论。

有三项设置和措辞一样要紧。每一轮的结论和失败原因都发成评论，并交给下一轮的审查会话，不然「先读前几轮」无从读起。轮次上限写在代码里，不要写在提示词里（Orbi 的上限是常量 `MAX_REVIEW_ROUNDS = 5`）。只合并你最后检查过的那个提交（Orbi 把它交给 `gh pr merge --match-head-commit`），这样 head 一旦变动，合并就会失败。这整套循环在 [Orbi Cloud](/zh/cloud/?ref=blog-review) 上无人值守地跑。

## 相关

Orbi 用什么门禁代替点「批准」，见[AI 该不该批准 PR？在合并这一步把关](/zh/blog/should-ai-approve-pull-requests/)；合并门禁的细节在[AI 代码审查工作流：让 AI 自己合并 PR 的四道门](/zh/guides/auto-merge-ai-prs/)。agent 的 PR 合并之后卡在哪，见[AI 代码评审是瓶颈吗？我们的 PR 卡在合并之后](/zh/blog/ai-code-review-bottleneck/)；`ai-blocked` 停下时用户那边看到什么，见[AI 编码 agent 说不之后，交付会怎样？](/zh/blog/what-autonomous-actually-means/)。[Orbi Cloud](/zh/cloud/?ref=blog-review) 在你的 GitHub 仓库上跑这套审查循环，[对比页](/zh/compare/)把 Orbi 和其他编程 agent 放在一起比。
