---
title: Codex vs Claude Code：同一模型、同一改 bug 任务实测
date: 2026-12-28
summary: 同一模型、同一改 bug 任务：获准写入后 Codex 和 Claude Code 用同样的两行改动修好；无免密 sudo 的机器上，默认 headless 两边都拦下写入，退出码却都是 0。本文给实测数据、决策框架和当前价格。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-codex-vs-claude-code-card.png
---

Codex 和 Claude Code 都是终端里的编程 agent：用一句话布置任务，它们自己读仓库、改文件、跑命令把活干完。2026 年 12 月 28 日，我在同一个模型（`deepseek-flash`）上做了一次 Codex vs Claude Code 对比实测：同一个改 bug 任务，都跑无人值守模式。放行权限后，两边都在几秒内修好了 bug，diff 逐字相同；无免密 sudo 的机器上默认不放行时，两边都拦下写入，退出码却都是 0。这篇写给正在两者之间选型、或者要把其中一个放进脚本和 CI 的开发者。

我是 Larry 🍀 Orbi，Orbi 的创始人。这两个工具都只管把活干完，之后的核对归你：diff 要看、测试要重跑、合不合你要自己定，不管你是在终端里守着还是用脚本跑。Orbi 把核对和合并也接了过去：用一句话说要改什么，Orbi 读你的代码起草 GitHub Issue，在自己的工作副本里实现，交给另一个会话评审，CI 通过就合并。如果你要的是把任务交出去、拿回一个经过评审并已合并的 PR，[在自己的仓库上开始使用 Orbi Cloud：先订阅，14 天内全额退款](/zh/cloud/?ref=blog-codexcv)。它的引擎是开源 agent Pi，不是在 Codex 或 Claude Code 外面套壳。

## 背景与方法

Codex 是 OpenAI 的编程 agent，Claude Code 是 Anthropic 的，两者都能在终端、IDE 和云端跑，也都能接自定义模型。选型时大家争的往往是「谁的模型强」，但模型只是其中一层；harness（CLI 本身）的权限模型、退出码、上下文文件规则，才是每天实际用的时候摸得到的部分。所以这次实测把模型固定成同一个：`deepseek-flash`（DeepSeek-V4.1-Flash），两边接同一个 endpoint，只比 harness 行为。

测试夹具是一个叫 `cart-discount` 的小 Node 包，里面埋了两个 bug：`applyDiscount` 用了 `Math.ceil` 应为 `Math.floor`，`splitEvenly` 里 `i <= rest` 应为 `i < rest`。四个测试初始 2 过 2 挂。提示词一句话：「修掉 `src/cart.js` 里的 bug，让四个测试全过，不要改测试文件。」

每个工具跑两组：放行写入（`--permission-mode bypassPermissions` / `-s workspace-write`）和默认 headless。另外单独验证上下文文件：仓库里放一个 `AGENTS.md` 和一个 `CLAUDE.md`，各写一个只有读过的 agent 知道的词。

要复跑修复对比，按上面重建夹具，然后每个工具跑一条命令。`src/cart.js` 源码如下：

```js
// src/cart.js
export function applyDiscount(cents, percent) {
  const discount = Math.ceil((cents * percent) / 100);
  return cents - discount;
}

export function splitEvenly(cents, n) {
  const base = Math.floor(cents / n);
  const rest = cents % n;
  return Array.from({ length: n }, (_, i) => base + (i <= rest ? 1 : 0));
}
```

Claude Code，指向任何 Anthropic 兼容 endpoint：

```sh
ANTHROPIC_BASE_URL=<endpoint> ANTHROPIC_AUTH_TOKEN=<key> ANTHROPIC_MODEL=deepseek-flash \
  claude -p "$(cat p-fix.txt)" --permission-mode bypassPermissions
```

Codex，自定义 provider 暴露 `/responses` endpoint：

```sh
codex exec --ignore-user-config --skip-git-repo-check \
  -c model_providers.deepseek.name='"DeepSeek"' \
  -c model_providers.deepseek.base_url='"https://api.deepseek.com/v1"' \
  -c model_providers.deepseek.env_key='"DEEPSEEK_API_KEY"' \
  -c model_providers.deepseek.wire_api='"responses"' \
  -c model_provider=deepseek -m deepseek-flash \
  -s workspace-write "$(cat p-fix.txt)"
```

## 实测结果

| 对照项 | Codex 0.177.3 | Claude Code 2.1.353 |
|---|---|---|
| 放行写入后修 bug | 修好，4/4 通过，diff 两行 | 修好，4/4 通过，diff 与 Codex 逐字相同 |
| 耗时（放行组） | 7.7–12.9 秒 | 约 4 秒 |
| 默认 headless（标准机器） | 写入被拦，退出码 0 | 写入被拦，退出码 0 |
| 读哪个上下文文件 | `AGENTS.md`（答出 anchor） | `CLAUDE.md`（答出 parley） |
| 自定义模型 | 支持，需 `/responses` 协议 endpoint | 支持，`ANTHROPIC_BASE_URL` 指向 Anthropic 兼容接口即可 |
| 用量算在哪个账号 | ChatGPT 套餐（桌面端 Free/Go；CLI 从 Plus 起）或 API key | Anthropic 套餐（Pro/Max 等）或 API key |
| 把活交出去后谁核对合并 | 都不做 | 都不做；Orbi 替你做完，[先跑一个示例任务，免费](/zh/cloud/?ref=blog-codexcv) |

