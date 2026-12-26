import { describe, expect, it } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import pricing from "../src/pricing.json";
import { handleFetch } from "../src/worker.js";
import { allInPerDelivery, foundingDiscountNote, paidPriceReplacements } from "../src/pricing-tokens.js";

const PUBLIC_DIR = fileURLToPath(new URL("../public/", import.meta.url));
const SITE_DIR = fileURLToPath(new URL("../site/", import.meta.url));
const SITE_PAGES_DIR = fileURLToPath(new URL("../site/pages/", import.meta.url));
const SRC_DIR = fileURLToPath(new URL("../src/", import.meta.url));
const TOKEN = pricing.monthlyUsdToken;
const USD = String(pricing.cloudMonthlyUsd);
const SOLO_USD = String(pricing.soloMonthlyUsd);
const SOLO_ANNUAL_USD = String(pricing.soloAnnualUsd);
const PRO_ANNUAL_USD = String(pricing.proAnnualUsd);
const SOLO_ANNUAL_MONTHLY_USD = String(pricing.soloAnnualMonthlyUsd);
const PRO_ANNUAL_MONTHLY_USD = String(pricing.proAnnualMonthlyUsd);
const SOLO_ANNUAL_SAVINGS_PERCENT = String(pricing.soloAnnualSavingsPercent);
const PRO_ANNUAL_SAVINGS_PERCENT = String(pricing.proAnnualSavingsPercent);
const ANNUAL_SAVINGS_PERCENT = String(pricing.annualSavingsPercent);
const FOUNDING_PARTNER_LIMIT = String(pricing.foundingPartnerLimit);
const FOUNDING_PARTNER_REMAINING = String(pricing.foundingPartnerRemaining);
const FOUNDING_PROMO_CODE = pricing.foundingPromoCode;
// Issue #1281: the Worker appends this to every /api/checkout href while
// founding places remain, so the price Stripe shows is the founding price the
// card shows. The href is HTML, so the separator ships escaped.
const FOUNDING_PROMO_QUERY = `&amp;promo=${FOUNDING_PROMO_CODE}`;
// Hoisted so a test that shadows `pricing` with a page section can still name
// the token.
const FOUNDING_PROMO_QUERY_TOKEN = pricing.foundingPromoQueryToken;
const FREE_TRIAL_DAYS = String(pricing.freeTrialDays);
const FREE_TRIAL_DAYS_TOKEN = pricing.freeTrialDaysToken;
const FREE_TRIAL_TOKEN = pricing.freeTrialCopyToken;
const MEASURED_SMALL_REPOSITORY_DELIVERY_RANGE = pricing.measuredSmallRepositoryDeliveryRange;
const MEASURED_SMALL_REPOSITORY_DELIVERY_RANGE_TOKEN = pricing.measuredSmallRepositoryDeliveryRangeToken;
const MEASURED_SOLO_REPOSITORY_DELIVERY_RANGE = pricing.measuredSoloRepositoryDeliveryRange;
const MEASURED_SOLO_REPOSITORY_DELIVERY_RANGE_TOKEN = pricing.measuredSoloRepositoryDeliveryRangeToken;
const MEASURED_LARGE_CODEBASE_DELIVERIES = String(pricing.measuredLargeCodebaseDeliveries);
const MEASURED_LARGE_CODEBASE_DELIVERIES_TOKEN = pricing.measuredLargeCodebaseDeliveriesToken;
const MEASURED_SOLO_LARGE_CODEBASE_DELIVERIES = String(pricing.measuredSoloLargeCodebaseDeliveries);
const MEASURED_SOLO_LARGE_CODEBASE_DELIVERIES_TOKEN = pricing.measuredSoloLargeCodebaseDeliveriesToken;
const MEASURED_SNAPSHOT_DELIVERIES = String(pricing.measuredSnapshotDeliveries);
const MEASURED_SNAPSHOT_DELIVERIES_TOKEN = pricing.measuredSnapshotDeliveriesToken;

// The pages whose price mentions the Issue pins (originally 12 across the two
// cloud pages; #99 added the homepage card and the cost tables since). Every
// carrier that shows the monthly price must ship the token, not a literal.
const PRICE_PAGES = [
  "index.html",
  "zh/index.html",
  "cloud/index.html",
  "zh/cloud/index.html",
  "cost/index.html",
  "zh/cost/index.html",
];

// Issue #138: the included token quota rides the same seam. The same six
// pages carry every quota mention, so the token-page set is identical.
const TOKENS = pricing.includedTokensToken;
const TOKENS_LABEL = String(pricing.includedTokensLabel);
const SOLO_TOKENS_LABEL = String(pricing.soloIncludedTokensLabel);
const TOKEN_PAGES = PRICE_PAGES;
const CLOUD_PAGES = ["cloud/index.html", "zh/cloud/index.html"];

// An included-quota literal: a round token count sitting next to the word
// "token" ("2B tokens", "2 billion tokens", "1.2B tokens", "20 亿 token" —
// the exact forms the 2B-vs-3 亿 drift of website#137 shipped). Two kinds of
// number+token text stay allowed:
//   - measured usage figures, written as decimal M ("mean 4.74M tokens per
//     delivery", "max observed, 37.6M tokens"): a drift quota is round, so
//     the M-unit branch only matches integers (the lookbehind keeps a
//     decimal fraction's tail like ".74M" from matching);
//   - measured figures without a unit word ("2,220,637 tokens").
// The overage unit price ("$0.10 per 1M tokens") is deliberately NOT exempted:
// since website#137 the plan promises no per-token overage billing, so that
// form must trip the gate if it ever ships again.
function quotaLiterals(html) {
  return [...html.matchAll(
    /(?<![\d.])(\d+(?:\.\d+)?)\s*(?:billion|b|亿)\s*tokens?|(?<![\d.])(\d+)\s*m\s*tokens?/gi,
  )].map((match) => ({ literal: match[0], index: match.index }));
}

// "$79" as OUR monthly price, not as a substring of another figure ($790,
// $7,900) or of unrelated content (hex tokens, Anthropic's $15 on the
// managed-agents page). A digit or comma right after the value disqualifies.
// The JSON-LD carrier states the price without a currency sign, so its
// `"price": "…"` form counts too.
function literalPrice(value) {
  return new RegExp(`\\$${value}(?![\\d,])|"(?:price|highPrice)":\\s*"${value}"`, "g");
}

// A "$79" without the US prefix: the cost tables used to write the monthly
// price that way while every other carrier wrote "US$79" (Issue #102), and
// the fork made any text-based price check misfire. One prefix site-wide,
// and it is the one the meta/JSON-LD carriers already use.
function barePrice(value) {
  return new RegExp(`(?<!US)\\$${value}(?![\\d,])`, "g");
}

async function listHtmlFiles(dir = PUBLIC_DIR) {
  const files = await Promise.all(
    (await readdir(dir, { withFileTypes: true })).map(async (entry) => {
      const path = `${dir}${entry.name}`;
      if (entry.isDirectory()) return listHtmlFiles(`${path}/`);
      return entry.name.endsWith(".html") ? [path] : [];
    }),
  );
  return files.flat();
}

// Acceptance 2 (Issue #1351): every text file the retired per-delivery
// wording could hide in — page sources, llms prose, worker copy, built pages.
const TEXT_EXTENSIONS = new Set([".html", ".md", ".txt", ".json", ".js", ".mjs", ".xml", ".css"]);

async function listTextFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const path = `${dir}${entry.name}`;
      if (entry.isDirectory()) return listTextFiles(`${path}/`);
      return TEXT_EXTENSIONS.has(extname(entry.name)) ? [path] : [];
    }),
  );
  return files.flat();
}

async function rawPage(relativePath) {
  return readFile(`${PUBLIC_DIR}${relativePath}`, "utf8");
}

// The real serving path: the shipped bytes go through handleFetch exactly as
// production serves them, with Cloud login configured (production and beta
// both do — the CTA rewrite stays off there).
function serve(raw, path) {
  return handleFetch(new Request(`https://orbi.build${path}`), {
    CLOUD_LOGIN_URL: "https://beta.orbi.build/api/login",
    ASSETS: {
      fetch: () =>
        Promise.resolve(
          new Response(raw, { headers: { "Content-Type": "text/html; charset=utf-8", Etag: '"asset-1"' } }),
        ),
    },
  });
}

describe("Cloud monthly price constant (Issue #102)", () => {
  it("ships every price occurrence as the token, never as a literal", async () => {
    // Issue #138 widened the scan to the sources: public/ is a build of
    // site/pages/, but the gate reads both trees so a literal is caught no
    // matter which one it was typed into.
    for (const dir of [SITE_PAGES_DIR, PUBLIC_DIR]) {
      for (const path of await listHtmlFiles(dir)) {
        // Comparison pages may contain verified competitor prices as
        // literals (Issue #540 retired the per-column guard tests).
        if (path.includes("/compare/")) continue;
        const raw = await readFile(path, "utf8");
        expect(raw.match(literalPrice(USD)), path).toBeNull();
        expect(raw.match(new RegExp(`"price":\\s*"${USD}"`)), path).toBeNull();
      }
    }
    for (const relativePath of PRICE_PAGES) {
      expect(await rawPage(relativePath), relativePath).toContain(TOKEN);
    }
  });

  it("serves the constant into every carrier through the real Worker path", async () => {
    for (const relativePath of PRICE_PAGES) {
      const response = await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`);
      const body = await response.text();
      expect(body, relativePath).not.toContain(TOKEN);
      expect(body.match(literalPrice(USD)), relativePath).not.toBeNull();
      // A rewritten body is a new representation: the asset file's validators
      // must not answer conditional requests for it.
      expect(response.headers.get("etag"), relativePath).toBeNull();
    }
  });

  it("shows one currency prefix for the monthly price on every served page", async () => {
    for (const path of await listHtmlFiles()) {
      const relativePath = path.slice(PUBLIC_DIR.length);
      const response = await serve(await readFile(path, "utf8"), `/${relativePath}`);
      const body = await response.text();
      expect(body.match(barePrice(USD)), relativePath).toBeNull();
    }
  });

  it("keeps the JSON-LD offers valid and priced at both plan constants", async () => {
    for (const relativePath of ["cloud/index.html", "zh/cloud/index.html"]) {
      const response = await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`);
      const body = await response.text();
      const scripts = [...body.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => m[1]);
      expect(scripts.length, relativePath).toBeGreaterThan(0);
      const offers = scripts.flatMap((script) => {
        const data = JSON.parse(script); // throws if the substitution broke the structure
        return (data["@graph"] ?? [data]).filter((node) => node["@type"] === "AggregateOffer");
      });
      // Issue #1237: the offers publish the price the visitor pays (founding
      // 50% while places remain), never a list price the card contradicts.
      const paid = paidPriceReplacements(pricing);
      const paidSolo = paid[pricing.soloPaidMonthlyUsdToken];
      const paidPro = paid[pricing.proPaidMonthlyUsdToken];
      expect(offers, relativePath).toHaveLength(1);
      expect(offers[0].lowPrice, relativePath).toBe(paidSolo);
      expect(offers[0].highPrice, relativePath).toBe(paidPro);
      expect(offers[0].offers.map(({ price }) => price), relativePath).toEqual([paidSolo, paidPro]);
      expect(offers[0].description, relativePath).toContain(relativePath.startsWith("zh/") ? "永久 5 折" : "50% off forever");
      // website#145: the aggregate description is what search engines and LLMs
      // scrape — it must carry the rendered quota label, never the token or
      // a stale literal.
      expect(offers[0].description, relativePath).toContain(TOKENS_LABEL);
      expect(offers[0].description, relativePath).not.toContain(TOKENS);
    }
  });

});

