// Issue #1554: a new guide for people searching "claude code github actions".
// It has to say what Anthropic's Claude Code GitHub Actions does, where it
// stops, and how Orbi takes the same ticket to a merge and a release — and
// every claim about the action has to carry an official source and the date we
// checked it. The guide is a Markdown guide pair under content/guides, so this
// suite reads the shipped bytes in public/ (what the Worker deploys) and drives
// the real collector, never a re-implementation of the pipeline.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { collectGuides } from "../scripts/build-pages.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PUBLIC = join(ROOT, "public");
const GUIDES_DIR = join(ROOT, "content", "guides");
const SLUG = "claude-code-github-actions";
const CHECK_DATE = "2026-12-02";

const PAGES = [
  { lang: "en", output: "guides/" + SLUG + "/index.html", source: SLUG + ".md", href: "/guides/" + SLUG + "/", mirror: "/zh/guides/" + SLUG + "/" },
  { lang: "zh", output: "zh/guides/" + SLUG + "/index.html", source: "zh/" + SLUG + ".md", href: "/zh/guides/" + SLUG + "/", mirror: "/guides/" + SLUG + "/" },
];

// The hosts Issue #1554 accepts as a source for a Claude Code GitHub Actions
// fact: Anthropic's docs sites and the action's own repository.
const OFFICIAL_HREF = /href="https:\/\/(?:code\.claude\.com|docs\.anthropic\.com|anthropic\.com|github\.com\/anthropics)\//;
const VERIFIED = { en: new RegExp("verified " + CHECK_DATE, "i"), zh: new RegExp("核对日期：" + CHECK_DATE) };

// One section per fact the guide states about the action, in both languages.
const FACT_SECTIONS = {
  en: [
    "What Claude Code GitHub Actions is",
    "Install the action",
    "What triggers a run",
    "Permissions it needs",
    "Where it stops",
  ],
  zh: ["Claude Code GitHub Actions 是什么", "安装这个 action", "什么会触发一次运行", "需要哪些权限", "它停在哪一步"],
};
const SOURCES_HEADING = { en: "Sources and verification dates", zh: "来源与核对日期" };
const INSTALL_HEADING = { en: "Install the action", zh: "安装这个 action" };

const shipped = (output) => readFile(join(PUBLIC, output), "utf8");
const source = (page) => readFile(join(GUIDES_DIR, page.source), "utf8");
const frontMatter = (markdown, field) => markdown.match(new RegExp("^" + field + ":\\s?(.+)$", "m"))?.[1].trim();
const guidesData = JSON.parse(await readFile(join(ROOT, "site", "data", "guides.json"), "utf8"));

function sections(html) {
  const starts = [...html.matchAll(/<h2\b[^>]*>/g)].map((match) => match.index);
  return starts.map((start, index) => ({
    heading: html.slice(start, html.indexOf("</h2>", start)).replace(/<[^>]+>/g, "").trim(),
    body: html.slice(start, index + 1 < starts.length ? starts[index + 1] : html.length),
  }));
}

const section = (html, heading) => sections(html).find((entry) => entry.heading === heading);

