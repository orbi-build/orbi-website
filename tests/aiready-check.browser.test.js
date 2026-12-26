// Issue #1685: the free Issue checker at /aiready/check/ (zh /aiready/zh/check/).
//
// tests/worker.test.js pins the endpoint: the model's JSON verdict, the 400s,
// the 502 failures. What it cannot prove is the visitor's path, so this suite
// drives the committed public/ bytes in Chromium: a pasted Issue body, a pasted
// public GitHub link (every read failure the ticket names), the two refusals
// that never reach the network, and the one solid CTA on the page.
//
// The model answer below is the real Workers AI answer recorded on 2026-12-14
// for the ticket's "Login is slow" example (zh), and the GitHub stub carries
// the CORS pair the live API answers with (measured the same day: 200 and 404
// both send access-control-allow-origin: * plus an access-control-expose-
// headers list that includes X-RateLimit-Remaining), so the stub mirrors the
// real contract rather than a shape this implementation guessed.

import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allowedExternalRequests, guardedPage } from "./browser-network.mjs";

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

const EN_PAGE = "/aiready/check/";
const ZH_PAGE = "/aiready/zh/check/";
const CARD = "[data-aiready-check]";
const FIELD = "[data-aiready-check-text]";
const SUBMIT = "[data-aiready-check-submit]";
const SUMMARY = "[data-aiready-check-summary]";
const RESULTS = "[data-aiready-check-results]";
const ROWS = `${RESULTS} li`;
const ERROR = "[data-aiready-check-error]";

const ISSUE = "Login is slow\n\nThe login page feels slow sometimes. Please improve performance.";
const VERDICT = {
  observable_result: { pass: false, reason: "仅描述了登录页面“感觉慢”，未说明改进后用户应看到的具体结果或行为。" },
  acceptance_condition: { pass: false, reason: "未给出明确的接受标准，如加载时间阈值或性能指标。" },
  single_outcome: { pass: true, reason: "仅涉及登录页面的性能提升，属于单一的运行时结果。" },
};
const ALL_PASS = {
  observable_result: { pass: true, reason: "Rows with a comma in the name split into two columns; the fix quotes them." },
  acceptance_condition: { pass: true, reason: 'Exporting "Acme, Inc." must produce the quoted value, with a unit test.' },
  single_outcome: { pass: true, reason: "One fix: CSV quoting of names." },
};
const ISSUE_URL = "https://github.com/acme/app/issues/42";

const COPY = {
  en: {
    empty: "Paste an Issue link or its text.",
    linkOnly: "Only links to a GitHub Issue can be read. Paste the Issue text instead.",
    missing: "Can't read this Issue: it is private or does not exist. Paste its text instead.",
    rate: "GitHub limits reading Issues from your network to 60 an hour. Paste the text instead.",
    unreachable: "Couldn't reach GitHub. Paste the Issue text instead.",
    failed: "The check did not run. Try again in a minute.",
    tooLong: "This is longer than a GitHub Issue can be.",
    checking: "Checking…",
    partial: "1 of 3 checks pass. An agent would hand this Issue back for more detail.",
    allPass: "3 of 3 checks pass. An agent can take this Issue as written.",
    cta: "Start with Orbi Cloud →",
    factors: "12 ai-ready factors",
    rows: [
      ["✗", "Observable result"],
      ["✗", "Acceptance condition"],
      ["✓", "One outcome"],
    ],
  },
  zh: {
    empty: "请贴 Issue 链接或正文。",
    linkOnly: "只能读 GitHub Issue 的链接，请直接贴正文。",
    missing: "读不到这张 Issue：仓库是私有的或不存在。请直接贴正文。",
    rate: "GitHub 限制你所在网络每小时只能读 60 张 Issue，请直接贴正文。",
    unreachable: "连不上 GitHub，请直接贴 Issue 正文。",
    failed: "这次没检查成，请稍后再试。",
    tooLong: "这段文字比 GitHub Issue 允许的还长。",
    checking: "检查中…",
    partial: "三条里通过 1 条。AI 拿到这张票会先退回来要补充。",
    allPass: "三条全部通过。AI 可以照这张票直接开工。",
    cta: "开始使用 Orbi Cloud →",
    factors: "ai-ready 12 要素",
    rows: [
      ["✗", "可观察的结果"],
      ["✗", "验收条件"],
      ["✓", "只有一件事"],
    ],
  },
};

let browser;
let server;
let origin;

