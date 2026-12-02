import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const SCRIPT = join(ROOT, "scripts", "check-promotion-source.mjs");
const PENDING_SCRIPT = join(ROOT, "scripts", "check-pending-posts.mjs");

function runCheck({ base, head, headRepo, repository }) {
  const result = spawnSync(process.execPath, [SCRIPT], {
    cwd: ROOT,
    encoding: "utf8",
    env: {
      ...process.env,
      PROMOTION_BASE_REF: base,
      PROMOTION_HEAD_REF: head,
      PROMOTION_HEAD_REPO: headRepo,
      PROMOTION_REPOSITORY: repository,
    },
  });
  return `${result.stdout}${result.stderr}`;
}

describe("promotion-source check", () => {
  it.each([
    ["main beta same repository", { base: "main", head: "beta", headRepo: "orbi-build/orbi-website", repository: "orbi-build/orbi-website" }, 0],
    ["main non-beta same repository", { base: "main", head: "fix/foo", headRepo: "orbi-build/orbi-website", repository: "orbi-build/orbi-website" }, 1],
    ["main beta fork", { base: "main", head: "beta", headRepo: "someone/orbi-website", repository: "orbi-build/orbi-website" }, 1],
    ["non-main base", { base: "beta", head: "anything", headRepo: "someone/orbi-website", repository: "orbi-build/orbi-website" }, 0],
  ])("%s returns the expected status", (_, input, expectedStatus) => {
    const result = spawnSync(process.execPath, [SCRIPT], {
      cwd: ROOT,
      encoding: "utf8",
      env: {
        ...process.env,
        PROMOTION_BASE_REF: input.base,
        PROMOTION_HEAD_REF: input.head,
        PROMOTION_HEAD_REPO: input.headRepo,
        PROMOTION_REPOSITORY: input.repository,
      },
    });
    expect(result.status).toBe(expectedStatus);
    const output = `${result.stdout}${result.stderr}`;
    if (expectedStatus) {
      expect(output).toContain("::error::");
      expect(output).toContain(input.head);
    } else {
      expect(output).toContain("promotion-source passed");
    }
  });

  it("reports the repair for a rejected main promotion", () => {
    const output = runCheck({ base: "main", head: "fix/foo", headRepo: "orbi-build/orbi-website", repository: "orbi-build/orbi-website" });
    expect(output).toContain("::error::main 只接受来自本仓库 beta 分支的 PR（当前 head：orbi-build/orbi-website:fix/foo）。先把改动合进 beta，再开 beta → main。");
  });
});

describe("CI promotion-source job", () => {
  it("runs the script without a job-level if", () => {
    const workflow = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
    const job = workflow.match(/  promotion-source:\n([\s\S]*?)(?=\n  \w[^\n]*:\n|$)/)?.[1];
    expect(job).toBeTruthy();
    expect(job).not.toMatch(/^    if:/m);
    expect(job).toContain("scripts/check-promotion-source.mjs");
  });

  it("gates the pending-post step on a main base with a step-level if", () => {
    const workflow = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
    const job = workflow.match(/  promotion-source:\n([\s\S]*?)(?=\n  \w[^\n]*:\n|$)/)?.[1] ?? "";
    const step = job.split(/^ {6}- name: /m).find((part) => part.includes("check-pending-posts.mjs")) ?? "";
    expect(step).toContain("check-pending-posts.mjs");
    // The base check is the step's own condition; a job-level if would skip
    // the promotion-source job for every PR into beta (tests above pin that).
    expect(step).toMatch(/^ {8}if: github\.base_ref == 'main'$/m);
    // The job's checkout is shallow, so main has to be fetched before the diff.
    expect(step).toContain("git fetch");
    expect(step).toContain("origin main");
  });
});

