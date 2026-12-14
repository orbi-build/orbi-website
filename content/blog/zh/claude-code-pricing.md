---
title: Claude Code 价格：Pro、Max、Ultra、Team 和 API 怎么付费
date: 2026-10-18
updated: 2026-12-14
summary: Claude Code 月付订阅从 Pro 的 20 美元起，Team 按席位计费。决定是否升级前，分清订阅额度和 usage credits、哪些附赠 API credits 不能用于 Claude Code、付钱的是哪个账号。
lang: zh
author: Larry 🍀 Orbi
image: /img/blog-claude-code-pricing-card.png
mirror: claude-code-pricing
review: pending
---

Claude Code 按月订阅，Pro 每月 20 美元起；也可以不走订阅，通过 API 按量付费。Max 每月 100 美元、Ultra 每月 200 美元，提高的是订阅用量额度。选套餐之前，先确认当前会话用了哪个账号：同一条命令，设了 API key 就可能走 API 账单，不再消耗订阅内含额度。

本文的价格与计费规则于 2026 年 11 月 30 日核对官方文档，价格与套餐内容于 2026 年 12 月 14 日再次核对。金额均为美元、网页订阅税前价格；手机应用内的结账价格可能不同。

我是 Larry 🍀 Orbi，Orbi 的创始人。你用一句话说清需求，Orbi 读代码、起草 GitHub Issue，在自己的工作副本里实现并跑测试。另一个会话做评审，不达标就打回去修。CI 在包含最新基线的提交上通过，才会合并。Orbi Cloud 的月付套餐含模型用量，交付的是过了评审、代码已合并的 Issue，不占用你的 Claude 订阅。[试用 14 天，不用绑卡](/zh/cloud/?ref=blog-cc-pricing)。

## Claude Code 价格和套餐怎么选

| 付费方式 | 基础价格 | 能拿到什么 | 付钱前要确认什么 |
|---|---|---|---|
| Claude Pro | 每月 20 美元，或每年 200 美元 | 在套餐额度内使用 Claude Code（Free 不含）和 Claude 应用，应用用量比 Free 多，每五小时和每周都有额度 | 聊天和编程共用五小时与每周限制 |
| Claude Max | 每月 100 美元 | 五小时窗口和每周窗口都是 Pro 的 5 倍用量 | 仅月付；仍有五小时和每周限制 |
| Claude Ultra | 每月 200 美元 | 每周有 Pro 的 10 倍用量；已验证账号无五小时限制 | 仅月付；每周限制仍适用，未验证账号有临时限制 |
| Claude Team | 标准席年付每月 20 美元/席（月付 25 美元）；高级席年付每月 100 美元/席（月付 125 美元） | 每个席位都含 Claude Code；标准席用量多于 Pro，高级席为标准席的 5 倍 | 2 到 150 人；两种席位可混用 |
| Claude Console / API | 按用量计费 | Claude Code 按 API 费率使用模型 | 模型、token、缓存和账号支出设置都会影响费用 |