// Issue #1216 / #1792 / #1797: the first-subscription refund stopped being a
// per-page promise. The terms pages use the shared sentence token from
// pricing.json; the homepage and Cloud pricing notes carry the Issue #1797
// wording (example task first, then the subscription refund) with the day
// count still filled from pricing.json. No other product page states its own
// trial or no-card terms. Blog articles under content/blog/ are dated writing,
// not product pages: the scans below read the built non-blog pages and the
// product articles that carry the pricing sentence, never the dated archive.
describe("first-subscription refund copy (Issues #1216, #1792, #1797)", () => {
  const EN = `${FREE_TRIAL_DAYS}-day full refund`;
  const ZH = `${FREE_TRIAL_DAYS} 天内全额退款`;
  const NOTE_EN = `One example task is free. Work in your own repository needs a subscription, with a full refund within ${FREE_TRIAL_DAYS} days of your first one.`;
  const NOTE_ZH = `示例任务免费做一次。在自己的仓库开工要订阅，首次订阅 ${FREE_TRIAL_DAYS} 天内不满意，全额退款。`;
  const ALLOWED = {
    "index.html": { note: "pricing-summary-trial", copy: NOTE_EN },
    "zh/index.html": { note: "pricing-summary-trial", copy: NOTE_ZH },
    "cloud/index.html": { note: "pricing-trial-note", copy: NOTE_EN },
    "zh/cloud/index.html": { note: "pricing-trial-note", copy: NOTE_ZH },
    "terms/index.html": { copy: EN },
    "zh/terms/index.html": { copy: ZH },
  };
  const RETIRED = [
    "merged pull requests free",
    "个合并的 PR 免费",
    "free deliveries",
    "免费次数",
    "deliveries free",
    "3-delivery",
    "FREE_DELIVERY_ALLOWANCE",
    "免费试 3 次",
  ];
  const isBlog = (path) => path.includes("/blog/");

  it("defines the sentence once, with the refund days filled from pricing.json", () => {
    expect(pricing.freeTrialDays).toBe(14);
    expect(pricing.freeTrialCopy.replace(FREE_TRIAL_DAYS_TOKEN, FREE_TRIAL_DAYS)).toBe(EN);
    expect(pricing.freeTrialCopyZh.replace(FREE_TRIAL_DAYS_TOKEN, FREE_TRIAL_DAYS)).toBe(ZH);
  });

  it("carries the wording tokens on the pricing notes and terms pages, nowhere else", async () => {
    for (const dir of [SITE_PAGES_DIR, PUBLIC_DIR]) {
      for (const [relativePath, expected] of Object.entries(ALLOWED)) {
        const html = await readFile(`${dir}${relativePath}`, "utf8");
        if (expected.note) {
          expect(html.split(FREE_TRIAL_DAYS_TOKEN).length - 1, `${dir}${relativePath}: day token`).toBe(1);
          expect(html.split(pricing.freeTrialCopyToken).length - 1, `${dir}${relativePath}: sentence token`).toBe(0);
        } else {
          expect(html.split(pricing.freeTrialCopyToken).length - 1, `${dir}${relativePath}: sentence token`).toBe(1);
        }
        expect(html, `${dir}${relativePath}: no literal copy`).not.toContain(expected.copy);
      }
      const allowed = new Set(Object.keys(ALLOWED).map((relativePath) => `${dir}${relativePath}`));
      for (const path of await listHtmlFiles(dir)) {
        if (allowed.has(path) || isBlog(path)) continue;
        const html = await readFile(path, "utf8");
        expect(html, `${path}: sentence token`).not.toContain(pricing.freeTrialCopyToken);
        for (const old of [`${FREE_TRIAL_DAYS}-day free trial`, `免费试用 ${FREE_TRIAL_DAYS} 天`]) {
          expect(html, `${path}: ${old}`).not.toContain(old);
        }
      }
    }
  });

  it("renders the one wording through the real Worker path, next to the pricing notes", async () => {
    for (const [relativePath, expected] of Object.entries(ALLOWED)) {
      const response = await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`);
      const body = await response.text();
      expect(body, relativePath).not.toContain(pricing.freeTrialCopyToken);
      expect(body, relativePath).not.toContain(FREE_TRIAL_DAYS_TOKEN);
      expect(body.split(expected.copy).length - 1, `${relativePath}: sentence count`).toBe(1);
      if (expected.note) {
        const note = body.match(new RegExp(`<p class="${expected.note}">[\\s\\S]*?</p>`))?.[0] ?? "";
        expect(note, `${relativePath}: the sentence lives in the pricing note`).toContain(expected.copy);
      }
    }
  });

  // Acceptance 1: no trial term next to the homepage and Cloud buttons.
  it("states no trial term beside the homepage and Cloud CTAs", async () => {
    for (const relativePath of ["index.html", "zh/index.html", "cloud/index.html", "zh/cloud/index.html"]) {
      const body = await (await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`)).text();
      const note = body.match(/<p class="hero-cta-note">[\s\S]*?<\/p>/)?.[0] ?? "";
      expect(note, `${relativePath}: hero CTA note`).toBeTruthy();
      expect(note, `${relativePath}: hero CTA note`).not.toContain(FREE_TRIAL_TOKEN);
      expect(note, `${relativePath}: hero CTA note`).not.toContain(FREE_TRIAL_DAYS_TOKEN);
      expect(note, `${relativePath}: hero CTA note`).not.toMatch(/[0-9]/);
      const blocks = [
        note,
        ...(body.match(/<div class="pricing-card-actions">[\s\S]*?<\/div>/g) ?? []),
        ...(body.match(/<div class="cta-row">[\s\S]*?<\/div>/g) ?? []),
      ];
      for (const block of blocks) {
        expect(block, `${relativePath}: no trial term beside a CTA`).not.toContain(FREE_TRIAL_TOKEN);
        expect(block, `${relativePath}: no trial term beside a CTA`).not.toContain(FREE_TRIAL_DAYS_TOKEN);
        // Issue #1281: the checkout href carries the promo code (FOUNDING50),
        // so the term check reads the block without its hrefs.
        expect(block.replace(/href="[^"]*"/g, ""), `${relativePath}: no term beside a CTA`).not.toMatch(/[0-9]/);
      }
    }
  });

  // Acceptance 2: the retired per-delivery rule must not survive in the copy
  // the build ships as product text — the page sources, the llms prose, the
  // Worker's copy table and every built non-blog page.
  //
  // Dated blog articles stay out, which is the scope Issue #1216 set and the
  // repository still keeps: the newsletter archive republishes each issue
  // verbatim (Issue #1405) and says so in its own lead — "Prices, free
  // allowances and screens are as of that day; see Orbi Cloud for how things
  // stand now" — so an archived issue states what was true the day it was
  // sent, not what the product promises today. Rewriting those originals is a
  // decision for the archive's own ticket, not this one. The two articles
  // this ticket rewrites are checked by name below.
  it("ships none of the retired per-delivery phrases in the page sources, the Worker copy or the non-blog build", async () => {
    for (const root of [SITE_DIR, SRC_DIR, PUBLIC_DIR]) {
      for (const path of await listTextFiles(root)) {
        if (isBlog(path)) continue;
        const text = await readFile(path, "utf8");
        for (const phrase of RETIRED) expect(text, `${path}: ${phrase}`).not.toContain(phrase);
      }
    }
  });

  // Issue #1792: the two product articles that explained the trial now state
  // the subscription-first rule and link the refund terms.
  it("states the first-subscription refund, not a free trial, in the two articles that explained it", async () => {
    for (const [relativePath, expected] of Object.entries({
      "blog/write-a-request": {
        copy: `full refund within ${FREE_TRIAL_DAYS} days`,
        links: ["https://cloud-docs.orbi.build/limits-and-quotas", "/terms/#refund"],
      },
      "zh/blog/write-a-request": {
        copy: `${FREE_TRIAL_DAYS} 天内可全额退款`,
        links: ["https://cloud-docs.orbi.build/zh/limits-and-quotas", "/zh/terms/#refund"],
      },
      "blog/watch-the-six-steps": { copy: `full refund within ${FREE_TRIAL_DAYS} days`, links: ["/terms/#refund"] },
      "zh/blog/watch-the-six-steps": { copy: `${FREE_TRIAL_DAYS} 天内可全额退款`, links: ["/zh/terms/#refund"] },
    })) {
      const body = await (await serve(await rawPage(`${relativePath}/index.html`), `/${relativePath}/`)).text();
      expect(body, `${relativePath}: sentence token`).not.toContain(FREE_TRIAL_TOKEN);
      expect(body, `${relativePath}: day token`).not.toContain(FREE_TRIAL_DAYS_TOKEN);
      expect(body, `${relativePath}: the served sentence`).toContain(expected.copy);
      expect(body, `${relativePath}: no free trial promise`).not.toMatch(/free trial|免费试用/);
      for (const phrase of RETIRED) expect(body, `${relativePath}: ${phrase}`).not.toContain(phrase);
      for (const link of expected.links) {
        expect(body, `${relativePath}: ${link} link`).toContain(`href="${link}"`);
      }
    }
  });
});

