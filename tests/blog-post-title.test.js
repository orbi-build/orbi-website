// Issue #1555: on a desktop the post title has to use the width the header row
// actually offers. Two rules made it stop at half: the hero sat in the body
// column (52rem, with the 200px table-of-contents column empty beside it), and
// `text-wrap: balance` split a title that was a little over one line into two
// equal halves. The contract asserted here is the ticket's: the title is one
// line whenever the header has room for it (1440 and 1280, the widths the
// maintainer measured), a title that is too long fills its first line before it
// wraps and does not end on a single character, the lede still ends on the body
// text's right edge (#860), and the phone behaviour #1112 delivered is
// unchanged (390). Everything runs against the committed build over HTTP —
// the same bytes the Worker deploys. Headless is the gate, not the acceptance
// verdict: the maintainer checks beta in a real browser after the merge.
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertNoExternalRequests, guardedPage } from "./browser-network.mjs";

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

const PAGE = "/zh/blog/pi-coding-agent-vs-opencode/";

// The title the maintainer's screenshot showed cut at 「同一模」.
const LONG_TITLE =
  "从零到上线：把 Orbi 的 GitHub Issue 交给无人值守的代理，端到端实测一次完整交付到底要花多少 token 和多少人工介入";

let server;
let browser;
let baseUrl;

async function serve(pathname) {
  const relative = normalize(decodeURIComponent(pathname)).replace(/^(\/|\\)+/, "");
  if (relative.split("/").includes("..")) return null;
  const directPath = join("public", relative);
  const direct = await readFile(directPath).catch(() => null);
  if (direct !== null) return [directPath, direct];
  if (!extname(directPath)) {
    const indexPath = join(directPath, "index.html");
    const index = await readFile(indexPath).catch(() => null);
    if (index !== null) return [indexPath, index];
  }
  return null;
}

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    // Worker routes every shipped page calls (src/worker.js); answering them
    // here keeps the console/network assertion about this page.
    if (pathname === "/stats") {
      response.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ repos: {} }));
      return;
    }
    if (pathname === "/cloud/e" && request.method === "POST") {
      request.resume();
      response.writeHead(204);
      response.end();
      return;
    }
    const file = await serve(pathname);
    if (!file) {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, { "content-type": contentTypes[extname(file[0])] ?? "application/octet-stream" });
    response.end(file[1]);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true });
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await new Promise((resolve) => server?.close(resolve));
  assertNoExternalRequests();
});

// Line boxes come from per-character client rects: a container-level width can
// stay green while the glyphs sit on two lines (#1488 made the same point), and
// a range over the whole node collapses to one rect for a single text run.
function measure() {
  const title = document.querySelector("#post-title");
  const range = document.createRange();
  const rects = [];
  const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let index = 0; index < node.length; index += 1) {
      range.setStart(node, index);
      range.setEnd(node, index + 1);
      const rect = range.getClientRects()[0];
      if (rect && rect.width > 0) rects.push({ top: rect.top, right: rect.right, char: node.data[index] });
    }
  }
  const lines = [];
  for (const rect of rects.sort((a, b) => a.top - b.top)) {
    const line = lines.find((candidate) => Math.abs(candidate.top - rect.top) < 8);
    if (line) {
      line.right = Math.max(line.right, rect.right);
      line.text += rect.char;
    } else {
      lines.push({ top: rect.top, right: rect.right, text: rect.char });
    }
  }
  const titleRect = title.getBoundingClientRect();
  const ledeRect = document.querySelector(".hero-lede").getBoundingClientRect();
  const body = document.querySelector(".post-body");
  const bodyRect = body.getBoundingClientRect();
  const bodyPadding = parseFloat(getComputedStyle(body).paddingRight);
  // The header row's usable width: the hero spans both grid columns (#1555),
  // its own 16px side paddings are the ones the body column also carries.
  const hero = document.querySelector(".post-hero");
  const heroRect = hero.getBoundingClientRect();
  const heroRight = heroRect.right - parseFloat(getComputedStyle(hero).paddingRight);
  return {
    lineCount: lines.length,
    // How much of the title box each line fills: 100% is "wrapped because the
    // next glyph did not fit", ~50% is the balanced half-width wrap of #1555.
    fill: lines.map((line) => (line.right - titleRect.left) / titleRect.width),
    lastLine: lines.at(-1)?.text ?? "",
    titleWidth: titleRect.width,
    titleRight: titleRect.right,
    heroRight,
    ledeRight: ledeRect.right,
    bodyRight: bodyRect.right - bodyPadding,
    fontSize: parseFloat(getComputedStyle(title).fontSize),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
}