async function serve(pathname) {
  const relative = normalize(decodeURIComponent(pathname)).replace(/^(\/|\\)+/, "");
  if (relative.split("/").includes("..")) return null;
  const direct = join("public", relative || "index.html");
  const directFile = await readFile(direct).catch(() => null);
  if (directFile !== null) return [direct, directFile];
  const index = join(direct, "index.html");
  const indexFile = await readFile(index).catch(() => null);
  return indexFile === null ? null : [index, indexFile];
}

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const pathname = new URL(request.url, "http://localhost").pathname;
    const file = await serve(pathname);
    if (!file) { response.writeHead(404); response.end("not found"); return; }
    response.writeHead(200, { "content-type": types[extname(file[0])] ?? "application/octet-stream" });
    response.end(file[1]);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true });
}, 30_000);

afterAll(async () => {
  await browser?.close();
  await new Promise((resolve) => server?.close(resolve));
  // This suite answers api.github.com itself; every other third-party request
  // has to be intercepted by the shared guard, or the page left for the real
  // network.
  const escaped = allowedExternalRequests().filter((url) => !url.startsWith("https://api.github.com/"));
  expect(escaped, "third-party requests that reached the network").toEqual([]);
});

// A page with any console error or uncaught exception kept for the assertion.
async function openPage(route, width = 1440) {
  const page = await guardedPage(browser, origin, { viewport: { width, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().includes("Failed to load resource")) errors.push(message.text());
  });
  await page.goto(`${origin}${route}`, { waitUntil: "load", timeout: 25_000 });
  return { page, errors };
}

// /aiready/check, answered the way the Worker answers it. Registered after
// guardedPage's third-party route, so it wins wherever the two overlap.
// `next` is read per request, so one page can walk several answers.
async function stubCheck(page, next) {
  const posts = [];
  await page.route("**/aiready/check", async (handler) => {
    posts.push(handler.request().postDataJSON());
    const answer = next(posts.length);
    await handler.fulfill({
      status: answer.status ?? 200,
      contentType: "application/json",
      body: JSON.stringify(answer.body),
    });
  });
  return posts;
}

// The live API's CORS pair, enough for Chromium to expose X-RateLimit-Remaining
// to the page.
const GITHUB_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "ETag, Link, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset",
  "content-type": "application/json; charset=utf-8",
};

async function stubGitHub(page, next) {
  const reads = [];
  await page.route("**/api.github.com/**", async (handler) => {
    reads.push(handler.request().url());
    await next(handler);
  });
  return reads;
}

const text = (page, selector) => page.locator(selector).first().textContent();

async function runCheck(page, input) {
  await page.fill(FIELD, input);
  await page.click(SUBMIT);
}

async function rows(page) {
  return page.$$eval(ROWS, (items) => items.map((item) => ({
    mark: item.querySelector(".aiready-check-mark").textContent,
    label: item.querySelector("strong").textContent,
    reason: item.querySelector("[data-check-reason]").textContent,
  })));
}