describe("Cloud pricing trial integration (Issue #742)", () => {
  const pricingPages = [
    ["cloud/index.html", { login: "/cloud/login" }],
    ["zh/cloud/index.html", { login: "/zh/cloud/login" }],
  ];

  // Issue #1212: the labels, the trial sentence and the "subscribe" wording
  // are copy. What the cards must carry is the structure the funnel depends
  // on: two cards, a trial action per paid tier pointing at the login
  // handoff, and interval-aware checkout links.
  it("renders two paid cards with integrated trial actions and interval-aware subscriptions", async () => {
    for (const [relativePath, expected] of pricingPages) {
      const html = await readFile(`${SITE_PAGES_DIR}${relativePath}`, "utf8");
      const pricing = html.match(/<section id="pricing"[\s\S]*?<\/section>\n\s*<section class="compare-section shell" aria-labelledby="cost-title">/)?.[0];
      expect(pricing, relativePath).toBeDefined();
      expect(pricing, relativePath).toContain(FREE_TRIAL_DAYS_TOKEN);
      expect(pricing.match(/<article class="pricing-card/g), relativePath).toHaveLength(2);

      const cards = [...pricing.matchAll(/<article class="pricing-card[\s\S]*?<\/article>/g)].map(([card]) => card);
      expect(cards[0], relativePath).toContain("<h3>Solo</h3>");
      expect(cards[1], relativePath).toContain("<h3>Pro</h3>");
      expect(cards[0], relativePath).toContain(`data-cta="pricing-solo-trial" href="${expected.login}"`);
      expect(cards[1], relativePath).toContain(`data-cta="pricing-pro-trial" href="${expected.login}"`);
      // Issue #1237: the default interval is the one whose price the card
      // leads with — monthly, the founding price the visitor actually pays.
      // Issue #1263: the checkout link carries the entry name.
      // Issue #1281: and the promo token the Worker resolves on the way out.
      for (const plan of ["solo", "pro"]) {
        expect(pricing, `${relativePath}: ${plan}`).toContain(
          `data-pricing-subscribe="${plan}" data-cta="pricing-${plan}-month" href="/api/checkout?plan=${plan}&amp;cta=site-pricing${FOUNDING_PROMO_QUERY_TOKEN}"`,
        );
      }
    }
  });
});

// Issue #1263: the visitor arrives at Cloud checkout from the /cloud/ pricing
// section, and Cloud reads `cta` (orbi-cloud#3219) to tell that click apart
// from a product-side one. The built pages are what ships, so the assertion
// reads public/, with the href as the browser resolves it: the four pay-once
// links and the two subscriptions carry different entry names, and every other
// parameter stays as it was.
describe("Cloud pricing checkout links carry the entry name (Issue #1263)", () => {
  // Issue #1281: public/ ships the founding promo token, so the built hrefs
  // are read as the Worker resolves them — the entry names still lead.
  const promoToken = paidPriceReplacements(pricing)[pricing.foundingPromoQueryToken];
  // The href as the browser resolves it: the escaped separator decoded.
  const promo = promoToken.replaceAll("&amp;", "&");
  const subscriptions = [
    `/api/checkout?plan=solo&cta=site-pricing${promo}`,
    `/api/checkout?plan=pro&cta=site-pricing${promo}`,
  ];
  const once = [
    `/api/checkout?plan=solo&interval=month&payment=once&cta=site-once${promo}`,
    `/api/checkout?plan=solo&interval=year&payment=once&cta=site-once${promo}`,
    `/api/checkout?plan=pro&interval=month&payment=once&cta=site-once${promo}`,
    `/api/checkout?plan=pro&interval=year&payment=once&cta=site-once${promo}`,
  ];

  it("ships the six checkout links, with their cta, on both built Cloud pages", async () => {
    for (const relativePath of CLOUD_PAGES) {
      let html = await readFile(`${PUBLIC_DIR}${relativePath}`, "utf8");
      html = html.replaceAll(pricing.foundingPromoQueryToken, promoToken);
      const hrefs = [...html.matchAll(/href="(\/api\/checkout[^"]*)"/g)]
        .map((match) => match[1].replaceAll("&amp;", "&"));
      expect(hrefs.filter((href) => !href.includes("payment=once")), relativePath).toEqual(subscriptions);
      expect(hrefs.filter((href) => href.includes("payment=once")), relativePath).toEqual(once);
      expect(hrefs, relativePath).toHaveLength(subscriptions.length + once.length);
    }
  });
});

describe("Included tokens constant (Issue #138)", () => {
  // Cloud enforces this quota outside this repository, so the expected value
  // is manually pinned here. The website and Cloud must change it together;
  // if the enforced default changes, this assertion goes red and pricing.json
  // must move in the same change. The drift that shipped "2 billion" here
  // against the enforced 3 亿 value (website#137) is what this pin exists to
  // stop. The enforced default briefly rose from 300000000 to 2000000000 for
  // the US$79 / 2B pilot promise, then website#145 (2026-09-13) set Pro back
  // to 300000000. Issue #663 raises Pro to 1200000000 and Solo to 400000000;
  // the pin may lead the live enforced value until the corresponding external
  // change lands.
  it("matches the enforced monthly token quota", () => {
    expect(pricing.includedTokens).toBe(1200000000);
  });

  it("ships every quota occurrence as the token, never as a literal", async () => {
    for (const dir of [SITE_PAGES_DIR, PUBLIC_DIR]) {
      for (const path of await listHtmlFiles(dir)) {
        const raw = await readFile(path, "utf8");
        expect(quotaLiterals(raw), path).toEqual([]);
      }
    }
    for (const relativePath of TOKEN_PAGES) {
      expect(await rawPage(relativePath), relativePath).toContain(TOKENS);
    }
  });

  it("serves the label into every carrier through the real Worker path", async () => {
    for (const relativePath of TOKEN_PAGES) {
      const response = await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`);
      const body = await response.text();
      expect(body, relativePath).not.toContain(TOKENS);
      expect(body, relativePath).toContain(TOKENS_LABEL);
    }
  });

  it("catches the exact literals this gate exists for", () => {
    for (const sample of ["2B tokens", "2 billion tokens", "1.2B tokens", "20 亿 token", "12 亿 tokens"]) {
      expect(quotaLiterals(sample).length, sample).toBeGreaterThan(0);
    }
    // The measured stats are legitimate numbers, not quota carriers: the gate
    // must stay green on them.
    expect(quotaLiterals("超出部分按公开的 $0.10/100 万 token 计费")).toEqual([]);
    expect(quotaLiterals("the median delivery runs 2,220,637 tokens")).toEqual([]);
    expect(quotaLiterals("mean 4.74M tokens per delivery")).toEqual([]);
    expect(quotaLiterals("One delivery (max observed, 37.6M tokens)")).toEqual([]);
    // Since website#137 the plan promises no per-token overage billing, so the
    // old overage unit-price form must trip the gate too, not stay exempted.
    expect(quotaLiterals("$0.10 per 1M tokens").length, "per 1M").toBeGreaterThan(0);
    expect(quotaLiterals("$0.10 per additional 1M tokens").length, "per additional 1M").toBeGreaterThan(0);
    // The same scan keeps the monthly price literal banned.
    expect("US$79".match(literalPrice(USD)), "US$79").not.toBeNull();
    expect("$79".match(literalPrice(USD)), "$79").not.toBeNull();
  });
});

// Issue #147: the measured delivery stats are bare literals — the quota gate
// above deliberately exempts them — so the /cost/ extraction and mix checks
// below keep that detailed snapshot internally consistent. Issue #277 replaced
// /cloud/'s self-repository median and mean with the owner-approved customer
// range; the Cloud check pins that range and rejects the retired figures.
function measuredStats(html) {
  const row = (label) =>
    html.match(new RegExp(`<tr><th scope="row">(?:${label})</th><td>([\\d,]+)</td></tr>`))?.[1];
  return {
    measuredOn: html.match(/<strong>(\d{4}-\d{2}-\d{2})<\/strong>/)?.[1],
    n: html.match(/<strong>n=(\d+)/)?.[1],
    median: row("p50 \\(median\\)|p50[（(]中位[)）]"),
    mean: row("Mean|均值"),
    max: row("Max(?: observed)?|最大(?:观测)?"),
    mix: html.match(/(\d+(?:\.\d+)?)% (?:cache reads|cacheRead|缓存读取)[,、] ?(\d+(?:\.\d+)?)% (?:input|输入)[,、] ?(\d+(?:\.\d+)?)% (?:output|输出)/)?.slice(1),
  };
}

describe("Cloud delivery range stays consistent (Issue #277)", () => {
  const COST_PAGES = ["cost/index.html", "zh/cost/index.html"];

  it("extracts every metric from both cost pages, so the gate cannot pass vacuously", async () => {
    for (const dir of [PUBLIC_DIR, SITE_PAGES_DIR]) {
      for (const relativePath of COST_PAGES) {
        const stats = measuredStats(await readFile(`${dir}${relativePath}`, "utf8"));
        for (const [metric, value] of Object.entries(stats)) {
          expect(value, `${dir}${relativePath}: ${metric} not found`).toBeTruthy();
        }
      }
    }
  });

  it("uses only the measured source tokens on both Cloud pages", async () => {
    for (const dir of [PUBLIC_DIR, SITE_PAGES_DIR]) {
      for (const cloudPage of ["cloud/index.html", "zh/cloud/index.html"]) {
        const html = await readFile(`${dir}${cloudPage}`, "utf8");
        expect(html.split(MEASURED_SMALL_REPOSITORY_DELIVERY_RANGE_TOKEN).length - 1).toBe(2);
        expect(html.split(MEASURED_LARGE_CODEBASE_DELIVERIES_TOKEN).length - 1).toBe(1);
      }
    }
  });

  it("serves the cost-page reconciliation from pricing.json", async () => {
    // Issue #1212: the reconciliation sentence is copy; the two derived
    // delivery counts and the pricing link are the contract.
    for (const costPage of ["cost/index.html", "zh/cost/index.html"]) {
      const raw = await readFile(`${PUBLIC_DIR}${costPage}`, "utf8");
      expect(raw).toContain(MEASURED_SNAPSHOT_DELIVERIES_TOKEN);
      expect(raw).toContain(MEASURED_LARGE_CODEBASE_DELIVERIES_TOKEN);
      const served = await (await serve(raw, `/${costPage.replace("index.html", "")}`)).text();
      expect(served).toContain(MEASURED_SNAPSHOT_DELIVERIES);
      expect(served).toContain(MEASURED_LARGE_CODEBASE_DELIVERIES);
      expect(served).toContain(`href="/${costPage.startsWith("zh/") ? "zh/" : ""}cloud/#pricing"`);
      expect(served).not.toContain(MEASURED_SNAPSHOT_DELIVERIES_TOKEN);
      expect(served).not.toContain(MEASURED_LARGE_CODEBASE_DELIVERIES_TOKEN);
    }
  });

  it("puts measured delivery ranges inside the paid pricing cards", async () => {
    // Issue #1212: the ranges, their cost-page door and the absence of a stale
    // allowance line are the contract; the words around them are copy.
    for (const cloudPage of ["cloud/index.html", "zh/cloud/index.html"]) {
      const raw = await readFile(`${PUBLIC_DIR}${cloudPage}`, "utf8");
      const served = await (await serve(raw, `/${cloudPage.replace("index.html", "")}`)).text();
      expect(served).toContain(MEASURED_SOLO_REPOSITORY_DELIVERY_RANGE);
      expect(served).toContain(MEASURED_SMALL_REPOSITORY_DELIVERY_RANGE);
      expect(served).toContain(`href="/${cloudPage.startsWith("zh/") ? "zh/" : ""}cost/"`);
      expect(served, cloudPage + ": every pricing token resolved").not.toMatch(/__[A-Z_]+__/);
      expect(served).not.toContain(MEASURED_SOLO_LARGE_CODEBASE_DELIVERIES_TOKEN);
      expect(served).not.toContain(MEASURED_LARGE_CODEBASE_DELIVERIES_TOKEN);
      expect(served).toContain(FOUNDING_PROMO_CODE);
    }
  });

  // Issue #1552: the cost table's all-in price per merged delivery divides the
  // plan's monthly price by the very range the Cloud pricing card prints — one
  // input for both pages. The tokens carry the result, the page names the
  // divisor, so a range edited in pricing.json moves /cost/ with /cloud/.
  it("derives the cost table's all-in price from the pricing cards' delivery range (Issue #1552)", async () => {
    const solo = allInPerDelivery(pricing.soloMonthlyUsd, MEASURED_SOLO_REPOSITORY_DELIVERY_RANGE);
    const pro = allInPerDelivery(pricing.cloudMonthlyUsd, MEASURED_SMALL_REPOSITORY_DELIVERY_RANGE);
    // The Issue's own arithmetic, pinned: US$29 ÷ 210–80 and US$79 ÷ 630–240.
    expect(solo).toBe("0.14–0.36");
    expect(pro).toBe("0.13–0.33");
    for (const costPage of COST_PAGES) {
      const raw = await readFile(`${PUBLIC_DIR}${costPage}`, "utf8");
      expect(raw, costPage).toContain(pricing.allInSoloPerDeliveryToken);
      expect(raw, costPage).toContain(pricing.allInProPerDeliveryToken);
      expect(raw, costPage).toContain(MEASURED_SOLO_REPOSITORY_DELIVERY_RANGE_TOKEN);
      expect(raw, costPage).toContain(MEASURED_SMALL_REPOSITORY_DELIVERY_RANGE_TOKEN);
      const served = await (await serve(raw, `/${costPage.replace("index.html", "")}`)).text();
      expect(served, costPage).toContain(`US$${solo}`);
      expect(served, costPage).toContain(`US$${pro}`);
      expect(served, costPage).not.toContain(pricing.allInSoloPerDeliveryToken);
      expect(served, costPage).not.toContain(pricing.allInProPerDeliveryToken);
    }
  });

  it("recomputes the all-in price when the delivery range moves (Issue #1552)", () => {
    // Same monthly price, a narrower range: the quote follows its input.
    expect(allInPerDelivery(pricing.soloMonthlyUsd, "120–240")).toBe("0.12–0.24");
  });

  it("sums the token mix to 100% on every cost page that states it", async () => {
    for (const dir of [PUBLIC_DIR, SITE_PAGES_DIR]) {
      for (const relativePath of COST_PAGES) {
        const { mix } = measuredStats(await readFile(`${dir}${relativePath}`, "utf8"));
        const [reads, input, output] = mix.map(Number);
        expect(reads + input + output, `${dir}${relativePath}: ${mix.join(" + ")}`).toBeCloseTo(100, 10);
      }
    }
  });

  it("re-derives the cost page's per-delivery dollar range from its own mean, mix, and list prices", async () => {
    for (const dir of [PUBLIC_DIR, SITE_PAGES_DIR]) {
      for (const costPage of COST_PAGES) {
        const costHtml = await readFile(`${dir}${costPage}`, "utf8");
        const perDeliverySection = costHtml.match(
          /<section class="compare-section compare-section-tint" aria-labelledby="money-title">([\s\S]*?)<\/section>/,
        )?.[1] ?? "";
        // Scope the old per-delivery calculation to its section: Issue #512
        // adds a newer merged-PR cost range before it on the same page.
        const [hit, miss, out] = [...perDeliverySection.matchAll(/<strong>\$([\d.]+)\/1M<\/strong>/g)]
          .slice(0, 3).map((m) => Number(m[1]));
        const { mean, mix } = measuredStats(costHtml);
        const [reads, input, output] = mix.map(Number);
        const per1M = (reads / 100) * hit + (input / 100) * miss + (output / 100) * out;
        const offPeak = (Number(mean.replaceAll(",", "")) / 1e6) * per1M;
        const cents = (usd) => Math.round(usd * 100) / 100;
        const stated = perDeliverySection.match(/\$([\d.]+)[–-]([\d.]+)/)?.slice(1, 3).map(Number);
        expect(stated, `${costPage} in ${dir}`).toEqual([cents(offPeak), cents(offPeak * 2)]);
      }
    }
  });
});

// Issue #146 / #874: llms.txt is the one claim file written for AI crawlers
// that has no site/pages/ source. It now ships the pricing tokens
// (text/plain is substituted by the Worker like text/html), so a drifted
// literal can never ship again — and these gates read both the tokens in the
// shipped bytes and the concrete values the Worker serves.
describe("llms.txt ships pricing tokens, never drifted literals (Issues #146, #874)", () => {
  const LLMS = PUBLIC_DIR + "llms.txt";
  const LLMS_FULL = PUBLIC_DIR + "llms-full.txt";

  it("prices every Cloud plan with pricing.json's token, never a literal", async () => {
    const raw = await readFile(LLMS, "utf8");
    for (const token of [pricing.soloMonthlyUsdToken, pricing.soloAnnualUsdToken, pricing.monthlyUsdToken, pricing.proAnnualUsdToken]) {
      expect(raw, "llms.txt should carry " + token).toContain(token);
    }
    expect([...raw.matchAll(/US\$\d+(?:\.\d+)?/g)], "llms.txt must carry no literal US$ price").toEqual([]);
    for (const value of [SOLO_USD, SOLO_ANNUAL_USD, USD, PRO_ANNUAL_USD]) {
      expect(raw.match(barePrice(value)), "bare $" + value + " without the US prefix").toBeNull();
    }
  });

  it("states both included quotas as tokens, never as a drifted literal", async () => {
    const raw = await readFile(LLMS, "utf8");
    for (const token of [pricing.soloIncludedTokensToken, pricing.includedTokensToken]) {
      expect(raw, "llms.txt should carry " + token).toContain(token);
    }
    expect(quotaLiterals(raw), "llms.txt must carry no quota literal").toEqual([]);
  });

  it("states the trial, founding places and repository counts as tokens in both llms files", async () => {
    for (const path of [LLMS, LLMS_FULL]) {
      const raw = await readFile(path, "utf8");
      for (const token of [
        pricing.freeTrialCopyToken, pricing.foundingPartnerLimitToken, pricing.foundingPartnerRemainingToken,
        pricing.soloRepositoriesToken, pricing.proRepositoriesToken,
      ]) expect(raw, path + ": " + token).toContain(token);
    }
  });
});

describe("Cloud paid-tier pricing (Issue #441)", () => {
  it("states both monthly quotas in Cloud metadata and the homepage pricing summary", async () => {
    // Issue #1212: the sentence around them is copy; the quota labels are the
    // claim. Metadata carries both plans' allowances, the homepage summary the
    // Solo one.
    const descriptionsOf = (body) => [...body.matchAll(/<meta (?:name|property)="(?:description|og:description|twitter:description)" content="([^"]*)"/g)]
      .map((match) => match[1]);
    for (const relativePath of CLOUD_PAGES) {
      const body = await (await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`)).text();
      const descriptions = descriptionsOf(body).join(" \n ");
      expect(descriptions, relativePath + ": Solo quota").toContain(SOLO_TOKENS_LABEL);
      expect(descriptions, relativePath + ": Pro quota").toContain(TOKENS_LABEL);
      const homePath = relativePath.startsWith("zh/") ? "zh/index.html" : "index.html";
      const home = await (await serve(await rawPage(homePath), `/${homePath.replace(/index\.html$/, "")}`)).text();
      expect(home, homePath).toContain(`${SOLO_TOKENS_LABEL} token`);
    }
  });

  it("publishes Solo and Pro as two structured offers", async () => {
    // Issue #1237: the offers publish what the visitor pays while founding
    // places remain, so the structured data cannot state a price the card
    // beside it contradicts.
    const paid = paidPriceReplacements(pricing);
    for (const relativePath of CLOUD_PAGES) {
      const body = await (await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`)).text();
      const data = JSON.parse(body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1]);
      const offer = data["@graph"].find((entry) => entry["@id"]?.endsWith("#offer"));
      expect(offer["@type"], relativePath).toBe("AggregateOffer");
      expect(offer.offers.map(({ price }) => price), relativePath)
        .toEqual([paid[pricing.soloPaidMonthlyUsdToken], paid[pricing.proPaidMonthlyUsdToken]]);
      expect([offer.lowPrice, offer.highPrice], relativePath)
        .toEqual([paid[pricing.soloPaidMonthlyUsdToken], paid[pricing.proPaidMonthlyUsdToken]]);
    }
  });

  it("calculates annual monthly prices and savings from the plan prices", () => {
    expect(pricing.soloAnnualMonthlyUsd).toBe(Math.round(pricing.soloAnnualUsd / 12));
    expect(pricing.proAnnualMonthlyUsd).toBe(Math.round(pricing.proAnnualUsd / 12));
    expect(pricing.soloAnnualSavingsPercent).toBe(Math.round((1 - pricing.soloAnnualUsd / (pricing.soloMonthlyUsd * 12)) * 100));
    expect(pricing.proAnnualSavingsPercent).toBe(Math.round((1 - pricing.proAnnualUsd / (pricing.cloudMonthlyUsd * 12)) * 100));
    expect(pricing.annualSavingsPercent).toBe(Math.max(
      pricing.soloAnnualSavingsPercent,
      pricing.proAnnualSavingsPercent,
    ));
  });

  it("keeps the annual figures on the Cloud pricing section, not the homepage", async () => {
    // Issue #1310: the homepage states one price per plan — the amount the
    // visitor pays — and hands the yearly billing details to Cloud with a
    // link. The annual equivalents belong where the interval toggle is.
    for (const relativePath of ["index.html", "zh/index.html"]) {
      const body = await (await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`)).text();
      for (const value of [SOLO_ANNUAL_MONTHLY_USD, PRO_ANNUAL_MONTHLY_USD, SOLO_ANNUAL_USD, PRO_ANNUAL_USD]) {
        expect(body, relativePath + ": annual US$" + value).not.toContain(`US$${value}`);
      }
    }
    for (const relativePath of CLOUD_PAGES) {
      const body = await (await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`)).text();
      expect(body, relativePath).toContain(`US$${SOLO_ANNUAL_MONTHLY_USD}`);
      expect(body, relativePath).toContain(`US$${PRO_ANNUAL_MONTHLY_USD}`);
      expect(body, relativePath).toContain(`US$${SOLO_ANNUAL_USD}`);
      expect(body, relativePath).toContain(`US$${PRO_ANNUAL_USD}`);
    }
  });

  it("renders the founding banner before pricing cards with live slot counts", async () => {
    // Issue #1212: the banner's sentence is copy, its live values are not.
    // Issue #1298: the code is no longer a value the visitor reads — the
    // subscribe link applies it — so the banner carries the two counts only.
    for (const relativePath of CLOUD_PAGES) {
      const response = await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`);
      const body = await response.text();
      const banner = body.match(/<p class="founding-offer">([\s\S]*?)<\/p>/)?.[1] ?? "";
      expect(banner, relativePath + ": founding banner").toBeTruthy();
      for (const value of [FOUNDING_PARTNER_LIMIT, FOUNDING_PARTNER_REMAINING]) {
        expect(banner, relativePath + ": live founding value " + value).toContain(value);
      }
      expect(banner, relativePath + ": no code to type").not.toContain(FOUNDING_PROMO_CODE);
      expect(body.indexOf("founding-offer"), relativePath).toBeLessThan(body.indexOf("pricing-cards"));
    }
  });

  it("renders pricing.json values and checkout links on both Cloud pages", async () => {
    for (const relativePath of CLOUD_PAGES) {
      const response = await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`);
      const body = await response.text();
      expect(body, relativePath).toContain(`US$${SOLO_USD}`);
      expect(body, relativePath).toContain(`US$${SOLO_ANNUAL_USD}`);
      expect(body, relativePath).toContain(`US$${SOLO_ANNUAL_MONTHLY_USD}`);
      expect(body, relativePath).toContain(`US$${USD}`);
      expect(body, relativePath).toContain(`US$${PRO_ANNUAL_USD}`);
      expect(body, relativePath).toContain(`US$${PRO_ANNUAL_MONTHLY_USD}`);
      // Issue #1212: only the values are pinned; the sentence around them
      // ("Save 17%", "Billed yearly: …") is copy.
      for (const percent of [SOLO_ANNUAL_SAVINGS_PERCENT, PRO_ANNUAL_SAVINGS_PERCENT, ANNUAL_SAVINGS_PERCENT]) {
        expect(body, relativePath + ": savings " + percent + "%").toContain(`${percent}%`);
      }
      expect(body, relativePath).toContain(relativePath.startsWith("zh/") ? 'href="/zh/cloud/login"' : 'href="/cloud/login"');
      // Issue #1237: the subscription link starts on the interval the card
      // leads with, so the price the visitor read is the price they land on.
      // Issue #1263: each link carries its entry name (`cta`).
      // Issue #1281: and, while founding places remain, the founding promo
      // code — appended last, so every entry name reads as it did.
      expect(body, relativePath).toContain(`href="/api/checkout?plan=solo&amp;cta=site-pricing${FOUNDING_PROMO_QUERY}"`);
      expect(body, relativePath).toContain(`href="/api/checkout?plan=pro&amp;cta=site-pricing${FOUNDING_PROMO_QUERY}"`);
      expect(body.match(/href="\/api\/checkout[^"]*"/g), relativePath).toEqual([
        `href="/api/checkout?plan=solo&amp;cta=site-pricing${FOUNDING_PROMO_QUERY}"`,
        `href="/api/checkout?plan=pro&amp;cta=site-pricing${FOUNDING_PROMO_QUERY}"`,
        // Chinese buyers pay once with Alipay / WeChat Pay (Stripe offers no
        // subscriptions for either); orbi-cloud#1611 serves payment=once.
        `href="/api/checkout?plan=solo&amp;interval=month&amp;payment=once&amp;cta=site-once${FOUNDING_PROMO_QUERY}"`,
        `href="/api/checkout?plan=solo&amp;interval=year&amp;payment=once&amp;cta=site-once${FOUNDING_PROMO_QUERY}"`,
        `href="/api/checkout?plan=pro&amp;interval=month&amp;payment=once&amp;cta=site-once${FOUNDING_PROMO_QUERY}"`,
        `href="/api/checkout?plan=pro&amp;interval=year&amp;payment=once&amp;cta=site-once${FOUNDING_PROMO_QUERY}"`,
      ]);
      expect(body.match(/data-pricing-subscribe="solo"/g), relativePath).toHaveLength(1);
      expect(body.match(/data-pricing-subscribe="pro"/g), relativePath).toHaveLength(1);
      expect(body, relativePath).toContain('data-cta="pricing-solo-month"');
      expect(body, relativePath).toContain('data-cta="pricing-pro-month"');
    }
  });

  it("renders tier-specific repository limits in the visible FAQ and JSON-LD", async () => {
    // Issue #1212: the answer is copy, so the check follows the structure —
    // one FAQ answer states both repository limits, and those limits come
    // from pricing.json. The JSON-LD/visible-FAQ lockstep itself is asserted
    // once, for both Cloud pages, in tests/pages.test.js ("parses JSON-LD and
    // keeps FAQPage mainEntity in lockstep with the visible items").
    for (const relativePath of CLOUD_PAGES) {
      const body = await (await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`)).text();
      const answers = [...body.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
        .flatMap((match) => {
          const data = JSON.parse(match[1]);
          return (data["@graph"] ?? [data])
            .filter((node) => node["@type"] === "FAQPage")
            .flatMap((node) => node.mainEntity ?? [])
            .map((question) => question.acceptedAnswer?.text ?? "");
        });
      expect(answers.length, relativePath).toBeGreaterThan(3);
      // Issue #583: the USDT answer states amounts (145 / 395), so a substring
      // test mistook it for the repository-limit answer. The limit is a number
      // standing on its own, which is what this reads.
      const states = (answer, value) => new RegExp(`\\b${value}\\b`).test(answer);
      const limits = answers.filter((answer) =>
        states(answer, pricing.soloRepositories) && states(answer, pricing.proRepositories));
      expect(limits.length, relativePath + ": one repository-limit answer").toBe(1);
    }
  });

  it("keeps every tier value tokenized in the source pages", async () => {
    for (const relativePath of CLOUD_PAGES) {
      const html = await readFile(`${SITE_PAGES_DIR}${relativePath}`, "utf8");
      for (const token of [
        pricing.soloMonthlyUsdToken,
        pricing.soloAnnualUsdToken,
        pricing.proAnnualUsdToken,
        pricing.soloAnnualMonthlyUsdToken,
        pricing.proAnnualMonthlyUsdToken,
        pricing.soloAnnualSavingsPercentToken,
        pricing.proAnnualSavingsPercentToken,
        pricing.annualSavingsPercentToken,
        pricing.soloIncludedTokensToken,
        pricing.soloRepositoriesToken,
        pricing.proRepositoriesToken,
        pricing.foundingPartnerLimitToken,
        pricing.foundingPartnerRemainingToken,
        // Issue #1298: the code is applied by the subscribe link, so the copy
        // carries the automatic-discount sentence instead of `__FOUNDING_PROMO_CODE__`.
        pricing.foundingDiscountNoteToken,
        pricing.measuredSoloRepositoryDeliveryRangeToken,
      ]) expect(html, relativePath).toContain(token);
    }
  });
});

