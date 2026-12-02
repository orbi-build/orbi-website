import { chromium, request } from "@playwright/test";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { pathToFileURL } from "node:url";
import { placeholderSvg } from "./browser-network.mjs";
import { allInPerDelivery, foundingDiscountNote, paidPriceReplacements } from "../src/pricing-tokens.js";

const port = 4173;
const baseURL = `http://127.0.0.1:${port}`;
const targetURL = process.env.BASE_URL || baseURL;
const artifacts = ".orbi";

// The footer badge images are third-party embeds the site does not own. The
// vitest browser suites answer them with placeholders through
// tests/browser-network.mjs (Issue #871); this standalone suite used to leave
// them to the real hosts, so a badge host could decide it. On 2026-10-19 the
// Tooluck badge (Issue #1027) failed from the CI runner and reddened /cloud/
// even though the page was correct.
//
// Issue #1160 review, 2026-11-03: answering only the hosts named in
// BADGE_PLACEHOLDER_SIZES was not enough. The same failure came back on
// /privacy/ because the table lists the hosts whose source size the footer
// tests assert, not every host the footer embeds: nicklaunches.com — in the
// footer since before this Issue, absent from the table — stopped answering
// from the runner, the opened image request stayed in flight, and the
// `networkidle` navigation timed out twice in a row. So answer EVERY
// third-party image here, at the tabled size when one is known and with the
// 1x1 fallback otherwise (the same rule guardBrowserRequests applies to the
// vitest suites). No badge host can redden this suite, whatever the footer
// embeds next.
//
// Issue #1317: the same rule now covers the third-party SCRIPTS. The footer
// ships earlylaunch.co's widget and /support/ and /cloud/ ship chat.sh's; leaving
// them to the real network let a vendor decide the gate, and on 2026-11-13
// chat.sh's ERR_CONNECTION_RESET reddened CI and the beta deploy four times
// (`/support/: console errors=["Failed to load resource: net::ERR_CONNECTION_RESET"]
// failed requests=["https://chat.sh/widget.js"]`). They are answered with an
// empty 200 here, exactly as guardBrowserRequests answers them for the vitest
// suites, so a third-party script can neither fail the page nor follow up with
// requests of its own. Our own origin is otherwise never touched: /stats,
// /demo.js and the rest still reach the server under test — except /api/ph, the
// one path the page asks our own origin for and no website build can answer
// (Issue #1330, see below).
async function newSmokePage(target, options) {
  const page = await target.newPage(options);
  // "Our own resource" is decided against the page's own origin, not against
  // targetURL: the vitest suite reuses this helper for a stub server and sets
  // process.env.BASE_URL to "/", so targetURL is not a parseable URL there.
  const isOwnResource = (request) => {
    const self = page.url();
    if (self === "about:blank") return false;
    return new URL(request.url()).origin === new URL(self).origin;
  };
  await page.route(
    (url) => url.protocol === "http:" || url.protocol === "https:",
    (route) => {
      const request = route.request();
      const type = request.resourceType();
      // Issue #1330: PostHog's snippet loads its SDK from /api/ph/static/array.js,
      // Cloud's forwarder (scripts/build-pages.mjs). Cloud owns /api/*, so the
      // static server under test answers 404 — expected, and harmless to the
      // page, but Chromium logs it as a console error and the console gate below
      // would read that as a page defect. Answer it with an empty script, like
      // the third-party scripts above.
      if (new URL(request.url()).pathname.startsWith("/api/ph/")) {
        return route.fulfill({ status: 200, contentType: "text/javascript; charset=utf-8", body: "" });
      }
      if (isOwnResource(request) || (type !== "image" && type !== "script")) return route.fallback();
      if (type === "image") {
        return route.fulfill({
          status: 200,
          contentType: "image/svg+xml",
          body: placeholderSvg(request.url()),
        });
      }
      return route.fulfill({ status: 200, contentType: "text/javascript; charset=utf-8", body: "" });
    },
  );
  return page;
}

// The homepage's one-line install command. aiready.sh is the canonical
// public entry (Issue #186): a visitor on any environment is told to fetch
// the same production script, never a preview host. The underlying asset
// remains public/install.sh; this line is the user-facing command.
const installCommand = "curl -fsSL https://aiready.sh | sh";

// The comparison deep dives the footer and the /compare/ grid must both list.
// Issue #1212: the anchors' wording is copy; the destinations are the contract.
const deepDives = [
  "/compare/orca/",
  "/compare/openclaw/",
  "/compare/github-copilot-coding-agent/",
  "/compare/managed-agents/",
  "/compare/claude-code/",
  "/compare/openhands/",
  "/compare/hermes-agent/",
  "/compare/keelen/",
  "/compare/codex/",
  "/compare/devin/",
  "/compare/jules/",
  "/compare/cursor/",
];

// Issue #102: the shipped files carry the monthly price as a token and the
// site Worker resolves it while serving (src/worker.js). Issue #138 added the
// included-token quota to the same seam. This local server is the stand-in
// for that Worker, so it applies the same substitutions from the same single
// source before a page reaches the browser.
const pricing = JSON.parse(await readFile(new URL("../src/pricing.json", import.meta.url), "utf8"));
// Issue #1237: the pages write the price the visitor pays first (the founding
// 50% while places remain), so this stand-in resolves it the way the Worker
// does instead of restating the numbers.
const paid = paidPriceReplacements(pricing);
// Issue #827: the local stand-in renders the same shape the Worker does —
// the newest 18 faces plus one "+K" chip for the teams past the cap — so the
// browser assertions exercise the layout that has to hold on a phone.
const localFoundingLogins = Array.from({ length: 18 }, (_, index) => `founder-${index + 1}`);
// Issue #892: the Worker names each contributor in the page's language, so
// the stand-in renders the same alt for the same path.
function localFoundingAvatarMarkup(zh) {
  return localFoundingLogins
    .map((login) => `<img class="orbi-avatar-wall-list-img" alt="${zh ? "GitHub 贡献者" : "GitHub contributor"} ${login}" title="${login}" src="https://avatars.githubusercontent.com/${login}?s=80" loading="lazy" decoding="async">`)
    .join("")
    + '<span class="avatar-wall-more" title="1250 teams">+1232</span>';
}

export function countServerRenderedAvatars(html) {
  return html.match(/<img\b[^>]*class=["'][^"']*\borbi-avatar-wall-list-img\b[^"']*["'][^>]*>/g)?.length ?? 0;
}

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

async function serveFile(pathname) {
  const relative = normalize(decodeURIComponent(pathname)).replace(/^(\/|\\)+/, "");
  if (relative.split("/").includes("..")) return null;
  const base = join("public", relative);
  const direct = await readFile(base).catch(() => null);
  if (direct !== null) return { path: base, body: direct };
  if (!extname(base)) {
    const index = await readFile(join(base, "index.html")).catch(() => null);
    if (index !== null) return { path: join(base, "index.html"), body: index };
  }
  return null;
}

function startServer() {
  const server = createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, "http://127.0.0.1");
      // The site Worker answers the engagement beacon with 204 (src/worker.js
      // engagementResponse); the stand-in does the same.
      if (pathname === "/cloud/e" && request.method === "POST") {
        request.resume();
        response.writeHead(204);
        response.end();
        return;
      }
      // Issue #541: the site Worker answers /subscribe with JSON only —
      // the no-JS 303 fallback is gone. This JSON stand-in is what the
      // browser smoke's JS submission flow talks to in local mode.
      if (pathname === "/subscribe" && request.method === "POST") {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const body = Buffer.concat(chunks).toString("utf8");
        const invalid = body.includes("invalid@example.com");
        response.writeHead(invalid ? 400 : 200, { "content-type": "application/json; charset=utf-8" });
        response.end(JSON.stringify(invalid ? { error: "invalid_email" } : { ok: true }));
        return;
      }
      const file = await serveFile(pathname);
      if (!file) {
        response.writeHead(404);
        response.end();
        return;
      }
      const type = CONTENT_TYPES[extname(file.path).toLowerCase()] ?? "application/octet-stream";
      const body = type.startsWith("text/html")
        ? Buffer.from(
            Object.entries(paid)
              .reduce((html, [token, value]) => html.replaceAll(token, value), file.body.toString("utf8"))
              .replaceAll(pricing.monthlyUsdToken, String(pricing.cloudMonthlyUsd))
              .replaceAll(pricing.soloMonthlyUsdToken, String(pricing.soloMonthlyUsd))
              .replaceAll(pricing.soloAnnualUsdToken, String(pricing.soloAnnualUsd))
              .replaceAll(pricing.proAnnualUsdToken, String(pricing.proAnnualUsd))
              .replaceAll(pricing.soloAnnualMonthlyUsdToken, String(pricing.soloAnnualMonthlyUsd))
              .replaceAll(pricing.proAnnualMonthlyUsdToken, String(pricing.proAnnualMonthlyUsd))
              .replaceAll(pricing.soloAnnualSavingsPercentToken, String(pricing.soloAnnualSavingsPercent))
              .replaceAll(pricing.proAnnualSavingsPercentToken, String(pricing.proAnnualSavingsPercent))
              .replaceAll(pricing.annualSavingsPercentToken, String(pricing.annualSavingsPercent))
              .replaceAll(pricing.soloIncludedTokensToken, String(pricing.soloIncludedTokensLabel))
              .replaceAll(pricing.soloRepositoriesToken, String(pricing.soloRepositories))
              .replaceAll(pricing.proRepositoriesToken, String(pricing.proRepositories))
              .replaceAll(pricing.foundingPartnerLimitToken, String(pricing.foundingPartnerLimit))
              .replaceAll(pricing.foundingPartnerRemainingToken, String(pricing.foundingPartnerRemaining))
              .replaceAll(pricing.foundingPromoCodeToken, pricing.foundingPromoCode)
              // Issue #583: the USDT wallet address, filled the way the Worker
              // fills it so the browser sees the real string.
              .replaceAll(pricing.usdtTrc20AddressToken, pricing.usdtTrc20Address)
              // Issue #1298: the sentence beside the founding price is copy the
              // Worker resolves in the page's language, so the stand-in does too.
              .replaceAll(
                pricing.foundingDiscountNoteToken,
                foundingDiscountNote(pricing, { zh: pathname.startsWith("/zh") }),
              )
              .replaceAll(pricing.includedTokensToken, String(pricing.includedTokensLabel))
              // Issue #1216: the free-trial sentence is one shared token;
              // its nested day count is filled by the freeTrialDaysToken rule below.
              .replaceAll(pricing.freeTrialCopyToken, pathname.startsWith("/zh") ? pricing.freeTrialCopyZh : pricing.freeTrialCopy)
              .replaceAll(pricing.freeTrialDaysToken, String(pricing.freeTrialDays))
              .replaceAll(
                pricing.measuredSmallRepositoryDeliveryRangeToken,
                String(pricing.measuredSmallRepositoryDeliveryRange),
              )
              .replaceAll(
                pricing.measuredSoloRepositoryDeliveryRangeToken,
                String(pricing.measuredSoloRepositoryDeliveryRange),
              )
              // Issue #1552: the all-in column, divided from that same range.
              .replaceAll(
                pricing.allInSoloPerDeliveryToken,
                allInPerDelivery(pricing.soloMonthlyUsd, pricing.measuredSoloRepositoryDeliveryRange),
              )
              .replaceAll(
                pricing.allInProPerDeliveryToken,
                allInPerDelivery(pricing.cloudMonthlyUsd, pricing.measuredSmallRepositoryDeliveryRange),
              )
              .replaceAll(
                pricing.measuredLargeCodebaseDeliveriesToken,
                String(pricing.measuredLargeCodebaseDeliveries),
              )
              .replaceAll(
                pricing.measuredSoloLargeCodebaseDeliveriesToken,
                String(pricing.measuredSoloLargeCodebaseDeliveries),
              )
              .replaceAll("__FOUNDING_AVATARS_HIDDEN__", localFoundingLogins.length ? "" : "hidden")
              .replaceAll("__FOUNDING_AVATARS__", localFoundingAvatarMarkup(pathname.startsWith("/zh"))),
          )
        : file.body;
      response.writeHead(200, { "content-type": type });
      response.end(body);
    } catch {
      response.writeHead(500);
      response.end();
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

async function stopServer(server) {
  if (!server || !server.listening) return;
  server.closeAllConnections();
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

async function assertFooterDeepDives(page, label) {
  const links = await page.locator(".site-footer .footer-compare a").evaluateAll((nodes) =>
    nodes.map((a) => [a.textContent.trim(), a.getAttribute("href")])
  );
  for (const href of deepDives) {
    const match = links.find(([, linkHref]) => linkHref === href);
    if (!match) throw new Error(`${label}: footer is missing deep dive ${href}`);
    if (!match[0]) throw new Error(`${label}: ${href} has no anchor text`);
  }
}

// Issue #74: the Cloud login contract differs per environment and is declared
// by the deploy workflow via CLOUD_LOGIN_EXPECT — never guessed here.
// Issue #76: the website's own login handoff is /cloud/login (never /api/ or
// any other prefix the Cloud control plane owns on the shared beta hostname).
// Issue #570: the handoff 302s to CLOUD_LOGIN_URL — Cloud's sign-in entry
// /api/login (measured live 2026-09-26 against beta.orbi.build) — whose own
// 302 opens GitHub's OAuth authorize page. A visitor who authorized Orbi
// before returns from there at once; one who comes back without an App
// installation is sent on to the installation page by Cloud itself. #528's
// one-step /api/start stranded a user who had installed the App but was not
// signed in to Orbi on the installation page, unable to reach the console.
export function resolveCloudLoginExpect(raw) {
  if (raw === undefined) return "fail-closed-404";
  if (raw !== "github-app-302" && raw !== "fail-closed-503" && raw !== "fail-closed-404") {
    throw new Error(
      `CLOUD_LOGIN_EXPECT must be github-app-302, fail-closed-503, or fail-closed-404, got ${JSON.stringify(raw)}`
    );
  }
  return raw;
}

// Every page ships the engagement beacon (POST /cloud/e), which the site
// Worker answers with 204. A stand-in that 404s it turns a page-leave beacon
// into a console error whenever it lands before a check ends (flaky CI).
export async function assertEngagementEndpoint(targetURL) {
  const response = await fetch(`${targetURL}/cloud/e`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind: "engaged", path: "/" }),
  });
  if (response.status !== 204) {
    throw new Error(`POST /cloud/e answered ${response.status}, expected 204 like the site Worker`);
  }
}

async function assertSubscriptionFlow(browser, path, expectedSuccess, expectedInvalid) {
  const page = await newSmokePage(browser);
  try {
    await page.goto(`${targetURL}${path}`, { waitUntil: "load" });
    const email = page.locator("[data-subscribe-form] input[type=email]");
    const submit = page.locator("[data-subscribe-form] button[type=submit]");
    const status = page.locator("[data-subscribe-status]");
    const waitForStatus = (expected) => page.waitForFunction(
      ([selector, text]) => document.querySelector(selector)?.textContent?.trim() === text,
      ["[data-subscribe-status]", expected],
    );

    await email.fill("invalid@example.com");
    await submit.click();
    await waitForStatus(expectedInvalid);
    await email.fill("smoke@example.com");
    await submit.click();
    await waitForStatus(expectedSuccess);
    const text = (await status.textContent())?.trim();
    if (text !== expectedSuccess) {
      throw new Error(`${path} subscription displayed ${JSON.stringify(text)}, expected ${JSON.stringify(expectedSuccess)}`);
    }
  } finally {
    await page.close();
  }
}

export async function assertCloudLoginRedirect(targetURL) {
  if (!process.env.BASE_URL) return;
  const expectation = resolveCloudLoginExpect(process.env.CLOUD_LOGIN_EXPECT);
  const context = await request.newContext();
  try {
    // Issue #134: users and clients append the site's natural trailing slash,
    // so the environment's declared contract must hold on both spellings of
    // the handoff — neither form may fall through to the static-asset 404.
    for (const path of ["/cloud/login", "/cloud/login/"]) {
      const response = await context.get(`${targetURL}${path}`, { maxRedirects: 0 });
      const headers = response.headers();
      if (expectation === "github-app-302") {
        // Issue #570: the website's handoff must 302 to /api/login on the
        // same host — the hop carries the ref attribution as the request's
        // cookie, so the handoff must never overwrite it — and /api/login
        // must answer with GitHub's OAuth authorize redirect carrying
        // client_id and redirect_uri. One manual hop each: the responses
        // themselves are the contract, not where a browser would finally land.
        if (response.status() !== 302) {
          throw new Error(`Cloud login ${path} expected 302, got ${response.status()}`);
        }
        const handoff = new URL(headers.location || "", targetURL);
        if (handoff.origin !== new URL(targetURL).origin || handoff.pathname !== "/api/login") {
          throw new Error(`Cloud login ${path} expected a 302 to /api/login, got ${headers.location}`);
        }
        const refOverwritten = response
          .headersArray()
          .some(({ name, value }) => name.toLowerCase() === "set-cookie" && value.startsWith("ref="));
        if (refOverwritten) {
          throw new Error(`Cloud login ${path} overwrote the campaign ref cookie`);
        }
        const cloud = await context.get(handoff.toString(), { maxRedirects: 0 });
        const cloudLocation = cloud.headers().location || "";
        let authorize = null;
        if (cloud.status() === 302) {
          try {
            authorize = new URL(cloudLocation);
          } catch {
            authorize = null;
          }
        }
        if (!authorize
            || authorize.origin !== "https://github.com"
            || authorize.pathname !== "/login/oauth/authorize"
            || !authorize.searchParams.get("client_id")
            || !authorize.searchParams.get("redirect_uri")) {
          throw new Error(
            `Cloud login ${path} did not redirect to GitHub's OAuth authorize: ${cloud.status()} ${cloudLocation}`
          );
        }
      } else if (expectation === "fail-closed-503") {
        // production (Issue #77): no CLOUD_LOGIN_URL, so the site Worker
        // fail-closes the login route with its stamped 503.
        if (response.status() !== 503) {
          throw new Error(`Cloud login ${path} expected the fail-closed 503, got ${response.status()}`);
        }
        const stamped =
          headers["x-content-type-options"] === "nosniff" &&
          headers["x-frame-options"] === "DENY" &&
          headers["referrer-policy"] === "strict-origin-when-cross-origin";
        if (!stamped) {
          throw new Error(
            `Cloud login ${path} 503 carries not the site Worker's security-header stamp, so it is not the site's fail-closed answer: ${JSON.stringify(headers)}`
          );
        }
      } else {
        // fail-closed-404: the strict default for an environment that declared
        // no contract. The site Worker's own 404 carries its security-header
        // stamp, which the Cloud control plane's responses do not.
        if (response.status() !== 404) {
          throw new Error(`Cloud login ${path} expected fail-closed 404, got ${response.status()}`);
        }
        const stamped =
          headers["x-content-type-options"] === "nosniff" &&
          headers["x-frame-options"] === "DENY" &&
          headers["referrer-policy"] === "strict-origin-when-cross-origin";
        if (!stamped) {
          throw new Error(
            `Cloud login ${path} 404 carries not the site Worker's security-header stamp, so it is not the site's fail-closed answer: ${JSON.stringify(headers)}`
          );
        }
      }
    }
  } finally {
    await context.dispose();
  }
}