async function openPage(width) {
  const page = await guardedPage(browser, baseUrl, { viewport: { width, height: 900 } });
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.origin === new URL(baseUrl).origin && response.status() >= 400) {
      errors.push(`${response.status()} ${url.pathname}`);
    }
  });
  await page.goto(`${baseUrl}${PAGE}`, { waitUntil: "load", timeout: 25_000 });
  await page.evaluate(() => document.fonts.ready);
  return { page, errors };
}

describe("the desktop post title uses the whole header row (Issue #1555)", () => {
  it.each([[1440], [1280]])("at %ipx the measured title is one line and the lede still ends on the body text", async (width) => {
    const { page, errors } = await openPage(width);
    try {
      const measured = await page.evaluate(measure);
      expect(measured.lineCount, `title lines at ${width}px: ${measured.fill.join(", ")}`).toBe(1);
      // The title row has no table of contents beside it, so the title spans the
      // whole grid width instead of stopping at the body column (#1555).
      expect(measured.titleRight, `title box right edge at ${width}px`).toBeCloseTo(measured.heroRight, 0);
      // The header row is wider than the body column by the TOC column and the
      // gap; before #1555 the title stopped at the body column instead.
      expect(measured.titleRight - measured.bodyRight, `title row vs body column at ${width}px`).toBeGreaterThanOrEqual(200);
      // #860 stays: the lede is as wide as the body text, not the wider title row.
      expect(measured.ledeRight, `lede right edge at ${width}px`).toBeCloseTo(measured.bodyRight, 0);
      expect(measured.overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
      expect(errors, `${PAGE} at ${width}px: browser errors\n${errors.join("\n")}`).toEqual([]);
      await page.screenshot({ path: `.orbi/post-title-${width}.png`, fullPage: false });
    } finally {
      await page.close();
    }
  }, 40_000);

  it("a title too long for one line fills its first line at 1440 and does not end on a single character", async () => {
    const { page, errors } = await openPage(1440);
    try {
      await page.evaluate((title) => {
        document.querySelector("#post-title").textContent = title;
      }, LONG_TITLE);
      const measured = await page.evaluate(measure);
      // The header row is the box the title wraps in: 1056px at 1440, not the
      // 800px body column that stopped the title halfway (#1555).
      expect(measured.titleRight, "title box right edge at 1440px").toBeCloseTo(measured.heroRight, 0);
      expect(measured.lineCount, "the test title has to wrap, otherwise this assertion proves nothing").toBeGreaterThan(1);
      expect(measured.fill[0], `first line fills ${(measured.fill[0] * 100).toFixed(1)}% of the title box`)
        .toBeGreaterThanOrEqual(0.9);
      // `text-wrap: pretty` may move one word down; it must not leave a single
      // character alone on the last line (#861's case stays covered).
      expect([...measured.lastLine].length, `last line ${JSON.stringify(measured.lastLine)}`).toBeGreaterThan(1);
      expect(measured.overflow, "horizontal overflow at 1440px").toBeLessThanOrEqual(0);
      expect(errors, `${PAGE} at 1440px: browser errors\n${errors.join("\n")}`).toEqual([]);
      await page.screenshot({ path: ".orbi/post-title-long-1440.png", fullPage: false });
    } finally {
      await page.close();
    }
  }, 40_000);

  it("keeps the phone title filling its line at 390px", async () => {
    const { page, errors } = await openPage(390);
    try {
      const measured = await page.evaluate(measure);
      // #1112 delivered fill-then-wrap on the phone; #1555 changes only the
      // desktop, so the first line still fills the phone title box.
      expect(measured.fill[0], `phone first line fills ${(measured.fill[0] * 100).toFixed(1)}%`).toBeGreaterThanOrEqual(0.9);
      expect(measured.titleWidth, "phone title box").toBe(342);
      expect(measured.overflow, "horizontal overflow at 390px").toBeLessThanOrEqual(0);
      expect(errors, `${PAGE} at 390px: browser errors\n${errors.join("\n")}`).toEqual([]);
      await page.screenshot({ path: ".orbi/post-title-390.png", fullPage: false });
    } finally {
      await page.close();
    }
  }, 40_000);
});
