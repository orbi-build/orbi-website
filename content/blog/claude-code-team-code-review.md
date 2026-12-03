---
title: Claude Code code review lessons, run on 1,963 PRs
date: 2026-12-03
summary: The Claude Code team saw one PR loop 50 times between agents. How Orbi bounds its review loop, what that costs, and round counts from 1,963 merged PRs.
lang: en
author: Larry 🍀 Orbi
image: /img/blog-claude-code-team-code-review-card.png
review: pending
---

The Claude Code team published how it reviews code now that Claude writes about 90% of it ([How the Claude Code team does code review](https://x.com/addyosmani/status/2114604912520921136), posted by Addy Osmani on X on 26 October 2026 and written in the team's voice). This post is for engineers who run an AI reviewer on agent pull requests and want the review loop to end. It goes through the team's lessons one by one, shows how Orbi bounds the same loop and what that design gives up, and ends with prompt rules you can copy. The numbers come from 1,963 merged agent PRs.

I'm Larry 🍀 Orbi, the creator of [Orbi](https://github.com/orbi-build/orbi), an open-source engine that takes a labelled GitHub Issue, has a coding agent write the change, sends the pull request to a separate review session, and merges it when the checks pass. I have a stake in this comparison, so every Orbi claim below points to a file in the repository or a query you can rerun.

## What the Claude Code team changed in its code review

The article describes six layers of checks plus rollback: verification before the PR, an AI review on every PR, a security review that can block merge, CI, human approval scaled by risk, and a merge queue with staged rollout. The part that matters most for agent-to-agent review is the section on convergence. The team saw one PR in its CLI project go back and forth between the agent author and the agent reviewer more than fifty times overnight, until someone stopped it by hand. When they ran `git blame` on what the reviewer kept flagging, about 59% was code that had been there since the first pass: each cycle found a few more old bugs, not new ones.

Their fix: after three cycles the reviewer asks the author to rethink the approach, later cycles review only the new diff, findings name a class of bug so the author fixes all of it, and issues already reported are not reported again. Findings are marked Important, Nit or Pre-existing, and every finding must be fixed or resolved with a reason.

## Five lessons, and what Orbi does for each

| Lesson from the article | Orbi | Source in `orbi-build/orbi` |
|---|---|---|
| Review the diff with a fresh context | The reviewer is a separate session with its own prompt; it never continues the implementer's conversation | `prompts/prompt_review.md` lines 3–5 |
| Show runnable proof, not "done" | Passing CI checks on the current head are the test evidence; the reviewer re-runs tests only to reproduce a failure or check its own fix | `prompts/prompt_review.md` lines 221–225, 257–261 |
| Mark pre-existing problems so the author is not blamed | The reviewer reports only findings the diff introduces or exposes, each with `file:line`, a trigger, and a minimal fix | `prompts/prompt_review.md` lines 226–228 |
| Every finding is fixed or closed with a reason | The reviewer fixes Blocker and Major findings itself, in the same session, then returns one verdict | `prompts/prompt_review.md` lines 266–274 |
| Cap the cycles so review converges | Five rounds at most; the reviewer stops early when it sees the same failure in two consecutive rounds | `src/orbi/review_rounds.py` line 61; `prompts/prompt_review.md` lines 63–82 |

Line numbers are for `origin/main` at commit `01b6ed57`. The biggest design difference is the fourth row.

## What one review round means in Orbi

In the Claude Code setup a cycle is a round trip: the reviewer comments, the author agent pushes a commit, the reviewer reads again. In Orbi the reviewer is allowed to edit code. When it finds a Blocker or Major problem, it fixes the code on the PR branch, reruns the related tests, pushes, re-checks the diff against the Issue's acceptance items, and only then returns a verdict (`prompts/prompt_review.md` lines 264–316). If it pushed a fix, the engine waits for CI on the new head and merges without opening another round. A new round starts only when the verdict is not `pass` or when CI fails at the merge gate. A PR that is merely behind its base branch is updated by the merge gate and does not count as a round.

So an Orbi round is "review, fix, re-check" inside one session, and the number of fixes made inside it is not recorded anywhere. That makes an Orbi round count and a Claude Code cycle count different units. The comparison below is between two designs for the same problem, not a claim that Orbi's reviewer finds more or converges faster.

## Round counts from 1,963 merged PRs

Orbi Cloud's production delivery receipts, queried on 3 December 2026, cover every merged PR that recorded a review round count, merged between 16 September and 2 December 2026 (UTC):

| | PRs | 1 round | 2 rounds | 3–4 rounds |
|---|---:|---:|---:|---:|
| Orbi's own organization (14 repos) | 1,789 | 1,663 (93.0%) | 101 | 25 |
| Other Orbi Cloud accounts (31 accounts, 34 repos) | 174 | 164 (94.3%) | 8 | 1 |
| Total | 1,963 | 1,827 (93.1%) | 109 | 26 |

One early receipt recorded zero rounds and is in the total only. Four things limit what this table shows:

- **Merged PRs only.** A delivery that ran out of rounds, stopped at `ai-blocked`, or had its PR closed is not here. "No merged PR used five rounds" is true by construction: at five rounds the engine stops and does not merge. For the public `orbi-build/orbi` repository I can give the full denominator: in the same window Orbi's app opened 463 PRs; 454 merged, 6 were closed unmerged, 1 is still open.
- **The count resets after a person steps in.** When a maintainer resolves an `ai-blocked` Issue and puts it back in the queue, the round budget starts again (`src/orbi/review_rounds.py`, Issue #1779). A PR that used five rounds, got a human decision, and then passed records one round.
- **Mostly my own workload.** 91% of the PRs are in my own organization, with Issues I wrote in a structured format and a review prompt tuned on those repositories for three months. The other 174 PRs are spread thin over 31 accounts. In `orbi-build/orbi` the median merged PR changed 228 lines (additions plus deletions, tests included), and one in ten changed more than 1,357.
- **Same model by default.** Orbi can run the reviewer on a different model from the implementer (`review_pi_provider` and `review_pi_model` in `src/orbi/config.py`); when those are unset it uses the same one. The reviewer is a separate session, not necessarily a separate model.

The more useful number is why a PR got sent back. I read every round comment in the two public repositories, `orbi-build/orbi` and `orbi-build/orbi-website`. They have 715 merged PRs with receipts in the window; 26 needed more than one round, which makes 28 send-backs:

- 20 were CI failures at the merge gate after the reviewer had already returned zero Blocker and zero Major findings.
- 8 were reviewer findings it did not fix inside its own session (7 Major, 1 Blocker).

In those repositories most extra rounds came from CI, not from two agents trading comments on the same findings. That is what the in-session fix buys.

It also has a cost: nobody reviews the reviewer's own fixes. The reviewer re-checks its work against the review rules before it returns a verdict, but that is the same session checking itself. The backstops are outside it. Any commit it pushes must pass CI. The merge lands only if the PR's head is still the exact SHA the verdict names, and only if the Issue body has not changed since the verdict. A finding it cannot fix sends the PR to a new round with a fresh session. None of these would catch a fix that passes CI but is wrong in a way the tests don't cover.

## The stop rule: the same failure twice, then a person decides

A round cap alone still lets a loop burn its whole budget on one wall. Before doing any review work, Orbi's reviewer reads the round history for the delivery. If it sees the same failure reason in two or more consecutive rounds, it does not try the same fix path again. It returns `blocked_on_human_decision` with one Major finding that names the repetition and one question with two to four options, each written as an acceptance criterion to append to the Issue (`prompts/prompt_review.md` lines 63–123). The reviewer makes this call by reading the earlier round comments; the engine does not count repetitions itself.

What happens next depends on the question. If it is about accepting outside code, money, or overriding a decision the maintainer wrote down, the Issue waits at `ai-blocked` for a person. Otherwise, if the reviewer marked one option as recommended, the engine takes that option once by itself: it appends the criterion to the Issue, puts the delivery back in the queue, and posts a comment saying what it chose and that a person can reply with another option. Without a recommended option, it waits for a person.

The Claude Code team's rule asks the author to re-evaluate after three cycles. Orbi's rule is triggered by repetition rather than by a count, so a PR that keeps hitting different, real problems can use its five rounds, and a PR stuck on one problem stops after two.

## A four-round PR: the reviewer would not turn a red test green

The longest runs in the data are four rounds. One of them, PR #4166 in the private `orbi-cloud` repository (a status-page change, merged 2 December 2026), shows the rule that does the most work in our setup.

Round 1 ended with zero findings but CI failed. In round 2 the reviewer traced the failure to two tests that had nothing to do with the PR: one had an entitlement expiry hard-coded to 1 December 2026, so it started failing on 2 December; the other asserted a list of failure codes that the engine had just extended. Both failed on the base commit too. The reviewer reported them as two Major findings and refused to fix them in this PR. Its note said a separate ticket should fix the base, because changing unrelated code to make this PR's checks pass is out of scope.

That refusal is a written rule, added on 28 October 2026. In Orbi's review prompt, deleting, skipping or weakening an unrelated existing test, or editing unrelated code or CI configuration only to make the delivery's own checks pass, is a Blocker (`prompts/prompt_review.md` lines 213–220). A test that already fails on the base stays as it is; a separate path handles a red base. This is Orbi's version of the Pre-existing label: the PR is not blamed for old breakage, and it also is not allowed to quietly hide it. The PR merged once the base was fixed.

## Where the Claude Code team is ahead of Orbi

Several layers in the article have no counterpart in Orbi today:

- **No separate security review.** Security issues are one category of Blocker inside the same review (`prompts/prompt_review.md` line 319), not a second pass that can block on its own.
- **No multi-agent voting on findings.** Orbi runs one reviewer per round. The Claude Code team runs several bug-hunting agents in parallel and keeps a finding only when enough of them vote for it.
- **No human approval scaled by risk.** Orbi's own deliveries merge on its gates in my repositories, which require zero approvals, whatever the change touches. Two cases do stop for a person: a PR from an outside contributor is never merged automatically, even after a clean review (`src/orbi/review_merge.py`, Issue #842), and if a branch rule requires an approval, Orbi waits instead of approving itself, as I cover in [Should AI approve pull requests?](/blog/should-ai-approve-pull-requests/).
- **No incident set to grade the reviewer.** The Claude Code team scores its reviewer daily against PRs that caused incidents. I change Orbi's review prompt through ordinary Issues and have no such evaluation set yet.

## Make your own agent reviewer converge

If you run an AI reviewer on agent PRs, with Orbi or anything else, these rules carry over. Each one is in Orbi's review prompt today.

```text
Review the exact diff from <base-sha> to <head-sha>. Do not review a moving HEAD.
Only report findings this diff introduces or exposes. Each finding needs file:line,
a reproducible trigger, actual vs expected, and a minimal fix. No speculative findings.
Fix Blocker and Major findings yourself in this session, rerun the related tests,
push, then re-check the diff before you return a verdict.
Deleting, skipping or weakening an unrelated test to make checks pass is a Blocker.
Before reviewing, read the previous rounds. If the same failure appears in two
consecutive rounds, stop and ask a human one question instead of trying again.
End with one machine-readable verdict line that names the head SHA you reviewed.
```

Two settings matter as much as the wording. Cap the loop in code, not in the prompt (Orbi's cap is the constant `MAX_REVIEW_ROUNDS = 5`), and merge only when the verdict's head SHA still matches the PR's current head, so a stale verdict can never land a newer commit.

## Related

[Should AI approve pull requests?](/blog/should-ai-approve-pull-requests/) covers the merge gates Orbi checks instead of an approve click. [AI code review bottleneck?](/blog/ai-code-review-bottleneck/) measures where agent PRs wait after merge, and [what an autonomous coding agent does when it says no](/blog/what-autonomous-actually-means/) covers the `ai-blocked` stop from the user's side. [Orbi Cloud](/cloud/?ref=blog-review) runs this review loop on your GitHub repositories, and the [comparisons](/compare/) set Orbi next to other coding agents.