// Issue #107: a Cloud CTA's contract is where its click lands — the endpoint
// CLOUD_LOGIN_EXPECT declares (Issue #74) — never the href literal. The
// shipped href="/cloud/login" is rewritten to https://docs.orbi.build by the
// site Worker where CLOUD_LOGIN_URL is unset (Issue #179), so deriving the
// expected href from CLOUD_LOGIN_EXPECT copied that rewrite into the test and
// broke on implementation changes while the site was fine. What each
// expectation declares is the landing:
//   github-app-302   → GitHub's sign-in authorization (beta, Issue #570; the
//                      handoff chain is pinned by assertCloudLoginRedirect)
//   fail-closed-503  → the self-host docs (Issue #179's unconfigured shape)
//   fail-closed-404  → the /cloud/login handoff route itself (local static
//                      serving: no worker completes the chain, the click
//                      must still reach the handoff)
// The landing must also answer with the status its contract promises: the
// GitHub pages render (<400), and the fail-closed handoff answers 404 — a
// static server locally, the site Worker's stamped 404 where one is
// deployed (assertCloudLoginRedirect checks the stamp).
export function expectedCtaLanding(expectation) {
  if (expectation === "github-app-302") {
    return {
      describe: "GitHub's sign-in authorization",
      statusOk: (status) => status < 400,
      matches: (url) =>
        url.hostname === "github.com" &&
        (url.pathname === "/login/oauth/authorize" ||
          // A visitor not signed in to GitHub is bounced once more by GitHub
          // to its sign-in page, which preserves the authorization request in
          // return_to (Issue #570). A bare /login without it is not the flow.
          (url.pathname === "/login"
            && /^\/login\/oauth\/authorize/.test(url.searchParams.get("return_to") || ""))),
    };
  }
  if (expectation === "fail-closed-503") {
    return {
      describe: "the self-host docs",
      statusOk: (status) => status < 400,
      matches: (url) => url.hostname === "docs.orbi.build",
    };
  }
  return {
    describe: "the /cloud/login handoff",
    statusOk: (status) => status === 404,
    matches: (url) => url.pathname === "/cloud/login" || url.pathname === "/zh/cloud/login",
  };
}

// Follow every listed Cloud CTA to the endpoint CLOUD_LOGIN_EXPECT declares.
// Issue #110: the CTA is never clicked. A click on beta navigates across
// documents into GitHub's OAuth flow, and locators that survive that
// navigation die with "Execution context was destroyed" — a failure the
// local static serving (whose /cloud/login is a plain 404, no navigation)
// cannot reproduce. Instead each href is read from the served DOM — the page
// itself never navigates, so no locator crosses one — and followed with the
// context's API request through the redirect chain, arriving at the same
// landing a click reaches, with that landing's real status: GitHub serves a
// 404 at the very authorize URL when the client_id is wrong, and the
// fail-closed routes answer their status codes — the URL alone cannot see
// that. Runs in its own context (desktop width, where the nav is not
// collapsed) so nothing external touches the homepage assertions'
// console/request gates. The smoke never signs in: it stops at the landing
// the contract declares.
async function assertCtaLandsAtEndpoint(browser, path, ctas) {
  const landing = expectedCtaLanding(resolveCloudLoginExpect(process.env.CLOUD_LOGIN_EXPECT));
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await newSmokePage(context);
    await page.goto(`${targetURL}${path}`, { waitUntil: "load" });
    const targets = [];
    for (const [label, selector] of ctas) {
      const links = page.locator(selector);
      const count = await links.count();
      if (count < 1) throw new Error(`${path}: no ${label} CTA on the page`);
      for (let i = 0; i < count; i += 1) {
        const cta = links.nth(i);
        await cta.scrollIntoViewIfNeeded();
        if (!(await cta.isVisible())) throw new Error(`${path}: ${label} CTA is not visible`);
        const href = await cta.getAttribute("href");
        if (!href) throw new Error(`${path}: the ${label} CTA carries no href`);
        targets.push([label, new URL(href, `${targetURL}${path}`).toString()]);
      }
    }
    await page.close();
    for (const [label, href] of targets) {
      const response = await context.request.get(href);
      if (!landing.matches(new URL(response.url()))) {
        throw new Error(`${path}: ${label} CTA landed at ${response.url()}, expected ${landing.describe}`);
      }
      if (!landing.statusOk(response.status())) {
        throw new Error(`${path}: ${label} CTA landing answered ${response.status()} at ${response.url()}`);
      }
    }
  } finally {
    await context.close();
  }
}

// Issues #273/#322: exercise the campaign user's actual two-step browser
// journey. On beta the first request asks the real Worker to plant the ref
// cookie; the local static fixture cannot do that, so it starts from the same
// documented precondition. The homepage CTA must first introduce Cloud, then
// the login request must be query-free, carry the campaign cookie, and must not
// receive a replacement ref cookie from the handoff.
async function assertCampaignRefSurvivesHeroClick(browser) {
  const expectation = resolveCloudLoginExpect(process.env.CLOUD_LOGIN_EXPECT);
  if (process.env.BASE_URL && expectation !== "github-app-302") return;

  const token = "x-2609201530";
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  try {
    const page = await newSmokePage(context);
    const consoleErrors = [];
    const failedRequests = [];
    const isTelemetry = (url) => url.includes("cloudflareinsights.com");
    await page.route("**cloudflareinsights.com/**", (route) => route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } }));
    if (!process.env.BASE_URL) {
      await page.route("**/stats", (route) => route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(localStatsFixture),
      }));
      await page.route("**/cloud/login", (route) => route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<!doctype html><title>Cloud login handoff</title>",
      }));
    }
    page.on("console", (message) => {
      if (message.type() === "error" && !isTelemetry(message.location().url) && !isTelemetry(message.text())) {
        consoleErrors.push(message.text());
      }
    });
    page.on("requestfailed", (request) => {
      const abortedMedia = request.failure()?.errorText === "net::ERR_ABORTED"
        && request.url().includes("/video/delivery-loop");
      if (!isTelemetry(request.url()) && !abortedMedia) {
        failedRequests.push(`${request.method()} ${request.url()}`);
      }
    });

    await page.goto(`${targetURL}/?ref=${token}`, { waitUntil: "load" });
    if (!process.env.BASE_URL) {
      await context.addCookies([{ name: "ref", value: token, url: targetURL }]);
    }
    const landedRef = (await context.cookies(targetURL)).find((cookie) => cookie.name === "ref");
    if (landedRef?.value !== token) {
      throw new Error(`campaign landing cookie is ${JSON.stringify(landedRef?.value)}, expected ${token}`);
    }
    await page.screenshot({ path: `${artifacts}/campaign-ref-hero.png`, fullPage: false });

    const handoffResponse = page.waitForResponse((response) => {
      const url = new URL(response.url());
      const target = new URL(targetURL);
      return url.origin === target.origin && url.pathname === "/cloud/login";
    });
    await page.locator('[data-cta="cloud-start"]').click(
      process.env.BASE_URL ? { noWaitAfter: true } : {},
    );
    const response = await handoffResponse;
    const requestURL = new URL(response.request().url());
    if (requestURL.search !== "") {
      throw new Error(`hero CTA sent query-bearing handoff ${requestURL}`);
    }
    const requestCookie = (await response.request().allHeaders()).cookie || "";
    if (!requestCookie.split(/;\s*/).includes(`ref=${token}`)) {
      throw new Error(`hero CTA handoff lost campaign cookie: ${JSON.stringify(requestCookie)}`);
    }
    const setCookies = (await response.headersArray())
      .filter(({ name }) => name.toLowerCase() === "set-cookie")
      .map(({ value }) => value);
    if (setCookies.some((value) => value.startsWith("ref="))) {
      throw new Error(`hero CTA handoff overwrote campaign ref: ${JSON.stringify(setCookies)}`);
    }
    const finalRef = (await context.cookies(targetURL)).find((cookie) => cookie.name === "ref");
    if (finalRef?.value !== token) {
      throw new Error(`campaign cookie after hero click is ${JSON.stringify(finalRef?.value)}, expected ${token}`);
    }
    if (consoleErrors.length || failedRequests.length) {
      throw new Error(`campaign handoff console errors=${JSON.stringify(consoleErrors)} failed requests=${JSON.stringify(failedRequests)}`);
    }
  } finally {
    await context.close();
  }
}

// Issue #101: /stats answers one group per repository, and this fixture
// leaves orbi-cloud null on purpose — a repo that fails must degrade only its
// own group to the HTML floors while the other two still show live numbers.
// Locally the static server has no /stats at all, so without the fixture the
// page could only ever render the all-floors fallback.
export const localStatsFixture = {
  repos: {
    orbi: { started: "2025-01-01T00:00:00Z", issues_closed: 1, prs_merged: 1, releases: 1, stars: 2, star_history: [{ stars: 1 }, { stars: 2 }] },
    "orbi-website": { started: "2025-01-01T00:00:00Z", issues_closed: 1, prs_merged: 1, releases: 0, stars: 0, star_history: [], deploys: 1 },
    "orbi-cloud": null,
  },
};

// Issue #126: the stats wait holds the render against the exact payload the
// page received — the Worker's real /stats response where BASE_URL is set,
// the local fixture everywhere else — never against the fixture's specific
// numbers, so the same assertion stands in both environments. It mirrors
// demo.js's contract: a repo's days come from its started date, each count
// from its mapped field, and a repo that is null (or missing the field for a
// stat) degrades exactly its own element to the HTML data-floor; a /stats
// that never delivered a payload degrades every group. One repo's failure
// must never blur the values another group was served (Issue #101).
export function isDisposedRequestContextError(error) {
  return typeof error?.message === "string" && error.message.includes("Request context disposed");
}

export function statsMatchServedStats(served, root = document) {
  const statFields = { issues: "issues_closed", prs: "prs_merged", releases: "releases", deploys: "deploys" };
  const repos = (served && served.repos) || {};
  return Array.from(root.querySelectorAll("[data-repo-group]")).every((group) => {
    const repo = repos[group.getAttribute("data-repo-group")];
    return Array.from(group.querySelectorAll("[data-stat]")).every((element) => {
      let value;
      if (repo) {
        const field = element.getAttribute("data-stat");
        if (field === "days") {
          value = Math.max(0, Math.floor((Date.now() - Date.parse(repo.started)) / 86400000));
        } else {
          value = repo[statFields[field]];
        }
      }
      if (!Number.isFinite(value)) value = element.getAttribute("data-floor");
      return element.textContent.trim() === String(value);
    });
  });
}

