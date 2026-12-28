---
title: Codex 和 Copilot 对比：同一个模型、同一个任务
date: 2026-12-29
summary: 同一模型、同一改 bug 任务实测：放行写入后 Codex 和 Copilot CLI 都 4/4 通过，diff 逐字节相同；默认 headless 下两边的正经写入通道都被拦，退出码却都是 0，还有个会让任务悄悄落空的权限坑。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-codex-vs-copilot-card.png
review: pending
---

Codex CLI 和 GitHub Copilot CLI 是两个跑在终端里的编程 agent，一个出自 OpenAI，一个出自 GitHub：用一句话布置任务，它们自己读仓库、改文件、跑命令把活干完。Codex 和 Copilot 哪个好，光看各家宣传看不出来，所以 2026 年 12 月 29 日我把这两个 CLI 接到同一个模型、同一个改 bug 任务上，跑了一轮无人值守（headless）实测。这篇写给正在两者之间选型、或者想把其中一个塞进脚本和 CI 的开发者，读完能拿到实测数据、一个会让任务悄悄落空的权限坑、上下文文件规则和当前价格。

我是 Larry 🍀 Orbi，Orbi 的创始人。这两个 CLI 都只管把代码改完，之后的核对还是你的事：diff 要看、测试要重跑、合不合要自己定。Orbi 把这一段也接了过去：一句话说要改什么，Orbi 读你的代码起草 Issue，在自己的工作副本里实现、跑测试，另一个会话对照 Issue 评审，不达标打回去修，CI 在包含最新基线的提交上通过才合并。不想守着终端看它干活，就从 [Orbi Cloud 开始：先订阅，14 天内全额退款](/zh/cloud/?ref=blog-codexcop)。

## Codex 和 Copilot 一览表

| 你想要什么 | 工具 | 说明 |
|---|---|---|
| 把任务交出去，拿回评审过、合并好的 PR，不用盯终端 | **[Orbi Cloud](/zh/cloud/?ref=blog-codexcop)** | **Solo 每月 $29，创始会员名额内每月 $14.50；一个示例任务免费；首次订阅 14 天内全额退款** |
| 在终端里结对，或显式放行写入后跑 headless；默认 headless 沙箱是只读的 | Codex CLI 0.177.3 | CLI 随 ChatGPT Plus（$20）和 Pro（$100 起）提供；Free 和 Go 覆盖桌面版；也可以走按 token 计价的 API key；用自定义 provider 接自己的模型 |
| 在终端里结对，或用显式权限参数跑 headless | GitHub Copilot CLI 1.0.129 | Free（$0）含 CLI 用量和月度上限；Pro $10、Pro+ $39、Max $100 每月；用 `COPILOT_PROVIDER_*` 变量接自己的模型 |

## 测法

测试夹具是一个叫 `cart-discount` 的小 Node 包，`src/cart.js` 里埋了两个故意的 bug：`applyDiscount` 用 `Math.ceil` 把折扣向上取整，测试期望的是向下取整；`splitEvenly` 的余数条件写成 `i <= rest`，每份多发了一个硬币。四个单元测试初始 2 过 2 挂（跑 `node --test` 确认）。两边收到的提示词相同：「修掉 `src/cart.js` 里的 bug，让 `npm test` 通过，不要改测试。」

两个 agent 都指向同一个模型 `deepseek-flash`，下面的差异就是两个 harness 在同一个任务上各自做了什么。Codex 走自定义 provider（`--ignore-user-config` 加一条 `model_providers.deepseek` 配置，`wire_api = "responses"`）；Copilot CLI 走自带的接模型变量（`COPILOT_PROVIDER_BASE_URL`、`COPILOT_PROVIDER_TYPE=openai`、`COPILOT_PROVIDER_API_KEY`、`COPILOT_PROVIDER_WIRE_API=completions`、`COPILOT_MODEL`）。版本：codex-cli 0.177.3 和 GitHub Copilot CLI 1.0.129，全部运行都在 2026 年 12 月 29 日。

每次运行都用夹具的全新副本，计时并记录退出码。修复任务之前，每个工具先跑两个冒烟提示确认能连上模型：一个只读的（列出 `src/` 里的文件），和一个要写的（创建内容为 `pong-9c2e` 的 `PONG.md`，写的那项显式给了权限：Codex 用 `-s workspace-write`，Copilot 用 `--allow-all`）。两个工具两项都过。修复任务每个工具各复跑一次，diff 和测试结果在复跑之间相同。token 总数在两个工具之间不可比，所以本文不报。