describe("free Issue checker (Issue #1685)", () => {
  it("checks a pasted Issue body and shows the verdict, in both languages", async () => {
    for (const [route, lang] of [[EN_PAGE, "en"], [ZH_PAGE, "zh"]]) {
      const { page, errors } = await openPage(route);
      try {
        const posts = await stubCheck(page, (call) => ({ body: { checks: call === 1 ? VERDICT : ALL_PASS } }));
        await runCheck(page, ISSUE);
        await page.locator(SUMMARY).waitFor({ state: "visible" });
        expect(await text(page, SUMMARY), route).toBe(COPY[lang].partial);
        expect(await page.locator(ERROR).isVisible()).toBe(false);
        const checks = await rows(page);
        expect(checks.map((check) => [check.mark, check.label]), route).toEqual(COPY[lang].rows);
        expect(checks.map((check) => check.reason), route).toEqual([
          VERDICT.observable_result.reason,
          VERDICT.acceptance_condition.reason,
          VERDICT.single_outcome.reason,
        ]);

        // A second run replaces the first: no stacked summary, no extra rows.
        await runCheck(page, "CSV export drops rows with commas in the name");
        await page.locator(SUMMARY).filter({ hasText: COPY[lang].allPass }).waitFor({ state: "visible" });
        expect(await text(page, SUMMARY), route).toBe(COPY[lang].allPass);
        expect((await rows(page)).map((check) => check.mark), route).toEqual(["✓", "✓", "✓"]);
        expect(await page.locator(ROWS).count(), route).toBe(3);
        expect(posts, route).toHaveLength(2);
        expect(posts.map((post) => post.lang), route).toEqual([lang, lang]);
        expect(errors, route).toEqual([]);
      } finally {
        await page.close();
      }
    }
  }, 90_000);

  it("reads a pasted public GitHub Issue link and sends its title and body", async () => {
    for (const [route, lang] of [[EN_PAGE, "en"], [ZH_PAGE, "zh"]]) {
      const { page, errors } = await openPage(route);
      try {
        const posts = await stubCheck(page, () => ({ body: { checks: VERDICT } }));
        const reads = await stubGitHub(page, (handler) => handler.fulfill({
          status: 200,
          headers: GITHUB_HEADERS,
          body: JSON.stringify({ title: "Login is slow", body: "The login page feels slow sometimes. Please improve performance." }),
        }));
        await runCheck(page, ISSUE_URL);
        await page.locator(SUMMARY).waitFor({ state: "visible" });
        expect(await text(page, SUMMARY), route).toBe(COPY[lang].partial);
        expect(reads, route).toEqual(["https://api.github.com/repos/acme/app/issues/42"]);
        expect(posts, route).toHaveLength(1);
        // The page sends the title, a blank line and the body — the text a
        // reader of the Issue would paste.
        expect(posts[0].text, route).toBe(ISSUE);
        expect(posts[0].lang, route).toBe(lang);
        expect(errors, route).toEqual([]);
      } finally {
        await page.close();
      }
    }
  }, 90_000);

  it("tells the visitor why a GitHub read failed, and never sends the check", async () => {
    const cases = [
      ["missing", 404, {}],
      ["missing", 410, {}],
      ["rate", 403, { "x-ratelimit-remaining": "0" }],
      ["rate", 429, { "x-ratelimit-remaining": "0" }],
      // A 403 that is not the hourly read budget is still "could not reach".
      ["unreachable", 403, { "x-ratelimit-remaining": "42" }],
      ["unreachable", 500, {}],
    ];
    for (const [route, lang] of [[EN_PAGE, "en"], [ZH_PAGE, "zh"]]) {
      const { page, errors } = await openPage(route);
      try {
        const posts = await stubCheck(page, () => ({ body: { checks: VERDICT } }));
        let answer = cases[0];
        const reads = await stubGitHub(page, (handler) => answer[2] === "network"
          ? handler.abort("failed")
          : handler.fulfill({
            status: answer[1],
            headers: { ...GITHUB_HEADERS, ...answer[2] },
            body: JSON.stringify({ message: "Not Found" }),
          }));
        for (const [message, status, extra] of [...cases, ["unreachable", null, "network"]]) {
          answer = [message, status, extra];
          await runCheck(page, ISSUE_URL);
          await page.locator(ERROR).waitFor({ state: "visible" });
          expect(await text(page, ERROR), `${route} ${status} ${JSON.stringify(extra)}`).toBe(COPY[lang][message]);
          expect(await page.locator(SUMMARY).isVisible(), route).toBe(false);
          expect(await page.locator(RESULTS).isVisible(), route).toBe(false);
          // The button is usable again after a failed read.
          expect(await page.locator(SUBMIT).isEnabled(), route).toBe(true);
        }
        expect(posts, `${route}: no check request`).toEqual([]);
        expect(reads, route).toHaveLength(cases.length + 1);
        // A failed read leaves its own "Failed to load resource" line only.
        expect(errors.filter((entry) => !/net::ERR_FAILED|Failed to load resource/.test(entry)), route).toEqual([]);
      } finally {
        await page.close();
      }
    }
  }, 180_000);

  it("refuses a link that is not a GitHub Issue, and an empty box, without any request", async () => {
    for (const [route, lang] of [[EN_PAGE, "en"], [ZH_PAGE, "zh"]]) {
      const { page, errors } = await openPage(route);
      try {
        const posts = await stubCheck(page, () => ({ body: { checks: VERDICT } }));
        const reads = await stubGitHub(page, (handler) => handler.abort("failed"));
        await runCheck(page, "https://example.com/x");
        await page.locator(ERROR).waitFor({ state: "visible" });
        expect(await text(page, ERROR), route).toBe(COPY[lang].linkOnly);
        expect(reads, `${route}: no GitHub read`).toEqual([]);

        await page.fill(FIELD, "   \n  ");
        await page.click(SUBMIT);
        expect(await text(page, ERROR), route).toBe(COPY[lang].empty);
        expect(posts, route).toEqual([]);
        expect(await page.locator(SUMMARY).isVisible(), route).toBe(false);
        expect(errors, route).toEqual([]);
      } finally {
        await page.close();
      }
    }
  }, 90_000);

  it("shows the check failure and the too-long answer without a verdict", async () => {
    for (const [route, lang] of [[EN_PAGE, "en"], [ZH_PAGE, "zh"]]) {
      const { page, errors } = await openPage(route);
      try {
        let status = 502;
        await stubCheck(page, () => ({ status, body: { error: status === 400 ? "too_long" : "check_failed" } }));
        for (const [code, message] of [[502, "failed"], [400, "tooLong"]]) {
          status = code;
          await runCheck(page, ISSUE);
          await page.locator(ERROR).waitFor({ state: "visible" });
          expect(await text(page, ERROR), `${route} ${code}`).toBe(COPY[lang][message]);
          expect(await page.locator(SUMMARY).isVisible(), route).toBe(false);
          expect(await page.locator(RESULTS).isVisible(), route).toBe(false);
          expect(await text(page, CARD), route).not.toContain("✓");
          expect(await page.locator(SUBMIT).isEnabled(), route).toBe(true);
        }
        expect(errors, route).toEqual([]);
      } finally {
        await page.close();
      }
    }
  }, 90_000);

  it("says Checking… and disables the button while the check runs", async () => {
    for (const [route, lang] of [[EN_PAGE, "en"], [ZH_PAGE, "zh"]]) {
      const { page, errors } = await openPage(route);
      try {
        let release;
        const held = new Promise((resolve) => { release = resolve; });
        await page.route("**/aiready/check", async (handler) => {
          await held;
          await handler.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ checks: VERDICT }) });
        });
        await page.fill(FIELD, ISSUE);
        await page.click(SUBMIT);
        await page.waitForFunction((selector) => document.querySelector(selector).disabled, SUBMIT, { timeout: 10_000 });
        expect(await text(page, SUBMIT), route).toBe(COPY[lang].checking);
        release();
        await page.locator(SUMMARY).waitFor({ state: "visible" });
        expect(await page.locator(SUBMIT).isEnabled(), route).toBe(true);
        expect(errors, route).toEqual([]);
      } finally {
        await page.close();
      }
    }
  }, 90_000);

  it("carries one solid CTA, without an underline, and the factor explanation", async () => {
    for (const [route, lang] of [[EN_PAGE, "en"], [ZH_PAGE, "zh"]]) {
      for (const width of [1440, 390]) {
        const { page, errors } = await openPage(route, width);
        try {
          expect(await page.locator(".button-signal").count(), `${route} ${width}`).toBe(1);
          const fit = await page.evaluate(() => {
            const link = document.querySelector(".button-signal");
            const card = document.querySelector("[data-aiready-check]").getBoundingClientRect();
            const article = document.querySelector(".post-body").getBoundingClientRect();
            return {
              href: link.getAttribute("href"),
              decoration: getComputedStyle(link).textDecorationLine,
              label: link.textContent.trim(),
              scrollWidth: document.documentElement.scrollWidth,
              clientWidth: document.documentElement.clientWidth,
              cardLeft: card.left,
              cardRight: card.right,
              articleLeft: article.left,
              articleRight: article.right,
              copy: document.querySelector(".post-body").textContent,
            };
          });
          expect(fit.href, route).toBe(lang === "zh" ? "/zh/cloud/login" : "/cloud/login");
          expect(fit.decoration, `${route} ${width}: the solid CTA is not prose`).toBe("none");
          expect(fit.label, route).toBe(COPY[lang].cta);
          expect(fit.copy, route).toContain(COPY[lang].factors);
          expect(fit.scrollWidth, `${route} ${width}: page widened`).toBeLessThanOrEqual(fit.clientWidth + 1);
          expect(fit.cardLeft, `${route} ${width}: card starts at the article edge`).toBeGreaterThanOrEqual(fit.articleLeft - 1);
          expect(fit.cardRight, `${route} ${width}: card ends at the article edge`).toBeLessThanOrEqual(fit.articleRight + 1);
          expect(errors, route).toEqual([]);
        } finally {
          await page.close();
        }
      }
    }
  }, 120_000);
});