async function assertHomepage(browser, path, comparisonPath, size, screenshot) {
  const page = await newSmokePage(browser, { viewport: size });
  const consoleErrors = [];
  const failedRequests = [];
  let statsRequested = false;
  const isTelemetry = (url) => url.includes("cloudflareinsights.com");
  await page.route("**cloudflareinsights.com/**", (route) => route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } }));
  await page.route("https://avatars.githubusercontent.com/**", (route) => route.fulfill({
    status: 200,
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#3ddc97"/></svg>',
  }));
  // Issue #101: /stats answers one group per repository, and the local
  // fixture leaves orbi-cloud null on purpose — a repo that fails must
  // degrade only its own group to the HTML floors while the other two still
  // show live numbers. Issue #126: where BASE_URL is set the route passes the
  // real Worker response through and records it; without BASE_URL the static
  // server has no /stats, so the same handler fulfills the request with the
  // fixture. Either way servedStats carries the exact payload the page
  // received, and the wait below asserts the render against that payload.
  let servedStats = null;
  let liveStatsFetched = false;
  await page.route("**/stats", async (route) => {
    if (process.env.BASE_URL && !liveStatsFetched) {
      let response;
      try {
        response = await route.fetch();
      } catch (error) {
        if (isDisposedRequestContextError(error)) return;
        throw error;
      }
      const body = await response.text();
      try {
        servedStats = JSON.parse(body);
      } catch {
        servedStats = null;
      }
      liveStatsFetched = true;
      await route.fulfill({
        status: response.status(),
        contentType: response.headers()["content-type"] || "application/json",
        body,
      });
      return;
    }
    if (!process.env.BASE_URL) servedStats = localStatsFixture;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(servedStats),
    });
  });
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/stats") statsRequested = true;
  });
  page.on("console", (message) => {
    if (message.type() === "error" && !isTelemetry(message.location().url) && !isTelemetry(message.text())) consoleErrors.push(`${message.location().url}: ${message.text()}`);
  });
  page.on("requestfailed", (request) => {
    // Issue #262: on the homepage the proof-loop video plays (asserted in
    // assertProofLoop), and Chromium's media element abandons its metadata
    // connection once the data connection opens — Playwright records that
    // churn as net::ERR_ABORTED while the page is still open. Probed
    // 2026-09-20: paused=false, currentTime advancing, only the old
    // request aborts. A no-op on pages without the video.
    const abortedMedia = request.failure()?.errorText === "net::ERR_ABORTED"
      && request.url().includes("/video/delivery-loop");
    if (!isTelemetry(request.url()) && !abortedMedia) failedRequests.push(`${request.method()} ${request.url()}`);
  });

  // The homepage has an autoplaying video, so networkidle depends on media
  // download timing and can stall the bounded CI suite. Wait only for the
  // functional /stats response; DOM load is the correct navigation gate.
  const statsResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/stats").catch(() => null);
  const navigationResponse = await page.goto(`${targetURL}${path}`, { waitUntil: "load" });
  let serverAvatarCount;
  if (process.env.BASE_URL) {
    if (!navigationResponse?.ok()) {
      throw new Error(`${path}: homepage HTML answered ${navigationResponse?.status() ?? "no response"}`);
    }
    serverAvatarCount = countServerRenderedAvatars(await navigationResponse.text());
    if (serverAvatarCount < 1) {
      throw new Error(`${path}: server-rendered homepage contains no avatars`);
    }
  }
  const hero = page.locator(".hero");
  // Issue #890: the hero lede is the Orbi definition sentence, so the
  // first-screen contract is now the hero copy itself — H1, definition, CTA
  // and CTA note must fit the viewport. The proof bar keeps its own
  // first-screen contract where the layout has room for it (desktop widths);
  // on a short phone it follows the taller hero copy below the fold.
  //
  // Issue #1373: below 481px the definition deliberately leaves the first
  // screen — the real-delivery receipt sits between it and the CTA note — and
  // .hero-copy has no box of its own there (display: contents), so the copy is
  // measured by its last element, the CTA note, which must still fit.
  if (size.width <= 480) {
    const noteBox = await page.locator(".hero-cta-note").boundingBox();
    if (!noteBox || noteBox.y < 0 || noteBox.y + noteBox.height > size.height) {
      throw new Error(`${path}: hero CTA note is outside the first ${size.width}x${size.height} viewport: ${JSON.stringify(noteBox)}`);
    }
  } else {
    const heroCopyBox = await page.locator(".hero-copy").boundingBox();
    if (!heroCopyBox || heroCopyBox.y < 0 || heroCopyBox.y + heroCopyBox.height > size.height) {
      throw new Error(`${path}: hero copy is outside the first ${size.width}x${size.height} viewport: ${JSON.stringify(heroCopyBox)}`);
    }
    // Acceptance #2 of Issue #1373: the wide hero stays the two-column layout
    // it was — copy on the left, the real-delivery receipt beside it.
    if (size.width >= 981) {
      const receiptBox = await page.locator(".hero figure.hero-receipt").boundingBox();
      if (!receiptBox || receiptBox.x < heroCopyBox.x + heroCopyBox.width - 1) {
        throw new Error(`${path}: hero receipt is not the right-hand column at ${size.width}px: copy ${JSON.stringify(heroCopyBox)}, receipt ${JSON.stringify(receiptBox)}`);
      }
    }
  }
  const heroProofBox = await page.locator(".hero-proof-bar").boundingBox();
  if (size.width >= 1000 && (!heroProofBox || heroProofBox.y < 0 || heroProofBox.y + heroProofBox.height > size.height)) {
    throw new Error(`${path}: hero proof bar is outside the first ${size.width}x${size.height} viewport: ${JSON.stringify(heroProofBox)}`);
  }
  const ctaNoteLayout = await hero.evaluate((heroElement) => {
    const button = heroElement.querySelector(".hero-cta").getBoundingClientRect();
    const note = heroElement.querySelector(".hero-cta-note").getBoundingClientRect();
    const separator = heroElement.querySelector(".hero-cta-note-separator");
    return {
      gap: note.top - button.bottom,
      leftOffset: note.left - button.left,
      separatorDisplay: getComputedStyle(separator).display,
    };
  });
  if (ctaNoteLayout.gap < 12 || ctaNoteLayout.gap > 14) {
    throw new Error(`${path}: hero CTA note gap is ${ctaNoteLayout.gap}px at ${size.width}px, expected 12–14px`);
  }
  if (Math.abs(ctaNoteLayout.leftOffset) > 1) {
    throw new Error(`${path}: hero CTA note is not left-aligned with its button at ${size.width}px: ${JSON.stringify(ctaNoteLayout)}`);
  }
  const separatorVisible = ctaNoteLayout.separatorDisplay !== "none";
  if (separatorVisible !== (size.width > 760)) {
    throw new Error(`${path}: hero CTA note separator visibility is wrong at ${size.width}px: ${JSON.stringify(ctaNoteLayout)}`);
  }
  // Issue #1212: the hero is checked for shape — one h1, one definition, one
  // Cloud CTA, one note and one self-host link — and for the numbers those
  // elements carry from pricing.json. The sentences are copy.
  const heroH1 = (await hero.locator("h1").textContent()).replace(/\s+/g, " ").trim();
  if (!heroH1) throw new Error(`${path}: hero h1 is empty`);
  const heroLayout = await hero.locator("h1").evaluate((h1) => {
    const style = getComputedStyle(h1);
    return {
      lines: Math.round(h1.getBoundingClientRect().height / parseFloat(style.lineHeight)),
      overflows: h1.scrollWidth > h1.clientWidth,
    };
  });
  // Issue #977: no forced <br>. The wide two-column layout fits the headline on
  // one line; the phone widths wrap naturally and take one or two lines —
  // whether the joined headline fits the phone copy column at 42px depends on
  // the installed CJK face, so the phone case is a bound.
  const maxLines = size.width >= 981 ? 1 : 2;
  if (heroLayout.lines > maxLines) {
    throw new Error(`${path}: hero h1 rendered ${heroLayout.lines} lines at ${size.width}px, expected at most ${maxLines}`);
  }
  if (heroLayout.overflows) {
    throw new Error(`${path}: hero h1 overflows horizontally at ${size.width}px`);
  }
  const lede = (await hero.locator(".hero-lede").textContent()).replace(/\s+/g, " ").trim();
  // Issue #1469: the floor only has to reject a label ("Orbi Cloud" is 10
  // characters); it was 40, sized to the old three-sentence Chinese lede. The
  // one-line lede is 29 code points and still a sentence.
  if ([...lede].length < 20) {
    throw new Error(`${path}: hero lede is ${JSON.stringify(lede)}, expected a definition sentence`);
  }
  // Issue #899: the button says where the click goes, and the one small line
  // under it reassures plus its self-host text link. Issue #1216 retired the
  // numeric trial from that line: the allowance is stated once, in the pricing
  // note, so a delivery count beside the hero button is the regression.
  const heroButtonText = (await hero.locator('[data-cta="cloud-start"]').textContent()).trim();
  if (!heroButtonText) throw new Error(`${path}: hero CTA has no label`);
  const heroNote = (await hero.locator(".hero-cta-note").textContent()).replace(/\s+/g, " ").trim();
  if (!heroNote) throw new Error(`${path}: hero CTA note is empty`);
  if (heroNote.includes(String(pricing.freeTrialDays))) {
    throw new Error(`${path}: hero CTA note is ${JSON.stringify(heroNote)}, expected no trial term beside the button`);
  }
  const heroGithub = hero.locator('[data-cta="hero-github"]');
  if (await heroGithub.count() !== 1
    || await heroGithub.getAttribute("href") !== "https://github.com/orbi-build/orbi") {
    throw new Error(`${path}: the hero note must carry exactly one hero-github text link to the repository`);
  }
  if (await hero.getByText(/only sees the repos you pick|只授权你选的仓库/).count()) {
    throw new Error(`${path}: the removed repo-authorisation reassurance is still on the first screen`);
  }
  // Issue #899: the label names Orbi Cloud; at the phone acceptance widths it
  // must still be a single line. A wrapped label doubles the text height and
  // pushes the note out of the first screen, so the line boxes are measured.
  if (size.width <= 420) {
    const labelLines = await hero.locator('[data-cta="cloud-start"]').evaluate((button) => {
      const range = document.createRange();
      range.selectNodeContents(button);
      return range.getClientRects().length;
    });
    if (labelLines !== 1) {
      throw new Error(`${path}: hero CTA label renders ${labelLines} lines at ${size.width}px, expected 1`);
    }
  }
  // Issue #1212: the title exists (its 60-character limit and its presence on
  // every page are gated in tests/pages.test.js); the wording is copy.
  if (!(await page.title()).trim()) throw new Error(`${path}: the page has no title`);
  // Issue #899: the hero's two links are the Cloud CTA and the note's self-host
  // text link, each with its own data-cta. Issue #1184 removed the
  // LaunchIgniter badge anchor, so the hero carries nothing else again.
  if (await hero.locator("a").count() !== 2
    || await hero.locator('[data-cta="cloud-start"]').count() !== 1
    || await hero.locator('[data-cta="hero-github"]').count() !== 1) {
    throw new Error(`${path}: hero must contain exactly the cloud-start and hero-github links`);
  }
  if (await hero.locator('[data-cta="film-play"]').count() !== 0) {
    throw new Error(`${path}: removed film control remains in the hero`);
  }
  // Issue #1212: the How-it-works section keeps its three shared attributes as
  // filled items; their sentences are copy.
  const attributes = page.locator("#system .trust-line li");
  const attributeCount = await attributes.count();
  if (attributeCount !== 3) {
    throw new Error(`${path}: the How-it-works section lists ${attributeCount} attributes, expected three`);
  }
  for (let index = 0; index < attributeCount; index += 1) {
    const text = (await attributes.nth(index).textContent()).trim();
    if (!text) throw new Error(`${path}: How-it-works attribute ${index + 1} is empty`);
  }
  const receivedStatsResponse = await statsResponse;
  if (!receivedStatsResponse || !statsRequested) {
    throw new Error(`${path}: /stats before scroll response=${Boolean(receivedStatsResponse)} request=${statsRequested}`);
  }
  // Issue #101: one repo's failure must not blur the other two. Issue #126:
  // the wait asserts that contract against whatever payload the page actually
  // received (the real Worker response on beta, the fixture locally), so the
  // same wait stands in both environments.
  await page.waitForFunction(statsMatchServedStats, servedStats).catch(async () => {
    // Timeout with no diff is undiagnosable: rethrow with what actually rendered.
    const dump = await page.evaluate(() => [...document.querySelectorAll("#orbi-stats [data-stat]")]
      .map((el) => `${el.getAttribute("data-repo")}/${el.getAttribute("data-stat")}=${el.textContent.trim()}(floor ${el.getAttribute("data-floor")})`)
      .join(" "));
    throw new Error(`${path}: stats render did not match the served /stats payload: ${dump}`);
  });
  const flagship = servedStats?.repos?.orbi;
  const heroProofValues = await page.locator(".hero-proof-bar [data-stat]").allTextContents();
  const expectedHeroProofValues = [flagship?.prs_merged, flagship?.releases].map(String);
  if (JSON.stringify(heroProofValues) !== JSON.stringify(expectedHeroProofValues)) {
    throw new Error(`${path}: hero proof rendered ${JSON.stringify(heroProofValues)}, expected live values ${JSON.stringify(expectedHeroProofValues)}`);
  }
  if (!flagship) throw new Error(`${path}: stats payload has no flagship repository`);
  if ((await page.locator("[data-runtime-proof]").count()) !== 0) {
    throw new Error(`${path}: removed runtime proof section remains`);
  }
  // Avatar identities are server-rendered into the HTML, deliberately not
  // carried by the public /stats payload. Exercise the complete browser path:
  // the aggregate endpoint stays identity-free and every rendered image
  // finishes loading once scrolled to. Local mode additionally
  // pins all 18 injected identities below.
  if (servedStats?.founding && Object.hasOwn(servedStats.founding, "github_logins")) {
    throw new Error(`${path}: /stats exposes founding GitHub logins`);
  }
  const wall = page.locator("[data-avatar-wall]");
  const browserAvatarCount = await wall.locator("img").count();
  if (process.env.BASE_URL && browserAvatarCount !== serverAvatarCount) {
    throw new Error(`${path}: browser rendered ${browserAvatarCount} avatars, server HTML rendered ${serverAvatarCount}`);
  }
  if (!process.env.BASE_URL && browserAvatarCount !== 18) {
    throw new Error(`${path}: expected 18 server-rendered avatars`);
  }
  const images = wall.locator("img");
  // Issue #892: every rendered face must be announced by login in the page's
  // own language, not left as an empty alt.
  const altPrefix = path.startsWith("/zh") ? "GitHub 贡献者 " : "GitHub contributor ";
  for (let index = 0; index < browserAvatarCount; index += 1) {
    const image = images.nth(index);
    await image.waitFor({ state: "visible" });
    const alt = await image.getAttribute("alt");
    const login = await image.getAttribute("title");
    if (!alt || !login || alt !== `${altPrefix}${login}`) {
      throw new Error(`${path}: avatar ${index + 1} alt ${JSON.stringify(alt)} does not name its contributor ${JSON.stringify(login)}`);
    }
    // Issue #586: the avatars are lazy, so visibility no longer implies a
    // started download. Scroll each one to the viewport, wait out its load
    // (the error event fails fast instead of hanging), then assert it.
    await image.scrollIntoViewIfNeeded();
    await image.evaluate(
      (element) =>
        element.complete
          ? undefined
          : new Promise((resolve, reject) => {
            element.addEventListener("load", resolve, { once: true });
            element.addEventListener("error", () => reject(new Error("image failed to load")), { once: true });
          }),
    );
    if (!(await image.evaluate((element) => element.complete && element.naturalWidth > 0))) {
      throw new Error(`${path}: avatar ${index + 1} did not load`);
    }
  }
  if (!process.env.BASE_URL) {
    const titles = await images.evaluateAll((items) => items.map((image) => image.title));
    if (titles.join("|") !== localFoundingLogins.join("|")) {
      throw new Error(`${path}: server-rendered avatar identities changed`);
    }
  }
  // Issue #827: the wall is capped and wraps, so at every acceptance width
  // each face (and the "+K" chip) stays inside the avatar list — nothing
  // spills past the screen edge as it did at 390px.
  const wallChildren = await wall.locator("[data-avatar-list]").evaluate((list) => {
    const listRight = list.getBoundingClientRect().right;
    return Array.from(list.children).map((child) => ({
      tag: child.tagName,
      right: child.getBoundingClientRect().right,
      listRight,
    }));
  });
  for (const child of wallChildren) {
    if (child.right > child.listRight + 0.5) {
      throw new Error(
        `${path}: avatar wall ${child.tag} overflows its list at ${size.width}px: right ${child.right} > ${child.listRight}`,
      );
    }
  }
  // Issue #827: at desktop width the faces read as a stack — each neighbour
  // overlaps the previous one by at least a quarter of a face.
  if (size.width >= 1200) {
    const overlaps = await wall.locator("[data-avatar-list]").evaluate((list) => {
      const items = Array.from(list.children);
      return items.slice(1).map((item, index) => ({
        overlap: items[index].getBoundingClientRect().right - item.getBoundingClientRect().left,
        width: item.getBoundingClientRect().width,
      }));
    });
    for (const { overlap, width } of overlaps) {
      if (!(overlap >= width / 4)) {
        throw new Error(
          `${path}: avatar stack overlap is ${overlap}px of ${width}px at ${size.width}px, expected at least a quarter`,
        );
      }
    }
  }
  await wall.screenshot({ path: `${artifacts}/avatar-wall-${screenshot}` });
  // Issue #711: the homepage carries exactly one primary hero CTA, visible,
  // plus the proof CTA and the nav "Try Cloud with GitHub" keeping the same
  // promise (Issues #941/#977 renamed it; the Sign in link is gone).
  // The hero and proof handoff go straight to login.
  if (await hero.locator(".button-signal").count() !== 1) throw new Error(`${path}: expected one primary CTA`);
  const cloudCta = hero.locator('[data-cta="cloud-start"]');
  await cloudCta.scrollIntoViewIfNeeded();
  if (!(await cloudCta.isVisible())) throw new Error(`${path}: cloud-start CTA is not visible`);
  // Issue #51: the compare entry belongs to the top navigation; the hero
  // must not carry a competing focus.
  if (await hero.locator('[data-cta="comparisons"]').count() !== 0) {
    throw new Error(`${path}: compare CTA must not live in the hero`);
  }
  if ((await page.locator('[data-cta="midway-cloud"]').count()) !== 1) {
    throw new Error(`${path}: expected exactly one midway-cloud CTA`);
  }
  if ((await page.locator("[data-primary-nav] .nav-apply").count()) !== 1) {
    throw new Error(`${path}: expected exactly one nav start CTA`);
  }
  const summary = page.locator(".pricing-summary");
  if (await summary.count() !== 1) throw new Error(`${path}: pricing summary is missing`);
  const summaryText = await summary.textContent();
  for (const value of [pricing.soloMonthlyUsd, pricing.cloudMonthlyUsd, pricing.soloIncludedTokensLabel, pricing.includedTokensLabel, pricing.soloRepositories, pricing.proRepositories, pricing.freeTrialDays, pricing.foundingPartnerLimit, pricing.foundingPartnerRemaining]) {
    if (!summaryText.includes(String(value))) throw new Error(`${path}: pricing summary is missing ${value}`);
  }
  // Issue #1212: the founding sentence is copy; its live values are not.
  for (const value of [
    pricing.foundingPartnerRemaining,
    pricing.foundingPartnerLimit,
  ]) {
    if (!summaryText.includes(String(value))) throw new Error(`${path}: founding partner summary is missing ${value}`);
  }
  // Issue #1310: the homepage card writes the same two prices as the Cloud
  // card — the amount the visitor pays first, the list price struck through
  // beside it on one line — instead of the list price alone. Once the places
  // are gone the struck price is hidden rather than repeating the amount.
  if ((await summary.locator(".pricing-summary-cards").getAttribute("data-founding-price")) !== "on") {
    throw new Error(`${path}: pricing summary is missing data-founding-price="on"`);
  }
  const summaryPrices = await summary.locator(".pricing-summary-price").evaluateAll((rows) => rows.map((row) => {
    const list = row.querySelector("s");
    const rowBox = row.getBoundingClientRect();
    const listBox = list.getBoundingClientRect();
    return {
      paid: (row.firstChild?.textContent ?? "").trim(),
      list: list.textContent.trim(),
      lineThrough: getComputedStyle(list).textDecorationLine,
      sameLine: listBox.top >= rowBox.top - 2 && listBox.bottom <= rowBox.bottom + 2,
      height: rowBox.height,
      lineHeight: parseFloat(getComputedStyle(row).lineHeight),
      overflowing: row.scrollWidth - row.clientWidth,
    };
  }));
  const expectedPrices = [
    [paid[pricing.soloPaidMonthlyUsdToken], pricing.soloMonthlyUsd],
    [paid[pricing.proPaidMonthlyUsdToken], pricing.cloudMonthlyUsd],
  ];
  if (summaryPrices.length !== expectedPrices.length) {
    throw new Error(`${path}: expected ${expectedPrices.length} homepage price lines, got ${summaryPrices.length}`);
  }
  for (const [index, [paidAmount, listAmount]] of expectedPrices.entries()) {
    const card = summaryPrices[index];
    const label = `${path}: homepage price ${index + 1}`;
    if (card.paid !== `US$${paidAmount}`) throw new Error(`${label} leads with ${card.paid}, expected US$${paidAmount}`);
    if (card.list !== `US$${listAmount}`) throw new Error(`${label} strikes ${card.list}, expected US$${listAmount}`);
    if (card.lineThrough !== "line-through") throw new Error(`${label}: list price is not struck through`);
    if (!card.sameLine) throw new Error(`${label}: paid price and struck list price are not on one line`);
    if (card.height > card.lineHeight * 1.5) throw new Error(`${label}: price row wraps`);
    if (card.overflowing > 0) throw new Error(`${label}: price row overflows by ${card.overflowing}px`);
  }
  await summary.locator(".pricing-summary-cards").evaluate((node) => node.setAttribute("data-founding-price", "off"));
  if (await summary.locator(".pricing-summary-price s").first().isVisible()) {
    throw new Error(`${path}: struck list price is visible once the founding places are gone`);
  }
  await summary.locator(".pricing-summary-cards").evaluate((node) => node.setAttribute("data-founding-price", "on"));
  const summaryHref = path.startsWith("/zh") ? "/zh/cloud/#pricing" : "/cloud/#pricing";
  const summaryLink = summary.locator(`[data-cta="pricing-summary"][href="${summaryHref}"]`);
  if (await summaryLink.count() !== 1) throw new Error(`${path}: pricing summary link has wrong target`);
  await summary.scrollIntoViewIfNeeded();
  await summary.screenshot({ path: `${artifacts}/pricing-summary-${screenshot}` });
  const resourcesHeading = path.startsWith("/zh") ? "资源" : "Resources";
  const resourcesGroup = page.locator(".footer-group", {
    has: page.locator("h2", { hasText: resourcesHeading }),
  });
  const footerCompare = resourcesGroup.locator(`a[href="${comparisonPath}"]`);
  if ((await footerCompare.count()) !== 1) {
    throw new Error(`${path}: Resources footer comparison link has wrong href`);
  }
  // Issue #165: Pricing in the primary nav is the subscription-price entry,
  // not the measured-cost essay. A real click must land on #pricing.
  const pricingHref = path.startsWith("/zh") ? "/zh/cloud/#pricing" : "/cloud/#pricing";
  const pricingLabel = path.startsWith("/zh") ? "价格" : "Pricing";
  const navPricing = page.locator(`[data-primary-nav] a[href="${pricingHref}"]`);
  if ((await navPricing.count()) !== 1) {
    throw new Error(`${path}: nav missing Pricing link ${pricingHref}`);
  }
  if ((await navPricing.textContent()).trim() !== pricingLabel) {
    throw new Error(`${path}: Pricing label is ${JSON.stringify((await navPricing.textContent()).trim())}`);
  }
  // Desktop nav is visible; below 900px the menu is collapsed. Click the
  // real entry only where the visitor can see it without opening the menu.
  if (size.width > 900) {
    await navPricing.click();
    await page.waitForURL((url) => url.hash === "#pricing" && url.pathname.endsWith("/cloud/"));
    const pricingSection = page.locator("#pricing");
    if ((await pricingSection.count()) !== 1) {
      throw new Error(`${path}: click on Pricing did not reach #pricing`);
    }
    if (!(await pricingSection.isVisible())) {
      throw new Error(`${path}: #pricing is not visible after the Pricing click`);
    }
    await page.goBack({ waitUntil: "load" });
  }
  const footerHrefs = await page.locator(".site-footer a").evaluateAll((nodes) =>
    nodes.map((a) => a.getAttribute("href"))
  );
  // Issue #99: with the main CTAs going straight to the login handoff, the
  // /cloud/ explainer stays reachable from the footer.
  const explainerHref = path.startsWith("/zh") ? "/zh/cloud/" : "/cloud/";
  if (!footerHrefs.includes(explainerHref)) {
    throw new Error(`${path}: footer lost the ${explainerHref} explainer link`);
  }
  if (path === "/") {
    await assertFooterDeepDives(page, path);
  } else {
    if (!footerHrefs.includes("/zh/compare/")) throw new Error(`${path}: ZH footer must link /zh/compare/`);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) throw new Error(`${path}: horizontal overflow of ${overflow}px at ${size.width}x${size.height}`);
  // Issue #1181: every code block carries a copy source, so the install
  // panel's first one is the one-liner a visitor is told to run.
  const shownCommand = (await page.locator(".install-block [data-copy-source]").first().textContent()).trim();
  if (shownCommand !== installCommand) {
    throw new Error(`${path}: install block shows ${JSON.stringify(shownCommand)}, expected the one-liner`);
  }
  await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: false });
  await page.locator(".site-footer").screenshot({ path: `${artifacts}/footer-${screenshot}` });
  await footerCompare.click();
  await page.waitForLoadState("networkidle");
  if (new URL(page.url()).pathname !== comparisonPath) {
    throw new Error(`${path}: expected ${comparisonPath}, got ${page.url()}`);
  }
  if (consoleErrors.length || failedRequests.length) {
    throw new Error(`${path}: console errors=${JSON.stringify(consoleErrors)} failed requests=${JSON.stringify(failedRequests)}`);
  }
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await page.close();
}