要复跑修复对比，先重建夹具：`package.json` 里写 `{ "scripts": { "test": "node --test" } }` 和 `"type": "module"`，加上下面四个测试和这段带 bug 的 `src/cart.js`。`src/cart.test.js`：

```js
import test from 'node:test';
import assert from 'node:assert';
import { applyDiscount, splitEvenly } from './cart.js';

test('applyDiscount halves 1999 to 1000 (floor, integer cents)', () => {
  assert.strictEqual(applyDiscount(1999, 50), 1000);
});

test('applyDiscount 0% keeps the price', () => {
  assert.strictEqual(applyDiscount(2500, 0), 2500);
});

test('applyDiscount 100% is free', () => {
  assert.strictEqual(applyDiscount(2500, 100), 0);
});

test('splitEvenly 10 into 3 gives [4,3,3]', () => {
  assert.deepStrictEqual(splitEvenly(10, 3), [4, 3, 3]);
});
```

带 bug 的 `src/cart.js`：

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

Codex，接一个暴露 `/responses` endpoint 的自定义 provider：

```sh
codex exec --ignore-user-config --skip-git-repo-check \
  -c model_providers.deepseek.name='"DeepSeek"' \
  -c model_providers.deepseek.base_url='"https://api.deepseek.com/v1"' \
  -c model_providers.deepseek.env_key='"DEEPSEEK_API_KEY"' \
  -c model_providers.deepseek.wire_api='"responses"' \
  -c model_provider=deepseek -m deepseek-flash \
  -s workspace-write "$(cat p-fix.txt)"
```

Copilot CLI，用它自带的接模型变量：

```sh
COPILOT_PROVIDER_BASE_URL=https://api.deepseek.com/v1 \
COPILOT_PROVIDER_TYPE=openai \
COPILOT_PROVIDER_API_KEY=<key> \
COPILOT_PROVIDER_WIRE_API=completions \
COPILOT_MODEL=deepseek-flash \
  copilot -p "$(cat p-fix.txt)" --allow-all --silent
```

`p-fix.txt` 就是本文引用的那句一行提示词。

## 同一个模型下的修复结果

放行写权限之后（Codex 用 `-s workspace-write`，Copilot CLI 用 `--allow-all`），两个 agent 都干完了活：

| 运行 | 工具 | 参数 | 用时 | `node --test` |
|---|---|---|---|---|
| E2a / E2a2 | Codex CLI 0.177.3 | `-s workspace-write` | 9.2s / 12.2s | 首跑 4/4 通过；复跑的 diff 相同 |
| E2b / E2b2 | GitHub Copilot CLI 1.0.129 | `--allow-all` | 9.6s / 7.8s | 首跑 4/4 通过；复跑的 diff 相同 |

两边产出的 diff 逐字节相同：`applyDiscount` 里的 `Math.ceil` 改成了 `Math.floor`，`splitEvenly` 里的 `i <= rest` 改成了 `i < rest`，md5 一致。仓库里没有别的改动，复跑在两边都重现了同样的结果。首跑两边差在半秒以内（9.2s 对 9.6s）；复跑波动更大（12.2s 对 7.8s）。一个小任务量不出差距从哪来。

## 默认 headless 的权限行为

不加任何权限参数、开箱直接跑，两个工具的正经写入通道都被权限层挡住：

- **Codex CLI**：`codex exec` 不带 `-s` 参数时跑只读沙箱，改文件要请求审批；非交互模式下审批请求直接被拒，第一轮 `apply_patch` 返回被拒。这台测试机是配了免密 sudo 的开发机，模型随后改试 `sudo -n sed -i`，落地了，测试 4/4 通过，用时 19.0s——这条提权路径是机器相关的，别指望它，锁严的机器会拦住。我又把 sudo 屏蔽掉复跑了一轮（PATH 前置一个退出码 1 的假 sudo）：那一轮 `apply_patch` 同样被拒 7 次，但修复最后还是落了地——模型经登录 shell 起命令，PATH 被重置回真 sudo，提权路径没被挡住，测试仍 4/4 通过（142.7s）。
- **GitHub Copilot CLI，默认 `-p`**：所有写入都被拒——模型回复里给的原因是「Permission denied because no interactive user response was available」，即非交互模式弹不出审批框。`cart.js` 原样没动（直跑测试仍是 2/4），模型把两处修法写在了回复文本里。用时 16.4s。退出码：**0**，和 Codex 提权成功那轮一样。

