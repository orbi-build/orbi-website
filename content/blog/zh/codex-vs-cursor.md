---
title: Codex vs Cursor：同一个模型、同一个任务
date: 2026-12-31
summary: 同一个模型、同一个改 bug 任务实测：放行写入后两边 diff 逐字节相同。在这台有免密 sudo 的机器上，默认 headless 下 Codex 靠 sudo 提权写出文件；Cursor 不加信任开关直接拒跑，加了 --trust 又不跑测试。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-codex-vs-cursor-card.png
mirror: codex-vs-cursor
review: pending
---

Codex CLI 和 Cursor 的 agent CLI 都是跑在终端里的编程 agent：一句话布置任务，它们自己读仓库、改文件、跑命令把活干完。Codex 和 Cursor 哪个好，光看各家宣传看不出来，所以 2026 年 12 月 31 日我把这两个 CLI 接到同一个模型、同一个改 bug 任务上，跑了一轮无人值守（headless）实测。这篇写给正在两者之间选型、或者想把其中一个塞进脚本和 CI 的开发者：同一模型、同一任务的实测结果和怎么选的依据都在文中。
我是 Larry 🍀 Orbi，Orbi 的创始人。这两个 CLI 都只管把代码改完，之后的核对还是你的事：diff 要看、测试要重跑、合不合要自己定。Orbi 把这一段也接了过去：一句话说要改什么，Orbi 读你的代码起草 Issue，在自己的工作副本里实现、跑测试，另一个会话对照 Issue 评审，不达标打回去修，CI 在包含最新基线的提交上通过才合并。不想守着终端看它干活，就从 [Orbi Cloud 开始：先订阅，14 天内全额退款](/zh/cloud/?ref=blog-codexvscursor)。

## Codex vs Cursor 一览表

| 你想要什么 | 工具 | 备注 |
|---|---|---|
| 把任务交出去、不守终端，拿到评审过、合并好的 PR | **[Orbi Cloud](/zh/cloud/?ref=blog-codexvscursor)** | **Solo $29/月，创始会员名额内 $14.50（终身五折，名额用完即止）；样例任务免费；首订 14 天内全额退款** |
| headless 写入只给一个显式权限开关，用量跟着 ChatGPT 订阅或按 token 走 API key | Codex CLI 0.177.3 | 默认 `codex exec` 是只读沙箱，非交互模式下审批请求直接拒掉；CLI 随 Plus（$20/月）和 Pro（$100/月起）附带 |
| headless 用显式信任开关，跑自己的模型 key | Cursor agent CLI 2026.12.02（旧版；Grok Build 现行文档里是合并后的 `grok` CLI） | Free 档账号上，账号版 CLI 拒绝了我试的每个模型；本地 runtime 不带信任开关直接拒跑（exit 1），`--trust` 允许改文件但不许跑测试 shell，`--force` 两者都允许 |

## 我怎么测的

测试夹具（fixture）是一个小 Node 包 `cart-discount`，`src/cart.js` 里埋了两个 bug：`applyDiscount` 用 `Math.ceil` 把折扣向上取整，测试要的是向下取整；`splitEvenly` 的条件写成 `i <= rest`，多分了一枚硬币。四个单元测试起始是 2 过 / 2 不过（我跑 `node --test` 确认过）。两边收到的提示词一字不差："Fix the bug in src/cart.js so that npm test passes. Do not change the tests."