// Issue #259: the hero used to push the primary CTA to 630px — under every
// competitor's first screen — and the trust line out of a phone's fold
// (874px at 390×844). The copy fix is pinned byte-exactly in
// tests/hero-above-fold.test.js; this measurement is the acceptance itself:
// geometry, not strings.
async function assertHeroAboveFold(browser, path, size, screenshot) {
  const page = await newSmokePage(browser, { viewport: size });
  await page.goto(`${targetURL}${path}`, { waitUntil: "load" });
  const ctaTop = await page.locator('.hero [data-cta="cloud-start"]')
    .evaluate((el) => el.getBoundingClientRect().top);
  const view = `${path} ${size.width}x${size.height}`;
  if (size.width >= 1000 && ctaTop >= 450) {
    throw new Error(`${view}: primary CTA top is ${ctaTop}, must stay < 450`);
  }
  // Issue #1373: on a phone the hero reads eyebrow, headline, primary CTA,
  // CTA note, real-delivery receipt, definition — the receipt answers "what
  // did Orbi actually ship?" faster than the paragraphs, and the CTA still
  // ends inside the first screen. Measured in pixels, top to bottom.
  if (size.width <= 480) {
    const order = await page.locator(".hero").evaluate((hero) => {
      const rect = (selector) => {
        const box = hero.querySelector(selector).getBoundingClientRect();
        return { top: box.top, bottom: box.bottom };
      };
      return {
        kicker: rect(".hero-kicker"),
        h1: rect("h1"),
        cta: rect(".hero-cta"),
        note: rect(".hero-cta-note"),
        receipt: rect(".hero-receipt"),
        lede: rect(".hero-lede"),
      };
    });
    const sequence = ["kicker", "h1", "cta", "note", "receipt", "lede"];
    for (let index = 1; index < sequence.length; index += 1) {
      const previous = order[sequence[index - 1]];
      const current = order[sequence[index]];
      if (current.top < previous.bottom - 1) {
        throw new Error(
          `${view}: hero ${sequence[index]} starts at ${current.top}px, at or above the ${sequence[index - 1]} ending at ${previous.bottom}px — expected ${sequence.join(" → ")}`,
        );
      }
    }
    if (order.cta.bottom > size.height) {
      throw new Error(`${view}: the hero CTA ends at ${order.cta.bottom}px, past the ${size.height}px first screen`);
    }
  }
  // Issue #1184: the first screen ends with the CTA note, so no third-party
  // badge box may sit under it — the measured hero is the copy plus receipt.
  if (await page.locator(".hero .hero-badge").count() !== 0) {
    throw new Error(`${view}: the hero still renders a LaunchIgniter badge box`);
  }
  await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: false });
  await page.close();
}

// Issue #267: at the ≤980px breakpoint the hero collapses to one column and
// came apart on the Z Fold 8's unfolded viewport: the hero receipt
// right-shifted off the copy's left edge (the 980px rule's
// margin-left:auto right-aligns the shrink-to-fit figure), the "Prefer to
// self-host?" CTA sagged 15px below its row-mates (the base .hero-alt
// margin-top inside a flex-start row), and the trust-line checklist spread
// across the full column while the copy above it sat on a narrower measure.
// This measures the repaired geometry — acceptance in pixels, not strings:
// the figure shares the copy column's left edge, CTAs sharing a visual row
// share its top (aligned within 1px, or genuinely wrapped to their own row),
// and no checklist row runs wider than the copy measure the h1 box anchors.
async function assertHeroSingleColumn(browser, path, size, screenshot) {
  const page = await newSmokePage(browser, { viewport: size });
  await page.goto(`${targetURL}${path}`, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const view = `${path} ${size.width}x${size.height}`;
  const hero = await page.evaluate(() => {
    const rect = (nodeOrSelector) => {
      const el = typeof nodeOrSelector === "string" ? document.querySelector(nodeOrSelector) : nodeOrSelector;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top };
    };
    return {
      columns: getComputedStyle(document.querySelector(".hero")).gridTemplateColumns.split(" ").length,
      copy: rect(".hero-copy"),
      figure: rect(".hero figure.hero-receipt"),
      ctas: [rect('.hero [data-cta="cloud-start"]')],
      h1: rect(".hero h1"),
      checklist: [...document.querySelectorAll(".hero .trust-line li")].map(rect),
    };
  });
  // The two-column hero (≥981px) has its own alignment contract; the checks
  // below are the single-column repair's, so only run where it applies.
  if (hero.columns === 1) {
    const leftDrift = Math.abs(hero.figure.left - hero.copy.left);
    if (leftDrift > 1) {
      throw new Error(`${view}: figure left ${hero.figure.left} vs .hero-copy left ${hero.copy.left} — drift ${leftDrift}px > 1px`);
    }
    const tops = hero.ctas.map((cta) => cta.top).sort((a, b) => a - b);
    for (let i = 1; i < tops.length; i += 1) {
      const gap = tops[i] - tops[i - 1];
      // A wrapped CTA's row starts at least a line below the previous one;
      // anything between "aligned" and "wrapped" is the 15px sag again.
      if (gap > 1 && gap < 24) {
        throw new Error(`${view}: CTA tops ${JSON.stringify(hero.ctas.map((cta) => cta.top))} — a ${gap}px offset is neither aligned nor a line break`);
      }
    }
    for (const row of hero.checklist) {
      if (row.right > hero.h1.right + 1) {
        throw new Error(`${view}: checklist row runs to ${row.right}, past the copy column edge ${hero.h1.right}`);
      }
    }
  }
  await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: false });
  await page.close();
}

// Issue #264: the proof section's delivery loop, retold as measured
// rendering, not copy: the autoplay contract plus controls one by one —
// the asset carries a narration track, so a visitor must be able to unmute
// and pause — the video fitting its container at the laptop and phone
// widths the Issue names, and no horizontal scroll from the block.
// The midway CTA directly under the video carries the video's own ref token —
// the signup attribution this Issue exists for.
async function assertProofLoop(browser, path, size, screenshot) {
  const page = await newSmokePage(browser, { viewport: size });
  await page.goto(`${targetURL}${path}`, { waitUntil: "load" });
  const view = `${path} ${size.width}x${size.height}`;
  const video = page.locator(".proof-loop-video");
  if ((await video.count()) !== 1) throw new Error(`${view}: expected exactly one .proof-loop-video`);
  for (const attribute of ["autoplay", "loop", "muted", "playsinline", "controls"]) {
    if ((await video.getAttribute(attribute)) === null) {
      throw new Error(`${view}: .proof-loop-video is missing ${attribute}`);
    }
  }
  // The loop must actually play — the strongest signal a visitor's browser
  // can give that the asset loads and the autoplay contract holds. Chromium
  // defers autoplay while the video is offscreen (probed 2026-09-20: at
  // viewport top 4939px paused=true; scrollIntoView → paused=false with
  // currentTime advancing, no user gesture), so walk the visitor's real path:
  // scroll the proof section into view, then wait for playback. A broken or
  // missing file surfaces here as a timeout, not as a network event (the
  // element's connection churn aborts benignly, see the requestfailed filter
  // in assertHomepage).
  await page.locator(".proof-loop").scrollIntoViewIfNeeded();
  try {
    await page.waitForFunction(() => {
      const video = document.querySelector(".proof-loop-video");
      return video && !video.paused && video.readyState >= 3 && video.currentTime > 0;
    }, null, { timeout: 5000 });
  } catch {
    const state = await video.evaluate((video) => ({
      paused: video.paused,
      readyState: video.readyState,
      networkState: video.networkState,
      currentTime: video.currentTime,
      error: video.error && video.error.code,
    }));
    throw new Error(`${view}: proof-loop video is not playing: ${JSON.stringify(state)}`);
  }
  const geometry = await page.evaluate(() => {
    const video = document.querySelector(".proof-loop-video");
    return {
      width: video.getBoundingClientRect().width,
      containerWidth: video.closest(".proof-loop").getBoundingClientRect().width,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    };
  });
  if (!(geometry.width > 0) || geometry.width > geometry.containerWidth + 0.5) {
    throw new Error(`${view}: .proof-loop-video width ${geometry.width} must be > 0 and within its container ${geometry.containerWidth}`);
  }
  const overflow = geometry.scrollWidth - geometry.clientWidth;
  if (overflow > 1) throw new Error(`${view}: horizontal overflow of ${overflow}px`);
  const captionLinks = await page.locator(".proof-loop figcaption a")
    .evaluateAll((nodes) => nodes.map((a) => a.getAttribute("href")));
  const expectedCaption = [
    "https://github.com/orbi-build/orbi/issues/1018",
    "https://github.com/orbi-build/orbi/pull/1023",
    "https://github.com/orbi-build/orbi/releases/tag/v0.5.17",
  ];
  if (JSON.stringify(captionLinks) !== JSON.stringify(expectedCaption)) {
    throw new Error(`${view}: figcaption links are ${JSON.stringify(captionLinks)}, expected ${JSON.stringify(expectedCaption)}`);
  }
  const midwayCta = page.locator('[data-cta="midway-cloud"]');
  const midwayText = (await midwayCta.textContent()).trim();
  // Issue #899: the hero button names Orbi Cloud for the first screen, and the
  // midway CTA under the proof keeps that promise. Issue #1216 removed the
  // delivery count from both labels, so the two share the hero's label and the
  // same handoff — the relationship is the contract, the wording is copy.
  const heroCtaText = (await page.locator('[data-cta="cloud-start"]').textContent()).trim();
  if (midwayText !== heroCtaText) {
    throw new Error(`${view}: midway CTA text is ${JSON.stringify(midwayText)}, expected the hero CTA's ${JSON.stringify(heroCtaText)}`);
  }
  const midwayHref = await midwayCta.getAttribute("href");
  const expectedHref = path.startsWith("/zh/") ? "/zh/cloud/login" : "/cloud/login";
  if (midwayHref !== expectedHref) {
    throw new Error(`${view}: midway CTA href is ${midwayHref}, expected ${expectedHref}`);
  }
  await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: false });
  await page.close();
}