Anthropic 把 Max 20x 套餐改名为 Ultra；按 [Ultra 套餐说明](https://support.claude.com/en/articles/17728952)，原有 Max 20x 订阅者自动迁移到 Ultra，价格不变。过去的「Max 5x 对 Max 20x」比较，现在对应 Max 对 Ultra。别再沿用旧的「20x」：Anthropic 现在对 Ultra 的描述是每周 Pro 的 10 倍用量、已验证账号无五小时限制，没有解释旧的「20x」为什么变成 10x。Ultra 账号由 Anthropic 根据账号和付款记录等因素自动验证，验证完成前有临时限制。Max（见 [Max 套餐说明](https://support.claude.com/en/articles/11049741-what-is-the-max-plan)）和 Ultra 都只能月付。Anthropic 的[价格页](https://claude.com/pricing)把 Claude Code 包含在所有付费套餐（Pro、Max、Ultra、Team 和 Enterprise）中，Free 不含。旧版 Claude Code 指南里的 `/ultraplan` 命令已被[移除](https://code.claude.com/docs/en/commands)，与 Ultra 套餐无关。

2 到 150 人的团队，[Team 套餐](https://support.claude.com/en/articles/11845131)每个席位都含 Claude Code：标准席年付每月 20 美元/席（月付 25 美元），用量为标准席 5 倍的高级席年付每月 100 美元/席（月付 125 美元）。Team 套餐还含每月 API credits：标准席每月 20 美元、高级席每月 100 美元，汇总后封顶每月 500 美元。这笔 API credits 不能用于 Claude Code 和 Claude 应用；Enterprise 另有自己的席位和用量条款。

个人开发者刚开始用 Claude Code，Pro 是最低的付费订阅档。当低一档的额度反复打断必须完成的工作时，再考虑 Max 或 Ultra。5x 和 10x 描述的是相对 Pro 的额度，不保证每个仓库都能多完成五倍或十倍任务。

## 一次运行扣的是订阅额度、usage credits，还是 API 账单？

| 当前用法 | 用量记在哪里 | 去哪里查 |
|---|---|---|
| 用 Pro、Max、Ultra 或 Team 席位登录，尚在内含额度内 | 订阅额度 | Claude 设置、Claude Code 的 `/usage` |
| 开启了 usage credits，内含额度已用完 | 单独付费的 usage credits | Claude 的用量与账单设置 |
| 用 Console 账号或 API key 认证 | API 组织的付费余额或约定账单 | Claude Console 的用量与账单页 |

usage credits（Anthropic 此前叫 extra usage）让订阅内含额度用完后还能继续使用；在 Claude Code 里命令是 `/usage-credits`（此前为 `/extra-usage`）。Console API key 则从第一个请求开始就走 API 计费。两处设置要分别查，不能只看到自己订了套餐，就认定这次运行不会产生额外费用。

官方将[订阅的付费用量额度](https://support.claude.com/en/articles/12429409-manage-usage-credits-for-paid-claude-plans)和 [Console API 计费](https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage)分开说明。去实际支付这次用量的账号里检查自动充值和支出限制。升级订阅不会替你关闭 API 组织的自动充值。

### Max 或 Ultra 附送的每月 API credits 能付 Claude Code 吗？

不能。Max 可领取每月 100 美元 API credits，Ultra 可领取每月 200 美元，Team 标准席每月 20 美元、高级席每月 100 美元（汇总封顶每月 500 美元），但官方明确把 Claude Code 和 Claude 应用里的 usage credits 排除在该福利之外。这项排除也包括用与订阅关联的 Console 组织的 API key 跑 Claude Code：组织里只有这笔额度时，Claude Code 会提示「Credit balance too low」。Free、Pro 和 Enterprise 套餐不符合领取条件。

领取时，订阅者（Team 套餐为 Primary Owner 或 Owner）需要关联一个自己拥有 Admin 或 Billing 角色的 Claude Console 组织。新订阅者要等七天才有资格领取；额度按账期到账并过期，年付套餐按月到账，不累计。它可以支付该组织内符合条件的 API 应用和 agent，范围见[订阅附赠 API 额度规则](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers)。

所以对 Max 订阅者来说，100 美元月费与附赠的 100 美元 API credits 用途不同；Ultra 的 200 美元月费和 200 美元的 API credits 也是这样。估算 Claude Code 支出时，不能把这类 API credits 直接从账单里减掉，也不能把它当成额外的 Claude Code 超额额度。

## 长任务启动前，先确认谁在付费

在 Claude Code 中运行 `/status` 看账号，运行 `/usage` 看订阅用量。[认证文档](https://code.claude.com/docs/en/authentication)说明了订阅和 Console 访问的区别。

还要检查真正启动任务的 shell。下面只显示变量有没有设置，不打印变量值：

```bash
python3 - <<'PY'
import os
for name in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN",
             "ANTHROPIC_BASE_URL", "CLAUDE_CODE_OAUTH_TOKEN"):
    print(f"{name}: {'set' if os.environ.get(name) else 'unset'}")
PY
```

这个检查只能帮助排查，不能单独证明最终计费路径；配置文件、凭据辅助程序也可能影响认证。官方特别提醒，环境变量里设置了 `ANTHROPIC_API_KEY` 时，Claude Code 可能改走 API 计费，不使用订阅内含额度。检查结果是 `ANTHROPIC_API_KEY: set`、而你想让任务走订阅时，就在没有这个变量的 shell 里启动（例如先运行 `unset ANTHROPIC_API_KEY`）。[订阅接入说明](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-or-max-plan)也写了那种情况和如何切换账号。

远程 shell、cron 或 CI 的环境，可能和你平时打开的终端不同。无人值守任务开始前，查实际作业环境。[headless 运行指南](/zh/blog/run-claude-code-unattended/)还说明了怎样留存结果、识别工具被拒；退出码成功不保证需求已经完成。

### `/cost` 显示的是应付账单吗？

[命令表](https://code.claude.com/docs/en/commands)把 `/cost` 列为 `/usage` 的别名。同一个界面既显示订阅限制和活动统计，也有 Session 区域的 token 成本估算。[成本文档](https://code.claude.com/docs/en/costs)说，Session 的美元数主要面向 API 用户，不是额外开给订阅用户的账单。

API 用户去 Console 对账；订阅用户检查剩余额度，以及是否开启了 usage credits。判断成本时，把代码 diff、测试结果和计费路径一起留下来。一次运行留下了失败的测试，重试和评审的工作也要算进去。

无人值守的长任务，还得有人盯着账号和账单。Orbi Cloud 的交付默认用 Orbi 自带的模型用量，不走你的 Claude 订阅，每次改动都要过独立评审和 CI 合并闸门。Orbi 不按 token 收超额费用：月度内含额度用完后，新交付暂停。配置了自己的模型 key，就改用你的 key 继续交付，费用由该服务商直接收取。[试用 14 天，不用绑卡](/zh/cloud/?ref=blog-cc-pricing)。

## 用自己的工作记录判断选 Pro、Max、Ultra 还是 API

先用能支持日常工作的最低档，记一个有代表性的星期：哪条限制拦住了你、是否耽误必须完成的任务、单独付了多少用量费用。Pro 和 Max 有五小时会话限制和每周限制，Ultra 有每周限制、已验证账号无五小时限制。Anthropic 没有为 Team 席位单列限额窗口；其价格 FAQ 说大多数账号有滚动的五小时窗口，付费套餐另有每周限制。Claude 应用与 Claude Code 共用限额，所以当天大量聊天也会影响编程额度。

拿这份记录做判断：

- **你要的是合并好的 Issue，而不是更多会话额度：Orbi Cloud 从一句话起草 Issue，实现、评审，CI 通过后才合并，含模型用量（Solo 每月 29 美元）。**
- 偶尔被拦、没有截止时间：先等额度恢复，再考虑加购。
- 临时集中处理一批任务：比较设有明确上限的 usage credits 预算与升级差价。
- 正常工作反复被打断：用同样的工作负载评估下一档（Max，再到 Ultra）。
- 应用或 runner 必须使用 API 认证：单独核算 API 组织的预算，包括其可用额度和支出限制。

按网页月付价格，Pro 升 Max 基础月费增加 80 美元，Max 升 Ultra 增加 100 美元。这能做预算比较，不能换算成相同 token 数。例如，20 美元 Pro 加 80 美元单独付费用量，总额是 100 美元，和 Max 的基础月费相同；但仍要确认 Max 的额度是否适合你工作集中的时段和任务。年付 Pro 的比较要另算，Max 和 Ultra 都只能月付。

### Claude Code 到底多少钱？

Claude Code 不单独卖，所有付费套餐都带它。Pro 月付 20 美元，年付 200 美元（摊下来每月约 17 美元）；Max 每月 100 美元，Ultra 每月 200 美元；Team 年付每席每月 20 美元起。不想订阅，也可以走 Console API 按用量付费。各档的限额和注意事项见本文开头的套餐表。价格和套餐内容于 2026 年 12 月 14 日对照 [claude.com/pricing](https://claude.com/pricing) 重新核对。

### Claude Code 免费吗？

不免费。Free 套餐（0 美元）不含 Claude Code，要用它得订付费套餐，或者通过 Console API 按用量计费。Max 和 Ultra 每月附赠的 API credits 也付不了 Claude Code，原因见上文「Max 或 Ultra 附送的每月 API credits 能付 Claude Code 吗？」一问。

## 如果你核算的是 Issue 交付成本

Orbi 使用编程 agent Pi，把 GitHub Issue 交给实现会话，再经过独立评审、合并检查与发版流程。Orbi Cloud 默认使用 DeepSeek，不消耗 Claude Code 订阅额度。[Orbi 成本页](/zh/cost/?ref=blog-cc-pricing)统计的是另一种 agent 和交付流程，不能拿它预测 Claude Code 账单。

在自己的仓库上试一次，步骤是：

1. 用一句话说清需求。
2. Orbi 读代码，起草 GitHub Issue。
3. 在自己的工作副本里实现，跑测试。
4. 另一个会话评审，不达标就打回去修。
5. CI 在包含最新基线的提交上通过，才合并。

价格参照：Orbi Cloud Solo 每月 29 美元，含模型用量（2026 年 12 月 14 日核对 Orbi Cloud 页面）。

[开通 Orbi Cloud：试用 14 天，不用绑卡](/zh/cloud/?ref=blog-cc-pricing)

## 相关

选日常交互式编程工具，可以继续看 [Cursor 与 Claude Code 对比](/zh/blog/cursor-vs-claude-code/)。如果需求是让 Issue 无人值守交付，[Orbi 与 Claude Code 的边界](/zh/compare/claude-code/)说明了各自负责到哪里，[Orbi Cloud](/zh/cloud/?ref=blog-cc-pricing)提供托管的 runner。
