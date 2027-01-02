// Issue #106 gates: the shipped pages stay in lockstep with their sources,
// and the two language trees cannot silently drift apart again.
//
// These tests read the shipped bytes in public/ — the same files the Worker
// deploys — not a fixture, so any hand edit to public/ that skips
// `npm run build` fails here (the old failure mode this issue closes).

import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildPages, collectGuides, collectPosts, insertInlinePostCta, loadPages, pathToHref, postFromSource, renderLlms, validateRenderedPostBody, wrapRenderedTables } from "../scripts/build-pages.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// Issue #1465: the dated comparison, benchmark and guide pages name the same
// Person the posts do — the author page of their own language plus both
// profiles, taken from the one author record.
const AUTHOR_RECORD = JSON.parse(await readFile(join(ROOT, "site", "data", "authors.json"), "utf8"));
let builtDir;
let pages;
let posts; // the posts collectPosts() derives from content/blog/**
let guides; // the guides collectGuides() derives from content/guides/**
let shipped; // output path -> bytes of public/<path>
let generatedSitemap;
let shippedSitemap;
let shippedFeed; // public/blog/feed.xml, the build-generated RSS 2.0 file
let generatedLlms; // build-generated llms.txt (Issue #215)
let shippedLlms; // public/llms.txt
let generatedLlmsFull; // build-generated llms-full.txt (Issue #438)
let shippedLlmsFull; // public/llms-full.txt
let styles;
let matrixCsv;
let pricing;

beforeAll(async () => {
  // A real build through the real entry point, never a re-implementation.
  builtDir = await mkdtemp(join(tmpdir(), "orbi-pages-"));
  execFileSync("node", [join(ROOT, "scripts", "build-pages.mjs"), "--out", builtDir], {
    timeout: 60_000,
  });
  // The not-found pages have no URL of their own (static assets serve them
  // for any missing path), so the per-URL checks here — canonical, hreflang,
  // description, shared nav — do not apply; tests/not-found-page.test.js
  // covers what a visitor reads on them.
  pages = (await loadPages()).filter((page) => page.output !== "404.html" && page.output !== "zh/404.html");
  posts = await collectPosts();
  guides = await collectGuides();
  shipped = new Map();
  for (const page of pages) {
    shipped.set(page.output, await readFile(join(ROOT, "public", page.output), "utf8"));
  }
  // Posts are rendered from content/blog and guides from content/guides, not
  // from a page source, so they join the shipped map here.
  for (const post of posts) {
    shipped.set(post.output, await readFile(join(ROOT, "public", post.output), "utf8"));
  }
  for (const guide of guides) {
    shipped.set(guide.output, await readFile(join(ROOT, "public", guide.output), "utf8"));
  }
  generatedSitemap = await readFile(join(builtDir, "sitemap.xml"), "utf8");
  shippedSitemap = await readFile(join(ROOT, "public", "sitemap.xml"), "utf8");
  shippedFeed = await readFile(join(ROOT, "public", "blog", "feed.xml"), "utf8");
  generatedLlms = await readFile(join(builtDir, "llms.txt"), "utf8");
  shippedLlms = await readFile(join(ROOT, "public", "llms.txt"), "utf8");
  generatedLlmsFull = await readFile(join(builtDir, "llms-full.txt"), "utf8");
  shippedLlmsFull = await readFile(join(ROOT, "public", "llms-full.txt"), "utf8");
  styles = await readFile(join(ROOT, "public", "styles.css"), "utf8");
  matrixCsv = await readFile(join(ROOT, "public", "compare", "matrix.csv"), "utf8");
  pricing = JSON.parse(await readFile(join(ROOT, "src", "pricing.json"), "utf8"));
});

afterAll(async () => {
  if (builtDir) await rm(builtDir, { recursive: true, force: true });
});

const region = (html, startMarker, endMarker) => {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker, start);
  if (start < 0 || end < 0) return "";
  return html.slice(start, end + endMarker.length);
};

const navRegion = (html) => region(html, "<nav id=", "</nav>");
const footerRegion = (html) => region(html, '<footer class="site-footer shell">', "</footer>");
// The opening tag of the anchor with this href. Crawlability assertions scope
// to the link itself: the shared footer carries other rel="nofollow" links, so
// "the footer contains no nofollow" says nothing about one specific backlink.
const footerAnchorTag = (html, href) => {
  for (const match of html.matchAll(/<a\b[^>]*>/g)) {
    if (match[0].includes(`href="${href}"`)) return match[0];
  }
  return "";
};
const mainRegion = (html) => region(html, '<main id="main-content">', "</main>");
const countMatches = (html, re) => [...html.matchAll(re)].length;

// Issue #982: a Related link is classified by the page it points at, not by its
// href string, so `/cloud/?ref=blog-yolo` is the same Cloud page as `/cloud/`
// (the content flow keeps the attribution ref on landing-page links). Only a
// root-relative href or an absolute URL on this site resolves; an external
// origin, a non-root-relative href and an unparsable one return null.
const SITE_ORIGIN = "https://orbi.build";
const internalPath = (href) => {
  if (!href.startsWith("/") && !href.startsWith("https://")) return null;
  try {
    const url = new URL(href, SITE_ORIGIN);
    return url.origin === SITE_ORIGIN ? url.pathname : null;
  } catch {
    return null;
  }
};

// Issue #438's Related contract: the destination paths of the contextual links
// — a `/compare/…` entry or the `/cloud/` page of the post's own language.
const contextualPaths = (links, prefix) => links
  .map((href) => internalPath(href))
  .filter((path) => path !== null && (path.startsWith(`${prefix}/compare/`) || path === `${prefix}/cloud/`));

const proofBar = (html) => region(html, '<div class="hero-proof-bar shell">', '<section class="stats');

describe("inner-page h1 line height (Issue #791)", () => {
  it("keeps wrapped shared h1 titles compact without changing the homepage hero", () => {
    expect(styles).toMatch(/h1\s*\{[^}]*line-height:\s*1\.08;/);
    expect(styles).toMatch(/\.hero\.homepage-hero h1\s*\{[^}]*line-height:\s*1\.02;/);
  });
});

describe("top navigation Docs destination (Issue #762)", () => {
  const expected = {
    en: "https://cloud-docs.orbi.build/?ref=nav",
    zh: "https://cloud-docs.orbi.build/zh/?ref=nav",
  };
  const selfHosted = {
    en: "https://docs.orbi.build",
    zh: "https://docs.orbi.build/zh",
  };

  it("uses the Cloud Docs URL for the Docs link on every generated page", () => {
    for (const [output, html] of shipped) {
      const lang = output.startsWith("zh/") || output.includes("/zh/") ? "zh" : "en";
      const docs = navRegion(html).match(/<a href="([^"]+)">(?:Docs|文档)<\/a>/g) ?? [];
      expect(docs, `${output}: exactly one Docs nav link`).toHaveLength(1);
      expect(docs[0], `${output}: Cloud Docs nav link`).toBe(`<a href="${expected[lang]}">${lang === "zh" ? "文档" : "Docs"}</a>`);
    }
  });

  it("keeps self-hosted Docs in the footer", () => {
    for (const [output, html] of shipped) {
      const lang = output.startsWith("zh/") || output.includes("/zh/") ? "zh" : "en";
      expect(footerRegion(html), `${output}: self-hosted Docs footer link`).toContain(`href="${selfHosted[lang]}"`);
    }
  });

  it("keeps both homepage self-hosted CTAs on self-hosted Docs", () => {
    expect(shipped.get("index.html")).toContain('<a class="button button-outline" data-cta="midway-install" href="https://docs.orbi.build">');
    expect(shipped.get("zh/index.html")).toContain('<a class="button button-outline" data-cta="midway-install" href="https://docs.orbi.build/zh">');
    expect(shipped.get("index.html")).toContain('data-cta="closing-selfhost" href="https://docs.orbi.build"');
    expect(shipped.get("zh/index.html")).toContain('data-cta="closing-selfhost" href="https://docs.orbi.build/zh"');
  });
});

describe("homepage section order (Issue #712)", () => {
  for (const output of ["index.html", "zh/index.html"]) {
    it(`${output} keeps the buyer journey sections adjacent and ordered`, () => {
      const html = mainRegion(shipped.get(output));
      const sectionClasses = [...html.matchAll(/<section class="([^"]+)"/g)]
        .map((match) => match[1].split(" ")[0]);
      expect(sectionClasses).toEqual([
        "hero",
        "system-section",
        "proof",
        "stats",
        "social-proof",
        "avatar-wall",
        "pricing-summary",
        "faq",
        "closing",
      ]);
      for (const removed of ["runtime-proof", "thesis", "ownership", "run-orbi", "direction"]) {
        expect(html, `${output}: ${removed} remains`).not.toContain(`class="${removed}`);
      }
    });
  }
});

describe("homepage hero proof bar (Issue #710)", () => {
  const expected = {
    "index.html": [
      '<strong data-repo="orbi" data-stat="prs" data-floor="600">0</strong><span>PRs merged by Orbi on its own repo</span>',
      '<strong data-repo="orbi" data-stat="releases" data-floor="80">0</strong><span>releases shipped</span>',
      '<strong>Open source</strong><span>AGPL-3.0, self-host free</span>',
      '<strong>93%</strong><span>of 2,237 merged deliveries passed review in one round · <a href="/data/">see the data</a></span>',
    ],
    "zh/index.html": [
      '<strong data-repo="orbi" data-stat="prs" data-floor="600">0</strong><span>Orbi 在自己仓库合并的 PR</span>',
      '<strong data-repo="orbi" data-stat="releases" data-floor="80">0</strong><span>个版本已发布</span>',
      '<strong>开源</strong><span>AGPL-3.0，自托管免费</span>',
      '<strong>93%</strong><span>2,237 次已合并交付里一轮评审就通过 · <a href="/zh/data/">看数据</a></span>',
    ],
  };

  for (const [output, items] of Object.entries(expected)) {
    it(`${output} keeps live counters and copy in the requested order`, () => {
      const html = shipped.get(output);
      expect(html, `${output}: proof bar follows hero`).toMatch(/<section class="hero [^"]*shell"[\s\S]*?<\/section>\s*<div class="hero-proof-bar shell">/);
      const bar = proofBar(html);
      expect(bar, `${output}: proof bar`).not.toBe("");
      expect(bar.match(/<div class="hero-proof-item">[\s\S]*?<\/div>/g), output).toEqual(items.map((item) => `<div class="hero-proof-item">${item}</div>`));
    });
  }
});

// Issue #1710: the delivery-reliability figure is static in the raw HTML so a
// crawler that never runs demo.js still sees it, and it links to /data/.
describe("homepage static delivery reliability proof (Issue #1710)", () => {
  const expected = {
    "index.html": {
      copy: '<strong>93%</strong><span>of 2,237 merged deliveries passed review in one round · <a href="/data/">see the data</a></span>',
      href: 'href="/data/"',
    },
    "zh/index.html": {
      copy: '<strong>93%</strong><span>2,237 次已合并交付里一轮评审就通过 · <a href="/zh/data/">看数据</a></span>',
      href: 'href="/zh/data/"',
    },
  };

  for (const [output, info] of Object.entries(expected)) {
    it(`${output} ships the 93% reliability item and data link without JS`, () => {
      const html = shipped.get(output);
      const bar = proofBar(html);
      expect(bar, `${output}: proof bar`).not.toBe("");
      expect(bar, output).toContain(info.copy);
      expect(bar, output).toContain(info.href);
      expect(bar.match(/<div class="hero-proof-item">/g), `${output}: proof item count`).toHaveLength(4);
    });
  }
});

const GUIDE_SLUGS = [
  "issue-to-release",
  "ci-gates",
  "auto-merge-ai-prs",
  "autonomous-coding-agent",
  "self-hosted-coding-agent",
  "codex-github-issues",
  "pi-coding-agent",
  "claude-code-github-actions",
];
const MOVED_GUIDE_SLUGS = [
  "issue-to-release",
  "autonomous-coding-agent",
  "self-hosted-coding-agent",
  "codex-github-issues",
];
const COMPARISON_SLUGS = [
  "claude-code",
  "codex",
  "cursor",
  "devin",
  "github-copilot-coding-agent",
  "hermes-agent",
  "jules",
  "keelen",
  "managed-agents",
  "openclaw",
  "openhands",
  "orca",
];

const jsonLdObjects = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  .map((match) => JSON.parse(match[1]));

const articleOf = (html) => jsonLdObjects(html).find((entry) => entry["@type"] === "Article");

const jsonLdNodes = (value) => {
  if (Array.isArray(value)) return value.flatMap(jsonLdNodes);
  if (!value || typeof value !== "object") return [];
  return [value, ...Object.values(value).flatMap(jsonLdNodes)];
};

describe("SoftwareApplication structured data (Issue #683)", () => {
  it("requires offers.price on every emitted SoftwareApplication node", () => {
    for (const [output, html] of shipped) {
      for (const object of jsonLdObjects(html)) {
        for (const node of jsonLdNodes(object).filter((entry) => {
          const types = Array.isArray(entry["@type"]) ? entry["@type"] : [entry["@type"]];
          return types.includes("SoftwareApplication");
        })) {
          expect(node.offers?.price, `${output}: SoftwareApplication offers.price`).toBeDefined();
        }
      }
    }
  });
});

describe("guide collection, breadcrumbs and related content (Issue #625)", () => {
  it("publishes both guide indexes with all eight built guide targets and SEO-length metadata", () => {
    for (const prefix of ["", "zh/"]) {
      const output = `${prefix}guides/index.html`;
      const html = shipped.get(output);
      for (const slug of GUIDE_SLUGS) {
        const target = `${prefix}guides/${slug}/index.html`;
        expect(shipped.has(target), `${output}: built target ${target}`).toBe(true);
        expect(html, `${output}: link to ${target}`).toContain(`href="/${prefix}guides/${slug}/"`);
      }
      const guideMain = mainRegion(html);
      expect(guideMain, output).not.toMatch(/\\n/);
      expect(guideMain, output).not.toContain('class="source-list"');
      expect((guideMain.match(/<article class="guide-index-entry">/g) ?? []).length, output).toBe(8);
      expect((guideMain.match(/<a class="guide-index-link"[^>]*><h2 class="guide-index-title">/g) ?? []).length, output).toBe(8);
      expect(guideMain, output).toContain('<p class="guide-index-summary">');
      expect(guideMain, output).not.toMatch(/<article[^>]*>\s*<h2>/);
      expect(html, `${output}: guide hero uses the shared content container`).toContain('class="compare-hero shell guide-index-container"');
      expect(html, `${output}: guide list uses the shared content container`).toContain('class="compare-section shell guide-index-container"');
      expect(styles, `${output}: shared guide container width`).toMatch(/\.guide-index-container\s*\{[\s\S]*?max-width:\s*68rem/);
      expect(styles, `${output}: guide list has no extra top margin`).toMatch(/\.guide-index-list\s*\{[\s\S]*?margin:\s*0\s*;/);
      const guideTitleSize = styles.match(/\.guide-index-title\s*\{[\s\S]*?font-size:\s*([^;]+)/)?.[1];
      const compareTitleSize = styles.match(/\.dive-list \.orbi-dive-list-strong\s*\{[\s\S]*?font-size:\s*([^;]+)/)?.[1];
      expect(guideTitleSize, `${output}: guide title size`).toBe(compareTitleSize);
      expect(html, output).toContain(`href="/${prefix}compare/"`);
      expect(html, output).toContain(`href="https://aiready.sh/${prefix === "zh/" ? "zh/" : ""}"`);
      const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
      const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? "";
      expect([...title].length, `${output}: title length`).toBeLessThanOrEqual(60);
      const [min, max] = prefix ? [70, 80] : [150, 160];
      expect([...description].length, `${output}: description length`).toBeGreaterThanOrEqual(min);
      expect([...description].length, `${output}: description length`).toBeLessThanOrEqual(max);
    }
  });

  it("uses only new guide URLs in discovery and page links, with self-consistent metadata", () => {
    expect(shippedSitemap).toContain("https://orbi.build/guides/");
    expect(shippedSitemap).toContain("https://orbi.build/zh/guides/");
    for (const prefix of ["", "zh/"]) {
      for (const slug of MOVED_GUIDE_SLUGS) {
        const oldUrl = `https://orbi.build/${prefix}${slug}/`;
        const newUrl = `https://orbi.build/${prefix}guides/${slug}/`;
        expect(shippedSitemap).not.toContain(`<loc>${oldUrl}</loc>`);
        const html = shipped.get(`${prefix}guides/${slug}/index.html`);
        expect(html).toContain(`<link rel="canonical" href="${newUrl}">`);
        expect(html).toContain(`<meta property="og:url" content="${newUrl}">`);
        expect(html).toContain('hreflang="en" href="https://orbi.build/guides/');
        expect(html).toContain('hreflang="zh-CN" href="https://orbi.build/zh/guides/');
      }
    }
    const rendered = [...shipped.values()].map((html) => html.replace(/<!--[\s\S]*?-->/g, "")).join("\n");
    const oldLink = new RegExp(`(?:href|content)=["'](?:https://orbi\\.build)?/(?:zh/)?(?:${MOVED_GUIDE_SLUGS.join("|")})/`);
    expect(rendered).not.toMatch(oldLink);
    expect(shippedSitemap).not.toMatch(new RegExp(`https://orbi\\.build/(?:zh/)?(?:${MOVED_GUIDE_SLUGS.join("|")})/`));
    expect(shippedLlms).not.toMatch(new RegExp(`https://orbi\\.build/(?:zh/)?(?:${MOVED_GUIDE_SLUGS.join("|")})/`));
  });

  it("renders one canonical BreadcrumbList and the configured related links on all 40 articles", () => {
    const articleOutputs = [];
    for (const prefix of ["", "zh/"]) {
      articleOutputs.push(...GUIDE_SLUGS.map((slug) => `${prefix}guides/${slug}/index.html`));
      articleOutputs.push(...COMPARISON_SLUGS.map((slug) => `${prefix}compare/${slug}/index.html`));
    }
    expect(articleOutputs).toHaveLength(40);
    for (const output of articleOutputs) {
      const html = shipped.get(output);
      const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      const breadcrumbs = jsonLdObjects(html).filter((entry) => entry["@type"] === "BreadcrumbList");
      expect(breadcrumbs, `${output}: BreadcrumbList count`).toHaveLength(1);
      const items = breadcrumbs[0].itemListElement;
      expect(items.map((item) => item.position), `${output}: breadcrumb positions`).toEqual([1, 2, 3]);
      expect(items.at(-1).item, `${output}: breadcrumb canonical`).toBe(canonical);
      const h1 = html.match(/<h1\b[^>]*>([^<]+)<\/h1>/)?.[1];
      expect(items.at(-1).name, `${output}: current-page breadcrumb name`).toBe(h1);
      const currentBreadcrumb = html.match(/<span aria-current="page" title="([^"]+)">([^<]+)<\/span>/);
      expect(currentBreadcrumb, `${output}: current breadcrumb title`).not.toBeNull();
      expect(currentBreadcrumb[1], `${output}: current breadcrumb title value`).toBe(h1);
      expect(currentBreadcrumb[2], `${output}: current breadcrumb text`).toBe(h1);
      const related = html.match(/<section class="related-links[\s\S]*?<\/section>/)?.[0] ?? "";
      const linkCount = (related.match(/<li><a href=/g) ?? []).length;
      expect(linkCount, `${output}: related link count`).toBeGreaterThanOrEqual(output.includes("guides/") ? 2 : 1);
      expect(linkCount, `${output}: related link count`).toBeLessThanOrEqual(output.includes("guides/") ? 3 : 2);
    }
  });

  it("keeps every article breadcrumb inside the dark hero and aligned with its hero container", () => {
    const articleOutputs = [];
    for (const prefix of ["", "zh/"]) {
      articleOutputs.push(...GUIDE_SLUGS.map((slug) => `${prefix}guides/${slug}/index.html`));
      articleOutputs.push(...COMPARISON_SLUGS.map((slug) => `${prefix}compare/${slug}/index.html`));
    }
    // The content-template guides carry the hero inside .guide-grid beside the
    // body column (Issue #860); every other article page keeps the hero as the
    // .compare-hero band.
    const templateGuideOutputs = new Set(guides.map((guide) => guide.output));
    for (const output of articleOutputs) {
      const html = shipped.get(output);
      const heroMarkup = templateGuideOutputs.has(output)
        ? /<div class="night">\s*<nav class="breadcrumbs compare-hero shell"[\s\S]*?<\/nav>\s*<div class="guide-grid">\s*<section class="guide-hero"/
        : /<div class="night">\s*<nav class="breadcrumbs compare-hero shell"[\s\S]*?<\/nav>\s*<section class="compare-hero shell"/;
      expect(html, `${output}: breadcrumb in hero`).toMatch(heroMarkup);
      expect(html, `${output}: breadcrumb not main child`).not.toMatch(/<main id="main-content"><nav class="breadcrumbs/);
      expect(html, `${output}: separator spacing`).toContain('> › <');
    }
    expect(styles).toMatch(/\.breadcrumbs\.compare-hero\s*\{[\s\S]*?color:\s*#b6c7c3;[\s\S]*?padding:/);
    expect(styles).toMatch(/\.breadcrumbs\.compare-hero a\s*\{[\s\S]*?text-decoration:\s*none;/);
    expect(styles).toMatch(/\.breadcrumbs\.compare-hero\s*>\s*\[aria-hidden="true"\]\s*\{[\s\S]*?margin-inline:\s*0\.(?:[3-9]|[1-9]\d+)em;/);
    expect(styles).toMatch(/\.breadcrumbs\.compare-hero a:hover\s*\{[\s\S]*?text-decoration:\s*underline;/);
    expect(styles).toMatch(/\.night:has\(\.breadcrumbs\.compare-hero\)\s*>\s*\.compare-hero:not\(\.breadcrumbs\)\s*\{[\s\S]*?padding-top:\s*32px;/);
    expect(styles).toMatch(/@media\s*\(max-width:\s*640px\)[\s\S]*?\.night:has\(\.breadcrumbs\.compare-hero\)\s*>\s*\.compare-hero:not\(\.breadcrumbs\)[\s\S]*?padding-top:\s*24px;/);
    expect(styles).toMatch(/@media\s*\(max-width:\s*640px\)[\s\S]*?\.breadcrumbs\.compare-hero\s*\{[\s\S]*?white-space:\s*nowrap;/);
    expect(styles).toMatch(/@media\s*\(max-width:\s*640px\)[\s\S]*?\.breadcrumbs\.compare-hero[^{}]*\[aria-current="page"\][\s\S]*?text-overflow:\s*ellipsis;/);
  });
});

describe("blog title and body alignment (Issue #695)", () => {
  it("renders every post hero and body in the same blog-only layout class", () => {
    for (const post of posts) {
      const html = shipped.get(post.output);
      expect(html, `${post.output}: hero layout`).toMatch(
        /<div class="night">\s*<div class="post-grid">\s*<section class="post-hero"/,
      );
      expect(html, `${post.output}: body layout`).toMatch(
        /<div class="post-grid">\s*(?:<nav class="post-toc"[\s\S]*?<\/nav>\s*)?<article class="post-body">/,
      );
      expect(countMatches(html, /class="post-grid"/g), `${post.output}: shared layout count`).toBe(2);
      expect(html, `${post.output}: shared compare styles stay unused`).not.toContain('class="compare-hero shell" aria-labelledby="post-title"');
    }
  });

  it("renders Unicode-safe unique H2/H3 anchors and a nested TOC at the five-heading threshold", async () => {
    const tocPosts = [];
    for (const post of posts) {
      const html = shipped.get(post.output);
      const body = (html.match(/<article class="post-body">([\s\S]*?)<\/article>/)?.[1] ?? "").replace(/<aside class="post-cta">[\s\S]*?<\/aside>/, "");
      const headings = [...body.matchAll(/<h([23]) id="([^"]+)">[\s\S]*?<\/h\1>/g)];
      const ids = headings.map((match) => match[2]);
      expect(ids, `${post.output}: every H2/H3 has an id`).toHaveLength((body.match(/<h[23]\b/g) ?? []).length);
      expect(new Set(ids).size, `${post.output}: H2/H3 ids are unique`).toBe(ids.length);
      if (post.lang === "zh") {
        expect(headings.some((match) => /[\u4e00-\u9fff]/u.test(match[2])), `${post.output}: Chinese heading id`).toBe(true);
      }
      const h2Count = headings.filter((match) => match[1] === "2").length;
      const desktop = html.match(/<nav class="post-toc"[\s\S]*?<\/nav>/)?.[0] ?? "";
      const inline = html.match(/<details class="post-toc-inline">[\s\S]*?<\/details>/)?.[0] ?? "";
      const tocCount = (desktop.match(/class="post-toc-link"/g) ?? []).length;
      const inlineCount = (inline.match(/class="post-toc-link"/g) ?? []).length;
      if (ids.length >= 5) {
        tocPosts.push(post.output);
        const title = post.lang === "zh" ? "本页目录" : "On this page";
        expect(desktop, `${post.output}: desktop TOC`).not.toBe("");
        expect(desktop, `${post.output}: localized TOC label`).toContain(`aria-label="${title}"`);
        expect(desktop, `${post.output}: localized TOC title`).toContain(`<h2>${title}</h2>`);
        expect(inline, `${post.output}: inline TOC`).not.toBe("");
        expect(inline, `${post.output}: localized inline summary`).toContain(`<summary>${title} · ${h2Count} ${post.lang === "zh" ? "节" : "sections"}</summary>`);
        expect(tocCount, `${post.output}: desktop TOC count`).toBe(ids.length);
        expect(inlineCount, `${post.output}: inline TOC count`).toBe(ids.length);
        for (const id of ids) {
          expect(desktop, `${post.output}: desktop href ${id}`).toContain(`href="#${id}"`);
          expect(inline, `${post.output}: inline href ${id}`).toContain(`href="#${id}"`);
        }
        if (post.output.includes("run-claude-code-unattended")) {
          const h3 = headings.find((match) => match[1] === "3");
          expect(desktop, `${post.output}: H3 nested link ${h3[2]}`).toMatch(new RegExp(`<li>[\\s\\S]*<ol>[\\s\\S]*href="#${h3[2]}"`));
        }
      } else {
        expect(desktop, `${post.output}: no desktop TOC`).toBe("");
        expect(inline, `${post.output}: no inline TOC`).toBe("");
      }
    }
    expect(tocPosts.length).toBeGreaterThan(0);
    expect(tocPosts.some((output) => output.includes("k8e-rejected-then-merged"))).toBe(true);
  });

  it("keeps normalized H2 ids unique when a heading already uses a duplicate suffix", () => {
    const source = `---
title: T
date: 2026-09-18
summary: s
lang: en
author: Orbi
image: /img/blog-t.png
---

## A

## A

## A-2
`;
    const post = postFromSource("t.md", source);
    expect(post.headings.map(({ id }) => id)).toEqual(["a", "a-2", "a-2-2"]);
  });

  it("keeps the blog TOC layout scoped to the established two-column grid", async () => {
    const template = await readFile(join(ROOT, "site", "partials", "post.html"), "utf8");
    expect(template).toContain(".post-body h2, .post-body .related-links h2 { font-family:");
    expect(template).toMatch(/\.post-body h2, \.post-body \.related-links h2 \{[^}]*font-size: 1\.5rem;[^}]*line-height: 1\.25;[^}]*margin: 42px 0 10px;[^}]*scroll-margin-top: 24px;/);
    expect(template).toMatch(/\.post-body \.related-links \{[^}]*margin: 0;/);
    expect(template).toMatch(/\.post-toc \{[^}]*position: sticky;[^}]*top: 24px;[^}]*max-height: calc\(100vh - 48px\);[^}]*overflow-y: auto;/);
    expect(template).toMatch(/\.post-toc \{[^}]*padding-top:\s*26px;/);
    expect(template).toMatch(/\.post-toc h2 \{[^}]*font:\s*500 0\.75rem\/1\.5rem var\(--mono\);[^}]*letter-spacing:\s*0\.1em;[^}]*text-transform:\s*uppercase;/);
    expect(template).not.toContain("counter-reset");
    expect(template).not.toContain("counter-increment");
    expect(template).not.toContain("post-toc-link::before");
    expect(template).toMatch(/\.post-toc \.post-toc-link \{[^}]*font-size:\s*0\.875rem;[^}]*line-height:\s*1\.25rem;/);
    expect(template).toMatch(/\.post-toc \.post-toc-link\.is-current \{[^}]*border-left-color:\s*var\(--ink\);/);
    expect(template).toMatch(/\.post-toc ol ol \{[^}]*border-left:\s*0;/);
    expect(template).toMatch(/\.post-toc ol ol \.post-toc-link \{[^}]*padding-left:\s*27px;/);
    expect(template).toContain("{{POST_TOC}}");
    expect(template).toContain("{{INLINE_TOC}}");
    expect(template).toMatch(/\.post-body \.post-toc-inline ol \{[^}]*padding-left:\s*2\.2em;/);
  });

  it("uses the required desktop grid and one padded 52rem column below 1200px", async () => {
    const template = await readFile(join(ROOT, "site", "partials", "post.html"), "utf8");
    expect(template).toMatch(
      /\.post-grid\s*\{[^}]*max-width:\s*52rem;[^}]*margin:\s*0 auto;[^}]*padding:\s*0 24px;/,
    );
    expect(template).toMatch(
      /@media\s*\(min-width:\s*1200px\)\s*\{[\s\S]*?\.post-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0, 52rem\) 200px;[^}]*column-gap:\s*56px;[^}]*max-width:\s*calc\(52rem \+ 256px\);[^}]*padding:\s*0;/,
    );
    // Issue #1555: the title row has no TOC beside it, so the hero spans both
    // columns and the h1 wraps in the whole header width; the body stays in
    // column 1, and the lede and byline keep the body column's width (#860).
    expect(template).toMatch(
      /@media\s*\(min-width:\s*1200px\)[\s\S]*?\.post-hero\s*\{[^}]*grid-column:\s*1 \/ -1;[^}]*padding-left:\s*16px;[^}]*padding-right:\s*16px;/,
    );
    expect(template).toMatch(
      /@media\s*\(min-width:\s*1200px\)[\s\S]*?\.post-hero \.hero-lede, \.post-hero \.post-byline\s*\{[^}]*max-width:\s*calc\(52rem - 32px\);/,
    );
    expect(template).toMatch(
      /@media\s*\(min-width:\s*1200px\)[\s\S]*?\.post-body\s*\{[^}]*grid-column:\s*1;[^}]*padding-left:\s*16px;[^}]*padding-right:\s*16px;/,
    );
    expect(template).toMatch(/@media\s*\(min-width:\s*1200px\)[\s\S]*?\.post-toc\s*\{[^}]*grid-column:\s*2;[^}]*grid-row:\s*1;/);
  });
});

describe("retired email subscription form", () => {
  it("ships no subscription form or script on any page", () => {
    for (const [output, html] of shipped) {
      expect(html, `${output}: subscription form`).not.toContain("data-subscribe-form");
      expect(html, `${output}: subscription script`).not.toContain("/subscribe.js");
    }
  });
});

describe("ai-ready methodology pages (Issue #195)", () => {
  it("renders both language pages with metadata and twelve factor headings", () => {
    for (const output of ["aiready/index.html", "aiready/zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('<link rel="canonical" href="https://aiready.sh/');
      expect(html).toContain('hreflang="en"');
      expect(html).toContain('hreflang="zh-CN"');
      expect(html).toContain('"@type":"Article"');
      expect(html).toContain('"@type":"FAQPage"');
      expect([...html.matchAll(/<h3>/g)]).toHaveLength(12);
    }
  });

  // Issue #888: both aiready pages live on aiready.sh (their canonical), so
  // every hreflang alternate — x-default included — points there too, never
  // back at orbi.build or at the page itself.
  it("points every aiready hreflang alternate at aiready.sh (Issue #888)", () => {
    for (const output of ["aiready/index.html", "aiready/zh/index.html"]) {
      const alternates = [...shipped.get(output).matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)]
        .map(([, lang, href]) => [lang, href]);
      expect(alternates, `${output}: hreflang alternates`).toEqual([
        ["en", "https://aiready.sh/"],
        ["zh-CN", "https://aiready.sh/zh/"],
        ["x-default", "https://aiready.sh/"],
      ]);
    }
  });

  // Issue #1685: the free Issue checker is one click from the methodology page
  // in the visitor's own language, and the link is absolute because these two
  // pages are also served from aiready.sh.
  it("links the Issue checker from under each page's lede (Issue #1685)", () => {
    for (const [output, href] of [
      ["aiready/index.html", "https://orbi.build/aiready/check/"],
      ["aiready/zh/index.html", "https://orbi.build/aiready/zh/check/"],
    ]) {
      const html = shipped.get(output);
      const afterLede = html.match(/<p class="section-lede">[\s\S]*?<\/p>(<p>[\s\S]*?<\/p>)/)?.[1] ?? "";
      expect(afterLede, output).toContain(`href="${href}"`);
    }
  });

  it("keeps the Cloudflare Web Analytics beacon on every page whose source ships one (Issue #608)", async () => {
    // The beacon is not site-wide: standalone pages (aiready.sh) and pages
    // like privacy never carried one, so presence is pinned per source, not
    // globally. The third-party tracking script is gone everywhere; the exact
    // external script host set is pinned in tests/test_landing.py.
    for (const page of pages) {
      const source = await readFile(join(ROOT, "site", "pages", page.source), "utf8");
      if (!source.includes("static.cloudflareinsights.com/beacon.min.js")) continue;
      expect(shipped.get(page.output), page.output).toContain("static.cloudflareinsights.com/beacon.min.js");
    }
  });

  it("includes the requested ai-ready cross-links", () => {
    for (const page of pages) {
      if (page.output.includes("compare/") || ["index.html", "zh/index.html", "guides/ci-gates/index.html", "zh/guides/ci-gates/index.html"].includes(page.output)) {
        expect(shipped.get(page.output)).toContain("https://aiready.sh/");
      }
    }
  });
});

describe("comparison capability matrix (Issue #201)", () => {
  it("keeps the HTML table and downloadable CSV row and column sets identical", () => {
    const html = shipped.get("compare/index.html");
    const table = html.match(/<table class="compare-table[^\"]*capability-matrix[^\"]*">([\s\S]*?)<\/table>/)?.[1];
    const headers = [...table.matchAll(/<th scope="col">([^<]+)<\/th>/g)].map((match) => match[1]);
    const rows = [...table.matchAll(/<tr data-product="([^"]+)">([\s\S]*?)<\/tr>/g)].map((match) => [
      match[1],
      [...match[2].matchAll(/<td[^>]*><a [^>]+>([^<]+)<\/a><\/td>/g)].map((cell) => cell[1]),
    ]);
    const csv = matrixCsv.trim().split("\n").map((line) => line.split(","));
    expect(headers).toEqual(csv[0].slice(0, -2));
    expect(rows).toEqual(csv.slice(1).map((row) => [row[0], row.slice(1, -2)]));
  });

  it("links every capability cell to its dated source", () => {
    for (const html of [shipped.get("compare/index.html"), shipped.get("zh/compare/index.html")]) {
      const table = html.match(/<table class="compare-table[^\"]*capability-matrix[^\"]*">([\s\S]*?)<\/table>/)?.[1];
      for (const row of table.matchAll(/<tr data-product="[^"]+">([\s\S]*?)<\/tr>/g)) {
        for (const cell of row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)) expect(cell[1]).toMatch(/<a href="https?:\/\//);
      }
    }
  });

  // Issue #888: the sitemap lists indexable HTML pages only. The CSV is a
  // downloadable asset, not a page — it stays out of the sitemap while the
  // compare page keeps linking it.
  it("keeps the CSV asset out of the sitemap while the compare page links it", () => {
    expect(shippedSitemap).not.toContain("https://orbi.build/compare/matrix.csv");
    for (const output of ["compare/index.html", "zh/compare/index.html"]) {
      expect(shipped.get(output), `${output}: CSV download link`).toContain('href="/compare/matrix.csv"');
    }
  });
});


// Issue #870: /compare/codex/ targets the "codex alternatives" query. The EN
// page carries the term in its title and h1 (keeping the Orbi-vs comparison
// intent), gains a #codex-alternatives section that links the six existing
// comparison pages, and dates every newly cited source; the /compare/ overview
// points its Codex row at that section. The Issue scopes this to English pages,
// so the ZH mirror is deliberately untouched.
describe("Codex alternatives (Issue #870)", () => {
  const alternatives = [
    "/compare/claude-code/",
    "/compare/jules/",
    "/compare/github-copilot-coding-agent/",
    "/compare/openhands/",
    "/compare/devin/",
    "/compare/cursor/",
  ];
  const newSources = [
    "https://code.claude.com/docs/en/github-actions",
    "https://jules.google/docs/running-tasks/",
    "https://docs.github.com/en/copilot/concepts/agents/cloud-agent/about-cloud-agent",
    "https://github.com/All-Hands-AI/OpenHands",
    "https://docs.openhands.dev/openhands/usage",
    "https://docs.devin.ai/get-started/devin-intro",
    "https://cursor.com/docs/cloud-agent",
  ];

  it("carries 'Codex alternatives' in the title and h1 without losing the comparison", () => {
    const html = shipped.get("compare/codex/index.html");
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
    const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "").replace(/<[^>]+>/g, "").trim();
    expect(title, "title must carry the search term").toContain("Codex alternatives");
    expect(title, "title must keep the comparison intent").toContain("Orbi vs");
    expect(h1, "h1 must carry the search term").toContain("Codex alternatives");
    expect(h1, "h1 must keep the comparison intent").toContain("Orbi vs");
  });

  it("anchors the alternatives section and links the six comparison pages", () => {
    const html = shipped.get("compare/codex/index.html");
    const start = html.indexOf('id="codex-alternatives"');
    expect(start, "missing the #codex-alternatives h2").toBeGreaterThan(-1);
    expect(html.slice(start - 60, start)).toContain("<h2");
    const section = html.slice(start, html.indexOf("</section>", start));
    const hrefs = [...section.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    for (const href of alternatives) {
      expect(hrefs, `${href} must be linked from the alternatives section`).toContain(href);
    }
  });

  it("lists every newly cited source in 'Sources and verification dates' with a date", () => {
    const html = shipped.get("compare/codex/index.html");
    const list = html.match(/<ul class="source-list">([\s\S]*?)<\/ul>/)?.[1] ?? "";
    const items = list.split('<li class="orbi-source-list-li">').slice(1).map((chunk) => chunk.split("</li>")[0]);
    for (const href of newSources) {
      const item = items.find((chunk) => chunk.includes(href));
      expect(item, `${href} must appear in Sources and verification dates`).toBeTruthy();
      expect(item, `${href}: source must carry a verification date`).toMatch(/class="source-date">[^<]*verified 20\d\d-\d\d-\d\d/);
    }
  });

  it("points the /compare/ Codex row at the alternatives section", () => {
    // Issue #1212: the row is found by its destination, not its label.
    expect(shipped.get("compare/index.html")).toContain('href="/compare/codex/#codex-alternatives"');
  });
});

// Issue #1054: /compare/claude-code/ presents sourced alternatives and keeps Orbi's Pi boundary clear.
// Issue #869: /compare/claude-code/ targets the "claude code alternatives"
// query while keeping the Orbi-vs-Claude-Code comparison. The EN page carries
// both phrases in its title, gains a #claude-code-alternatives section that
// names the seven terminal/IDE agents (Pi links its guide) and links the three
// Orbi's Pi boundary, dates every newly cited source, and keeps the
// /compare/ overview pointing its Claude Code row at that section. The EN/ZH
// mirrors carry equivalent content.
describe("Claude Code alternatives (Issue #1054)", () => {
  const tools = ["Codex CLI", "Cursor", "Aider", "Cline", "OpenCode", "Gemini CLI", "Pi"];
  const sectionLinks = [
    "/guides/pi-coding-agent/",
    "/compare/codex/",
    "/compare/openhands/",
    "/compare/github-copilot-coding-agent/",
  ];
  const newSources = [
    "https://github.com/Aider-AI/aider/blob/main/LICENSE.txt",
    "https://docs.cline.bot/cline-overview",
    "https://opencode.ai/v2/docs/providers/",
    "https://github.com/earendil-works/pi",
    "https://learn.chatgpt.com/docs/codex/cli",
    "https://cursor.com/docs/agent/overview",
    "https://github.com/google-gemini/gemini-cli",
  ];

  it("carries 'Claude Code alternatives' in the title without losing the comparison", () => {
    const html = shipped.get("compare/claude-code/index.html");
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
    expect(title, "title must carry the search term").toContain("Claude Code alternatives");
    expect(title, "title must keep the comparison intent").toContain("Orbi vs Claude Code");
  });

  it("anchors the alternatives section, names the seven tools and links the four targets", () => {
    const html = shipped.get("compare/claude-code/index.html");
    const start = html.indexOf('id="claude-code-alternatives"');
    expect(start, "missing the #claude-code-alternatives h2").toBeGreaterThan(-1);
    expect(html.slice(start - 60, start)).toContain("<h2");
    const section = html.slice(start, html.indexOf("</section>", start));
    for (const tool of tools) {
      expect(section, `${tool} must be named in the alternatives section`).toContain(tool);
    }
    const hrefs = [...section.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    for (const href of sectionLinks) {
      expect(hrefs, `${href} must be linked from the alternatives section`).toContain(href);
    }
    expect(section, "the section must say Orbi is open source").toMatch(/open source/i);
  });

  it("lists every newly cited source in 'Sources and verification dates' with a date", () => {
    const html = shipped.get("compare/claude-code/index.html");
    const list = html.match(/<ul class="source-list">([\s\S]*?)<\/ul>/)?.[1] ?? "";
    const items = list.split('<li class="orbi-source-list-li">').slice(1).map((chunk) => chunk.split("</li>")[0]);
    for (const href of newSources) {
      const item = items.find((chunk) => chunk.includes(href));
      expect(item, `${href} must appear in Sources and verification dates`).toBeTruthy();
      expect(item, `${href}: source must carry a verification date`).toMatch(/class="source-date">[^<]*verified 20\d\d-\d\d-\d\d/);
    }
  });

  it("points the /compare/ Claude Code row at the alternatives section", () => {
    // Issue #1212: the row is found by its destination, not its label.
    expect(shipped.get("compare/index.html")).toContain('href="/compare/claude-code/#claude-code-alternatives"');
  });
});

// Issue #1008: /compare/openclaw/ targets the "openclaw alternatives" query.
// The EN page keeps its "Orbi vs OpenClaw" title and H1 — the comparison
// intent the page was built for — and gains an #openclaw-alternatives section:
// six self-hosted alternatives described from their own documentation, Orbi
// placed as the GitHub Issue→reviewed-merge category, and a source plus
// verification date for every entry. The Issue scopes this to English, so the
// ZH mirror is deliberately untouched.
describe("OpenClaw alternatives (Issue #1008)", () => {
  const alternatives = [
    "https://github.com/NousResearch/hermes-agent",
    "https://github.com/elizaOS/eliza",
    "https://docs.letta.com/self-hosting/channels/",
    "https://docs.khoj.dev/get-started/setup",
    "https://github.com/n8n-io/n8n",
    "https://github.com/All-Hands-AI/OpenHands",
  ];
  const page = () => shipped.get("compare/openclaw/index.html");
  const sectionOf = (html) => {
    const start = html.indexOf('id="openclaw-alternatives"');
    return start < 0 ? "" : html.slice(start, html.indexOf("</section>", start));
  };
  const textOf = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").toLowerCase();

  it("keeps the OpenClaw comparison title and H1", () => {
    // Issue #1212: the page keeps the comparison intent and the search term;
    // the sentence carrying them is copy.
    const html = page();
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
    const h1 = html.match(/<h1[^>]*id="compare-title"[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "";
    expect(title, "title names the comparison").toContain("OpenClaw");
    expect(h1, "h1 names the comparison").toContain("OpenClaw");
  });

  it("adds 'OpenClaw alternatives' to the description without overrunning a search result", () => {
    const description = page().match(/<meta name="description" content="([^"]+)"/)?.[1] ?? "";
    expect(description, "the description must carry the search term").toContain("OpenClaw alternatives");
    expect([...description].length, "description is " + [...description].length + " chars").toBeLessThanOrEqual(155);
  });

  it("anchors an 'OpenClaw alternatives' H2 carrying the query and its variants", () => {
    const html = page();
    const start = html.indexOf('id="openclaw-alternatives"');
    expect(start, "missing the #openclaw-alternatives h2").toBeGreaterThan(-1);
    expect(html.slice(start - 80, start), "the anchor sits on a heading").toContain("<h2");
    const text = textOf(sectionOf(html));
    expect(text, "the section must carry the head term").toContain("openclaw alternatives");
    expect(text, "the section must carry the 'openclaw alternative' variant").toContain("openclaw alternative");
    expect(text, "the section must carry the 'best openclaw alternatives' variant").toContain("best openclaw alternatives");
  });

  it("lists six self-hosted alternatives and Orbi's delivery-line category", () => {
    const section = sectionOf(page());
    const hrefs = [...section.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    for (const href of alternatives) {
      expect(hrefs, href + " must be linked from the alternatives section").toContain(href);
    }
    expect(hrefs, "Orbi must be linked from the same section").toContain("https://docs.orbi.build");
  });

  it("lists every newly cited source with a 2026-10-18 verification date", () => {
    const list = page().match(/<ul class="source-list">([\s\S]*?)<\/ul>/)?.[1] ?? "";
    const items = list.split('<li class="orbi-source-list-li">').slice(1).map((chunk) => chunk.split("</li>")[0]);
    for (const href of alternatives) {
      const item = items.find((chunk) => chunk.includes(href));
      expect(item, href + " must appear in Sources and verification dates").toBeTruthy();
      expect(item, href + ": source must carry the 2026-10-18 date").toContain("verified 2026-10-18");
    }
  });

  it("leaves the ZH mirror without the English-only section", () => {
    const zh = shipped.get("zh/compare/openclaw/index.html");
    expect(zh, "the ZH mirror must not grow #openclaw-alternatives").not.toContain("openclaw-alternatives");
  });
});

// Issue #907: /compare/github-copilot-coding-agent/ targets the "github
// copilot alternatives" query. The EN page carries the term in its title
// while keeping the Orbi-vs-Copilot comparison h1, gains a
// #github-copilot-alternatives section naming four IDE-side swaps and Orbi
// (linking three comparison pages), dates every newly cited source, and the
// /compare/ capability matrix points its Copilot row at that section. The
// Issue scopes this to English pages, so the ZH mirror is deliberately
// untouched.
//
// The maintainer's content-quality gate (2026-10-08) adds three demands on
// the same section: a comparison table as its figure, Orbi's own public
// delivery record as first-hand material, and no template copy — its 8-gram
// overlap with the other comparison pages stays under 10%.
describe("GitHub Copilot alternatives (Issue #907)", () => {
  const editorTools = ["Cursor", "Windsurf", "Cline", "Tabnine"];
  const sectionLinks = ["/compare/claude-code/", "/compare/codex/", "/compare/openhands/"];
  const newSources = [
    "https://cursor.com/docs/agent/overview",
    "https://docs.devin.ai/desktop/devin-desktop-faq",
    "https://docs.cline.bot/cline-overview",
    "https://docs.tabnine.com/main",
  ];
  const page = () => shipped.get("compare/github-copilot-coding-agent/index.html");
  const alternativesSection = (html) => {
    const start = html.indexOf('id="github-copilot-alternatives"');
    return start < 0 ? "" : html.slice(start, html.indexOf("</section>", start));
  };
  const words = (html) =>
    (html.replace(/<[^>]+>/g, " ").replace(/&#?\w+;/g, " ").toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const eightGrams = (list) => {
    const grams = new Set();
    for (let i = 0; i + 8 <= list.length; i += 1) grams.add(list.slice(i, i + 8).join(" "));
    return grams;
  };

  it("carries 'GitHub Copilot alternatives' in the title without losing the comparison", () => {
    // Issue #1212: the search term, the comparison intent and the length limit
    // are the contract — the title's own wording is copy.
    const html = page();
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
    expect(title, "title must carry the search term").toContain("GitHub Copilot alternatives");
    expect(title, "title must keep the comparison intent").toContain("Orbi vs");
    expect([...title].length, "title must stay within the search-result limit").toBeLessThanOrEqual(60);
    expect(html, "the page keeps a single comparison h1").toContain('id="compare-title"');
  });

  it("anchors the alternatives section, names the editor tools and Orbi, and links the three comparisons", () => {
    const html = page();
    const start = html.indexOf('id="github-copilot-alternatives"');
    expect(start, "missing the #github-copilot-alternatives h2").toBeGreaterThan(-1);
    expect(html.slice(start - 60, start)).toContain("<h2");
    const section = alternativesSection(html);
    for (const tool of editorTools) {
      expect(section, tool + " must be named in the alternatives section").toContain(">" + tool);
    }
    const hrefs = [...section.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    for (const href of sectionLinks) {
      expect(hrefs, href + " must be linked from the alternatives section").toContain(href);
    }
  });

  it("lists every newly cited source in the Sources section with a date", () => {
    const html = page();
    const list = html.match(/<ul class="source-list">([\s\S]*?)<\/ul>/)?.[1] ?? "";
    const items = list.split('<li class="orbi-source-list-li">').slice(1).map((chunk) => chunk.split("</li>")[0]);
    for (const href of newSources) {
      const item = items.find((chunk) => chunk.includes(href));
      expect(item, href + " must appear in Sources").toBeTruthy();
      expect(item, href + ": source must carry a verification date").toMatch(/class="source-date">[^<]*verified 20\d\d-\d\d-\d\d/);
    }
  });

  it("points the /compare/ Copilot capability-matrix row at the alternatives section", () => {
    // Issue #1212: the row is found by its destination, not its label.
    expect(shipped.get("compare/index.html")).toContain('href="/compare/github-copilot-coding-agent/#github-copilot-alternatives"');
  });

  it("carries a comparison table as its figure", () => {
    const section = alternativesSection(page());
    expect(section, "the alternatives section must carry a comparison table").toContain('<table class="compare-table');
    const rows = section.match(/<tr>/g) ?? [];
    expect(rows.length, "one header row plus one row per editor tool").toBeGreaterThanOrEqual(5);
  });

  it("cites Orbi's own public delivery record as first-hand material", () => {
    const section = alternativesSection(page());
    expect(section, "a real orbi-build delivery record must be linked").toMatch(/github\.com\/orbi-build\/orbi-website\/pull\/\d+/);
    expect(section, "the evidence page must be linked").toContain('href="/evidence/"');
  });

  it("keeps 8-gram overlap with the other comparison pages under 10%", () => {
    // The gate is measured against the other comparison pages' body text, not
    // only their alternatives sections (Issue #907's wording).
    const mine = [...eightGrams(words(alternativesSection(page())))];
    expect(mine.length, "the section must be long enough to measure").toBeGreaterThan(40);
    for (const output of shipped.keys()) {
      if (output === "compare/github-copilot-coding-agent/index.html") continue;
      if (!/^(zh\/)?compare\/[^/]+\/index\.html$/.test(output)) continue;
      const theirs = eightGrams(words(shipped.get(output)));
      const shared = mine.filter((gram) => theirs.has(gram));
      const ratio = shared.length / mine.length;
      expect(
        ratio,
        output + " shares " + (ratio * 100).toFixed(1) + "% of the 8-grams, e.g. " + shared.slice(0, 2).join(" / "),
      ).toBeLessThan(0.1);
    }
  });
});

// Issue #908: /compare/devin/ answers the "devin vs claude code" query with a
// dedicated section while keeping the page's "open-source Devin alternative"
// title and H1, and /compare/claude-code/ links into that section from its
// "finish the delivery line" paragraph. The Issue scopes this to English
// pages, so the ZH mirrors are deliberately untouched.
describe("Devin vs Claude Code section (Issue #908)", () => {
  const newSources = [
    "https://code.claude.com/docs/en/overview",
    "https://code.claude.com/docs/en/costs",
  ];

  it("keeps the Devin title and H1 while naming the comparison in the description", () => {
    // Issue #1212: the page keeps a comparison h1 and the search term in its
    // description; the wording that carries them is copy.
    const html = shipped.get("compare/devin/index.html");
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
    expect(title, "title keeps the Devin positioning").toContain("Devin");
    expect(html, "the page keeps a single comparison h1").toContain('id="compare-title"');
    const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? "";
    expect(description, "description must name the comparison").toContain("Devin vs Claude Code");
    expect([...description].length, "description is " + [...description].length + " chars").toBeLessThanOrEqual(155);
  });

  it("anchors a #devin-vs-claude-code section that links the Claude Code comparison", () => {
    const html = shipped.get("compare/devin/index.html");
    const start = html.indexOf('id="devin-vs-claude-code"');
    expect(start, "missing the #devin-vs-claude-code h2").toBeGreaterThan(-1);
    expect(html.slice(start - 60, start)).toContain("<h2");
    const section = html.slice(start, html.indexOf("</section>", start));
    expect(section, "the section must link /compare/claude-code/").toContain('href="/compare/claude-code/"');
  });

  // Issue #1005: the section has to be the answer to both queries — the head
  // term and its largest variant — inside its own body, not only in the H2 and
  // the meta description. It stays an English-only section; the ZH mirror must
  // not grow one.
  it("names 'devin vs claude code' and 'devin ai vs claude code' in the section body", () => {
    const html = shipped.get("compare/devin/index.html");
    const start = html.indexOf('id="devin-vs-claude-code"');
    expect(start, "missing the #devin-vs-claude-code h2").toBeGreaterThan(-1);
    const text = html
      .slice(start, html.indexOf("</section>", start))
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .toLowerCase();
    expect(text, "the section must carry the head term").toContain("devin vs claude code");
    expect(text, "the section must carry the 'devin ai vs claude code' variant").toContain("devin ai vs claude code");
    expect(
      shipped.get("zh/compare/devin/index.html"),
      "the ZH mirror stays untouched by this English-only section",
    ).not.toContain("devin-vs-claude-code");
  });

  it("lists every newly cited source in 'Sources and verification dates' with a date", () => {
    const list = shipped.get("compare/devin/index.html").match(/<ul class="source-list">([\s\S]*?)<\/ul>/)?.[1] ?? "";
    const items = list.split('<li class="orbi-source-list-li">').slice(1).map((chunk) => chunk.split("</li>")[0]);
    for (const href of newSources) {
      const item = items.find((chunk) => chunk.includes(href));
      expect(item, href + " must appear in Sources and verification dates").toBeTruthy();
      expect(item, href + ": source must carry a verification date").toMatch(/class="source-date">[^<]*verified 20\d\d-\d\d-\d\d/);
    }
  });

  it("keeps the Devin comparison link in the delivery-boundary copy, not the tool table", () => {
    // Issue #1212: located by structure — the link lives in the language page
    // outside the alternatives table, not next to a pinned heading sentence.
    const html = shipped.get("compare/claude-code/index.html");
    const href = 'href="/compare/devin/#devin-vs-claude-code"';
    expect(html, "the page links the Devin comparison").toContain(href);
    const start = html.indexOf('id="claude-code-alternatives"');
    const section = html.slice(start, html.indexOf("</section>", start));
    expect(section.replace(/<table[\s\S]*?<\/table>/g, ""), "the link must not sit in the alternatives table").toContain(href);
    expect(section.match(/<table[\s\S]*?<\/table>/g)?.join(" ") ?? "", "the link must not sit in the alternatives table").not.toContain("/compare/devin/#devin-vs-claude-code");
  });

  it("carries first-hand Orbi material, not only a description", () => {
    const html = shipped.get("compare/devin/index.html");
    const start = html.indexOf('id="devin-vs-claude-code"');
    const section = html.slice(start, html.indexOf("</section>", start));
    const hrefs = [...section.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    const firstHand = hrefs.filter(
      (href) => /^https:\/\/github\.com\/orbi-build\/orbi\/(issues|pull)\/\d+$/.test(href) || href.startsWith("/proof/") || href === "/evidence/",
    );
    expect(firstHand, "a real delivery to link: " + hrefs.join(", ")).not.toHaveLength(0);
  });

  it("shares under 10% of its 8-grams with the other comparison pages", () => {
    // The content-quality gate forbids shipping this section as a copy of the
    // sibling alternatives sections. Compare the section's word 8-grams against
    // every other /compare/ page's body text, English and Chinese.
    const gramsOf = (list, size) => {
      const grams = new Set();
      for (let index = 0; index + size <= list.length; index += 1) {
        grams.add(list.slice(index, index + size).join(" "));
      }
      return grams;
    };
    const wordsOf = (html) =>
      html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&(?:nbsp|mdash|ndash|amp|#39|rsquo|quot);/g, " ")
        .replace(/\s+/g, " ")
        .toLowerCase()
        .trim()
        .split(" ")
        .filter(Boolean);

    const devin = shipped.get("compare/devin/index.html");
    const start = devin.indexOf('id="devin-vs-claude-code"');
    const mine = gramsOf(wordsOf(devin.slice(start, devin.indexOf("</section>", start))), 8);
    expect(mine.size, "the section must be long enough for an 8-gram comparison").toBeGreaterThan(50);

    for (const output of shipped.keys()) {
      if (output === "compare/devin/index.html") continue;
      if (!/^(zh\/)?compare\/[^/]+\/index\.html$/.test(output)) continue;
      const theirs = gramsOf(wordsOf(shipped.get(output)), 8);
      const shared = [...mine].filter((gram) => theirs.has(gram));
      const ratio = shared.length / mine.size;
      expect(
        ratio,
        output + " shares " + (ratio * 100).toFixed(1) + "% of the 8-grams, e.g. " + shared.slice(0, 2).join(" / "),
      ).toBeLessThan(0.1);
    }
  });
});

describe("SEO metadata is descriptive (Issue #405, #413)", () => {
  it("keeps exactly one H1 on every sitemap HTML page", () => {
    const violations = [];
    const sitemapOutputs = [...shippedSitemap.matchAll(/<loc>https:\/\/orbi\.build(\/[^<]*)<\/loc>/g)]
      .map((match) => match[1])
      .map((urlPath) => urlPath.endsWith("/")
        ? `${urlPath.slice(1)}index.html`
        : (urlPath.endsWith(".html") ? urlPath.slice(1) : null))
      .filter(Boolean);

    for (const output of sitemapOutputs) {
      const route = `/${output.replace(/index\.html$/, "")}`;
      const html = shipped.get(output);
      if (html === undefined) {
        violations.push(`${route} HTML output missing (maximum missing pages: 0)`);
        continue;
      }
      // Comments can contain examples of headings; they are not part of the
      // rendered document.
      const rendered = html.replace(/<!--[\s\S]*?-->/g, "");
      const h1Count = (rendered.match(/<h1\b/gi) || []).length;
      if (h1Count !== 1) violations.push(`${route} h1 count ${h1Count}, expected exactly 1`);
    }

    expect(violations, `heading violations:\n${violations.join("\n")}`).toEqual([]);
  });

  it("requires social sharing metadata on every sitemap HTML page", () => {
    const missing = [];
    const sitemapOutputs = [...shippedSitemap.matchAll(/<loc>https:\/\/orbi\.build(\/[^<]*)<\/loc>/g)]
      .map((match) => match[1])
      .map((urlPath) => urlPath.endsWith("/")
        ? `${urlPath.slice(1)}index.html`
        : (urlPath.endsWith(".html") ? urlPath.slice(1) : null))
      .filter(Boolean);

    for (const output of sitemapOutputs) {
      const html = shipped.get(output);
      const rendered = html?.replace(/<!--[\s\S]*?-->/g, "") ?? "";
      for (const contract of [
        /<meta\s+property=["']og:title["'][^>]*>/i,
        /<meta\s+property=["']og:image["'][^>]*>/i,
        /<meta\s+name=["']twitter:card["'][^>]*>/i,
      ]) {
        if (!contract.test(rendered)) missing.push(`${output}: ${contract.source}`);
      }
    }

    expect(missing, `Missing social sharing metadata:\n${missing.join("\n")}`).toEqual([]);
  });

  it("requires every local Open Graph PNG to be 1200×630 (Issue #502)", async () => {
    const violations = [];

    for (const [output, html] of shipped) {
      if (!output.endsWith(".html")) continue;
      const imageUrl = html.match(/<meta\s+property=["']og:image["'][^>]*content=["']([^"']+)["']/i)?.[1];
      const image = imageUrl?.startsWith("http") ? new URL(imageUrl).pathname : imageUrl;
      if (!image?.startsWith("/img/") || !image.endsWith(".png")) {
        violations.push(`${output}: og:image is not a local PNG (${imageUrl ?? "missing"})`);
        continue;
      }
      const png = await readFile(join(ROOT, "public", image.slice(1)));
      const validPng = png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      const width = validPng ? png.readUInt32BE(16) : 0;
      const height = validPng ? png.readUInt32BE(20) : 0;
      if (!validPng || width !== 1200 || height !== 630) {
        violations.push(`${output}: ${image} is ${width}×${height}, expected 1200×630`);
      }
    }

    expect(violations, `Invalid Open Graph images:\n${violations.join("\n")}`).toEqual([]);
  });
});

describe("public link safety (Issue #500)", () => {
  it("does not ship links to the private orbi-cloud repository", () => {
    for (const [output, html] of shipped) {
      if (output.endsWith(".html")) {
        expect(html, output).not.toContain("github.com/orbi-build/orbi-cloud");
      }
    }
  });
});

describe("auto-merge AI PR guide (Issue #459)", () => {
  it("renders mutual language mirrors and CI-gates cross-links", () => {
    const en = shipped.get("guides/auto-merge-ai-prs/index.html");
    const zh = shipped.get("zh/guides/auto-merge-ai-prs/index.html");
    expect(en).toContain('<link rel="alternate" hreflang="en" href="https://orbi.build/guides/auto-merge-ai-prs/">');
    expect(en).toContain('<link rel="alternate" hreflang="zh-CN" href="https://orbi.build/zh/guides/auto-merge-ai-prs/">');
    expect(zh).toContain('<link rel="alternate" hreflang="en" href="https://orbi.build/guides/auto-merge-ai-prs/">');
    expect(zh).toContain('<link rel="alternate" hreflang="zh-CN" href="https://orbi.build/zh/guides/auto-merge-ai-prs/">');
    expect(shipped.get("guides/ci-gates/index.html")).toContain('href="/guides/auto-merge-ai-prs/"');
    expect(shipped.get("zh/guides/ci-gates/index.html")).toContain('href="/zh/guides/auto-merge-ai-prs/"');
  });
});

describe("Issue #438 wording and internal-link contracts", () => {
  it("uses the current AGPL/SUL wording everywhere", () => {
    expect(shippedLlms).toContain("AGPL-3.0");
    expect(shippedLlms).toContain("Sustainable Use License");
  });

  it("links cost and the CI gates guide from both homepages", () => {
    for (const [output, prefix] of [["index.html", ""], ["zh/index.html", "/zh"]]) {
      const html = shipped.get(output);
      expect(html, `${output}: cost link`).toContain(`href="${prefix}/cost/"`);
      expect(html, `${output}: CI gates link`).toContain(`href="${prefix}/guides/ci-gates/"`);
    }
  });

  it("ends every blog body with two or three contextual links", () => {
    for (const post of posts) {
      const html = shipped.get(post.output);
      const relatedStart = Math.max(html.lastIndexOf("<h2 id=\"related\">Related</h2>"), html.lastIndexOf("<h2 id=\"相关\">相关</h2>"));
      const related = html.slice(relatedStart, html.indexOf("</main>", relatedStart));
      const prefix = post.lang === "zh" ? "/zh" : "";
      const links = [...related.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
      if (post.slug === "deepseek-coding-agent-cost-per-merged-pr") {
        expect(links, `${post.output}: DeepSeek related links`).toEqual([
          `${prefix}/cost/`, `${prefix}/cloud/`, `${prefix}/guides/auto-merge-ai-prs/`,
        ]);
        continue;
      }
      const contextual = contextualPaths(links, prefix);
      expect(contextual.length, `${post.output}: related links`).toBeGreaterThanOrEqual(2);
      expect(contextual.length, `${post.output}: related links`).toBeLessThanOrEqual(3);
      expect(contextual.some((path) => path.startsWith(`${prefix}/compare/`)), `${post.output}: compare link`).toBe(true);
      expect(contextual, `${post.output}: Cloud link`).toContain(`${prefix}/cloud/`);
    }
  });
});

// Issue #982: the contract above decides by destination path, so the
// ref-bearing Cloud link the content flow writes counts like the bare one,
// while an external page merely named /cloud/, the login handoff, the other
// language's path and a non-URL string stay out.
describe("Related links are counted by destination path (Issue #982)", () => {
  const contractHolds = (links, prefix) => {
    const paths = contextualPaths(links, prefix);
    return paths.length >= 2 && paths.length <= 3
      && paths.some((path) => path.startsWith(`${prefix}/compare/`))
      && paths.includes(`${prefix}/cloud/`);
  };

  it("accepts the current language's Cloud page with and without a ref", () => {
    for (const [href, prefix] of [
      ["/cloud/", ""],
      ["/cloud/?ref=blog-yolo", ""],
      ["/cloud/?ref=blog-codex-yolo#pricing", ""],
      ["/zh/cloud/", "/zh"],
      ["/zh/cloud/?ref=blog-codex-yolo", "/zh"],
    ]) {
      expect(contextualPaths([href], prefix), href).toEqual([`${prefix}/cloud/`]);
    }
  });

  it("accepts a compare link whose query differs", () => {
    expect(contextualPaths(["/compare/devin/?ref=blog-yolo"], "")).toEqual(["/compare/devin/"]);
    expect(contextualPaths(["/zh/compare/devin/?ref=blog-yolo"], "/zh")).toEqual(["/zh/compare/devin/"]);
  });

  it("rejects an external /cloud/ page, the login handoff, another language's path and non-URLs", () => {
    for (const [href, prefix] of [
      ["https://example.com/cloud/", ""],
      ["https://cloud-docs.orbi.build/cloud/", ""],
      ["/cloud/login", ""],
      ["/cloud/?ref=x", "/zh"],
      ["/zh/cloud/", ""],
      ["/blog/cloud/", ""],
      ["cloud/", ""],
      ["", ""],
    ]) {
      expect(contextualPaths([href], prefix), href).toEqual([]);
    }
  });

  it("keeps the two-or-three-link requirement and both kinds", () => {
    expect(contractHolds(["/compare/devin/", "/cloud/?ref=blog-yolo"], ""), "compare + ref Cloud").toBe(true);
    expect(contractHolds(["/compare/devin/", "/cloud/"], ""), "compare + bare Cloud").toBe(true);
    expect(contractHolds(["/compare/devin/"], ""), "no Cloud link").toBe(false);
    expect(contractHolds(["/cloud/"], ""), "no compare link").toBe(false);
    expect(contractHolds(["/compare/devin/", "/zh/cloud/"], ""), "wrong-language Cloud").toBe(false);
    expect(contractHolds(["/compare/a/", "/compare/b/", "/cloud/", "/compare/c/"], ""), "four contextual links").toBe(false);
  });
});

// Issue #527: the ZH managed-agents page shipped whole English blocks Orbi
// itself wrote — the differences table (header, six row labels, both columns),
// three src-notes, the thesis punch, the source-list descriptions and their
// verified tags, and the closing paragraph. Everything Orbi wrote must read
// Chinese; English survives only as <code>, link text, 「」 quotations, product
// names, prices, and external link titles. On the unfixed beta build this
// probe hits 15 English runs of 5+ words; after the fix it must hit none.
describe("zh managed-agents page has no untranslated Orbi copy (Issue #527)", () => {
  // Element boundaries cut text runs; <code>, <a> text and 「」 quotes are
  // exempt; then the Issue's 5-consecutive-English-words regex decides.
  const englishRuns = (html) => {
    const text = html
      .slice(html.indexOf('<main id="main-content">'), html.indexOf("</main>"))
      .replace(/<code[\s\S]*?<\/code>/gi, "\n")
      .replace(/<a[\s\S]*?<\/a>/gi, "\n")
      .replace(/「[^」]*」/g, " ")
      .replace(/<[^>]+>/g, "\n");
    const runs = [];
    for (const line of text.split("\n")) {
      for (const match of line.replace(/\s+/g, " ").trim().matchAll(/(?:[A-Za-z][A-Za-z'’,.;:()/$0-9-]*[ \t]+){5,}/g)) {
        runs.push(match[0].trim());
      }
    }
    return runs;
  };

  it("keeps runs of 5+ English words out of the ZH main text", () => {
    const runs = englishRuns(shipped.get("zh/compare/managed-agents/index.html"));
    expect(runs, `untranslated English runs: ${JSON.stringify(runs, null, 2)}`).toEqual([]);
  });

  it("keeps the comparison table shaped like the EN page", () => {
    const tableOf = (html) => html.match(/<table class="compare-table">([\s\S]*?)<\/table>/)?.[1] ?? "";
    const en = tableOf(shipped.get("compare/managed-agents/index.html"));
    const zh = tableOf(shipped.get("zh/compare/managed-agents/index.html"));
    const shape = (table) =>
      table.split("<tr>").slice(1).map((row) => (row.match(/<(?:th|td)[^>]*>/g) ?? []).length);
    const hrefs = (table) => [...table.matchAll(/href="([^"]+)"/g)].map((match) => match[1]).sort();
    expect(shape(zh), "ZH table rows/columns drifted from EN").toEqual(shape(en));
    expect(hrefs(zh), "ZH table links drifted from EN").toEqual(hrefs(en));
  });
});

describe("build output is committed (npm run build ran)", () => {
  it("produces exactly the files that exist under public/", async () => {
    const listFiles = async (dir, prefix = "") => {
      const out = [];
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) out.push(...(await listFiles(join(dir, entry.name), `${prefix}${entry.name}/`)));
        else out.push(`${prefix}${entry.name}`);
      }
      return out.sort();
    };
    // The build owns the HTML, sitemap, blog feed and llms.txt; public/ also
    // carries assets (styles.css, img/, …) that no page source generates.
    const generatedTextAssets = new Set(["llms.txt", "llms-full.txt"]);
    // Issue #1657: the Markdown originals beside each post/guide page are
    // build output too, so a stale one is caught here like a stale page.
    const built = (await listFiles(builtDir)).filter((f) => f.endsWith(".html") || f.endsWith(".xml") || f.endsWith(".md") || generatedTextAssets.has(f));
    const committed = (await listFiles(join(ROOT, "public"))).filter((f) => f.endsWith(".html") || f.endsWith(".xml") || f.endsWith(".md") || generatedTextAssets.has(f));
    expect(built).toEqual(committed);
  });

  it("reproduces every committed page byte-for-byte", async () => {
    const drifted = [];
    for (const page of pages) {
      const built = await readFile(join(builtDir, page.output), "utf8");
      if (built !== shipped.get(page.output)) drifted.push(page.output);
    }
    // Posts have no page source; their rendered output must reproduce from the
    // committed content/blog/** the same way, or a body edit without a rebuild
    // would ship stale. llms.txt is generated too (Issue #215): a hand edit to
    // public/llms.txt that skips the build fails here.
    for (const post of posts) {
      const built = await readFile(join(builtDir, post.output), "utf8");
      if (built !== shipped.get(post.output)) drifted.push(post.output);
      // Issue #1657: the post's Markdown original ships beside its page.
      if (await readFile(join(builtDir, post.markdownOutput), "utf8") !== await readFile(join(ROOT, "public", post.markdownOutput), "utf8")) {
        drifted.push(post.markdownOutput);
      }
    }
    for (const guide of guides) {
      const built = await readFile(join(builtDir, guide.output), "utf8");
      if (built !== shipped.get(guide.output)) drifted.push(guide.output);
      if (await readFile(join(builtDir, guide.markdownOutput), "utf8") !== await readFile(join(ROOT, "public", guide.markdownOutput), "utf8")) {
        drifted.push(guide.markdownOutput);
      }
    }
    if (generatedLlms !== shippedLlms) drifted.push("llms.txt");
    if (generatedLlmsFull !== shippedLlmsFull) drifted.push("llms-full.txt");
    expect(
      drifted,
      `public/ disagrees with site/ — run npm run build after editing site/** or content/** (drifted: ${drifted.join(", ")})`,
    ).toEqual([]);
  });

  it("generates a sitemap for every orbi.build page", () => {
    // Issue #888: a page is listed only when it is indexable HTML at its own
    // orbi.build URL — its canonical. The two aiready pages canonically live
    // on aiready.sh and /compare/matrix.csv is not a page, so none of the
    // three is listed.
    const pagesForSitemap = pages.filter((page) =>
      page.body.includes(`<link rel="canonical" href="https://orbi.build${pathToHref(page.output)}">`),
    );
    expect(generatedSitemap).toBe(shippedSitemap);
    expect([...generatedSitemap.matchAll(/<url>/g)]).toHaveLength(
      pagesForSitemap.length + posts.length + guides.length,
    );
    // Issue #1656: every entry carries a lastmod as the day its own source
    // last changed, so a crawler can tell which pages moved. A blog post uses
    // its `updated` day or, without one, its publish `date`; a Markdown guide
    // its `updated` day; a hand-written page the `lastmod` its header pins.
    // changefreq and priority stay out: they are optional in the protocol and
    // would be a guess. Every date comes from a committed source file, so the
    // sitemap is still a plain build artifact with no Git or clock dependency.
    expect(generatedSitemap).not.toMatch(/<(?:changefreq|priority)>/);
    const entries = [...generatedSitemap.matchAll(/<url>\n    <loc>([^<]+)<\/loc>\n    <lastmod>([^<]+)<\/lastmod>\n/g)];
    expect(entries, "every <url> is loc + lastmod").toHaveLength(
      pagesForSitemap.length + posts.length + guides.length,
    );
    const expected = new Map();
    for (const page of pagesForSitemap) {
      expect(page.lastmod, `site/pages/${page.source}: lastmod`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expected.set(`https://orbi.build${pathToHref(page.output)}`, page.lastmod);
    }
    for (const post of posts) expected.set(`https://orbi.build${post.href}`, post.updated ?? post.date);
    for (const guide of guides) expected.set(`https://orbi.build${guide.href}`, guide.updated);
    for (const [entry, loc, lastmod] of entries) {
      expect(lastmod, `${loc}: lastmod is YYYY-MM-DD`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(lastmod, `${loc}: lastmod is the source's date`).toBe(expected.get(loc));
    }
  });

  // Issue #888: every URL in the sitemap must be an indexable HTML page that
  // declares itself canonical. A URL that is not HTML (the CSV) or whose
  // canonical points at another host (the two aiready pages, canonical
  // aiready.sh) has no business in the sitemap — GSC reports exactly that as
  // "Discovered — currently not indexed".
  it("lists only HTML pages whose canonical is the listed URL", () => {
    const locs = [...shippedSitemap.matchAll(/<loc>https:\/\/orbi\.build(\/[^<]*)<\/loc>/g)].map((match) => match[1]);
    expect(locs.length).toBeGreaterThan(0);
    const failures = [];
    // Issue #1123: there is no exemption list any more. The delivery-summary
    // pages under /proof/ belong to the Cloud worker's own sitemap, so every
    // loc the website ships must be a page this build rendered.
    for (const href of locs) {
      const output = href === "/" ? "index.html" : `${href.slice(1)}index.html`;
      const html = shipped.get(output);
      if (!html) {
        failures.push(`${href}: no HTML build output at ${output}`);
        continue;
      }
      if (!/^<!DOCTYPE html>/i.test(html.trimStart())) failures.push(`${href}: build output is not HTML`);
      const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      if (canonical !== `https://orbi.build${href}`) failures.push(`${href}: canonical is ${canonical ?? "missing"}`);
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });

  it("leaves no build markers or unfilled slots in shipped pages", () => {
    for (const [, html] of shipped) {
      expect(html).not.toContain("<!--@nav-->");
      expect(html).not.toContain("<!--@footer-->");
      expect(html).not.toContain("<!--@posts-->");
      expect(html).not.toContain("<!--@post-meta-->");
      expect(html).not.toContain("<!--@social-proof-->");
      expect(html).not.toContain("<!--@cloud-evidence-->");
      expect(html).not.toContain("<!--@footer-friends-->");
      expect(html).not.toContain("<!--@/footer-friends-->");
      expect(html).not.toMatch(/\{\{[A-Z_]+\}\}/);
    }
  });
});

// Issue #1123: the delivery-summary pages under /proof/ are rendered by the
// Cloud worker, which now publishes their sitemap at /proof/sitemap.xml. The
// website sitemap stopped listing them — one URL announced in one place — and
// robots.txt points crawlers at both sitemaps.
describe("the delivery-summary sitemap lives with the Cloud worker (Issue #1123)", () => {
  const locs = () => [...shippedSitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);

  it("lists no /proof/ URL in the website sitemap", () => {
    const proof = locs().filter((loc) => loc.startsWith("https://orbi.build/proof/"));
    expect(proof, "/proof/ pages come from the Cloud worker's own sitemap").toEqual([]);
  });

  it("points robots.txt at the website sitemap and the delivery-summary sitemap", async () => {
    const robots = await readFile(join(ROOT, "public", "robots.txt"), "utf8");
    expect(robots.split("\n").filter((line) => line.startsWith("Sitemap:"))).toEqual([
      "Sitemap: https://orbi.build/sitemap.xml",
      "Sitemap: https://orbi.build/proof/sitemap.xml",
    ]);
  });

  it("keeps the website sitemap duplicate-free with no /proof/ URL", () => {
    const all = locs();
    expect(new Set(all).size, "duplicate <loc>").toBe(all.length);
    for (const loc of all) {
      expect(loc, loc + ": a sitemap URL is fixed, no query and no fragment").not.toMatch(/[?#]/);
      expect(loc, loc + ": /proof/ belongs to the Cloud worker's sitemap").not.toContain("/proof/");
    }
  });
});

// Issue #1596: robots.txt no longer blocks the Cloud login handoff. The
// Disallow hid the real 302 from Google, which then indexed the login URL
// itself as "Indexed, though blocked by robots.txt". Crawlers must be allowed
// to fetch /cloud/login and see the redirect; the two Sitemap lines stay.
describe("robots.txt lets crawlers see the /cloud/login redirect (Issue #1596)", () => {
  it("has no Disallow for /cloud/login or /zh/cloud/login", async () => {
    const robots = await readFile(join(ROOT, "public", "robots.txt"), "utf8");
    const rules = robots.split("\n").map((line) => line.trim());
    expect(rules).not.toContain("Disallow: /cloud/login");
    expect(rules).not.toContain("Disallow: /zh/cloud/login");
    expect(rules.filter((line) => line.startsWith("Sitemap:"))).toEqual([
      "Sitemap: https://orbi.build/sitemap.xml",
      "Sitemap: https://orbi.build/proof/sitemap.xml",
    ]);
  });
});

describe("language mirrors (the forgotten-zh gate)", () => {
  it("pairs every EN page with a ZH page and vice versa", () => {
    const content = pages.filter((p) => !p.standalone);
    const outputs = new Set(pages.map((p) => p.output));
    for (const page of content) {
      expect(outputs, `${page.output} has no mirror ${page.mirror}`).toContain(page.mirror);
      const other = pages.find((p) => p.output === page.mirror);
      expect(other.mirror, `${page.output} and ${page.mirror} are not mutual mirrors`).toBe(page.output);
      expect(other.lang).not.toBe(page.lang);
    }
    const enPaths = content.filter((p) => p.lang === "en").map((p) => p.output);
    const zhPaths = content.filter((p) => p.lang === "zh").map((p) => p.output);
    // The ZH tree mirrors the EN paths (zh/<path>); the aiready pages are the
    // one nested pair (aiready/zh/, the aiready.sh /zh route), so the check
    // follows each page's own mirror declaration — a missing or extra ZH page
    // still fails.
    expect(zhPaths).toEqual(enPaths.map((p) => pages.find((page) => page.output === p).mirror).sort());
  });

  it("keeps nav, footer and CTA counts equal across each mirror pair", () => {
    const content = pages.filter((p) => !p.standalone);
    for (const page of content) {
      const other = pages.find((p) => p.output === page.mirror);
      const a = shipped.get(page.output);
      const b = shipped.get(other.output);
      const count = (html, re) => countMatches(html, re);
      expect(count(navRegion(a), /<a /g), `${page.output}: nav <a> count drifted`)
        .toBe(count(navRegion(b), /<a /g));
      expect(count(footerRegion(a), /<a /g), `${page.output}: footer <a> count drifted`)
        .toBe(count(footerRegion(b), /<a /g));
      const ctas = (html) =>
        // Issue #571 made the film CTAs EN-only and this count excluded them;
        // Issue #575 gives the ZH homepage the same set, so the general rule
        // counts every data-cta again (the exact film set parity is pinned in
        // film.test.js).
        count(mainRegion(html), /<a class="button/g) + count(mainRegion(html), /data-cta="/g);
      expect(ctas(a), `${page.output}: CTA count drifted`).toBe(ctas(b));
    }
  });
});

describe("one unified footer on every content page", () => {
  const content = () => pages.filter((p) => !p.standalone);

  it("carries five labeled footer groups on every content page", () => {
    for (const page of content()) {
      const footer = footerRegion(shipped.get(page.output));
      const nav = region(footer, '<nav aria-label="Footer navigation">', "</nav>")
        || region(footer, '<nav aria-label="页脚导航">', "</nav>");
      const groups = [...nav.matchAll(/<div class="footer-group(?: [^"]+)?">\s*<h2>([^<]+)<\/h2>\s*<ul>([\s\S]*?)<\/ul>\s*<\/div>/g)];
      expect(groups.map((match) => match[1]), `${page.output}: footer groups`).toEqual(
        page.lang === "zh"
          ? ["产品", "资源", "指南", "对比", "公司"]
          : ["Product", "Resources", "Guides", "Compare", "Company"],
      );
      const linkCounts = groups.map((match) => [...match[2].matchAll(/<a href="([^"]+)"/g)].length);
      // Issue #845 moved the Pi hub from the Guides row to the Resources row:
      // the Resources row gained one link and the Guides row lost one.
      // Issue #1000 adds the open-source contributions post to Resources.
      // Issue #1384 adds the Reddit community link to the Company group.
      // Issue #1479 opens that group with the site-level About page.
      // The trust page sits in the Product group, after the public evidence page.
      // Issue #1668 opens the Resources group with the delivery data page, on
      // the two language homes only.
      const home = page.output === "index.html" || page.output === "zh/index.html";
      expect(linkCounts, `${page.output}: footer group link counts`)
        .toEqual(home ? [7, 13, 8, 13, 9] : [7, 12, 8, 13, 9]);
      const companyLinks = [...groups[4][2].matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)]
        .map(([, href, label]) => [href, label]);
      const siteBase = page.nav.siteBase ?? "";
      expect(companyLinks, `${page.output}: Company links`).toEqual(page.lang === "zh"
        ? [[`${siteBase}/zh/about/`, "关于"], [`${siteBase}/zh/support/`, "支持"], ["https://github.com/orbi-build/orbi/milestones", "路线图"], [`${siteBase}/zh/privacy/`, "隐私政策"], [`${siteBase}/zh/terms/`, "服务条款"], ["https://github.com/orbi-build/orbi", "GitHub"], ["https://x.com/xqliu", "X"], ["https://www.youtube.com/channel/UC6D-aucswPSkknJ8t7ih-XA", "YouTube"], ["https://www.reddit.com/r/OrbiBuild/", "Reddit"]]
        : [[`${siteBase}/about/`, "About"], [`${siteBase}/support/`, "Support"], ["https://github.com/orbi-build/orbi/milestones", "Roadmap"], [`${siteBase}/privacy/`, "Privacy"], [`${siteBase}/terms/`, "Terms"], ["https://github.com/orbi-build/orbi", "GitHub"], ["https://x.com/xqliu", "X"], ["https://www.youtube.com/channel/UC6D-aucswPSkknJ8t7ih-XA", "YouTube"], ["https://www.reddit.com/r/OrbiBuild/", "Reddit"]]);
      const items = [...nav.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);
      expect(items, `${page.output}: footer nav drifted`).toHaveLength(home ? 50 : 49);
    }
  });

  // Issue #1000: the open-source contributions post ships in both languages
  // (verified live by its sitemap entries) and gets an entry in the footer
  // Resources group, following the page's own language. It is one more item in
  // the same <ul>, written exactly like its siblings and sitting next to Blog.
  it("links the open-source contributions post from the footer Resources group (Issue #1000)", () => {
    const targets = {
      en: {
        href: "/blog/ai-contribute-to-open-source/",
        label: "Open source contributions",
        output: "blog/ai-contribute-to-open-source/index.html",
      },
      zh: {
        href: "/zh/blog/ai-contribute-to-open-source/",
        label: "开源贡献",
        output: "zh/blog/ai-contribute-to-open-source/index.html",
      },
    };
    for (const target of Object.values(targets)) {
      expect(shipped.has(target.output), `${target.output}: the linked post must ship`).toBe(true);
    }
    const drift = [];
    for (const page of content()) {
      const footer = footerRegion(shipped.get(page.output));
      const nav = region(footer, '<nav aria-label="Footer navigation">', "</nav>")
        || region(footer, '<nav aria-label="页脚导航">', "</nav>");
      const groups = [...nav.matchAll(/<div class="footer-group(?: [^"]+)?">\s*<h2>([^<]+)<\/h2>\s*<ul>([\s\S]*?)<\/ul>\s*<\/div>/g)];
      const resources = groups[1]?.[2] ?? "";
      const siteBase = page.nav.siteBase ?? "";
      const own = targets[page.lang];
      const other = targets[page.lang === "en" ? "zh" : "en"];
      const ownHref = `${siteBase}${own.href}`;
      const otherHref = `${siteBase}${other.href}`;
      const blogHref = `${siteBase}${page.lang === "en" ? "/blog/" : "/zh/blog/"}`;
      const hrefs = [...resources.matchAll(/<a href="([^"]+)"/g)].map((match) => match[1]);
      if (!resources.includes(`<li><a href="${ownHref}">${own.label}</a></li>`)) {
        drift.push(`${page.output}: missing <li><a href="${ownHref}">${own.label}</a></li> in the Resources group`);
      } else if (hrefs.indexOf(ownHref) !== hrefs.indexOf(blogHref) + 1) {
        drift.push(`${page.output}: the contributions link must follow the Blog link`);
      }
      if (hrefs.includes(otherHref)) {
        drift.push(`${page.output}: footer crosses into the other language tree (${otherHref})`);
      }
    }
    expect(drift, `footer open-source contributions link drift:\n${drift.join("\n")}`).toEqual([]);
  });

  it("links YouTube in the footer with the verbatim anchor, on en and zh (Issue #255)", () => {
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      expect(footer, `${output}: YouTube footer anchor drifted`).toContain(
        '<a href="https://www.youtube.com/channel/UC6D-aucswPSkknJ8t7ih-XA" rel="me">YouTube</a>',
      );
    }
  });

  // Issue #1384: the Reddit community link sits right after YouTube in the
  // Company group, written like its siblings and shared by both languages.
  it("links Reddit in the footer right after YouTube, on en and zh (Issue #1384)", () => {
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      expect(footer, `${output}: Reddit footer anchor drifted`).toContain(
        '<li><a href="https://www.reddit.com/r/OrbiBuild/">Reddit</a></li>',
      );
      expect(footer, `${output}: the Reddit link must follow the YouTube link`).toContain(
        '<a href="https://www.youtube.com/channel/UC6D-aucswPSkknJ8t7ih-XA" rel="me">YouTube</a></li><li><a href="https://www.reddit.com/r/OrbiBuild/">Reddit</a></li>',
      );
    }
  });

  // Issue #270: opensourcealternatives.to requires a crawlable backlink before
  // the free listing goes live — no nofollow, or the review rejects it.
  it("links Open Source Alternatives from the footer without nofollow, on en and zh", () => {
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      expect(footer, `${output}: Open Source Alternatives footer anchor drifted`).toContain(
        '<a href="https://www.opensourcealternatives.to/" rel="noopener">Open Source Alternatives</a>',
      );
      expect(footerAnchorTag(footer, "https://www.opensourcealternatives.to/"), `${output}: the backlink must be crawlable`)
        .not.toContain("nofollow");
    }
  });

  // Issue #856: the maintainer removed the ez背单词 (ezbdc.dashu.ai) friend
  // link from the shared footer, so no page that renders a footer may carry
  // the domain again.
  it("carries no ez背单词 link on any footer page (Issue #856)", () => {
    for (const page of content()) {
      const footer = footerRegion(shipped.get(page.output));
      expect(footer, `${page.output}: footer still carries ezbdc.dashu.ai`)
        .not.toContain("ezbdc.dashu.ai");
    }
  });

  // Issue #854: agentic.ai drives the most signups of any external directory —
  // Orbi ranks #1 on its free coding agents list — so it gets a text friend
  // link back, right after Open Source Alternatives.
  // The link points at the free list (not the homepage) and must stay
  // crawlable (no nofollow, no ref parameter).
  // Issue #1466 moved the friend links onto the two language homes, with the
  // rest of the badge row: an inner page's footer carries no directory link.
  it("links Agentic.ai from the footer without nofollow on the language homes", () => {
    const anchor = '<a href="https://agentic.ai/best/free-coding-agents" rel="noopener">Agentic.ai</a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      expect(footer, `${output}: Agentic.ai footer anchor drifted`).toContain(anchor);
      expect(footerAnchorTag(footer, "https://agentic.ai/best/free-coding-agents"), `${output}: the Agentic.ai backlink must be crawlable`)
        .not.toContain("nofollow");
      expect(footer.indexOf(anchor), `${output}: Agentic.ai must follow Open Source Alternatives`)
        .toBeGreaterThan(footer.indexOf('<a href="https://www.opensourcealternatives.to/" rel="noopener">Open Source Alternatives</a>'));
    }
  });

  // Issue #1570: Awesome Tools verifies the free listing by fetching the
  // server-rendered page and looking for its own snippet — dofollow, site root,
  // link text unchanged. The badge row renders on the two language homes only
  // (Issue #1466), so both homes must carry it and no inner page may.
  it("carries the Awesome Tools backlink in the footer badge row, on en and zh (Issue #1570)", () => {
    const anchor = '<a href="https://awesome.tools">Awesome Tools</a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(anchor).length - 1;
      expect(occurrences, `${output}: the Awesome Tools backlink must ship exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, "https://awesome.tools");
      // The opening tag carries no rel at all: that is what makes it dofollow,
      // and it keeps the anchor identical to the vendor's snippet.
      expect(tag, `${output}: the Awesome Tools backlink must be dofollow`).toBe(anchor.slice(0, anchor.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the backlink belongs in the badge track`).toContain(anchor);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      // Issue #1613: /awesome-tools/ carries the same snippet in its content —
      // it is the page the home page links to for the listing — but the badge
      // row itself still renders on the two language homes only (Issue #1466),
      // so no inner page's footer gets a directory link.
      expect(footerRegion(html), `${output}: an inner page carries no badge-row backlink`)
        .not.toContain('href="https://awesome.tools"');
    }
  });

  // Issue #1585: Indie Alternatives lists Orbi and hands out its own badge for the
  // site footer, so the shared track carries the official snippet once on each
  // language home — dofollow, site root, alt and box unchanged. Like Awesome
  // Tools (#1570) the row renders on the two homes only (Issue #1466).
  it("carries the Indie Alternatives badge in the footer badge row, on en and zh (Issue #1585)", () => {
    const badge = '<a href="https://indiealternatives.dev"><img src="https://indiealternatives.dev/badge.svg" alt="Listed on Indie Alternatives" width="190" height="36"></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the Indie Alternatives badge must ship exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, "https://indiealternatives.dev");
      // The official snippet carries no rel at all: that is what makes it
      // dofollow, and it keeps the anchor identical to the vendor's snippet.
      expect(tag, `${output}: the Indie Alternatives backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the badge belongs in the badge track`).toContain(badge);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain('href="https://indiealternatives.dev"');
    }
  });

  // Issue #1602: vibecoding.gallery hands out the official badge from its API
  // offer and verifies it from the initial HTML of the site root — dofollow, no
  // nofollow/ugc/sponsored, snippet verbatim. The row renders on the two
  // language homes only (Issue #1466), so both homes must carry it exactly once
  // and no inner page may.
  it("carries the Vibe Coding Gallery badge in the footer badge row, on en and zh (Issue #1602)", () => {
    const badgeHref = "https://vibecoding.gallery/?utm_source=badge&amp;utm_medium=referral";
    const badge = `<a href="${badgeHref}" target="_blank" rel="noopener"><img src="https://vibecoding.gallery/badges/vcg-en-light.svg" alt="Vibe Coding Gallery · Built with AI" width="240" height="72" /></a>`;
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the Vibe Coding Gallery badge must ship exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      // The official snippet carries target/rel="noopener" and nothing that
      // makes the link uncrawlable: that is what the gallery verifies.
      expect(tag, `${output}: the Vibe Coding Gallery backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the badge must keep the official target and rel`)
        .toContain('target="_blank" rel="noopener"');
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the badge belongs in the badge track`).toContain(badge);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain("vibecoding.gallery");
    }
  });

  // Issue #1605: kitoolsheute.com, theaitoolsindex.com and launchelion.com each
  // returned the official `badgeHtml` from their submit_tool API on 2026-11-29,
  // and each re-checks the draft on a schedule against the initial HTML of the
  // submitted homepage. So all three snippets ship verbatim and dofollow in the
  // shared track — the row renders on the two homes only (Issue #1466), which is
  // exactly the page set the directories verify.
  it("carries the KI Tools Heute, The AI Tools Index and Launchelion badges in the footer badge row, on en and zh (Issue #1605)", () => {
    const badges = [
      {
        name: "KI Tools Heute",
        href: "https://kitoolsheute.com",
        snippet: '<a href="https://kitoolsheute.com" target="_blank" rel="noopener"><img src="https://kitoolsheute.com/api/badge" alt="Vorgestellt auf KI Tools Heute" width="239" height="64" /></a>',
      },
      {
        name: "The AI Tools Index",
        href: "https://theaitoolsindex.com",
        snippet: '<a href="https://theaitoolsindex.com" target="_blank" rel="noopener"><img src="https://theaitoolsindex.com/api/badge" alt="Featured on The AI Tools Index" width="269" height="64" /></a>',
      },
      {
        name: "Launchelion",
        href: "https://launchelion.com",
        snippet: '<a href="https://launchelion.com" target="_blank" rel="noopener"><img src="https://launchelion.com/api/badge" alt="Featured on Launchelion" width="229" height="64" /></a>',
      },
    ];
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      for (const { name, href, snippet } of badges) {
        const occurrences = footer.split(snippet).length - 1;
        expect(occurrences, `${output}: the ${name} badge must ship its official snippet exactly once in the footer`)
          .toBe(1);
        expect(track, `${output}: the ${name} badge belongs in the badge track`).toContain(snippet);
        const tag = footerAnchorTag(footer, href);
        // The official snippets carry target/rel="noopener" only, so nothing
        // marks the backlink uncrawlable: that is what the directories verify.
        expect(tag, `${output}: the ${name} backlink must be dofollow`)
          .not.toMatch(/nofollow|ugc|sponsored/);
        expect(tag, `${output}: the ${name} badge must keep the official target and rel`)
          .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      }
      // The ticket fixes the order, so a later badge does not reshuffle them.
      const positions = badges.map(({ snippet }) => footer.indexOf(snippet));
      expect(positions, `${output}: the three badges ship in ticket order`)
        .toEqual([...positions].sort((a, b) => a - b));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toMatch(/kitoolsheute\.com|theaitoolsindex\.com|launchelion\.com/);
    }
  });

  // Issue #1611: openi.cn's submission page asks for a link back to the site
  // before a listing is submitted, and gives the anchor verbatim — site root,
  // link text "OpenI AI时代", no rel. Keep it byte-identical and dofollow; the
  // row renders on the two language homes only (Issue #1466), exactly the page
  // set the directory verifies.
  it("carries the OpenI text backlink in the footer badge row, on en and zh (Issue #1611)", () => {
    const anchor = '<a href="https://openi.cn/" target="_blank">OpenI AI时代</a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(anchor).length - 1;
      expect(occurrences, `${output}: the OpenI backlink must ship exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, "https://openi.cn/");
      // The official snippet carries no rel at all: that is what makes it
      // dofollow, and it keeps the anchor identical to openi.cn's snippet.
      expect(tag, `${output}: the OpenI backlink must be dofollow`)
        .toBe(anchor.slice(0, anchor.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the backlink belongs in the badge track`).toContain(anchor);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain('href="https://openi.cn/"');
    }
  });

  // Issue #1610: whatsthebigdata.com hands out this badge on its submit page
  // (verified 2026-12-08) and requires it on the listed homepage — snippet
  // verbatim, attributes unchanged, dofollow: no nofollow/ugc/sponsored. The row
  // renders on the two language homes only (Issue #1466), which is exactly the
  // page set the directory checks.
  it("carries the Whatsthebigdata badge in the footer badge row, on en and zh (Issue #1610)", () => {
    const badgeHref = "https://whatsthebigdata.com/ai-tools/";
    const badge = '<a href="https://whatsthebigdata.com/ai-tools/" target="_blank" rel="noopener" title="Whatsthebigdata AI Tools Directory"><img src="https://whatsthebigdata.com/badges/featured-on-whatsthebigdata-color.png" alt="Whatsthebigdata AI Tools Directory" width="240" style="max-width:100%;height:auto" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the Whatsthebigdata badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      // The official snippet carries none of the uncrawlable rel values; adding
      // one would break the badge's purpose for the listing.
      expect(tag, `${output}: the Whatsthebigdata backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the badge must keep the official anchor attributes`)
        .toBe(badge.slice(0, badge.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the Whatsthebigdata badge belongs in the badge track`).toContain(badge);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain("whatsthebigdata.com");
    }
  });

  // Issue #1612: ai-findr.com's submit page (verified 2026-12-08) states that the
  // free submission requires this exact anchor on the website homepage — href,
  // title and link text verbatim, including the vendor's own "Diresctory"
  // spelling, and no rel that would make the backlink uncrawlable. The row
  // renders on the two language homes only (Issue #1466), exactly the page set
  // the directory verifies.
  it("carries the AI Findr text backlink in the footer badge row, on en and zh (Issue #1612)", () => {
    const anchor = '<a href="https://ai-findr.com/" title="AI Findr Tools Directory">AI Findr Tools Diresctory</a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(anchor).length - 1;
      expect(occurrences, `${output}: the AI Findr backlink must ship exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, "https://ai-findr.com/");
      // The official snippet carries no rel at all: that is what makes it
      // dofollow, and it keeps the anchor identical to ai-findr.com's snippet.
      expect(tag, `${output}: the AI Findr backlink must be dofollow`)
        .toBe(anchor.slice(0, anchor.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the backlink belongs in the badge track`).toContain(anchor);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain('href="https://ai-findr.com/"');
    }
  });

  // Issue #1626: collectai.tools' agent guide (https://collectai.tools/submit.md,
  // checked 2026-12-09) accepts "any normal link to https://collectai.tools" in
  // the server-sent homepage HTML with no nofollow/ugc/sponsored. The example
  // anchor ships verbatim and dofollow; the row renders on the two language
  // homes only (Issue #1466), exactly the page set the directory verifies.
  it("carries the CollectAI text backlink in the footer badge row, on en and zh (Issue #1626)", () => {
    const anchor = '<a href="https://collectai.tools">CollectAI</a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(anchor).length - 1;
      expect(occurrences, `${output}: the CollectAI backlink must ship exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, "https://collectai.tools");
      // The snippet carries no rel at all: that is what makes it dofollow,
      // and it keeps the anchor identical to the guide's example.
      expect(tag, `${output}: the CollectAI backlink must be dofollow`)
        .toBe(anchor.slice(0, anchor.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the backlink belongs in the badge track`).toContain(anchor);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain('href="https://collectai.tools"');
    }
  });

  // Issue #1659: toolso.ai's free listing (https://toolso.ai/submit, checked
  // 2026-12-12) needs a verifiable brand link on the public product homepage —
  // visible and opening Toolso.AI — with no nofollow/ugc/sponsored. The vendor
  // publishes no exact snippet, so the Issue's official minimum anchor ships
  // verbatim; the row renders on the two language homes only (Issue #1466).
  it("carries the Toolso.AI text backlink in the footer badge row, on en and zh (Issue #1659)", () => {
    const anchor = '<a href="https://toolso.ai" target="_blank">Toolso.AI</a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(anchor).length - 1;
      expect(occurrences, `${output}: the Toolso.AI backlink must ship exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, "https://toolso.ai");
      // The anchor carries no rel at all: that is what makes it dofollow,
      // and it keeps the anchor identical to the official minimum link.
      expect(tag, `${output}: the Toolso.AI backlink must be dofollow`)
        .toBe(anchor.slice(0, anchor.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the backlink belongs in the badge track`).toContain(anchor);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain('href="https://toolso.ai"');
    }
  });

  // Issue #1627: aitrustlist.com's free Community Queue requires this backlink
  // badge on the homepage before the free submit (checked 2026-12-09) — snippet
  // verbatim, target/rel="noopener noreferrer" kept, and dofollow: no
  // nofollow/ugc/sponsored. The row renders on the two language homes only
  // (Issue #1466), which is exactly the page set the directory verifies.
  it("carries the AITrustList badge in the footer badge row, on en and zh (Issue #1627)", () => {
    const badgeHref = "https://aitrustlist.com/?utm_source=orbi.build";
    const badge = '<a href="https://aitrustlist.com/?utm_source=orbi.build" target="_blank" rel="noopener noreferrer"><img src="https://aitrustlist.com/badge-light.svg" alt="Featured on AITrustList" style="height: 54px; width: auto;" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the AITrustList badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      // The official snippet carries none of the uncrawlable rel values; adding
      // one would break the backlink the free listing is verified against.
      expect(tag, `${output}: the AITrustList backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the badge must keep the official anchor attributes`)
        .toBe(badge.slice(0, badge.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the AITrustList badge belongs in the badge track`).toContain(badge);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain("aitrustlist.com");
    }
  });

  // Issue #1628: popwebtools.com's free submit (checked 2026-12-09 on
  // https://www.popwebtools.com/submit) requires a backlink to PopWebTools and
  // asks for the URL of the page carrying it. Its badge-code generator hands out
  // this light-theme snippet with target/rel="noopener noreferrer" — official,
  // and dofollow: the nofollow the free listing itself records lives on their
  // side, not in our link. So the snippet ships verbatim and dofollow, and the
  // row renders on the two language homes only (Issue #1466), which is exactly
  // the page set that gets submitted.
  it("carries the PopWebTools badge in the footer badge row, on en and zh (Issue #1628)", () => {
    const badgeHref = "https://www.popwebtools.com";
    const badge = '<a href="https://www.popwebtools.com" target="_blank" rel="noopener noreferrer"><img src="https://www.popwebtools.com/images/featured-badge-light.png" alt="Featured on PopWebTools" width="240" height="86" style="display:block;border:0;" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the PopWebTools badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      // The official snippet carries none of the uncrawlable rel values; adding
      // one would break the backlink the free submit is verified against.
      expect(tag, `${output}: the PopWebTools backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the badge must keep the official anchor attributes`)
        .toBe(badge.slice(0, badge.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the PopWebTools badge belongs in the badge track`).toContain(badge);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain("popwebtools.com");
    }
  });

  // Issue #1640: tools-ai.cn's free submit page (https://www.tools-ai.cn/shoulu/,
  // checked 2026-12-11) states 「请先把本站 AI工具导航 加为友情链接，未加的不予通过。」
  // and shows the example anchor with target/rel="noopener" only — dofollow. The
  // snippet ships verbatim; the row renders on the two language homes only
  // (Issue #1466), exactly the page set the directory verifies.
  it("carries the tools-ai.cn text backlink in the footer badge row, on en and zh (Issue #1640)", () => {
    const anchor = '<a href="https://www.tools-ai.cn" target="_blank" rel="noopener">AI工具导航</a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(anchor).length - 1;
      expect(occurrences, `${output}: the tools-ai.cn backlink must ship exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, "https://www.tools-ai.cn");
      // The snippet carries target/rel="noopener" and none of the uncrawlable
      // rel values, so the directory's check sees a dofollow link.
      expect(tag, `${output}: the tools-ai.cn backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the backlink must keep the official anchor attributes`)
        .toBe(anchor.slice(0, anchor.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the backlink belongs in the badge track`).toContain(anchor);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain('href="https://www.tools-ai.cn"');
    }
  });

  // Issue #1641: launchedink.com's free submit (checked 2026-12-11) requires its
  // linked badge and accepts followed links, so the official snippet ships
  // without its rel="nofollow" — href, image, alt and width verbatim — and
  // dofollow: no nofollow/ugc/sponsored. The row renders on the two language
  // homes only (Issue #1466), which is the page set the directory checks.
  it("carries the LaunchedInk badge in the footer badge row, on en and zh (Issue #1641)", () => {
    const badgeHref = "https://launchedink.com/directory/";
    const badge = '<a href="https://launchedink.com/directory/"><img src="https://launchedink.com/brand/launchedink/launchedink-badge-directory-yellow.svg" width="240" alt="Find us on LaunchedInk — The Flash Book"></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the LaunchedInk badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      // The snippet carries no rel at all: that is what makes it dofollow, and
      // it keeps the anchor identical to the official snippet minus nofollow.
      expect(tag, `${output}: the LaunchedInk backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the badge must keep the official anchor`)
        .toBe(badge.slice(0, badge.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the LaunchedInk badge belongs in the badge track`).toContain(badge);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain("launchedink.com");
    }
  });

  // Issue #1651: essa mamdani's coding agents directory listed Orbi on 2026-10-28 and
  // its maintainer asked for a mention of the profile (https://essamamdani.com/coding-agents/orbi,
  // checked 2026-12-12 live and indexable). The snippet is a plain text link with no
  // rel at all — that is what makes it dofollow — so it ships verbatim. The row
  // renders on the two language homes only (Issue #1466), the page set asked for.
  it("carries the Essa Mamdani coding agents directory text backlink in the footer badge row, on en and zh (Issue #1651)", () => {
    const anchor = '<a href="https://essamamdani.com/coding-agents/orbi">Coding Agents Directory by Essa Mamdani</a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(anchor).length - 1;
      expect(occurrences, `${output}: the Essa Mamdani backlink must ship exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, "https://essamamdani.com/coding-agents/orbi");
      // The snippet carries no rel at all: adding one would turn the followed
      // mention the directory asked for into an uncrawlable link.
      expect(tag, `${output}: the Essa Mamdani backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the backlink must keep the snippet's anchor attributes`)
        .toBe(anchor.slice(0, anchor.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the backlink belongs in the badge track`).toContain(anchor);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain("essamamdani.com");
    }
  });

  // Issue #1660: buildway.cc's free listing (https://buildway.cc/tools/submit,
  // checked 2026-12-12) states "Backlink to our site is required" and hands out
  // the plain text link below. Its own copy-code template keeps target only —
  // adding one of the uncrawlable rel values would break the backlink the free
  // listing is verified against — so the snippet ships verbatim and dofollow.
  // The row renders on the two language homes only (Issue #1466), which is
  // exactly the page set that gets submitted.
  it("carries the BuildWay text backlink in the footer badge row, on en and zh (Issue #1660)", () => {
    const anchor = '<a href="https://buildway.cc" target="_blank">BuildWay</a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(anchor).length - 1;
      expect(occurrences, `${output}: the BuildWay backlink must ship exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, "https://buildway.cc");
      // The snippet carries target only: adding rel="nofollow"/ugc/sponsored
      // would turn the backlink the free listing verifies into an uncrawlable one.
      expect(tag, `${output}: the BuildWay backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the backlink must keep the official anchor attributes`)
        .toBe(anchor.slice(0, anchor.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the backlink belongs in the badge track`).toContain(anchor);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain('href="https://buildway.cc"');
    }
  });

  // Issue #1679: whatstrending.ai accepted Orbi's free submission on 2026-12-13
  // and hands out the badge below from its submit flow; the listing goes live
  // once the badge is on the site. The snippet carries no rel at all: that is
  // what makes the backlink dofollow, and it keeps the anchor identical to the
  // official snippet (adding nofollow/ugc/sponsored would break the check).
  // The row renders on the two language homes only (Issue #1466), which is
  // exactly the page set they check.
  it("carries the whatstrending.ai badge in the footer badge row, on en and zh (Issue #1679)", () => {
    const badgeHref = "https://whatstrending.ai/apps#app-156";
    const badge = `<a href="${badgeHref}"><img src="https://whatstrending.ai/badge/app/156.svg" alt="Listed on whatstrending.ai" width="196" height="40"></a>`;
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the whatstrending.ai badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      // The official snippet carries no rel at all: that is what makes it
      // dofollow, and it keeps the anchor identical to the vendor's snippet.
      expect(tag, `${output}: the whatstrending.ai backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the badge must keep the official anchor attributes`)
        .toBe(badge.slice(0, badge.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the badge belongs in the badge track`).toContain(badge);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain("whatstrending.ai");
    }
  });

  // Issue #1691: TechTrendin's free listing requires the official "Featured on
  // TechTrendin" badge on the site first; the listing then verifies the backlink
  // automatically. The official snippet carries no rel at all: that is what makes
  // the backlink dofollow, and the anchor/image attributes ship verbatim.
  // The row renders on the two language homes only (Issue #1466).
  it("carries the techtrendin.com badge in the footer badge row, on en and zh (Issue #1691)", () => {
    const badgeHref = "https://www.techtrendin.com";
    const badge = `<a href="${badgeHref}" target="_blank"><img src="https://www.techtrendin.com/badges/featured-light.png" alt="Featured on TechTrendin" width="176" height="53" /></a>`;
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the techtrendin.com badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      expect(tag, `${output}: the techtrendin.com backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the badge must keep the official anchor attributes`)
        .toBe(badge.slice(0, badge.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the badge belongs in the badge track`).toContain(badge);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain("techtrendin.com");
    }
  });

  // Issue #1701: Gappsy holds Orbi's free listing until its daily crawler finds
  // the official "Find us on Gappsy" dark badge on the site; the snippet carries
  // rel="noopener" only, so the backlink is dofollow, and the snippet ships
  // verbatim. The row renders on the two language homes only (Issue #1466).
  it("carries the gappsy.com badge in the footer badge row, on en and zh (Issue #1701)", () => {
    const badgeHref = "https://www.gappsy.com/tools/orbi-2/?utm_source=gappsy_badge&amp;utm_medium=referral&amp;utm_campaign=listed";
    const badge = `<a href="${badgeHref}" target="_blank" rel="noopener" title="Find us on Gappsy"><img src="https://www.gappsy.com/badges/gappsy-find-us-dark.svg" alt="Find us on Gappsy" width="136" height="52" style="display:inline-block;width:136px;height:52px;border:0;" /></a>`;
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the gappsy.com badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      expect(tag, `${output}: the gappsy.com backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the badge must keep the official anchor attributes`)
        .toBe(badge.slice(0, badge.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the badge belongs in the badge track`).toContain(badge);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain("gappsy.com");
    }
  });

  // Issue #1713: nine directory badges whose free listings wait on this badge
  // being on the homepage; every official snippet ships verbatim and dofollow
  // (no nofollow/ugc/sponsored). The row renders on the two language homes only.
  it("carries the nine directory badges in the footer badge row, on en and zh (Issue #1713)", () => {
    const badges = [
      {
        name: "FWFW",
        href: "https://fwfw.app/item/orbi",
        snippet: '<a href="https://fwfw.app/item/orbi" target="_blank"><img src="https://fwfw.app/badge-white.svg" width="250" height="54" alt="Featured on FWFW" /></a>',
      },
      {
        name: "Toolkit Index",
        href: "https://toolkitindex.com/products/orbi",
        snippet: '<a href="https://toolkitindex.com/products/orbi"><img src="https://toolkitindex.com/assets/images/badge.png" alt="Listed on Toolkit Index" height="54"></a>',
      },
      {
        name: "Beam Tools",
        href: "https://beamtools.com/tool/orbi",
        snippet: '<a href="https://beamtools.com/tool/orbi"><img src="https://beamtools.com/assets/images/badge.png" alt="Listed on Beam Tools" height="54"></a>',
      },
      {
        name: "Acid Tools",
        href: "https://acidtools.com/ai/orbi",
        snippet: '<a href="https://acidtools.com/ai/orbi"><img src="https://acidtools.com/assets/images/badge.png" alt="Listed on Acid Tools" height="54"></a>',
      },
      {
        name: "KittyLaunch",
        href: "https://kittylaunch.com/p/orbi?utm_source=badge",
        snippet: '<a href="https://kittylaunch.com/p/orbi?utm_source=badge" target="_blank" rel="noopener"><img src="https://kittylaunch.com/api/public/badges/launch_badge.svg?style=pill&amp;theme=light" width="296" alt="Orbi, Verified by KittyLaunch" data-kittylaunch-badge="1" /></a>',
      },
      {
        name: "ToastLaunch",
        href: "https://toastlaunch.com/products/orbi",
        snippet: '<a href="https://toastlaunch.com/products/orbi" data-toastlaunch="orbi"><img src="https://toastlaunch.com/badges/live/orbi/light.svg" alt="Featured on ToastLaunch" height="54"></a>',
      },
      {
        name: "Next Launch",
        href: "https://nextlaunch.io/projects/orbi",
        snippet: '<a href="https://nextlaunch.io/projects/orbi" target="_blank" title="Featured on Next Launch"><img src="https://nextlaunch.io/images/badges/nextlaunch-badge-light.svg" alt="Featured on Next Launch" style="width: 175px; height: auto;" /></a>',
      },
      {
        name: "FindAIforWork",
        href: "https://findaiforwork.com/tools/orbi",
        snippet: '<a href="https://findaiforwork.com/tools/orbi"><img src="https://findaiforwork.com/badges/listed-on-find-ai-for-work.svg?v=20261119-1" alt="Listed on FindAIforWork" width="200" height="54"></a>',
      },
      {
        name: "SaaS Tools Dir",
        href: "https://saastoolsdir.com/product/orbi",
        snippet: '<a href="https://saastoolsdir.com/product/orbi"><img src="https://saastoolsdir.com/assets/images/badge.png" alt="Listed on SaaS Tools Dir" height="54"></a>',
      },
    ];
    const gappsyIndex = `https://www.gappsy.com/tools/orbi-2/?utm_source=gappsy_badge&amp;utm_medium=referral&amp;utm_campaign=listed`;
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      let previous = gappsyIndex ? footer.indexOf(gappsyIndex) : -1;
      for (const { name, href, snippet } of badges) {
        const occurrences = footer.split(snippet).length - 1;
        expect(occurrences, `${output}: the ${name} badge must ship its official snippet exactly once in the footer`)
          .toBe(1);
        const tag = footerAnchorTag(footer, href);
        expect(tag, `${output}: the ${name} backlink must be dofollow`)
          .not.toMatch(/nofollow|ugc|sponsored/);
        expect(tag, `${output}: the ${name} badge must keep the official anchor attributes`)
          .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
        expect(track, `${output}: the ${name} badge belongs in the badge track`).toContain(snippet);
        const position = footer.indexOf(snippet);
        expect(position, `${output}: the ${name} badge must follow the previous badge`).toBeGreaterThan(previous);
        previous = position;
      }
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      for (const { name, href } of badges) {
        expect(html, `${output}: an inner page carries no ${name} badge-row backlink`)
          .not.toContain(href);
      }
    }
  });

  // Issue #1724: three directory badges whose free listings wait on this badge
  // being on the homepage; every official snippet ships verbatim and dofollow
  // (no nofollow/ugc/sponsored). The row renders on the two language homes only.
  it("carries the tool0.org, submithunt.com and saasdirectory.dev badges in the footer badge row, on en and zh (Issue #1724)", () => {
    const badges = [
      {
        name: "Tool0",
        href: "https://tool0.org",
        snippet: '<a target="_blank" href="https://tool0.org"><img src="https://tool0.org/theme/nav001/default/style/submit_badge_light.svg" alt="Featured on tool0.org" height="54"></a>',
      },
      {
        name: "SubmitHunt",
        href: "https://www.submithunt.com",
        snippet: '<a href="https://www.submithunt.com" target="_blank"><img src="https://www.submithunt.com/badge-light.svg" alt="Featured on Submit Hunt" width="240" height="66" /></a>',
      },
      {
        name: "SaaS Directory",
        href: "https://saasdirectory.dev/tool/orbi",
        snippet: '<a href="https://saasdirectory.dev/tool/orbi" target="_blank" rel="noopener noreferrer"><img src="https://saasdirectory.dev/badge-featured-light.svg" alt="Featured on SaaS Directory" width="133" height="36" /></a>',
      },
    ];
    const lastExisting = "https://saastoolsdir.com/product/orbi";
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      let previous = footer.indexOf(lastExisting);
      for (const { name, href, snippet } of badges) {
        const occurrences = footer.split(snippet).length - 1;
        expect(occurrences, `${output}: the ${name} badge must ship its official snippet exactly once in the footer`)
          .toBe(1);
        const tag = footerAnchorTag(footer, href);
        expect(tag, `${output}: the ${name} backlink must be dofollow`)
          .not.toMatch(/nofollow|ugc|sponsored/);
        expect(tag, `${output}: the ${name} badge must keep the official anchor attributes`)
          .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
        expect(track, `${output}: the ${name} badge belongs in the badge track`).toContain(snippet);
        const position = footer.indexOf(snippet);
        expect(position, `${output}: the ${name} badge must follow the previous badge`).toBeGreaterThan(previous);
        previous = position;
      }
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      for (const { name, href } of badges) {
        expect(html, `${output}: an inner page carries no ${name} badge-row backlink`)
          .not.toContain(href);
      }
    }
  });

  // Issue #1730: the official DodoLaunch light-theme badge, verified by the
  // directory against the homepage's initial HTML; the snippet ships verbatim
  // and dofollow (no rel attribute, no nofollow/ugc/sponsored). The row renders
  // on the two language homes only.
  it("carries the DodoLaunch badge in the footer badge row, on en and zh (Issue #1730)", () => {
    const href = "https://dodolaunch.com/p/orbi?ref=badge";
    const snippet = '<a href="https://dodolaunch.com/p/orbi?ref=badge" target="_blank"><img src="https://dodolaunch.com/badge/orbi?theme=light&type=launched" alt="Orbi on DodoLaunch" width="200" height="54" /></a>';
    const lastExisting = "https://saasdirectory.dev/tool/orbi";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://dodolaunch.com/p/orbi?ref=badge"');
      expect(html).toContain('src="https://dodolaunch.com/badge/orbi?theme=light&type=launched"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the DodoLaunch badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the DodoLaunch backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the DodoLaunch badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the DodoLaunch badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the DodoLaunch badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no DodoLaunch badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1732: the official WebSoftReview badge; free inclusion requires the
  // badge on the homepage first, then verification. The snippet ships verbatim
  // and dofollow (rel="noopener" only, no nofollow/ugc/sponsored). The row
  // renders on the two language homes only.
  it("carries the WebSoftReview badge in the footer badge row, on en and zh (Issue #1732)", () => {
    const href = "https://websoftreview.com";
    const snippet = '<a href="https://websoftreview.com" target="_blank" rel="noopener"><img src="https://websoftreview.com/badge.svg" alt="Listed on WebSoftReview" width="200" height="54" /></a>';
    const lastExisting = "https://dodolaunch.com/p/orbi?ref=badge";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://websoftreview.com"');
      expect(html).toContain('src="https://websoftreview.com/badge.svg"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the WebSoftReview badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the WebSoftReview backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the WebSoftReview badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the WebSoftReview badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the WebSoftReview badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no WebSoftReview badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1733: the official Ai Tool Finder (aitoolfinder.com) badge from
  // https://www.aitoolfinder.com/submit.php; the snippet ships verbatim (double
  // slash in the image path included) and dofollow (no rel attribute). The
  // directory requires the badge before its free listing. The row renders on
  // the two language homes only.
  it("carries the aitoolfinder.com badge in the footer badge row, on en and zh (Issue #1733)", () => {
    const href = "https://www.aitoolfinder.com/";
    const snippet = '<a target="_blank" href="https://www.aitoolfinder.com/"><img src="https://www.aitoolfinder.com//function/badge-generator.php?type=0&amp;theme=light&amp;domain=www.aitoolfinder.com" alt="#1 Product on www.aitoolfinder.com" height="84"></a>';
    const lastExisting = "https://websoftreview.com";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://www.aitoolfinder.com/"');
      expect(html).toContain('src="https://www.aitoolfinder.com//function/badge-generator.php?type=0&amp;theme=light&amp;domain=www.aitoolfinder.com"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the Ai Tool Finder badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the Ai Tool Finder backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the Ai Tool Finder badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the Ai Tool Finder badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the Ai Tool Finder badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no Ai Tool Finder badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1734: the official SaaSRove light-theme badge from
  // https://saasrove.com/badge; the snippet ships verbatim and dofollow
  // (rel="noopener" only, no nofollow/ugc/sponsored). The free listing is not
  // submitted yet and requires this visible badge. The row renders on the two
  // language homes only.
  it("carries the SaaSRove badge in the footer badge row, on en and zh (Issue #1734)", () => {
    const href = "https://saasrove.com";
    const snippet = '<a href="https://saasrove.com" target="_blank" rel="noopener"><img src="https://saasrove.com/light.svg" alt="Featured on SaaSRove" width="160" height="48" /></a>';
    const lastExisting = "https://www.aitoolfinder.com/";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://saasrove.com"');
      expect(html).toContain('src="https://saasrove.com/light.svg"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the SaaSRove badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the SaaSRove backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the SaaSRove badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the SaaSRove badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the SaaSRove badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no SaaSRove badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1750: the official Startup OG badge from its submit flow
  // (https://startupog.com/submit-your-product), verbatim and dofollow
  // (rel="noopener" only, no nofollow/ugc/sponsored). Free inclusion requires
  // the badge on the homepage first, then verification. The row renders on the
  // two language homes only.
  it("carries the Startup OG badge in the footer badge row, on en and zh (Issue #1750)", () => {
    const href = "https://startupog.com";
    const snippet = '<a href="https://startupog.com" target="_blank" rel="noopener"><img src="https://startupog.com/startupog-badge-wide-light.webp" alt="Featured on StartupOG" width="250" height="54" /></a>';
    const lastExisting = "https://saasrove.com";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://startupog.com"');
      expect(html).toContain('src="https://startupog.com/startupog-badge-wide-light.webp"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the Startup OG badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the Startup OG backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the Startup OG badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the Startup OG badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the Startup OG badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no Startup OG badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1752: the official OpenAIToolsHub badge from
  // https://www.openaitoolshub.org/submit, verbatim and dofollow (no rel
  // attribute, no nofollow/ugc/sponsored). Free inclusion requires the badge on
  // the site first. The row renders on the two language homes only.
  it("carries the OpenAIToolsHub badge in the footer badge row, on en and zh (Issue #1752)", () => {
    const href = "https://www.openaitoolshub.org/directory";
    const snippet = '<a href="https://www.openaitoolshub.org/directory" target="_blank"><img src="https://www.openaitoolshub.org/badges/oath-badge.svg" alt="Listed on OpenAIToolsHub" width="180" height="48"></a>';
    const lastExisting = "https://startupog.com";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://www.openaitoolshub.org/directory"');
      expect(html).toContain('src="https://www.openaitoolshub.org/badges/oath-badge.svg"');
      expect(html).toContain('alt="Listed on OpenAIToolsHub"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the OpenAIToolsHub badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the OpenAIToolsHub backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the OpenAIToolsHub badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the OpenAIToolsHub badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the OpenAIToolsHub badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no OpenAIToolsHub badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1753: the official Brick Launch (bricklaun.ch) badge from
  // https://bricklaun.ch/badge (checked 2026-12-24), verbatim and dofollow
  // (rel="noopener" only, no nofollow/ugc/sponsored). Free inclusion requires
  // the badge on the site first, then submission. The row renders on the two
  // language homes only.
  it("carries the Brick Launch badge in the footer badge row, on en and zh (Issue #1753)", () => {
    const href = "https://bricklaun.ch";
    const snippet = '<a href="https://bricklaun.ch" target="_blank" rel="noopener"> <img src="https://bricklaun.ch/badge/brick-launch-badge-a-light.svg" alt="Featured on Brick Launch" width="140" height="54" /> </a>';
    const lastExisting = "https://startupog.com";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://bricklaun.ch"');
      expect(html).toContain('src="https://bricklaun.ch/badge/brick-launch-badge-a-light.svg"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the Brick Launch badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the Brick Launch backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the Brick Launch badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the Brick Launch badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the Brick Launch badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no Brick Launch badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1754: the official AI Dreamhub (aidreamhub.com) badge from
  // https://aidreamhub.com/badge (checked 2026-12-24), verbatim and dofollow
  // (rel="noopener" only, no nofollow/ugc/sponsored). Free inclusion requires
  // the badge on the site first. The row renders on the two language homes only.
  it("carries the AI Dreamhub badge in the footer badge row, on en and zh (Issue #1754)", () => {
    const href = "https://aidreamhub.com";
    const snippet = '<a href="https://aidreamhub.com" target="_blank" rel="noopener"> <img src="https://aidreamhub.com/api/badge" alt="Featured on AI Dreamhub" width="200" height="54" /> </a>';
    const lastExisting = "https://bricklaun.ch/badge/brick-launch-badge-a-light.svg";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://aidreamhub.com"');
      expect(html).toContain('src="https://aidreamhub.com/api/badge"');
      expect(html).toContain('alt="Featured on AI Dreamhub"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the AI Dreamhub badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the AI Dreamhub backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the AI Dreamhub badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the AI Dreamhub badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the AI Dreamhub badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no AI Dreamhub badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1771: the official RightAI (right-ai.com) backlink from
  // https://right-ai.com/submit (checked 2026-12-25), verbatim including the
  // site's spelling "Diresctory" and dofollow (no rel attribute, no
  // nofollow/ugc/sponsored). Free inclusion requires the backlink on the site.
  // The row renders on the two language homes only.
  it("carries the RightAI backlink in the footer badge row, on en and zh (Issue #1771)", () => {
    const href = "https://right-ai.com/";
    const snippet = '<a href="https://right-ai.com/" title="RightAI Tools Directory">RightAI Tools Diresctory</a>';
    const lastExisting = "https://aidreamhub.com/api/badge";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://right-ai.com/"');
      expect(html).toContain(">RightAI Tools Diresctory</a>");
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the RightAI backlink must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the RightAI backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the RightAI backlink must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the RightAI backlink belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the RightAI backlink must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no RightAI badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1772: the official AiTop10 Tools backlink snippet from
  // https://aitop10.tools/submit (checked 2026-12-25), verbatim and dofollow
  // (no rel attribute, no nofollow/ugc/sponsored). Free inclusion requires the
  // backlink on the site. The row renders on the two language homes only.
  it("carries the AiTop10 Tools backlink in the footer badge row, on en and zh (Issue #1772)", () => {
    const href = "https://aitop10.tools/";
    const snippet = '<a href="https://aitop10.tools/" target="_blank">AiTop10 Tools</a>';
    const lastExisting = "https://right-ai.com/";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://aitop10.tools/"');
      expect(html).toContain("AiTop10 Tools");
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the AiTop10 Tools backlink must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the AiTop10 Tools backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the AiTop10 Tools backlink must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the AiTop10 Tools backlink belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the AiTop10 Tools backlink must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no AiTop10 Tools badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1773: the official Lovable App badge from https://lovableapp.org/submit
  // (checked 2026-12-25), verbatim and dofollow (rel="noopener noreferrer" only,
  // no nofollow/ugc/sponsored). Free inclusion requires the badge on the homepage.
  // The row renders on the two language homes only (Issue #1466).
  it("carries the Lovable App badge in the footer badge row, on en and zh (Issue #1773)", () => {
    const href = "https://lovableapp.org";
    const snippet = '<a href="https://lovableapp.org" target="_blank" rel="noopener noreferrer"><img src="https://lovableapp.org/lovable-app-badge.svg" width="160" alt="Lovable App Badge" /></a>';
    const lastExisting = "https://aitop10.tools/";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://lovableapp.org"');
      expect(html).toContain("Lovable App Badge");
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the Lovable App badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the Lovable App badge must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the Lovable App badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the Lovable App badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the Lovable App badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no Lovable App badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1780: the official AI Services Index badge from
  // https://aiservicesindex.com/submit (recorded 2026-12-26), verbatim and
  // dofollow (no rel attribute, no nofollow/ugc/sponsored). Free inclusion
  // requires the badge on the homepage footer. The row renders on the two
  // language homes only (Issue #1466).
  it("carries the AI Services Index badge in the footer badge row, on en and zh (Issue #1780)", () => {
    const href = "https://aiservicesindex.com/?ref=badge";
    const snippet = '<a href="https://aiservicesindex.com/?ref=badge" target="_blank"><img src="https://aiservicesindex.com/badge.svg" alt="Featured on AI Services Index" width="200" height="44"></a>';
    const lastExisting = "https://lovableapp.org";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://aiservicesindex.com/?ref=badge"');
      expect(html).toContain("Featured on AI Services Index");
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the AI Services Index badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the AI Services Index backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the AI Services Index badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the AI Services Index badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the AI Services Index badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no AI Services Index badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1781: the official GreatApps (greatapps.net) badge from
  // https://greatapps.net/submit.html (checked 2026-12-26), verbatim and
  // dofollow (rel="noopener" only, no nofollow/ugc/sponsored). Free inclusion
  // requires the badge on the homepage. The row renders on the two language
  // homes only (Issue #1466).
  it("carries the GreatApps badge in the footer badge row, on en and zh (Issue #1781)", () => {
    const href = "https://greatapps.net";
    const snippet = `<a href="https://greatapps.net" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:0.75rem;padding:0.75rem 1.4rem;border-radius:18px;background:linear-gradient(135deg,#ff6154 0%,#ff7a59 45%,#ffa26b 100%);color:#ffffff;text-decoration:none;font-weight:600;font-family:'Inter',sans-serif;letter-spacing:0.01em;box-shadow:0 20px 40px -22px rgba(255,97,84,0.65);"><span style="display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:14px;background:rgba(255,255,255,0.22);box-shadow:inset 0 1px 0 rgba(255,255,255,0.5);color:#ffffff;font-size:1.1rem;font-weight:700;letter-spacing:-0.01em;text-transform:uppercase;font-family:'Inter',sans-serif;">GA</span><span style="display:flex;flex-direction:column;line-height:1.05;"><span style="font-size:0.75rem;letter-spacing:0.16em;text-transform:uppercase;opacity:0.82;">Featured on</span><span style="font-size:1.05rem;font-weight:700;">GreatApps.net</span></span></a>`;
    const lastExisting = "https://aiservicesindex.com/?ref=badge";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://greatapps.net"');
      expect(html).toContain("GreatApps.net");
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the GreatApps badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the GreatApps badge must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the GreatApps badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the GreatApps badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the GreatApps badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no GreatApps badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1782: the official Boosted (boosted.jawuil.dev) badge from
  // https://boosted.jawuil.dev/submit/ (recorded 2026-12-26), verbatim and
  // dofollow (no rel attribute, no nofollow/ugc/sponsored). Free inclusion
  // requires the badge on the site. The row renders on the two language
  // homes only (Issue #1466).
  it("carries the Boosted badge in the footer badge row, on en and zh (Issue #1782)", () => {
    const href = "https://boosted.jawuil.dev";
    const snippet = `<a href="https://boosted.jawuil.dev" target="_blank"><img src="https://boosted.jawuil.dev/badges/badge0-dark.svg" alt="Featured on Boosted" width="200" height="54"></a>`;
    const lastExisting = "https://greatapps.net";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://boosted.jawuil.dev"');
      expect(html).toContain('src="https://boosted.jawuil.dev/badges/badge0-dark.svg"');
      expect(html).toContain('alt="Featured on Boosted"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the Boosted badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the Boosted badge must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the Boosted badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the Boosted badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the Boosted badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no Boosted badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1783: the official AITevon (aitevon.com) Featured light badge from
  // https://aitevon.com/submit (recorded 2026-12-26), verbatim and dofollow
  // (no rel attribute, no nofollow/ugc/sponsored). Free submission requires
  // the badge on the site. The row renders on the two language homes only (Issue #1466).
  it("carries the AITevon badge in the footer badge row, on en and zh (Issue #1783)", () => {
    const href = "https://aitevon.com";
    const snippet = '<a href="https://aitevon.com" target="_blank" title="Featured on AITevon"><img src="https://aitevon.com/badges/aitevon-featured-light.svg" alt="Featured on AITevon" width="170" height="54"></a>';
    const lastExisting = "https://boosted.jawuil.dev";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://aitevon.com"');
      expect(html).toContain('src="https://aitevon.com/badges/aitevon-featured-light.svg"');
      expect(html).toContain("Featured on AITevon");
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the AITevon badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the AITevon backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the AITevon badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the AITevon badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the AITevon badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no AITevon badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1784: the official Penguin Startup (penguinstartup.com) badge from
  // https://penguinstartup.com/startup/orbi (recorded 2026-12-26), verbatim and
  // dofollow (no rel attribute, no nofollow/ugc/sponsored). The listing's link
  // becomes dofollow once the badge is in the footer. The row renders on the
  // two language homes only (Issue #1466).
  it("carries the Penguin Startup badge in the footer badge row, on en and zh (Issue #1784)", () => {
    const href = "https://penguinstartup.com/startup/orbi?ref=badge";
    const snippet = '<a href="https://penguinstartup.com/startup/orbi?ref=badge" target="_blank"><img src="https://penguinstartup.com/badge.svg" alt="Featured on Penguin Startup" width="200" height="44"></a>';
    const lastExisting = "https://aitevon.com";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://penguinstartup.com/startup/orbi?ref=badge"');
      expect(html).toContain('src="https://penguinstartup.com/badge.svg"');
      expect(html).toContain("Featured on Penguin Startup");
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the Penguin Startup badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the Penguin Startup backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the Penguin Startup badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the Penguin Startup badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the Penguin Startup badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no Penguin Startup badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1800: the official GetBannerBid badge from
  // https://getbannerbid.com/directory (recorded 2026-12-27), verbatim and
  // dofollow (rel="noopener" only, no nofollow/ugc/sponsored). Free inclusion
  // requires the badge on the site. The row renders on the two language homes
  // only (Issue #1466).
  it("carries the GetBannerBid badge in the footer badge row, on en and zh (Issue #1800)", () => {
    const href = "https://getbannerbid.com/directory";
    const snippet = '<a href="https://getbannerbid.com/directory" target="_blank" rel="noopener"><img src="https://getbannerbid.com/badges/listed-light.svg" alt="Listed on GetBannerBid" width="200" height="54"></a>';
    const lastExisting = "https://penguinstartup.com/startup/orbi?ref=badge";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://getbannerbid.com/directory"');
      expect(html).toContain('src="https://getbannerbid.com/badges/listed-light.svg"');
      expect(html).toContain("Listed on GetBannerBid");
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the GetBannerBid badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the GetBannerBid backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the GetBannerBid badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the GetBannerBid badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the GetBannerBid badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no GetBannerBid badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1801: the official VaneTools badge from vanetools.com/submit (recorded
  // 2026-12-27), verbatim including the directory's own
  // rel="nofollow noopener noreferrer" (the badge tier becomes dofollow once
  // verified). The row renders on the two language homes only (Issue #1466).
  it("carries the VaneTools badge in the footer badge row, on en and zh (Issue #1801)", () => {
    const href = "https://vanetools.com/?utm_source=badge&utm_medium=verified";
    const snippet = '<a href="https://vanetools.com/?utm_source=badge&utm_medium=verified" rel="nofollow noopener noreferrer" target="_blank"><img src="https://vanetools.com/badges/listed-on-vanetools-light.svg" alt="Listed on VaneTools" width="220" height="60"></a>';
    const lastExisting = "https://getbannerbid.com/directory";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://vanetools.com/?utm_source=badge&utm_medium=verified"');
      expect(html).toContain('src="https://vanetools.com/badges/listed-on-vanetools-light.svg"');
      expect(html).toContain('alt="Listed on VaneTools"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the VaneTools badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the VaneTools badge must keep the directory's official rel`)
        .toContain('rel="nofollow noopener noreferrer"');
      expect(tag, `${output}: the VaneTools badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the VaneTools badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the VaneTools badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no VaneTools badge-row backlink`)
        .not.toContain("vanetools.com");
    }
  });

  // Issue #1808: the official TheSaaSDir badge from
  // https://thesaasdir.com/submit/?tier=free (checked 2026-12-28), verbatim
  // with rel="dofollow" (no nofollow/ugc/sponsored). The free listing goes live
  // once this badge is on the site. The row renders on the two language homes
  // only (Issue #1466).
  it("carries the TheSaaSDir badge in the footer badge row, on en and zh (Issue #1808)", () => {
    const href = "https://thesaasdir.com/product/orbi?ref=badge";
    const snippet = '<a href="https://thesaasdir.com/product/orbi?ref=badge" rel="dofollow"><img src="https://thesaasdir.com/badge/orbi.svg" alt="Featured on TheSaaSDir" width="160" height="44"></a>';
    const lastExisting = "https://vanetools.com/?utm_source=badge&utm_medium=verified";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://thesaasdir.com/product/orbi?ref=badge"');
      expect(html).toContain('src="https://thesaasdir.com/badge/orbi.svg"');
      expect(html).toContain('alt="Featured on TheSaaSDir"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the TheSaaSDir badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the TheSaaSDir backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the TheSaaSDir badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the TheSaaSDir badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the TheSaaSDir badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no TheSaaSDir badge-row backlink`)
        .not.toContain("thesaasdir.com");
    }
  });

  // Issue #1809: the official TheDevToolsDir badge from
  // https://thedevtoolsdir.com/submit/?tier=free (checked 2026-12-28),
  // verbatim and dofollow (rel="dofollow", no nofollow/ugc/sponsored). The free
  // listing goes live once this badge is on the site. The row renders on the
  // two language homes only (Issue #1466).
  it("carries the TheDevToolsDir badge in the footer badge row, on en and zh (Issue #1809)", () => {
    const href = "https://thedevtoolsdir.com/product/orbi?ref=badge";
    const snippet = '<a href="https://thedevtoolsdir.com/product/orbi?ref=badge" rel="dofollow"><img src="https://thedevtoolsdir.com/badge/orbi.svg" alt="Featured on TheDevToolsDir" width="160" height="44"></a>';
    const lastExisting = "https://vanetools.com/?utm_source=badge&utm_medium=verified";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://thedevtoolsdir.com/product/orbi?ref=badge"');
      expect(html).toContain('src="https://thedevtoolsdir.com/badge/orbi.svg"');
      expect(html).toContain('alt="Featured on TheDevToolsDir"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the TheDevToolsDir badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the TheDevToolsDir backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the TheDevToolsDir badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the TheDevToolsDir badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the TheDevToolsDir badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no TheDevToolsDir badge-row backlink`)
        .not.toContain(href);
    }
  });

  // Issue #1810: the official ToolDirs light badge from
  // https://tooldirs.com/pricing (checked 2026-12-28), verbatim and dofollow
  // (rel="noopener noreferrer", no nofollow/ugc/sponsored). The free listing
  // requires the badge in the footer. The row renders on the two language
  // homes only (Issue #1466).
  it("carries the ToolDirs badge in the footer badge row, on en and zh (Issue #1810)", () => {
    const href = "https://tooldirs.com";
    const snippet = '<a href="https://tooldirs.com" target="_blank" rel="noopener noreferrer"><img src="https://tooldirs.com/badge/badge_light.svg" alt="Featured on ToolDirs" width="200" height="54" loading="lazy" class="hover:opacity-80 transition-opacity"/></a>';
    const lastExisting = "https://thedevtoolsdir.com/product/orbi?ref=badge";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://tooldirs.com"');
      expect(html).toContain('src="https://tooldirs.com/badge/badge_light.svg"');
      expect(html).toContain('alt="Featured on ToolDirs"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the ToolDirs badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the ToolDirs backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the ToolDirs badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the ToolDirs badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the ToolDirs badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(lastExisting));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no ToolDirs badge-row backlink`)
        .not.toContain(href);
    }
  });


  // Issue #1817: the official AIToolsDirectory.si badge from
  // https://aitoolsdirectory.si/submit.php (checked 2026-12-29), verbatim and
  // dofollow (rel="noopener" only, no nofollow/ugc/sponsored). The free listing
  // requires the badge by 2027-01-05. The row renders on the two language homes
  // only (Issue #1466).
  it("carries the AIToolsDirectory.si badge in the footer badge row, on en and zh (Issue #1817)", () => {
    const href = "https://aitoolsdirectory.si";
    const snippet = "<a href=\"https://aitoolsdirectory.si\" target=\"_blank\" rel=\"noopener\" style=\"display:inline-flex;align-items:center;gap:9px;padding:7px 11px; border:2px solid #e7e5e4;border-radius:10px; background:linear-gradient(135deg,#fafaf9,#ffffff); text-decoration:none;font-family:system-ui,sans-serif; box-shadow:0 2px 5px rgba(0,0,0,.05);\"> <span style=\"display:flex;align-items:center;justify-content:center; width:30px;height:30px;flex-shrink:0;border-radius:8px; background:#ccfbf1;color:#0d9488;\"> <svg width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"currentColor\"> <path d=\"M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z\"/> </svg> </span> <span style=\"display:flex;flex-direction:column;gap:1px;line-height:1.3;\"> <span style=\"font-size:11px;font-weight:600;letter-spacing:1px;color:#78716c;\">FEATURED ON</span> <span style=\"font-size:13px;font-weight:750;color:#0d9488;white-space:nowrap;\">AIToolsDirectory.si</span> </span> </a>";
    const lastExisting = "https://tooldirs.com";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://aitoolsdirectory.si"');
      expect(html).toContain('AIToolsDirectory.si');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the AIToolsDirectory.si badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the AIToolsDirectory.si backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the AIToolsDirectory.si badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the AIToolsDirectory.si badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the AIToolsDirectory.si badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(`href="${lastExisting}"`));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no AIToolsDirectory.si badge-row backlink`)
        .not.toContain("aitoolsdirectory.si");
    }
  });

  // Issue #1819: the official SaaS Cubes light badge from
  // https://saascubes.com/backlink (checked 2026-12-29), verbatim and dofollow
  // (rel="noopener" only, no nofollow/ugc/sponsored). The free listing is
  // published only after this badge is on the homepage. The row renders on the
  // two language homes only (Issue #1466).
  it("carries the SaaS Cubes badge in the footer badge row, on en and zh (Issue #1819)", () => {
    const href = "https://saascubes.com";
    const snippet = '<a href="https://saascubes.com" rel="noopener" title="Listed on SaaS Cubes"><img src="https://saascubes.com/images/badges/badge-light.png" alt="Listed on SaaS Cubes" width="175" height="54" /></a>';
    const lastExisting = "https://aitoolsdirectory.si";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://saascubes.com"');
      expect(html).toContain('src="https://saascubes.com/images/badges/badge-light.png"');
      expect(html).toContain('alt="Listed on SaaS Cubes"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the SaaS Cubes badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the SaaS Cubes backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the SaaS Cubes badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the SaaS Cubes badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the SaaS Cubes badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(`href="${lastExisting}"`));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no SaaS Cubes badge-row backlink`)
        .not.toContain("saascubes.com");
    }
  });

  // Issue #1843: the AI Toolz Dir (aitoolzdir.com) badge was removed —
  // the directory rejected Orbi (it only lists AI tools). Neither home links
  // to it.
  it("carries no AI Toolz Dir badge on en or zh (Issue #1843)", () => {
    for (const [output, html] of shipped) {
      expect(html, `${output}: no page links to aitoolzdir.com`).not.toContain("aitoolzdir.com");
    }
  });

  // Issue #1826: the official Approved Tools (approved.tools) badge from the
  // submission record (2026-12-30), verbatim and dofollow (no rel attribute,
  // no nofollow/ugc/sponsored). The badge in the footer gives a dofollow
  // listing. The row renders on the two language homes only (Issue #1466).
  it("carries the Approved Tools badge in the footer badge row, on en and zh (Issue #1826)", () => {
    const href = "https://approved.tools/orbi.build/";
    const snippet = '<a href="https://approved.tools/orbi.build/" target="_blank"><img src="https://approved.tools/badge/orbi.build.svg" alt="Approved on approved.tools" width="200" height="54"></a>';
    const lastExisting = "https://saascubes.com";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://approved.tools/orbi.build/"');
      expect(html).toContain('src="https://approved.tools/badge/orbi.build.svg"');
      expect(html).toContain('alt="Approved on approved.tools"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the Approved Tools badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the Approved Tools backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the Approved Tools badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the Approved Tools badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the Approved Tools badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(`href="${lastExisting}"`));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no Approved Tools badge-row backlink`)
        .not.toContain("approved.tools");
    }
  });

  // Issue #1827: the official Submitby (submitby.ai) badge from the
  // submission record (2026-12-30), verbatim and dofollow (no rel attribute,
  // no nofollow/ugc/sponsored). The snippet keeps its data-submitby attribute.
  // The row renders on the two language homes only (Issue #1466).
  it("carries the Submitby badge in the footer badge row, on en and zh (Issue #1827)", () => {
    const href = "https://submitby.ai/projects/44643a2c-dcc9-4c2b-8030-0bf177210052";
    const snippet = '<a href="https://submitby.ai/projects/44643a2c-dcc9-4c2b-8030-0bf177210052" data-submitby="02878c56855ca74018bc876ae2e79c53639d5eee818b5cce38e428045dd6d0d9"><img src="https://submitby.ai/badges/chip-light.svg" alt="Listed on submitby.ai" width="128" height="28" /></a>';
    const lastExisting = "https://approved.tools/orbi.build/";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://submitby.ai/projects/44643a2c-dcc9-4c2b-8030-0bf177210052"');
      expect(html).toContain('src="https://submitby.ai/badges/chip-light.svg"');
      expect(html).toContain('alt="Listed on submitby.ai"');
      expect(html).toContain('data-submitby="02878c56855ca74018bc876ae2e79c53639d5eee818b5cce38e428045dd6d0d9"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the Submitby badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the Submitby backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the Submitby badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the Submitby badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the Submitby badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(`href="${lastExisting}"`));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no Submitby badge-row backlink`)
        .not.toContain("submitby.ai");
    }
  });

  // Issue #1828: the official Vantaige.io badge from the submission record
  // (2026-12-30), verbatim and dofollow (rel="noopener" only, no
  // nofollow/ugc/sponsored). The free listing requires the badge on the site.
  // The row renders on the two language homes only (Issue #1466).
  it("carries the Vantaige.io badge in the footer badge row, on en and zh (Issue #1828)", () => {
    const href = "https://vantaige.io/?utm_source=badge&utm_medium=embed";
    const snippet = '<a href="https://vantaige.io/?utm_source=badge&utm_medium=embed" target="_blank" rel="noopener"><img src="https://vantaige.io/badges/vantaige-featured-badge-dark-1200x400.webp" alt="Featured on Vantaige.io" width="360" height="120"></a>';
    const lastExisting = "https://submitby.ai/projects/44643a2c-dcc9-4c2b-8030-0bf177210052";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://vantaige.io/?utm_source=badge&utm_medium=embed"');
      expect(html).toContain('src="https://vantaige.io/badges/vantaige-featured-badge-dark-1200x400.webp"');
      expect(html).toContain('alt="Featured on Vantaige.io"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the Vantaige.io badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the Vantaige.io backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the Vantaige.io badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the Vantaige.io badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the Vantaige.io badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(`href="${lastExisting}"`));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no Vantaige.io badge-row backlink`)
        .not.toContain("vantaige.io");
    }
  });

  // Issue #1829: the official AITOOLIST (aitoolist.com) badge from the
  // submission record (2026-12-30), verbatim and dofollow (no rel attribute,
  // no nofollow/ugc/sponsored). The free listing requires the badge on the
  // site before submission. The row renders on the two language homes only
  // (Issue #1466).
  it("carries the AITOOLIST badge in the footer badge row, on en and zh (Issue #1829)", () => {
    const href = "https://www.aitoolist.com/";
    const snippet = '<a href="https://www.aitoolist.com/" title="AITOOLIST"><img src="https://www.aitoolist.com/badge.svg" alt="Listed on AITOOLIST" width="114" height="44" /></a>';
    const lastExisting = "https://vantaige.io/?utm_source=badge&utm_medium=embed";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://www.aitoolist.com/"');
      expect(html).toContain('src="https://www.aitoolist.com/badge.svg"');
      expect(html).toContain('alt="Listed on AITOOLIST"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the AITOOLIST badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the AITOOLIST backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the AITOOLIST badge must keep the official anchor attributes`)
        .toBe(snippet.slice(0, snippet.indexOf(">") + 1));
      expect(track, `${output}: the AITOOLIST badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the AITOOLIST badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(`href="${lastExisting}"`));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no AITOOLIST badge-row backlink`)
        .not.toContain("aitoolist.com");
    }
  });

  // Issue #1843: the BasedTools (basedtools.ai) badge was removed — its site
  // carries a large amount of adult content, so orbi.build does not link to
  // it. Neither home links to it.
  it("carries no BasedTools badge on en or zh (Issue #1843)", () => {
    for (const [output, html] of shipped) {
      expect(html, `${output}: no page links to basedtools.ai`).not.toContain("basedtools.ai");
    }
  });

  // Issue #1835: the official DivvLaunches (divvlaunches.com) badge from
  // https://divvlaunches.com/badge (2026-12-30), verbatim and dofollow (no rel
  // attribute, no nofollow/ugc/sponsored). The free listing requires the badge
  // on the site before submission. The row renders on the two language homes
  // only (Issue #1466).
  it("carries the DivvLaunches badge in the footer badge row, on en and zh (Issue #1835)", () => {
    const href = "https://www.divvlaunches.com";
    const snippet = '<a href="https://www.divvlaunches.com" aria-label="Featured on DivvLaunches">\n          <img src="https://www.divvlaunches.com/badges/divvlaunches-featured-light.svg" alt="Featured on DivvLaunches" width="248" height="54">\n        </a>';
    const previousBadge = "https://www.aitoolist.com/";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://www.divvlaunches.com"');
      expect(html).toContain('src="https://www.divvlaunches.com/badges/divvlaunches-featured-light.svg"');
      expect(html).toContain('alt="Featured on DivvLaunches"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the DivvLaunches badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the DivvLaunches backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the DivvLaunches badge must keep the official anchor attributes`)
        .toBe('<a href="https://www.divvlaunches.com" aria-label="Featured on DivvLaunches">');
      expect(track, `${output}: the DivvLaunches badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the DivvLaunches badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(previousBadge));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no DivvLaunches badge-row backlink`)
        .not.toContain("divvlaunches.com");
    }
  });

  // Issue #1836: the official AI Tool Center (aitoolcenter.com) backlink from
  // https://aitoolcenter.com/submit (2026-12-30), verbatim and dofollow (no rel
  // attribute, no nofollow/ugc/sponsored). The free listing requires the link on
  // the site before submission. The row renders on the two language homes only
  // (Issue #1466).
  it("carries the AI Tool Center backlink in the footer badge row, on en and zh (Issue #1836)", () => {
    const href = "https://aitoolcenter.com/";
    const snippet = '<a href="https://aitoolcenter.com/" title="AI Tool Center">AI Tool Center</a>';
    const previousBadge = "https://www.divvlaunches.com";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://aitoolcenter.com/"');
      expect(html).toContain('title="AI Tool Center"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the AI Tool Center backlink must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the AI Tool Center backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the AI Tool Center link must keep the official anchor attributes`)
        .toBe('<a href="https://aitoolcenter.com/" title="AI Tool Center">');
      expect(track, `${output}: the AI Tool Center link belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the AI Tool Center link must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(previousBadge));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no AI Tool Center badge-row backlink`)
        .not.toContain("aitoolcenter.com");
    }
  });

  // Issue #1848: the official AILaunchRadar (ailaunchradar.com) badge from
  // https://ailaunchradar.com/submit (checked 2026-12-31), verbatim and dofollow
  // (rel="noopener" only, no nofollow/ugc/sponsored). The free listing requires
  // this badge on the site before submission. The row renders on the two
  // language homes only (Issue #1466).
  it("carries the AILaunchRadar badge in the footer badge row, on en and zh (Issue #1848)", () => {
    const badgeHref = "https://ailaunchradar.com/";
    const snippet = '<a href="https://ailaunchradar.com/" target="_blank" rel="noopener"><img src="https://ailaunchradar.com/badge/featured-light.svg" alt="Featured on AILaunchRadar" width="208" height="54"></a>';
    const previousBadge = "https://aitoolcenter.com/";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://ailaunchradar.com/"');
      expect(html).toContain('alt="Featured on AILaunchRadar"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the AILaunchRadar badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      expect(tag, `${output}: the AILaunchRadar backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the AILaunchRadar link must keep the official anchor attributes`)
        .toBe('<a href="https://ailaunchradar.com/" target="_blank" rel="noopener">');
      expect(track, `${output}: the AILaunchRadar badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the AILaunchRadar badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(previousBadge));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no AILaunchRadar badge-row backlink`)
        .not.toContain("ailaunchradar.com");
    }
  });


  // Issue #1849: the official SubmitAI (submitai.tools) badge from the submit
  // page's own generator (checked 2026-12-31), verbatim and dofollow (no rel
  // attribute, no nofollow/ugc/sponsored). The free listing requires the badge
  // in the server-rendered homepage HTML. The row renders on the two language
  // homes only (Issue #1466).
  it("carries the SubmitAI badge in the footer badge row, on en and zh (Issue #1849)", () => {
    const href = "https://submitai.tools";
    const snippet = '<a href="https://submitai.tools" target="_blank"><img src="https://submitai.tools/badge.svg" alt="Launched on SubmitAI" width="220" height="56" /></a>';
    const previousBadge = "https://aitoolcenter.com/";
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://submitai.tools"');
      expect(html).toContain('src="https://submitai.tools/badge.svg"');
      expect(html).toContain('alt="Launched on SubmitAI"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the SubmitAI badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, href);
      expect(tag, `${output}: the SubmitAI backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the SubmitAI badge must keep the official anchor attributes`)
        .toBe('<a href="https://submitai.tools" target="_blank">');
      expect(track, `${output}: the SubmitAI badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the SubmitAI badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf(previousBadge));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no SubmitAI badge-row backlink`)
        .not.toContain("submitai.tools");
    }
  });

  // Issue #1852: the official Zeniteq (zeniteq.com) listing badge from
  // https://www.zeniteq.com/tools/submit (checked 2027-01-01), verbatim and
  // dofollow (rel="noopener" only, no nofollow/ugc/sponsored). The free listing
  // requires this badge on the site before submission. The row renders on the
  // two language homes only (Issue #1466).
  it("carries the Zeniteq badge in the footer badge row, on en and zh (Issue #1852)", () => {
    const badgeHref = "https://www.zeniteq.com/tools";
    const snippet = '<a href="https://www.zeniteq.com/tools" target="_blank" rel="noopener"><img src="https://www.zeniteq.com/api/tools/badge.svg?variant=listed&theme=light" alt="Listed on Zeniteq AI Tools" width="200" height="50" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://www.zeniteq.com/tools"');
      expect(html).toContain('src="https://www.zeniteq.com/api/tools/badge.svg?variant=listed&theme=light"');
      expect(html).toContain('alt="Listed on Zeniteq AI Tools"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the Zeniteq badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      expect(tag, `${output}: the Zeniteq backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the Zeniteq badge must keep the official anchor attributes`)
        .toBe('<a href="https://www.zeniteq.com/tools" target="_blank" rel="noopener">');
      expect(track, `${output}: the Zeniteq badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the Zeniteq badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf("https://submitai.tools"));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no Zeniteq badge-row backlink`)
        .not.toContain("zeniteq.com");
    }
  });

  // Issue #1854: the official LaunchPigeon (launchpigeon.com) listing badge
  // from the LaunchPigeon submission record (2027-01-01), verbatim and
  // dofollow (no rel attribute, no nofollow/ugc/sponsored). Orbi's listing
  // link is dofollow only while this badge is on orbi.build. The row renders
  // on the two language homes only (Issue #1466).
  it("carries the LaunchPigeon badge in the footer badge row, on en and zh (Issue #1854)", () => {
    const badgeHref = "https://launchpigeon.com/p/orbi?ref=badge";
    const snippet = '<a href="https://launchpigeon.com/p/orbi?ref=badge" target="_blank" title="Orbi on LaunchPigeon"><img src="https://launchpigeon.com/badge/orbi.svg" alt="Orbi on LaunchPigeon" width="250" height="54" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://launchpigeon.com/p/orbi?ref=badge"');
      expect(html).toContain('src="https://launchpigeon.com/badge/orbi.svg"');
      expect(html).toContain('alt="Orbi on LaunchPigeon"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the LaunchPigeon badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      expect(tag, `${output}: the LaunchPigeon backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the LaunchPigeon badge must keep the official anchor attributes`)
        .toBe('<a href="https://launchpigeon.com/p/orbi?ref=badge" target="_blank" title="Orbi on LaunchPigeon">');
      expect(track, `${output}: the LaunchPigeon badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the LaunchPigeon badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf("https://www.zeniteq.com/tools"));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no LaunchPigeon badge-row backlink`)
        .not.toContain("launchpigeon.com");
    }
  });

  // Issue #1856: the official Not Backed by YC (notbackedbyyc.com) listing
  // badge from https://notbackedbyyc.com/submit (checked 2027-01-01), verbatim
  // and dofollow (rel="noopener" only, no nofollow/ugc/sponsored). The free
  // listing requires the badge in the server-rendered homepage HTML. The row
  // renders on the two language homes only (Issue #1466).
  it("carries the Not Backed by YC badge in the footer badge row, on en and zh (Issue #1856)", () => {
    const badgeHref = "https://notbackedbyyc.com/companies/orbi-build";
    const snippet = '<a href="https://notbackedbyyc.com/companies/orbi-build" target="_blank" rel="noopener">\n          <img\n            src="https://notbackedbyyc.com/badge/not-backed-by-yc.svg"\n            alt="Not Backed by YC"\n            width="132"\n            height="54"\n          />\n        </a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://notbackedbyyc.com/companies/orbi-build"');
      expect(html).toContain('src="https://notbackedbyyc.com/badge/not-backed-by-yc.svg"');
      expect(html).toContain('alt="Not Backed by YC"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the Not Backed by YC badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      expect(tag, `${output}: the Not Backed by YC backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the Not Backed by YC badge must keep the official anchor attributes`)
        .toBe('<a href="https://notbackedbyyc.com/companies/orbi-build" target="_blank" rel="noopener">');
      expect(track, `${output}: the Not Backed by YC badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the Not Backed by YC badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf("https://launchpigeon.com/p/orbi?ref=badge"));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no Not Backed by YC badge-row backlink`)
        .not.toContain("notbackedbyyc.com");
    }
  });

  // Issue #1862: the official EveryAI (every-ai.com) launch-day badge from the
  // "Orbi is live on EveryAI" email (2027-01-02), verbatim and dofollow (no rel
  // attribute, no nofollow/ugc/sponsored). EveryAI's free listing link is nofollow
  // until this badge links back, then dofollow. The row renders on the two
  // language homes only (Issue #1466).
  it("carries the EveryAI badge in the footer badge row, on en and zh (Issue #1862)", () => {
    const badgeHref = "https://every-ai.com/tool/orbi-u9qyikz0/?upvote=1";
    const snippet = '<a href="https://every-ai.com/tool/orbi-u9qyikz0/?upvote=1" target="_blank"><img src="https://api.every-ai.com/badge/u9qyikz0lkimsq5kea1tk3co3q1b97yb.svg?style=live" alt="Orbi is live on EveryAI" width="250" height="54"></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://every-ai.com/tool/orbi-u9qyikz0/?upvote=1"');
      expect(html).toContain('src="https://api.every-ai.com/badge/u9qyikz0lkimsq5kea1tk3co3q1b97yb.svg?style=live"');
      expect(html).toContain('alt="Orbi is live on EveryAI"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the EveryAI badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      expect(tag, `${output}: the EveryAI backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the EveryAI badge must keep the official anchor attributes`)
        .toBe('<a href="https://every-ai.com/tool/orbi-u9qyikz0/?upvote=1" target="_blank">');
      expect(track, `${output}: the EveryAI badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the EveryAI badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf("https://notbackedbyyc.com/companies/orbi-build"));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no EveryAI badge-row backlink`)
        .not.toContain("every-ai.com");
    }
  });

  // Issue #1859: the official AI Website Directory (aiwebsitedirectory.com)
  // listing badge from https://aiwebsitedirectory.com/submit (checked
  // 2027-01-02), verbatim and dofollow (rel="noopener" only, no
  // nofollow/ugc/sponsored). The free listing requires this badge in the
  // server-rendered homepage HTML. The row renders on the two language homes
  // only (Issue #1466).
  it("carries the AI Website Directory badge in the footer badge row, on en and zh (Issue #1859)", () => {
    const badgeHref = "https://aiwebsitedirectory.com";
    const snippet = '<a href="https://aiwebsitedirectory.com" target="_blank" rel="noopener"><img src="https://aiwebsitedirectory.com/badges/launched-on-aiwd-dark.svg" alt="Launched on AI Website Directory" height="44" style="height:44px;width:auto;" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://aiwebsitedirectory.com"');
      expect(html).toContain('src="https://aiwebsitedirectory.com/badges/launched-on-aiwd-dark.svg"');
      expect(html).toContain('alt="Launched on AI Website Directory"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the AI Website Directory badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      expect(tag, `${output}: the AI Website Directory backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the AI Website Directory badge must keep the official anchor attributes`)
        .toBe('<a href="https://aiwebsitedirectory.com" target="_blank" rel="noopener">');
      expect(track, `${output}: the AI Website Directory badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the AI Website Directory badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf("https://every-ai.com/tool/orbi-u9qyikz0/?upvote=1"));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no AI Website Directory badge-row backlink`)
        .not.toContain("aiwebsitedirectory.com");
    }
  });

  // Issue #1861: the official ALL AI Tool Hub (allaitoolhub.com) listing badge
  // copied verbatim from the readonly badge textarea on
  // https://allaitoolhub.com/submit (checked 2027-01-02). It has no rel
  // attribute, so the backlink is dofollow. The free listing is reviewed only
  // while this badge is on the site; the badge sits in the server-rendered
  // footer on the two language homes (Issue #1466).
  it("carries the ALL AI Tool Hub badge in the footer badge row, on en and zh (Issue #1861)", () => {
    const badgeHref = "https://allaitoolhub.com";
    const snippet = '<a href="https://allaitoolhub.com" target="_blank"><img src="https://allaitoolhub.com/img/badge-featured.svg" alt="Featured on ALL AI Tool Hub" width="220" height="56"></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://allaitoolhub.com"');
      expect(html).toContain('src="https://allaitoolhub.com/img/badge-featured.svg"');
      expect(html).toContain('alt="Featured on ALL AI Tool Hub"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the ALL AI Tool Hub badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      expect(tag, `${output}: the ALL AI Tool Hub backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the ALL AI Tool Hub badge must keep the official anchor attributes`)
        .toBe('<a href="https://allaitoolhub.com" target="_blank">');
      expect(track, `${output}: the ALL AI Tool Hub badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the ALL AI Tool Hub badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf("https://aiwebsitedirectory.com"));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no ALL AI Tool Hub badge-row backlink`)
        .not.toContain("allaitoolhub.com");
    }
  });

  // Issue #1860: the official AIBeat (aibeat.dev) listing badge from
  // https://www.aibeat.dev/submit (checked 2027-01-02), verbatim with the
  // official rel="nofollow noopener noreferrer" preserved. AIBeat accepts
  // nofollow badges; the nofollow applies only to our outgoing badge link.
  // The free listing requires the badge in the server-rendered homepage HTML.
  // The row renders on the two language homes only (Issue #1466).
  it("carries the AIBeat badge in the footer badge row, on en and zh (Issue #1860)", () => {
    const badgeHref = "https://aibeat.dev";
    const snippet = '<a href="https://aibeat.dev" target="_blank" rel="nofollow noopener noreferrer" aria-label="Discover AIBeat"><img src="https://aibeat.dev/badges/discover-aibeat.svg" alt="Discover AIBeat" width="180" height="48" loading="lazy" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(html).toContain('href="https://aibeat.dev"');
      expect(html).toContain('src="https://aibeat.dev/badges/discover-aibeat.svg"');
      expect(html).toContain('alt="Discover AIBeat"');
      const footer = footerRegion(html);
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(footer.split(snippet).length - 1, `${output}: the AIBeat badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      expect(tag, `${output}: the AIBeat badge must keep the official rel attributes`)
        .toContain('rel="nofollow noopener noreferrer"');
      expect(tag, `${output}: the AIBeat badge must keep the official anchor attributes`)
        .toBe('<a href="https://aibeat.dev" target="_blank" rel="nofollow noopener noreferrer" aria-label="Discover AIBeat">');
      expect(track, `${output}: the AIBeat badge belongs in the badge track`).toContain(snippet);
      expect(footer.indexOf(snippet), `${output}: the AIBeat badge must follow the previous badge`)
        .toBeGreaterThan(footer.indexOf("https://allaitoolhub.com"));
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no AIBeat badge-row backlink`)
        .not.toContain("aibeat.dev");
    }
  });

  // Issue #1693: AI Tool Hunt (aitoolhunt.best) offers the official dark badge
  // on https://aitoolhunt.best/badge as an optional way to speed up review of
  // Orbi's pending free submission. The snippet carries no rel at all: that is
  // what makes the backlink dofollow, and the snippet ships verbatim.
  // The row renders on the two language homes only (Issue #1466).
  it("carries the aitoolhunt.best badge in the footer badge row, on en and zh (Issue #1693)", () => {
    const badgeHref = "https://aitoolhunt.best";
    const badge = `<a href="${badgeHref}" target="_blank" title="Featured on AI Tool Hunt"><img src="https://aitoolhunt.best/badge.svg" alt="Featured on AI Tool Hunt" width="220" height="54" /></a>`;
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the aitoolhunt.best badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      expect(tag, `${output}: the aitoolhunt.best backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the badge must keep the official anchor attributes`)
        .toBe(badge.slice(0, badge.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the badge belongs in the badge track`).toContain(badge);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain("aitoolhunt.best");
    }
  });

  // Issue #1694: the official BaiPiaoJi "Verified Free Tier on BaiPiaoJi" badge
  // snippet from https://baipiaoji.com/submit; placing it on the homepage and
  // verifying upgrades the free listing to dofollow. The snippet ships verbatim
  // with rel="noopener" only (no nofollow/ugc/sponsored).
  // The row renders on the two language homes only (Issue #1466).
  it("carries the baipiaoji.com badge in the footer badge row, on en and zh (Issue #1694)", () => {
    const badgeHref = "https://baipiaoji.com/?utm_source=partner_badge";
    const badge = `<a href="${badgeHref}" rel="noopener">Verified Free Tier on BaiPiaoJi</a>`;
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the baipiaoji.com badge must ship its official snippet exactly once in the footer`)
        .toBe(1);
      const tag = footerAnchorTag(footer, badgeHref);
      expect(tag, `${output}: the baipiaoji.com backlink must be dofollow`)
        .not.toMatch(/nofollow|ugc|sponsored/);
      expect(tag, `${output}: the badge must keep the official anchor attributes`)
        .toBe(badge.slice(0, badge.indexOf(">") + 1));
      const track = footer.match(/<div class="footer-badges-track"[\s\S]*?<\/div>\s*<\/div>/)?.[0] ?? "";
      expect(track, `${output}: the badge belongs in the badge track`).toContain(badge);
    }
    for (const [output, html] of shipped) {
      if (output === "index.html" || output === "zh/index.html") continue;
      expect(html, `${output}: an inner page carries no badge-row backlink`)
        .not.toContain("baipiaoji.com");
    }
  });

  // Issue #1466: the directory badge row stays on the two language homes, so the
  // remaining pages pay no backlink to any directory. The assertion derives the
  // row's links from the shipped home footers — never a hand-kept page list — and
  // walks every other page under public/, so a page added later is covered
  // without touching this test.
  it("keeps the directory badge row on the language homes only (Issue #1466)", async () => {
    const HOMES = ["index.html", "zh/index.html"];
    const badgeRow = (html) =>
      footerRegion(html).match(/<nav class="footer-friends"[\s\S]*?<\/nav>/)?.[0] ?? "";
    const badgeHrefs = new Set(
      HOMES.flatMap((output) =>
        [...badgeRow(shipped.get(output)).matchAll(/<a\b[^>]*\shref="([^"]*)"/g)].map((match) => match[1])
      )
    );
    // Non-vacuity guard: an empty set would make the "no row link" loop below
    // pass on anything.
    expect(badgeHrefs.size, "the home footer badge row must ship its directory links").toBeGreaterThan(3);

    for (const output of HOMES) {
      const footer = footerRegion(shipped.get(output));
      expect(footer, `${output}: the home keeps the footer badge row`).toContain('class="footer-friends"');
      expect(footer, `${output}: the home keeps the badge strip`).toContain("data-footer-badges-track");
    }

    const listHtml = async (dir, prefix = "") => {
      const files = [];
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) files.push(...(await listHtml(join(dir, entry.name), `${prefix}${entry.name}/`)));
        else if (entry.name.endsWith(".html")) files.push(`${prefix}${entry.name}`);
      }
      return files;
    };
    const others = (await listHtml(join(ROOT, "public"))).filter((output) => !HOMES.includes(output));
    expect(others.length, "the build must ship more than the two homes").toBeGreaterThan(10);
    for (const output of others) {
      const footer = footerRegion(await readFile(join(ROOT, "public", output), "utf8"));
      expect(footer, `${output}: an inner page still ships the footer badge row`).not.toContain("footer-friends");
      expect(footer, `${output}: an inner page still ships the badge strip`).not.toContain("footer-badges");
      // Directory links only: the row's one internal link (the ToolPilot badge
      // page) shares its href with the footer's language switch on that page,
      // and the row's own absence above already covers it.
      const leaked = [...badgeHrefs].filter(
        (href) => /^https?:\/\//.test(href) && footer.includes(`href="${href}"`)
      );
      expect(leaked, `${output}: an inner page footer still links the badge row's ${leaked.join(", ")}`).toEqual([]);
    }
  });

  // Issue #1332: BetterLaunch features Orbi on its product page and hands out
  // the badge for the site footer, so the shared badge track carries the embed
  // once on each language's home page — with the file's own 196x72 box, which
  // the footer rule then renders at its 28px mark without squashing it.
  it("carries the BetterLaunch featured badge in the footer, on en and zh (Issue #1332)", () => {
    const badge = '<a href="https://betterlaunch.app/p/orbi" target="_blank" rel="noopener noreferrer">'
      + '<img src="https://betterlaunch.app/api/badges/orbi?kind=featured&amp;theme=light&amp;v=4" alt="Orbi" width="196" height="72" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the BetterLaunch badge must ship exactly once in the footer`)
        .toBe(1);
    }
  });

  // Issue #1337: IndieLaunch publishes Orbi on its own product page, so the
  // footer badge opens that page instead of the directory home. Image and its
  // 200x54 box stay as they were; the link is the only thing that moves.
  it("points the IndieLaunch footer badge at the Orbi product page, on en and zh (Issue #1337)", () => {
    const badge = '<a href="https://indielaunch.dev/products/orbi?ref=badge" target="_blank" rel="noopener">'
      + '<img src="https://indielaunch.dev/badges/indielaunch-light.svg" alt="Featured on IndieLaunch" width="200" height="54" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the IndieLaunch badge must ship exactly once in the footer`)
        .toBe(1);
    }
  });

  // Issue #1429: Builtbyindies verifies the badge from the server-rendered
  // page before it moves Orbi's launch earlier, so the shared badge track
  // ships the embed once on each language's home page — the link and the image
  // URL verbatim from the directory's snippet, in the file's own 250x60 box.
  it("carries the BuiltByIndies badge in the footer, on en and zh (Issue #1429)", () => {
    const badge = '<a href="https://builtbyindies.com/products/orbi?utm_source=badge&amp;utm_medium=embed&amp;utm_campaign=live" target="_blank" rel="noopener noreferrer">'
      + '<img src="https://builtbyindies.com/badge/fc534ac5-27de-42de-ad1e-078f3151c36e.svg" alt="BuiltByIndies" width="250" height="60" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the BuiltByIndies badge must ship exactly once in the footer`)
        .toBe(1);
      expect(footerAnchorTag(footer, "https://builtbyindies.com/products/orbi"), `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
    }
  });

  // Issue #1435: LaunchOnIt's crawler reads the server-rendered home page and
  // flips Orbi's directory entry from nofollow to dofollow once it finds this
  // badge, so the embed ships verbatim from the vendor snippet (link and image
  // URL unchanged, the & escaped as &amp;) in the file's own 151x48 box — and
  // stays crawlable.
  it("carries the LaunchOnIt featured badge in the footer, on en and zh (Issue #1435)", () => {
    const badge = '<a href="https://launchon.it/products/orbi" target="_blank" rel="noopener noreferrer" title="Orbi - Featured on LaunchOnIt">'
      + '<img src="https://launchon.it/api/badge/orbi?theme=light&amp;size=md&amp;type=featured" alt="Orbi - Featured on LaunchOnIt" width="151" height="48"></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the LaunchOnIt badge must ship exactly once in the footer`)
        .toBe(1);
      expect(footerAnchorTag(footer, "https://launchon.it/products/orbi"), `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
    }
  });

  // Issue #1454: LaunchScaler's free listing opens 2026-12-08 and its badge page
  // (Credential / Dark / Outlined) hands out an embed whose /v/ link answers 307
  // to the listing — verified on the live endpoints 2026-11-24. The shared strip
  // ships that snippet once on each language's home page: the file's own 272x58
  // box, the supplied alt text, and a crawlable link.
  it("carries the LaunchScaler badge in the footer, on en and zh (Issue #1454)", () => {
    // footerAnchorTag matches the opening tag by its whole href, closing quote
    // included, so the shared href carries the token and the utm parameters:
    // a prefix such as ".../v/orbi.build" would find nothing and the
    // crawlability assertion would pass on an empty string.
    const badgeHref = "https://www.launchscaler.com/v/orbi.build?t=8gvNeULtSOXxahIHWo9fbQhqkWhZGca_5d9Uo7sTIO4&amp;utm_source=badge&amp;utm_medium=referral";
    const badge = `<a href="${badgeHref}" target="_blank" rel="noopener">`
      + '<img src="https://www.launchscaler.com/api/badge/orbi.build/image?theme=dark&amp;variant=credential&amp;tone=outline" alt="Orbi on LaunchScaler" width="272" height="58" loading="lazy"></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the LaunchScaler badge must ship exactly once in the footer`)
        .toBe(1);
      const anchor = footerAnchorTag(footer, badgeHref);
      expect(anchor, `${output}: the LaunchScaler badge anchor must be found by its href`)
        .toContain("launchscaler.com/v/orbi.build");
      expect(anchor, `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
    }
  });

  // TheDevToolsIndex is the same series as the already-live TheDevToolsList,
  // TheMicroSaaSDir and TheAIToolsDir badges. Its official /badge/orbi.svg is
  // 182x46 (viewBox 0 0 182 46, 1306 bytes, checked 2026-11-25) and the
  // shared strip ships that snippet once on each language's home page, with
  // a crawlable dofollow link to /product/orbi?ref=badge.
  it("carries the TheDevToolsIndex badge in the footer, on en and zh", () => {
    const badge = '<a href="https://thedevtoolsindex.com/product/orbi?ref=badge" rel="dofollow">'
      + '<img src="https://thedevtoolsindex.com/badge/orbi.svg" alt="Featured on TheDevToolsIndex" width="182" height="46"></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the TheDevToolsIndex badge must ship exactly once in the footer`)
        .toBe(1);
      expect(footerAnchorTag(footer, "https://thedevtoolsindex.com/product/orbi?ref=badge"), `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
    }
  });

  // PeplioHUB (listing id 10123, orbi-growth #1701) publishes an official
  // badge at /wp-json/pepliohub/v1/badge/10123, 250x56 (viewBox 0 0 250 56,
  // 724 bytes, checked 2026-11-25). Shipping it on the live footer is what
  // the directory uses for priority review. The shared strip ships that
  // snippet once on each language's home page.
  it("carries the PeplioHUB badge in the footer, on en and zh", () => {
    const badge = '<a href="https://peplio.com/pepliohub/?tool=10123" target="_blank" title="Featured on PeplioHUB">'
      + '<img src="https://peplio.com/wp-json/pepliohub/v1/badge/10123" alt="Featured on PeplioHUB" width="250" height="56"></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the PeplioHUB badge must ship exactly once in the footer`)
        .toBe(1);
      expect(footerAnchorTag(footer, "https://peplio.com/pepliohub/?tool=10123"), `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
    }
  });

  // SwipeToLaunch free listing goes live only after the official badge is
  // found in the server-rendered homepage HTML and "Check my site" is pressed
  // at /badge/orbi. The official snippet is 220x48 (viewBox 0 0 220 48, 9357
  // bytes, checked 2026-11-26). The shared strip ships that snippet once on
  // each language's home page, with rel="noopener" only (no nofollow).
  it("carries the SwipeToLaunch badge in the footer, on en and zh", () => {
    const badge = '<a href="https://swipetolaunch.com/p/orbi?ref=badge" target="_blank" rel="noopener">'
      + '<img src="https://swipetolaunch.com/api/badge/orbi" alt="Featured on SwipeToLaunch" width="220" height="48" loading="lazy" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the SwipeToLaunch badge must ship exactly once in the footer`)
        .toBe(1);
      expect(footerAnchorTag(footer, "https://swipetolaunch.com/p/orbi?ref=badge"), `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
    }
  });

  // ShapelessAI (orbi-growth #1760) lists Orbi at /ai-tools/orbi as pending
  // until the server-rendered homepage carries a followed link to that
  // listing whose visible text includes "ShapelessAI". The official card
  // snippet (checked 2026-11-27) is used verbatim, including the vendor
  // href and 54x30 logo-mark.png. The shared strip ships it once on each
  // language's home page (rel="noopener noreferrer" only, no nofollow).
  it("carries the ShapelessAI badge in the footer, on en and zh", () => {
    const badge = '<a href="https://shapelessai.com/ai-tools/orbi?utm_source=orbi.build" target="_blank" rel="noopener noreferrer" title="Orbi - Featured on ShapelessAI" style="display:inline-flex;align-items:center;gap:12px;height:56px;padding:0 20px 0 14px;border-radius:14px;background:#f8f8f4;border:1.5px solid #cbd9f2;box-sizing:border-box;text-decoration:none;font-family:-apple-system, BlinkMacSystemFont, \'Segoe UI\', Inter, Helvetica, Arial, sans-serif;line-height:1"><img src="https://shapelessai.com/brand/logo-mark.png" alt="" width="54" height="30" style="display:block;height:30px;width:auto"><span style="display:flex;flex-direction:column;gap:4px"><span style="font-size:10px;font-weight:700;letter-spacing:.16em;color:#595f66">FEATURED ON</span><span style="font-size:20px;font-weight:700;letter-spacing:-.02em;color:#08090b">Shapeless<span style="color:#2e66db">AI</span></span></span></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the ShapelessAI badge must ship exactly once in the footer`)
        .toBe(1);
      expect(footerAnchorTag(footer, "https://shapelessai.com/ai-tools/orbi?utm_source=orbi.build"), `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
      expect(footer, `${output}: the badge text must include ShapelessAI`).toContain("Shapeless");
    }
  });

  // AI SaaS Dir (orbi-growth #1763) holds the free listing at /tools/orbi
  // in awaiting_badge until the server-rendered homepage has a followed
  // link to aisaasdir.com. The official snippet is 220x56 (viewBox 0 0
  // 220 56, 1109 bytes, checked 2026-11-27). The shared strip ships that
  // snippet once on each language's home page, with rel="noopener" only
  // (no nofollow).
  it("carries the AI SaaS Dir badge in the footer, on en and zh", () => {
    const badge = '<a href="https://aisaasdir.com/tools/orbi?ref=badge" target="_blank" rel="noopener">'
      + '<img src="https://aisaasdir.com/badge.svg" alt="Featured on AI SaaS Dir" width="220" height="56" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the AI SaaS Dir badge must ship exactly once in the footer`)
        .toBe(1);
      expect(footerAnchorTag(footer, "https://aisaasdir.com/tools/orbi?ref=badge"), `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
    }
  });

  // IndieTool, My Launch Stash, LaunchClash and AI Tech Viral (orbi-growth
  // backlinks.md, 2026-11-27 login batch) each verify a followed badge on
  // the server-rendered homepage before the free submit form unlocks. The
  // shared strip ships each official snippet once on each language's home
  // page, with rel="noopener" only (no nofollow).
  it("carries the IndieTool, My Launch Stash, LaunchClash and AI Tech Viral badges in the footer, on en and zh", () => {
    const badges = [
      ["https://www.indietool.io", "<a href=\"https://www.indietool.io\" target=\"_blank\" rel=\"noopener\"><img src=\"https://www.indietool.io/badge.svg\" alt=\"Featured on IndieTool\" width=\"236\" height=\"54\" /></a>"],
      ["https://mylaunchstash.com/product/orbi", "<a href=\"https://mylaunchstash.com/product/orbi\" target=\"_blank\" rel=\"noopener\"><img src=\"https://mylaunchstash.com/assets/images/badge.png\" alt=\"My Launch Stash\" width=\"234\" height=\"54\" loading=\"lazy\"></a>"],
      ["https://launchclash.com/product/orbi", "<a href=\"https://launchclash.com/product/orbi\" target=\"_blank\" rel=\"noopener\"><img src=\"https://launchclash.com/assets/images/badge.png\" alt=\"LaunchClash\" width=\"197\" height=\"54\" loading=\"lazy\"></a>"],
      ["https://aitechviral.com/ai/orbi", "<a href=\"https://aitechviral.com/ai/orbi\" target=\"_blank\" rel=\"noopener\"><img src=\"https://aitechviral.com/assets/images/badge.png\" alt=\"AI Tech Viral\" width=\"192\" height=\"54\" loading=\"lazy\"></a>"],
    ];
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      for (const [href, badge] of badges) {
        expect(footer.split(badge).length - 1, `${output}: ${href} badge must ship exactly once in the footer`)
          .toBe(1);
        expect(footerAnchorTag(footer, href), `${output}: ${href} badge must stay a crawlable backlink`)
          .not.toContain("nofollow");
      }
    }
  });

  // VouchDex (orbi-growth #1706) lists Orbi at /tools/orbi and re-checks the
  // server-rendered homepage every three days; once the badge is found and the
  // author is verified, the entry's backlink flips from nofollow to dofollow.
  // The official snippet is 190x52 (viewBox 0 0 190 52, 1011 bytes, checked
  // 2026-11-27; until the entry goes live the file renders "Pending review").
  // The shared strip ships that snippet once on each language's home page,
  // with rel="noopener noreferrer" only (no nofollow).
  it("carries the VouchDex badge in the footer, on en and zh", () => {
    const badgeHref = "https://vouchdex.com/tools/orbi/?ref=badge";
    const badge = `<a href="${badgeHref}" target="_blank" rel="noopener noreferrer">`
      + '<img src="https://vouchdex.com/badge/orbi.svg" alt="Orbi on VouchDex" width="190" height="52" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the VouchDex badge must ship exactly once in the footer`)
        .toBe(1);
      expect(footerAnchorTag(footer, badgeHref), `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
    }
  });

  // Nexora Launch (orbi-growth #1788) puts Orbi in its free queue for the week
  // of 2026-11-30, and its receipt names the badge on orbi.build as the
  // condition for that free slot. The vendor snippet keeps the link
  // rel="nofollow" (the receipt's own code, with the script it appends left
  // out), the file's own 250x54 box (measured on the live URL 2026-11-28: 200
  // image/svg+xml, 1131 bytes, width/height and viewBox 0 0 250 54) and opens
  // in a new tab. The entry page answers 404 until launch — the directory's
  // own state, not a dead link on this site. The #1466 test above already
  // walks every inner page and finds it free of the badge row.
  it("carries the Nexora Launch badge in the footer, on en and zh (Issue #1528)", () => {
    const badgeHref = "https://nexoralaunch.com/launch/orbi";
    const badge = `<a href="${badgeHref}" rel="nofollow noopener noreferrer" target="_blank">`
      + '<img src="https://nexoralaunch.com/badge/orbi.svg?kind=listed&amp;shape=standard&amp;mode=light&amp;size=m&amp;v=2" alt="Listed on Nexora Launch" width="250" height="54" loading="lazy" decoding="async"></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the Nexora Launch badge must ship exactly once in the footer`)
        .toBe(1);
      const anchor = footerAnchorTag(footer, badgeHref);
      expect(anchor, `${output}: the Nexora Launch badge anchor must be found by its href`)
        .toContain('target="_blank"');
      // The vendor's code asks for nofollow, so this badge is the one backlink
      // in the row that must stay unfollowed.
      expect(anchor, `${output}: the vendor snippet's nofollow must be kept`).toContain("nofollow");
    }
  });


  // Maker Launches (Issue #1532) lists Orbi at /launch/orbi and keeps the free
  // listing live only while this badge stays on the server-rendered home page.
  // Official SVG measured on the live URL 2026-12-03: 200 image/svg+xml, 1164
  // bytes, width/height and viewBox 0 0 250 54, aria-label "Listed on Maker
  // Launches". The vendor snippet carries rel="nofollow noopener noreferrer"
  // and opens the listing in a new tab, like the Nexora Launch badge on the
  // same platform.
  it("carries the Maker Launches badge in the footer, on en and zh (Issue #1532)", () => {
    const badgeHref = "https://makerlaunches.com/launch/orbi";
    const badge = `<a href="${badgeHref}" rel="nofollow noopener noreferrer" target="_blank">`
      + '<img src="https://makerlaunches.com/badge/orbi.svg?kind=listed&amp;shape=standard&amp;mode=light&amp;size=m" alt="Listed on Maker Launches" width="250" height="54" loading="lazy" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the Maker Launches badge must ship exactly once in the footer`)
        .toBe(1);
      const anchor = footerAnchorTag(footer, badgeHref);
      expect(anchor, `${output}: the Maker Launches badge anchor must be found by its href`)
        .toContain('target="_blank"');
      expect(anchor, `${output}: the listing must open in a new tab`).toContain("noopener");
    }
  });

  // AI Tool Finder (orbi-growth #831) publishes the free listing only after its
  // verifier (https://aitoolfinder.org/backlink-verify/) finds a visibly
  // rendered, Dofollow link to https://aitoolfinder.org/ in the server-rendered
  // page. The official SVG snippet, measured on the live URL 2026-12-03 (200
  // image/svg+xml, 478 bytes, width/height and viewBox 0 0 260 64, aria-label
  // "Featured on AI Tool Finder"), keeps the row's rel="noopener" and nothing
  // else: nofollow, ugc or sponsored would fail the verification.
  it("carries the AI Tool Finder badge in the footer, on en and zh (Issue #1548)", () => {
    const badgeHref = "https://aitoolfinder.org/";
    const badge = `<a href="${badgeHref}" target="_blank" rel="noopener">`
      + '<img src="https://aitoolfinder.org/assets/brand/featured-on-aitoolfinder.svg" alt="Featured on AI Tool Finder" width="260" height="64" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the AI Tool Finder badge must ship exactly once in the footer`)
        .toBe(1);
      const anchor = footerAnchorTag(footer, badgeHref);
      expect(anchor, `${output}: the AI Tool Finder badge anchor must be found by its href`)
        .toContain('target="_blank"');
      // The verifier's rule (https://aitoolfinder.org/backlink-verify/): the
      // link must be Dofollow — no nofollow, ugc or sponsored in rel.
      for (const unfollowed of ["nofollow", "ugc", "sponsored"]) {
        expect(anchor, `${output}: the link must stay Dofollow (${unfollowed} would fail verification)`)
          .not.toContain(unfollowed);
      }
    }
  });

  // ToolSeekr (free submit) requires a followed, server-rendered homepage
  // badge at https://toolseekr.com/tool/orbi before the listing can go live.
  // The official snippet is the jsDelivr SVG (300x80 viewBox, 4462 bytes,
  // checked 2026-11-28) displayed at width:250px; height:auto. The shared
  // strip ships that snippet once on each language's home page, with
  // rel="noopener" only (no nofollow).
  it("carries the ToolSeekr badge in the footer, on en and zh", () => {
    const badgeHref = "https://toolseekr.com/tool/orbi";
    const badge = `<a href="${badgeHref}" target="_blank" rel="noopener">`
      + '<img src="https://cdn.jsdelivr.net/gh/ToolSeekr/assets/featured-colored.svg" alt="Featured on ToolSeekr" style="width:250px; height:auto;"></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the ToolSeekr badge must ship exactly once in the footer`)
        .toBe(1);
      expect(footerAnchorTag(footer, badgeHref), `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
    }
  });

  // StunList (orbi-growth #1841) goes live after a followed, server-rendered
  // homepage badge is found. Official snippet is /badge.svg (220x56 viewBox,
  // 723 bytes, checked 2026-11-30). The shared strip ships that snippet once
  // on each language's home page, with rel="noopener" only (no nofollow).
  it("carries the StunList badge in the footer, on en and zh", () => {
    const badgeHref = "https://stunlist.com";
    const badge = `<a href="${badgeHref}" target="_blank" rel="noopener">`
      + '<img src="https://stunlist.com/badge.svg" alt="Featured on StunList" width="220" height="56"></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the StunList badge must ship exactly once in the footer`)
        .toBe(1);
      expect(footerAnchorTag(footer, badgeHref), `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
    }
  });

  // EaseClaw (orbi-growth #1842) unlocks the free submit form only after a
  // followed, visible homepage badge is found. Official SVG is 200x56
  // (10160 bytes, checked 2026-11-30) displayed at width="107" height="30".
  // The shared strip ships that snippet once on each language's home page,
  // with rel="noopener" and target="_blank" to match the other badges (no
  // nofollow).
  it("carries the EaseClaw badge in the footer, on en and zh", () => {
    const badgeHref = "https://www.easeclaw.com/";
    const badge = `<a href="${badgeHref}" target="_blank" rel="noopener" title="Featured on EaseClaw">`
      + '<img src="https://www.easeclaw.com/badge/easeclaw-badge-dark-91f12978.svg" alt="Featured on EaseClaw" width="107" height="30" loading="lazy" style="display:block" /></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the EaseClaw badge must ship exactly once in the footer`)
        .toBe(1);
      expect(footerAnchorTag(footer, badgeHref), `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
    }
  });

  // What's New Today (orbi-growth #1000): free launch requires a followed
  // homepage badge plus 3 upvotes, 1 comment and domain verification.
  // Light-theme SVG is valid (172x40, 1029 bytes, checked 2026-11-30) and
  // matches the rest of the strip; the shared footer ships that snippet once
  // on each language's home page, with no nofollow.
  it("carries the What's New Today badge in the footer, on en and zh", () => {
    const badgeHref = "https://whatisnew.today/p/orbi?ref=badge";
    const badge = `<a href="${badgeHref}"><img src="https://whatisnew.today/badge/orbi.svg?theme=light" alt="Orbi on What’s New Today" width="172" height="40"></a>`;
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the What's New Today badge must ship exactly once in the footer`)
        .toBe(1);
      expect(footerAnchorTag(footer, badgeHref), `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
    }
  });

  // SaaSRow (Issue #1498) keeps the free listing live only while the
  // server-rendered home page carries its official badge: the site's
  // 2026-11-25 email says the entry is hidden after 2026-12-09 otherwise.
  // The official snippet was re-checked on the live endpoints 2026-12-03:
  // /for.svg?site=orbi.build answers 200 image/svg+xml (1446 bytes, 200x44
  // dark badge) and /for?site=orbi.build answers 302 to the listing. The
  // shared strip ships that snippet verbatim once on each language's home
  // page; the vendor snippet names no rel, so the backlink stays crawlable.
  it("carries the SaaSRow badge in the footer, on en and zh (Issue #1498)", () => {
    const badgeHref = "https://saasrow.pwa.pit.world/for?site=orbi.build";
    const badge = `<a href="${badgeHref}">`
      + '<img src="https://saasrow.pwa.pit.world/for.svg?site=orbi.build" alt="Orbi on SaaSRow" width="200" height="44" loading="lazy"></a>';
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const occurrences = footer.split(badge).length - 1;
      expect(occurrences, `${output}: the SaaSRow badge must ship exactly once in the footer`)
        .toBe(1);
      expect(footerAnchorTag(footer, badgeHref), `${output}: the badge anchor must be found by its href`)
        .toContain("saasrow.pwa.pit.world/for?site=orbi.build");
      expect(footerAnchorTag(footer, badgeHref), `${output}: the badge must stay a crawlable backlink`)
        .not.toContain("nofollow");
    }
  });

  it("carries the 11 compare deep dives, in the right language tree", () => {
    for (const page of content()) {
      const footer = footerRegion(shipped.get(page.output));
      const deep = footer.match(/<div class="footer-group footer-compare">[\s\S]*?<h2>(?:Compare|对比)<\/h2>[\s\S]*?<\/div>/)?.[0] ?? "";
      const hrefs = [...deep.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]).filter((href) => /\/compare\/[a-z-]+\/$/.test(href));
      expect(hrefs, `${page.output}: deep-dive links drifted`).toHaveLength(12);
      const prefix = page.lang === "zh" ? "/zh" : "";
      const base = (page.nav?.siteBase ?? "").replaceAll(".", "\\.");
      for (const href of hrefs) {
        expect(href, `${page.output}: deep dive ${href} must live under ${prefix}/compare/`).toMatch(
          new RegExp(`^${base}${prefix}/compare/[a-z-]+/$`),
        );
      }
      // Issue #91 smoke contract: the ZH footer must never link the EN tree.
      const wrongTree = hrefs.filter((href) =>
        page.lang === "zh" ? href.startsWith("/compare/") : href.startsWith("/zh/compare/"),
      );
      expect(wrongTree, `${page.output}: footer links the other language's deep dives`).toEqual([]);
    }
  });

  it("switches language to the mirror page from the footer", () => {
    for (const page of pages.filter((p) => p.mirror && !p.standalone)) {
      const html = shipped.get(page.output);
      const expected = `${page.nav?.siteBase ?? ""}${pathToHref(page.mirror)}`;
      const footerSwitch = [...footerRegion(html).matchAll(/<a href="([^"]+)" lang="(?:zh-CN|en)"[^>]*>/g)]
        .map((m) => m[1]);
      expect(footerSwitch, `${page.output}: footer language switch`).toEqual([expected]);
      expect(navRegion(html), `${page.output}: language switch belongs in the footer`)
        .not.toMatch(/<a href="[^"]+" lang="(?:zh-CN|en)"/);
    }
  });
});

// Issue #519: the switch must read on systems with no CJK font installed,
// where 「中文」 renders as tofu boxes. The visible label is pure ASCII
// (ZH/EN); the full target-language name lives in aria-label for screen
// readers. Flags emoji are banned too (Windows shows no flag emoji).
describe("ASCII language switch with aria-labels (Issue #519)", () => {
  const switchAnchors = (html) =>
    [...html.matchAll(/<a href="[^"]*" lang="(?:zh-CN|en)"[^>]*>[^<]*<\/a>/g)];

  it("labels every switch link with visible ZH/EN only", () => {
    for (const page of pages.filter((p) => p.mirror && !p.standalone)) {
      const html = shipped.get(page.output);
      const anchors = switchAnchors(html);
      expect(anchors.length, `${page.output}: nav switch anchor`).toBe(1);
      for (const [tag] of anchors) {
        const label = tag.match(/>([^<]*)<\/a>/)[1];
        expect(["ZH", "EN"], `${page.output}: visible switch label on ${tag}`).toContain(label);
      }
    }
  });

  it("names the switch target language in full via aria-label", () => {
    for (const page of pages.filter((p) => p.mirror && !p.standalone)) {
      const html = shipped.get(page.output);
      for (const [tag] of switchAnchors(html)) {
        const lang = tag.match(/lang="([^"]+)"/)[1];
        const aria = tag.match(/aria-label="([^"]+)"/)?.[1];
        expect(aria, `${page.output}: aria-label on ${tag}`).toBe(
          lang === "zh-CN" ? "简体中文" : "English",
        );
      }
    }
  });
});

describe("per-page head parameters (title / description / canonical)", () => {
  const canonicalOf = (output) =>
    shipped.get(output)?.match(/<link rel="canonical" href="([^"]+)"/)?.[1];

  // Issue #888: the two /aiready/ methodology pages are the only pages that
  // canonically live on another host — aiready.sh serves them as its own
  // article. Every other page, the Issue checker under /aiready/ included
  // (Issue #1685), is canonical at its own orbi.build URL.
  const AREADY_SH_CANONICALS = {
    "aiready/index.html": "https://aiready.sh/",
    "aiready/zh/index.html": "https://aiready.sh/zh/",
  };

  it("keeps the canonical URL equal to the page's own URL", () => {
    for (const page of pages) {
      expect(canonicalOf(page.output), `${page.output}: canonical drifted`).toBe(
        AREADY_SH_CANONICALS[page.output] ?? `https://orbi.build${pathToHref(page.output)}`,
      );
    }
  });

  // Issue #1212: the one copy of the hreflang contract. Each page declares
  // the same triple — its own canonical under en or zh-CN, its mirror's under
  // the other, and the English page as x-default — derived from the two pages
  // themselves, never from a hand-written URL per page class.
  it("declares the hreflang triple pointing at both mirrors", () => {
    for (const page of pages.filter((entry) => !entry.standalone)) {
      const en = page.lang === "en" ? page.output : page.mirror;
      const zh = page.lang === "zh" ? page.output : page.mirror;
      const enHref = canonicalOf(en);
      const zhHref = canonicalOf(zh);
      expect(enHref, `${page.output}: English mirror has no canonical`).toBeTruthy();
      expect(zhHref, `${page.output}: Chinese mirror has no canonical`).toBeTruthy();
      const alternates = [...shipped.get(page.output).matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)]
        .map(([, lang, href]) => [lang, href]);
      expect(alternates, `${page.output}: hreflang alternates`).toEqual([
        ["en", enHref],
        ["zh-CN", zhHref],
        ["x-default", enHref],
      ]);
      expect(shipped.get(page.output).match(/<html lang="([^"]+)"/)?.[1], `${page.output}: html lang`)
        .toBe(page.lang === "zh" ? "zh-CN" : "en");
    }
  });

  it("keeps a real title and description on every page", () => {
    for (const page of pages) {
      const html = shipped.get(page.output);
      const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
      const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1];
      expect(title, `${page.output}: title is missing`).toBeTruthy();
      expect(description, `${page.output}: description is missing`).toBeTruthy();
    }
  });

  // Issue #891: a search result truncates a title or description that runs
  // past the words that fit, so the missing words never reach the user. The
  // shipped bytes every indexable page carries — hand-written pages, blog
  // posts and guides alike — keep <title> within 60 characters and
  // <meta name="description"> within 155, counted in characters (one CJK
  // character is one character). The message names the page, its count and
  // its text, so the author knows exactly which source to shorten.
  it("keeps every indexable title within 60 and description within 155 characters", () => {
    const decode = (value) => value
      .replaceAll("&amp;", "&")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&quot;", '"');
    const over = [];
    for (const [output, html] of shipped) {
      const title = decode(html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "");
      const description = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "");
      if ([...title].length > 60) over.push(`${output}: title ${[...title].length} chars - "${title}"`);
      if ([...description].length > 155) over.push(`${output}: description ${[...description].length} chars - "${description}"`);
    }
    expect(over, `metadata over the search-result limit:\n${over.join("\n")}`).toEqual([]);
  });
});

describe("Cloud hero single CTA (Issue #741)", () => {
  // Issue #1212: only the shape of the first screen is pinned — h1, one lede,
  // one CTA, one reassurance, in that order, with the CTA reaching the
  // language's login handoff. The sentences are copy.
  const expectations = {
    "cloud/index.html": { href: "/cloud/login" },
    "zh/cloud/index.html": { href: "/zh/cloud/login" },
  };

  it("keeps only the ordered h1, lede, CTA, and CTA note in the Cloud hero", () => {
    for (const [output, expected] of Object.entries(expectations)) {
      const html = shipped.get(output);
      const hero = region(html, '<section class="compare-hero', '</section>');
      const elements = [...hero.matchAll(/<(h1|p|a)\b[^>]*>([\s\S]*?)<\/\1>/g)]
        .map(([, tag, body]) => ({ tag, body: body.replace(/<[^>]+>/g, "").trim() }));
      expect(elements.map(({ tag }) => tag), `${output}: hero content order`).toEqual(["h1", "p", "a", "p"]);
      for (const element of elements) expect(element.body, `${output}: ${element.tag} is filled`).toBeTruthy();
      expect(hero).toContain(`class="button button-signal hero-cta" data-cta="cloud-hero" href="${expected.href}"`);
      // Issue #1216: the note under the hero button reassures, it no longer
      // promises a delivery count.
      expect(hero, `${output}: no trial term beside the CTA`).not.toMatch(/__FREE_(?:DELIVERIES|TRIAL_DAYS|TRIAL)__/);
    }
  });
});

describe("Cloud documentation links (Issue #315)", () => {
  const expectations = {
    "cloud/index.html": {
      docs: "https://cloud-docs.orbi.build/?ref=footer",
      selfHost: "https://docs.orbi.build",
    },
    "zh/cloud/index.html": {
      docs: "https://cloud-docs.orbi.build/?ref=footer",
      selfHost: "https://docs.orbi.build/zh",
    },
  };

  // Issue #741 removes the Cloud docs and self-hosting links from the hero;
  // the footer remains the durable place for both resources.
  it("keeps Cloud and self-hosting links in the footer", () => {
    for (const [output, expected] of Object.entries(expectations)) {
      const footer = footerRegion(shipped.get(output));
      expect(footer, `${output}: Cloud Docs link`).toContain(`href="${expected.docs}"`);
      expect(footer, `${output}: engine docs are in the Resources group`).toContain(
        `href="${expected.selfHost}"`,
      );
    }
  });
});

describe("anchor prefixes (home-relative only on the homes)", () => {
  it("uses bare #section anchors only on the language homes", () => {
    for (const page of pages.filter((p) => !p.standalone)) {
      const chrome = navRegion(shipped.get(page.output)) + footerRegion(shipped.get(page.output));
      const anchors = [...chrome.matchAll(/href="(#[^"]+)"/g)].map((m) => m[1]);
      const isHome = page.output === "index.html" || page.output === "zh/index.html";
      if (isHome) {
        expect(anchors.length, `${page.output}: home chrome should anchor locally`).toBeGreaterThan(0);
      } else {
        expect(anchors, `${page.output}: non-home chrome must not use bare ${anchors.join(", ")}`).toEqual([]);
      }
      // Wherever they appear, section anchors must point at the page's own
      // language home, never across languages.
      for (const href of chrome.matchAll(/href="((?:\/zh)?\/#[^"]+)"/g)) {
        const expected = page.lang === "zh" ? "/zh/#" : "/#";
        expect(href[1].startsWith(expected), `${page.output}: cross-language anchor ${href[1]}`).toBe(true);
      }
    }
  });
});

// Issue #165: buyers looking for the subscription price get Pricing in the
// primary nav (the /cloud/ PRICING section), not the measured-cost essay.
describe("fixed monthly Cloud pricing copy (Issue #481)", () => {
  it("keeps the unsupported per-PR claim off every page that does not measure cost", () => {
    // Index pages list every post's published headline, so the cost post's own
    // title ("... cost per merged PR") appears on them without making a price
    // claim: the blog index, and since Issue #887 the author page that lists
    // the same posts.
    const measuredCostOutputs = new Set([
      "cost/index.html",
      "zh/cost/index.html",
      "blog/deepseek-coding-agent-cost-per-merged-pr/index.html",
      "blog/index.html",
      "about/larry-orbi/index.html",
    ]);
    for (const [output, html] of shipped) {
      if (!output.endsWith(".html")) continue;
      expect(html, output).not.toContain("$1–3");
      if (!measuredCostOutputs.has(output)) {
        const pageBody = html.replace(navRegion(html), "").replace(footerRegion(html), "");
        expect(pageBody, output).not.toContain("per merged PR");
        expect(pageBody, output).not.toContain("每个合并 PR 约");
      }
    }
  });
});

// Issue #886: /cost/ has one headline cost figure — the merged deliveries
// Orbi Cloud recorded (median $0.081 off-peak as of 2026-11-24, Issue #1453
// moved the sample from 169 to 1511). The 20-PR / $0.125 sample stays
// published, but only as the labelled earlier sample, and the Dataset JSON-LD
// describes the 1511-delivery dataset.
describe("cost page leads with the 1511-delivery sample (Issues #886, #1453)", () => {
  const COST_PAGES = [
    { output: "cost/index.html", earlier: "Earlier sample", datasetUrl: "https://orbi.build/cost/" },
    { output: "zh/cost/index.html", earlier: "早期样本", datasetUrl: "https://orbi.build/zh/cost/" },
  ];

  it("shows $0.081 and n=1511 in the hero, and $0.125 only inside the earlier sample", () => {
    for (const { output, earlier } of COST_PAGES) {
      const html = shipped.get(output);
      const heroRegion = html.match(/<section class="compare-hero shell"[\s\S]*?<\/section>/)?.[0];
      expect(heroRegion, `${output}: hero region`).toBeTruthy();
      expect(heroRegion, `${output}: hero median`).toContain("$0.081");
      expect(heroRegion, `${output}: hero sample size`).toContain("1511");
      expect(heroRegion, `${output}: hero must not lead with the old median`).not.toContain("$0.125");
      const earlierAt = html.indexOf(earlier);
      expect(earlierAt, `${output}: earlier-sample section`).toBeGreaterThan(-1);
      for (let at = html.indexOf("$0.125"); at !== -1; at = html.indexOf("$0.125", at + 1)) {
        expect(at, `${output}: $0.125 before the earlier sample`).toBeGreaterThan(earlierAt);
      }
      expect(html.slice(earlierAt), `${output}: earlier sample keeps $0.125`).toContain("$0.125");
    }
  });

  it("states a mean its own 1511-delivery total supports, not the Pi post's single-delivery $0.12", () => {
    for (const { output, meanLabel, totalLabel, n } of [
      { output: "cost/index.html", meanLabel: "Mean cost per merged delivery", totalLabel: "All 1511 deliveries together", n: 1511 },
      { output: "zh/cost/index.html", meanLabel: "每次合并交付平均成本", totalLabel: "1511 次合计", n: 1511 },
    ]) {
      const html = shipped.get(output);
      const cell = (label) => html.match(new RegExp(`<th scope="row">${label}</th><td>\\$([\\d.]+)</td>`))?.[1];
      const mean = Number(cell(meanLabel));
      expect(Number.isFinite(mean), `${output}: mean row`).toBe(true);
      // Issue #886: the page must publish mean = total / n. The Pi post's
      // $0.12 belongs to one delivery (#1554), not to the sample; for the
      // 1511 deliveries the published average is $0.117.
      expect(mean, `${output}: mean is not the 1511-delivery average`).toBeCloseTo(Number(cell(totalLabel)) / n, 2);
    }
  });

  it("describes the 1511-delivery dataset in parseable JSON-LD", () => {
    for (const { output, datasetUrl } of COST_PAGES) {
      const raw = shipped.get(output).match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
      const dataset = JSON.parse(raw)["@graph"].find((entry) => entry["@type"] === "Dataset");
      expect(dataset, `${output}: Dataset entry`).toBeTruthy();
      expect(dataset.url, `${output}: Dataset url`).toBe(datasetUrl);
      expect(dataset.temporalCoverage, `${output}: temporalCoverage`).toBe("2026-09-22/2026-11-24");
      expect(JSON.stringify(dataset), `${output}: Dataset must describe 1511 samples`).toContain("1511");
    }
  });

  // Issue #1499: Search Console reports the Dataset as missing `creator` on both
  // language pages. Both point at the same organization record — the Cloud
  // product that recorded the sample.
  it("names the dataset creator in both languages (Issue #1499)", () => {
    for (const { output } of COST_PAGES) {
      const raw = shipped.get(output).match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
      const dataset = JSON.parse(raw)["@graph"].find((entry) => entry["@type"] === "Dataset");
      expect(dataset.creator, `${output}: Dataset creator`).toEqual({
        "@type": "Organization",
        name: "Orbi Cloud",
        url: "https://orbi.build/cloud/",
      });
    }
  });

  // Issue #1599: Search Console still reported the Dataset as missing `license`
  // on both language pages. The maintainer fixed the licence on 2026-12-05:
  // CC BY 4.0 — citable with attribution. Both languages name the same URL.
  it("licenses the dataset as CC BY 4.0 in both languages (Issue #1599)", () => {
    for (const { output } of COST_PAGES) {
      const raw = shipped.get(output).match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
      const dataset = JSON.parse(raw)["@graph"].find((entry) => entry["@type"] === "Dataset");
      expect(dataset.license, `${output}: Dataset license`).toBe("https://creativecommons.org/licenses/by/4.0/");
    }
  });

  // Issue #1453: the 2026-11-24 sample replaces the 2026-10-05 one, and the
  // external-user repositories get their own numbers. What the reader lands on
  // stays the same page: same URL, <title>, H1 and canonical — only the
  // numbers, dates and sample description move.
  it("publishes the 2026-11-24 sample and the external-repository numbers (Issue #1453)", () => {
    for (const { output, title, h1, canonical } of [
      {
        output: "cost/index.html",
        title: "AI coding agent cost per merged delivery, measured | Orbi",
        h1: "What an AI coding agent costs per merged delivery",
        canonical: "https://orbi.build/cost/",
      },
      {
        output: "zh/cost/index.html",
        title: "AI 编程 agent 每次合并交付花多少钱（实测） | Orbi",
        h1: "AI 编程 agent 每次合并交付花多少钱",
        canonical: "https://orbi.build/zh/cost/",
      },
    ]) {
      const html = shipped.get(output);
      expect(html.match(/<title>([^<]+)<\/title>/)?.[1], `${output}: title`).toBe(title);
      expect(html.match(/<h1 id="cost-title">([^<]+)<\/h1>/)?.[1], `${output}: h1`).toBe(h1);
      expect(html.match(/<link rel="canonical" href="([^"]+)"/)?.[1], `${output}: canonical`).toBe(canonical);
      const body = stripTags(html.slice(html.indexOf("<main"), html.indexOf("</main>")));
      for (const needle of ["1511", "$0.081", "$0.234", "$0.117", "$177.33", "2026-11-24", "157", "$0.072"]) {
        expect(body, `${output}: missing ${needle}`).toContain(needle);
      }
      for (const retired of ["n=169", "$18.45", "$0.082"]) {
        expect(body, `${output}: still shows ${retired}`).not.toContain(retired);
      }
    }
  });

  it("points the DeepSeek cost post at /cost/ for the current figure, in both languages", () => {
    for (const { output, href, earlier } of [
      { output: "blog/deepseek-coding-agent-cost-per-merged-pr/index.html", href: 'href="/cost/"', earlier: "earlier sample" },
      { output: "zh/blog/deepseek-coding-agent-cost-per-merged-pr/index.html", href: 'href="/zh/cost/"', earlier: "更早的一组样本" },
    ]) {
      const html = shipped.get(output);
      expect(html, `${output}: cost page link`).toContain(href);
      const body = stripTags(html.slice(html.indexOf("<main"), html.indexOf("</main>")));
      expect(body, `${output}: earlier-sample note`).toContain(earlier);
      expect(body, `${output}: current median`).toContain("$0.082");
    }
  });

  it("keeps the retired $0.125 headline off the guide pages that quote the cost", () => {
    for (const output of [
      "guides/autonomous-coding-agent/index.html",
      "zh/guides/autonomous-coding-agent/index.html",
      "guides/codex-github-issues/index.html",
      "zh/guides/codex-github-issues/index.html",
    ]) {
      expect(shipped.get(output), output).not.toContain("$0.125");
      expect(shipped.get(output), output).toContain("$0.081");
    }
  });
});

// Issue #1666: /cost/ explains how the cost is computed; the live number now
// lives on Cloud's delivery data page /data/ (中文 /zh/data/). So the first
// screen links there, every appearance of the 1511-delivery group is dated as
// the 2026-11-24 sample instead of reading as a live figure, and the two price
// bases are stated: the $0.081 here is off-peak, /data/ prices at peak list
// prices (about double).
describe("cost pages point at /data/ and date the 1511 sample (Issue #1666)", () => {
  const SAMPLE_DATE = "2026-11-24";
  // The 1511-delivery group: the sample size and every figure derived from it.
  const SAMPLE_NUMBERS = ["1511", "$0.081", "$0.234", "$0.117", "$177.33", "$0.072"];
  const COST_PAGES_1666 = [
    { output: "cost/index.html", dataHref: "/data/", peak: /peak list price/i, offPeak: /off-peak/i },
    { output: "zh/cost/index.html", dataHref: "/zh/data/", peak: /高峰牌价/, offPeak: /非高峰/ },
  ];
  // Long enough to reach the table header a dated caption sits in, short
  // enough that a date in another section cannot vouch for a bare number.
  const WINDOW = 400;

  it("links the delivery data page from the first screen", () => {
    for (const { output, dataHref } of COST_PAGES_1666) {
      const hero = shipped.get(output).match(/<section class="compare-hero shell"[\s\S]*?<\/section>/)?.[0];
      expect(hero, `${output}: hero region`).toBeTruthy();
      expect(hero, `${output}: first-screen link to ${dataHref}`).toContain(`href="${dataHref}"`);
    }
  });

  it("dates every appearance of the 1511 sample in the page body", () => {
    for (const { output } of COST_PAGES_1666) {
      const body = mainRegion(shipped.get(output));
      const undated = [];
      for (const number of SAMPLE_NUMBERS) {
        const pattern = new RegExp(number.replace(/[$.]/g, "\\$&"), "g");
        for (const match of body.matchAll(pattern)) {
          const at = match.index;
          const near = body.slice(Math.max(0, at - WINDOW), at + WINDOW);
          if (!near.includes(SAMPLE_DATE)) undated.push(`${number} at ${at}`);
        }
      }
      expect(undated, `${output}: sample numbers with no ${SAMPLE_DATE} beside them`).toEqual([]);
    }
  });

  it("dates the sample in the meta description, the social cards and the JSON-LD", () => {
    for (const { output } of COST_PAGES_1666) {
      const html = shipped.get(output);
      const head = html.slice(0, html.indexOf("</head>"));
      const metas = ["name=\"description\"", "property=\"og:description\"", "name=\"twitter:description\""];
      for (const meta of metas) {
        const content = head.match(new RegExp(`<meta ${meta} content="([^"]*)"`))?.[1];
        expect(content, `${output}: ${meta}`).toBeTruthy();
        expect(content, `${output}: ${meta} still reads as a live figure`).toContain("1511");
        expect(content, `${output}: ${meta} sample date`).toContain(SAMPLE_DATE);
      }
      const graph = JSON.parse(head.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])["@graph"];
      const webPage = graph.find((entry) => entry["@type"] === "WebPage");
      const dataset = graph.find((entry) => entry["@type"] === "Dataset");
      expect(webPage.description, `${output}: WebPage description`).toContain(SAMPLE_DATE);
      expect(dataset.description, `${output}: Dataset description`).toContain(SAMPLE_DATE);
      expect(JSON.stringify(dataset), `${output}: Dataset still describes 1511`).toContain("1511");
    }
  });

  it("states why the two pages differ: off-peak here, peak list prices on /data/", () => {
    for (const { output, dataHref, peak, offPeak } of COST_PAGES_1666) {
      const body = mainRegion(shipped.get(output));
      const paragraphs = [...body.matchAll(/<p\b[^>]*>[\s\S]*?<\/p>/g)].map((match) => match[0]);
      const basis = paragraphs.find(
        (paragraph) =>
          paragraph.includes(`href="${dataHref}"`) && peak.test(paragraph) && offPeak.test(paragraph),
      );
      expect(
        basis,
        `${output}: no paragraph states the off-peak /data/ peak price basis beside the link`,
      ).toBeTruthy();
    }
  });
});

// Issue #1668: the live delivery numbers now live on Cloud's /data/ hub, so
// the two language homes' footers link it from the Resources group. Inner
// pages keep the shared 49-link footer; the entry is home-only, like the
// directory badge row (Issue #1466).
describe("home footers link the delivery data page (Issue #1668)", () => {
  const HOMES_1668 = [
    { output: "index.html", href: "/data/", label: "Delivery data" },
    { output: "zh/index.html", href: "/zh/data/", label: "交付数据" },
  ];

  it("links the delivery data page from each home footer", () => {
    for (const { output, href, label } of HOMES_1668) {
      const footer = footerRegion(shipped.get(output));
      expect(footer, `${output}: footer link to ${href}`).toContain(`<a href="${href}">${label}</a>`);
    }
  });

  it("keeps the home-only entry off inner pages' footers", () => {
    for (const output of ["cost/index.html", "zh/cost/index.html", "about/index.html", "zh/about/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      expect(footer, `${output}: home-only delivery data footer link`).not.toContain('href="/data/"');
      expect(footer, `${output}: home-only delivery data footer link`).not.toContain('href="/zh/data/"');
    }
  });
});

describe("pricing nav entry (Issue #165)", () => {
  it("anchors the PRICING section on both Cloud pages", () => {
    for (const output of ["cloud/index.html", "zh/cloud/index.html"]) {
      const hits = countMatches(shipped.get(output), /id="pricing"/g);
      expect(hits, `${output}: expected exactly one id=\"pricing\"`).toBe(1);
    }
  });

  it("points every page's Cost/Pricing nav item at the Cloud pricing section", () => {
    for (const page of pages.filter((p) => p.nav)) {
      const nav = navRegion(shipped.get(page.output));
      const base = page.nav?.siteBase ?? "";
      const href = `${base}${page.lang === "zh" ? "/zh/cloud/#pricing" : "/cloud/#pricing"}`;
      const label = page.lang === "zh" ? "价格" : "Pricing";
      expect(nav, `${page.output}: nav missing ${href}`).toContain(`href="${href}"`);
      expect(nav, `${page.output}: nav missing label ${label}`).toContain(`>${label}<`);
      const marked = `href="${href}" aria-current="page"`;
      const isCloud = page.output === "cloud/index.html" || page.output === "zh/cloud/index.html";
      if (isCloud) {
        expect(nav, `${page.output}: Pricing should be aria-current on /cloud/`).toContain(marked);
      } else {
        expect(nav, `${page.output}: Pricing must not be aria-current here`).not.toContain(marked);
      }
    }
  });

  it("keeps a /cost/ entry from the Cloud pricing copy", () => {
    expect(shipped.get("cloud/index.html")).toMatch(/href="\/cost\/"/);
    expect(shipped.get("zh/cloud/index.html")).toMatch(/href="\/zh\/cost\/"/);
  });
});

// Issue #166: buyer-facing FAQ on /cloud/ — last click-blocking questions,
// not the homepage's self-host FAQ. JSON-LD must parse and stay in lockstep
// with the visible <details>; a trailing comma is a silent SEO failure.
const CLOUD_FAQ_PAGES = [
  { output: "cloud/index.html", faqId: "https://orbi.build/cloud/#faq" },
  { output: "zh/cloud/index.html", faqId: "https://orbi.build/zh/cloud/#faq" },
];

const stripTags = (html) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

const comparisonFaqSection = (html) => html.match(/<section\b[^>]*\bid="faq"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? "";
const comparisonFaqItems = (html) => [...comparisonFaqSection(html)
  .matchAll(/<details class="faq-item"(?: open)?><summary><span>[^<]*<\/span>([\s\S]*?)<\/summary><div class="faq-answer"><p class="orbi-faq-answer-p">([\s\S]*?)<\/p><\/div><\/details>/g)]
  .map(([, question, answer]) => ({ question: stripTags(question), answer: stripTags(answer) }));

const cloudFaqItems = (html) => {
  const section = region(html, '<section class="faq" id="faq"', "</section>");
  return [...section.matchAll(/<details class="faq-item"( open)?>([\s\S]*?)<\/details>/g)].map(
    (match) => {
      const body = match[2];
      const question = stripTags(
        (body.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] ?? "").replace(/<span>[^<]*<\/span>/, ""),
      );
      const answer = stripTags(body.match(/<div class="faq-answer">([\s\S]*?)<\/div>/)?.[1] ?? "");
      return { open: match[1] === " open", question, answer };
    },
  );
};

const jsonLdGraph = (html) => {
  const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
    (match) => JSON.parse(match[1]),
  );
  return scripts.flatMap((data) => data["@graph"] ?? [data]);
};

describe("Issue-to-release landing pages (Issue #514)", () => {
  const landingPages = [
    { output: "guides/issue-to-release/index.html" },
    { output: "zh/guides/issue-to-release/index.html" },
  ];

  it("ships mutual hreflang, discovery entries, and all requested internal links", () => {
    for (const { output } of landingPages) {
      const html = shipped.get(output);
      expect(html, `${output}: English hreflang`).toContain('hreflang="en" href="https://orbi.build/guides/issue-to-release/"');
      expect(html, `${output}: Chinese hreflang`).toContain('hreflang="zh-CN" href="https://orbi.build/zh/guides/issue-to-release/"');
    }
    expect(shippedSitemap).toContain("https://orbi.build/guides/issue-to-release/");
    expect(shippedSitemap).toContain("https://orbi.build/zh/guides/issue-to-release/");
    expect(shippedLlms).toContain("https://orbi.build/guides/issue-to-release/");
    expect(shippedLlms).toContain("https://orbi.build/zh/guides/issue-to-release/");
    for (const output of ["index.html", "cloud/index.html", "guides/auto-merge-ai-prs/index.html"]) {
      expect(shipped.get(output), output).toContain('href="/guides/issue-to-release/"');
      expect(shipped.get(`zh/${output}`), `zh/${output}`).toContain('href="/zh/guides/issue-to-release/"');
    }
  });
});

describe("full-width tinted comparison sections", () => {
  it.each([
    "compare/devin/index.html",
    "compare/keelen/index.html",
    "guides/self-hosted-coding-agent/index.html",
    "zh/compare/devin/index.html",
    "zh/compare/keelen/index.html",
    "zh/guides/self-hosted-coding-agent/index.html",
  ])("keeps shell off tinted section elements in %s", async (output) => {
    const source = await readFile(join(ROOT, "site/pages", output), "utf8");
    for (const [kind, html] of [["source", source], ["built", shipped.get(output)]]) {
      const sections = [...html.matchAll(/<section\b[^>]*\bclass="([^"]+)"[^>]*>/g)]
        .filter(([, classes]) => classes.split(/\s+/).includes("compare-section-tint"));
      expect(sections.length, `${output}: ${kind} tinted sections exist`).toBeGreaterThan(0);
      for (const [tag, classes] of sections) {
        expect(classes.split(/\s+/), `${output}: ${kind} ${tag}`).not.toContain("shell");
      }
    }
  });
});

// Issue #556: the self-hosted keyword page. The endpoint of its story is the
// release, so the H1 and title must name it in both languages; the card is
// the page's own, the four requested internal links live in the language
// tree, and CTAs carry the page's ref tag.
describe("Self-hosted landing pages (Issue #556)", () => {
  const landingPages = [
    { output: "guides/self-hosted-coding-agent/index.html", prefix: "" },
    { output: "zh/guides/self-hosted-coding-agent/index.html", prefix: "/zh" },
  ];

  it("ships mutual hreflang, sitemap entries and the page's own OG card", () => {
    for (const { output } of landingPages) {
      const html = shipped.get(output);
      expect(html, `${output}: English hreflang`).toContain('hreflang="en" href="https://orbi.build/guides/self-hosted-coding-agent/"');
      expect(html, `${output}: Chinese hreflang`).toContain('hreflang="zh-CN" href="https://orbi.build/zh/guides/self-hosted-coding-agent/"');
      expect((html.match(/<h1\b/gi) || []), output).toHaveLength(1);
      const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
      expect(title.length, `${output}: title is ${title.length} chars`).toBeLessThanOrEqual(60);
      expect(title, `${output}: title must name the release`).toMatch(/release|发版/);
      expect(html, `${output}: og:image`).toContain('content="https://orbi.build/img/og-self-hosted-coding-agent.png"');
    }
    expect(shippedSitemap).toContain("https://orbi.build/guides/self-hosted-coding-agent/");
    expect(shippedSitemap).toContain("https://orbi.build/zh/guides/self-hosted-coding-agent/");
  });

  it("keeps descriptions in the SEO band (EN 150–160 chars, ZH 70–80 字)", () => {
    for (const { output } of landingPages) {
      const description = shipped.get(output).match(/<meta name="description" content="([^"]+)"/)?.[1] ?? "";
      const length = [...description].length;
      const [min, max] = output.startsWith("zh/") ? [70, 80] : [150, 160];
      expect(length, `${output}: description is ${length} chars`).toBeGreaterThanOrEqual(min);
      expect(length, `${output}: description is ${length} chars`).toBeLessThanOrEqual(max);
    }
  });

  it("carries the four requested internal links and ref-tagged CTAs", () => {
    for (const { output, prefix } of landingPages) {
      const html = shipped.get(output);
      for (const path of ["/guides/issue-to-release/", "/cost/", "/compare/devin/", "/cloud/"]) {
        expect(html, `${output}: ${path} link`).toContain(`href="${prefix}${path}`);
      }
      const refTagged = (html.match(/href="[^"]*\?ref=seo-self-hosted-coding-agent"/g) ?? []).length;
      expect(refTagged, `${output}: ref-tagged CTA count`).toBe(5);
    }
  });

  it("uses the shared FAQ disclosures with JSON-LD matching all eight questions and answers", () => {
    for (const { output } of landingPages) {
      const html = shipped.get(output);
      const section = comparisonFaqSection(html);
      expect(section, `${output}: shared FAQ section`).toMatch(/class="compare-section compare-section-tint faq"/);
      expect(section, `${output}: shared FAQ list`).toContain('<div class="faq-list">');
      expect(section, `${output}: no provenance list`).not.toContain('class="source-list"');
      expect(section, `${output}: first answer open`).toContain('<details class="faq-item" open>');
      const items = comparisonFaqItems(html);
      expect(items, `${output}: FAQ count`).toHaveLength(8);
      expect([...section.matchAll(/<summary><span>(\d+)<\/span>/g)].map((match) => match[1]))
        .toEqual(["01", "02", "03", "04", "05", "06", "07", "08"]);
      const faq = jsonLdGraph(html).find((node) => node["@type"] === "FAQPage");
      expect(faq, `${output}: FAQPage JSON-LD`).toBeTruthy();
      expect(faq.mainEntity.map((entity) => ({ question: entity.name, answer: entity.acceptedAnswer.text })),
        `${output}: JSON-LD lockstep`).toEqual(items);
    }
  });
});

// Issue #988: "claude code self hosted" is two intents. Anthropic's own
// self-hosted environments move a Claude Code cloud session onto your machine
// (control plane stays with Anthropic, GitHub repositories only); this guide is
// the other intent. One FAQ entry says so, in both languages, in the position
// the Issue names, with the FAQPage schema in lockstep.
describe("Claude Code self-hosted environments FAQ (Issue #988)", () => {
  const pages = {
    "guides/self-hosted-coding-agent/index.html": {
      question: "Is this Claude Code's self-hosted environments?",
      after: "Can I use a local model?",
      before: "How do I pause new tasks?",
      phrases: ["Claude Code self-hosted environments", "Orbi uses Pi"],
      href: "https://code.claude.com/docs/en/self-hosted-environments",
    },
    "zh/guides/self-hosted-coding-agent/index.html": {
      question: "这是 Claude Code 的自托管环境吗？",
      after: "能用本地模型吗？",
      before: "怎么暂停新任务？",
      phrases: ["Claude Code 自托管环境", "Orbi 使用 Pi"],
      href: "https://code.claude.com/docs/en/self-hosted-environments",
    },
  };

  const faqItems = comparisonFaqItems;

  it("places the Claude Code question between the local-model and stop entries", () => {
    for (const [output, expected] of Object.entries(pages)) {
      const html = shipped.get(output);
      const items = faqItems(html);
      const questions = items.map((item) => item.question);
      const index = questions.indexOf(expected.question);
      expect(index, `${output}: new FAQ question`).toBe(questions.indexOf(expected.after) + 1);
      expect(questions[index + 1], `${output}: new FAQ is followed by ${expected.before}`).toBe(expected.before);
      const answer = items[index].answer;
      for (const phrase of expected.phrases) {
        expect(answer, `${output}: ${phrase}`).toContain(phrase);
      }
      expect(comparisonFaqSection(html), `${output}: official docs link`)
        .toContain(`href="${expected.href}" rel="noopener"`);
    }
  });

  it("keeps FAQPage mainEntity +1 with the new question and its visible answer", () => {
    for (const [output, expected] of Object.entries(pages)) {
      const html = shipped.get(output);
      const items = faqItems(html);
      const faq = jsonLdGraph(html).find((node) => node["@type"] === "FAQPage");
      expect(faq, `${output}: FAQPage JSON-LD`).toBeTruthy();
      expect(faq.mainEntity, `${output}: mainEntity count`).toHaveLength(items.length);
      expect(items.length, `${output}: visible FAQ count`).toBe(8);
      const index = items.findIndex((item) => item.question === expected.question);
      expect(index, `${output}: new visible question`).toBeGreaterThan(-1);
      const entity = faq.mainEntity[index];
      expect(entity.name, `${output}: schema question`).toBe(expected.question);
      expect(entity.acceptedAnswer?.text, `${output}: schema answer`).toBe(items[index].answer);
      expect(faq.mainEntity.map((item) => item.name), `${output}: schema order`)
        .toEqual(items.map((item) => item.question));
    }
  });
});

// Issue #1560: the self-hosted guide ranked for "how do i set up an ai agent to
// fix bugs in my repository?" without ever answering it in one place — the
// steps were scattered across the self-host section and the Cloud/self-host
// table. Item 08 answers it in a few sentences, in both languages, after 07,
// and links to the self-host steps. Nothing else on the page moves.
describe("How to set up an AI agent to fix bugs FAQ (Issue #1560)", () => {
  // The seven entries that were already on the page, frozen: this Issue adds an
  // eighth and rewrites none of them.
  const earlier = {
    "guides/self-hosted-coding-agent/index.html": [
        ["Where does my data live?",
          "Configuration, task working directories and logs live on the machine running Orbi. Credential storage depends on the connection: API keys can use the installation’s .orbi/env; Pi account logins use ~/.pi/agent/auth.json by default. GitHub holds Issues, labels, PRs and releases. A hosted model also receives the code context sent for a task."],
        ["Can I use a local model?",
          "Yes, if Pi supports the model’s connection protocol. The Orbi provider guide includes a local Qwen template."],
        ["Is this Claude Code's self-hosted environments?",
          "No. Anthropic’s Claude Code self-hosted environments run Claude Code cloud sessions on your infrastructure while Anthropic hosts the control plane. Orbi uses Pi to deliver GitHub Issues through implementation, independent review and merge, subject to repository checks and required approvals."],
        ["How do I pause new tasks?",
          "On Linux, systemctl --user disable --now orbi@1.timer pauses future starts for the default instance; an already running task continues. Use your actual timer names, and pause every enabled instance. macOS uses launchd instead of systemctl. See Operations for the Linux timer and running-service checks."],
        ["What does one Issue get?",
          "A feature or fix Issue leads to a PR with implementation evidence and independent review. Orbi merges the reviewed code once CI passes on the latest base and any required approvals are in. Request a release in a separate Issue: add ai-ready and ai-release, and state the target version. Orbi follows the repository’s release rules and creates a tag and GitHub Release after related tasks and release checks are complete. See Issue to release for the workflow."],
        ["How does it compare with Devin?",
          "See Orbi vs Devin for a comparison of setup, pricing and delivery workflow."],
        ["What do Pi and Orbi each do?",
          "Pi runs the coding and review sessions. Orbi selects Issues, starts those sessions separately, follows task progress and handles merge and release decisions. Read How Orbi is built on the Pi coding agent for the division of work."],
    ],
    "zh/guides/self-hosted-coding-agent/index.html": [
        ["数据存在哪里？",
          "配置、任务工作目录和日志保存在运行 Orbi 的机器上。凭据位置取决于连接方式：API key 可以放在安装目录的 .orbi/env；Pi 账户登录默认使用 ~/.pi/agent/auth.json。Issue、标签、PR 和 Release 等交付记录保存在 GitHub。使用托管模型时，任务所需的代码上下文也会发送给模型服务。"],
        ["能用本地模型吗？",
          "能，前提是 Pi 支持该模型端点的连接协议。Orbi 提供方指南包含本地 Qwen 模板。"],
        ["这是 Claude Code 的自托管环境吗？",
          "不是。Anthropic 的 Claude Code 自托管环境把 Claude Code 云端会话放到你的基础设施执行，控制面仍由 Anthropic 托管。Orbi 使用 Pi 处理 GitHub Issue，从实现、独立评审推进到合并；合并仍须通过仓库检查和必要审批。"],
        ["怎么暂停新任务？",
          "Linux 默认实例可用 systemctl --user disable --now orbi@1.timer 暂停后续启动，已经运行的任务会继续。请按实际 timer 名称操作，有多个启用的实例就逐个暂停。macOS 使用 launchd，不适用 systemctl。Linux 的 timer 和运行中服务检查见运维文档。"],
        ["一张 Issue 会交付什么？",
          "功能或缺陷 Issue 会产出 PR、实现证据和独立评审。CI 在最新基线上通过、必要审批也齐了之后，Orbi 合并审过的代码。发版另开 Issue：加上 ai-ready 和 ai-release，写清目标版本。Orbi 按仓库发版规则执行，相关任务与发版检查完成后创建 tag 和 GitHub Release。完整流程见从 Issue 到发版。"],
        ["和 Devin 怎么比？",
          "Orbi 与 Devin 对比分别比较了上手、费用和交付流程。"],
        ["Pi 和 Orbi 各负责什么？",
          "Pi 执行编码和评审会话。Orbi 选择 Issue，分别启动这些会话，跟进任务进度，再处理合并与发版。两者的分工见 Orbi 如何基于 Pi coding agent 构建。"],
    ],
  };

  const added = {
    "guides/self-hosted-coding-agent/index.html": {
      question: "How do I set up an AI agent to fix bugs in my repository?",
      answer: "You don’t have to write the Issue yourself. With Orbi Cloud, sign in with GitHub, install the Orbi App on the repository you pick, connect the repository, and subscribe (the first payment gets a full refund within 14 days), then click Write a request on the status page and describe the bug in a sentence or two: what happens and what you expect. You can attach screenshots, HTML or text files such as logs. Orbi reads your code, drafts the Issue, and starts on it once the draft is ready; it stops to ask you only when something is unclear. Self-hosted Orbi drafts too: after the four steps in Self-host an open source AI coding agent, run orbi draft --repo OWNER/REPO \"the bug in a sentence\", adding --attach for a screenshot or log. It reads the code, asks only what it can’t settle, shows the draft, and creates the Issue with ai-ready when you press Enter. Either way, Orbi opens a pull request, a separate review session checks it, and Orbi merges it once your CI passes. Want to approve each merge yourself? Require a review in GitHub branch protection and Orbi waits for it.",
      linkText: "Self-host an open source AI coding agent",
      title: "Open source AI coding agent: Issue to release | Orbi",
      description: "Orbi is an open source AI coding agent for GitHub. Use Orbi Cloud without local setup or self-host it. Compare setup, maintenance, costs and usage limits.",
      h1: "An open source AI coding agent, from Issue to release",
    },
    "zh/guides/self-hosted-coding-agent/index.html": {
      question: "怎么让 AI agent 修我仓库里的 bug？",
      answer: "Issue 不用自己写。用 Orbi Cloud 的话，用 GitHub 登录，把 Orbi App 装到你选的仓库上，连接仓库并订阅（首笔订阅付款 14 天内全额退款），然后在状态页点「写需求」，用一两句话说清 bug：现在出了什么问题、期望是什么，也可以附上截图、HTML 或日志之类的文本文件。Orbi 读你的代码起草 Issue，草稿写好就直接开工；只有哪里没说清，才会停下来问你。自托管的 Orbi 也能起草：按自托管开源 AI 编程 agent一节的四步装好后，运行 orbi draft --repo OWNER/REPO \"一句话说清 bug\"，截图或日志用 --attach 带上。它读代码、只问它定不下来的地方，给出草稿，你按回车就建好带 ai-ready 的 Issue。两种方式都一样：Orbi 开一个 PR，由另一个评审会话检查，你的 CI 通过后合并；想自己批准每次合并，在 GitHub 分支保护里要求评审，Orbi 会等你批准。",
      linkText: "自托管开源 AI 编程 agent",
      title: "开源 AI 编程 agent：从 Issue 到发版 | Orbi",
      description: "Orbi 是面向 GitHub 的开源 AI 编程 agent。用 Orbi Cloud 省去安装和运维，也可自行部署；了解两种方式的上手、维护、费用与额度。",
      h1: "开源 AI 编程 agent，从 Issue 做到发版",
    },
  };

  it("adds the question as item 08, collapsed, right after 07", () => {
    for (const [output, expected] of Object.entries(added)) {
      const html = shipped.get(output);
      const section = comparisonFaqSection(html);
      const items = comparisonFaqItems(html);
      expect(items, `${output}: FAQ count`).toHaveLength(8);
      expect([...section.matchAll(/<summary><span>(\d+)<\/span>/g)].map((match) => match[1]))
        .toEqual(["01", "02", "03", "04", "05", "06", "07", "08"]);
      expect(items[7].question, `${output}: item 08 question`).toBe(expected.question);
      expect(items[7].answer, `${output}: item 08 answer`).toBe(expected.answer);
      const open = [...section.matchAll(/<details class="faq-item"( open)?>/g)].map(([, flag]) => flag === " open");
      expect(open, `${output}: only item 01 ships open`).toEqual([true, false, false, false, false, false, false, false]);
    }
  });

  it("links the answer to the self-host steps, and that anchor lands on them", () => {
    for (const [output, expected] of Object.entries(added)) {
      const html = shipped.get(output);
      expect(comparisonFaqSection(html), `${output}: in-page link`)
        .toContain(`<a href="#self-host">${expected.linkText}</a>`);
      expect(html, `${output}: #self-host target`).toContain('id="self-host"');
      expect(region(html, 'id="self-host"', 'id="faq"'), `${output}: anchor reaches the install steps`)
        .toContain("raw.githubusercontent.com/orbi-build/orbi/main/install.sh");
    }
  });

  it("leaves the earlier seven questions, answers and their order as they were", () => {
    for (const [output, frozen] of Object.entries(earlier)) {
      const items = comparisonFaqItems(shipped.get(output));
      expect(items.slice(0, 7).map((item) => [item.question, item.answer]), `${output}: items 01–07`)
        .toEqual(frozen);
    }
  });

  it("keeps FAQPage mainEntity +1 with the new question and its visible answer", () => {
    for (const [output, expected] of Object.entries(added)) {
      const html = shipped.get(output);
      const items = comparisonFaqItems(html);
      const faq = jsonLdGraph(html).find((node) => node["@type"] === "FAQPage");
      expect(faq, `${output}: FAQPage JSON-LD`).toBeTruthy();
      expect(faq.mainEntity, `${output}: mainEntity count`).toHaveLength(items.length);
      expect(faq.mainEntity[7].name, `${output}: schema question`).toBe(expected.question);
      expect(faq.mainEntity[7].acceptedAnswer?.text, `${output}: schema answer`).toBe(expected.answer);
      expect(faq.mainEntity.map((item) => item.name), `${output}: schema order`)
        .toEqual(items.map((item) => item.question));
    }
  });

  it("keeps the title, description and h1 as they were", () => {
    for (const [output, expected] of Object.entries(added)) {
      const html = shipped.get(output);
      expect(html.match(/<title>([^<]*)<\/title>/)?.[1], `${output}: title`).toBe(expected.title);
      expect(html.match(/<meta name="description" content="([^"]*)"/)?.[1], `${output}: description`).toBe(expected.description);
      expect([...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map(([, h1]) => stripTags(h1)), `${output}: h1`)
        .toEqual([expected.h1]);
    }
  });
});

describe("homepage closing Cloud CTA (Issue #714)", () => {
  // Issue #1212: the closing CTA carries the same handoff as the hero, keeps
  // the free-deliveries placeholder, and keeps exactly two links — the Cloud
  // CTA and the self-host guide. The sentences are copy.
  const expected = {
    "index.html": { selfHost: "https://docs.orbi.build" },
    "zh/index.html": { selfHost: "https://docs.orbi.build/zh" },
  };

  const cta = (html, name) => {
    const match = html.match(new RegExp(`<a class="([^"]+)" data-cta="${name}" href="([^"]+)">([^<]+)<\/a>`));
    return match ? { className: match[1], href: match[2], text: match[3] } : null;
  };

  for (const [output, contract] of Object.entries(expected)) {
    it(`${output} keeps the closing CTA in the Cloud trial context`, () => {
      const html = shipped.get(output);
      const closing = region(html, '<section class="closing shell"', "</section>");
      expect(closing, `${output}: closing section`).toContain('id="closing-title"');
      expect(closing, `${output}: no trial term in the closing CTA`).not.toMatch(/__FREE_(?:DELIVERIES|TRIAL_DAYS|TRIAL)__/);
      const heroCta = cta(html, "cloud-start");
      const closingCta = cta(closing, "closing-start");
      expect(closingCta, `${output}: closing CTA exists`).toBeTruthy();
      expect(closingCta.href, `${output}: closing CTA keeps the hero's handoff`).toBe(heroCta.href);
      expect(closingCta.text, `${output}: closing CTA reuses the hero label`).toBe(heroCta.text);
      expect(closing, `${output}: self-host link`)
        .toContain(`data-cta="closing-selfhost" href="${contract.selfHost}"`);
      expect(closing.match(/<a /g) ?? [], `${output}: only Cloud CTA and self-host link`).toHaveLength(2);
    });
  }
});

describe("cloud buyer FAQ (Issue #166)", () => {
  it("sits between the three-step section and the closing CTA on both languages", () => {
    for (const { output } of CLOUD_FAQ_PAGES) {
      const main = mainRegion(shipped.get(output));
      const steps = main.indexOf('aria-labelledby="steps-title"');
      const faq = main.indexOf('<section class="faq" id="faq"');
      const closing = main.indexOf('class="closing');
      expect(steps, `${output}: three-step section missing`).toBeGreaterThan(-1);
      expect(faq, `${output}: FAQ section missing`).toBeGreaterThan(steps);
      expect(closing, `${output}: FAQ must precede the closing CTA`).toBeGreaterThan(faq);
    }
  });

  it("keeps the same item count on EN and ZH, first two open", () => {
    const counts = CLOUD_FAQ_PAGES.map(({ output }) => {
      const items = cloudFaqItems(shipped.get(output));
      // Issue #583 added the eighth buyer question (USDT annual payment), so
      // the band moves with it: the page still has to stay a short list.
      expect(items.length, `${output}: need 5–8 buyer questions`).toBeGreaterThanOrEqual(5);
      expect(items.length, `${output}: need 5–8 buyer questions`).toBeLessThanOrEqual(8);
      expect(
        items.map((item) => item.open),
        `${output}: first two open, the rest collapsed (homepage pattern)`,
      ).toEqual(items.map((_, i) => i < 2));
      for (const [i, item] of items.entries()) {
        expect(item.question, `${output} FAQ ${i + 1} summary`).not.toBe("");
        expect(item.answer, `${output} FAQ ${i + 1} answer`).not.toBe("");
      }
      return items.length;
    });
    expect(counts[0], "EN/ZH FAQ counts drifted").toBe(counts[1]);
  });

  it("parses JSON-LD and keeps FAQPage mainEntity in lockstep with the visible items", () => {
    for (const { output, faqId } of CLOUD_FAQ_PAGES) {
      const html = shipped.get(output);
      const items = cloudFaqItems(html);
      const graph = jsonLdGraph(html);
      const faqPages = graph.filter((node) => node["@type"] === "FAQPage");
      expect(faqPages, `${output}: one FAQPage node`).toHaveLength(1);
      expect(faqPages[0]["@id"], output).toBe(faqId);
      const entities = faqPages[0].mainEntity;
      expect(entities, `${output}: mainEntity count`).toHaveLength(items.length);
      for (const [i, entity] of entities.entries()) {
        expect(entity["@type"], `${output} Q${i + 1} type`).toBe("Question");
        expect(entity.name, `${output} Q${i + 1} name`).toBe(items[i].question);
        const schemaText = String(entity.acceptedAnswer?.text ?? "").replace(/\s+/g, " ").trim();
        expect(schemaText, `${output} Q${i + 1} schema`).toBe(items[i].answer);
      }
    }
  });

  it("does not copy the homepage self-host FAQ onto /cloud/", () => {
    const home = cloudFaqItems(shipped.get("index.html")).map((item) => item.question);
    expect(home.length, "homepage FAQ missing").toBeGreaterThan(0);
    for (const { output } of CLOUD_FAQ_PAGES) {
      const questions = cloudFaqItems(shipped.get(output)).map((item) => item.question);
      expect(questions, `${output} reused a homepage question`).not.toEqual(home);
      for (const question of questions) {
        expect(home, `${output}: ${question}`).not.toContain(question);
      }
    }
  });

  it("states the two-plan trial terms in visible FAQ and sharing descriptions", () => {
    // Issue #1212: the wording is copy; the placeholders, both plan prices and
    // the two share slots carrying them are the contract.
    for (const output of ["cloud/index.html", "zh/cloud/index.html"]) {
      const html = shipped.get(output);
      const faqAnswer = cloudFaqItems(html)[0]?.answer ?? "";
      expect(faqAnswer, `${output}: no trial term in the FAQ`).not.toMatch(/__FREE_(?:DELIVERIES|TRIAL_DAYS|TRIAL)__/);
      expect(faqAnswer, `${output}: FAQ names both paid plans`).toMatch(/Solo[\s\S]*Pro|Pro[\s\S]*Solo/);
      const share = html.match(/<meta (?:property="og:description"|name="twitter:description") content="([^"]+)"/g) ?? [];
      expect(share, `${output}: sharing descriptions`).toHaveLength(2);
      for (const meta of share) {
        expect(meta, `${output}: sharing price placeholders`).toContain("US$");
        expect(meta, `${output}: no trial term in the share card`).not.toMatch(/__FREE_(?:DELIVERIES|TRIAL_DAYS|TRIAL)__/);
      }
    }
  });
});

describe("Devin comparison SEO and pricing (Issue #511)", () => {
  it("ships the price-source link, pricing tokens, internal links, and one H1 in both languages", () => {
    const expectations = [
      ["compare/devin/index.html", ["/cost/", "/guides/auto-merge-ai-prs/", "/cloud/"]],
      ["zh/compare/devin/index.html", ["/zh/cost/", "/zh/guides/auto-merge-ai-prs/", "/zh/cloud/"]],
    ];
    for (const [output, links] of expectations) {
      const html = shipped.get(output).replace(/<!--[\s\S]*?-->/g, "");
      expect((html.match(/<h1\b/gi) || []), output).toHaveLength(1);
      expect(html, output).toContain('href="https://devin.ai/pricing"');
      for (const token of [
        pricing.soloMonthlyUsdToken,
        pricing.soloIncludedTokensToken,
        pricing.soloRepositoriesToken,
        pricing.monthlyUsdToken,
        pricing.includedTokensToken,
        pricing.proRepositoriesToken,
      ]) expect(html, `${output}: ${token}`).toContain(token);
      for (const link of links) expect(html, `${output}: ${link}`).toContain(`href="${link}`);
    }
  });

  it("keeps visible FAQ answers and FAQPage JSON-LD in lockstep", () => {
    for (const output of ["compare/devin/index.html", "zh/compare/devin/index.html"]) {
      const html = shipped.get(output);
      const faqSection = comparisonFaqSection(html);
      const items = [...faqSection.matchAll(/<details class="faq-item"(?: open)?[^>]*>[\s\S]*?<summary><span>[^<]*<\/span>([\s\S]*?)<\/summary>[\s\S]*?<div class="faq-answer">([\s\S]*?)<\/div>[\s\S]*?<\/details>/g)].map((match) => ({ question: stripTags(match[1]), answer: stripTags(match[2]) }));
      expect(items, output).toHaveLength(4);
      const faq = jsonLdGraph(html).find((node) => node["@type"] === "FAQPage");
      expect(faq, output).toBeTruthy();
      expect(faq.mainEntity, output).toHaveLength(items.length);
      for (const [index, entity] of faq.mainEntity.entries()) {
        expect(entity.name, `${output} Q${index + 1}`).toBe(items[index].question);
        expect(entity.acceptedAnswer.text, `${output} Q${index + 1}`).toBe(items[index].answer);
      }
    }
  });

  // Issue #795: the page claimed a "Free, Solo, Pro" Cloud tier, while /cloud/
  // sells two paid plans (Solo, Pro) each starting with a __FREE_TRIAL__.
  // Issue #1212: the sentence stating that is copy; what is pinned is the
  // placeholder and the absence of a Free tier.
  it("describes Cloud as two paid plans with a trial, never a Free tier (Issue #795)", () => {
    for (const output of ["compare/devin/index.html", "zh/compare/devin/index.html"]) {
      const html = shipped.get(output);
      expect(html, `${output}: no trial term on the comparison page`).not.toMatch(/__FREE_(?:DELIVERIES|TRIAL_DAYS|TRIAL)__/);
      // The only remaining "Free" mentions are Devin's own plan names in the
      // dated source list, never Orbi's Cloud tiers (Issue #795).
      expect(html, `${output}: no Free Cloud tier`).not.toMatch(/Free,\s*Solo|Free、Solo/);
    }
  });
});

// Issue #540 removed the privacy-copy regex tests (Issue #276): they pinned
// the privacy sentences verbatim. The private-repo link ban lives on in the
// "public link safety (Issue #500)" block below.

// Issue #221: status.orbi.build went live 2026-09-18; the only way to find it
// was to already know the URL. The footer links it on every page (after
// Releases, no target="_blank", same as GitHub and X).
describe("status page link (Issue #221)", () => {
  it("links https://status.orbi.build from the footer right after Releases, on en and zh", () => {
    for (const output of ["index.html", "zh/index.html"]) {
      const footer = footerRegion(shipped.get(output));
      const releases = footer.indexOf('href="https://github.com/orbi-build/orbi/releases"');
      const status = footer.indexOf('href="https://status.orbi.build"');
      expect(releases, `${output}: Releases link missing`).toBeGreaterThan(-1);
      expect(status, `${output}: status link missing from the footer`).toBeGreaterThan(releases);
    }
  });

  it("labels the link Status on en and 状态 on zh, with no target attribute", () => {
    const en = footerRegion(shipped.get("index.html"));
    const zh = footerRegion(shipped.get("zh/index.html"));
    expect(en).toContain('href="https://status.orbi.build">Status</a>');
    expect(zh, "the zh footer must not show the English label").toContain('href="https://status.orbi.build">状态</a>');
    for (const [output, footer] of [["index.html", en], ["zh/index.html", zh]]) {
      expect(footer, `${output}: status link must not open a new tab`).not.toMatch(
        /<a[^>]*status\.orbi\.build[^>]*target=/,
      );
    }
  });
});

// Issue #308: the primary-nav CTA introduces Cloud before authorization. Walking
// every built index.html keeps both language trees on the same funnel contract.
describe("nav CTA introduces the Cloud page (Issue #308)", () => {
  it("uses a language-aware Cloud landing href in the shared partial", async () => {
    const partial = await readFile(join(ROOT, "site", "partials", "nav.html"), "utf8");
    expect(partial).toContain('href="{{CLOUD_HREF}}"');
  });

  it("drops the Sign in link and keeps one GitHub start CTA (Issue #941)", async () => {
    // Issue #528 added a separate Sign in text link left of the CTA. Since
    // orbi-cloud#1362 both entries are the same route (GitHub authorization,
    // then the console for an installed App or the App install page for a new
    // user), so the label that promised "just sign in" is gone and the single
    // button says what the click does. data-cta="nav-start" is unchanged so
    // the click statistics stay comparable.
    const partial = await readFile(join(ROOT, "site", "partials", "nav.html"), "utf8");
    expect(partial, "the nav partial must not offer a separate Sign in link").not.toContain("nav-signin");
    expect(partial, "nav partial carries the GitHub tracking slot").toContain(
      '<a data-cta="nav-github" href="https://github.com/orbi-build/orbi">GitHub</a>',
    );
    expect(partial, "nav partial carries the renamed primary CTA").toContain(
      '<a class="nav-apply" data-cta="nav-start" href="{{CLOUD_HREF}}">{{APPLY_LABEL}}</a>',
    );
  });

  it("ships no nav-signin link on any built page (Issue #941)", () => {
    expect(shipped.size, "need the built pages").toBeGreaterThan(5);
    for (const [output, html] of shipped) {
      expect(html, `${output}: the nav Sign in link must be gone`).not.toContain('data-cta="nav-signin"');
    }
  });

  // Issue #977 renames the CTA so it says which product the click enters;
  // the GitHub authorization expectation is unchanged (Issue #941).
  it("labels the nav CTA Start Cloud with GitHub on en and 用 GitHub 登录 Cloud on zh (Issues #941, #977, #1797)", () => {
    for (const [output, label, loginPath] of [
      ["index.html", "Start Cloud with GitHub", "/cloud/login"],
      ["zh/index.html", "用 GitHub 登录 Cloud", "/zh/cloud/login"],
    ]) {
      const nav = navRegion(shipped.get(output));
      expect(nav, `${output}: nav CTA label`).toContain(
        `<a class="nav-apply" data-cta="nav-start" href="${loginPath}">${label}</a>`,
      );
      expect(nav, `${output}: nav GitHub tracking attribute missing`).toContain(
        '<a data-cta="nav-github" href="https://github.com/orbi-build/orbi">GitHub</a>',
      );
    }
  });

  it("points the primary-nav CTA at the language Cloud page on every built index.html", async () => {
    const listIndex = async (dir, prefix = "") => {
      const out = [];
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          out.push(...(await listIndex(join(dir, entry.name), `${prefix}${entry.name}/`)));
        } else if (entry.name === "index.html") {
          out.push(`${prefix}${entry.name}`);
        }
      }
      return out.sort();
    };
    // Walk the build products, never a hardcoded page list: a new page that
    // forgets the Cloud login destination fails here instead of shipping Apply.
    const outputs = (await listIndex(builtDir)).filter((output) => !output.startsWith("aiready/"));
    expect(outputs.length, "need at least the five funnel pages").toBeGreaterThanOrEqual(5);
    for (const output of outputs) {
      const html = await readFile(join(builtDir, output), "utf8");
      const nav = navRegion(html);
      const cta = nav.match(/<a class="nav-apply" data-cta="nav-start" href="([^"]+)">([^<]*)<\/a>/);
      expect(cta, `${output}: missing the primary-nav CTA`).toBeTruthy();
      const loginPath = output.startsWith("zh/") ? "/zh/cloud/login" : "/cloud/login";
      expect(cta[1], `${output}: nav CTA must use the language login handoff`).toBe(loginPath);
      const label = output.startsWith("zh/") ? "用 GitHub 登录 Cloud" : "Start Cloud with GitHub";
      expect(cta[2], `${output}: nav CTA label`).toBe(label);
    }
  });

  it("keeps Cloud page CTAs on the matching language login handoff", () => {
    for (const [output, loginPath] of [["cloud/index.html", "/cloud/login"], ["zh/cloud/index.html", "/zh/cloud/login"]]) {
      const html = shipped.get(output);
      expect(html.split(`href="${loginPath}"`).length - 1, `${output}: missing language login CTA`).toBe(5);
    }
  });
});

// Issue #711: every page has the same primary nav. The former Guides entry,
// every Resources destination and the language switch live in the footer; the
// mobile hamburger opens the same nav DOM. Issue #941 drops the Sign in link,
// leaving five.
describe("five-link primary nav and relocated links (Issue #711)", () => {
  // Issue #1212: hrefs and labels only — the dropdown descriptions these
  // entries used to carry are copy and are no longer rendered or pinned.
  const RESOURCES = {
    en: {
      label: "Resources",
      items: [
        ["/evidence/", "Orbi builds Orbi"],
        ["/proof/", "Public delivery records"],
        ["/benchmark/", "How we test the harness"],
        ["/guides/pi-coding-agent/", "Pi series: how Orbi is built"],
        ["/cost/", "Cost per merged PR"],
        ["/aiready/", "ai-ready: 12 factors"],
        ["/compare/", "Orbi vs alternatives"],
        ["/blog/", "Blog"],
      ],
    },
    zh: {
      label: "资源",
      items: [
        ["/zh/evidence/", "Orbi 交付自己的记录"],
        ["/zh/proof/", "公开的交付记录"],
        ["/zh/benchmark/", "我们怎么测 harness"],
        ["/zh/guides/pi-coding-agent/", "Pi 系列：Orbi 是怎么实现的"],
        ["/zh/cost/", "每个 PR 花多少钱"],
        ["/aiready/zh/", "ai-ready 12 要素"],
        ["/zh/compare/", "与同类工具对比"],
        ["/zh/blog/", "博客"],
      ],
    },
  };

  it("keeps the primary navigation to five links", () => {
    for (const page of [...pages.filter((p) => p.nav), ...posts]) {
      const links = [...navRegion(shipped.get(page.output)).matchAll(/<a\b[^>]*>([^<]*)<\/a>/g)]
        .map(([, label]) => label.trim());
      expect(links, `${page.output}: primary navigation`).toEqual(
        page.lang === "zh"
          ? ["产品怎么运作", "价格", "文档", "GitHub", "用 GitHub 登录 Cloud"]
          : ["How it works", "Pricing", "Docs", "GitHub", "Start Cloud with GitHub"],
      );
      const nav = navRegion(shipped.get(page.output));
      expect(nav, `${page.output}: GitHub CTA tracking`).toContain(
        '<a data-cta="nav-github" href="https://github.com/orbi-build/orbi">GitHub</a>',
      );
      const startLabel = page.lang === "zh" ? "用 GitHub 登录 Cloud" : "Start Cloud with GitHub";
      expect(nav, `${page.output}: nav-start CTA tracking`).toMatch(
        new RegExp(`<a class="nav-apply" data-cta="nav-start" href="(?:/(?:zh/)?cloud/login|https://orbi\\.build/(?:zh/)?cloud/login)">${startLabel}</a>`),
      );
      expect(nav, `${page.output}: the Sign in link must be gone`).not.toContain('data-cta="nav-signin"');
    }
  });

  it("keeps Guides and Resources links in the footer", () => {
    for (const page of [...pages.filter((p) => p.nav), ...posts]) {
      const footer = footerRegion(shipped.get(page.output));
      const siteBase = page.nav?.siteBase ?? "";
      const guidesHref = `${siteBase}${page.lang === "zh" ? "/zh/guides/" : "/guides/"}`;
      expect(footer, `${page.output}: footer lost the Guides index`).toContain(
        `<a href="${guidesHref}">${page.lang === "zh" ? "指南" : "Guides"}</a>`,
      );
      expect(footer, `${page.output}: footer lost Guides`).toContain(page.lang === "zh" ? "Issue 到发版" : "Issue to release");
      expect(footer, `${page.output}: footer lost Resources`).toContain(page.lang === "zh" ? "博客" : "Blog");
      expect(footer, `${page.output}: footer lost language switch`).toMatch(/<a href="[^"]+" lang="(?:zh-CN|en)"/);
    }
  });

  it("uses all seven resource labels in the footer without dropdown descriptions", () => {
    const surfaces = [...pages.filter((p) => p.nav), ...posts];
    for (const page of surfaces) {
      const expected = RESOURCES[page.lang];
      const siteBase = page.nav?.siteBase ?? "";
      const footer = footerRegion(shipped.get(page.output));
      const resources = region(footer, `<h2>${page.lang === "zh" ? "资源" : "Resources"}</h2>`, `</div>`);
      const items = [...resources.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)]
        .map((match) => [match[1], match[2]]);
      // Issue #1668 opens the two language homes' Resources group with the
      // delivery data page; that home-only entry is asserted separately.
      if (page.output === "index.html" || page.output === "zh/index.html") items.shift();
      const expectedItems = expected.items.map(([href, label]) => [
        `${siteBase}${href}`,
        label,
      ]);
      expect(items.slice(0, expectedItems.length), `${page.output}: footer resource labels drifted`).toEqual(expectedItems);
    }
  });

  it("does not ship the old resource labels as navigation or footer link text", () => {
    const rendered = [...shipped.values()].map((html) => html.replace(/<!--[\s\S]*?-->/g, "")).join("\n");
    for (const label of ["证据", "方法", "对比", "Evidence", "Method", "Comparisons"]) {
      expect(rendered).not.toMatch(new RegExp(`<(?:a|button)[^>]*>\\s*${label}\\s*(?:<|$)`));
    }
  });

  // demo.js boots the hamburger and the dropdown (demo.js bootNavigation); a
  // nav page without the script ships controls that can never open.
  it("loads demo.js on every page carrying the primary nav", () => {
    const surfaces = [...pages.filter((p) => p.nav), ...posts];
    for (const page of surfaces) {
      expect(shipped.get(page.output), `${page.output}: nav page must load /demo.js`).toContain(
        '<script src="/demo.js" defer></script>',
      );
    }
  });

  it("lands the Method entry on a page the build actually ships", () => {
    for (const output of ["aiready/index.html", "aiready/zh/index.html"]) {
      expect(shipped.get(output), `${output} must ship for the nav Method link`).toBeTruthy();
    }
  });
});

// Issue #180: /cloud/ is the pricing page, not a clone of /cost/. Issue
// #1212 dropped the pinned coupon phrasings — the split is now checked by
// structure: the competitor billing sources the /cost/ essay cites stay off
// /cloud/, while the Cloud page keeps its own pricing section.
describe("cloud copy is not a cost-page clone (Issue #180)", () => {
  it("keeps the competitor billing docs on /cost/, not on /cloud/", async () => {
    for (const relativePath of ["site/pages/cloud/index.html", "site/pages/zh/cloud/index.html"]) {
      const html = await readFile(join(ROOT, relativePath), "utf8");
      expect(html, relativePath).toContain('id="pricing"');
      for (const competitorSource of ["https://docs.devin.ai/admin/billing", "https://docs.factory.ai/pricing"]) {
        expect(html, relativePath + ": " + competitorSource).not.toContain(competitorSource);
      }
    }
  });
});

// Issue #186: the homepage one-liner is the canonical aiready.sh entry.
// orbi.build/install.sh remains the underlying asset, never the primary command.
describe("canonical install one-liner (Issue #186)", () => {
  const canonical = "curl -fsSL https://aiready.sh | sh";

  const snippetOf = (html) => html.match(/<code data-copy-source>([^<]*)<\/code>/)?.[1] ?? null;
  // Issue #1181: the homepage no longer hand-writes the copy button, so the
  // build is what marks the block it makes copyable. The source still has to
  // carry the same one-liner as its first code block.
  const sourceSnippetOf = (html) => html.match(/<pre><code>([^<]*)<\/code><\/pre>/)?.[1] ?? null;

  it("uses aiready.sh on the English and Chinese homepages", () => {
    for (const output of ["index.html", "zh/index.html"]) {
      const snippet = snippetOf(shipped.get(output));
      expect(snippet, `${output}: missing copyable install snippet`).toBe(canonical);
    }
  });

  it("keeps homepage sources on the same command", async () => {
    for (const rel of ["site/pages/index.html", "site/pages/zh/index.html"]) {
      const html = await readFile(join(ROOT, rel), "utf8");
      expect(sourceSnippetOf(html), `${rel}: missing install snippet`).toBe(canonical);
    }
  });
});

// Issue #807: Cursor 2.0 renamed Background Agents to Cloud Agents (2025-10-29),
// but the old name still carries more search demand than the new one. The page
// leads with the old name on title, h1, hero lede and share metadata, names the
// current one beside it, and cites the changelog that recorded the rename.
// Issue #1212: the names are the contract; the sentences built around them are
// copy.
describe("Cursor page names the Background Agents rename (Issue #807)", () => {
  const outputs = ["compare/cursor/index.html", "zh/compare/cursor/index.html"];

  it("leads with the old name and names the current one beside it", () => {
    for (const output of outputs) {
      const html = shipped.get(output);
      const slots = {
        title: html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "",
        h1: html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "",
        "hero lede": region(html, '<p class="hero-lede">', "</p>"),
        "meta description": html.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? "",
        "og:title": html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] ?? "",
        "twitter:title": html.match(/<meta name="twitter:title" content="([^"]+)"/)?.[1] ?? "",
        "JSON-LD headline": [...html.matchAll(/"headline":"([^"]+)"/g)].map((match) => match[1]).join(" "),
      };
      for (const [slot, value] of Object.entries(slots)) {
        expect(value, `${output}: ${slot} names the old product`).toContain("Background Agents");
        // The h1 keeps the old name only — the rename is named beside it in
        // the metadata and the hero lede (Issue #807).
        if (slot !== "h1") expect(value, `${output}: ${slot} names the current product`).toContain("Cloud Agents");
      }
    }
  });

  it("cites the 2.0 changelog that recorded the rename", () => {
    for (const output of outputs) {
      const sources = region(shipped.get(output), '<ul class="source-list">', "</ul>");
      expect(sources, `${output}: changelog source link`).toContain(
        'href="https://cursor.com/changelog/2-0"',
      );
    }
  });
});

describe("Cursor Cloud Agents comparison contract (Issue #199)", () => {
  it("ships both Cursor mirrors with Article metadata, hreflang, and sitemap entries", () => {
    const en = shipped.get("compare/cursor/index.html");
    const zh = shipped.get("zh/compare/cursor/index.html");
    for (const [output, html, canonical, mirror] of [
      ["compare/cursor/index.html", en, "https://orbi.build/compare/cursor/", "https://orbi.build/zh/compare/cursor/"],
      ["zh/compare/cursor/index.html", zh, "https://orbi.build/zh/compare/cursor/", "https://orbi.build/compare/cursor/"],
    ]) {
      expect(html, `${output}: missing output`).toBeTruthy();
      expect(html).toContain('type="application/ld+json"');
      expect(html).toContain('"@type":"Article"');
      expect(html).toContain(`rel="canonical" href="${canonical}"`);
      expect(html).toContain(`hreflang="${output.startsWith("zh/") ? "en" : "zh-CN"}" href="${mirror}"`);
    }
    expect(shippedSitemap).toContain("https://orbi.build/compare/cursor/");
    expect(shippedSitemap).toContain("https://orbi.build/zh/compare/cursor/");
  });
});

describe("Claude Code comparison contract (Issue #198)", () => {
  it("ships both Claude Code mirrors with Article metadata, hreflang, and discovery links", () => {
    const en = shipped.get("compare/claude-code/index.html");
    const zh = shipped.get("zh/compare/claude-code/index.html");
    for (const [output, html, canonical, mirror] of [
      ["compare/claude-code/index.html", en, "https://orbi.build/compare/claude-code/", "https://orbi.build/zh/compare/claude-code/"],
      ["zh/compare/claude-code/index.html", zh, "https://orbi.build/zh/compare/claude-code/", "https://orbi.build/compare/claude-code/"],
    ]) {
      expect(html, `${output}: missing output`).toBeTruthy();
      expect(html).toContain('type="application/ld+json"');
      expect(html).toContain('"@type":"Article"');
      expect(html).toContain(`rel="canonical" href="${canonical}"`);
      expect(html).toContain(`hreflang="${output.startsWith("zh/") ? "en" : "zh-CN"}" href="${mirror}"`);
    }
    expect(shippedSitemap).toContain("https://orbi.build/compare/claude-code/");
    expect(shippedSitemap).toContain("https://orbi.build/zh/compare/claude-code/");
    expect(shipped.get("compare/index.html")).toContain("/compare/claude-code/");
    expect(shipped.get("zh/compare/index.html")).toContain("/zh/compare/claude-code/");
    expect(shipped.get("index.html")).toContain("/compare/claude-code/");
    expect(shipped.get("zh/index.html")).toContain("/zh/compare/claude-code/");
  });
});

describe("Google Jules comparison contract (Issue #200)", () => {
  it("ships both Jules mirrors with Article metadata, hreflang, and sitemap entries", () => {
    const en = shipped.get("compare/jules/index.html");
    const zh = shipped.get("zh/compare/jules/index.html");
    for (const [output, html, canonical, mirror] of [
      ["compare/jules/index.html", en, "https://orbi.build/compare/jules/", "https://orbi.build/zh/compare/jules/"],
      ["zh/compare/jules/index.html", zh, "https://orbi.build/zh/compare/jules/", "https://orbi.build/compare/jules/"],
    ]) {
      expect(html, `${output}: missing output`).toBeTruthy();
      expect(html).toContain('type="application/ld+json"');
      expect(html).toContain('"@type":"Article"');
      expect(html).toContain(`rel="canonical" href="${canonical}"`);
      expect(html).toContain(`hreflang="${output.startsWith("zh/") ? "en" : "zh-CN"}" href="${mirror}"`);
    }
    expect(shippedSitemap).toContain("https://orbi.build/compare/jules/");
    expect(shippedSitemap).toContain("https://orbi.build/zh/compare/jules/");
  });
});

// Issue #889: the dated comparison, benchmark and guide pages state a real
// publish and update date in their Article JSON-LD, so a search engine reads
// the same freshness a reader sees instead of a missing-date default.
// dateModified is the newest verification or update date the page visibly
// states; the current dates are pinned here, and each one must still appear in
// the page outside its JSON-LD, so a guessed date cannot ship.
describe("Article publish and update dates (Issue #889)", () => {
  const DATED_PAGES = {
    "compare/claude-code/index.html": ["2026-09-17", "2026-12-24"],
    "zh/compare/claude-code/index.html": ["2026-09-17", "2026-12-24"],
    "compare/codex/index.html": ["2026-09-07", "2026-10-18"],
    "zh/compare/codex/index.html": ["2026-09-07", "2026-10-18"],
    "compare/cursor/index.html": ["2026-09-17", "2026-12-21"],
    "zh/compare/cursor/index.html": ["2026-09-17", "2026-12-21"],
    "compare/devin/index.html": ["2026-09-07", "2026-12-18"],
    "zh/compare/devin/index.html": ["2026-09-07", "2026-09-24"],
    "compare/github-copilot-coding-agent/index.html": ["2026-09-07", "2026-10-08"],
    "zh/compare/github-copilot-coding-agent/index.html": ["2026-09-07", "2026-09-24"],
    "compare/hermes-agent/index.html": ["2026-09-07", "2026-12-16"],
    "zh/compare/hermes-agent/index.html": ["2026-09-07", "2026-12-16"],
    "compare/jules/index.html": ["2026-09-17", "2026-12-17"],
    "zh/compare/jules/index.html": ["2026-09-17", "2026-12-17"],
    "compare/keelen/index.html": ["2026-09-24", "2026-09-24"],
    "zh/compare/keelen/index.html": ["2026-09-24", "2026-09-24"],
    "compare/managed-agents/index.html": ["2026-09-07", "2026-09-07"],
    "zh/compare/managed-agents/index.html": ["2026-09-07", "2026-09-07"],
    "compare/openclaw/index.html": ["2026-09-07", "2026-10-18"],
    "zh/compare/openclaw/index.html": ["2026-09-07", "2026-09-07"],
    "compare/openhands/index.html": ["2026-09-07", "2026-09-07"],
    "zh/compare/openhands/index.html": ["2026-09-07", "2026-09-07"],
    "compare/orca/index.html": ["2026-09-12", "2026-09-12"],
    "zh/compare/orca/index.html": ["2026-09-12", "2026-09-12"],
    "benchmark/index.html": ["2026-09-30", "2026-09-30"],
    "zh/benchmark/index.html": ["2026-09-30", "2026-09-30"],
    "guides/self-hosted-coding-agent/index.html": ["2026-09-26", "2026-10-20"],
    "zh/guides/self-hosted-coding-agent/index.html": ["2026-09-26", "2026-10-20"],
    "guides/pi-coding-agent/index.html": ["2026-10-05", "2026-11-10"],
    "zh/guides/pi-coding-agent/index.html": ["2026-10-05", "2026-11-10"],
  };
  const PUBLISHER = {
    "@type": "Organization",
    name: "Orbi",
    url: "https://orbi.build/",
    logo: { "@type": "ImageObject", url: "https://orbi.build/logo-mark.svg" },
  };

  // Dates inside the JSON-LD do not count as visible: the structured data must
  // agree with a date the reader can see, not only with itself.
  // Neither do the dates inside the generated `.series-list` (Issue #1085): that list
  // indexes series posts by their own publication date, and a newer post is not
  // the guide being re-verified, so only the page's own copy can raise
  // dateModified.
  // Issue #1465 added the generated byline between the title and the lede; it
  // repeats the page's own JSON-LD dates, so counting it here would let a
  // guessed date pass by agreeing with itself — only the page's own copy counts.
  const visibleDates = (html) => [...html
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "")
    .replace(/<ul class="series-list">[\s\S]*?<\/ul>/g, "")
    .replace(/<p class="post-byline">[\s\S]*?<\/p>/g, "")
    .matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)].map((match) => match[0]);

  it("carries datePublished, dateModified, a Person author and a publisher", () => {
    for (const [output, [published, modified]] of Object.entries(DATED_PAGES)) {
      const html = shipped.get(output);
      expect(html, `${output}: missing output`).toBeTruthy();
      const article = articleOf(html);
      expect(article, `${output}: missing Article`).toBeTruthy();
      expect(article.datePublished, `${output}: datePublished`).toBe(published);
      expect(article.dateModified, `${output}: dateModified`).toBe(modified);
      expect(article.author, output).toEqual({
        "@type": "Person",
        name: AUTHOR_RECORD.name,
        url: `https://orbi.build${output.startsWith("zh/") ? "/zh" : ""}/about/${AUTHOR_RECORD.slug}/`,
        sameAs: AUTHOR_RECORD.sameAs,
      });
      expect(article.publisher, output).toEqual(PUBLISHER);
    }
  });

  it("keeps dateModified equal to the newest date the page visibly states", () => {
    for (const [output, [, modified]] of Object.entries(DATED_PAGES)) {
      const visible = visibleDates(shipped.get(output));
      expect(visible, `${output}: the page states no date outside its JSON-LD`).toContain(modified);
      expect(visible.slice().sort().at(-1), `${output}: newest visible date`).toBe(modified);
    }
  });

  // Issue #1085: a new series post carries its own publication date into the
  // generated `.series-list`, and before this test read only the guide's own
  // copy that date was counted as the guide's update date, so publishing a post
  // reddened the suite. The two directions are pinned here against the shipped
  // pages: a later series post must not move the answer, and a guide Update log
  // that disagrees with dateModified must still be caught.
  it("reads the guide's own dates past the generated series list", () => {
    for (const output of ["guides/pi-coding-agent/index.html", "zh/guides/pi-coding-agent/index.html"]) {
      const html = shipped.get(output);
      const modified = DATED_PAGES[output][1];
      const seriesList = /<ul class="series-list">[\s\S]*?<\/ul>/.exec(html);
      expect(seriesList, `${output}: series list`).toBeTruthy();

      const withLaterPost = html.replace(
        seriesList[0],
        seriesList[0].replace("</ul>", '  <li><a href="/blog/date-gate-repro/">Newer series post</a> <time datetime="2026-12-31">2026-12-31</time></li>\n</ul>'),
      );
      expect(withLaterPost, `${output}: fixture inserted`).not.toBe(html);
      expect(visibleDates(withLaterPost).sort().at(-1), `${output}: a newer series post must not move dateModified`).toBe(modified);

      const updateLog = /<h2 id="[^"]*">(?:Update log|更新记录)<\/h2>[\s\S]*?<\/ul>/.exec(html);
      expect(updateLog, `${output}: visible Update log`).toBeTruthy();
      const shiftedLog = updateLog[0].replace(`<li>${modified}`, "<li>2026-12-31");
      expect(shiftedLog, `${output}: Update log fixture`).not.toBe(updateLog[0]);
      const withShiftedLog = html.replace(updateLog[0], shiftedLog);
      const newest = visibleDates(withShiftedLog).sort().at(-1);
      expect(newest, `${output}: a guide Update log past dateModified must still fail`).not.toBe(modified);
      expect(newest).toBe("2026-12-31");
    }
  });

  it("gives the Pi hub an Article next to its breadcrumb", () => {
    for (const output of ["guides/pi-coding-agent/index.html", "zh/guides/pi-coding-agent/index.html"]) {
      const html = shipped.get(output);
      expect(articleOf(html), `${output}: Article`).toBeTruthy();
      expect(jsonLdObjects(html).some((entry) => entry["@type"] === "BreadcrumbList"), `${output}: breadcrumb`).toBe(true);
    }
  });
});

// Issue #212: /blog/ on the root domain. Posts are Markdown files under
// content/blog/ (en) and content/blog/zh/ (zh); the build renders them through
// the shared chrome, derives both language indexes from the content directory
// (no hand-maintained list), and ships the English posts as an RSS 2.0 feed
// at /blog/feed.xml.
describe("blog (Issue #212)", () => {
  const enPost = () => posts.find((post) => post.lang === "en");
  const zhPost = () => posts.find((post) => post.lang === "zh");

  it("derives the posts from the content directory, sorted newest first with the slug as tiebreaker", async () => {
    expect(enPost(), "the first post must ship").toBeTruthy();
    expect(zhPost(), "the first post must have a zh mirror").toBeTruthy();
    const dates = posts.map((post) => post.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("renders both language indexes from the content directory with title, date, summary and link", () => {
    expect(enPost(), "the first post must ship").toBeTruthy();
    expect(zhPost(), "the first post must have a zh mirror").toBeTruthy();
    for (const [indexOutput, post] of [["blog/index.html", enPost()], ["zh/blog/index.html", zhPost()]]) {
      const html = shipped.get(indexOutput);
      expect(html, `${indexOutput}: missing output`).toBeTruthy();
      expect(html, `${indexOutput}: post link`).toContain(`<a href="${post.href}">${post.headline}</a>`);
      expect(html, `${indexOutput}: post summary`).toContain(post.summary);
      expect(html, `${indexOutput}: post date`).toContain(`<time datetime="${post.date}">${post.date}</time>`);
    }
  });

  it("renders each post with the shared chrome, a canonical link and article og meta from its front matter", () => {
    for (const post of [enPost(), zhPost()]) {
      const html = shipped.get(post.output);
      const url = `https://orbi.build${post.href}`;
      expect(html).toContain(`<link rel="canonical" href="${url}">`);
      expect(html).toContain('<meta property="og:type" content="article">');
      expect(html).toContain(`<meta property="og:title" content="${post.headline}">`);
      expect(html).toContain(`<meta property="og:description" content="${post.summary}">`);
      expect(html).toContain(`<meta property="og:url" content="${url}">`);
      expect(html).toContain(`<meta property="article:published_time" content="${post.date}">`);
      expect(html, `${post.output}: shared nav must render`).toContain('<nav id="');
      expect(html, `${post.output}: shared footer must render`).toContain('<footer class="site-footer shell">');
    }
  });

  // Issue #863: the post template used to hard-code the site default
  // og.png on top of the per-post card renderPostMeta() derives from front
  // matter, so every post page shipped two og:image tags and a crawler could
  // pick the generic one. The per-post card must be the only one.
  it("ships exactly one og:image per post page, taken from that post's front matter (Issue #863)", async () => {
    const expected = new Map(posts.map((post) => [post.output, `https://orbi.build${post.image}`]));
    expect(expected.size, "the blog must ship at least one post").toBeGreaterThan(0);

    // The gate reads the shipped public/ tree, so a post directory that the
    // content list does not know about cannot hide a duplicate here.
    const outputs = [];
    for (const dir of ["blog", "zh/blog"]) {
      const entries = await readdir(join(ROOT, "public", dir), { withFileTypes: true });
      const slugs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
      expect(slugs.length, `public/${dir}`).toBeGreaterThan(0);
      outputs.push(...slugs.map((slug) => `${dir}/${slug}/index.html`));
    }
    expect(outputs.sort(), "every post directory must come from content/blog/**").toEqual([...expected.keys()].sort());

    for (const output of outputs) {
      const html = shipped.get(output);
      const tags = [...html.matchAll(/<meta\s+property=["']og:image["'][^>]*>/gi)].map((match) => match[0]);
      expect(tags, `${output}: og:image count`).toHaveLength(1);
      expect(tags[0], `${output}: og:image must be this post's card`)
        .toContain(`content="${expected.get(output)}"`);
    }
  });

  it("renders one compact localized CTA after the second paragraph on posts with three paragraphs", () => {
    for (const post of posts) {
      const html = shipped.get(post.output);
      const body = html.match(/<article class="post-body">([\s\S]*?)<aside class="post-cta">/)?.[1] ?? "";
      const paragraphs = [...body.matchAll(/<p\b[\s\S]*?<\/p>/g)];
      const inline = body.match(/<aside class="post-cta-inline">[\s\S]*?<\/aside>/g) ?? [];
      expect(paragraphs.length, `${post.output}: rendered paragraphs`).toBeGreaterThanOrEqual(3);
      expect(inline, `${post.output}: inline CTA count`).toHaveLength(1);
      const secondParagraphEnd = paragraphs[1].index + paragraphs[1][0].length;
      const inlineStart = body.indexOf(inline[0]);
      expect(inlineStart, `${post.output}: inline CTA follows paragraph two`).toBe(secondParagraphEnd);
      const expected = post.lang === "zh"
        ? {
            title: "Orbi 把你的 Issue 一路做到发版。",
            button: "开始使用 Orbi Cloud →",
            href: "/zh/cloud/login",
          }
        : {
            title: "Orbi takes your Issues all the way to a release.",
            button: "Start with Orbi Cloud →",
            href: "/cloud/login",
          };
      expect(inline[0]).toContain(`<span>${expected.title}</span>`);
      expect(inline[0]).toContain(`<a class="button button-signal" data-cta="post-inline-start" href="${expected.href}">${expected.button}</a>`);
    }
  });

  it("does not add the inline CTA when fewer than three paragraphs are rendered", () => {
    const cta = `<aside class="post-cta-inline">inline</aside>`;
    expect(insertInlinePostCta("<p>one</p><p>two</p>", cta)).toBe("<p>one</p><p>two</p>");
    expect(insertInlinePostCta("<p>one</p><p>two</p><p>three</p>", cta)).toBe(`<p>one</p><p>two</p>${cta}<p>three</p>`);
  });

  it("renders one localized registration CTA after every post body and before related posts", () => {
    for (const post of posts) {
      const html = shipped.get(post.output);
      const cta = html.match(/<aside class="post-cta">[\s\S]*?<\/aside>/g) ?? [];
      const expected = post.lang === "zh"
        ? {
            title: "Orbi 把你的 Issue 一路做到发版。",
            button: "开始使用 Orbi Cloud →",
            note: "先订阅，14 天内不满意全额退款 · 只授权你选的仓库",
            href: "/zh/cloud/login",
            selfHost: "想自己部署？开源免费（AGPL）→",
          }
        : {
            title: "Orbi takes your Issues all the way to a release.",
            button: "Start with Orbi Cloud →",
            note: "Subscribe first, 14-day full refund · Orbi only sees the repos you pick",
            href: "/cloud/login",
            selfHost: "Prefer to self-host? It's open source (AGPL) →",
          };
      expect(cta, `${post.output}: CTA count`).toHaveLength(1);
      const [block] = cta;
      const relatedHeading = post.lang === "zh" ? '<h2 id="相关">' : '<h2 id="related">';
      expect(html.indexOf(block), `${post.output}: CTA precedes related posts`).toBeLessThan(html.indexOf(relatedHeading));
      expect(block).toContain(`<h2>${expected.title}</h2>`);
      expect(block).toContain(`<a class="button button-signal" data-cta="post-start" href="${expected.href}">${expected.button}</a>`);
      expect(block).toContain(`<p class="post-cta-note">${expected.note}</p>`);
      expect(block).toContain(`<a class="post-cta-link" data-cta="post-selfhost" href="https://github.com/orbi-build/orbi">${expected.selfHost}</a>`);
    }
  });

  it("renders each post's Markdown body as HTML under the front-matter title", () => {
    for (const post of [enPost(), zhPost()]) {
      const html = shipped.get(post.output);
      expect(html, `${post.output}: title from front matter`).toContain(`<h1 id="post-title">${post.title}</h1>`);
      // Every post ships Markdown links; the rendered body must carry them
      // as HTML, produced by marked. Assert the shapes, not one post's URL,
      // so a later post cannot fail on its own links. Not every post ships a
      // fenced code block (the Issue #552 post ships none), so only the
      // absence of raw fences is pinned here.
      expect(html, `${post.output}: no raw markdown fences survive`).not.toContain("```");
      expect(html, `${post.output}: rendered link`).toMatch(/<a href="https:\/\/[^"]+">/);
      expect(html, `${post.output}: no raw markdown link syntax survives`).not.toMatch(/\]\(https:\/\//);
    }
  });

  it("generates an RSS 2.0 feed of the English posts that parses as XML with one item per post", async () => {
    const builtFeed = await readFile(join(builtDir, "blog", "feed.xml"), "utf8");
    expect(builtFeed, "public/blog/feed.xml drifted from the build").toBe(shippedFeed);
    // A real XML parse, not a regex, over the shipped file's actual bytes:
    // python3 is already a standing requirement of this repository's CI
    // (tests.test_landing runs on it in every workflow).
    const parsed = JSON.parse(execFileSync("python3", ["-c", `
import json, sys, xml.etree.ElementTree as ET
root = ET.parse(sys.argv[1]).getroot()
channel = root.find("channel")
print(json.dumps({
    "root": root.tag,
    "version": root.get("version"),
    "title": channel.findtext("title"),
    "link": channel.findtext("link"),
    "items": [{"title": i.findtext("title"), "link": i.findtext("link"),
               "guid": i.findtext("guid"), "guidAttr": i.find("guid").get("isPermaLink"),
               "pubDate": i.findtext("pubDate"), "description": i.findtext("description")}
              for i in channel.findall("item")],
}))
`, join(ROOT, "public", "blog", "feed.xml")], { timeout: 30_000, encoding: "utf8" }));
    const enItems = posts.filter((post) => post.lang === "en");
    expect(parsed.root).toBe("rss");
    expect(parsed.version).toBe("2.0");
    expect(parsed.title).toBe("Orbi Blog");
    expect(parsed.link).toBe("https://orbi.build/blog/");
    expect(parsed.items, "one item per English post, newest first").toHaveLength(enItems.length);
    for (const [i, item] of parsed.items.entries()) {
      expect(item.title).toBe(enItems[i].headline);
      expect(item.link).toBe(`https://orbi.build${enItems[i].href}`);
      expect(item.guid).toBe(`https://orbi.build${enItems[i].href}`);
      expect(item.guidAttr).toBe("true");
      expect(item.pubDate).toBe(new Date(`${enItems[i].date}T00:00:00Z`).toUTCString());
      expect(item.description).toBe(enItems[i].summary);
    }
  });

  it("lists /blog/, /zh/blog/ and every post URL in the sitemap", () => {
    for (const post of posts) {
      expect(shippedSitemap).toContain(`<loc>https://orbi.build${post.href}</loc>`);
    }
    expect(shippedSitemap).toContain("<loc>https://orbi.build/blog/</loc>");
    expect(shippedSitemap).toContain("<loc>https://orbi.build/zh/blog/</loc>");
  });

  it("keeps the same-date rule on the same-slug pairs that exist (Issue #214)", async () => {
    const enDir = join(ROOT, "content", "blog");
    const enFiles = (await readdir(enDir)).filter((f) => f.endsWith(".md"));
    expect(enFiles.length, "the blog must ship at least one post").toBeGreaterThan(0);
    const zhFiles = new Set((await readdir(join(enDir, "zh"))).filter((f) => f.endsWith(".md")));
    // Each same-slug zh mirror is compared against its own en counterpart's
    // front-matter date, not against the newest post's: with two posts of
    // different dates the newest-only check would fail the older pair falsely.
    // An en file with no same-slug zh file is a single-language post — valid
    // since Issue #214, nothing to compare.
    const frontDate = (source, name) => {
      const block = source.match(/^---\n([\s\S]*?)\n---\n/)?.[1];
      expect(block, `${name}: missing the --- front-matter block`).toBeTruthy();
      const date = block.match(/^date:\s?(.+)$/m)?.[1]?.trim();
      expect(date, `${name}: missing the date field`).toBeTruthy();
      return date;
    };
    for (const file of enFiles) {
      const enDate = frontDate(await readFile(join(enDir, file), "utf8"), `content/blog/${file}`);
      if (!zhFiles.has(file)) continue;
      const zhSource = await readFile(join(enDir, "zh", file), "utf8");
      expect(frontDate(zhSource, `content/blog/zh/${file}`), `content/blog/zh/${file}: mirror must carry the same date as content/blog/${file}`).toBe(enDate);
    }
  });

  it("links the blog from the primary nav on both language homes", () => {
    expect(footerRegion(shipped.get("index.html"))).toContain('<a href="/blog/">Blog</a>');
    expect(footerRegion(shipped.get("zh/index.html"))).toContain('<a href="/zh/blog/">博客</a>');
  });
});

// Issue #540 removed the blog positioning-copy test (Issue #398): it pinned
// description lengths and positioning phrases verbatim.

// Issue #215: the Blog section of llms.txt is generated from content/blog/**
// like the indexes, feed and sitemap — adding a post never needs a second
// manual edit in another file. The hand-written prose (every section above
// and below) lives in site/llms.txt; only the post list at the
// <!--@llms-blog--> marker is generated, newest first, in the format the
// hand-maintained file used.
describe("llms.txt Blog section is generated (Issue #215)", () => {
  const entryRe = /^- (.+) \((English|Chinese)\):\n  (https:\/\/orbi\.build\/(?:zh\/)?blog\/[^/\s]+\/)$/gm;

  it("builds llms.txt from site/llms.txt byte-for-byte", () => {
    expect(generatedLlms, "public/llms.txt drifted from the build").toBe(shippedLlms);
  });

  it("keeps the hand-written prose in the source, with the marker and no hand-listed posts", async () => {
    const source = await readFile(join(ROOT, "site", "llms.txt"), "utf8");
    const section = source.slice(source.indexOf("## Blog"), source.indexOf("## Links"));
    expect(section, "site/llms.txt: Blog prose missing").toContain("Shipping notes from the root domain");
    expect(section, "site/llms.txt: RSS feed link missing").toContain("https://orbi.build/blog/feed.xml");
    expect(section, "site/llms.txt: missing the <!--@llms-blog--> marker").toContain("<!--@llms-blog-->");
    expect([...section.matchAll(/^- /gm)], "site/llms.txt must not hand-list posts").toEqual([]);
  });

  it("ships no build marker in public/llms.txt", () => {
    expect(shippedLlms).not.toContain("<!--@llms-blog-->");
  });

  it("lists exactly the content/blog posts — newest first, one entry per language, nothing else", () => {
    const start = shippedLlms.indexOf("## Blog");
    const end = shippedLlms.indexOf("## Links");
    expect(start, "Blog section missing").toBeGreaterThan(-1);
    expect(end, "Links section missing").toBeGreaterThan(start);
    const section = shippedLlms.slice(start, end);
    const matched = [...section.matchAll(entryRe)];
    // Nothing else: every "- " line parses as an entry, so a removed post
    // cannot leave a stale line and no foreign line can hide here.
    expect([...section.matchAll(/^- /gm)], "unparseable list lines in the Blog section")
      .toHaveLength(matched.length);
    expect(matched.map((m) => m[3])).toEqual(posts.map((post) => `https://orbi.build${post.href}`));
    for (const [i, m] of matched.entries()) {
      expect(m[1], `entry ${i} title`).toBe(posts[i].title);
      expect(m[2], `entry ${i} language`).toBe(posts[i].lang === "zh" ? "Chinese" : "English");
    }
  });

  it("replaces each marker: the prose around them survives byte-for-byte", () => {
    const source = "## Blog\n\nIntro prose.\n\n<!--@llms-blog-->\n\n## Guides\n\n<!--@llms-guides-->\n\n## Links\n";
    const out = renderLlms(
      source,
      [{ lang: "en", title: "Fixture", href: "/blog/fixture/" }],
      [{ slug: "fixture-guide", en: { title: "Guide", summary: "Summary." }, zh: { title: "指南", summary: "摘要。" } }],
    );
    expect(out).toBe(
      "## Blog\n\nIntro prose.\n\n- Fixture (English):\n  https://orbi.build/blog/fixture/\n\n## Guides\n\n"
      + "- Guide (English):\n  https://orbi.build/guides/fixture-guide/\n  Summary.\n"
      + "- 指南 (Chinese):\n  https://orbi.build/zh/guides/fixture-guide/\n  摘要。\n\n## Links\n",
    );
  });

  it("fails the build when the source lost the Blog marker", () => {
    expect(() => renderLlms("## Blog\n\nno marker here\n", []))
      .toThrow(/site\/llms\.txt[\s\S]*<!--@llms-blog-->/);
  });

  it("fails the build when the source lost the Guides marker", () => {
    expect(() => renderLlms("## Blog\n\n<!--@llms-blog-->\n\n## Guides\n\nno marker here\n", []))
      .toThrow(/site\/llms\.txt[\s\S]*<!--@llms-guides-->/);
  });
});

// Issue #212 failure path: a post missing any front-matter field must fail
// the build with the file path in the error, never skip silently.
describe("blog failure path (Issue #212)", () => {
  const front = (fields) =>
    `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n\nBody paragraph.\n`;
  const full = { title: "T", date: "2026-09-18", summary: "s", lang: "en", author: "Orbi", image: "/img/blog-t.png" };

  it("fails with the file path when the front-matter block is missing", () => {
    expect(() => postFromSource("t.md", "no front matter here"))
      .toThrow(/content\/blog\/t\.md/);
  });

  it("fails with the file path when a post has no title", () => {
    const { title, ...fields } = full;
    expect(() => postFromSource("t.md", front(fields)))
      .toThrow(/content\/blog\/t\.md[\s\S]*"title"/);
  });

  it("fails with the file path when a post has no date", () => {
    const { date, ...fields } = full;
    expect(() => postFromSource("t.md", front(fields)))
      .toThrow(/content\/blog\/t\.md[\s\S]*"date"/);
  });

  it("fails with the file path when the date is not YYYY-MM-DD", () => {
    expect(() => postFromSource("t.md", front({ ...full, date: "September 18" })))
      .toThrow(/content\/blog\/t\.md[\s\S]*"date"/);
  });

  it("fails with the file path when a post has no summary", () => {
    const { summary, ...fields } = full;
    expect(() => postFromSource("t.md", front(fields)))
      .toThrow(/content\/blog\/t\.md[\s\S]*"summary"/);
  });

  it("fails with the file path when the summary is empty", () => {
    expect(() => postFromSource("t.md", front({ ...full, summary: "  " })))
      .toThrow(/content\/blog\/t\.md[\s\S]*"summary"/);
  });

  it("fails with the file path when a post has no lang", () => {
    const { lang, ...fields } = full;
    expect(() => postFromSource("t.md", front(fields)))
      .toThrow(/content\/blog\/t\.md[\s\S]*"lang"/);
  });

  it("fails with the file path when lang contradicts the file's directory", () => {
    expect(() => postFromSource("zh/t.md", front({ ...full, lang: "en" })))
      .toThrow(/content\/blog\/zh\/t\.md[\s\S]*lang/);
  });
});

// Issue #1541: `review: pending` marks a post the maintainer has not approved
// yet. The build accepts the line and renders the post unchanged (the CI gate
// on a promotion to main reads it); any other value is a typo that would
// silently switch that gate off, so it fails the build naming the file.
describe("blog review state (Issue #1541)", () => {
  const front = (fields) =>
    `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n\nBody paragraph.\n`;
  const full = { title: "T", date: "2026-11-30", summary: "s", lang: "en", author: "Orbi", image: "/img/blog-t.png" };

  it("accepts review: pending and renders the post exactly as without it", () => {
    const plain = postFromSource("t.md", front(full));
    const pending = postFromSource("t.md", front({ ...full, review: "pending" }));
    expect(pending.html).toBe(plain.html);
    expect(pending).not.toHaveProperty("review");
  });

  it("rejects any other review value, naming the file", () => {
    expect(() => postFromSource("t.md", front({ ...full, review: "approved" })))
      .toThrow(/content\/blog\/t\.md[\s\S]*"review"/);
    expect(() => postFromSource("t.md", front({ ...full, review: "" })))
      .toThrow(/content\/blog\/t\.md[\s\S]*"review"/);
  });
});

// Issue #1226: a post may pin the day it was last updated. The page shows it
// next to the publish date, the Article JSON-LD carries it as dateModified and
// the sitemap entry carries it as lastmod; without `updated` that entry falls
// back to the publish date (Issue #1656), while the page keeps the old output
// exactly. A malformed or backdated value fails the build naming the file,
// like a guide's.
describe("blog update date (Issue #1226)", () => {
  const front = (fields) =>
    `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n\nBody paragraph.\n`;
  const full = { title: "T", date: "2026-10-06", summary: "s", lang: "en", author: "Larry 🍀 Orbi", image: "/img/blog-t.png" };

  const articleOf = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((match) => JSON.parse(match[1]))
    .find((entry) => entry["@type"] === "Article");
  const sitemapEntry = (xml, href) => {
    const at = xml.indexOf(`<loc>https://orbi.build${href}</loc>`);
    return at === -1 ? "" : xml.slice(at, xml.indexOf("</url>", at));
  };

  it("shows the 6 Nov 2026 update on both Pi agent harness pages, in JSON-LD and the sitemap", async () => {
    const cases = [
      { output: "blog/pi-agent-harness/index.html", href: "/blog/pi-agent-harness/", label: "Updated 6 Nov 2026" },
      { output: "zh/blog/pi-agent-harness/index.html", href: "/zh/blog/pi-agent-harness/", label: "更新于 2026-11-06" },
    ];
    for (const { output, href, label } of cases) {
      const html = await readFile(join(ROOT, "public", output), "utf8");
      const byline = html.match(/<p class="post-byline">([\s\S]*?)<\/p>/)?.[1] ?? "";
      expect(byline, `${output}: byline shows the update date next to the publish date`)
        .toContain(`<time class="post-updated" datetime="2026-11-06">${label}</time>`);
      expect(byline, `${output}: publish date stays`).toContain('datetime="2026-10-06"');
      const article = articleOf(html);
      expect(article?.datePublished, `${output}: datePublished`).toBe("2026-10-06");
      expect(article?.dateModified, `${output}: dateModified`).toBe("2026-11-06");
      const entry = sitemapEntry(shippedSitemap, href);
      expect(entry, `${href}: sitemap entry`).toContain("<lastmod>2026-11-06</lastmod>");
    }
  });

  it("only adds the update date and dateModified when the post declares one, and lastmod falls back to the publish date", async () => {
    const contentDir = await mkdtemp(join(tmpdir(), "orbi-content-"));
    const outDir = await mkdtemp(join(tmpdir(), "orbi-updated-build-"));
    try {
      await writeFile(join(contentDir, "updated.md"), front({ ...full, title: "Updated", updated: "2026-11-06" }));
      await writeFile(join(contentDir, "plain.md"), front({ ...full, title: "Plain" }));
      await buildPages(outDir, { contentDir });

      const updatedHtml = await readFile(join(outDir, "blog", "updated", "index.html"), "utf8");
      expect(updatedHtml).toContain('<time class="post-updated" datetime="2026-11-06">Updated 6 Nov 2026</time>');
      expect(articleOf(updatedHtml)?.dateModified).toBe("2026-11-06");

      const plainHtml = await readFile(join(outDir, "blog", "plain", "index.html"), "utf8");
      expect(plainHtml, "no update date on the page").not.toContain("post-updated");
      expect(articleOf(plainHtml), "no dateModified in the JSON-LD").not.toHaveProperty("dateModified");

      const sitemap = await readFile(join(outDir, "sitemap.xml"), "utf8");
      expect(sitemapEntry(sitemap, "/blog/updated/")).toContain("<lastmod>2026-11-06</lastmod>");
      expect(sitemapEntry(sitemap, "/blog/plain/"), "without updated the publish date is the lastmod")
        .toContain("<lastmod>2026-10-06</lastmod>");
    } finally {
      await rm(contentDir, { recursive: true, force: true });
      await rm(outDir, { recursive: true, force: true });
    }
  });

  it("fails the build naming the file when updated is malformed or earlier than date", () => {
    expect(() => postFromSource("t.md", front({ ...full, updated: "6 Nov 2026" })))
      .toThrow(/content\/blog\/t\.md[\s\S]*"updated"/);
    expect(() => postFromSource("t.md", front({ ...full, updated: "2026-10-05" })))
      .toThrow(/content\/blog\/t\.md[\s\S]*updated[\s\S]*2026-10-06/);
  });
});

describe("blog table rendering (Issue #393)", () => {
  const front = (body) => `---\ntitle: T\ndate: 2026-09-18\nsummary: s\nlang: en\nauthor: Orbi\nimage: /img/blog-t.png\n---\n\n${body}\n`;

  it("wraps each Markdown table in one scroll container", () => {
    const post = postFromSource("t.md", front(`| A | B |
| - | - |
| 1 | 2 |`));
    expect(post.html).toContain('<div class="post-table-scroll" tabindex="0" role="region" aria-label="Swipe horizontally to see all columns."><table class="table-comparison">');
    expect(post.html.match(/class="post-table-scroll"/g)).toHaveLength(1);
  });

  it("wraps nested tables recursively without double-wrapping a table", () => {
    const html = '<table><tr><td><table><tr><td>x</td></tr></table></td></tr></table>';
    const wrapped = wrapRenderedTables(html, "en");
    expect(wrapped.match(/<div class="post-table-scroll"[^>]*><table/g)).toHaveLength(2);
    expect(wrapped.match(/class="post-table-scroll"/g)).toHaveLength(2);
    // The inner table sits inside the outer table's cell, not beside it.
    expect(wrapped.indexOf('<p class="post-table-hint" hidden>', 1)).toBeGreaterThan(wrapped.indexOf("<table"));
    expect(wrapped.endsWith("</table></div>")).toBe(true);
  });

  it("defines the table scroll and token-based table styles in the post template", async () => {
    const template = await readFile(join(ROOT, "site", "partials", "post.html"), "utf8");
    expect(template).toContain(".post-table-scroll { overflow-x: auto; }");
    expect(template).toContain("border-collapse: collapse");
    expect(template).toContain("border: 1px solid var(--line)");
    expect(template).toContain("background: var(--paper-2)");
    expect(template).not.toMatch(/\.post-body table[^}]*#[0-9a-f]{3,8}/i);
  });
});

describe("blog rich metadata and safe media (Issue #328)", () => {
  const expectUniquePostImages = (blogPosts) => {
    const english = blogPosts.filter((post) => post.lang === "en");
    expect(new Set(blogPosts.map((post) => post.image)).size).toBe(english.length);
  };

  const front = (fields, body = "Body paragraph.") =>
    `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n\n${body}\n`;
  const full = {
    title: "T", date: "2026-09-18", summary: "s", lang: "en", author: "Orbi",
    image: "/img/blog-t.png",
  };

  it("requires a post image and author, and carries optional video metadata", () => {
    expect(() => postFromSource("t.md", front({ ...full, author: "" }))).toThrow(/author/);
    expect(() => postFromSource("t.md", front({ ...full, image: "" }))).toThrow(/image/);
    const post = postFromSource("t.md", front({
      ...full,
      video_name: "Setup",
      video_description: "The setup.",
      video_thumbnail: "/img/blog-t.png",
      video_upload_date: "2026-09-18",
      video_duration: "PT66S",
      video_embed_url: "https://www.youtube.com/embed/example",
    }));
    expect(post.author).toBe("Orbi");
    expect(post.image).toBe("/img/blog-t.png");
    expect(post.video.embedUrl).toContain("youtube.com/embed");
  });

  it("rejects any image without a non-empty alt and raw HTML outside the media whitelist", () => {
    expect(() => postFromSource("t.md", front(full, '<img src="/x.png">'))).toThrow(/alt/);
    expect(() => postFromSource("t.md", front(full, "![](/x.png)"))).toThrow(/alt/);
    expect(() => postFromSource("t.md", front(full, "<div>not allowed</div>"))).toThrow(/HTML tag.*div/);
  });

  it("renders allowed figure, image, and iframe HTML", () => {
    const post = postFromSource("t.md", front(full, '<figure><img src="/x.png" alt="A screen"><iframe src="https://www.youtube.com/embed/x" title="Video"></iframe></figure>'));
    expect(post.html).toContain('<img src="/x.png" alt="A screen">');
    expect(post.html).toContain("youtube.com/embed/x");
  });

  it("renders accessible inline SVG and keeps local references", () => {
    const svg = '<figure><svg role="img" aria-label="Pipeline" viewBox="0 0 100 40"><title>Pipeline</title><defs><symbol id="box"><rect width="20" height="10" /></symbol></defs><use href="#box" /></svg><figcaption>Pipeline</figcaption></figure>';
    const post = postFromSource("t.md", front(full, svg));
    expect(post.html).toContain('<svg role="img" aria-label="Pipeline"');
    expect(post.html).toContain('<use href="#box" />');
  });

  it("rejects every SVG without an accessible name", () => {
    expect(() => postFromSource("t.md", front(full, '<svg viewBox="0 0 10 10"><rect width="10" height="10" /></svg>')))
      .toThrow(/svg.*aria-label.*title/);
    expect(() => postFromSource("t.md", front(full, '<svg role="img" data-aria-label="not an accessible name"><rect /></svg>')))
      .toThrow(/svg.*aria-label.*title/);
    expect(() => postFromSource("t.md", front(full, '<svg role="img" aria-label="Outer"><svg><rect /></svg></svg>')))
      .toThrow(/svg.*aria-label.*title/);
  });

  it.each([
    ["script", "<script>alert(1)</script>"],
    ["foreignObject", "<foreignObject></foreignObject>"],
    ["animate", "<animate attributeName=\"x\" />"],
    ["image", "<image href=\"#asset\" />"],
  ])("rejects SVG tag <%s>", (_tag, element) => {
    expect(() => postFromSource("t.md", front(full, `<svg role="img" aria-label="Diagram">${element}</svg>`)))
      .toThrow(/HTML tag/);
  });

  it("rejects event handlers and external SVG hrefs but permits local hrefs", () => {
    expect(() => postFromSource("t.md", front(full, '<svg role="img" aria-label="Diagram" onclick="alert(1)"></svg>')))
      .toThrow(/event handler/);
    expect(() => postFromSource("t.md", front(full, '<figure onmouseover="alert(1)"><img src="/x" alt="x"></figure>')))
      .toThrow(/event handler/);
    expect(() => postFromSource("t.md", front(full, '<svg role="img" aria-label="Diagram"><use href="https://example.com/icon.svg#x" /></svg>')))
      .toThrow(/external.*href/);
    expect(() => postFromSource("t.md", front(full, '<svg role="img" aria-label="Diagram"><use href=https://example.com/icon.svg#x /></svg>')))
      .toThrow(/external.*href/);
    expect(() => postFromSource("t.md", front(full, '<svg role="img" aria-label="Diagram"><use href="javascript:alert(1)" /></svg>')))
      .toThrow(/external.*href/);
    expect(() => postFromSource("t.md", front(full, '<svg role="img" aria-label="Diagram"><use href="#local" /></svg>'))).not.toThrow();
  });

  it("rechecks SVG safety after Markdown rendering", () => {
    expect(() => validateRenderedPostBody("content/blog/t.md", '<p><svg role="img" aria-label="Diagram"><use href="https://example.com/x" /></svg></p>'))
      .toThrow(/external.*href/);
  });

  it("emits responsive SVG styles in the post template", async () => {
    const template = await readFile(join(ROOT, "site", "partials", "post.html"), "utf8");
    expect(template).toContain(".post-body svg { max-width: 100%; height: auto; }");
  });

  it("fails incomplete video front matter instead of emitting partial structured data", () => {
    expect(() => postFromSource("t.md", front({ ...full, video_name: "Setup" }))).toThrow(/video/);
  });

  it("ships one Article per post and a VideoObject for the video post", () => {
    for (const post of posts) {
      const html = shipped.get(post.output);
      expect(html.match(/<script type="application\/ld\+json">/g)).toHaveLength(post.video ? 2 : 1);
      expect(html).toContain(`\"@type\":\"Article\"`);
      // Issue #887: every post names the same Person, with the author page
      // (see tests/blog-author.test.js for the full contract).
      expect(articleOf(html).author["@type"], post.output).toBe("Person");
      expect(articleOf(html).author.name, post.output).toBe(post.author);
      expect(html).toContain(`https://orbi.build${post.image}`);
    }
    const watch = shipped.get("blog/watch-the-six-steps/index.html");
    expect(watch).toContain('"@type":"VideoObject"');
    expectUniquePostImages(posts);
  });

  // Issue #862: the Article author must name the real author, and every post
  // carries a publisher and mainEntityOfPage so search and AI answers can
  // attribute it. Issue #887 gives that Person the author page URL and both
  // profiles; tests/blog-author.test.js pins the full object for all posts.
  it("names each post's author as a Person with publisher and mainEntityOfPage (Issues #862, #887)", () => {
    const firstPerson = [
      ["blog/pi-agent-harness/index.html", "https://orbi.build/blog/pi-agent-harness/"],
      ["zh/blog/pi-agent-harness/index.html", "https://orbi.build/zh/blog/pi-agent-harness/"],
      ["blog/orbi-on-pi-coding-agent/index.html", "https://orbi.build/blog/orbi-on-pi-coding-agent/"],
      ["zh/blog/orbi-on-pi-coding-agent/index.html", "https://orbi.build/zh/blog/orbi-on-pi-coding-agent/"],
      ["blog/run-claude-code-unattended/index.html", "https://orbi.build/blog/run-claude-code-unattended/"],
      ["zh/blog/run-claude-code-unattended/index.html", "https://orbi.build/zh/blog/run-claude-code-unattended/"],
    ];
    for (const [output, canonical] of firstPerson) {
      const html = shipped.get(output);
      expect(html, `${output}: missing output`).toBeTruthy();
      const article = articleOf(html);
      expect(article.author["@type"], output).toBe("Person");
      expect(article.author.name, output).toBe("Larry 🍀 Orbi");
      expect(article.publisher, output).toEqual({
        "@type": "Organization",
        name: "Orbi",
        url: "https://orbi.build/",
        logo: { "@type": "ImageObject", url: "https://orbi.build/logo-mark.svg" },
      });
      expect(html, output).toContain(`<link rel="canonical" href="${canonical}">`);
      expect(article.mainEntityOfPage, output).toBe(canonical);
    }
  });

  it("names the publisher and mainEntityOfPage on every post, never an Organization author (Issue #887)", () => {
    // Issue #887 retired the per-post Organization author: the k8e post (and
    // every other) now attributes a Person, so the corpus cannot drift back.
    expect(posts.length).toBeGreaterThan(0);
    for (const post of posts) {
      const article = articleOf(shipped.get(post.output));
      expect(article.author, post.output).not.toEqual({ "@type": "Organization", name: "Orbi" });
      expect(article.publisher, post.output).toEqual({
        "@type": "Organization",
        name: "Orbi",
        url: "https://orbi.build/",
        logo: { "@type": "ImageObject", url: "https://orbi.build/logo-mark.svg" },
      });
      expect(article.mainEntityOfPage, post.output).toBe(`https://orbi.build${post.href}`);
    }
  });

  it("rejects shared images between articles but permits an EN/ZH mirror pair", () => {
    const sharedImage = "/img/blog-shared.png";
    expect(() => expectUniquePostImages([
      { lang: "en", image: sharedImage },
      { lang: "en", image: sharedImage },
    ])).toThrow();

    expect(() => expectUniquePostImages([
      { lang: "en", image: sharedImage },
      { lang: "zh", image: sharedImage },
    ])).not.toThrow();
  });

  it("keeps all seven onboarding screenshot sources at one uniform 2560 x 1440 size", async () => {
    const watch = shipped.get("blog/watch-the-six-steps/index.html");
    const stepImages = [...watch.matchAll(/<img src="(\/img\/step-[^"]+\.png)"[^>]+>/g)];
    expect(stepImages).toHaveLength(7);

    for (const [, src] of stepImages) {
      const baseSrc = src.replace(/-2x\.png$/, ".png");
      const png = await readFile(join(ROOT, "public", baseSrc));
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      const width = png.readUInt32BE(16);
      const height = png.readUInt32BE(20);
      expect({ src, width, height }).toEqual({ src, width: 2560, height: 1440 });
    }
    for (const match of stepImages) {
      expect(match[0]).toContain(`width="2560" height="1440"`);
      const base = match[1].replace(/\.png$/, "");
      expect(match[0]).toContain(`srcset="${base}-1600.webp 1600w, ${base}-2400.webp 2400w"`);
      expect(match[0]).toContain('sizes="(min-width: 900px) 784px, 100vw"');
    }
  });
});

// Issue #214: pairing is no longer "same slug or nothing". A post may declare
// `mirror: <slug>` naming its counterpart in the other language directory, a
// same-slug file pairs by default, and a post with neither publishes alone —
// its language switcher at the other language's blog index, never a 404. A
// dangling or non-mutual `mirror:` fails the build naming both files.
describe("blog mirror pairing (Issue #214)", () => {
  const front = (fields) =>
    `---\n${Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n\nBody paragraph.\n`;
  const full = { title: "T", date: "2026-09-18", summary: "s", lang: "en", author: "Orbi", image: "/img/blog-t.png" };
  const writePost = async (contentDir, name, fields) => {
    await mkdir(dirname(join(contentDir, name)), { recursive: true });
    await writeFile(join(contentDir, name), front(fields));
  };
  const withContent = (fn) =>
    mkdtemp(join(tmpdir(), "orbi-content-")).then(async (contentDir) => {
      try {
        return await fn(contentDir);
      } finally {
        await rm(contentDir, { recursive: true, force: true });
      }
    });

  it("keeps the same-slug pair working with no front-matter change", () =>
    withContent(async (contentDir) => {
      await writePost(contentDir, "same.md", { ...full, title: "Same" });
      await writePost(contentDir, "zh/same.md", { ...full, title: "Same 旧", lang: "zh" });
      const posts = await collectPosts(contentDir);
      expect(posts.map((post) => post.output).sort()).toEqual([
        "blog/same/index.html",
        "zh/blog/same/index.html",
      ]);
      for (const post of posts) {
        expect(post.paired, `${post.output}: paired`).toBe(true);
        expect(post.mirrorOutput, `${post.output}: switcher target`).toBe(
          post.lang === "en" ? "zh/blog/same/index.html" : "blog/same/index.html",
        );
      }
    }));

  it("pairs a mirror:-declared pair across different slugs, both directions", () =>
    withContent(async (contentDir) => {
      await writePost(contentDir, "alpha.md", { ...full, title: "Alpha", mirror: "beta" });
      await writePost(contentDir, "zh/beta.md", { ...full, title: "Beta 旧", lang: "zh", mirror: "alpha" });
      const posts = await collectPosts(contentDir);
      expect(posts).toHaveLength(2);
      const alpha = posts.find((post) => post.slug === "alpha");
      const beta = posts.find((post) => post.slug === "beta");
      expect(alpha.mirrorOutput, "alpha switches to beta").toBe("zh/blog/beta/index.html");
      expect(beta.mirrorOutput, "beta switches to alpha").toBe("blog/alpha/index.html");
    }));

  it("publishes a single-language post with the switcher at the other language's blog index", () =>
    withContent(async (contentDir) => {
      await writePost(contentDir, "solo.md", { ...full, title: "Solo" });
      let posts = await collectPosts(contentDir);
      expect(posts).toHaveLength(1);
      expect(posts[0].paired).toBe(false);
      expect(posts[0].mirrorOutput).toBe("zh/blog/index.html");

      await rm(join(contentDir, "solo.md"));
      await writePost(contentDir, "zh/solo.md", { ...full, title: "Solo 旧", lang: "zh" });
      posts = await collectPosts(contentDir);
      expect(posts).toHaveLength(1);
      expect(posts[0].paired).toBe(false);
      expect(posts[0].mirrorOutput).toBe("blog/index.html");
    }));

  it("fails naming both files when mirror: names a file that does not exist", () =>
    withContent(async (contentDir) => {
      await writePost(contentDir, "a.md", { ...full, mirror: "b" });
      await expect(collectPosts(contentDir)).rejects
        .toThrow(/content\/blog\/a\.md[\s\S]*mirror: b[\s\S]*content\/blog\/zh\/b\.md/);
    }));

  it("fails naming both files when the named mirror names nothing back", () =>
    withContent(async (contentDir) => {
      await writePost(contentDir, "a.md", { ...full, mirror: "b" });
      await writePost(contentDir, "zh/b.md", { ...full, lang: "zh" });
      await expect(collectPosts(contentDir)).rejects
        .toThrow(/content\/blog\/a\.md names content\/blog\/zh\/b\.md as its mirror, but content\/blog\/zh\/b\.md names no mirror/);
    }));

  it("fails naming both files when the named mirror names a different post", () =>
    withContent(async (contentDir) => {
      await writePost(contentDir, "a.md", { ...full, mirror: "b" });
      await writePost(contentDir, "c.md", { ...full, title: "C", mirror: "b" });
      await writePost(contentDir, "zh/b.md", { ...full, lang: "zh", mirror: "c" });
      await expect(collectPosts(contentDir)).rejects
        .toThrow(/content\/blog\/a\.md names content\/blog\/zh\/b\.md as its mirror, but content\/blog\/zh\/b\.md names content\/blog\/c\.md/);
    }));

  it("fails naming the file when mirror: is empty", () =>
    withContent(async (contentDir) => {
      await writePost(contentDir, "a.md", { ...full, mirror: "" });
      await expect(collectPosts(contentDir)).rejects
        .toThrow(/content\/blog\/a\.md[\s\S]*"mirror"/);
    }));
});

describe("blog hreflang metadata (Issue #696)", () => {
  it("emits exactly three mutual alternates for every paired post", () => {
    const paired = posts.filter((post) => post.paired);
    expect(paired.length).toBeGreaterThan(0);
    for (const post of paired) {
      const html = shipped.get(post.output);
      const enHref = `https://orbi.build${post.lang === "en" ? post.href : pathToHref(post.mirrorOutput)}`;
      const zhHref = `https://orbi.build${post.lang === "zh" ? post.href : pathToHref(post.mirrorOutput)}`;
      const links = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)]
        .map((match) => [match[1], match[2]]);
      expect(links, `${post.output}: exactly three hreflang links`).toEqual([
        ["en", enHref],
        ["zh-CN", zhHref],
        ["x-default", enHref],
      ]);
      const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      expect(links.find(([lang]) => lang === (post.lang === "en" ? "en" : "zh-CN"))[1], `${post.output}: self canonical`)
        .toBe(canonical);
    }
    for (const post of posts.filter((candidate) => !candidate.paired)) {
      expect(shipped.get(post.output), `${post.output}: single-language post`).not.toMatch(/hreflang=/);
    }
  });
});

// Issue #212 acceptance 7: a brand-new post fixture goes through the real
// build — post page with title and rendered body HTML, index entry newest
// first, feed item, sitemap URL — never a re-implementation of the pipeline.
describe("blog content pipeline end to end (Issue #212 acceptance 7)", () => {
  const md = (title, date, summary, lang) => `---
title: ${title}
date: ${date}
summary: ${summary}
lang: ${lang}
author: Larry 🍀 Orbi
image: /img/fixture.png
---

Intro for ${title} with \`inline code\`.

\`\`\`bash
echo hello from ${title}
\`\`\`

See [the docs](https://docs.orbi.build/docker).
`;

  it("drives fixture posts through the real build into page, index, feed and sitemap", async () => {
    const contentDir = await mkdtemp(join(tmpdir(), "orbi-content-"));
    const outDir = await mkdtemp(join(tmpdir(), "orbi-fixture-build-"));
    try {
      await mkdir(join(contentDir, "zh"), { recursive: true });
      await writeFile(join(contentDir, "fixture-old.md"), md("Fixture old", "2026-09-01", "The older fixture post.", "en"));
      await writeFile(join(contentDir, "zh", "fixture-old.md"), md("Fixture 旧", "2026-09-01", "The older fixture post, in Chinese.", "zh"));
      await writeFile(join(contentDir, "fixture-new.md"), md("Fixture new", "2026-09-10", "The newer fixture post.", "en"));
      await writeFile(join(contentDir, "zh", "fixture-new.md"), md("Fixture 新", "2026-09-10", "The newer fixture post, in Chinese.", "zh"));

      await buildPages(outDir, { contentDir });

      // The rendered post: title and body HTML plus the derived meta.
      const newHtml = await readFile(join(outDir, "blog", "fixture-new", "index.html"), "utf8");
      expect(newHtml).toContain("<title>Fixture new | Orbi</title>");
      expect(newHtml).toContain('<h1 id="post-title">Fixture new</h1>');
      expect(newHtml).toContain('<link rel="canonical" href="https://orbi.build/blog/fixture-new/">');
      expect(newHtml).toContain('<meta property="article:published_time" content="2026-09-10">');
      expect(newHtml).toContain('Intro for Fixture new with <code class="post-code--spaced">inline code</code>');
      expect(newHtml).toContain("<pre><code");
      expect(newHtml).toContain("echo hello from Fixture new");
      expect(newHtml).toContain('<a href="https://docs.orbi.build/docker">the docs</a>');
      expect(newHtml, "shared nav must render").toContain('<nav id="');
      expect(newHtml, "shared footer must render").toContain('<footer class="site-footer shell">');

      // The index: both entries present, the newer one first.
      const index = await readFile(join(outDir, "blog", "index.html"), "utf8");
      const newAt = index.indexOf('<a href="/blog/fixture-new/">Fixture new</a>');
      const oldAt = index.indexOf('<a href="/blog/fixture-old/">Fixture old</a>');
      expect(newAt, "the newer fixture post must be listed").toBeGreaterThan(-1);
      expect(oldAt, "the older fixture post must be listed").toBeGreaterThan(-1);
      expect(newAt, "newest first").toBeLessThan(oldAt);
      const zhIndex = await readFile(join(outDir, "zh", "blog", "index.html"), "utf8");
      expect(zhIndex).toContain('<a href="/zh/blog/fixture-new/">Fixture 新</a>');

      // The feed: real XML parse, one item per English post, newest first.
      const parsed = JSON.parse(execFileSync("python3", ["-c", `
import json, sys, xml.etree.ElementTree as ET
root = ET.parse(sys.argv[1]).getroot()
channel = root.find("channel")
print(json.dumps({
    "items": [{"title": i.findtext("title"), "link": i.findtext("link")}
              for i in channel.findall("item")],
}))
`, join(outDir, "blog", "feed.xml")], { timeout: 30_000, encoding: "utf8" }));
      expect(parsed.items.map((item) => item.link)).toEqual([
        "https://orbi.build/blog/fixture-new/",
        "https://orbi.build/blog/fixture-old/",
      ]);

      // The sitemap: every fixture post URL, both languages.
      const sitemap = await readFile(join(outDir, "sitemap.xml"), "utf8");
      for (const href of ["/blog/fixture-new/", "/blog/fixture-old/", "/zh/blog/fixture-new/", "/zh/blog/fixture-old/"]) {
        expect(sitemap).toContain(`<loc>https://orbi.build${href}</loc>`);
      }

      // Issue #215: the generated llms.txt Blog section picks the fixture
      // posts up with no manual edit anywhere — newest first, both languages,
      // and none of the real posts (the list is built from the content dir,
      // not from a hand-maintained file).
      const llms = await readFile(join(outDir, "llms.txt"), "utf8");
      const llmsSection = llms.slice(llms.indexOf("## Blog"), llms.indexOf("## Links"));
      expect(llmsSection).toContain("- Fixture new (English):\n  https://orbi.build/blog/fixture-new/");
      expect(llmsSection).toContain("- Fixture 新 (Chinese):\n  https://orbi.build/zh/blog/fixture-new/");
      expect(llmsSection).toContain("- Fixture old (English):\n  https://orbi.build/blog/fixture-old/");
      expect(llmsSection.indexOf("fixture-new"), "newest first").toBeLessThan(llmsSection.indexOf("fixture-old"));
      expect(llmsSection, "generated Blog section must not list real posts").not.toContain("docker-image-third-try");
    } finally {
      await rm(contentDir, { recursive: true, force: true });
      await rm(outDir, { recursive: true, force: true });
    }
  });
});

describe("legal contact addresses (Issue #307)", () => {
  it("uses domain mailboxes on every English and Chinese legal/support page", () => {
    // Issue #980: the privacy contact paragraph now says the backup address
    // explicitly both for policy questions and for the opt-out sentence, so
    // privacy@orbi.build occurs three times per language (was two).
    const expected = {
      "privacy/index.html": ["privacy@orbi.build", 3],
      "zh/privacy/index.html": ["privacy@orbi.build", 3],
      "terms/index.html": ["support@orbi.build", 2],
      "zh/terms/index.html": ["support@orbi.build", 2],
      "support/index.html": ["support@orbi.build", 4],
      "zh/support/index.html": ["support@orbi.build", 4],
    };

    for (const [output, [address, count]] of Object.entries(expected)) {
      const html = shipped.get(output);
      expect(html, `${output} is shipped`).toBeTruthy();
      expect(html, `${output} must not expose Gmail`).not.toMatch(/gmail\.com/i);
      expect(html.split(address).length - 1).toBe(count);
      expect(html).toContain(`mailto:${address}`);
    }
  });
});

// Issue #980: the site speaks with one voice about support — Telegram first
// (public questions in the group, private matters in a DM to a group admin),
// email only as a backup. The invite is the one corrected in Issue #554: this
// pins the existing channel, it does not introduce a new invite, username,
// route or tracking.
// Issue #1212: the sentences that say so are copy. What stays pinned is the
// channel order inside each section, the invite itself, the backup address and
// the two share slots agreeing with the page's own title and description.
describe("support channels put Telegram first (Issue #980)", () => {
  const INVITE = "https://t.me/+kJRTTpFGBRU0M2Y9";
  const sectionOf = (html, id) => html.match(new RegExp(`<section[^>]*aria-labelledby="${id}"[\\s\\S]*?</section>`))[0];
  const mainOf = (html) => html.match(/<main[\s\S]*?<\/main>/)[0];

  for (const output of ["support/index.html", "zh/support/index.html"]) {
    it(`${output} opens the contact list with the Telegram group and keeps email as the backup`, () => {
      const html = shipped.get(output);
      const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
      const description = html.match(/<meta name="description" content="([^"]+)"\s*\/?>/)?.[1] ?? "";
      expect(title, `${output}: title`).toBeTruthy();
      expect(description, `${output}: description`).toBeTruthy();
      // Share metadata repeats the page's own title and description.
      expect(html, `${output}: og:title`).toContain(`<meta property="og:title" content="${title}">`);
      expect(html, `${output}: og:description`).toContain(`<meta property="og:description" content="${description}">`);

      // One invite, the corrected one, and it opens the contact list.
      expect(html.split(INVITE).length - 1, `${output}: invite count`).toBe(1);
      const contact = sectionOf(html, "contact-title");
      const firstEntry = contact.match(/<li>[\s\S]*?<\/li>/)[0];
      expect(firstEntry, `${output}: first contact entry is the Telegram group`).toContain(`<a href="${INVITE}">`);
      const backup = /mailto:support@orbi\.build/;
      expect(contact, `${output}: backup email`).toMatch(backup);
      expect(contact.indexOf(INVITE), `${output}: Telegram before the backup email`)
        .toBeLessThan(contact.search(backup));

      // The feedback and refund sections name the same channel first.
      for (const id of ["bug-title", "refund-title"]) {
        const section = sectionOf(html, id);
        expect(section, `${output}: ${id} names Telegram`).toMatch(/Telegram/);
        if (section.search(backup) > -1) {
          expect(section.search(/Telegram/), `${output}: ${id} Telegram before email`)
            .toBeLessThan(section.search(backup));
        }
      }

      // GitHub Issues is no longer offered as a second support entry.
      expect(mainOf(html), `${output}: GitHub Issues entry`).not.toContain("github.com/orbi-build/orbi/issues");
    });
  }

  it("routes the refund contact through Telegram first, email as the backup", () => {
    for (const output of ["terms/index.html", "zh/terms/index.html"]) {
      const html = shipped.get(output);
      expect(html, `${output}: Telegram channel`).toMatch(/Telegram/);
      expect(html, `${output}: backup email`).toMatch(/mailto:support@orbi\.build/);
      expect(html.search(/Telegram/), `${output}: Telegram before the backup email`)
        .toBeLessThan(html.search(/mailto:support@orbi\.build/));
    }
  });

  it("keeps the privacy policy's backup address and drops relative references", () => {
    for (const output of ["privacy/index.html", "zh/privacy/index.html"]) {
      const html = shipped.get(output);
      expect(html, `${output}: backup privacy address`).toMatch(/mailto:privacy@orbi\.build/);
      // Reordering the contact text must not leave a dangling back-reference.
      expect(html, `${output}: relative address reference`).not.toContain("the address above");
      expect(html, `${output}: relative address reference`).not.toContain("上面的地址");
      expect(mainOf(html), `${output}: GitHub Issues entry`).not.toContain("github.com/orbi-build/orbi/issues");
    }
  });
});


// Issue #1791: the terms and support pages state the first-subscription
// 14-day full-refund rule, and /terms/#refund resolves to the refund section.
describe("first-subscription 14-day refund policy (Issue #1791)", () => {
  const sectionById = (html, id) =>
    html.match(new RegExp(`<section[^>]*\\bid="${id}"[^>]*>[\\s\\S]*?</section>`))?.[0] ?? "";
  const sectionByLabel = (html, id) =>
    html.match(new RegExp(`<section[^>]*aria-labelledby="${id}"[^>]*>[\\s\\S]*?</section>`))?.[0] ?? "";

  const terms = {
    "terms/index.html": {
      days: "14 days",
      full: /full refund/i,
      once: /once per account/i,
      account: /GitHub account/i,
      invoice: /invoice ID/i,
      old: "Refund requests are handled case by case.",
    },
    "zh/terms/index.html": {
      days: "14 天",
      full: /全额退款/,
      once: /每个账号一次/,
      account: /GitHub 账号/,
      invoice: /发票编号/,
      old: "退款请求逐笔处理。",
    },
  };

  for (const [output, expected] of Object.entries(terms)) {
    it(`${output} has an id="refund" section with the 14-day full-refund rule`, () => {
      const html = shipped.get(output);
      expect(html, `${output} is shipped`).toBeTruthy();
      const refund = sectionById(html, "refund");
      expect(refund, `${output}: #refund section`).toBeTruthy();
      expect(refund, `${output}: 14-day window`).toContain(expected.days);
      expect(refund, `${output}: full refund`).toMatch(expected.full);
      expect(refund, `${output}: once per account`).toMatch(expected.once);
      expect(refund, `${output}: GitHub account`).toMatch(expected.account);
      expect(refund, `${output}: invoice ID`).toMatch(expected.invoice);
      expect(refund, `${output}: Telegram contact`).toMatch(/Telegram/);
      expect(refund, `${output}: backup email`).toMatch(/mailto:support@orbi\.build/);
      expect(html, `${output}: old first-payment wording`).not.toContain(expected.old);
    });
  }

  const support = {
    "support/index.html": { days: "14 days", full: /full refund/i, once: /once per account/i },
    "zh/support/index.html": { days: "14 天", full: /全额退款/, once: /每个账号一次/ },
  };

  for (const [output, expected] of Object.entries(support)) {
    it(`${output} states the same 14-day refund rule in its refund section`, () => {
      const html = shipped.get(output);
      expect(html, `${output} is shipped`).toBeTruthy();
      const refund = sectionByLabel(html, "refund-title");
      expect(refund, `${output}: refund section`).toBeTruthy();
      expect(refund, `${output}: 14-day window`).toContain(expected.days);
      expect(refund, `${output}: full refund`).toMatch(expected.full);
      expect(refund, `${output}: once per account`).toMatch(expected.once);
      expect(refund, `${output}: Telegram contact`).toMatch(/Telegram/);
      expect(refund, `${output}: backup email`).toMatch(/mailto:support@orbi\.build/);
    });
  }
});

// Issue #813: the terms billing paragraph is the contract the /cloud/ pricing
// page actually sells — the yearly interval and the one-time Alipay / WeChat
// Pay path must not diverge between the two. Issue #1212: the paragraph is
// copy, so the check reads the terms it must keep: both renewal intervals and
// the one-time payment path, per language.
describe("terms billing states the billing contract the Cloud page sells (Issue #813)", () => {
  const terms = {
    "terms/index.html": { intervals: ["monthly", "yearly"], payments: ["Alipay", "WeChat Pay"] },
    "zh/terms/index.html": { intervals: ["每月", "每年"], payments: ["支付宝", "微信支付"] },
  };

  for (const [output, expected] of Object.entries(terms)) {
    it(`${output} states both renewal intervals and the one-time payments`, () => {
      const html = shipped.get(output);
      expect(html, `${output} is shipped`).toBeTruthy();
      for (const interval of expected.intervals) {
        expect(html, `${output}: ${interval} renewal`).toContain(interval);
      }
      for (const payment of expected.payments) {
        expect(html, `${output}: ${payment} one-time payment`).toContain(payment);
      }
    });
  }
});

// Issue #214 evidence: all three shapes through the real build — the
// same-slug pair, a mirror:-declared pair across different slugs, and
// single-language posts in both languages — with the rendered language
// switchers, indexes, feed, sitemap and llms.txt each shape must produce.
describe("blog mirror pairing end to end (Issue #214 evidence)", () => {
  const md = (title, date, summary, lang, mirror) => `---
title: ${title}
date: ${date}
summary: ${summary}
lang: ${lang}${mirror === undefined ? "" : `\nmirror: ${mirror}`}
author: Larry 🍀 Orbi
image: /img/fixture.png
---

Body of ${title} with [a link](https://docs.orbi.build/docker).
`;

  const switchTargets = async (outDir, output) => {
    const html = await readFile(join(outDir, output), "utf8");
    return [...html.matchAll(/<a href="([^"]+)" lang="(?:zh-CN|en)"[^>]*>[^<]*<\/a>/g)].map((m) => m[1]);
  };

  it("publishes the same-slug pair, the declared pair and both single-language posts", async () => {
    const contentDir = await mkdtemp(join(tmpdir(), "orbi-content-"));
    const outDir = await mkdtemp(join(tmpdir(), "orbi-fixture-build-"));
    try {
      await mkdir(join(contentDir, "zh"), { recursive: true });
      await writeFile(join(contentDir, "pair.md"), md("Pair", "2026-09-01", "The same-slug pair.", "en"));
      await writeFile(join(contentDir, "zh", "pair.md"), md("Pair 旧", "2026-09-01", "The same-slug pair, in Chinese.", "zh"));
      await writeFile(join(contentDir, "alpha.md"), md("Alpha", "2026-09-02", "English comparison intent.", "en", "beta"));
      await writeFile(join(contentDir, "zh", "beta.md"), md("Beta", "2026-09-05", "Chinese method intent.", "zh", "alpha"));
      await writeFile(join(contentDir, "solo-en.md"), md("Solo EN", "2026-09-03", "English only.", "en"));
      await writeFile(join(contentDir, "zh", "solo-zh.md"), md("Solo ZH", "2026-09-04", "Chinese only.", "zh"));

      await buildPages(outDir, { contentDir });

      // Paired posts emit the same three absolute alternates in both heads;
      // each page's own alternate must match its canonical URL.
      const hreflangTags = (html) => [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)]
        .map((match) => [match[1], match[2]]);
      const expectedAlternates = [
        ["en", "https://orbi.build/blog/pair/"],
        ["zh-CN", "https://orbi.build/zh/blog/pair/"],
        ["x-default", "https://orbi.build/blog/pair/"],
      ];
      for (const output of ["blog/pair/index.html", "zh/blog/pair/index.html"]) {
        const html = await readFile(join(outDir, output), "utf8");
        expect(hreflangTags(html), `${output}: hreflang`).toEqual(expectedAlternates);
        const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
        expect(expectedAlternates.find(([lang]) => lang === (output.startsWith("zh/") ? "zh-CN" : "en"))[1])
          .toBe(canonical);
      }
      const alphaHtml = await readFile(join(outDir, "blog/alpha/index.html"), "utf8");
      const betaHtml = await readFile(join(outDir, "zh/blog/beta/index.html"), "utf8");
      const declaredAlternates = [
        ["en", "https://orbi.build/blog/alpha/"],
        ["zh-CN", "https://orbi.build/zh/blog/beta/"],
        ["x-default", "https://orbi.build/blog/alpha/"],
      ];
      expect(hreflangTags(alphaHtml), "declared EN pair: hreflang").toEqual(declaredAlternates);
      expect(hreflangTags(betaHtml), "declared ZH pair: hreflang").toEqual(declaredAlternates);
      for (const output of ["blog/solo-en/index.html", "zh/blog/solo-zh/index.html"]) {
        expect(hreflangTags(await readFile(join(outDir, output), "utf8")), `${output}: no hreflang`).toEqual([]);
      }

      // The nav language switcher points at the counterpart page for a pair,
      // or the other language's blog index for a single-language post — never
      // a page that does not exist.
      expect(await switchTargets(outDir, "blog/pair/index.html")).toEqual(["/zh/blog/pair/"]);
      expect(await switchTargets(outDir, "blog/alpha/index.html")).toEqual(["/zh/blog/beta/"]);
      expect(await switchTargets(outDir, "zh/blog/beta/index.html")).toEqual(["/blog/alpha/"]);
      expect(await switchTargets(outDir, "blog/solo-en/index.html")).toEqual(["/zh/blog/"]);
      expect(await switchTargets(outDir, "zh/blog/solo-zh/index.html")).toEqual(["/blog/"]);

      // Indexes: every post in its own language, never the other's.
      const enIndex = await readFile(join(outDir, "blog", "index.html"), "utf8");
      for (const href of ["/blog/pair/", "/blog/alpha/", "/blog/solo-en/"]) {
        expect(enIndex, `en index lists ${href}`).toContain(`<a href="${href}">`);
      }
      for (const href of ["/zh/blog/beta/", "/zh/blog/solo-zh/"]) {
        expect(enIndex, `en index must not list ${href}`).not.toContain(`href="${href}"`);
      }
      const zhIndex = await readFile(join(outDir, "zh", "blog", "index.html"), "utf8");
      for (const href of ["/zh/blog/pair/", "/zh/blog/beta/", "/zh/blog/solo-zh/"]) {
        expect(zhIndex, `zh index lists ${href}`).toContain(`<a href="${href}">`);
      }
      expect(zhIndex, "zh index must not list the en-only post").not.toContain('href="/blog/alpha/"');

      // The feed carries every English post regardless of pairing.
      const feed = await readFile(join(outDir, "blog", "feed.xml"), "utf8");
      for (const href of ["/blog/pair/", "/blog/alpha/", "/blog/solo-en/"]) {
        expect(feed, `feed lists ${href}`).toContain(`<link>https://orbi.build${href}</link>`);
      }
      expect(feed, "feed must not list the zh-only post").not.toContain("/blog/beta/");

      // The sitemap lists all six posts; pairs carry hreflang alternates to
      // each other, a single-language post lists itself with no alternate.
      const sitemap = await readFile(join(outDir, "sitemap.xml"), "utf8");
      for (const href of ["/blog/pair/", "/zh/blog/pair/", "/blog/alpha/", "/zh/blog/beta/", "/blog/solo-en/", "/zh/blog/solo-zh/"]) {
        expect(sitemap, `sitemap lists ${href}`).toContain(`<loc>https://orbi.build${href}</loc>`);
      }
      const soloUrl = sitemap.match(/<url>\n    <loc>https:\/\/orbi\.build\/blog\/solo-en\/<\/loc>[\s\S]*?<\/url>/)?.[0];
      expect(soloUrl, "solo post sitemap entry").toBeTruthy();
      expect(soloUrl, "a single-language post carries no hreflang alternate").not.toContain("xhtml:link");
      const alphaUrl = sitemap.match(/<url>\n    <loc>https:\/\/orbi\.build\/blog\/alpha\/<\/loc>[\s\S]*?<\/url>/)?.[0];
      expect(alphaUrl, "the declared pair's alternates cross-link").toContain(
        '<xhtml:link rel="alternate" hreflang="zh-CN" href="https://orbi.build/zh/blog/beta/"/>',
      );

      // llms.txt lists every published post regardless of pairing.
      const llms = await readFile(join(outDir, "llms.txt"), "utf8");
      const llmsSection = llms.slice(llms.indexOf("## Blog"), llms.indexOf("## Links"));
      for (const [title, lang, href] of [
        ["Alpha", "English", "https://orbi.build/blog/alpha/"],
        ["Beta", "Chinese", "https://orbi.build/zh/blog/beta/"],
        ["Solo EN", "English", "https://orbi.build/blog/solo-en/"],
        ["Solo ZH", "Chinese", "https://orbi.build/zh/blog/solo-zh/"],
      ]) {
        expect(llmsSection, `llms.txt lists ${title}`).toContain(`- ${title} (${lang}):\n  ${href}`);
      }
    } finally {
      await rm(contentDir, { recursive: true, force: true });
      await rm(outDir, { recursive: true, force: true });
    }
  });
});

// Issue #540 removed the GitHub sign-in disclosure test (Issue #524): it
// pinned the privacy-page sentences as regexes. The no-"signins"-table guard
// and the rest of the privacy wording are no longer pinned here.


describe("homepage evidence screenshots lazy-load (Issue #586)", () => {
  it("ships the three proof screenshots deferred on both homes", () => {
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      for (const src of ["/img/issue-48.png", "/img/pr-193.png", "/img/release-v020.png"]) {
        const img = html.match(new RegExp(`<img[^>]*src="${src}"[^>]*>`))?.[0];
        expect(img, `${output}: ${src} tag`).toBeTruthy();
        expect(img, `${output}: ${src} loading`).toContain('loading="lazy"');
        expect(img, `${output}: ${src} decoding`).toContain('decoding="async"');
      }
    }
  });
});

// What's New Today domain verification (orbi-growth #1000): the token must
// be in the static homepage <head> so a crawler can see it without running JS.
describe("homepage ships the What's New Today domain verification meta", () => {
  const tag = '<meta name="whatisnew-verify" content="93e2766fef3939fac1df5cc2bf69ecef">';
  for (const output of ["index.html", "zh/index.html"]) {
    it(`${output} carries the verify meta in the static head`, () => {
      const html = shipped.get(output);
      const head = html.slice(html.indexOf("<head"), html.indexOf("</head>") + 7);
      expect(head, `${output}: verify meta must be in <head>`).toContain(tag);
      expect(html.slice(html.indexOf("<body")), `${output}: verify meta belongs in the head, not the body`)
        .not.toContain("whatisnew-verify");
    });
  }
});

// Issue #890: a first-time visitor — and an AI answer engine quoting the page —
// must be able to read what Orbi is in the homepage body, not only in the
// <head> metadata. Both homes carry the definition under the H1. Issue #977
// replaced the open-source-first sentence with the approved delivery-first
// description; the assertion follows the new copy.
// Issue #1212: the definition's words are copy; what the page must keep is a
// real definition paragraph under the H1 — body text, not only metadata.
// Issue #1469: the guard is "a sentence, not a label" ("Orbi Cloud" is 10
// characters), so its floor is 20 code points. It was 40, tuned to the old
// three-sentence Chinese lede; the one-line lede is 29 and still a sentence.
describe("homepage body carries an Orbi definition sentence (Issues #890, #899, #977)", () => {
  for (const output of ["index.html", "zh/index.html"]) {
    it(`${output} states the definition in the rendered body`, () => {
      const html = shipped.get(output);
      const lede = region(html, '<p class="hero-lede">', "</p>")
        .replace(/<[^>]+>/g, "")
        .trim();
      expect(lede, `${output}: definition under the H1`).toContain("Orbi");
      expect([...lede].length, `${output}: a real sentence, not a label`).toBeGreaterThan(20);
      expect(html.slice(html.indexOf("<body")), `${output}: body definition`).toContain(lede);
    });
  }
});

// Issue #1371: the English hero lede was three sentences of secondary ink on
// the night ground — a paid user circled it on a phone screenshot. It is one
// sentence now, in the ink colour the page already gives its <strong> runs,
// scoped so the Chinese home and every other .hero-lede page keep the
// secondary ink.
// Issue #1469: the one line now sells the entry a visitor actually takes — say
// what you want, Orbi writes the Issue and ships the release — so both homes
// carry that sentence and the pinned copy follows it.
describe("homepage hero lede is one readable sentence in English (Issue #1371)", () => {
  const ledeOf = (output) =>
    region(shipped.get(output), '<p class="hero-lede">', "</p>")
      .replace(/<[^>]+>/g, "")
      .trim();

  it("the English home ships the one-sentence lede", () => {
    expect(ledeOf("index.html"))
      .toBe("Say what you want in a sentence; Orbi writes the Issue and ships the release.");
  });

  it("scopes the bright ink to the English homepage hero", () => {
    const scoped = styles.match(/html\[lang="en"\] \.hero\.homepage-hero \.hero-lede\s*\{[^}]*\}/)?.[0];
    expect(scoped, "English homepage lede colour rule").toBeTruthy();
    expect(scoped).toMatch(/color:\s*#edf5f0;/);
    expect(styles.match(/^\.hero-lede\s*\{[^}]*\}/m)?.[0], "shared .hero-lede colour")
      .toMatch(/color:\s*#b6c7c3;/);
  });

  it("the Chinese home ships the same one-line lede", () => {
    expect(ledeOf("zh/index.html"))
      .toBe("一句话说清需求，Orbi 写成 Issue，一路做到发版。");
  });
});

// Issue #1217: the six pages a buyer reads before deciding (home, Cloud, cost,
// evidence, terms, privacy) must speak to that visitor — no internal
// vocabulary, no source field name, no database table name. This is the
// machine-checkable half of the Issue's acceptance list; the wording itself is
// copy (Issue #1212), so only these strings are pinned, not any sentence.
describe("buyer-facing pages drop internal vocabulary (Issue #1217)", () => {
  const BUYER_PAGES = [
    "index.html", "zh/index.html",
    "cloud/index.html", "zh/cloud/index.html",
    "cost/index.html", "zh/cost/index.html",
    "evidence/index.html", "zh/evidence/index.html",
    "terms/index.html", "zh/terms/index.html",
    "privacy/index.html", "zh/privacy/index.html",
  ];
  const INTERNAL = [
    "reviewed merged,", // the proof heading was missing its comma
    "second story",
    // The footer's third-party badge host is r2.direasy-multi-tenant.focusapps.app,
    // so the pinned word is the visible one: tenants, and the possessive.
    "tenants",
    "tenant’s",
    "terminal outcome",
    "runner injection",
    "review_rounds", // the field name the evidence page used to print
    // The Cloud backend's own name for itself. Both languages carried it, and
    // the dictionary bans one spelling (控制平面) while the page used the
    // other (控制面), so the test pins the idea, not the spelling.
    "control plane",
    "控制面",
    "totalTokens",
    "FREE_DELIVERY_ALLOWANCE",
    "delivery_usage",
    "visitor_events",
    "底仓",
    "出厂",
    "事实源",
    "控制平面",
  ];

  for (const output of BUYER_PAGES) {
    it(`${output} carries no internal vocabulary`, () => {
      const html = shipped.get(output);
      expect(html, `${output} is shipped`).toBeTruthy();
      for (const phrase of INTERNAL) expect(html, `${output}: ${phrase}`).not.toContain(phrase);
      // "Only 5 of 6 places left" contradicts itself: the count is the
      // contract, and the word "Only" was copy. In the build the numbers are
      // still pricing.json tokens the Worker substitutes on the way out.
      expect(html, `${output}: "Only" before the remaining places`)
        .not.toContain("Only __FOUNDING_PARTNER_REMAINING__");
    });
  }
});

// Issue #1244: /evidence/ leads with the most recent deliveries. Each row is one
// delivery with three data-evidence links (Issue -> PR -> Release); the newest
// three are October 2026 or later and sit above the three September records the
// page already carried, and the two languages list the same objects.
describe("evidence page delivery records (Issue #1244)", () => {
  const OUTPUTS = ["evidence/index.html", "zh/evidence/index.html"];
  const ROW = /<li class="orbi-event-list-li">[\s\S]*?<\/li>/g;
  const NEWER = [
    { version: "v0.7.38", issue: 2123, pr: 2124 },
    { version: "v0.7.37", issue: 2119, pr: 2122 },
    { version: "v0.7.29", issue: 2022, pr: 2023 },
  ];
  const SEPTEMBER = ["v0.5.5", "v0.5.4", "v0.5.3"];

  const rowsOf = (output) => {
    const list = region(shipped.get(output), '<ul class="event-list">', "</ul>");
    expect(list, `${output}: no event-list`).not.toBe("");
    return list.match(ROW) ?? [];
  };

  // The three links of one row, in document order, as {kind, href}.
  const linksOf = (row) =>
    [...row.matchAll(/<a\b[^>]*data-evidence="([a-z]+)"[^>]*href="([^"]+)"/g)].map(([, kind, href]) => ({ kind, href }));

  for (const output of OUTPUTS) {
    it(`${output} lists six deliveries with a full Issue -> PR -> Release row each`, () => {
      const rows = rowsOf(output);
      expect(rows.length, `${output}: delivery rows`).toBe(6);
      for (const row of rows) {
        const links = linksOf(row);
        expect(links.map((link) => link.kind), `${output}: row link kinds`).toEqual(["issue", "pr", "release"]);
        expect(links[0].href, `${output}: Issue link`).toMatch(/^https:\/\/github\.com\/orbi-build\/orbi\/issues\/\d+$/);
        expect(links[1].href, `${output}: PR link`).toMatch(/^https:\/\/github\.com\/orbi-build\/orbi\/pull\/\d+$/);
        expect(links[2].href, `${output}: Release link`).toMatch(/^https:\/\/github\.com\/orbi-build\/orbi\/releases\/tag\/v\d+\.\d+\.\d+$/);
      }
    });

    it(`${output} leads with the October 2026 deliveries above the September ones`, () => {
      const rows = rowsOf(output);
      NEWER.forEach((record, index) => {
        const links = linksOf(rows[index] ?? "");
        expect(links[0]?.href, `${output}: row ${index + 1} Issue`).toContain(`/issues/${record.issue}`);
        expect(links[1]?.href, `${output}: row ${index + 1} PR`).toContain(`/pull/${record.pr}`);
        expect(links[2]?.href, `${output}: row ${index + 1} Release`).toContain(`/releases/tag/${record.version}`);
      });
      SEPTEMBER.forEach((version, index) => {
        expect(linksOf(rows[index + NEWER.length] ?? "")[2]?.href, `${output}: September row ${version}`).toContain(
          `/releases/tag/${version}`,
        );
      });
    });
  }

  it("both languages link the same six deliveries", () => {
    const hrefsOf = (output) => rowsOf(output).flatMap((row) => linksOf(row).map((link) => link.href));
    expect(hrefsOf("zh/evidence/index.html").length).toBe(18);
    expect(hrefsOf("zh/evidence/index.html")).toEqual(hrefsOf("evidence/index.html"));
  });
});

// Issue #1439: ToolPilot's free listing asks for the official ToolPilot badge
// on a page of our own, linked back to ToolPilot's directory, and the submitted
// URL has to be public and stable. The ticket keeps the badge itself off the
// sitewide footer and navigation, so the badge lives on this one page; the page
// ships the normal site chrome (nav, footer, language switch) and the footer
// badge row links it as plain text, so the page is not an orphan and the badge
// is still nowhere but here.
describe("ToolPilot badge page (Issue #1439)", () => {
  const OUTPUTS = ["toolpilot/index.html", "zh/toolpilot/index.html"];
  const BADGE_SRC = "https://www.toolpilot.ai/cdn/shop/files/f-w_690x151_crop_center.png";
  // The vendor's own embed of this file declares 300×66, and the file the CDN
  // serves at that URL decodes to 300×66 — the declared box proves the ratio
  // rather than repeating a guess.
  const badgeAnchors = (html) =>
    [...html.matchAll(/<a href="https:\/\/www\.toolpilot\.ai\/"[^>]*>[\s\S]*?<\/a>/g)].map((match) => match[0]);

  it("ships the official ToolPilot badge on its own page, in both languages", () => {
    for (const output of OUTPUTS) {
      const html = shipped.get(output);
      expect(html, `${output}: the badge page must ship`).toBeTruthy();
      const anchors = badgeAnchors(html);
      expect(anchors, `${output}: exactly one backlink to ToolPilot`).toHaveLength(1);
      expect(anchors[0], `${output}: the backlink opens ToolPilot in a new tab`).toContain('target="_blank"');
      const image = anchors[0].match(/<img \b[^>]*>/)?.[0] ?? "";
      expect(image, `${output}: the backlink wraps the official badge image`).toContain(`src="${BADGE_SRC}"`);
      expect(image, `${output}: the badge carries a non-empty alt`).toMatch(/\balt="[^"]+"/);
      expect(image, `${output}: the badge declares the vendor's 300×66 box`).toMatch(/\bwidth="300"/);
      expect(image, `${output}: the badge declares the vendor's 300×66 box`).toMatch(/\bheight="66"/);
    }
  });

  it("keeps the badge off the sitewide footer and navigation", () => {
    for (const output of ["index.html", "zh/index.html"]) {
      const html = shipped.get(output);
      expect(footerRegion(html), `${output}: the footer must not carry the ToolPilot badge`)
        .not.toContain("toolpilot.ai");
      expect(navRegion(html), `${output}: the navigation must not carry the ToolPilot badge`)
        .not.toContain("toolpilot.ai");
    }
  });

  // The page is the backlink's home, so it must not be an orphan: the footer
  // badge row already carries every directory link, and it stays in the page's
  // own language tree (Issue #611's inbound-link rule).
  it("links the page from the footer badge row, in each page's own language tree", () => {
    const expected = {
      "index.html": ['<a href="/toolpilot/">ToolPilot badge</a>', '<a href="/zh/toolpilot/">'],
      "zh/index.html": ['<a href="/zh/toolpilot/">ToolPilot 徽章</a>', '<a href="/toolpilot/">'],
    };
    for (const [output, [ownTree, otherTree]] of Object.entries(expected)) {
      const footer = footerRegion(shipped.get(output));
      expect(footer, `${output}: the footer badge row links the badge page`).toContain(ownTree);
      expect(footer, `${output}: the footer stays in its own language tree`).not.toContain(otherTree);
    }
  });
});

// Issue #1613: Awesome Tools' free listing needs a visible, dofollow backlink
// to https://awesome.tools on the homepage — or on a first-party page the
// homepage links to — and that page must link to at most 50 other sites in
// total. The homepage carries ~184 external hosts, so the backlink needs a page
// of its own to satisfy the limit, exactly like the ToolPilot page (#1439).
// #1570's verbatim footer link on / stays where it is.
describe("Awesome Tools listing page (Issue #1613)", () => {
  const OUTPUTS = ["awesome-tools/index.html", "zh/awesome-tools/index.html"];
  // The snippet Awesome Tools serves in listingOptions.free.backlinkHtml; the
  // vendor re-checks this exact anchor, so it ships verbatim in both languages.
  const SNIPPET = '<a href="https://awesome.tools">Listed on Awesome Tools</a>';
  const backlinkTags = (html) =>
    [...html.matchAll(/<a\b[^>]*\shref="https:\/\/awesome\.tools"[^>]*>/g)].map((match) => match[0]);
  const outboundAnchors = (html) =>
    [...html.matchAll(/<a\b[^>]*\shref="(https?:\/\/[^"]+)"/g)].map((match) => match[1]);

  it("ships the verbatim Awesome Tools backlink on its own page, in both languages", () => {
    for (const output of OUTPUTS) {
      const html = shipped.get(output);
      expect(html, output + ": the Awesome Tools page must ship").toBeTruthy();
      const anchors = backlinkTags(html);
      expect(anchors, output + ": exactly one backlink to Awesome Tools").toHaveLength(1);
      expect(anchors[0], output + ": the backlink is dofollow").not.toMatch(/\brel=/);
      expect(html, output + ": the snippet ships verbatim").toContain(SNIPPET);
      expect(html, output + ": the listing page stays indexable").not.toMatch(/<meta name="robots"[^>]*noindex/i);
    }
  });

  it("holds at most 50 outbound links to other sites", () => {
    for (const output of OUTPUTS) {
      const outbound = outboundAnchors(shipped.get(output));
      expect(outbound.length, output + ": outbound anchors " + outbound.join(" ")).toBeLessThanOrEqual(50);
    }
  });

  it("lists both language pages in the sitemap", () => {
    for (const href of ["/awesome-tools/", "/zh/awesome-tools/"]) {
      expect(shippedSitemap, href + ": sitemap entry").toContain('<loc>https://orbi.build' + href + '</loc>');
    }
  });

  it("links the page from the home page footer, in each home page's own language tree", () => {
    const expected = {
      "index.html": ['<a href="/awesome-tools/">', '<a href="/zh/awesome-tools/">'],
      "zh/index.html": ['<a href="/zh/awesome-tools/">', '<a href="/awesome-tools/">'],
    };
    for (const [output, [ownTree, otherTree]] of Object.entries(expected)) {
      const footer = footerRegion(shipped.get(output));
      expect(footer, output + ": the footer links the listing page").toContain(ownTree);
      expect(footer, output + ": the footer link stays in its own language tree").not.toContain(otherTree);
    }
    // Issue #1613 leaves #1570's verbatim home-page backlink alone.
    expect(footerRegion(shipped.get("index.html")), "index.html: the #1570 Awesome Tools link stays")
      .toContain('<a href="https://awesome.tools">Awesome Tools</a>');
  });
});
