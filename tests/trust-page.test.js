// Issue #1715: /trust/ and /zh/trust/ state the Orbi Cloud 99.5% monthly
// availability commitment with a link to status.orbi.build, explain what the
// status page shows, and qualify the old "no guarantee of uninterrupted
// service" sentence so it no longer contradicts the commitment. The tests
// read the shipped bytes in public/ — the files the Worker deploys.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

const PAGES = [
  {
    output: "trust/index.html",
    commitment: "Orbi Cloud commits to 99.5% monthly availability, measured publicly on status.orbi.build.",
    statusDetail: [
      "orbi.build",
      "Orbi Cloud",
      "docs",
      "blog",
      "90-day availability",
    ],
    qualifiedBoundary: "Except for the 99.5% monthly availability commitment above",
    oldUnqualified: "do not guarantee uninterrupted service",
  },
  {
    output: "zh/trust/index.html",
    commitment: "Orbi Cloud 承诺月可用率 99.5%，在 status.orbi.build 公开计量。",
    statusDetail: ["orbi.build", "Cloud", "文档", "博客", "近 90 天可用率"],
    qualifiedBoundary: "除上面的 99.5% 月可用率承诺外",
    oldUnqualified: "不保证服务不中断",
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

let htmlByPage;

beforeAll(async () => {
  htmlByPage = new Map();
  for (const page of PAGES) {
    htmlByPage.set(page.output, await readFile(join(ROOT, "public", page.output), "utf8"));
  }
});

describe("trust pages state the 99.5% Cloud availability commitment (Issue #1715)", () => {
  it("ships the commitment and the status.orbi.build link in the raw HTML of both pages", () => {
    for (const page of PAGES) {
      const html = htmlByPage.get(page.output);
      expect(html, page.output).toContain("99.5%");
      expect(html, page.output).toContain('href="https://status.orbi.build"');
      expect(textOf(html), `${page.output} commitment text`).toContain(page.commitment);
      for (const detail of page.statusDetail) {
        expect(textOf(html), `${page.output}: ${detail}`).toContain(detail);
      }
    }
  });

  it("removes the unqualified no-interruption guarantee from both pages", () => {
    for (const page of PAGES) {
      const text = textOf(htmlByPage.get(page.output));
      expect(text.toLowerCase(), page.output).not.toContain(page.oldUnqualified.toLowerCase());
    }
  });

  it("keeps the exception that matches the commitment above in the boundary", () => {
    for (const page of PAGES) {
      expect(textOf(htmlByPage.get(page.output)), page.output).toContain(page.qualifiedBoundary);
    }
  });

  it("documents the verified monitoring, redaction, trusted-author, network and release facts with sources", () => {
    const en = textOf(htmlByPage.get("trust/index.html"));
    const zh = textOf(htmlByPage.get("zh/trust/index.html"));
    for (const [label, text] of [["EN", en], ["ZH", zh]]) {
      expect(text, label).toContain("health_alert_repo");
      expect(text, label).toContain("<redacted>");
      expect(text, label).toContain("authorAssociation");
      expect(text, label).toContain("release_confirmation");
      expect(text, label).toContain("write");
      expect(text, label).toContain("admin");
    }
    const html = htmlByPage.get("trust/index.html") + htmlByPage.get("zh/trust/index.html");
    for (const href of [
      "https://docs.orbi.build/operations",
      "https://docs.orbi.build/configuration",
      "https://docs.orbi.build/notifications",
      "https://docs.orbi.build/security",
      "https://docs.orbi.build/safety-matrix",
      "https://docs.orbi.build/workflow",
    ]) {
      expect(html, href).toContain(href);
    }
  });

  it("updates the reviewed date and sitemap lastmod to the delivery day", async () => {
    const sitemap = await readFile(join(ROOT, "public", "sitemap.xml"), "utf8");
    for (const page of PAGES) {
      expect(textOf(htmlByPage.get(page.output)), page.output).toContain("2026-12-26");
    }
    expect(sitemap).toContain("<loc>https://orbi.build/trust/</loc>\n    <lastmod>2026-12-26</lastmod>");
    expect(sitemap).toContain("<loc>https://orbi.build/zh/trust/</loc>\n    <lastmod>2026-12-26</lastmod>");
  });
});