describe("Claude Code GitHub Actions guide (Issue #1554)", () => {
  it("collects the pair through the real guide collector with mutual mirrors", async () => {
    const collected = (await collectGuides()).filter((guide) => guide.slug === SLUG);
    expect(collected.map((guide) => guide.lang).sort(), "the guide pair is collected").toEqual(["en", "zh"]);
    for (const guide of collected) {
      const other = collected.find((candidate) => candidate.lang !== guide.lang);
      expect(guide.mirror, guide.source + ": mirror names the other language").toBe(other.slug);
      expect(guide.mirrorOutput, guide.source + ": mirror output").toBe(other.output);
    }
  });

  it("ships both pages with Claude Code and GitHub Actions in the title and description", async () => {
    for (const page of PAGES) {
      const html = await shipped(page.output);
      const markdown = await source(page);
      const title = frontMatter(markdown, "title");
      const summary = frontMatter(markdown, "summary");
      const pageTitle = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
      const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? "";
      for (const [label, value] of [["title", pageTitle], ["description", description]]) {
        expect(value, page.output + ": " + label + " must name Claude Code").toContain("Claude Code");
        expect(value, page.output + ": " + label + " must name GitHub Actions").toContain("GitHub Actions");
      }
      expect(pageTitle, page.output + ": <title> comes from the front matter").toBe(title);
      expect(description, page.output + ": description comes from the summary").toBe(summary);
      expect(html, page.output + ": canonical").toContain('<link rel="canonical" href="https://orbi.build' + page.href + '">');
      expect(html, page.output + ": EN hreflang").toContain('hreflang="en" href="https://orbi.build' + (page.lang === "en" ? page.href : page.mirror) + '"');
      expect(html, page.output + ": ZH hreflang").toContain('hreflang="zh-CN" href="https://orbi.build' + (page.lang === "zh" ? page.href : page.mirror) + '"');
      expect(html.match(/<h1\b/gi) ?? [], page.output + ": one h1").toHaveLength(1);
      expect(html, page.output + ": h1 is the title").toContain('<h1 id="guide-title">' + title + "</h1>");
    }
  });

  it("lists the guide on both guide indexes, in the sitemap and in llms.txt", async () => {
    const entry = guidesData.guides.find((guide) => guide.slug === SLUG);
    expect(entry, "site/data/guides.json needs an entry for the new guide").toBeTruthy();
    for (const lang of ["en", "zh"]) {
      expect(entry[lang].title, "guides.json " + lang + " title").toContain("Claude Code");
      expect(entry[lang].title, "guides.json " + lang + " title").toContain("GitHub Actions");
      expect(entry[lang].summary, "guides.json " + lang + " summary").toContain("Claude Code");
      expect(entry[lang].summary, "guides.json " + lang + " summary").toContain("GitHub Actions");
      // The index entry and the page must say the same thing: the copy lives in
      // the guide's front matter and is repeated in guides.json for the list.
      const page = PAGES.find((candidate) => candidate.lang === lang);
      const markdown = await source(page);
      expect(entry[lang].title, "guides.json " + lang + " title matches the page").toBe(frontMatter(markdown, "title"));
      expect(entry[lang].summary, "guides.json " + lang + " summary matches the page").toBe(frontMatter(markdown, "summary"));
    }

    for (const prefix of ["", "zh/"]) {
      const html = await shipped(prefix + "guides/index.html");
      expect(html, prefix + "guides/: links the new guide").toContain('href="/' + prefix + "guides/" + SLUG + '/"');
      expect((html.match(/<article class="guide-index-entry">/g) ?? []).length, prefix + "guides/: one entry per guide").toBe(guidesData.guides.length);
    }

    const sitemap = await readFile(join(PUBLIC, "sitemap.xml"), "utf8");
    const llms = await readFile(join(PUBLIC, "llms.txt"), "utf8");
    for (const page of PAGES) {
      const url = "https://orbi.build" + page.href;
      expect(sitemap, "sitemap lists " + url).toContain("<loc>" + url + "</loc>");
      expect(llms, "llms.txt lists " + url).toContain(url);
      expect(llms, "llms.txt carries the " + page.lang + " summary").toContain(entry[page.lang].summary);
    }
  });

  it("cites each Claude Code GitHub Actions fact to an official source with a check date", async () => {
    for (const page of PAGES) {
      const html = await shipped(page.output);
      for (const heading of FACT_SECTIONS[page.lang]) {
        const found = section(html, heading);
        expect(found, page.output + ': missing the "' + heading + '" section').toBeTruthy();
        expect(found.body, page.output + ": " + heading + " cites an official source").toMatch(OFFICIAL_HREF);
        expect(found.body, page.output + ": " + heading + " states the check date").toMatch(VERIFIED[page.lang]);
      }
    }
  });

  it("ships a workflow a reader can paste, credential input included", async () => {
    // The action refuses to start without a credential input, so the block
    // printed as the file's contents has to carry it. See the action's own
    // base-action/src/validate-env.ts.
    for (const page of PAGES) {
      const html = await shipped(page.output);
      const install = section(html, INSTALL_HEADING[page.lang]);
      expect(install, page.output + ": install section").toBeTruthy();
      expect(install.body, page.output + ": the workflow is a YAML code block").toContain('class="language-yaml"');
      expect(install.body, page.output + ": the workflow passes the API-key secret to the action").toContain("anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}");
      expect(install.body, page.output + ": the workflow answers @claude on the events the guide lists").toContain("types: [submitted]");
      expect(install.body, page.output + ": the workflow answers @claude on new issues").toContain("types: [opened, assigned]");
    }
  });

  it("lists its sources with a link and a date on every entry", async () => {
    for (const page of PAGES) {
      const html = await shipped(page.output);
      const found = section(html, SOURCES_HEADING[page.lang]);
      expect(found, page.output + ": Sources section").toBeTruthy();
      const items = found.body.match(/<li>[\s\S]*?<\/li>/g) ?? [];
      expect(items.length, page.output + ": source count").toBeGreaterThanOrEqual(5);
      const official = items.filter((item) => OFFICIAL_HREF.test(item));
      expect(official.length, page.output + ": at least five sources are Anthropic's own").toBeGreaterThanOrEqual(5);
      for (const item of items) {
        expect(item, page.output + ": every source links a page").toMatch(/href="https:\/\//);
        expect(item, page.output + ": every source carries the check date").toMatch(VERIFIED[page.lang]);
      }
    }
  });

  it("keeps Orbi's side on engine-documented facts and its Pi boundary", async () => {
    const boundary = {
      en: "it does not run your existing Claude Code session",
      zh: "不会把你现有的 Claude Code 会话接过来当执行引擎",
    };
    const plugin = {
      en: "claude --plugin-dir ~/orbi-plugin-src/integrations/claude-plugin",
      zh: "claude --plugin-dir ~/orbi-plugin-src/integrations/claude-plugin",
    };
    for (const page of PAGES) {
      const html = await shipped(page.output);
      expect(html, page.output + ": Pi boundary sentence").toContain(boundary[page.lang]);
      expect(html, page.output + ": the Orbi plugin install command").toContain(plugin[page.lang]);
      expect(html, page.output + ": links the plugin docs").toContain('href="https://docs.orbi.build/ecosystem"');
      expect(html, page.output + ": links the OpenRouter provider template").toContain("https://github.com/orbi-build/orbi/blob/main/templates/pi-providers/openrouter.json");
      expect(html, page.output + ": links the Orbi workflow docs").toContain('href="https://docs.orbi.build/workflow"');
    }
  });

  it("keeps dateModified equal to the newest date the page visibly states", async () => {
    for (const page of PAGES) {
      const html = await shipped(page.output);
      const article = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
        .map((match) => JSON.parse(match[1]))
        .find((entry) => entry["@type"] === "Article");
      expect(article, page.output + ": Article").toBeTruthy();
      const visible = [...html
        .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "")
        .replace(/<p class="post-byline">[\s\S]*?<\/p>/g, "")
        .matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)].map((match) => match[0]);
      expect(visible, page.output + ": the page states no date outside its JSON-LD").toContain(article.dateModified);
      expect(visible.slice().sort().at(-1), page.output + ": newest visible date is dateModified").toBe(article.dateModified);
    }
  });
});