// Issue #1541: a promotion merges all of beta into main, so a blog post the
// maintainer has not looked at yet would ship with a promotion made for
// something else. These tests drive the real gate against a real git
// repository: a temporary repo whose origin/main is the promotion's base and
// whose HEAD is the PR head.
describe("promotion pending-post gate (Issue #1541)", () => {
  const post = (lang, extraLines = []) => [
    "---",
    "title: T",
    "date: 2026-11-30",
    "summary: s",
    "lang: " + lang,
    "author: Orbi",
    "image: /img/blog-t.png",
  ].concat(extraLines, [
    "---",
    "",
    "Body paragraph.",
    "",
  ]).join("\n");

  function writeFiles(dir, files) {
    for (const [name, content] of Object.entries(files)) {
      const target = join(dir, name);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
  }

  // baseFiles land on the promotion's base (origin/main); headFiles are the
  // committed PR head. A null head file deletes a base file.
  function pendingPromotionRepo({ baseFiles, headFiles }) {
    const dir = mkdtempSync(join(tmpdir(), "orbi-pending-posts-"));
    const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
    git("init", "-q", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    git("config", "commit.gpgsign", "false");
    writeFiles(dir, baseFiles);
    git("add", "-A");
    git("commit", "-qm", "base");
    const baseSha = git("rev-parse", "HEAD").trim();
    git("checkout", "-q", "-b", "promotion");
    for (const [name, content] of Object.entries(headFiles)) {
      if (content === null) rmSync(join(dir, name), { force: true });
    }
    writeFiles(dir, Object.fromEntries(Object.entries(headFiles).filter(([, content]) => content !== null)));
    git("add", "-A");
    git("commit", "-qm", "promotion");
    // What the CI step's `git fetch origin main:refs/remotes/origin/main` writes.
    git("update-ref", "refs/remotes/origin/main", baseSha);
    return dir;
  }

  function runPendingCheck(dir, baseRef) {
    const result = spawnSync(process.execPath, [PENDING_SCRIPT], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, PROMOTION_BASE_REF: baseRef },
    });
    return { status: result.status, output: result.stdout + result.stderr };
  }

  function withRepo(options, run) {
    const dir = pendingPromotionRepo(options);
    try {
      return run(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  const approvedPost = post("en");

  it("fails naming both language files when the promotion changes a pending post", () => {
    withRepo({
      baseFiles: { "content/blog/already-approved.md": approvedPost },
      headFiles: {
        "content/blog/still-reviewing.md": post("en", ["review: pending"]),
        "content/blog/zh/still-reviewing.md": post("zh", ["review: pending"]),
      },
    }, (dir) => {
      const { status, output } = runPendingCheck(dir, "main");
      expect(status).toBe(1);
      expect(output).toContain("::error::");
      expect(output).toContain("content/blog/still-reviewing.md");
      expect(output).toContain("content/blog/zh/still-reviewing.md");
      expect(output).not.toContain("content/blog/already-approved.md");
    });
  });

  it("passes the same change when the review line is removed", () => {
    withRepo({
      baseFiles: { "content/blog/already-approved.md": approvedPost },
      headFiles: {
        "content/blog/still-reviewing.md": post("en"),
        "content/blog/zh/still-reviewing.md": post("zh"),
      },
    }, (dir) => {
      const { status, output } = runPendingCheck(dir, "main");
      expect(status).toBe(0);
      expect(output).toContain("pending-post check passed");
    });
  });

  it("passes when the pending post is on beta but the promotion does not change it", () => {
    withRepo({
      baseFiles: {
        "content/blog/waiting.md": post("en", ["review: pending"]),
        "content/blog/zh/waiting.md": post("zh", ["review: pending"]),
        "content/blog/unrelated.md": approvedPost,
      },
      headFiles: { "content/blog/unrelated.md": approvedPost.replace("Body paragraph.", "Updated body.") },
    }, (dir) => {
      const { status, output } = runPendingCheck(dir, "main");
      expect(status).toBe(0);
      expect(output).toContain("pending-post check passed");
      expect(output).not.toContain("waiting.md");
    });
  });

  it("passes when the promotion deletes a pending post instead of shipping it", () => {
    withRepo({
      baseFiles: { "content/blog/waiting.md": post("en", ["review: pending"]) },
      headFiles: { "content/blog/waiting.md": null },
    }, (dir) => {
      const { status, output } = runPendingCheck(dir, "main");
      expect(status).toBe(0);
      expect(output).toContain("pending-post check passed");
    });
  });

  it.each([["a PR into beta", "beta"], ["a push to beta (no base ref)", ""]])(
    "skips the gate on %s",
    (_, baseRef) => {
      withRepo({
        baseFiles: { "content/blog/already-approved.md": approvedPost },
        headFiles: { "content/blog/still-reviewing.md": post("en", ["review: pending"]) },
      }, (dir) => {
        const { status, output } = runPendingCheck(dir, baseRef);
        expect(status).toBe(0);
        expect(output).toContain("skipped");
      });
    },
  );
});