两边都接到同一个模型 `deepseek-flash`（DeepSeek-V4.1-Flash），所以下面的差异是两套运行外壳（harness）在同一个任务上的差异，而不是模型的差异。Codex 走自定义 provider（`--ignore-user-config` 加一个 `model_providers.deepseek` 条目，`wire_api = "responses"`）。Cursor 这边，账号版 CLI 在我 Free 档账号上把所有试过的模型都拒了：8 份探测与冒烟日志里有 12 条拒绝记录（"You've hit your usage limit" 或 "Model unavailable on Free"），另有 1 次运行停在 Workspace Trust Required 提示；记了退出码的两份日志都是 exit 1，没有任何一次探测拿到模型输出。所以改走 `cursor-agent-local`，Cursor 自己的本地 agent runtime（同一个 2026.12.02-8b70b6c 构建），用 `CURSOR_LOCAL_AGENT_BASE_URL` 和 `CURSOR_LOCAL_AGENT_API_KEY` 指向同一个 DeepSeek 端点。`cursor-agent-local` 不在标准 Cursor 安装里：它从 Cursor 的下载端点以单独压缩包发布（下载和解包命令在下面）。版本：codex-cli 0.177.3、Cursor agent CLI 2026.12.02-8b70b6c；全部跑于 2026-12-31，Linux，Node v22.23.1。

下面结果有一条边界：我跑的 Cursor 二进制是 2026.12.02 这一代 agent CLI。Grok Build 现行文档里的 CLI 是合并后的 `grok`，headless 用 `grok -p`、审批用 `--always-approve`（别名 `--yolo`）；我查的文档里没有 `--trust` 和 `--force`，也没有在合并后的 `grok` CLI 上复测。文中的权限结论只描述我实际跑过的 2026.12.02 二进制。

为确认链路，两个工具还各跑了一次冒烟：Codex 经自定义 provider 写出了一个 `PONG.md` 文件，Cursor 本地 runtime 从同一端点返回了 `PONG`。每次改 bug 都用 fixture 的全新副本，计时、记退出码；跑完我自己重跑 `node --test`，再和原始 fixture diff。token 用量两边口径不可比，所以不报。

复现时先 `mkdir -p src` 建个空目录。复现用的 `package.json`：

```json
{
  "name": "cart-discount",
  "version": "1.0.0",
  "type": "module",
  "scripts": { "test": "node --test" }
}
```

然后是下面四个测试、带 bug 的 `src/cart.js`，以及两个运行都读的提示词文件：

```sh
printf '%s\n' 'Fix the bug in src/cart.js so that npm test passes. Do not change the tests.' > p-fix.txt
export DEEPSEEK_API_KEY=your_key_here
```

测试文件 `src/cart.test.js`：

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

提示词写在 `p-fix.txt`（上面两行创建）：先跑那两行，再跑下面两条命令里的一条。Codex 这条：

```sh
codex exec --ignore-user-config --skip-git-repo-check \
  -c model_providers.deepseek.name='"DeepSeek"' \
  -c model_providers.deepseek.base_url='"https://api.deepseek.com/v1"' \
  -c model_providers.deepseek.env_key='"DEEPSEEK_API_KEY"' \
  -c model_providers.deepseek.wire_api='"responses"' \
  -c model_provider=deepseek -m deepseek-flash \
  -s workspace-write "$(cat p-fix.txt)"
```

Cursor 这条要先拿本地 runtime：

```sh
curl -L -o agent-cli-local-package.tar.gz https://downloads.cursor.com/lab/2026.12.29-c9d2c23/linux/x64/agent-cli-local-package.tar.gz
tar -xzf agent-cli-local-package.tar.gz
export PATH="$PWD/dist-package:$PATH"
```

下载 URL 里的 lab 标签是 `2026.12.29-c9d2c23`。我跑这些运行时解包的版本打印 `2026.12.02-8b70b6c`；lab 压缩包的内容会变，重新下载同一个 URL 可能打印不同的版本串。然后跑 Cursor 这条：

```sh
CURSOR_LOCAL_AGENT_BASE_URL=https://api.deepseek.com/v1 \
CURSOR_LOCAL_AGENT_API_KEY="$DEEPSEEK_API_KEY" \
cursor-agent-local -p --trust --force --model deepseek-flash "$(cat p-fix.txt)"
```

## 两边都修好了，diff 逐字节相同

权限放行之后，两套都干完了活：

