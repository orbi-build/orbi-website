// Issue #1657: every blog post and every Markdown guide (EN and ZH) has a
// Markdown original at <page>/index.md, its HTML page advertises it with
// rel="alternate" type="text/markdown", and llms.txt explains the pattern.
// These tests run the real build and the real Worker, never a re-implementation.

import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildPages, collectGuides, collectPosts, renderMarkdownSource } from "../scripts/build-pages.mjs";
import { handleFetch } from "../src/worker.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

let builtDir;
let posts;
let guides;

const markdownOutput = (page) => page.output.replace(/index\.html$/, "index.md");
const sourceBody = (source) => source.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
const firstParagraph = (source) => sourceBody(source).split(/\n\s*\n/)[0].trim();
const readSource = (dir, page) => readFile(join(ROOT, dir, page.source), "utf8");

beforeAll(async () => {
  builtDir = await mkdtemp(join(tmpdir(), "orbi-markdown-"));
  // The real build entry point; a slow sandbox disk is not a test failure.
  await buildPages(builtDir);
  posts = await collectPosts();
  guides = await collectGuides();
}, 120_000);

afterAll(async () => {
  if (builtDir) await rm(builtDir, { recursive: true, force: true });
});

describe("Markdown originals (Issue #1657)", () => {
  for (const kind of ["blog post", "guide"]) {
    it(`writes <page>/index.md for every ${kind}, title, date and body first paragraph intact`, async () => {
      const entries = kind === "blog post" ? posts : guides;
      expect(entries.length).toBeGreaterThan(0);
      for (const entry of entries) {
        const built = await readFile(join(builtDir, markdownOutput(entry)), "utf8");
        const source = await readSource(kind === "blog post" ? "content/blog" : "content/guides", entry);
        expect(built, `${markdownOutput(entry)}: front matter title`).toContain(`title: ${JSON.stringify(entry.title)}`);
        const date = kind === "blog post" ? entry.date : entry.published;
        expect(built, `${markdownOutput(entry)}: front matter date`).toMatch(new RegExp(`^date: ${date}$`, "m"));
        expect(built, `${markdownOutput(entry)}: body first paragraph`).toContain(firstParagraph(source));
        // Build-only front matter never ships: no summary/lang/mirror/author/image
        // fields, no build markers.
        for (const field of ["summary:", "lang:", "mirror:", "author:", "image:", "series:"]) {
          expect(built, `${markdownOutput(entry)}: build-only field ${field}`).not.toMatch(new RegExp(`^${field}`, "m"));
        }
        expect(built, `${markdownOutput(entry)}: build marker`).not.toMatch(/<!--@[a-z-]+/);
      }
    });
  }

  it("advertises the Markdown original from the HTML head with rel=alternate type=text/markdown", async () => {
    for (const entry of [...posts, ...guides]) {
      const html = await readFile(join(builtDir, entry.output), "utf8");
      const href = `https://orbi.build${entry.href}index.md`;
      expect(html, `${entry.output}: markdown alternate`).toContain(`<link rel="alternate" type="text/markdown" href="${href}">`);
    }
  });

  it("serves an existing index.md as text/markdown and a missing one as 404", async () => {
    const body = await readFile(join(builtDir, markdownOutput(posts[0])), "utf8");
    const served = await handleFetch(
      new Request(`https://orbi.build${posts[0].href}index.md`),
      { ASSETS: { fetch: async () => new Response(body, { headers: { "Content-Type": "text/plain" } }) } },
    );
    expect(served.status).toBe(200);
    expect(served.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
    // The file's own Markdown comes back (its build placeholders filled, as
    // in the test above): front matter first, then the article title.
    const text = await served.text();
    expect(text.startsWith("---\n")).toBe(true);
    expect(text).toContain(`title: ${JSON.stringify(posts[0].title)}`);

    const missing = await handleFetch(
      new Request(`https://orbi.build${posts[0].href}missing.md`),
      { ASSETS: { fetch: async () => new Response("<h1>Not found</h1>", { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } }) } },
    );
    expect(missing.status).toBe(404);
  });

  it("serves the Markdown original with the same filled values as its page", async () => {
    // The committed pages carry build-time placeholders — the Cloud prices, the
    // token quotas, the free-trial sentence — that the Worker fills in when it
    // serves them (assetResponse in src/worker.js). A Markdown original is
    // served by the same code path, so it must arrive filled too: a reader of
    // /blog/cursor-alternatives/index.md would otherwise get
    // "US$`__SOLO_MONTHLY_USD__`/month" instead of the price.
    // A placeholder reaches the reader in either form: plain (\_\_SOLO\_MONTHLY\_USD\_\_)
    // or with every underscore escaped, so the check unescapes first.
    const placeholder = /__[A-Z][A-Z0-9_]*__/;
    for (const entry of [...posts, ...guides]) {
      const markdown = await readFile(join(builtDir, entry.markdownOutput), "utf8");
      const served = await handleFetch(
        new Request(`https://orbi.build${entry.href}index.md`),
        { ASSETS: { fetch: async () => new Response(markdown, { headers: { "Content-Type": "application/octet-stream" } }) } },
      );
      expect(served.status, entry.markdownOutput).toBe(200);
      const text = await served.text();
      expect(text.replaceAll("\\_", "_").match(placeholder)?.[0], `${entry.markdownOutput}: unfilled build placeholder`).toBeUndefined();
    }
  });

  it("explains the index.md pattern in llms.txt", async () => {
    const llms = await readFile(join(builtDir, "llms.txt"), "utf8");
    expect(llms).toContain("index.md");
    expect(llms).toMatch(/index\.md[\s\S]*type="?text\/markdown|type="?text\/markdown[\s\S]*index\.md/);
  });
});

describe("renderMarkdownSource (Issue #1657)", () => {
  it("keeps title, date, updated and the authored body, dropping build-only fields", () => {
    const markdown = renderMarkdownSource({
      title: "Aider vs OpenCode: context, commits and checks",
      date: "2026-11-04",
      updated: "2026-11-06",
      body: "First paragraph.\n\nSecond paragraph.",
    });
    expect(markdown).toBe(
      '---\ntitle: "Aider vs OpenCode: context, commits and checks"\ndate: 2026-11-04\nupdated: 2026-11-06\n---\n\nFirst paragraph.\n\nSecond paragraph.\n',
    );
  });

  it("un-escapes a build placeholder the body had to escape so the page renders it literally", () => {
    // watch-the-six-steps.md writes the free-trial token escaped (backslash
    // before each underscore): unescaped, marked would turn it into <strong>
    // and the Worker's token replacement would never find it. The Markdown
    // original is not rendered, so it goes back to the plain token that the
    // serving code fills in.
    const markdown = renderMarkdownSource({
      title: "Seven steps",
      date: "2026-09-21",
      body: "The \\_\\_FREE\\_TRIAL\\_\\_ starts when you sign up.\n\nSolo at US$`__SOLO_MONTHLY_USD__` a month.",
    });
    expect(markdown).toContain("The __FREE_TRIAL__ starts when you sign up.");
    expect(markdown).toContain("Solo at US$`__SOLO_MONTHLY_USD__` a month.");
  });
});