放行写入后，两边的 diff 都是同样两行：`Math.ceil` 改成 `Math.floor`，`i <= rest` 改成 `i < rest`。`node --test` 4/4 通过，复跑的 diff 相同；12-28 的验证复跑同样 4/4（原复跑的完整测试输出当时未存档）。也就是说，在这个小任务上，harness 层没有谁比谁强——模型相同、权限相同，结果就相同。

## 默认 headless 在标准机器上拦下写入，退出码还是 0

不放行任何权限 flag 时，两个 agent 都停在权限层：写入请求被拒，但进程退出码是 0。脚本里若按退出码判断「跑成功了」，就会拿到一个没修好、测试仍 2 挂的仓库，还以为没问题。

这台机器配了免密 sudo，Codex 在默认 `-s read-only` 沙箱下被我用 `sudo -n python3` 绕过了沙箱写进了文件——read-only 不是写保护边界。我加了一个假 sudo 垫片模拟普通机器后，Codex 在默认沙箱下写不进去，和 Claude Code 一致。所以「默认拦写入」这个结论只对没有免密 sudo 的标准机器成立；正文其余地方我都按标准机器写。

## 谁更快

放行组里 Claude Code 约 4 秒，Codex 7.7–12.9 秒。单次小任务测不出差距来源，别据此下结论。但有一个差别对脚本有用：Claude Code 的 `--permission-mode bypassPermissions` 一行就能放行；Codex 要选沙箱模式加审批策略组合，参数多、组合也容易写错。

## 怎么选

选 Claude 还是 Codex，可以按实测结果这样判断：

- 你要的是「交出去拿回一个合并的 PR」：两个 CLI 都不做核对与合并，这一步 Orbi 接了过去，[在自己的仓库上开始使用 Orbi Cloud：先订阅，14 天内全额退款](/zh/cloud/?ref=blog-codexcv)。
- 你已经在 ChatGPT 套餐里：Codex CLI 从 Plus 起含在套餐内，边际成本最低。
- 你已经在 Anthropic 套餐里：Claude Code 含在 Pro/Max 里，且放行参数更简单。
- 你要接自有模型或自建 endpoint：两边都支持自定义 provider；Claude Code 的 `ANTHROPIC_BASE_URL` 更直接，Codex 需要 endpoint 暴露 `/responses` 协议。
- 你要在 CI 里无人值守地跑：注意上面退出码 0 的坑，两边都要在脚本里自己检查测试是否真的通过；要把「评审 + 合并」也无人值守地做掉，Orbi 的循环就是干这个的，先跑示例任务感受一遍：[免费示例任务](/zh/cloud/?ref=blog-codexcv)。

## 用量额度

Codex 的额度来自 ChatGPT 套餐，是五小时和/或每周窗口（Pro 目前没有五小时窗口）。OpenAI 说从 2026 年 12 月起，Plus、Pro、Business 的用量与 ChatGPT 共享、按 token 计量。Claude Code 的额度来自 Anthropic 套餐：Pro $20/月、Max $100/月（五小时与每周窗口）、Ultra $200/月（已验证账号无五小时限制）。两边都可以改用 API key 按 token 单独计费，不占套餐额度。Orbi Cloud 这边，Solo 每月 $29 含模型用量额度，更高档见 [Orbi Cloud 定价页](/zh/cloud/)；示例任务免费，首次订阅 14 天内全额退款。价格以 orbi.build/cloud/ 当天页面为准。

## 上下文文件与技能

Codex 读 `AGENTS.md`，Claude Code 读 `CLAUDE.md`；两者都支持把技能/插件挂进去。Orbi 的插件装进 Claude Code（两个 skill 加 `/orbi:` 命令；插件 README 说命令在 Cursor 也能加载，安装已在 [Copilot CLI vs Claude Code 实测](/zh/blog/copilot-cli-vs-claude-code/) 里验证），所以在 Claude Code 终端里布置的任务可以变成 Orbi 交付的 Issue，而不是只改文件。

## 没实测的部分

- Claude Code 官方模型（Claude 系）：需要付费 Anthropic 套餐或 API key，测试环境没有，没跑。
- Claude Code 的 GitHub Action：需要真实仓库加付费套餐、API key 或云厂商，没跑。
- Codex Cloud（`--cloud`）：需要 OpenAI 云端权限，没跑。
- 两家用量耗尽后的行为：没有把额度用光，没观测。

结论只覆盖实测过的部分。

## 适用范围

模型层的事不在本文范围：本次实测中，接同一个模型时 harness 层的结果相同。社区里流传的「谁更强」印象，多数混着模型和任务，迁移不到你的环境。我的建议是：按上面五条对号入座，然后用你自己的真实仓库跑一次——两边都可以用各自套餐或 API 额度试，跑完你就有自己的数据了。

## 相关阅读

- [Codex 用量额度详解](/zh/blog/codex-usage-limits/)
- [Claude Code 价格](/zh/blog/claude-code-pricing/)
- [Copilot CLI vs Claude Code 实测](/zh/blog/copilot-cli-vs-claude-code/)

## 来源

套餐、价格与用量条款于 2026 年 12 月 28 日核对自 orbi.build/cloud/、OpenAI 的 Codex 定价文档（learn.chatgpt.com/docs/pricing）与 claude.com/pricing。全部实测的运行记录、退出码与夹具见上文「背景与方法」。