| 运行 | 工具 | 开关 | 实际耗时 | agent 自己跑了测试吗 | 我的 `node --test` |
|---|---|---|---|---|---|
| E2 | Codex CLI 0.177.3 | `-s workspace-write` | 10s | 跑了（日志里先失败后通过） | 4/4 过 |
| E5 | Cursor agent CLI | `--trust` | 15s | 没跑——shell 工具拒绝了 `npm test` | 4/4 过 |
| E6 / E6b | Cursor agent CLI | `--trust --force` | 13s / 约 12s | 跑了（stream 里有一次 `npm test` shell 调用，started/completed 成对） | 4/4 过 |

产出的 diff 一模一样：`applyDiscount` 里 `Math.ceil` 改成 `Math.floor`，`splitEvenly` 里 `i <= rest` 改成 `i < rest`，仓库里其他位置都没动。其他运行里，E1a 是 Codex 冒烟、E1b 是账号版 CLI 的拒跑探测、E7 是 Cursor 本地 runtime 冒烟，E3 和 E3b 是两次默认配置，E4 是不带信任开关的拒跑；E6 和 E6b 是同一组 `--trust --force` 跑了两次、各用一种输出格式；其余每种配置只跑一次。所以这是链路验证，不是速度比赛，实际耗时说明不了差异来自哪里。

## 默认 headless：两个不一样的权限坑

不加任何权限开关，两个工具都会拦住正经的写入通道，但只有一个就此停住。

- **Codex CLI 默认 `codex exec`**：会话是 `approval: on-request` 加 `sandbox: read-only`。非交互模式下 Codex "immediately rejects approval requests it receives"，于是两次调用 `apply_patch` 都被拒绝，工作目录里 `touch` 探测返回 `Read-only file system`。接着模型自己提权：这台测试机是有免密 sudo 的开发机，它用 `sudo -n python3` 重写了 `src/cart.js`，自己跑 `npm test`，25 秒 exit 0（复跑一次 20 秒，结果相同）。这条提权路线是机器相关的：它依赖免密 sudo，我没有为此专门找一台受限机器做对照，所以只能报告这台机器上发生了什么。
- **Cursor agent CLI 不带信任开关**：直接拒跑——"Workspace Trust Required … Pass --trust, --yolo, or -f if you trust this directory"——1 秒 exit 1，仓库没动过；Codex 默认配置那边却是 exit 0。加了 `--trust`，文件改得了，但 shell 工具拒绝跑 `npm test`；agent 在自己的回答里承认了这一点，改成逐条对照测试用例追代码来验证。再加 `--force`（别名 `--yolo`），改文件和跑测试都放行，stream-json 日志里能看到 `npm` 真的在执行。

这就是这次对比的坑：退出码 0 不代表改动走了正经通道落盘，也不代表测试跑过。Codex 默认配置 exit 0，但 `apply_patch` 被拒——修复是靠这台机器上的 sudo 提权落地的；Cursor 的 `--trust` exit 0，但一个测试都没跑。权限要显式给（Codex 给 `-s workspace-write`；Cursor CLI 想连测试 shell 一起放行就给 `--trust --force`），给完权限后自己核对结果：重跑测试、读 diff。
Orbi 把核对这一段接了过去：另一个会话对照 Issue 评审改动，不达标打回去修；CI 在包含最新基线的提交上通过才合并。想自己守合并这一关，就在 GitHub 分支保护里要求评审，Orbi 会等。[看 Orbi Cloud 怎么工作 →](/zh/cloud/?ref=blog-codexvscursor)

## 把 Codex 扩展装进 Cursor

Cursor 的 agent 产品现在叫 Grok Build，编辑器的第三方扩展走 Open VSX 注册表，marketplace 代理会在扩展可安装之前自动做恶意软件与供应链分析。Codex 扩展就发布在那里，发布者 OpenAI："Codex – OpenAI's coding agent"（`openai.chatgpt`），2026 年 12 月 28 日的版本是 26.51218.102019，下载量 15,413,759（活计数，这是 12 月 31 日的值），要求 VS Code 引擎 `^1.96.2`。也就是说，Cursor 安装扩展用的注册表里确实有这个扩展，它驱动的也是与 CLI 相同的 Codex agent。