// Issue #1281: the card leads with the founding half price, and Cloud's
// /api/checkout hands the promo code to Stripe only when the link itself
// carries it (orbi-cloud `src/billing-routes.ts`). Without `promo=` the
// visitor lands on the list price the card strikes through, so every checkout
// link in the pricing section carries the code while places remain — and none
// once they are gone.
describe("Cloud checkout links carry the founding promo (Issue #1281)", () => {
  const CHECKOUT_HREF = /href="(\/api\/checkout[^"]*)"/g;
  const checkoutHrefs = (html) => [...html.matchAll(CHECKOUT_HREF)].map(([, href]) => href);

  it("derives the promo query from pricing.json, not a second copy of the code", () => {
    expect(paidPriceReplacements(pricing)[pricing.foundingPromoQueryToken]).toBe(FOUNDING_PROMO_QUERY);
    expect(paidPriceReplacements(pricing, 0)[pricing.foundingPromoQueryToken]).toBe("");
  });

  it("appends the founding promo to every checkout link while places remain", async () => {
    for (const relativePath of CLOUD_PAGES) {
      const body = await (await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`)).text();
      const hrefs = checkoutHrefs(body);
      // Two subscriptions and the four pay-once links, as served.
      expect(hrefs, relativePath).toHaveLength(6);
      for (const href of hrefs) {
        expect(href, relativePath + ": " + href).toMatch(/\/api\/checkout\?plan=(?:solo|pro)&/);
        expect(href, relativePath + ": " + href).toContain(`cta=site-${href.includes("payment=once") ? "once" : "pricing"}`);
        expect(href.endsWith(FOUNDING_PROMO_QUERY), relativePath + ": " + href).toBe(true);
        // One code, not two: the token resolves once per link.
        expect(href.match(/promo=/g), relativePath + ": " + href).toHaveLength(1);
      }
    }
  });

  it("drops the promo once the founding places are gone", async () => {
    const gone = paidPriceReplacements(pricing, 0);
    for (const relativePath of CLOUD_PAGES) {
      let html = await readFile(`${SITE_PAGES_DIR}${relativePath}`, "utf8");
      for (const [token, value] of Object.entries(gone)) html = html.replaceAll(token, value);
      const hrefs = checkoutHrefs(html);
      expect(hrefs, relativePath).toHaveLength(6);
      for (const href of hrefs) expect(href, relativePath + ": " + href).not.toContain("promo=");
      // The link reads exactly as it did before the code existed: no dangling
      // separator is left where the promo used to be.
      expect(html, relativePath).toContain('href="/api/checkout?plan=solo&amp;cta=site-pricing"');
      expect(html, relativePath).toContain('href="/api/checkout?plan=pro&amp;interval=year&amp;payment=once&amp;cta=site-once"');
    }
  });

  it("keeps the promo query tokenized in the source pages", async () => {
    for (const relativePath of CLOUD_PAGES) {
      const html = await readFile(`${SITE_PAGES_DIR}${relativePath}`, "utf8");
      // Every checkout link, and not one hand-written FOUNDING50.
      expect((html.match(/\/api\/checkout\?/g) ?? []), relativePath).toHaveLength(6);
      expect((html.match(new RegExp(pricing.foundingPromoQueryToken, "g")) ?? []), relativePath).toHaveLength(6);
      expect(html, relativePath).not.toContain(`promo=${pricing.foundingPromoCode}`);
    }
  });
});

// Issue #1237: while founding places remain the Cloud pages write the price
// the visitor actually pays first (the founding 50%) and strike the list
// price through beside it; once the places are gone the same tokens fall back
// to the list price and the struck element stays hidden.
describe("Cloud founding price (Issue #1237)", () => {
  const paid = paidPriceReplacements(pricing);
  const gone = paidPriceReplacements(pricing, 0);
  const PLANS = [
    {
      plan: "solo",
      paidMonthly: "soloPaidMonthlyUsdToken",
      paidYearly: "soloPaidAnnualMonthlyUsdToken",
      paidAnnual: "soloPaidAnnualUsdToken",
      listMonthly: SOLO_USD,
      listYearly: SOLO_ANNUAL_MONTHLY_USD,
      listAnnual: SOLO_ANNUAL_USD,
    },
    {
      plan: "pro",
      paidMonthly: "proPaidMonthlyUsdToken",
      paidYearly: "proPaidAnnualMonthlyUsdToken",
      paidAnnual: "proPaidAnnualUsdToken",
      listMonthly: USD,
      listYearly: PRO_ANNUAL_MONTHLY_USD,
      listAnnual: PRO_ANNUAL_USD,
    },
  ];

  it("derives the founding half price and its annual monthly equivalent", () => {
    // Issue #1310: a half price that is not a whole number ships with two
    // decimals, so every carrier writes the same amount (14.50, not 14.5).
    // Whole amounts keep their plain form (145, 395).
    expect(paid[pricing.soloPaidMonthlyUsdToken]).toBe("14.50");
    expect(paid[pricing.proPaidMonthlyUsdToken]).toBe("39.50");
    expect(paid[pricing.soloPaidAnnualUsdToken]).toBe("145");
    expect(paid[pricing.proPaidAnnualUsdToken]).toBe("395");
    expect(paid[pricing.soloPaidAnnualMonthlyUsdToken]).toBe("12");
    expect(paid[pricing.proPaidAnnualMonthlyUsdToken]).toBe("33");
    expect(paid[pricing.foundingPriceStateToken]).toBe('data-founding-price="on"');
  });

  it("falls back to the list price once the places are gone", () => {
    expect(gone[pricing.soloPaidMonthlyUsdToken]).toBe(SOLO_USD);
    expect(gone[pricing.proPaidMonthlyUsdToken]).toBe(USD);
    expect(gone[pricing.soloPaidAnnualUsdToken]).toBe(SOLO_ANNUAL_USD);
    expect(gone[pricing.proPaidAnnualUsdToken]).toBe(PRO_ANNUAL_USD);
    // The fallback must reproduce the pinned list prices, not a drifting copy.
    expect(gone[pricing.soloPaidAnnualMonthlyUsdToken]).toBe(SOLO_ANNUAL_MONTHLY_USD);
    expect(gone[pricing.proPaidAnnualMonthlyUsdToken]).toBe(PRO_ANNUAL_MONTHLY_USD);
    expect(gone[pricing.foundingPriceStateToken]).toBe('data-founding-price="off"');
  });

  it("writes the founding price first and the list price struck through on both Cloud pages", async () => {
    for (const relativePath of CLOUD_PAGES) {
      const body = await (await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`)).text();
      expect(body, relativePath + ": founding price state").toContain('data-founding-price="on"');
      for (const plan of PLANS) {
        // The first number the card carries is the founding price of the
        // default (monthly) interval, with the list price struck beside it.
        const price = body.match(new RegExp(`<span data-pricing-price="${plan.plan}"[^>]*>([^<]+)</span>`));
        expect(price?.[1], `${relativePath}: ${plan.plan} founding price`).toBe(`US$${paid[pricing[plan.paidMonthly]]}`);
        expect(price?.[0], `${relativePath}: ${plan.plan} monthly founding price`)
          .toContain(`data-month-price="US$${paid[pricing[plan.paidMonthly]]}"`);
        expect(price?.[0], `${relativePath}: ${plan.plan} yearly founding price`)
          .toContain(`data-year-price="US$${paid[pricing[plan.paidYearly]]}"`);
        const list = body.match(new RegExp(`<s data-pricing-list-price="${plan.plan}"[^>]*>([^<]+)</s>`));
        expect(list?.[1], `${relativePath}: ${plan.plan} struck list price`).toBe(`US$${plan.listMonthly}`);
        expect(list?.[0], `${relativePath}: ${plan.plan} monthly list price`)
          .toContain(`data-month-price="US$${plan.listMonthly}"`);
        expect(list?.[0], `${relativePath}: ${plan.plan} yearly list price`)
          .toContain(`data-year-price="US$${plan.listYearly}"`);
        const detail = body.match(new RegExp(`data-pricing-detail="${plan.plan}"[^>]*data-year-detail="([^"]*)"`));
        expect(detail?.[1], `${relativePath}: ${plan.plan} yearly detail`).toContain(`US$${paid[pricing[plan.paidAnnual]]}`);
        // The space belongs to the struck element: once the places are gone
        // the line must not keep a gap in front of the separator.
        expect(detail?.[1], `${relativePath}: ${plan.plan} yearly list price struck`)
          .toContain(`<s> US$${plan.listAnnual}</s>`);
      }
      const share = [...body.matchAll(/<meta (?:name|property)="(?:description|og:description|twitter:description)" content="([^"]*)"/g)]
        .map((match) => match[1])
        .filter((description) => description.includes("US$"));
      expect(share.length, relativePath + ": share descriptions carrying a price").toBe(2);
      for (const description of share) {
        expect(description, relativePath + ": share description founding Solo price")
          .toContain(`US$${paid[pricing.soloPaidMonthlyUsdToken]}`);
        expect(description, relativePath + ": share description founding Pro price")
          .toContain(`US$${paid[pricing.proPaidMonthlyUsdToken]}`);
      }
    }
  });

  it("writes only the list price once the founding places are gone", async () => {
    for (const relativePath of CLOUD_PAGES) {
      let html = await readFile(`${SITE_PAGES_DIR}${relativePath}`, "utf8");
      for (const [token, value] of Object.entries(gone)) html = html.replaceAll(token, value);
      expect(html, relativePath + ": founding price state").toContain('data-founding-price="off"');
      // No founding price survives on the card: the first number is the list
      // price alone, and the struck element carries the same amount.
      for (const plan of PLANS) {
        const price = html.match(new RegExp(`<span data-pricing-price="${plan.plan}"[^>]*>([^<]*)</span>`));
        expect(price?.[1], `${relativePath}: ${plan.plan} list price alone`).toBe(`US$${plan.listMonthly}`);
      }
    }
  });

  it("keeps the founding prices tokenized in the source pages", async () => {
    for (const relativePath of CLOUD_PAGES) {
      const html = await readFile(`${SITE_PAGES_DIR}${relativePath}`, "utf8");
      for (const name of ["soloPaidMonthlyUsdToken", "soloPaidAnnualUsdToken", "soloPaidAnnualMonthlyUsdToken", "proPaidMonthlyUsdToken", "proPaidAnnualUsdToken", "proPaidAnnualMonthlyUsdToken", "foundingPriceStateToken"]) {
        expect(html, relativePath + ": " + name).toContain(pricing[name]);
      }
      expect(html, relativePath + ": literal founding price").not.toMatch(/US\$(?:14\.5|39\.5|145|395)(?![\d.])/);
    }
  });
});