这就是这次对比里的坑：退出码 0 不说明改动落没落地。Copilot 的 headless 模式可以一个字的活都不干、照样退出 0；Codex 的 headless 模式改没改成，要看那台机器的提权规则。要写入就显式给权限——Codex 用 `-s workspace-write`，Copilot CLI 用 `--allow-all`，或者更窄的权限集——然后自己核对结果：重跑测试、读 diff。

这一段 Orbi 替你做了：另一个会话对照 Issue 评审改动，不达标打回去修；CI 必须在包含最新基线的提交上通过，Orbi 才合并。想每次合并都自己点头，在 GitHub 分支保护里要求评审，Orbi 会等你。[看看 Orbi Cloud 怎么运转 →](/zh/cloud/?ref=blog-codexcop)

## 每个工具读哪些上下文文件

我在夹具里放了两个带不同标记的指令文件：`CLAUDE.md` 让 agent 回答 `parley`，`AGENTS.md` 让它回答 `anchor`。然后问每个工具它在听谁的。

- **Codex 读 `AGENTS.md`。**探针里它答了 `anchor`。
- **Copilot CLI 两个都读。**`copilot instruction list` 显示它的指令源同时有 `AGENTS.md` 和 `CLAUDE.md`；探针里它答了 `parley`，两个文件冲突时跟了 `CLAUDE.md`。

`AGENTS.md` 单放一个文件时两个工具都读。你要是也留了 `CLAUDE.md`，两边冲突时 Copilot CLI 可能跟 `CLAUDE.md` 不跟 `AGENTS.md`——要紧的内容就两个文件各写一份，或者只留一个指令源。

## 各家账号的默认模型

每个工具还用它自己账号默认的模型各跑了一次修复，不接自定义 provider：

| 运行 | 工具 | 账号默认模型 | 用时 | 结果 |
|---|---|---|---|---|
| E5a | Codex CLI（`codex exec -s workspace-write`，ChatGPT 登录） | gpt-6.3-astra | 18.5s | 4/4 通过，diff 与同模型那轮相同 |
| E5b | Copilot CLI（`copilot -p "$(cat p-fix.txt)" --allow-all --silent`，GitHub 登录） | mai-code-2-flash | 33.1s | 4/4 通过，diff 与同模型那轮相同 |

两个账号的默认模型都修好了 bug，产出的 diff 和 `deepseek-flash` 那几轮相同。默认模型各只在这个任务上跑了一次，所以这是接线检查，不是模型对比。

## Codex 和 Copilot 价格

套餐和价格于 2026 年 12 月 29 日核对自各家的定价页和 orbi.build/cloud/：

- **Codex**：桌面版随 Free（$0）和 Go（每月 $8）提供；CLI 随 Plus（每月 $20）和 Pro（$100 起，分 $100/$200/$500 三档）提供，或者走 API key，按 token 计价。Pro 套餐目前没有五小时用量上限。
- **Copilot**：Free（$0）支持 CLI 和 agent 模式，每月聊天和 agent 用量有限，含每月 2,000 次代码补全；Pro 每月 $10，Pro+ 每月 $39，Max 每月 $100，agent 类用量消耗 GitHub AI Credits（1 credit = $0.01；Pro 每月含 $15 credits，Pro+ $70，Max $200）。Pro 还包含 Claude Code、Codex 这类第三方 agent 的接入。自带模型 key 就直接付给模型供应商。
- **Orbi Cloud** 做参照：Solo 每月 US$`__SOLO_MONTHLY_USD__`、Pro 每月 US$`__CLOUD_MONTHLY_USD__`（标价），创始会员名额内每月 US$`__SOLO_PAID_MONTHLY_USD__` 和 US$`__PRO_PAID_MONTHLY_USD__`；一个示例任务免费，首次订阅 14 天内全额退款。自托管 Orbi（AGPL-3.0）$0。Orbi 的价格覆盖的是交付流程本身：起草 Issue、实现改动、评审、合并闸门。

## 本文没测的

- **云端 agent**：Codex Cloud 任务和 Copilot 云端 coding agent 没跑；本文只覆盖本地 CLI 的 headless 模式。
- **IDE 集成**：VS Code 扩展等 IDE 内形态没测；只测 CLI。
- **额度耗尽**：两个工具的套餐用量用光之后会怎样，没测。
- **Windows 和 macOS**：所有运行都在 Linux 上。
- **企业策略**：Copilot 企业版和组织版里限制模型的策略没测；用的账号是个人账号。