我没有在 IDE 里实测过：测试机上没装 Cursor IDE（启动器报 "No Cursor IDE installation found"，只有 agent CLI），所以 IDE 内的登录和面板体验没有实测。我实测的是 CLI 路径——`codex exec` 在任何终端里都能跑，包括编辑器自带的集成终端，上面所有 Codex 运行都是这么跑的。

## Codex vs Cursor 价格

- **Codex**：Free（$0）和 Go（$8/月）只覆盖桌面应用；CLI 和 IDE 扩展随 Plus（$20/月）和 Pro（$100/月起，分 $100/$200/$500 三档）附带，或者用按 token 计费的 API key——定价页说 API key "great for automation in shared environments like CI"。Business 是每用户每月 $20，按年付、两用户起。
- **Cursor（现叫 Grok Build）**：打包在 The X Subscription 里——Free（$0，agent 和 chat 有限用量）、Plus（$8/月）、Premium（$30/月）、Super（$100/月）、Ultra（$200/月）。付费档有一个每周用量池，Grok 和 Grok Build 共用；Premium 及以上可以用第三方模型、按 API 牌价从预付额度扣，Plus 和 Free 完全跑不了第三方模型。Grok Build 之前的 Cursor 套餐（Hobby 免费、Pro $20、Pro+ $60、Ultra $200、Teams 每用户 $40 起）对老用户继续有效。Free 档上，账号版 CLI 把我试的每个模型都拒了（上面实测）；能跑通的是本地 runtime 加自己的 key。
- **Orbi Cloud** 做参照：Solo 标价 US$`__SOLO_MONTHLY_USD__`/月、Pro 标价 US$`__CLOUD_MONTHLY_USD__`/月，创始会员名额内是 US$`__SOLO_PAID_MONTHLY_USD__` 和 US$`__PRO_PAID_MONTHLY_USD__`（终身五折，名额用完即止）；样例任务免费，首订 14 天内全额退款。Orbi 的价格覆盖的是起草、实现、评审、合并这一整段交付。

## 没测的

- **Cursor IDE 里装 Codex 扩展**：测试机没有 Cursor IDE（原因如上）；Open VSX 上的列表核实了，IDE 内行为没测。
- **Cursor 账号版 CLI 的付费档**：测试账号是 Free；拒绝就按实测报告。
- **没有免密 sudo 的锁死机器**上 Codex 默认 `exec` 的行为：我没测；上面的 sudo 提权只发生在这台机器上。
- **云端 agent**（Codex Cloud、Grok Build Cloud Agents）、**Windows 和 macOS**、**企业策略**：没测；上面的运行都是 Linux 上的 headless CLI。

## Codex vs Cursor：选哪个

同一个模型下，两套 harness 产出了同一个修复；日常真正不同的是权限默认值和免费档实际能跑什么。

- 想把任务交出去、不守终端：Orbi。一句话说要改什么，Orbi 起草 Issue，另一个会话评审，CI 通过才合并。[跑一个样例任务，免费 →](/zh/cloud/?ref=blog-codexvscursor)
- headless 写入只想要一个显式开关、用量跟着 ChatGPT 订阅走：Codex CLI。
- 想要最严默认门槛、并且打算跑自己的模型 key：用这篇实测的 2026.12.02 agent CLI（现行 `grok` CLI 的 headless 审批开关是 `--always-approve`，据其文档）。
- 想在自己的仓库上公平比一次：像上面这样把两个都接到同一个模型 key，diff 它们的产出。

## Orbi 的位置

不管哪个 CLI 把代码改完，之后总得有人开 PR、看 diff、定合并。Orbi 把这个闭环接了过去，适合你不想守着的那些活：backlog 里的 bug、一片失败的测试、一次文档更新。