// Issue #262 / #318: the homepage autoplay proof is replaced by its static
// poster under reduced motion. The Cloud walkthrough keeps its video and
// controls visible (Issue #578): with autoplay gone it never moves on its
// own — playback starts only on the visitor's click — so there is no motion
// to reduce, and the poster background stand-in is gone with the hide rule.
// Emulated here because no string check exercises the media query.
async function assertProofLoopReducedMotion(browser, path) {
  const page = await newSmokePage(browser, {
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  await page.goto(`${targetURL}${path}`, { waitUntil: "load" });
  const state = await page.evaluate(() => {
    const video = document.querySelector(".proof-loop-video");
    const figure = document.querySelector(".proof-loop");
    return {
      display: getComputedStyle(video).display,
      visible: video.offsetParent !== null,
      background: getComputedStyle(figure).backgroundImage,
    };
  });
  if (path.includes("/cloud/")) {
    if (state.display === "none" || !state.visible) {
      throw new Error(`${path}: reduced motion must keep the Cloud video visible, got display=${state.display} visible=${state.visible}`);
    }
    if (state.background !== "none") {
      throw new Error(`${path}: reduced motion must not give the Cloud demo a poster background stand-in, got background=${state.background}`);
    }
  } else {
    if (state.display !== "none") {
      throw new Error(`${path}: reduced motion must hide the homepage video, got display=${state.display}`);
    }
    if (!state.background.includes("delivery-loop-poster.jpg")) {
      throw new Error(`${path}: reduced motion must show the delivery-loop poster, got background=${state.background}`);
    }
  }
  await page.close();
}

// Issue #79: /cloud/ is the indexable page the homepage Cloud CTA leads
// with. The page must render cleanly at phone and desktop widths, and its
// login buttons keep the environment's declared login contract: a click
// lands at the endpoint CLOUD_LOGIN_EXPECT declares (assertCtaLandsAtEndpoint,
// Issue #107) — never a pinned href, which the site Worker may rewrite where
// CLOUD_LOGIN_URL is unset (Issue #77).
// Issue #97: the claim advances to the end of the delivery line — the three
// segments no competitor covers — and the release boundary is stated
// honestly: the human opens the release Issue and applies ai-release, CI is
// what the release is tested against. Never "automatic releases".
// Issue #129: the GitHub Actions fact is framed as the lever it is — what
// you put in CI decides what Orbi guarantees — and the boundary survives:
// with no check runs both gates pass, and the release ships minus its only
// test-acceptance gate.
// Issue #1212: the Cloud page's sentences are copy. What the smoke pins is
// what the funnel and the pricing claim depend on — the login handoff, the
// pricing section and its cost-page door, the CI-gates guide link, every
// priced value from pricing.json, the release boundary (ai-release, GitHub
// Actions) and a four-step onboarding path.
const cloudPages = {
  "/cloud/": {
    zh: "/zh/cloud/",
    login: "/cloud/login",
    guideHref: "/guides/ci-gates/",
    costHref: "/cost/",
  },
  "/zh/cloud/": {
    zh: "/cloud/",
    login: "/zh/cloud/login",
    guideHref: "/zh/guides/ci-gates/",
    costHref: "/zh/cost/",
  },
};

async function assertCloudPage(browser, path, size, screenshot) {
  const claim = cloudPages[path];
  const page = await newSmokePage(browser, { viewport: size });
  const consoleErrors = [];
  const failedRequests = [];
  const isTelemetry = (url) => url.includes("cloudflareinsights.com");
  await page.route("**cloudflareinsights.com/**", (route) => route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } }));
  if (!process.env.BASE_URL) {
    await page.route("**/stats", (route) => route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ repos: {} }),
    }));
  }
  page.on("console", (message) => {
    if (message.type() === "error" && !isTelemetry(message.location().url) && !isTelemetry(message.text())) consoleErrors.push(`${message.location().url}: ${message.text()}`);
  });
  page.on("requestfailed", (request) => {
    // Chromium abandons a media request when it reopens it for playback.
    // Every other media/network failure remains fatal.
    const abortedMedia = request.failure()?.errorText === "net::ERR_ABORTED"
      && request.url().includes("/video/");
    if (!isTelemetry(request.url()) && !abortedMedia) failedRequests.push(`${request.method()} ${request.url()}`);
  });

  // DOM load is the bounded navigation gate. The walkthrough is
  // user-initiated (Issue #578): the smoke presses play further down and
  // asserts playback with sound, the strongest local signal the asset loads.
  await page.goto(`${targetURL}${path}`, { waitUntil: "load" });
  const demo = page.locator(".cloud-demo");
  const video = demo.locator(".proof-loop-video");
  if ((await demo.count()) !== 1 || (await video.count()) !== 1) {
    throw new Error(`${path}: expected exactly one Cloud walkthrough video`);
  }
  for (const attribute of ["playsinline", "controls"]) {
    if ((await video.getAttribute(attribute)) === null) {
      throw new Error(`${path}: Cloud walkthrough is missing ${attribute}`);
    }
  }
  // Issue #578: the walkthrough carries narration — the visitor presses
  // play and hears it. The element must move on the visitor's action only.
  const ctaBottom = await page.locator(".hero-cta").evaluate((element) => element.getBoundingClientRect().bottom);
  const demoTop = await demo.evaluate((element) => element.getBoundingClientRect().top);
  if (demoTop < ctaBottom) throw new Error(`${path}: Cloud walkthrough must follow the hero CTA`);
  await demo.scrollIntoViewIfNeeded();
  // The shot pins the visitor's first sight: poster frame plus native
  // controls, nothing moving, nothing fetched yet (preload=none).
  await demo.screenshot({ path: `${artifacts}/${screenshot.replace(/\.png$/, "-video.png")}` });
  const initialState = await video.evaluate((element) => ({ paused: element.paused, muted: element.muted, readyState: element.readyState }));
  if (!initialState.paused || initialState.muted) {
    throw new Error(`${path}: Cloud walkthrough must start paused and unmuted, got ${JSON.stringify(initialState)}`);
  }
  // The visitor's real path on the native controls, keyboard edition (probe
  // 2026-09-27: a position-click on the play button does not register in
  // headless Chromium, but Space on the focused element — the same native
  // controls — starts playback as a trusted user gesture). Playback with
  // sound is the strongest local signal the asset loads and the no-mute
  // contract holds; a visible browser stays the maintainer gate.
  await video.focus();
  await page.keyboard.press("Space");
  try {
    await page.waitForFunction(() => {
      const element = document.querySelector(".cloud-demo .proof-loop-video");
      return element && !element.paused && element.currentTime > 0;
    }, null, { timeout: 10000 });
  } catch {
    const state = await video.evaluate((element) => ({
      paused: element.paused,
      muted: element.muted,
      readyState: element.readyState,
      networkState: element.networkState,
      currentTime: element.currentTime,
      error: element.error && element.error.code,
    }));
    throw new Error(`${path}: Cloud walkthrough does not play after the visitor presses play: ${JSON.stringify(state)}`);
  }
  const playState = await video.evaluate((element) => ({ paused: element.paused, muted: element.muted }));
  if (playState.paused || playState.muted) {
    throw new Error(`${path}: Cloud walkthrough must play with sound after the visitor presses play, got ${JSON.stringify(playState)}`);
  }

  const h1Count = await page.locator("h1").count();
  if (h1Count !== 1) throw new Error(`${path}: expected exactly one h1, got ${h1Count}`);
  const heroH1 = (await page.locator("h1").textContent()).replace(/\s+/g, " ").trim();
  if (!heroH1) throw new Error(`${path}: the h1 is empty`);
  if (!(await page.title())) throw new Error(`${path}: the page has no title`);
  // Issue #413 gives search descriptions a strict language-specific length.
  // The independently authored social descriptions keep the price claim, and
  // Issue #1212 reads it from pricing.json rather than restating the amounts.
  const socialDescriptions = await Promise.all([
    'meta[property="og:description"]',
    'meta[name="twitter:description"]',
  ].map((selector) => page.locator(selector).getAttribute("content")));
  // Issue #1237: the description carries the price the visitor pays.
  for (const content of socialDescriptions) {
    for (const amount of [paid[pricing.soloPaidMonthlyUsdToken], paid[pricing.proPaidMonthlyUsdToken]]) {
      if (!content.includes("US$" + amount)) {
        throw new Error(`${path}: social description ${JSON.stringify(content)} is missing US$${amount}`);
      }
    }
  }
  // Issue #1212: the priced values come from pricing.json; the release
  // boundary and the CI gate are interface terms, not prose.
  const text = (await page.locator("main").textContent()).replace(/\s+/g, " ");
  const requiredValues = [
    "US$" + pricing.soloMonthlyUsd,
    "US$" + pricing.soloAnnualUsd,
    "US$" + pricing.cloudMonthlyUsd,
    "US$" + pricing.proAnnualUsd,
    pricing.soloIncludedTokensLabel + " token",
    pricing.includedTokensLabel + " token",
    String(pricing.freeTrialDays),
    "ai-release",
    "GitHub Actions",
  ];
  for (const needle of requiredValues) {
    if (!text.includes(needle)) {
      throw new Error(`${path}: missing the required value ${JSON.stringify(needle)}`);
    }
  }
  // Issue #275: the onboarding must end with a concrete execution switch,
  // not merely "the first Issue can start". Assert the rendered four-step
  // path at both desktop and phone widths; the overflow check below catches
  // a layout that squeezes or clips the instruction.
  const stepList = page.locator(".proof-ledger-four");
  const steps = stepList.locator(":scope > li");
  if (await steps.count() !== 4) throw new Error(`${path}: expected four onboarding steps`);
  // Issue #1212: four filled steps; the instructions themselves are copy.
  const stepTexts = await steps.allTextContents();
  stepTexts.forEach((stepText, index) => {
    if (!stepText.replace(/\s+/g, " ").trim()) {
      throw new Error(`${path}: onboarding step ${index + 1} is empty`);
    }
  });
  const stepText = stepTexts.join(" ").replace(/\s+/g, " ");
  if (!stepText.includes("ai-ready")) throw new Error(`${path}: onboarding path never names the ai-ready label`);
  const stepBoxes = await steps.evaluateAll((elements) => elements.map((element) => {
    const box = element.getBoundingClientRect();
    return { top: box.top, left: box.left, right: box.right, width: box.width };
  }));
  if (size.width > 760) {
    if (Math.max(...stepBoxes.map(({ top }) => top)) - Math.min(...stepBoxes.map(({ top }) => top)) > 1) {
      throw new Error(`${path}: four desktop onboarding steps do not fit on one row`);
    }
  } else if (!stepBoxes.every((box, index) => index === 0 || box.top > stepBoxes[index - 1].top)) {
    throw new Error(`${path}: mobile onboarding steps are not stacked in order`);
  }
  if (stepBoxes.some(({ left, right, width }) => width <= 0 || left < 0 || right > size.width + 1)) {
    throw new Error(`${path}: onboarding steps are clipped at ${size.width}px`);
  }
  await stepList.screenshot({ path: `${artifacts}/${screenshot.replace(/\.png$/, "-steps.png")}` });
  if ((await page.getByText("US$" + pricing.cloudMonthlyUsd).count()) < 1) {
    throw new Error(`${path}: the regular US$${pricing.cloudMonthlyUsd} price is not on the page`);
  }
  // Issue #108 + #451: the JSON-LD aggregate publishes both paid plans from
  // pricing.json, with the founding terms in its description.
  const offers = (await Promise.all(
    (await page.locator('script[type="application/ld+json"]').allTextContents()).map((s) => JSON.parse(s))
  )).flatMap((data) => data["@graph"] ?? [data]).filter((node) => node["@type"] === "AggregateOffer");
  if (offers.length !== 1
    || JSON.stringify(offers[0].offers?.map(({ price }) => price))
      !== JSON.stringify([paid[pricing.soloPaidMonthlyUsdToken], paid[pricing.proPaidMonthlyUsdToken]])
    || !String(offers[0].description).includes(String(pricing.foundingPartnerLimit))) {
    throw new Error(`${path}: JSON-LD AggregateOffer must price Solo and Pro with the founding partner terms, got ${JSON.stringify(offers)}`);
  }
  // Issue #107: the login buttons' contract is the click's landing
  // (assertCtaLandsAtEndpoint); here the buttons must exist and be visible.
  const loginButtons = page.locator("a.button-signal");
  if ((await loginButtons.count()) < 1) throw new Error(`${path}: no Cloud CTA on the page`);
  for (let i = 0; i < (await loginButtons.count()); i += 1) {
    if (!(await loginButtons.nth(i).isVisible())) throw new Error(`${path}: Cloud CTA is not visible`);
  }
  // Issue #741: the Cloud hero has one action and one concise reassurance,
  // matching the homepage's first-screen conversion path.
  // Issue #741/#1212: the hero carries one h1, one lede, one CTA and one
  // reassurance, in that order; the CTA reaches this language's login handoff.
  // Issue #1216: the label names no delivery count — the allowance is stated
  // once, in the pricing note further down.
  const hero = page.locator(".compare-hero");
  const heroSequence = await hero.locator(":scope > *").evaluateAll((elements) =>
    elements.map((element) => ({ tag: element.tagName, text: element.textContent.trim() })));
  if (JSON.stringify(heroSequence.map(({ tag }) => tag)) !== JSON.stringify(["H1", "P", "A", "P"])) {
    throw new Error(`${path}: hero must contain only h1, lede, one CTA, and reassurance in order; got ${JSON.stringify(heroSequence)}`);
  }
  for (const element of heroSequence) {
    if (!element.text) throw new Error(`${path}: hero ${element.tag} is empty`);
  }
  const heroButton = hero.locator("a.hero-cta");
  if (await heroButton.count() !== 1
    || await heroButton.getAttribute("href") !== claim.login
    || await heroButton.getAttribute("data-cta") !== "cloud-hero") {
    throw new Error(`${path}: Cloud hero CTA contract is incorrect`);
  }
  if ((await heroButton.textContent()).includes(String(pricing.freeTrialDays))) {
    throw new Error(`${path}: Cloud hero CTA must not name a trial term`);
  }
  // Issue #128: the "needs GitHub Actions" sentence links the CI-gates
  // guide — the explanation of what that requirement actually buys.
  if ((await page.locator(`main a[href="${claim.guideHref}"]`).count()) !== 1) {
    throw new Error(`${path}: expected exactly one link to ${claim.guideHref}`);
  }
  // Issue #165: the PRICING section is the nav target; it must be on the page
  // and keep a door to the measured-cost essay.
  if ((await page.locator("#pricing").count()) !== 1) {
    throw new Error(`${path}: missing id=pricing on the PRICING section`);
  }
  if ((await page.locator(`#pricing a[href="${claim.costHref}"]`).count()) < 1) {
    throw new Error(`${path}: PRICING section lost the ${claim.costHref} link`);
  }
  const pricingHref = path.startsWith("/zh") ? "/zh/cloud/#pricing" : "/cloud/#pricing";
  const navPricing = page.locator(`[data-primary-nav] a[href="${pricingHref}"]`);
  if ((await navPricing.getAttribute("aria-current")) !== "page") {
    throw new Error(`${path}: Pricing is not aria-current on /cloud/`);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) throw new Error(`${path}: horizontal overflow of ${overflow}px at ${size.width}x${size.height}`);
  await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: false });
  if (consoleErrors.length || failedRequests.length) {
    throw new Error(`${path}: console errors=${JSON.stringify(consoleErrors)} failed requests=${JSON.stringify(failedRequests)}`);
  }
  await page.close();
}

// Issue #90: the cost-transparency pages must carry the measured dataset, the
// money math, all three stated limits, and the competitor non-disclosure
// sources with their verification date — in both languages, with the numbers
// identical across the two.
// Issue #118: the older delivery dataset is a snapshot as of a stated date
// (the sample moves as worktrees are cleaned up), so its section retains the
// date, n=46, and re-derivation recipe. Issue #512 added the dated n=20
// merged-PR sample; Issue #886 moved it below the page as the labelled earlier
// sample and promoted the Cloud sample to the headline (n=1511 as of
// 2026-11-24, Issue #1453). The smoke reads
// the hero n each rendered page shows and asserts the two languages agree.
// Issue #1212: the cost pages' prose is copy. What is pinned is the data the
// page publishes (the sample sizes and their dates, the cost figures, the
// token distribution, the re-derivation inputs), the DeepSeek list prices the
// money math uses, the competitor sources with their verification date, and
// that neither page hides the sample it is quoting.
const costValues = [
  // the headline sample: date, size, and median/p90/mean cost
  "2026-11-24", "n=1511", "$0.081", "$0.234", "$0.117", "$177.33",
  // the external-user repositories, reported separately (Issue #1453)
  "157", "$0.072", "$0.148", "$0.080", "1354",
  // the retired n=20 sample stays published as the earlier one
  "2026-09-22", "n=20", "$0.125", "$0.249", "10,612,802",
  // older per-delivery snapshot remains available
  "2026-09-12", "n=46",
  // the re-derivation recipe: which files, which rounding
  ".pi-session/*.jsonl",
  // the full measured distribution
  "2,220,637", "3,961,248", "13,290,932", "16,555,250", "37,627,783", "4,742,066",
  // composition
  "95.9%", "3.4%", "0.7%",
  // DeepSeek list prices and the money math
  "$0.003", "$0.15", "$0.60", "$0.058", "$0.115", "$0.46", "$0.92", "~$5.77", "~$11.55", "$6–12",
];
// Issue #1552: the comparison table's all-in column divides each plan's
// monthly price by the same measured merged-delivery range the Cloud pricing
// card prints — computed here from those two pricing.json values, never typed.
const allInSolo = `US$${allInPerDelivery(pricing.soloMonthlyUsd, pricing.measuredSoloRepositoryDeliveryRange)}`;
const allInPro = `US$${allInPerDelivery(pricing.cloudMonthlyUsd, pricing.measuredSmallRepositoryDeliveryRange)}`;
const costPages = {
  "/cost/": {
    zh: "/zh/cost/",
    values: costValues,
    hrefs: [
      "https://docs.devin.ai/admin/billing/self-serve",
      "https://factory.ai/pricing",
      "https://api-docs.deepseek.com/quick_start/pricing",
    ],
    // Issue #1552: Factory moved its prices to the marketing page; the old
    // docs URL no longer states them.
    retiredHrefs: ["https://docs.factory.ai/pricing/individuals"],
    allInHeader: "All-in per merged delivery",
    allIn: [allInSolo, allInPro],
    notConvertible: "Not convertible",
    verified: "verified 2026-12-02",
    retiredDates: ["2026-09-11"],
  },
  "/zh/cost/": {
    zh: "/cost/",
    values: costValues,
    hrefs: [
      "https://docs.devin.ai/admin/billing/self-serve",
      "https://factory.ai/pricing",
      "https://api-docs.deepseek.com/quick_start/pricing",
    ],
    retiredHrefs: ["https://docs.factory.ai/pricing/individuals"],
    allInHeader: "每次合并交付的全包价",
    allIn: [allInSolo, allInPro],
    notConvertible: "无法换算",
    verified: "核实于 2026-12-02",
    retiredDates: ["2026-09-11"],
  },
};

