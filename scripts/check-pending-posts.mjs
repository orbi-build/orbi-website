// Issue #1541: a promotion merges all of beta into main, so a blog post the
// maintainer has not approved yet would ship with a promotion made for
// something else. A post declares that state in its front matter with
// `review: pending`; removing the line on beta is the approval. This gate
// compares the promotion's PR head with main and fails while any blog file it
// would ship is still pending.
//
// Dependency-free on purpose: the `promotion-source` CI job runs no `npm ci`,
// so this script cannot import scripts/build-pages.mjs (which needs `marked`).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const base = process.env.PROMOTION_BASE_REF ?? "";
const MAIN_REF = "origin/main";
const BLOG_DIR = "content/blog";

if (base !== "main") {
  console.log(`pending-post check skipped: base ${base || "non-pull-request"} is not main`);
  process.exit(0);
}

// The blog front matter is the same one-line-per-field subset
// scripts/build-pages.mjs parses; only the review line matters here.
function reviewState(source) {
  const block = source.match(/^---\n([\s\S]*?)\n---\n/);
  if (!block) return "";
  for (const line of block[1].split("\n")) {
    const field = line.match(/^review:\s?(.*)$/);
    if (field) return field[1].trim();
  }
  return "";
}

// Every Markdown file this promotion adds or changes under content/blog, at
// the PR head. A deleted file ships nothing, so it is not in the diff.
let changed;
try {
  changed = execFileSync(
    "git",
    ["diff", "--name-only", "--diff-filter=ACMR", MAIN_REF, "HEAD", "--", BLOG_DIR],
    { encoding: "utf8" },
  )
    .split("\n")
    .map((line) => line.trim())
    .filter((file) => file.endsWith(".md"));
} catch (error) {
  console.error(`::error::cannot list the blog files this promotion changes against ${MAIN_REF}: ${error.message}`);
  process.exit(1);
}

const pending = [];
for (const file of changed) {
  let source;
  try {
    source = readFileSync(file, "utf8");
  } catch (error) {
    console.error(`::error::cannot read ${file} at the PR head: ${error.message}`);
    process.exit(1);
  }
  if (reviewState(source) === "pending") pending.push(file);
}

if (pending.length > 0) {
  console.error(
    `::error::晋升到 main 会发布尚未审核的博客（front matter 仍是 review: pending）：${pending.join("、")}。`
    + "在 beta 上删掉这些文件的 review: pending 行表示已审核，再晋升。",
  );
  process.exit(1);
}

console.log(`pending-post check passed: ${changed.length} changed blog file(s) under ${BLOG_DIR}, none review: pending`);
