// Issue #1718: the homepage (EN and ZH) states the Orbi Cloud 99.5% monthly
// availability commitment with a link to status.orbi.build, and carries a
// short security summary — isolation, permissions, monitoring, secrets and
// human gates — linking to the matching /trust/ anchors. Everything must be in
// the raw HTML: crawlers that never execute JS have to read it. The tests read
// the shipped bytes in public/ — the files the Worker deploys.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

const PAGES = [
  {
    output: "index.html",
    href: "/",
    source: "site/pages/index.html",
    commitment: "Orbi Cloud commits to 99.5% monthly availability, measured publicly on status.orbi.build.",
    trustPrefix: "/trust/",
    expectedLinks: ["href=\"/trust/#safeguards\"", "href=\"/trust/#questions\""],
    keywords: ["separate OS user", "write", "admin", "health Issue", "Telegram", "secrets", "ai-blocked", "release_confirmation"],
  },
  {
    output: "zh/index.html",
    href: "/zh/",
    source: "site/pages/zh/index.html",
    commitment: "Orbi Cloud 承诺月可用率 99.5%，在 status.orbi.build 公开计量。",
    trustPrefix: "/zh/trust/",
    expectedLinks: ["href=\"/zh/trust/#safeguards\"", "href=\"/zh/trust/#questions\""],
    keywords: ["独立的操作系统用户", "write", "admin", "健康 Issue", "Telegram", "密钥", "ai-blocked", "release_confirmation"],
  },
];

const textOf = (html) =>
  html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:])/g, "$1")
    .trim();

const glanceOf = (html) => html.match(/<div class="security-glance"[^>]*>[\s\S]*?<\/div>/)?.[0] ?? "";

let htmlByPage;

beforeAll(async () => {
  htmlByPage = new Map();
  for (const page of PAGES) {
    htmlByPage.set(page.output, await readFile(join(ROOT, "public", page.output), "utf8"));
  }
});

describe("homepage states the 99.5% Cloud availability commitment (Issue #1718)", () => {
  it("ships the exact commitment and the status.orbi.build link in the raw HTML of both pages", () => {
    for (const page of PAGES) {
      const html = htmlByPage.get(page.output);
      expect(html, page.output).toContain("99.5%");
      expect(html, page.output).toContain('<a href="https://status.orbi.build">status.orbi.build</a>');
      expect(textOf(html), `${page.output} commitment text`).toContain(page.commitment);
    }
  });

  it("places the commitment and security points inside the system section before the trust link", () => {
    for (const page of PAGES) {
      const html = htmlByPage.get(page.output);
      const glance = glanceOf(html);
      expect(glance, `${page.output}: security-glance block`).not.toBe("");
      expect(glance, `${page.output}: commitment in the glance block`).toContain("99.5%");
      const systemStart = html.indexOf('<section class="system-section"');
      const glanceAt = html.indexOf('<div class="security-glance"');
      const ctaAt = html.indexOf(`<div class="cta-row"><a class="text-link" href="${page.trustPrefix}">`);
      expect(systemStart, `${page.output}: system section`).toBeGreaterThan(-1);
      expect(glanceAt, `${page.output}: glance after system start`).toBeGreaterThan(systemStart);
      expect(ctaAt, `${page.output}: trust link after glance`).toBeGreaterThan(glanceAt);
    }
  });
});

describe("homepage carries the short security summary with trust links (Issue #1718)", () => {
  it("ships the five security points, each linking to /trust/ or docs.orbi.build", () => {
    for (const page of PAGES) {
      const glance = glanceOf(htmlByPage.get(page.output));
      const items = glance.match(/<li>[\s\S]*?<\/li>/g) ?? [];
      expect(items, `${page.output}: security point count`).toHaveLength(5);
      for (const item of items) {
        const hrefs = [...item.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
        const sourceLinks = hrefs.filter((href) =>
          href.startsWith(page.trustPrefix) || href.startsWith("https://docs.orbi.build"));
        expect(sourceLinks.length, `${page.output}: each point links to /trust/ or docs: ${item}`).toBeGreaterThan(0);
        for (const href of hrefs) {
          expect(
            href.startsWith(page.trustPrefix)
              || href.startsWith("https://docs.orbi.build")
              || href === "https://status.orbi.build",
            `${page.output}: ${href} must be a trust, docs or status link`,
          ).toBe(true);
        }
      }
      const text = textOf(glance);
      for (const keyword of page.keywords) {
        expect(text, `${page.output}: ${keyword}`).toContain(keyword);
      }
    }
  });

  it("links the security points to the matching /trust/ anchors in both languages", () => {
    for (const page of PAGES) {
      const glance = glanceOf(htmlByPage.get(page.output));
      for (const href of page.expectedLinks) {
        expect(glance, `${page.output}: ${href}`).toContain(href);
      }
    }
  });
});

describe("homepage keeps the hero 93% proof and delivery-day lastmod (Issue #1718)", () => {
  it("keeps the 93% reliability item in the raw HTML of both pages", () => {
    for (const page of PAGES) {
      const html = htmlByPage.get(page.output);
      expect(html, page.output).toContain("<strong>93%</strong>");
    }
  });

  // The sitemap publishes each page's own `lastmod` header (Issue #1656), so
  // the pair is compared rather than a date pinned here: bumping the header on
  // the next homepage edit must not have to edit this test.
  it("publishes each homepage's lastmod header as its sitemap date", async () => {
    const sitemap = await readFile(join(ROOT, "public", "sitemap.xml"), "utf8");
    for (const page of PAGES) {
      const source = await readFile(join(ROOT, page.source), "utf8");
      const lastmod = source.match(/"lastmod": "(\d{4}-\d{2}-\d{2})"/)?.[1];
      expect(lastmod, `${page.source}: lastmod header`).toBeTruthy();
      expect(sitemap, `${page.source}: sitemap lastmod`).toContain(
        `<loc>https://orbi.build${page.href}</loc>\n    <lastmod>${lastmod}</lastmod>`,
      );
    }
  });
});