async function assertCostPage(browser, path, size, screenshot) {
  const claim = costPages[path];
  const page = await newSmokePage(browser, { viewport: size });
  const consoleErrors = [];
  const failedRequests = [];
  const isTelemetry = (url) => url.includes("cloudflareinsights.com");
  await page.route("**cloudflareinsights.com/**", (route) => route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } }));
  page.on("console", (message) => {
    if (message.type() === "error" && !isTelemetry(message.location().url) && !isTelemetry(message.text())) consoleErrors.push(`${message.location().url}: ${message.text()}`);
  });
  page.on("requestfailed", (request) => {
    if (!isTelemetry(request.url())) failedRequests.push(`${request.method()} ${request.url()}`);
  });

  await page.goto(`${targetURL}${path}`, { waitUntil: "networkidle" });
  const h1Count = await page.locator("h1").count();
  if (h1Count !== 1) throw new Error(`${path}: expected exactly one h1, got ${h1Count}`);
  const heroH1 = (await page.locator("h1").textContent()).replace(/\s+/g, " ").trim();
  if (!heroH1) throw new Error(`${path}: the h1 is empty`);
  const text = (await page.locator("main").textContent()).replace(/\s+/g, " ");
  for (const needle of claim.values) {
    if (!text.includes(needle)) {
      throw new Error(`${path}: missing the required data point ${JSON.stringify(needle)}`);
    }
  }
  // Issue #886: the first screen is the hero — the headline sample (1511
  // merged deliveries, median $0.081) must be what the visitor lands on.
  const hero = (await page.locator("section.compare-hero").textContent()).replace(/\s+/g, " ");
  for (const needle of ["$0.081", "1511"]) {
    if (!hero.includes(needle)) throw new Error(`${path}: hero is missing ${JSON.stringify(needle)}`);
  }
  if (hero.includes("$0.125")) throw new Error(`${path}: hero still leads with the retired $0.125 median`);
  // Issue #886: the retired median survives only inside the earlier sample,
  // which sits below the current one — page position, not just a label.
  const earlierAt = text.indexOf("n=20");
  if (earlierAt < 0) throw new Error(`${path}: no earlier n=20 sample`);
  for (let at = text.indexOf("$0.125"); at !== -1; at = text.indexOf("$0.125", at + 1)) {
    if (at < earlierAt) throw new Error(`${path}: $0.125 appears before the earlier sample`);
  }
  // Issue #118: the sample size each rendered page actually shows — the main
  // text, not a pinned constant — so the two languages can be compared.
  const shownN = text.match(/n=(\d+)/);
  if (!shownN) throw new Error(`${path}: no n=<sample size> annotation in the rendered page`);
  for (const href of claim.hrefs) {
    if ((await page.locator(`a[href="${href}"]`).count()) < 1) {
      throw new Error(`${path}: missing a link to the source ${href}`);
    }
  }
  // The verification date belongs to the source notes specifically, not
  // just anywhere on the page.
  if (!text.includes(claim.verified)) throw new Error(`${path}: sources carry no ${JSON.stringify(claim.verified)} date`);
  // Issue #1552: the retired verification date and Factory source must not
  // survive anywhere in the page's text or links.
  for (const date of claim.retiredDates) {
    if (text.includes(date)) throw new Error(`${path}: the page still carries the retired date ${date}`);
  }
  for (const href of claim.retiredHrefs) {
    if ((await page.locator(`a[href="${href}"]`).count()) > 0) {
      throw new Error(`${path}: the page still links the retired source ${href}`);
    }
  }
  // Issue #1552: Devin's four self-serve tiers all carry their price.
  const devin = (await page.locator("ul.event-list > li", { hasText: "DEVIN" }).first().innerText()).replace(/\s+/g, " ");
  for (const needle of ["Free", "$20", "$80", "$200"]) {
    if (!devin.includes(needle)) throw new Error(`${path}: the Devin tier list is missing ${JSON.stringify(needle)}`);
  }
  // Issue #1552: the new all-in column quotes the Solo/Pro ranges computed
  // from the pricing cards' delivery counts, and says plainly that a
  // competitor's unpublished quota cannot be converted.
  const comparison = page.locator("table.compare-table", { hasText: claim.allInHeader });
  if ((await comparison.count()) !== 1) {
    throw new Error(`${path}: no comparison table carries the ${JSON.stringify(claim.allInHeader)} column`);
  }
  const headers = await comparison.locator("thead th").evaluateAll((nodes) =>
    nodes.map((node) => node.textContent.replace(/\s+/g, " ").trim())
  );
  const allInColumn = headers.indexOf(claim.allInHeader);
  if (allInColumn < 0) throw new Error(`${path}: header ${JSON.stringify(claim.allInHeader)} not in ${JSON.stringify(headers)}`);
  const columnCells = await comparison.locator("tbody tr").evaluateAll((rows, column) =>
    rows.map((row) => (row.children[column]?.textContent ?? "").replace(/\s+/g, " ").trim()), allInColumn
  );
  const orbiAllIn = columnCells[0] ?? "";
  for (const quote of claim.allIn) {
    if (!orbiAllIn.includes(quote)) throw new Error(`${path}: the Orbi all-in cell is missing ${JSON.stringify(quote)}: ${JSON.stringify(orbiAllIn)}`);
  }
  for (const cell of columnCells.slice(1)) {
    if (!cell.includes(claim.notConvertible)) {
      throw new Error(`${path}: a competitor all-in cell does not say ${JSON.stringify(claim.notConvertible)}: ${JSON.stringify(cell)}`);
    }
  }
  // Issue #165: the primary-nav price item now points at /cloud/#pricing, so
  // /cost/ is no longer a current nav entry. The footer language switch leads
  // to the counterpart cost page (Issue #711).
  const pricingHref = path.startsWith("/zh") ? "/zh/cloud/#pricing" : "/cloud/#pricing";
  const navPricing = page.locator(`[data-primary-nav] a[href="${pricingHref}"]`);
  if ((await navPricing.count()) !== 1) {
    throw new Error(`${path}: nav lost the Pricing link to ${pricingHref}`);
  }
  if ((await navPricing.getAttribute("aria-current")) === "page") {
    throw new Error(`${path}: Pricing must not be aria-current on the cost page`);
  }
  const languageSwitch = page.locator(".site-footer .language a");
  if ((await languageSwitch.getAttribute("href")) !== claim.zh) {
    throw new Error(`${path}: language switch does not lead to ${claim.zh}`);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) throw new Error(`${path}: horizontal overflow of ${overflow}px at ${size.width}x${size.height}`);
  await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: false });
  if (consoleErrors.length || failedRequests.length) {
    throw new Error(`${path}: console errors=${JSON.stringify(consoleErrors)} failed requests=${JSON.stringify(failedRequests)}`);
  }
  await page.close();
  return shownN[1];
}

// Issue #89: the /compare/ matrix carries the three delivery rows and the
// vendors' sources plus their verification dates. Issue #1212 removed the
// pinned vendor quotes — they are the competitors' words, restated.
const compareMatrix = {
  "/compare/": {
    zh: "/zh/compare/",
    rows: ["Independent review (can edit code and rerun tests)", "Auto-merge", "Tag / Release"],
    yes: "Yes",
    hrefs: [
      "https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/approving-a-pull-request-with-required-reviews",
      "https://code.claude.com/docs/en/code-review",
      "https://docs.devin.ai/work-with-devin/devin-review",
    ],
    dates: ["2026-09-10", "2026-09-11"],
  },
  "/zh/compare/": {
    zh: "/compare/",
    rows: ["独立评审（能改代码重跑测试）", "自动 merge", "打 Tag / 发 Release"],
    yes: "是",
    hrefs: [
      "https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/approving-a-pull-request-with-required-reviews",
      "https://code.claude.com/docs/en/code-review",
      "https://docs.devin.ai/work-with-devin/devin-review",
    ],
    dates: ["2026-09-10", "2026-09-11"],
  },
};

async function assertCompareMatrix(browser, path, size, screenshot) {
  const claim = compareMatrix[path];
  const page = await newSmokePage(browser, { viewport: size });
  const consoleErrors = [];
  const failedRequests = [];
  const isTelemetry = (url) => url.includes("cloudflareinsights.com");
  await page.route("**cloudflareinsights.com/**", (route) => route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } }));
  page.on("console", (message) => {
    if (message.type() === "error" && !isTelemetry(message.location().url) && !isTelemetry(message.text())) consoleErrors.push(`${message.location().url}: ${message.text()}`);
  });
  page.on("requestfailed", (request) => {
    if (!isTelemetry(request.url())) failedRequests.push(`${request.method()} ${request.url()}`);
  });

  await page.goto(`${targetURL}${path}`, { waitUntil: "networkidle" });
  // The three new rows must render, and the Tag / Release row must carry
  // exactly one "Yes" — in the Orbi column.
  const matrix = page.locator("table.compare-table").first();
  const rowHeads = await matrix.locator("tbody th").evaluateAll((nodes) =>
    nodes.map((th) => th.textContent.replace(/\s+/g, " ").trim())
  );
  for (const row of claim.rows) {
    if (!rowHeads.includes(row)) {
      throw new Error(`${path}: matrix is missing the delivery row ${JSON.stringify(row)}; has ${JSON.stringify(rowHeads)}`);
    }
  }
  const releaseRow = matrix.locator("tbody tr", { has: page.locator("th", { hasText: claim.rows[2] }) });
  const releaseCells = await releaseRow.locator("td").evaluateAll((nodes) =>
    nodes.map((td) => td.textContent.replace(/\s+/g, " ").trim())
  );
  const yesCount = releaseCells.filter((cell) => cell === claim.yes).length;
  if (yesCount !== 1 || releaseCells[0] !== claim.yes) {
    throw new Error(`${path}: Release row must carry exactly one ${JSON.stringify(claim.yes)} in the Orbi column, got ${JSON.stringify(releaseCells)}`);
  }
  // The vendors' own sources and their verification dates. Issue #1212: the
  // quotes themselves are the competitors' words, not a contract.
  const text = (await page.locator("main").textContent()).replace(/\s+/g, " ");
  for (const href of claim.hrefs) {
    if ((await page.locator(`a[href="${href}"]`).count()) < 1) {
      throw new Error(`${path}: missing a link to the official source ${href}`);
    }
  }
  for (const date of claim.dates) {
    if (!text.includes(date)) throw new Error(`${path}: missing the verification date ${date}`);
  }
  // Issue #711 moved the comparison entry and language switch to the footer.
  if ((await page.locator(`.site-footer a[href="${path}"]`).count()) < 1) {
    throw new Error(`${path}: footer lost its comparison entry`);
  }
  const languageSwitch = page.locator(".site-footer .language a");
  if ((await languageSwitch.getAttribute("href")) !== claim.zh) {
    throw new Error(`${path}: language switch does not lead to ${claim.zh}`);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) throw new Error(`${path}: horizontal overflow of ${overflow}px at ${size.width}x${size.height}`);
  await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: false });
  if (consoleErrors.length || failedRequests.length) {
    throw new Error(`${path}: console errors=${JSON.stringify(consoleErrors)} failed requests=${JSON.stringify(failedRequests)}`);
  }
  await page.close();
}

// Issues #308/#322/#745: exercise an actual homepage journey at each
// acceptance viewport, then verify its language-specific login handoff
// without following the interactive GitHub OAuth page.
export async function assertHomeCloudFlow(
  browser,
  path,
  size,
  screenshot,
  selector = "[data-primary-nav] .nav-apply",
  { flowTargetURL = targetURL, requestGet, onContext } = {},
) {
  const context = await browser.newContext({ viewport: size });
  try {
    await onContext?.(context);
    const page = await newSmokePage(context);
    await page.goto(`${flowTargetURL}${path}`, { waitUntil: "load" });
    const entry = page.locator(selector);
    if (!(await entry.isVisible()) && selector.includes("data-primary-nav")) {
      await page.locator("[data-menu-toggle]").click();
    }
    const cloudPath = path.startsWith("/zh/") ? "/zh/cloud/" : "/cloud/";
    const loginPath = path.startsWith("/zh/") ? "/zh/cloud/login" : "/cloud/login";
    if (selector === '[data-cta="cloud-start"]' || selector === '[data-cta="midway-cloud"]') {
      const href = await entry.getAttribute("href");
      if (href !== loginPath) {
        throw new Error(`${path}: ${selector} href is ${JSON.stringify(href)}, expected ${loginPath}`);
      }
      const landing = expectedCtaLanding(resolveCloudLoginExpect(process.env.CLOUD_LOGIN_EXPECT));
      const target = new URL(href, `${flowTargetURL}${path}`).toString();
      const response = await (requestGet ? requestGet(target) : context.request.get(target));
      if (!landing.matches(new URL(response.url())) || !landing.statusOk(response.status())) {
        throw new Error(
          `${path}: ${selector} landed at ${response.url()} with ${response.status()}, expected ${landing.describe}`
        );
      }
      await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: false });
      return;
    }
    if (selector !== "[data-primary-nav] .nav-apply") {
      await entry.click();
      const landedPath = new URL(page.url()).pathname;
      if (landedPath !== cloudPath) {
        throw new Error(`${path}: ${selector} landed at ${page.url()}, expected ${cloudPath}`);
      }
      const cta = page.locator("a.button-signal").first();
      const href = await cta.getAttribute("href");
      if (href !== loginPath) {
        throw new Error(`${cloudPath}: page CTA does not use ${loginPath}`);
      }
      const landing = expectedCtaLanding(resolveCloudLoginExpect(process.env.CLOUD_LOGIN_EXPECT));
      const target = new URL(href, page.url()).toString();
      const response = await (requestGet ? requestGet(target) : context.request.get(target));
      if (!landing.matches(new URL(response.url())) || !landing.statusOk(response.status())) {
        throw new Error(`${cloudPath}: page CTA landed at ${response.url()} with ${response.status()}, expected ${landing.describe}`);
      }
      await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: false });
      return;
    }
    const href = await entry.getAttribute("href");
    if (href !== loginPath) {
      throw new Error(`${path}: navigation CTA href is ${JSON.stringify(href)}, expected ${loginPath}`);
    }
    const landing = expectedCtaLanding(resolveCloudLoginExpect(process.env.CLOUD_LOGIN_EXPECT));
    const target = new URL(href, `${flowTargetURL}${path}`).toString();
    const response = await (requestGet ? requestGet(target) : context.request.get(target));
    if (!landing.matches(new URL(response.url())) || !landing.statusOk(response.status())) {
      throw new Error(`${path}: navigation CTA landed at ${response.url()} with ${response.status()}, expected ${landing.describe}`);
    }
    await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: false });
  } finally {
    await context.close();
  }
}

// Issue #711: /compare/ uses the same primary nav and direct login handoff.
// Issue #941: the Sign in link is gone and the CTA names GitHub, the entry
// every visitor actually takes.
async function assertCompareNavCta(browser, path) {
  const page = await newSmokePage(browser, { viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(`${targetURL}${path}`, { waitUntil: "load" });
    const cta = page.locator("[data-primary-nav] .nav-apply");
    if ((await cta.count()) !== 1) {
      throw new Error(`${path}: expected exactly one nav CTA, got ${await cta.count()}`);
    }
    await cta.scrollIntoViewIfNeeded();
    if (!(await cta.isVisible())) throw new Error(`${path}: nav CTA is not visible`);
    const text = (await cta.textContent()).trim();
    if (!text) throw new Error(`${path}: the nav CTA has no label`);
    const href = await cta.getAttribute("href");
    const expectedHref = path.startsWith("/zh/") ? "/zh/cloud/login" : "/cloud/login";
    if (href !== expectedHref) {
      throw new Error(`${path}: nav CTA href is ${JSON.stringify(href)}, expected ${JSON.stringify(expectedHref)}`);
    }
    await page.screenshot({ path: `${artifacts}/compare-nav-cta${path.replace(/\//g, "-")}.png`, fullPage: false });
  } finally {
    await page.close();
  }
}

// Issue #117: the Orca deep dive answers the first external positioning test
// in Orca's own category language, with every claim sourced and dated and the
// licence difference stated. Issue #1212 removed the pinned competitor quotes,
// the measured counts and the "Not verified" cell count — those are content,
// not contract. The licence names and the measurement date stay.
const orcaPages = {
  "/compare/orca/": {
    zh: "/zh/compare/orca/",
    licence: ["MIT", "AGPL-3.0", "Sustainable Use"],
    measured: "measured 2026-09-12",
  },
  "/zh/compare/orca/": {
    zh: "/compare/orca/",
    licence: ["MIT", "AGPL-3.0", "Sustainable Use"],
    measured: "实测于 2026-09-12",
  },
};

async function assertOrcaPage(browser, path, size, screenshot) {
  const claim = orcaPages[path];
  const page = await newSmokePage(browser, { viewport: size });
  const consoleErrors = [];
  const failedRequests = [];
  const isTelemetry = (url) => url.includes("cloudflareinsights.com");
  await page.route("**cloudflareinsights.com/**", (route) => route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } }));
  page.on("console", (message) => {
    if (message.type() === "error" && !isTelemetry(message.location().url) && !isTelemetry(message.text())) consoleErrors.push(`${message.location().url}: ${message.text()}`);
  });
  page.on("requestfailed", (request) => {
    if (!isTelemetry(request.url())) failedRequests.push(`${request.method()} ${request.url()}`);
  });

  await page.goto(`${targetURL}${path}`, { waitUntil: "networkidle" });
  const h1Count = await page.locator("h1").count();
  if (h1Count !== 1) throw new Error(`${path}: expected exactly one h1, got ${h1Count}`);
  const heroH1 = (await page.locator("h1").textContent()).replace(/\s+/g, " ").trim();
  if (!heroH1.includes("Orca")) {
    throw new Error(`${path}: h1 is ${JSON.stringify(heroH1)}, expected the Orca comparison`);
  }
  const text = (await page.locator("main").textContent()).replace(/\s+/g, " ");
  for (const term of claim.licence) {
    if (!text.includes(term)) throw new Error(`${path}: the licence section is missing ${JSON.stringify(term)}`);
  }
  if (!text.includes(claim.measured)) {
    throw new Error(`${path}: the measured counts carry no ${JSON.stringify(claim.measured)} date`);
  }
  // Issue #711 moved the language switch to the footer.
  const languageSwitch = page.locator(".site-footer .language a");
  if ((await languageSwitch.getAttribute("href")) !== claim.zh) {
    throw new Error(`${path}: language switch does not lead to ${claim.zh}`);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) throw new Error(`${path}: horizontal overflow of ${overflow}px at ${size.width}x${size.height}`);
  await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: false });
  if (consoleErrors.length || failedRequests.length) {
    throw new Error(`${path}: console errors=${JSON.stringify(consoleErrors)} failed requests=${JSON.stringify(failedRequests)}`);
  }
  await page.close();
}