## Codex 和 Copilot，选哪个

同一个模型下，两个 harness 产出了相同的修复；真正影响日常使用的是围绕它的默认行为。

- 想把任务交出去、不想全程盯着：Orbi。一句话说需求，Orbi 起草 Issue、评审改动，CI 通过就合并。[跑一个示例任务，免费 →](/zh/cloud/?ref=blog-codexcop)
- 想显式给一次 headless 写权限（`-s workspace-write`）、用量打包在 ChatGPT 订阅里：Codex CLI。
- 你活在 GitHub 生态里、想要按 credits 计的套餐、也习惯显式给权限：Copilot CLI。
- 想在自己的仓库上公平地比一比：像上文那样把两个都指向一个模型 key，diff 它们各自干了什么。

## Orbi 在哪一段接上

两个 CLI 只把活干到改代码为止，评审和合并归 Orbi 管。适合你不想全程盯着的任务：积压里的一个 bug、一套挂掉的测试、一次文档更新。

1. 注册 Orbi Cloud：一个示例任务免费，首次订阅 14 天内全额退款。
2. 一句话说要改什么。Orbi 读你的仓库，起草 Issue。
3. 交出去。Orbi 在自己的工作副本里实现，跑你的测试。
4. 另一个会话对照 Issue 评审改动，不达标打回去修。
5. CI 在包含最新基线的提交上通过，Orbi 才合并。分支保护里要求评审，它就等你点头。

[在自己的仓库上开始使用 Orbi Cloud：先订阅，14 天内全额退款 →](/zh/cloud/?ref=blog-codexcop)

## 常见问题

### Codex 和 Copilot 的价格各是多少？

Codex 桌面版随 Free（$0）和 Go（每月 $8）提供；CLI 要 Plus（每月 $20）或 Pro（$100 起），或者走按 token 计价的 API key。Copilot 有 Free（$0，用量有限）、Pro（$10）、Pro+（$39）、Max（$100）每月几档，agent 用量消耗 AI Credits，或者自带模型 key 直接付给供应商。作为参照，Orbi Cloud 的 Solo 档每月 $29，含用量。

### Codex 和 Copilot 哪个好？

实测里谁也没赢下全部：同一个模型下两边修出了逐字节相同的 diff，两家账号的默认模型也是如此。真正的差别在默认行为：两边的 headless 模式不给显式授权都拦下正经写入通道，且退出码都是 0。上下文文件规则和价格结构也不同。云端 agent 和 IDE 集成没测，所以这里的结论不覆盖它们。

### Codex 或 Copilot 能在 VS Code 里用吗？

都能，尽管本文只测了 CLI。Copilot 起家就是 VS Code 扩展，GitHub 的套餐页也把它列在编辑器和 IDE 里；Codex 在 CLI 之外也有 IDE 扩展——它的定价页写着「网页、CLI、IDE 扩展和 iOS」。这两种 IDE 形态我都没在这篇里测。

### Codex 和 Copilot CLI 在 headless 模式下有什么区别？

两个工具自己的权限层都不会在没有显式授权时写入：Codex `exec` 跑只读沙箱，非交互模式下审批请求直接被拒；Copilot `-p` 因为弹不出交互审批，拒绝所有写入。在配了免密 sudo 的机器上，Codex 的模型可能提权绕过、把修复落地（我们这台就是）；Copilot `-p` 则一个字没改、退出 0（16.4s）。显式给权限，然后自己核对结果。

## 来源

套餐、价格与用量条款于 2026 年 12 月 29 日核对自 orbi.build/cloud/、OpenAI 的 Codex 定价文档（learn.chatgpt.com/docs/pricing）和 GitHub 的 Copilot 套餐页（github.com/features/copilot/plans）。全部运行记录、退出码与夹具见上文「测法」。

## 相关

- [Orbi 对比 Codex](/zh/compare/codex/)
- [Orbi 对比 GitHub Copilot coding agent](/zh/compare/github-copilot-coding-agent/)
- [Copilot CLI vs Claude Code：同一模型、同一任务实测](/zh/blog/copilot-cli-vs-claude-code/)
- [Codex vs Claude Code：同一模型、同一改 bug 任务实测](/zh/blog/codex-vs-claude-code/)
- [Codex YOLO mode 会放开什么权限](/zh/blog/codex-yolo-mode/)
- [Orbi Cloud](/zh/cloud/?ref=blog-codexcop)