// Issue #1310: the homepage card used to carry the list price alone while the
// Cloud card carried the founding price the visitor pays, so the same plan read
// as one price on the homepage and another on Cloud. The homepage now writes
// the same two prices in the same order, and its FAQ stopped publishing a
// third, annual figure. The offer has one name on both pages: founding members.
describe("Homepage founding price and offer name (Issue #1310)", () => {
  const HOME_PAGES = ["index.html", "zh/index.html"];
  const paid = paidPriceReplacements(pricing);
  const gone = paidPriceReplacements(pricing, 0);
  const PLANS = [
    { plan: "solo", paid: pricing.soloPaidMonthlyUsdToken, list: SOLO_USD },
    { plan: "pro", paid: pricing.proPaidMonthlyUsdToken, list: USD },
  ];
  const summary = (body) => body.match(/<section class="pricing-summary"[\s\S]*?<\/section>/)?.[0] ?? "";
  const prices = (html) => [...html.matchAll(/<p class="pricing-summary-price">([\s\S]*?)<\/p>/g)].map(([, price]) => price.trim());

  it("writes the paid price first and the list price struck through on both homepages", async () => {
    for (const relativePath of HOME_PAGES) {
      const body = await (await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`)).text();
      const section = summary(body);
      expect(section, relativePath + ": founding price state").toContain('data-founding-price="on"');
      const shown = prices(section);
      expect(shown, relativePath + ": one price line per plan").toHaveLength(PLANS.length);
      for (const [index, plan] of PLANS.entries()) {
        // The first number is what the visitor pays; the list price sits beside
        // it, struck through (public/styles.css gives the s element its line).
        expect(shown[index].startsWith(`US$${paid[plan.paid]} `), `${relativePath}: ${plan.plan} paid price`).toBe(true);
        expect(shown[index], `${relativePath}: ${plan.plan} struck list price`).toContain(`<s>US$${plan.list}</s>`);
      }
    }
  });

  it("drops the struck price once the founding places are gone", async () => {
    for (const relativePath of HOME_PAGES) {
      let html = await rawPage(relativePath);
      for (const [token, value] of Object.entries(gone)) html = html.replaceAll(token, value);
      // The list prices are the fixed tokens the Worker substitutes after the
      // paid ones (src/worker.js); the struck element carries those.
      html = html.replaceAll(pricing.soloMonthlyUsdToken, SOLO_USD).replaceAll(pricing.monthlyUsdToken, USD);
      const section = summary(html);
      expect(section, relativePath + ": founding price state").toContain('data-founding-price="off"');
      const shown = prices(section);
      expect(shown, relativePath + ": one price line per plan").toHaveLength(PLANS.length);
      for (const [index, plan] of PLANS.entries()) {
        // The fallback is the list price alone; the struck element repeats it
        // and the stylesheet hides it, so the line shows a single amount.
        expect(shown[index].startsWith(`US$${plan.list} `), `${relativePath}: ${plan.plan} list price`).toBe(true);
        expect(shown[index], `${relativePath}: ${plan.plan} struck list price`).toContain(`<s>US$${plan.list}</s>`);
      }
      // The same rule the Cloud card uses, scoped to the homepage container:
      // the struck element stays in the markup and the stylesheet hides it.
      // Matched loosely on purpose — the assertion owns the rule's existence,
      // not its formatting (the browser smoke proves it hides the element).
      const css = await readFile(`${PUBLIC_DIR}styles.css`, "utf8");
      expect(css, "homepage struck price hidden once the places are gone")
        .toMatch(/\.pricing-summary-cards\[data-founding-price="off"\]\s+s\s*\{\s*display:\s*none;?\s*\}/);
    }
  });

  it("states one price per plan in the homepage FAQ", async () => {
    const FAQ = {
      "index.html": {
        sentence: `Solo is US$${paid[pricing.soloPaidMonthlyUsdToken]}/month with ${SOLO_TOKENS_LABEL} tokens, and Pro is US$${paid[pricing.proPaidMonthlyUsdToken]}/month with ${TOKENS_LABEL} tokens.`,
        link: 'href="/cloud/#pricing"',
      },
      "zh/index.html": {
        sentence: `Solo 每月 US$${paid[pricing.soloPaidMonthlyUsdToken]}，含 ${SOLO_TOKENS_LABEL} token；Pro 每月 US$${paid[pricing.proPaidMonthlyUsdToken]}，含 ${TOKENS_LABEL} token。`,
        link: 'href="/zh/cloud/#pricing"',
      },
    };
    for (const relativePath of HOME_PAGES) {
      const body = await (await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`)).text();
      const answers = [...body.matchAll(/<p class="orbi-faq-answer-p">([\s\S]*?)<\/p>/g)].map(([, answer]) => answer);
      const answer = answers.find((text) => text.includes(FAQ[relativePath].sentence));
      expect(answer, relativePath + ": FAQ states both paid monthly prices").toBeTruthy();
      // The yearly figures are Cloud's to state: the homepage links there.
      expect(answer, relativePath + ": links to the Cloud pricing section").toContain(FAQ[relativePath].link);
      expect(answer, relativePath + ": no unfilled token").not.toMatch(/__[A-Z_]+__/);
    }
  });

  it("names the offer founding members on the homepage and Cloud pages", async () => {
    for (const relativePath of [...HOME_PAGES, ...CLOUD_PAGES]) {
      const body = await (await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`)).text();
      expect(body, relativePath + ": founding partners").not.toMatch(/Founding partners?\b/i);
      expect(body, relativePath + ": 创始合作伙伴").not.toContain("创始合作伙伴");
      // The offer is still named: the rename must not drop it.
      expect(body, relativePath + ": founding members")
        .toMatch(relativePath.startsWith("zh/") ? /创始会员/ : /Founding members/);
    }
  });
});

// Issue #1298: the founding half price reaches Stripe because the subscribe
// link itself carries the code (Issue #1281), so the copy says the discount is
// applied by that click. "Use code FOUNDING50 at checkout" told the visitor the
// opposite — that the price on the card was not the price, and that typing the
// code was still their job (orbi-cloud#3233 changed the same sentence in
// Cloud).
describe("Cloud founding copy names the automatic discount (Issue #1298)", () => {
  // The contract is the claim, not the exact wording.
  const NOTE = {
    en: /50% discount is applied automatically when you subscribe/i,
    zh: /订阅时自动按五折结算/,
  };
  const banner = (body) => body.match(/<p class="founding-offer">([\s\S]*?)<\/p>/)?.[1] ?? "";
  const faqAnswers = (body) => [...body.matchAll(/<p class="orbi-faq-answer-p">([\s\S]*?)<\/p>/g)].map(([, answer]) => answer);
  const jsonLdAnswers = (body) => [...body.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
    .flatMap(([, script]) => {
      const data = JSON.parse(script);
      return (data["@graph"] ?? [data])
        .filter((node) => node["@type"] === "FAQPage")
        .flatMap((node) => node.mainEntity ?? [])
        .map((question) => question.acceptedAnswer?.text ?? "");
    });

  it("derives the sentence from the same condition as the founding price", () => {
    expect(foundingDiscountNote(pricing)).toMatch(NOTE.en);
    expect(foundingDiscountNote(pricing, { zh: true })).toMatch(NOTE.zh);
    // No places left: the sentence is gone, not reworded — a page that kept
    // promising 50% off while charging the list price is the bug #1237 fixed.
    expect(foundingDiscountNote(pricing, { remaining: 0 })).toBe("");
    expect(foundingDiscountNote(pricing, { zh: true, remaining: 0 })).toBe("");
  });

  it("serves the automatic-discount sentence at the three places, never a code to type", async () => {
    for (const relativePath of CLOUD_PAGES) {
      const body = await (await serve(await rawPage(relativePath), `/${relativePath.replace(/index\.html$/, "")}`)).text();
      const zh = relativePath.startsWith("zh/");
      const note = zh ? NOTE.zh : NOTE.en;
      // The whole page, not just the three blocks: an FAQ duplicated into copy
      // elsewhere must not reintroduce the instruction.
      expect(body, relativePath + ": no code to type at checkout").not.toMatch(/at checkout/i);
      expect(body, relativePath + ": no 结账时").not.toContain("结账时");
      // The code is still a link parameter (Issue #1281, unchanged) and only
      // that: every FOUNDING50 on the page sits inside a checkout href.
      const codeHits = (body.match(new RegExp(FOUNDING_PROMO_CODE, "g")) ?? []).length;
      const promoHrefs = (body.match(/href="\/api\/checkout[^"]*"/g) ?? [])
        .filter((href) => href.includes(`promo=${FOUNDING_PROMO_CODE}`));
      expect(codeHits, relativePath + ": code printed as copy").toBe(promoHrefs.length);
      // Issue #1298 names three places: the price-area banner, the visible FAQ
      // and the JSON-LD answer search engines copy.
      expect(banner(body), relativePath + ": price-area banner").toMatch(note);
      expect(faqAnswers(body).filter((answer) => note.test(answer)), relativePath + ": visible FAQ")
        .toHaveLength(1);
      expect(jsonLdAnswers(body).filter((answer) => note.test(answer)), relativePath + ": JSON-LD FAQ")
        .toHaveLength(1);
    }
  });

  it("keeps the sentence out of the page once the founding places are gone", async () => {
    const gone = { ...paidPriceReplacements(pricing, 0), [pricing.foundingDiscountNoteToken]: foundingDiscountNote(pricing, { remaining: 0 }) };
    for (const relativePath of CLOUD_PAGES) {
      let html = await readFile(`${SITE_PAGES_DIR}${relativePath}`, "utf8");
      for (const [token, value] of Object.entries(gone)) html = html.replaceAll(token, value);
      expect(html, relativePath + ": founding price state").toContain('data-founding-price="off"');
      expect(html, relativePath + ": no automatic discount claimed")
        .not.toMatch(/applied automatically when you subscribe|订阅时自动按五折结算/);
      expect(html, relativePath + ": no code to type at checkout").not.toMatch(/at checkout/i);
      expect(html, relativePath + ": no 结账时").not.toContain("结账时");
      // The counts the banner does keep are still live values.
      expect(banner(html), relativePath + ": slot counts").toContain(pricing.foundingPartnerRemainingToken);
    }
  });

  it("keeps the sentence tokenized in both source pages", async () => {
    for (const relativePath of CLOUD_PAGES) {
      const html = await readFile(`${SITE_PAGES_DIR}${relativePath}`, "utf8");
      expect(html, relativePath + ": note token").toContain(pricing.foundingDiscountNoteToken);
      // Three carriers per page: banner, visible FAQ and JSON-LD.
      expect((html.match(new RegExp(pricing.foundingDiscountNoteToken, "g")) ?? []), relativePath).toHaveLength(3);
      expect(html, relativePath + ": no hand-written code instruction").not.toMatch(/at checkout|结账时/);
    }
  });
});


// Issue #583: a visitor whose card cannot pay an overseas subscription gets a
// self-service annual USDT path on /cloud/#pricing. The address lives once, in
// pricing.json, and is filled by the Worker like every other price token; the
// amounts are the same paid-price tokens the cards lead with, so the block
// cannot drift from the price beside it, and both the struck list price and
// the 50%-off sentence disappear from the screen once the places are gone.
describe("USDT (TRC20) annual payment (Issue #583)", () => {
  const ADDRESS = pricing.usdtTrc20Address;
  // The address the maintainer confirmed on 2026-11-15 (Issue comment); pinned
  // here so a mistyped token replacement cannot ship to a wallet.
  const CONFIRMED_ADDRESS = "TWPwTNo4PMndRKi2ffGGmJkE3PwHwX8Job";
  const USDT_PAGES = ["cloud/index.html", "zh/cloud/index.html"];
  const FAQ_PAGES = [...CLOUD_PAGES, "index.html", "zh/index.html"];
  const paid = paidPriceReplacements(pricing);
  const gone = paidPriceReplacements(pricing, 0);
  const served = (html, relativePath) => serve(html, "/" + relativePath.replace(/index\.html$/, ""));
  const blockOn = (html) => html.match(/<section class="usdt-pay"[\s\S]*?<\/section>/)?.[0] ?? "";
  const strip = (html) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  const faqItems = (html) => {
    const section = html.match(/<section class="faq" id="faq"[\s\S]*?<\/section>/)?.[0] ?? "";
    return [...section.matchAll(/<details class="faq-item"(?: open)?>([\s\S]*?)<\/details>/g)].map(([, inner]) => ({
      question: strip((inner.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] ?? "").replace(/<span>[^<]*<\/span>/, "")),
      answer: strip(inner.match(/<div class="faq-answer">([\s\S]*?)<\/div>/)?.[1] ?? ""),
    }));
  };
  const faqEntities = (html) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
    .flatMap(([, script]) => JSON.parse(script))
    .flatMap((data) => data["@graph"] ?? [data])
    .filter((node) => node["@type"] === "FAQPage")
    .flatMap((node) => node.mainEntity ?? []);

  it("keeps the wallet address in one place, typed into no page", async () => {
    expect(ADDRESS, "the address the maintainer confirmed").toBe(CONFIRMED_ADDRESS);
    for (const relativePath of FAQ_PAGES) {
      const html = await readFile(SITE_PAGES_DIR + relativePath, "utf8");
      expect(html, relativePath + ": address token").toContain(pricing.usdtTrc20AddressToken);
      expect(html, relativePath + ": address typed into the page").not.toContain(ADDRESS);
    }
    // No hand-written copy anywhere in the sources or the committed build.
    for (const dir of [SITE_PAGES_DIR, PUBLIC_DIR]) {
      for (const path of await listHtmlFiles(dir)) {
        expect(await readFile(path, "utf8"), path + ": address typed in by hand").not.toContain(ADDRESS);
      }
    }
  });

  it("serves the address, the amounts and the annual-only terms in the pricing section", async () => {
    for (const relativePath of USDT_PAGES) {
      const body = await (await served(await rawPage(relativePath), relativePath)).text();
      expect(body, relativePath + ": unfilled address token").not.toContain(pricing.usdtTrc20AddressToken);
      const block = blockOn(body);
      expect(block, relativePath + ": USDT block").toBeTruthy();
      expect(block, relativePath + ": address").toContain(ADDRESS);
      expect((block.match(new RegExp(ADDRESS, "g")) ?? []), relativePath + ": addresses in the payment block").toHaveLength(1);
      // The founding price the visitor transfers first, the list price struck
      // beside it — the same token pair the pricing cards use.
      expect(block, relativePath + ": Solo founding price").toContain(">" + paid[pricing.soloPaidAnnualUsdToken] + " USDT<");
      expect(block, relativePath + ": Solo list price").toContain("<s>" + SOLO_ANNUAL_USD + " USDT</s>");
      expect(block, relativePath + ": Pro founding price").toContain(">" + paid[pricing.proPaidAnnualUsdToken] + " USDT<");
      expect(block, relativePath + ": Pro list price").toContain("<s>" + PRO_ANNUAL_USD + " USDT</s>");
      const zh = relativePath.startsWith("zh/");
      expect(block, relativePath + ": annual only").toContain(zh ? "只支持年付" : "Annual plans only");
      expect(block, relativePath + ": TRC20 network").toContain("TRC20");
      expect(block, relativePath + ": the fee is the sender's").toContain(zh ? "手续费由付款方承担" : "fee is paid by the sender");
      expect(block, relativePath + ": founding places").toContain(FOUNDING_PARTNER_LIMIT);
      // The copy button is the build's shared one, wired by demo.js: one source
      // element, one button, no page-local copy code.
      expect((block.match(/data-copy-source/g) ?? []), relativePath + ": copy sources").toHaveLength(1);
      expect((block.match(/class="code-copy-btn"/g) ?? []), relativePath + ": copy buttons").toHaveLength(1);
      expect(body.indexOf('id="pricing"'), relativePath).toBeLessThan(body.indexOf('class="usdt-pay"'));
      expect(body.indexOf('class="pricing-cards"'), relativePath).toBeLessThan(body.indexOf('class="usdt-pay"'));
    }
  });

  // The shipped bytes carry the placeholders, so this is the acceptance check
  // that matters: through the real Worker path, no page in the set leaves one
  // behind — the address and the amounts are all filled.
  it("leaves no unfilled placeholder on any of the four served pages", async () => {
    for (const relativePath of FAQ_PAGES) {
      const body = await (await served(await rawPage(relativePath), relativePath)).text();
      expect([...new Set([...body.matchAll(/__[A-Z_]+__/g)].map((match) => match[0]))], relativePath).toEqual([]);
    }
  });

  it("falls back to the list price and hides the 50% claim once the places are gone", async () => {
    for (const relativePath of USDT_PAGES) {
      let html = await readFile(SITE_PAGES_DIR + relativePath, "utf8");
      // Every token the Worker fills on this page, with the founding places at
      // zero — the state a maintainer reaches by editing pricing.json alone.
      const expired = {
        ...gone,
        [pricing.soloAnnualUsdToken]: String(pricing.soloAnnualUsd),
        [pricing.proAnnualUsdToken]: String(pricing.proAnnualUsd),
        [pricing.soloRepositoriesToken]: String(pricing.soloRepositories),
        [pricing.proRepositoriesToken]: String(pricing.proRepositories),
        [pricing.foundingPartnerLimitToken]: String(pricing.foundingPartnerLimit),
        [pricing.usdtTrc20AddressToken]: ADDRESS,
      };
      for (const [token, value] of Object.entries(expired)) html = html.replaceAll(token, value);
      const block = blockOn(html);
      expect(block, relativePath + ": founding price state").toContain('data-founding-price="off"');
      // The founding slot now carries the list price; the struck twin repeats
      // it and the stylesheet hides both it and the 50% sentence, the same
      // rule the pricing cards use for the struck price.
      expect(block, relativePath + ": Solo list price").toContain(">" + SOLO_ANNUAL_USD + " USDT<");
      expect(block, relativePath + ": Pro list price").toContain(">" + PRO_ANNUAL_USD + " USDT<");
      expect(block, relativePath + ": Solo struck twin").toContain("<s>" + SOLO_ANNUAL_USD + " USDT</s>");
      const css = await readFile(PUBLIC_DIR + "styles.css", "utf8");
      expect(css, "the strike and the 50% sentence are hidden once the places are gone")
        .toMatch(/\.usdt-pay\[data-founding-price="off"\]\s+:is\(s,\s*\.usdt-pay-founding\)\s*\{\s*display:\s*none;?\s*\}/);
    }
  });

  it("answers the USDT question on every FAQ page, JSON-LD in lockstep", async () => {
    for (const relativePath of FAQ_PAGES) {
      const body = await (await served(await rawPage(relativePath), relativePath)).text();
      const zh = relativePath.startsWith("zh/");
      expect(body, relativePath + ": the answer carries the address").toContain(ADDRESS);
      const item = faqItems(body).find((entry) => /USDT/.test(entry.question));
      expect(item, relativePath + ": a visible USDT question").toBeTruthy();
      expect(item.answer, relativePath + ": address").toContain(ADDRESS);
      expect(item.answer.toUpperCase(), relativePath + ": TRC20").toContain("TRC20");
      expect(item.answer, relativePath + ": annual only").toMatch(zh ? /只支持年付/ : /annual plans only/i);
      expect(item.answer, relativePath + ": the transfer is the founding price").toContain(zh ? "不需要优惠码" : "no code");
      const entity = faqEntities(body).find((entry) => /USDT/.test(entry.name));
      expect(entity, relativePath + ": JSON-LD USDT question").toBeTruthy();
      expect(entity.name, relativePath + ": same question").toBe(item.question);
      expect(String(entity.acceptedAnswer?.text ?? "").replace(/\s+/g, " ").trim(), relativePath + ": same answer")
        .toBe(item.answer);
    }
  });

  it("states the founding offer's USDT path in the founding answer, without a code", async () => {
    for (const relativePath of CLOUD_PAGES) {
      const body = await (await served(await rawPage(relativePath), relativePath)).text();
      const item = faqItems(body).find((entry) => /founding|创始会员/i.test(entry.question));
      expect(item, relativePath + ": founding answer").toBeTruthy();
      expect(item.answer, relativePath + ": USDT pays the founding price directly")
        .toMatch(relativePath.startsWith("zh/") ? /USDT 付款/ : /USDT payment/);
    }
  });
});

// Issue #1792: the site describes the product's start as subscribe first with
// a 14-day full refund on the first subscription, and points self-hosters at the
// repository and install guide from the pricing section. These read the built
// bytes through the real Worker path.
describe("subscription-first copy and self-host links (Issue #1792)", () => {
  const OLD_ORBI_PHRASES = [
    "14-day free trial",
    "免费试用 14 天",
    "14 days, no card",
    "14 天，不用绑卡",
    "No credit card required",
    "No credit card, no subscription",
    "no credit card, no subscription",
    "不用绑卡",
    "不用绑定信用卡",
    "Try Orbi Cloud free",
    "免费试用 Orbi Cloud",
    "free trial on your own private repository",
    "免费试用的是 Orbi Cloud",
    "14-day trial, no card",
    "the trial needs no card",
    "pricing-trial-note\">__FREE_TRIAL__ ·",
    "pricing-summary-trial\">__FREE_TRIAL__ ·",
  ];
  const isWeeklyArchive = (path) => /\/blog\/(zh\/)?orbi-weekly-\d+\//.test(path);

  it("no built page or llms file promises a free trial or no credit card for Orbi", async () => {
    const files = [
      ...(await listTextFiles(PUBLIC_DIR)).filter((path) => /\.(?:html|txt)$/.test(path)),
      `${PUBLIC_DIR}llms.txt`,
      `${PUBLIC_DIR}llms-full.txt`,
    ];
    let checked = 0;
    for (const path of new Set(files)) {
      if (isWeeklyArchive(path)) continue;
      const text = await readFile(path, "utf8");
      checked += 1;
      for (const phrase of OLD_ORBI_PHRASES) {
        expect(text, `${path}: ${phrase}`).not.toContain(phrase);
      }
      if (!path.includes("/blog/") && !path.endsWith("llms.txt") && !path.endsWith("llms-full.txt") && !text.includes("orbi-weekly-")) {
        // Product pages carry no other-product trial wording, so the broad
        // phrase is clean there too.
        expect(text, `${path}: free trial`).not.toMatch(/free trial|免费试用/i);
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  it("leaves other products' trial wording and the weekly archive intact", async () => {
    const best = await readFile(`${PUBLIC_DIR}blog/best-ai-agent-for-coding/index.html`, "utf8");
    expect(best).toContain("GitHub&#39;s 30-day Enterprise trial");
    expect(best).not.toContain("14-day free trial");
    const claude = await readFile(`${PUBLIC_DIR}compare/claude-code/index.html`, "utf8");
    expect(claude).toContain("a free first month of Pro");
    const weekly = await readFile(`${PUBLIC_DIR}zh/blog/orbi-weekly-7/index.html`, "utf8");
    expect(weekly).toContain("免费试用改成 14 天");
  });

  it("puts the refund sentence, terms link, GitHub repository and install guide in every pricing section", async () => {
    const pages = [
      { path: "index.html", zh: false, section: /<section class="pricing-summary"[\s\S]*?<\/section>/ },
      { path: "zh/index.html", zh: true, section: /<section class="pricing-summary"[\s\S]*?<\/section>/ },
      {
        path: "cloud/index.html",
        zh: false,
        section: /<section id="pricing"[\s\S]*?<\/section>\n\s*<section class="compare-section shell" aria-labelledby="cost-title">/,
      },
      {
        path: "zh/cloud/index.html",
        zh: true,
        section: /<section id="pricing"[\s\S]*?<\/section>\n\s*<section class="compare-section shell" aria-labelledby="cost-title">/,
      },
    ];
    for (const { path, zh, section } of pages) {
      const body = await (await serve(await rawPage(path), `/${path.replace(/index\.html$/, "")}`)).text();
      const block = body.match(section)?.[0] ?? "";
      expect(block, `${path}: pricing section`).toBeTruthy();
      expect(block, `${path}: refund sentence`).toMatch(zh ? /全额退款/ : /full refund/i);
      const refundWindow = zh
        ? new RegExp(`${pricing.freeTrialDays}\\s*天`)
        : new RegExp(`${pricing.freeTrialDays}[- ]day`);
      expect(block, `${path}: refund window`).toMatch(refundWindow);
      expect(block, `${path}: terms link`).toContain(`href="${zh ? "/zh" : ""}/terms/#refund"`);
      expect(block, `${path}: GitHub repository`).toContain('href="https://github.com/orbi-build/orbi"');
      expect(block, `${path}: install guide`).toContain(`href="https://docs.orbi.build${zh ? "/zh" : ""}/getting-started"`);
      expect(block, `${path}: no old promise`).not.toMatch(/free trial|免费试用|no credit card|不用绑卡/i);
    }
  });
});