// Issue #128: the CI-gates guide states the engine contract on the page and
// renders both complete workflow files. Issue #1212: the sentences quoted here
// are copy — the guide is checked for its sources, its cross links and the
// workflow snippets it publishes, not for the prose around them.
const ciGatesPages = {
  "/guides/ci-gates/": {
    zh: "/zh/guides/ci-gates/",
    workflowSnippets: ["name: ", "runs-on: ", "npx playwright test"],
    hrefs: [
      "https://github.com/orbi-build/orbi/blob/main/src/orbi/runner.py",
      "https://github.com/orbi-build/orbi/blob/main/src/orbi/release.py",
      "https://docs.github.com/en/rest/checks/runs",
    ],
    localHrefs: ["/cost/", "/cloud/"],
    verified: "verified 2026-09-12",
  },
  "/zh/guides/ci-gates/": {
    zh: "/guides/ci-gates/",
    workflowSnippets: ["name: ", "runs-on: ", "npx playwright test"],
    hrefs: [
      "https://github.com/orbi-build/orbi/blob/main/src/orbi/runner.py",
      "https://github.com/orbi-build/orbi/blob/main/src/orbi/release.py",
      "https://docs.github.com/en/rest/checks/runs",
    ],
    localHrefs: ["/zh/cost/", "/zh/cloud/"],
    verified: "核实于 2026-09-12",
  },
};

// Issue #177: the bootstrap evidence page is the inspectable entrance.
// Screenshots land in .orbi/ next to the other flows.
// The visitor must land on a page that explains Orbi builds Orbi and offers at
// least three public GitHub records as real <a href>, never the private repo.
// Issue #1212 removed the pinned sentences; the records, the kinds, the
// verification date and the cross links are what the page owes a visitor.
// Issue #1244: the newest three deliveries (October and November 2026) lead
// the list; the three September records stay below them.
const evidenceRecords = [
  "https://github.com/orbi-build/orbi/issues/2123",
  "https://github.com/orbi-build/orbi/pull/2124",
  "https://github.com/orbi-build/orbi/releases/tag/v0.7.38",
  "https://github.com/orbi-build/orbi/issues/2119",
  "https://github.com/orbi-build/orbi/pull/2122",
  "https://github.com/orbi-build/orbi/releases/tag/v0.7.37",
  "https://github.com/orbi-build/orbi/issues/2022",
  "https://github.com/orbi-build/orbi/pull/2023",
  "https://github.com/orbi-build/orbi/releases/tag/v0.7.29",
  "https://github.com/orbi-build/orbi/issues/852",
  "https://github.com/orbi-build/orbi/pull/854",
  "https://github.com/orbi-build/orbi/releases/tag/v0.5.5",
  "https://github.com/orbi-build/orbi/issues/842",
  "https://github.com/orbi-build/orbi/pull/845",
  "https://github.com/orbi-build/orbi/releases/tag/v0.5.4",
  "https://github.com/orbi-build/orbi/issues/825",
  "https://github.com/orbi-build/orbi/pull/830",
  "https://github.com/orbi-build/orbi/releases/tag/v0.5.3",
  "https://github.com/orbi-build/orbi/releases",
];
const evidencePages = {
  "/evidence/": {
    zh: "/zh/evidence/",
    hrefs: evidenceRecords,
    forbiddenHrefs: [
      "https://github.com/orbi-build/orbi-cloud",
    ],
    localHrefs: ["/cloud/"],
    verified: "verified 2026-11-08",
    homeEntry: "/",
    homeLink: "/evidence/",
  },
  "/zh/evidence/": {
    zh: "/evidence/",
    hrefs: evidenceRecords,
    forbiddenHrefs: [
      "https://github.com/orbi-build/orbi-cloud",
    ],
    localHrefs: ["/zh/cloud/"],
    verified: "核实于 2026-11-08",
    homeEntry: "/zh/",
    homeLink: "/zh/evidence/",
  },
};

async function assertEvidencePage(browser, path, size, screenshot) {
  const claim = evidencePages[path];
  const page = await newSmokePage(browser, { viewport: size });
  const consoleErrors = [];
  const failedRequests = [];
  const isTelemetry = (url) => url.includes("cloudflareinsights.com");
  await page.route("**cloudflareinsights.com/**", (route) => route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } }));
  page.on("console", (message) => {
    if (message.type() === "error" && !isTelemetry(message.location().url) && !isTelemetry(message.text())) consoleErrors.push(`${message.location().url}: ${message.text()}`);
  });
  page.on("requestfailed", (request) => {
    if (!isTelemetry(request.url())) failedRequests.push(`${request.method()} ${request.url()}`);
  });

  await page.goto(`${targetURL}${path}`, { waitUntil: "networkidle" });
  const h1Count = await page.locator("h1").count();
  if (h1Count !== 1) throw new Error(`${path}: expected exactly one h1, got ${h1Count}`);
  const heroH1 = (await page.locator("h1").textContent()).replace(/\s+/g, " ").trim();
  if (!heroH1) throw new Error(`${path}: the h1 is empty`);
  if (!(await page.title())) throw new Error(`${path}: the page has no title`);
  const text = (await page.locator("main").textContent()).replace(/\s+/g, " ");
  if (!text.includes(claim.verified)) {
    throw new Error(`${path}: the records carry no ${JSON.stringify(claim.verified)} date`);
  }
  if (text.toLowerCase().includes("apache")) {
    throw new Error(`${path}: invented or conflicting licence name Apache`);
  }
  for (const href of claim.hrefs) {
    if ((await page.locator(`main a[href="${href}"]`).count()) < 1) {
      throw new Error(`${path}: missing a public evidence link ${href}`);
    }
  }
  const evidenceLinks = await page.locator("main a[data-evidence]").evaluateAll((nodes) =>
    nodes.map((node) => ({ href: node.getAttribute("href"), kind: node.getAttribute("data-evidence") })),
  );
  // Issue #1244: six delivery rows, each carrying its own Issue, PR and
  // Release link (the releases ledger adds one more release-kind link).
  for (const [kind, expected] of [["issue", 6], ["pr", 6]]) {
    const got = evidenceLinks.filter((link) => link.kind === kind).length;
    if (got !== expected) throw new Error(`${path}: expected ${expected} ${kind} evidence links, got ${got}`);
  }
  const kinds = new Set(evidenceLinks.map((link) => link.kind));
  for (const kind of ["issue", "pr", "release"]) {
    if (!kinds.has(kind)) throw new Error(`${path}: missing a ${kind} evidence link`);
  }
  for (const href of claim.forbiddenHrefs) {
    if ((await page.locator(`a[href="${href}"]`).count()) !== 0) {
      throw new Error(`${path}: private repo must not be linked: ${href}`);
    }
  }
  for (const href of claim.localHrefs) {
    if ((await page.locator(`main a[href="${href}"]`).count()) < 1) {
      throw new Error(`${path}: missing the cross link ${href}`);
    }
  }
  const languageSwitch = page.locator(".site-footer .language a");
  if ((await languageSwitch.getAttribute("href")) !== claim.zh) {
    throw new Error(`${path}: language switch does not lead to ${claim.zh}`);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) throw new Error(`${path}: horizontal overflow of ${overflow}px at ${size.width}x${size.height}`);
  await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: false });
  if (consoleErrors.length || failedRequests.length) {
    throw new Error(`${path}: console errors=${JSON.stringify(consoleErrors)} failed requests=${JSON.stringify(failedRequests)}`);
  }
  await page.close();
}

async function assertHomeEvidenceEntry(browser, homePath, evidenceHref) {
  const page = await newSmokePage(browser, { viewport: { width: 1440, height: 900 } });
  try {
    // Do not wait for networkidle on a page with an autoplaying video.
    await page.goto(`${targetURL}${homePath}`, { waitUntil: "load" });
    const proof = page.locator('[data-cta="proof"]');
    if ((await proof.count()) !== 1) throw new Error(`${homePath}: expected one hero proof link`);
    if ((await proof.getAttribute("href")) !== evidenceHref) {
      throw new Error(`${homePath}: proof href is ${JSON.stringify(await proof.getAttribute("href"))}, expected ${evidenceHref}`);
    }
    const live = page.locator("#orbi-stats a.stats-evidence");
    if ((await live.count()) !== 1) throw new Error(`${homePath}: LIVE block missing the evidence entrance`);
    if ((await live.getAttribute("href")) !== evidenceHref) {
      throw new Error(`${homePath}: LIVE evidence href is ${JSON.stringify(await live.getAttribute("href"))}`);
    }
    await proof.click();
    const expected = evidenceHref.replace(/\/+$/, "");
    await page.waitForURL((url) => url.pathname.replace(/\/+$/, "") === expected);
    if ((await page.locator("h1").count()) !== 1) {
      throw new Error(`${homePath}: evidence page after click has no h1`);
    }
  } finally {
    await page.close();
  }
}

async function assertCiGatesPage(browser, path, size, screenshot) {
  const claim = ciGatesPages[path];
  const page = await newSmokePage(browser, { viewport: size });
  const consoleErrors = [];
  const failedRequests = [];
  const isTelemetry = (url) => url.includes("cloudflareinsights.com");
  await page.route("**cloudflareinsights.com/**", (route) => route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } }));
  page.on("console", (message) => {
    if (message.type() === "error" && !isTelemetry(message.location().url) && !isTelemetry(message.text())) consoleErrors.push(`${message.location().url}: ${message.text()}`);
  });
  page.on("requestfailed", (request) => {
    if (!isTelemetry(request.url())) failedRequests.push(`${request.method()} ${request.url()}`);
  });

  await page.goto(`${targetURL}${path}`, { waitUntil: "networkidle" });
  const h1Count = await page.locator("h1").count();
  if (h1Count !== 1) throw new Error(`${path}: expected exactly one h1, got ${h1Count}`);
  const heroH1 = (await page.locator("h1").textContent()).replace(/\s+/g, " ").trim();
  if (!heroH1) throw new Error(`${path}: the h1 is empty`);
  if (!(await page.title())) throw new Error(`${path}: the page has no title`);
  const heroText = (await page.locator("section.compare-hero").textContent()).replace(/\s+/g, " ");
  if ([...heroText.trim()].length < 40) {
    throw new Error(`${path}: the hero carries no claim: ${JSON.stringify(heroText)}`);
  }
  const text = (await page.locator("main").textContent()).replace(/\s+/g, " ");
  for (const snippet of claim.workflowSnippets) {
    if (!text.includes(snippet)) {
      throw new Error(`${path}: the guide does not render the workflow snippets: missing ${JSON.stringify(snippet)}`);
    }
  }
  if (!text.includes(claim.verified)) {
    throw new Error(`${path}: the sources carry no ${JSON.stringify(claim.verified)} date`);
  }
  for (const href of claim.hrefs) {
    if ((await page.locator(`main a[href="${href}"]`).count()) < 1) {
      throw new Error(`${path}: missing a link to the engine source ${href}`);
    }
  }
  for (const href of claim.localHrefs) {
    if ((await page.locator(`main a[href="${href}"]`).count()) < 1) {
      throw new Error(`${path}: missing the cross link ${href}`);
    }
  }
  // Issue #711: the footer language switch leads to the counterpart page.
  const languageSwitch = page.locator(".site-footer .language a");
  if ((await languageSwitch.getAttribute("href")) !== claim.zh) {
    throw new Error(`${path}: language switch does not lead to ${claim.zh}`);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) throw new Error(`${path}: horizontal overflow of ${overflow}px at ${size.width}x${size.height}`);
  await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: false });
  if (consoleErrors.length || failedRequests.length) {
    throw new Error(`${path}: console errors=${JSON.stringify(consoleErrors)} failed requests=${JSON.stringify(failedRequests)}`);
  }
  await page.close();
}

async function assertInstallCopiesOneLiner(browser, path) {
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"] });
  try {
    const page = await newSmokePage(context);
    await page.goto(`${targetURL}${path}`, { waitUntil: "load" });
    // Issue #1181: one copy button for every code block, so the install
    // command uses the shared .code-copy-btn the build writes.
    await page.locator(".install-block .code-copy-btn").first().click();
    // is-copied flips exactly when the write promise resolved, so the
    // clipboard read below cannot race the copy.
    await page.waitForFunction(() => document.querySelector(".install-block .code-copy-btn").classList.contains("is-copied"));
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    if (copied !== installCommand) {
      throw new Error(`${path}: copy button produced ${JSON.stringify(copied)}, expected ${JSON.stringify(installCommand)}`);
    }
    await page.close();
  } finally {
    await context.close();
  }
}

async function assertPublishedInstallScript(browser) {
  const context = await browser.newContext();
  try {
    const response = await context.request.get(`${targetURL}/install.sh`);
    if (response.status() !== 200) throw new Error(`/install.sh returned ${response.status()}`);
    const body = await response.text();
    if (!body.startsWith("#!/usr/bin/env bash") || !body.includes("orbi setup")) {
      throw new Error("/install.sh does not look like the orbi install script");
    }
    // Locally the served bytes must equal the published file; remotely the
    // drift check in CI owns the equality, so a shape check is enough.
    if (!process.env.BASE_URL) {
      const { readFile } = await import("node:fs/promises");
      if (body !== await readFile("public/install.sh", "utf8")) {
        throw new Error("/install.sh is not served from public/install.sh verbatim");
      }
    }
  } finally {
    await context.close();
  }
}

// Issue #1212: the legal pages are checked for one filled h1, the verified
// contact address and the footer's legal links — their headings are copy.
// Issue #1317 exports it with an injectable target (the same shape
// assertHomeCloudFlow already takes) so a test can drive this real check —
// including its console/requestfailed gate — against a stub page.
export async function assertLegalPage(
  browser,
  path,
  expectedAddress,
  size,
  screenshot,
  { baseURL = targetURL, artifactsDir = artifacts } = {},
) {
  const page = await newSmokePage(browser, { viewport: size });
  const errors = [];
  const failures = [];
  await page.route("**cloudflareinsights.com/**", (route) => route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } }));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("requestfailed", (request) => failures.push(request.url()));
  // Diagnosability (review of #1160): when this navigation never goes idle,
  // the timeout alone says nothing about which request was still open. Record
  // every request and its settlement so the failure names the culprit.
  const open = new Map();
  const seen = [];
  page.on("request", (request) => {
    open.set(request, `${request.resourceType()} ${request.url()}`);
    seen.push(`${request.resourceType()} ${request.url()}`);
  });
  page.on("requestfinished", (request) => open.delete(request));
  page.on("requestfailed", (request) => open.delete(request));
  try {
    const response = await page.goto(`${baseURL}${path}`, { waitUntil: "networkidle" }).catch((error) => {
      throw new Error(
        `${path} at ${size.width}px never went network-idle: ${error.message.split("\n")[0]}; `
        + `still open: ${JSON.stringify([...open.values()])}; `
        + `requests seen: ${JSON.stringify(seen)}; failures: ${JSON.stringify(failures)}`,
      );
    });
    if (!response || response.status() !== 200) {
      throw new Error(`${path} returned ${response?.status() ?? "no response"}`);
    }
    if ((await page.locator("h1").count()) !== 1) throw new Error(`${path}: expected exactly one h1`);
    if (!(await page.locator("h1").textContent()).trim()) throw new Error(`${path}: the h1 is empty`);
    const mainText = await page.locator("main").textContent();
    if (mainText.includes("__CLOUD_") || mainText.includes("__INCLUDED_")) {
      throw new Error(`${path}: pricing placeholder reached the rendered page`);
    }
    const contact = await page.locator(`main a[href="mailto:${expectedAddress}"]`).count();
    if (contact < 1) throw new Error(`${path}: verified ${expectedAddress} email is missing`);
    const legalHrefs = await page.locator(".site-footer nav:first-of-type a").evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("href"))
    );
    const prefix = path.startsWith("/zh/") ? "/zh" : "";
    for (const href of [`${prefix}/privacy/`, `${prefix}/terms/`, `${prefix}/support/`]) {
      if (!legalHrefs.includes(href)) throw new Error(`${path}: footer is missing ${href}`);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 1) throw new Error(`${path}: horizontal overflow ${overflow}px at ${size.width}px`);
    await page.screenshot({ path: `${artifactsDir}/${screenshot}`, fullPage: true });
    if (errors.length || failures.length) {
      throw new Error(`${path}: console errors=${JSON.stringify(errors)} failed requests=${JSON.stringify(failures)}`);
    }
  } finally {
    await page.close();
  }
}

// Issue #980: the support pages lead with the Telegram group — the invite
// corrected in Issue #554 — and keep the mail address as a backup only. The
// reader must be able to reach the group from the keyboard, and no contact
// entry may be clipped or overlap the next one at the acceptance widths.
async function assertSupportChannels(browser, path, expected, size, screenshot) {
  const invite = "https://t.me/+kJRTTpFGBRU0M2Y9";
  const page = await newSmokePage(browser, { viewport: size });
  const errors = [];
  const failures = [];
  await page.route("**cloudflareinsights.com/**", (route) => route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } }));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("requestfailed", (request) => failures.push(request.url()));
  try {
    const response = await page.goto(`${targetURL}${path}`, { waitUntil: "networkidle" });
    if (!response || response.status() !== 200) throw new Error(`${path} returned ${response?.status() ?? "no response"}`);
    const contact = page.locator('section[aria-labelledby="contact-title"]');
    const group = contact.locator(`a[href="${invite}"]`);
    await group.waitFor();
    const firstEntry = contact.locator("ul > li").first();
    if ((await firstEntry.locator(`a[href="${invite}"]`).count()) !== 1) {
      throw new Error(`${path}: the contact list does not start with the Telegram group ("${(await firstEntry.innerText()).trim()}")`);
    }
    const groupLabel = (await group.innerText()).trim();
    if (!groupLabel) throw new Error(`${path}: the Telegram group link has no label`);
    if ((await contact.locator(`a[href="${expected.backupHref}"]`).count()) !== 1) {
      throw new Error(`${path}: the backup mail link is missing from the contact list`);
    }
    const contactText = await contact.innerText();
    if (!contactText.includes(expected.backupHref.replace("mailto:", ""))) {
      throw new Error(`${path}: the mail address is not shown as text`);
    }
    const entries = await contact.locator("ul > li").evaluateAll((nodes) => nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom, height: rect.height, clientHeight: node.clientHeight, scrollHeight: node.scrollHeight };
    }));
    entries.forEach((entry, index) => {
      if (entry.height < 1) throw new Error(`${path}: contact entry ${index} has no height at ${size.width}px`);
      if (entry.scrollHeight > entry.clientHeight + 1) throw new Error(`${path}: contact entry ${index} is clipped at ${size.width}px`);
      const previous = entries[index - 1];
      if (previous && entry.top < previous.bottom - 1) throw new Error(`${path}: contact entry ${index} overlaps the entry above it`);
    });
    // Keyboard only: the group link has to be in the tab order, and the walk
    // is bounded so a page that never reaches it fails instead of spinning.
    let focused = false;
    for (let presses = 0; presses < 40 && !focused; presses += 1) {
      await page.keyboard.press("Tab");
      focused = await page.evaluate((selector) => Boolean(document.activeElement?.matches(selector)), `a[href="${invite}"]`);
    }
    if (!focused) throw new Error(`${path}: the Telegram group link is not reachable with Tab`);
    await page.screenshot({ path: `${artifacts}/${screenshot}`, fullPage: true });
    if (errors.length || failures.length) {
      throw new Error(`${path}: console errors=${JSON.stringify(errors)} failed requests=${JSON.stringify(failures)}`);
    }
  } finally {
    await page.close();
  }
}