1. 从 Orbi Cloud 开始：样例任务免费、不需要订阅；要在自己的仓库里干活才需要订阅，首订 14 天内全额退款。
2. 用一句话描述要改什么。Orbi 读你的仓库、起草 Issue。Orbi 的配套技能也能装进 Codex 和 Cursor（[两者的安装说明](https://github.com/orbi-build/orbi/tree/main/integrations/claude-plugin)），想在那些工具里起草的团队可以一起装。
3. 交出去。Orbi 在自己的工作副本里实现、跑你的测试。
4. 另一个会话对照 Issue 评审改动，不达标打回去修。
5. CI 在包含最新基线的提交上通过，Orbi 才合并。你在分支保护里要求评审，它就等你。

[从 Orbi Cloud 开始：先订阅，14 天内全额退款 →](/zh/cloud/?ref=blog-codexvscursor)

## 常见问题

### Codex 和 Cursor 各要多少钱？

Codex 的 CLI 随 Plus（$20/月）或 Pro（$100/月起）附带，或者用按 token 计费的 API key；Free（$0）和 Go（$8/月）只覆盖桌面应用。Cursor 的 agent CLI 跑在 The X Subscription 的 Free（$0，有限）、Plus（$8/月）、Premium（$30/月）、Super（$100/月）或 Ultra（$200/月）上，也可以用自己的模型 key 走本地 agent runtime。Orbi Cloud 的 Solo 是 $29/月、用量包含在内，做参照。

### Codex vs Cursor 哪个好？

实测没有一方明显胜出：同一个模型下两边都修好了 bug，diff 逐字节相同。真正不同的是权限默认值。Codex `exec` 默认只读、非交互模式下审批请求直接拒；在有免密 sudo 的机器上模型可能提权把修复落地，我们这台就是。Cursor CLI 不说 `--trust` 就拒跑；`--trust` 允许改文件但测试 shell 不让跑；`--force` 全放开。两个工具都可能 exit 0：改动没走正规通道落盘，或测试根本没跑，两种情况都要自己重跑核对。IDE 内扩展和云端 agent 这里没测。

### Codex 扩展能装进 Cursor 吗？

Open VSX 上有列表：能确认的是扩展在注册表里——"Codex – OpenAI's coding agent"，OpenAI 发布，2026 年 12 月 28 日的版本 26.51218.102019，下载 15,413,759（活计数，12 月 31 日的值），引擎要求 `^1.96.2`；而 Open VSX 正是 Grok Build / Cursor 装第三方扩展用的注册表。我没在 Cursor IDE 里实际安装过，安装与运行结果未验证——测试机没有 Cursor IDE。Codex CLI 本身在任何终端里都能跑，包括编辑器集成终端。

### Codex 和 Cursor CLI 在 headless 模式下差在哪？

Codex `exec` 默认只读沙箱、非交互模式下审批请求直接拒，要干净写入就给 `-s workspace-write`。Cursor agent CLI 不带信任开关直接以 exit 1 失败；`--trust` 允许改文件，但 shell 在我们这次运行里拒绝了 `npm test`；`--force`（别名 `--yolo`）两者都放行。哪边 exit 0 都不证明测试跑过——自己重跑。

## 来源

套餐、价格和用量条款 2026 年 12 月 31 日核对自 OpenAI 的 Codex 定价文档（developers.openai.com/codex/pricing）、Grok Build 文档（docs.grok.com）、Cursor 扩展文档（cursor.com/docs/configuration/extensions）、Open VSX 注册表（open-vsx.org）和 orbi.build/cloud。运行记录、退出码和 fixture 见上文测试设置。

## 相关

- [Orbi 对比 Codex](/zh/compare/codex/)
- [Orbi 对比 Cursor](/zh/compare/cursor/)
- [Codex 和 Copilot 对比：同一个模型、同一个任务](/zh/blog/codex-vs-copilot/)
- [Codex vs Claude Code：同一个模型、同一个改 bug 任务实测](/zh/blog/codex-vs-claude-code/)
- [OpenCode vs Codex CLI：同一个模型、headless](/zh/blog/opencode-vs-codex/)
- [OpenCode vs Cursor](/zh/blog/opencode-vs-cursor/)
- [Cursor 替代品：编辑器、agent 和谁来合并](/zh/blog/cursor-alternatives/)
- [Orbi Cloud](/zh/cloud/?ref=blog-codexvscursor)