async function main() {
  await mkdir(artifacts, { recursive: true });
  const server = process.env.BASE_URL ? null : await startServer();
  let browser;
  let cleanupPromise;
  const cleanup = () => {
    if (!cleanupPromise) {
      cleanupPromise = (async () => {
        try {
          if (browser) await browser.close();
        } finally {
          await stopServer(server);
        }
      })();
    }
    return cleanupPromise;
  };
  const onSignal = (signal) => {
    void cleanup()
      .then(() => process.exit(signal === "SIGINT" ? 130 : 143))
      .catch((error) => {
        console.error(`Failed to clean up after ${signal}:`, error.stack || error);
        process.exit(1);
      });
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  try {
    browser = await chromium.launch({
      ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
        ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
        : {}),
      headless: true,
    });
    await assertEngagementEndpoint(targetURL);
    await assertCloudLoginRedirect(targetURL);
    if (!process.env.BASE_URL) {
      await assertSubscriptionFlow(browser, "/evidence/", "Check your inbox and click the confirmation link to finish subscribing.", "That email address doesn't look right");
      await assertSubscriptionFlow(browser, "/zh/evidence/", "请到邮箱点确认链接，确认后就订阅好了。", "邮箱格式不对");
    }
    await assertPublishedInstallScript(browser);
    await assertInstallCopiesOneLiner(browser, "/");
    await assertHomepage(browser, "/", "/compare/", { width: 1440, height: 900 }, "homepage-en-desktop.png");
    await assertHomepage(browser, "/", "/compare/", { width: 390, height: 844 }, "homepage-en-mobile.png");
    await assertHomepage(browser, "/", "/compare/", { width: 360, height: 844 }, "homepage-en-narrow.png");
    await assertHomepage(browser, "/zh/", "/zh/compare/", { width: 1440, height: 900 }, "homepage-zh-desktop.png");
    await assertHomepage(browser, "/zh/", "/zh/compare/", { width: 390, height: 844 }, "homepage-zh-mobile.png");
    // Issue #711 removes the old nav dropdowns; the shared footer retains
    // their destinations and the language switch.
    await assertCampaignRefSurvivesHeroClick(browser);
    // Issue #259: first-screen geometry at the two sizes that decide the
    // fold — the 1366×768 laptop and the 390×844 phone.
    await assertHeroAboveFold(browser, "/", { width: 1366, height: 768 }, "hero-fold-en-laptop.png");
    // The same CTA geometry at the 1280x800 laptop size (Issue #259; the
    // viewport #1127 added for its badge).
    await assertHeroAboveFold(browser, "/", { width: 1280, height: 800 }, "hero-fold-en-1280x800.png");
    await assertHeroAboveFold(browser, "/", { width: 390, height: 844 }, "hero-fold-en-phone.png");
    await assertHeroAboveFold(browser, "/zh/", { width: 1366, height: 768 }, "hero-fold-zh-laptop.png");
    await assertHeroAboveFold(browser, "/zh/", { width: 390, height: 844 }, "hero-fold-zh-phone.png");
    // Issue #267: the single-column hero geometry at the breakpoint the
    // Issue reproduces (960×850, Z Fold 8 unfolded), both languages; the
    // 1080×960 shot watches the two-column layout just above the breakpoint
    // for regression. 1440×900 and 390×844 are shot by assertHomepage above.
    await assertHeroSingleColumn(browser, "/", { width: 960, height: 850 }, "hero-single-en-960.png");
    await assertHeroSingleColumn(browser, "/zh/", { width: 960, height: 850 }, "hero-single-zh-960.png");
    await assertHeroSingleColumn(browser, "/", { width: 1080, height: 960 }, "hero-two-en-1080.png");
    // Issue #262: the proof-loop video renders inside its container at the
    // laptop and phone widths the Issue names, with no horizontal scroll,
    // and the reduced-motion visitor gets the static poster.
    await assertProofLoop(browser, "/", { width: 1366, height: 768 }, "proof-loop-en-laptop.png");
    await assertProofLoop(browser, "/", { width: 390, height: 844 }, "proof-loop-en-phone.png");
    await assertProofLoop(browser, "/zh/", { width: 1366, height: 768 }, "proof-loop-zh-laptop.png");
    await assertProofLoop(browser, "/zh/", { width: 390, height: 844 }, "proof-loop-zh-phone.png");
    await assertProofLoopReducedMotion(browser, "/");
    await assertProofLoopReducedMotion(browser, "/zh/");
    const homepageCloudCtas = [
      ["cloud-start", '[data-cta="cloud-start"]'],
      ["midway-cloud", '[data-cta="midway-cloud"]'],
    ];
    // Issues #704/#712/#745 send the remaining hero and evidence CTAs
    // directly to the language-matching login handoff.
    for (const [label, selector] of homepageCloudCtas) {
      await assertHomeCloudFlow(browser, "/", { width: 1440, height: 900 }, `cloud-${label}-en.png`, selector);
      await assertHomeCloudFlow(browser, "/zh/", { width: 1440, height: 900 }, `cloud-${label}-zh.png`, selector);
    }
    await assertHomeCloudFlow(browser, "/", { width: 1440, height: 900 }, "cloud-nav-en-desktop.png");
    await assertHomeCloudFlow(browser, "/", { width: 390, height: 844 }, "cloud-nav-en-mobile.png");
    await assertHomeCloudFlow(browser, "/zh/", { width: 1440, height: 900 }, "cloud-nav-zh-desktop.png");
    await assertHomeCloudFlow(browser, "/zh/", { width: 390, height: 844 }, "cloud-nav-zh-mobile.png");
    // Issue #97: both Cloud pages, both languages, phone and desktop widths.
    await assertCloudPage(browser, "/cloud/", { width: 1440, height: 900 }, "cloud-en-desktop.png");
    await assertCloudPage(browser, "/cloud/", { width: 390, height: 844 }, "cloud-en-mobile.png");
    await assertCloudPage(browser, "/zh/cloud/", { width: 1440, height: 900 }, "cloud-zh-desktop.png");
    await assertCloudPage(browser, "/zh/cloud/", { width: 390, height: 844 }, "cloud-zh-mobile.png");
    await assertProofLoopReducedMotion(browser, "/cloud/");
    await assertProofLoopReducedMotion(browser, "/zh/cloud/");
    // Issues #107/#742: both pricing cards' trial buttons land at the same
    // language-matching login contract.
    await assertCtaLandsAtEndpoint(browser, "/cloud/", [
      ["Solo trial", 'a[data-cta="pricing-solo-trial"][href="/cloud/login"]'],
      ["Pro trial", 'a[data-cta="pricing-pro-trial"][href="/cloud/login"]'],
    ]);
    await assertCtaLandsAtEndpoint(browser, "/zh/cloud/", [
      ["Solo trial", 'a[data-cta="pricing-solo-trial"][href="/zh/cloud/login"]'],
      ["Pro trial", 'a[data-cta="pricing-pro-trial"][href="/zh/cloud/login"]'],
    ]);
    // Issue #287: all policy/support URLs render at the acceptance widths in
    // both languages, without browser errors or horizontal overflow.
    const legalPages = [
      ["/privacy/", "privacy@orbi.build", "privacy-en"],
      ["/terms/", "support@orbi.build", "terms-en"],
      ["/support/", "support@orbi.build", "support-en"],
      ["/zh/privacy/", "privacy@orbi.build", "privacy-zh"],
      ["/zh/terms/", "support@orbi.build", "terms-zh"],
      ["/zh/support/", "support@orbi.build", "support-zh"],
    ];
    for (const [path, address, name] of legalPages) {
      await assertLegalPage(browser, path, address, { width: 1440, height: 900 }, `${name}-desktop.png`);
      await assertLegalPage(browser, path, address, { width: 390, height: 844 }, `${name}-mobile.png`);
    }
    // Issue #980: Telegram first and email as the backup, read and reached
    // with the keyboard, on the support pages in both languages.
    const supportChannels = [
      ["/support/", { backupHref: "mailto:support@orbi.build" }, "support-en"],
      ["/zh/support/", { backupHref: "mailto:support@orbi.build" }, "support-zh"],
    ];
    for (const [path, expected, name] of supportChannels) {
      await assertSupportChannels(browser, path, expected, { width: 1440, height: 900 }, `${name}-contact-desktop.png`);
      await assertSupportChannels(browser, path, expected, { width: 390, height: 844 }, `${name}-contact-mobile.png`);
    }
    // Issue #90: both cost pages, both languages, phone and desktop widths.
    // Issue #118: the two languages' rendered sample sizes must agree — the
    // page's whole credibility is that the numbers reconcile.
    const costEnN = await assertCostPage(browser, "/cost/", { width: 1440, height: 900 }, "cost-en-desktop.png");
    await assertCostPage(browser, "/cost/", { width: 390, height: 844 }, "cost-en-mobile.png");
    const costZhN = await assertCostPage(browser, "/zh/cost/", { width: 1440, height: 900 }, "cost-zh-desktop.png");
    await assertCostPage(browser, "/zh/cost/", { width: 390, height: 844 }, "cost-zh-mobile.png");
    if (costEnN !== costZhN) {
      throw new Error(`cost pages disagree on the sample size: /cost/ shows n=${costEnN}, /zh/cost/ shows n=${costZhN}`);
    }
    // Issue #89: both compare indexes, both languages, phone and desktop widths.
    await assertCompareMatrix(browser, "/compare/", { width: 1440, height: 900 }, "compare-en-desktop.png");
    await assertCompareMatrix(browser, "/compare/", { width: 390, height: 844 }, "compare-en-mobile.png");
    await assertCompareMatrix(browser, "/zh/compare/", { width: 1440, height: 900 }, "compare-zh-desktop.png");
    await assertCompareMatrix(browser, "/zh/compare/", { width: 390, height: 844 }, "compare-zh-mobile.png");
    // Issue #170: /compare/ is a buyer-decision hop. The nav CTA must be the
    // same Cloud login as every other page, not Apply — a silent /apply
    // still 200s, so the funnel would break without a 404.
    await assertCompareNavCta(browser, "/compare/");
    await assertCompareNavCta(browser, "/zh/compare/");
    // assertCompareNavCta checks the language-specific direct-login href;
    // assertHomeCloudFlow above verifies the same nav handoff lands correctly.
    // Issue #117: the Orca deep dive, both languages, phone and desktop widths.
    await assertOrcaPage(browser, "/compare/orca/", { width: 1440, height: 900 }, "compare-orca-en-desktop.png");
    await assertOrcaPage(browser, "/compare/orca/", { width: 390, height: 844 }, "compare-orca-en-mobile.png");
    await assertOrcaPage(browser, "/zh/compare/orca/", { width: 1440, height: 900 }, "compare-orca-zh-desktop.png");
    await assertOrcaPage(browser, "/zh/compare/orca/", { width: 390, height: 844 }, "compare-orca-zh-mobile.png");
    // Issue #128: the CI-gates guide, both languages, phone and desktop widths.
    await assertCiGatesPage(browser, "/guides/ci-gates/", { width: 1440, height: 900 }, "ci-gates-en-desktop.png");
    await assertCiGatesPage(browser, "/guides/ci-gates/", { width: 390, height: 844 }, "ci-gates-en-mobile.png");
    await assertCiGatesPage(browser, "/zh/guides/ci-gates/", { width: 1440, height: 900 }, "ci-gates-zh-desktop.png");
    await assertCiGatesPage(browser, "/zh/guides/ci-gates/", { width: 390, height: 844 }, "ci-gates-zh-mobile.png");
    // Issue #169: evidence page, both languages, phone and desktop.
    await assertEvidencePage(browser, "/evidence/", { width: 1440, height: 900 }, "evidence-en-desktop.png");
    await assertEvidencePage(browser, "/evidence/", { width: 390, height: 844 }, "evidence-en-mobile.png");
    await assertEvidencePage(browser, "/zh/evidence/", { width: 1440, height: 900 }, "evidence-zh-desktop.png");
    await assertEvidencePage(browser, "/zh/evidence/", { width: 390, height: 844 }, "evidence-zh-mobile.png");
    const assetContext = await browser.newContext();
    try {
      const legalPaths = ["/privacy/", "/terms/", "/support/", "/zh/privacy/", "/zh/terms/", "/zh/support/"];
      for (const path of [...deepDives, "/zh/compare/orca/", "/cloud/", "/zh/cloud/", "/zh/compare/", "/cost/", "/zh/cost/", "/guides/ci-gates/", "/zh/guides/ci-gates/", "/evidence/", "/zh/evidence/", ...legalPaths]) {
        const response = await assetContext.request.get(`${targetURL}${path}`);
        if (response.status() !== 200) throw new Error(`${path} returned ${response.status()}`);
      }
      const sitemap = await (await assetContext.request.get(`${targetURL}/sitemap.xml`)).text();
      for (const href of [...deepDives, "/cloud/", "/zh/cloud/", "/cost/", "/zh/cost/", "/guides/ci-gates/", "/zh/guides/ci-gates/", "/evidence/", "/zh/evidence/", ...legalPaths]) {
        if (!sitemap.includes(`https://orbi.build${href}"`)) throw new Error(`sitemap.xml is missing https://orbi.build${href}`);
      }
    } finally {
      await assetContext.close();
    }
    const page = await newSmokePage(browser, { viewport: { width: 390, height: 844 } });
    const errors = [];
    const failures = [];
    // Issue #585: pages must not request Google Fonts at all, so it is no
    // longer allowed for here — a request would surface as a failure.
    const isTelemetry = (url) => url.includes("cloudflareinsights.com");
    await page.route("**cloudflareinsights.com/**", (route) => route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } }));
    if (!process.env.BASE_URL) {
      await page.route("**/stats", (route) => route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ repos: {
          orbi: { started: "2025-01-01T00:00:00Z", issues_closed: 1, prs_merged: 1, releases: 1, stars: 1, star_history: [] },
          "orbi-website": { started: "2025-01-01T00:00:00Z", issues_closed: 1, prs_merged: 1, releases: 0, stars: 0, star_history: [], deploys: 1 },
          "orbi-cloud": null,
        } }),
      }));
    }
    page.on("console", (message) => { if (message.type() === "error" && !isTelemetry(message.location().url) && !isTelemetry(message.text())) errors.push(`${message.location().url}: ${message.text()}`); });
    page.on("requestfailed", (request) => { if (!isTelemetry(request.url())) failures.push(request.url()); });
    await page.goto(`${targetURL}/compare/`, { waitUntil: "networkidle" });
    await assertFooterDeepDives(page, "/compare/");
    // Issue #1212: the deep-dive entry is followed by its destination, not by
    // its anchor wording.
    await page.locator('.site-footer .footer-compare a[href="/compare/cursor/"]').click();
    await page.waitForLoadState("networkidle");
    if (new URL(page.url()).pathname !== "/compare/cursor/") throw new Error(`detail route: ${page.url()}`);
    await assertFooterDeepDives(page, "/compare/cursor/");
    // Issue #519: the switch link's accessible name comes from aria-label.
    const languageSwitch = page.locator('.site-footer a[aria-label="简体中文"]');
    if ((await languageSwitch.count()) !== 1 || (await languageSwitch.getAttribute("href")) !== "/zh/compare/cursor/") {
      throw new Error("detail language switch is wrong");
    }
    if ((await page.locator("h1").count()) !== 1) throw new Error("detail route: expected exactly one h1");
    if (!(await page.locator("h1").textContent()).includes("Cursor")) {
      throw new Error(`detail route: unexpected h1 ${JSON.stringify(await page.locator("h1").textContent())}`);
    }
    await page.screenshot({ path: `${artifacts}/comparison-cursor.png`, fullPage: false });
    if (errors.length || failures.length) throw new Error(`comparison page errors=${JSON.stringify(errors)} failed=${JSON.stringify(failures)}`);
    await page.close();
  } finally {
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
    await cleanup();
  }
}

// Run only when executed directly, so vitest can import the contract helpers
// above without starting the browser or the local server.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error.stack || error);
    process.exitCode = 1;
  });
}
