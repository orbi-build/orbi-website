#!/usr/bin/env node
// Builds every page in public/ from shared fragments plus per-page sources:
//   site/partials/nav.html     — the one primary navigation, {{SLOTS}} filled per page
//   site/partials/footer.html  — the one site footer (EN and ZH labels built in)
//   site/pages/**              — one source per page: a JSON header (lang, mirror,
//                                layout, nav params) followed by the page body with
//                                <!--@nav--> and <!--@footer--> markers where the
//                                fragments belong.
//   content/blog/<slug>.md     — one Markdown file per blog post (Issue #212),
//   content/blog/zh/<slug>.md    YAML front matter plus a CommonMark body; the
//                                build renders the body (marked) into the post
//                                template and derives the /blog/ indexes and
//                                /blog/feed.xml from the post list.
//
// Usage: node scripts/build-pages.mjs [--out <dir>]   (default: public)
//
// A `layout: "minified"` page receives both fragments joined onto one line,
// the shape those ten files were authored in; everything else gets the
// indented form. Either way the rendered fragment is byte-exact, so editing
// a fragment and rebuilding never reflows a page that declares minified.

import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { join, resolve, dirname, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { marked } from "marked";
import { renderSocialProof, validateSocialProof } from "./social-proof.mjs";
import { renderCloudEvidence, validateCloudEvidence } from "./cloud-evidence.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PAGES_DIR = join(ROOT, "site", "pages");
const PARTIALS_DIR = join(ROOT, "site", "partials");
const CONTENT_DIR = join(ROOT, "content", "blog");
const GUIDES_DIR = join(ROOT, "content", "guides");
const SOCIAL_PROOF_PATH = join(ROOT, "site", "data", "social-proof.json");
const CLOUD_EVIDENCE_PATH = join(ROOT, "site", "data", "cloud-evidence.json");
const GUIDES_DATA_PATH = join(ROOT, "site", "data", "guides.json");
// Issue #887: the author record every byline, Article author and homepage
// founder points at. One record: the site publishes one author page per
// language, and a post whose front matter names anyone else fails the build.
const AUTHORS_DATA_PATH = join(ROOT, "site", "data", "authors.json");

// Inline, first-party engagement telemetry. It sends only event metadata and
// uses Beacon so page exits do not block navigation or rendering.
const CLOUDFLARE_ANALYTICS_SCRIPT = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "44c2c3310e2e46b7955bb09f04c93fd1"}'></script>`;

// Issue #1330: PostHog product analytics and session recording, reported
// through Cloud's same-origin forwarder at /api/ph — the origin the visitor is
// already on, so beta reports to beta, production to production, and a build
// without the forwarder (local, CI) gets a 404 instead of reaching production.
// One PostHog project serves the site and Cloud, so a visitor who goes from the
// homepage into Cloud stays one session.
//
// posthog-js comes from the official snippet, which loads it from
// `<api_host>/static/array.js` — hence /api/ph/static/array.js — rather than a
// bundled npm build or a static script tag. Init waits for the load event, so
// neither the download nor the recording setup competes with the first paint.
// Autocapture and recording stay on (the SDK's defaults; the init names them
// because the Issue asks for both). Input values stay masked by the SDK's own
// recording default. PostHog's project settings must have session replay
// switched on for recordings to run; the key below is the public frontend key,
// which the browser needs to report.
const POSTHOG_SCRIPT = `<script>(function(){
  var start=function(){
    !function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],Object.defineProperty(u,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e}}),Object.defineProperty(u.people,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(){return u.toString(1)+".people (stub)"}}),o="init capture register register_once register_for_session unregister unregister_for_session getFeatureFlag getFeatureFlagResult isFeatureEnabled reloadFeatureFlags updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures on onFeatureFlags onSessionId getSurveys getActiveMatchingSurveys renderSurvey canRenderSurvey getNextSurveyStep identify setPersonProperties group resetGroups setPersonPropertiesForFlags resetPersonPropertiesForFlags setGroupPropertiesForFlags resetGroupPropertiesForFlags reset get_distinct_id getGroups get_session_id get_session_replay_url alias set_config startSessionRecording stopSessionRecording sessionRecordingStarted captureException loadToolbar get_property getSessionProperty createPersonProfile opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing clear_opt_in_out_capturing debug".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
    posthog.init("phc_nhxAwie7BY0blOSHfAbNzRGcb2rGDJInLUGPh93i8Mx",{api_host:"/api/ph",ui_host:"https://us.posthog.com",autocapture:true,disable_session_recording:false});
  };
  if(document.readyState==="complete")start();else addEventListener("load",start,{once:true});
})();</script>`;

const ENGAGEMENT_SCRIPT = `<script>(()=>{
  const endpoint="/cloud/e", start=Date.now();
  let visible=document.visibilityState!=="hidden", visibleAt=visible?start:0, visibleMs=0, interacted=false, engagedSent=false, depthSent=false, maxDepth=0;
  const send=(kind,detail,extra)=>{const body={kind,path:location.pathname};if(detail!==undefined)body.detail=String(detail);if(extra)Object.assign(body,extra);try{if(!navigator.sendBeacon(endpoint,new Blob([JSON.stringify(body)],{type:"application/json"})))console.warn("engagement_report_failed","sendBeacon returned false");}catch(error){console.warn("engagement_report_failed",error);}};
  send("visit",undefined,{search:location.search,referrer:document.referrer});
  const elapsed=()=>visibleMs+(visible?Date.now()-visibleAt:0);
  const check=()=>{if(!engagedSent&&interacted&&elapsed()>=10000){engagedSent=true;send("engaged");}};
  const schedule=()=>setTimeout(check,Math.max(0,10000-elapsed()));
  const markInteraction=()=>{interacted=true;check();};
  ["scroll","pointerdown","keydown","touchstart"].forEach(type=>addEventListener(type,markInteraction,{passive:true}));
  const depth=()=>{const height=document.documentElement.scrollHeight;maxDepth=Math.max(maxDepth,height<=0?100:Math.min(100,Math.floor((scrollY+innerHeight)/height*100)));};
  addEventListener("scroll",depth,{passive:true});
  schedule();
  const hide=()=>{depth();if(visible){visibleMs+=Date.now()-visibleAt;visible=false;}check();if(!depthSent){depthSent=true;send("scroll_depth",Math.max(25,Math.min(100,Math.floor(maxDepth/25)*25)));}};
  const show=()=>{if(!visible){visible=true;visibleAt=Date.now();schedule();}};
  addEventListener("visibilitychange",()=>document.visibilityState==="hidden"?hide():show());
  addEventListener("pagehide",hide);
  addEventListener("click",event=>{const link=event.target.closest?.("[data-cta]");if(link)send("cta_click",link.dataset.cta);},{passive:true});
  const sectionViews=new Set();
  const sectionDetail=section=>section.id||section.classList?.[0];
  if(typeof IntersectionObserver!=="undefined"){
    const sections=[...document.querySelectorAll("main section")].filter(section=>!section.parentElement?.closest("section"));
    const thresholds=[.3,...sections.map(section=>{const height=section.getBoundingClientRect().height;return height>0?Math.min(.3,innerHeight*.5/height):.3;})];
    const sectionObserver=new IntersectionObserver(entries=>{entries.forEach(entry=>{
      const detail=sectionDetail(entry.target);
      if(detail&&!sectionViews.has(entry.target)&&((entry.intersectionRatio||0)>=.3||(entry.intersectionRect?.height||0)>=innerHeight*.5)){
        sectionViews.add(entry.target);send("section_view",detail);sectionObserver.unobserve(entry.target);
      }
    });},{threshold:thresholds});
    sections.forEach(section=>sectionObserver.observe(section));
  }
})();</script>`;

// Issue #1342: a visitor who clicks a Cloud login link waits for a redirect
// that a slow connection can stretch for seconds, and a second click restarts
// it (the handoff looks like nothing happened). One shared script serves every
// login link on every page: find the link by its pathname, so no page and no
// CTA list is maintained here, and nothing listens by data-cta. The first click
// switches the link to "Opening GitHub…" / "正在打开 GitHub…", marks it
// aria-disabled and lets the browser start the jump; a further click is
// preventDefault()ed, so the redirect happens once. It does not stop
// propagation: the engagement script's cta_click beacon still records each
// click, once. When the visitor comes back with the browser's Back button the
// page is restored from the cache (pageshow with persisted), so the link is put
// back the way it was and can start a new jump.
//
// The label swap waits for the next task because it replaces the link's
// children, and the click may land on one of them — the ↗ inside the Cloud
// page's pricing CTA is a child, so it is the click's target. Detaching it
// inside this capture listener leaves the engagement script's own click
// listener (injected just before this one) with a target whose parent chain is
// gone, so its closest("[data-cta]") drops that click's cta_click beacon. The
// task boundary keeps the document intact for the rest of this dispatch and
// still lands the label before the next paint.
//
// A ⌘/Ctrl/Shift/Alt click opens the redirect in another tab or window and
// keeps this page, so it is left alone: the page is not waiting for a jump it
// never starts, and the link stays clickable here instead of sitting dead
// until the visitor reloads (there is no Back-from-GitHub pageshow to undo it).
const LOGIN_HANDOFF_SCRIPT = `<script data-login-handoff>(()=>{
  const login=new RegExp("^(?:/zh)?/cloud/login/?$"), pending=new Map();
  const pendingLabel=/^zh/i.test(document.documentElement.lang)?"正在打开 GitHub…":"Opening GitHub…";
  addEventListener("click",event=>{
    if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const link=event.target.closest?.("a[href]");
    if(!link||!login.test(link.pathname))return;
    if(pending.has(link)){event.preventDefault();return;}
    pending.set(link,link.innerHTML);
    link.setAttribute("aria-disabled","true");
    setTimeout(()=>{link.textContent=pendingLabel;},0);
  },true);
  addEventListener("pageshow",event=>{
    if(!event.persisted)return;
    pending.forEach((html,link)=>{link.innerHTML=html;link.removeAttribute("aria-disabled");});
    pending.clear();
  });
})();</script>`;

// The four pages that carry the data-driven social-proof section (Issue #226):
// the two homes render the capped grid, the two evidence pages the full
// grouped list. A page in this map without the <!--@social-proof--> marker
// fails the build, like a blog index without <!--@posts-->.
const SOCIAL_PROOF_VARIANTS = {
  "index.html": "home",
  "zh/index.html": "home",
  "evidence/index.html": "evidence",
  "zh/evidence/index.html": "evidence",
};

// Footer deep dives, in the order the /compare/ grid and the browser smoke
// test pin them. Href prefix per language; anchor text is the competitors'
// shared "Orbi vs X" naming (the ZH pages' own h1 wording).
const DEEP_DIVES = [
  ["orca", "Orbi vs Orca"],
  ["openclaw", "Orbi vs OpenClaw"],
  ["github-copilot-coding-agent", "Orbi vs GitHub Copilot cloud agent"],
  ["managed-agents", "Orbi vs Claude Managed Agents"],
  ["claude-code", "Orbi vs Claude Code"],
  ["openhands", "Orbi vs OpenHands"],
  ["hermes-agent", "Orbi vs Hermes Agent"],
  ["keelen", "Orbi vs Keelen"],
  ["codex", "Orbi vs OpenAI Codex"],
  ["devin", "Orbi vs Devin"],
  ["jules", "Orbi vs Google Jules"],
  ["cursor", "Orbi vs Cursor Cloud Agents"],
];

// Footer guides row (Issue #611): the SEO landing pages lived only in the
// sitemap — no internal page linked them — so the footer carries a guides row
// next to the compare row, giving every URL below a sitewide inbound link.
// [EN href, ZH href, EN label, ZH label]; labels are short forms of each
// page's own H1, matching the anchors already used inside the site body.
const GUIDES = [
  ["/guides/issue-to-release/", "/zh/guides/issue-to-release/", "Issue to release", "Issue 到发版"],
  ["/guides/ci-gates/", "/zh/guides/ci-gates/", "CI gates", "CI 门禁"],
  [
    "/guides/auto-merge-ai-prs/",
    "/zh/guides/auto-merge-ai-prs/",
    "Auto-merge AI PRs",
    "自动合并 AI PR",
  ],
  [
    "/guides/autonomous-coding-agent/",
    "/zh/guides/autonomous-coding-agent/",
    "Autonomous coding agent",
    "自主编程 agent",
  ],
  [
    "/guides/self-hosted-coding-agent/",
    "/zh/guides/self-hosted-coding-agent/",
    "Self-hosted coding agent",
    "自托管编程 agent",
  ],
  [
    "/guides/codex-github-issues/",
    "/zh/guides/codex-github-issues/",
    "Codex on GitHub Issues",
    "Codex 处理 GitHub Issue",
  ],
  ["https://aiready.sh/", "https://aiready.sh/zh/", "ai-ready: 12 factors", "ai-ready 十二要素"],
];

// Everything in the fragments that is a pure function of the page language.
const LANG = {
  en: {
    homeHref: "/",
    homeAria: "Orbi home",
    toggleAria: "Open navigation",
    toggleOpen: "Open navigation",
    toggleClose: "Close navigation",
    navAria: "Primary navigation",
    systemLabel: "How it works",
    guidesLabel: "Guides",
    guidesHref: "/guides/",
    comparisonsLabel: "Orbi vs alternatives",
    costLabel: "Pricing",
    evidenceLabel: "Orbi builds Orbi",
    proofHubLabel: "Public delivery records",
    // Issue #1668: the home footer links Cloud's live delivery data hub.
    deliveryDataLabel: "Delivery data",
    docsLabel: "Docs",
    methodLabel: "ai-ready: 12 factors",
    methodHref: "/aiready/",
    benchmarkLabel: "How we test the harness",
    benchmarkHref: "/benchmark/",
    piSeriesLabel: "Pi series: how Orbi is built",
    selfHostedDocsLabel: "Self-hosted Docs",
    blogLabel: "Blog",
    contributeLabel: "Open source contributions",
    costPerPrLabel: "Cost per merged PR",
    productHeading: "Product",
    resourcesHeading: "Resources",
    guidesHeading: "Guides",
    compareHeading: "Compare",
    companyHeading: "Company",
    // Issue #1173: the badge row is the site's "featured on" wall, not a list
    // of friends, and it carries the pause/play control the marquee needs.
    friendsLabel: "Featured on",
    friendsAria: "Featured on",
    friendsPauseLabel: "Pause",
    friendsPlayLabel: "Play",
    // Issue #1439: the ToolPilot badge page is linked from the badge row that
    // already carries every directory backlink, so the page (and the badge
    // backlink it holds) is not orphaned. The row keeps every entry's own
    // language tree: /toolpilot/ here, /zh/toolpilot/ on the ZH pages.
    friendsToolpilotLabel: "ToolPilot badge",
    // Issue #1613: Awesome Tools' free listing needs a dofollow backlink on a
    // page that links to at most 50 other sites, and the home page's badge row
    // links that page — one ordinary link, in the home page's own language tree.
    friendsAwesomeToolsLabel: "Awesome Tools listing",
    langGroupAria: "Language",
    currentLangLabel: "EN",
    otherLangAttr: "zh-CN",
    otherLangLabel: "ZH",
    otherLangAria: "简体中文",
    langPrefix: "",
    tagline: "Software production that survives the session.",
    footerNavAria: "Footer navigation",
    docsHref: "https://docs.orbi.build",
    navDocsHref: "https://cloud-docs.orbi.build/?ref=nav",
    cloudDocsHref: "https://cloud-docs.orbi.build/?ref=footer",
    cloudDocsLabel: "Cloud Docs",
    applyLabel: "Try Cloud with GitHub",
    cloudLabel: "Cloud",
    compareLabel: "Compare",
    faqLabel: "FAQ",
    releasesLabel: "Releases",
    statusLabel: "Status",
    trustLabel: "Trust & security",
    privacyLabel: "Privacy",
    termsLabel: "Terms",
    // Issue #1479: the site-level About page opens the Company group.
    aboutLabel: "About",
    supportLabel: "Support",
    roadmapLabel: "Roadmap",
    deepAria: "Compare deep dives",
    deepSpan: "Compare",
    guidesAria: "Guides",
    guidesSpan: "Guides",
  },
  zh: {
    homeHref: "/zh/",
    homeAria: "Orbi 首页",
    toggleAria: "打开导航菜单",
    toggleOpen: "打开导航菜单",
    toggleClose: "关闭导航菜单",
    navAria: "主导航",
    systemLabel: "产品怎么运作",
    guidesLabel: "指南",
    guidesHref: "/zh/guides/",
    comparisonsLabel: "与同类工具对比",
    costLabel: "价格",
    evidenceLabel: "Orbi 交付自己的记录",
    proofHubLabel: "公开的交付记录",
    deliveryDataLabel: "交付数据",
    docsLabel: "文档",
    methodLabel: "ai-ready 12 要素",
    methodHref: "/aiready/zh/",
    benchmarkLabel: "我们怎么测 harness",
    benchmarkHref: "/zh/benchmark/",
    piSeriesLabel: "Pi 系列：Orbi 是怎么实现的",
    selfHostedDocsLabel: "自托管文档",
    blogLabel: "博客",
    contributeLabel: "开源贡献",
    costPerPrLabel: "每个 PR 花多少钱",
    productHeading: "产品",
    resourcesHeading: "资源",
    guidesHeading: "指南",
    compareHeading: "对比",
    companyHeading: "公司",
    friendsLabel: "收录于",
    friendsAria: "收录于",
    friendsPauseLabel: "暂停",
    friendsPlayLabel: "播放",
    friendsToolpilotLabel: "ToolPilot 徽章",
    friendsAwesomeToolsLabel: "Awesome Tools 收录页",
    langGroupAria: "语言",
    currentLangLabel: "ZH",
    otherLangAttr: "en",
    otherLangLabel: "EN",
    otherLangAria: "English",
    langPrefix: "/zh",
    tagline: "不会随 Session 消失的软件生产。",
    footerNavAria: "页脚导航",
    docsHref: "https://docs.orbi.build/zh",
    navDocsHref: "https://cloud-docs.orbi.build/zh/?ref=nav",
    cloudDocsHref: "https://cloud-docs.orbi.build/?ref=footer",
    cloudDocsLabel: "Cloud 文档",
    applyLabel: "用 GitHub 试用 Cloud",
    cloudLabel: "Cloud",
    compareLabel: "竞品对比",
    faqLabel: "常见问题",
    releasesLabel: "发布记录",
    statusLabel: "状态",
    trustLabel: "信任与安全",
    privacyLabel: "隐私政策",
    termsLabel: "服务条款",
    aboutLabel: "关于",
    supportLabel: "支持",
    roadmapLabel: "路线图",
    deepAria: "竞品深度对比",
    deepSpan: "深度对比",
    guidesAria: "指南",
    guidesSpan: "指南",
  },
};

function fill(template, slots) {
  let out = template;
  for (const [name, value] of Object.entries(slots)) {
    out = out.replaceAll(`{{${name}}}`, value);
  }
  // Every `{{NAME}}` left here is an unfilled slot, with one exception: a
  // guide documenting a GitHub Actions workflow writes
  // `${{ secrets.ANTHROPIC_API_KEY }}`, a GitHub expression rather than a slot,
  // and that has to survive the build and reach the reader's clipboard.
  const leftover = out
    .replace(/\$\{\{[^{}]*\}\}/g, "")
    .match(/\{\{[^{}]*\}\}/g)
    ?.join(", ");
  if (leftover) {
    throw new Error(`fragment has unfilled slots: ${leftover}`);
  }
  return out;
}

// Issue #610: a page that also lives on another host (aiready.sh serves the
// aiready pages) prefixes its chrome links with the site base, so nav and
// footer links land on orbi.build instead of dead paths on the other host.
function withSiteBase(nav, href) {
  return nav?.siteBase && href.startsWith("/") ? `${nav.siteBase}${href}` : href;
}

export function renderNav(page, partial = NAV_PARTIAL) {
  if (!partial) throw new Error("nav partial not loaded; call buildPages() first or pass the partial");
  const t = LANG[page.lang];
  const n = page.nav;
  if (!n) throw new Error(`${page.output}: page has no nav params`);
  const base = (href) => withSiteBase(n, href);
  const costAttrs = n.costCurrent ? ' aria-current="page"' : "";
  return fill(partial, {
    HOME_HREF: base(t.homeHref),
    HOME_ARIA: t.homeAria,
    TOGGLE_ARIA: t.toggleAria,
    TOGGLE_OPEN: t.toggleOpen,
    TOGGLE_CLOSE: t.toggleClose,
    NAV_ID: n.navId,
    NAV_ARIA: t.navAria,
    SYSTEM_HREF: base(n.systemHref),
    SYSTEM_LABEL: t.systemLabel,
    COST_HREF: base(n.costHref),
    COST_ATTRS: costAttrs,
    COST_LABEL: t.costLabel,
    DOCS_HREF: t.navDocsHref,
    DOCS_LABEL: t.docsLabel,
    APPLY_LABEL: t.applyLabel,
    CLOUD_HREF: base(`${t.langPrefix}/cloud/login`),
  });
}

// Issue #1466: site/partials/footer.html marks its directory badge row with
// these two markers, so the footer keeps the row on the two language homes and
// drops it whole from every other page — no inner page pays a backlink to each
// directory.
// Each marker owns its line, trailing newline included, so dropping the row
// leaves no blank line behind and keeping it reproduces the partial as before.
const FRIENDS_ROW_START = "<!--@footer-friends-->\n";
const FRIENDS_ROW_END = "<!--@/footer-friends-->\n";

function footerPartial(isHome) {
  const start = FOOTER_PARTIAL.indexOf(FRIENDS_ROW_START);
  const end = FOOTER_PARTIAL.indexOf(FRIENDS_ROW_END);
  if (start < 0 || end < start) {
    throw new Error(
      "site/partials/footer.html: missing the <!--@footer-friends--> markers (Issue #1466)"
    );
  }
  const before = FOOTER_PARTIAL.slice(0, start);
  const row = FOOTER_PARTIAL.slice(start + FRIENDS_ROW_START.length, end);
  const after = FOOTER_PARTIAL.slice(end + FRIENDS_ROW_END.length);
  return before + (isHome ? row : "") + after;
}

export function renderFooter(page) {
  const t = LANG[page.lang];
  const isHome = page.output === "index.html" || page.output === "zh/index.html";
  // The #faq anchor lives on the language home; other pages need the absolute
  // path in front — "/#faq" on EN pages, "/zh/#faq" on ZH pages
  // (Issue #106: the anchor-prefix rule).
  const anchorPrefix = isHome ? "" : `${t.langPrefix}/`;
  const base = (href) => withSiteBase(page.nav, href);
  const currentLine = `<span aria-current="page">${t.currentLangLabel}</span>`;
  const otherLine = `<a href="${base(page.nav.langSwitchHref)}" lang="${t.otherLangAttr}" aria-label="${t.otherLangAria}">${t.otherLangLabel}</a>`;
  const [lineA, lineB] = page.nav.langCurrentFirst
    ? [currentLine, otherLine]
    : [otherLine, currentLine];
  // Issue #1668: only the two language homes link the live delivery data hub;
  // inner pages keep the shared footer, like the home-only badge row.
  const resourcesLinks = [
    `<li><a href="${base(`${t.langPrefix}/evidence/`)}">${t.evidenceLabel}</a></li>`,
    `<li><a href="${base(`${t.langPrefix}/proof/`)}">${t.proofHubLabel}</a></li>`,
    `<li><a href="${base(t.benchmarkHref)}">${t.benchmarkLabel}</a></li>`,
    `<li><a href="${base(`${t.langPrefix}/guides/pi-coding-agent/`)}">${t.piSeriesLabel}</a></li>`,
    `<li><a href="${base(`${t.langPrefix}/cost/`)}">${t.costPerPrLabel}</a></li>`,
    `<li><a href="${base(t.methodHref)}">${t.methodLabel}</a></li>`,
    `<li><a href="${base(page.nav.compareHref)}">${t.comparisonsLabel}</a></li>`,
    `<li><a href="${base(`${t.langPrefix}/blog/`)}">${t.blogLabel}</a></li>`,
    `<li><a href="${base(`${t.langPrefix}/blog/ai-contribute-to-open-source/`)}">${t.contributeLabel}</a></li>`,
    `<li><a href="${t.docsHref}">${t.selfHostedDocsLabel}</a></li>`,
    `<li><a href="${t.cloudDocsHref}">${t.cloudDocsLabel}</a></li>`,
    `<li><a href="${base(`${anchorPrefix}#faq`)}">${t.faqLabel}</a></li>`,
  ];
  if (isHome) {
    resourcesLinks.unshift(
      `<li><a href="${base(`${t.langPrefix}/data/`)}">${t.deliveryDataLabel}</a></li>`,
    );
  }
  const deepLinks = DEEP_DIVES.map(
    ([slug, name]) =>
      `      <a href="${base(`${t.langPrefix}/compare/${slug}/`)}">${name}</a>`
  ).join("\n");
  const guideLinks = GUIDES.map(
    ([en, zh, enLabel, zhLabel]) =>
      `      <a href="${base(t.langPrefix ? zh : en)}">${t.langPrefix ? zhLabel : enLabel}</a>`
  ).join("\n");
  return `${renderSubscribe(page.lang)}\n  <script src="/subscribe.js" defer></script>\n\n${fill(footerPartial(isHome), {
    HOME_HREF: base(t.homeHref),
    HOME_ARIA: t.homeAria,
    TAGLINE: t.tagline,
    FOOTER_NAV_ARIA: t.footerNavAria,
    PRODUCT_HEADING: t.productHeading,
    PRODUCT_LINKS: [`<li><a href="${base(`${t.langPrefix}/cloud/`)}">${t.cloudLabel}</a></li>`,`<li><a href="${base(`${t.langPrefix}/cloud/#pricing`)}">${t.costLabel}</a></li>`,`<li><a href="${base(page.nav.systemHref)}">${t.systemLabel}</a></li>`,`<li><a href="${base(`${t.langPrefix}/evidence/`)}">${t.evidenceLabel}</a></li>`,`<li><a href="${base(`${t.langPrefix}/trust/`)}">${t.trustLabel}</a></li>`,`<li><a href="https://github.com/orbi-build/orbi/releases">${t.releasesLabel}</a></li>`,`<li><a href="https://status.orbi.build">${t.statusLabel}</a></li>`].join(""),
    RESOURCES_HEADING: t.resourcesHeading,
    // Issue #845: the Pi hub is a series overview (how Orbi itself is built),
    // not a user how-to, so it sits here next to the benchmark entry.
    RESOURCES_LINKS: resourcesLinks.join(""),
    GUIDES_HEADING: t.guidesHeading,
    GUIDES_LINKS: `<li><a href="${base(t.guidesHref)}">${t.guidesLabel}</a></li>${guideLinks.replaceAll("      ", "").replaceAll("\n", "").replaceAll("<a ", "<li><a ").replaceAll("</a>", "</a></li>")}`,
    COMPARE_HEADING: t.compareHeading,
    COMPARE_LINKS: `${deepLinks.replaceAll("      ", "").replaceAll("\n", "").replaceAll("<a ", "<li><a ").replaceAll("</a>", "</a></li>")}<li><a href="${base(`${t.langPrefix}/compare/`)}">${t.compareLabel === "竞品对比" ? "全部对比" : "All comparisons"}</a></li>`,
    COMPANY_HEADING: t.companyHeading,
    COMPANY_LINKS: [`<li><a href="${base(`${t.langPrefix}/about/`)}">${t.aboutLabel}</a></li>`,`<li><a href="${base(`${t.langPrefix}/support/`)}">${t.supportLabel}</a></li>`,`<li><a href="https://github.com/orbi-build/orbi/milestones">${t.roadmapLabel}</a></li>`,`<li><a href="${base(`${t.langPrefix}/privacy/`)}">${t.privacyLabel}</a></li>`,`<li><a href="${base(`${t.langPrefix}/terms/`)}">${t.termsLabel}</a></li>`,`<li><a href="https://github.com/orbi-build/orbi">GitHub</a></li>`,`<li><a href="https://x.com/xqliu" rel="me">X</a></li>`,`<li><a href="https://www.youtube.com/@orbibuild" rel="me">YouTube</a></li>`,`<li><a href="https://www.reddit.com/r/OrbiBuild/">Reddit</a></li>`].join(""),
    LANGUAGE_SWITCH: `<div class="footer-language language" role="group" aria-label="${t.langGroupAria}">${lineA}${lineB}</div>`,
    FRIENDS_ARIA: t.friendsAria,
    FRIENDS_LABEL: t.friendsLabel,
    FRIENDS_PAUSE_LABEL: t.friendsPauseLabel,
    FRIENDS_PLAY_LABEL: t.friendsPlayLabel,
    FRIENDS_TOOLPILOT_HREF: base(`${t.langPrefix}/toolpilot/`),
    FRIENDS_TOOLPILOT_LABEL: t.friendsToolpilotLabel,
    FRIENDS_AWESOMETOOLS_HREF: base(`${t.langPrefix}/awesome-tools/`),
    FRIENDS_AWESOMETOOLS_LABEL: t.friendsAwesomeToolsLabel,
  })}`;
}

// "minified" pages authored their chrome on one line: join the fragment's
// lines with nothing. Text content is never split across those lines, so
// trimming line edges cannot eat a byte of content. The pretty form drops
// the template file's trailing newline: the marker it replaces sits mid-page,
// and the page source owns the line breaks around it.
function toLayout(fragment, layout) {
  const body = fragment.replace(/\n$/, "");
  if (layout === "minified") return body.split("\n").map((l) => l.trim()).join("");
  if (layout === "pretty") return body;
  throw new Error(`unknown layout ${JSON.stringify(layout)}`);
}

function parsePage(name, source) {
  const match = source.match(/^<!--orbi:page\n([\s\S]*?)\n-->\n/);
  if (!match) throw new Error(`${name}: missing the <!--orbi:page ...--> JSON header`);
  let header;
  try {
    header = JSON.parse(match[1]);
  } catch (error) {
    throw new Error(`${name}: header is not valid JSON: ${error.message}`);
  }
  return { ...header, body: source.slice(match[0].length) };
}

// The public/ URL a page's output path maps to: "cloud/index.html" →
// "/cloud/", "index.html" → "/".
export function pathToHref(output) {
  return `/${output.replace(/index\.html$/, "")}`.replace("//", "/");
}

function contentKey(output) {
  return output.replace(/^zh\//, "").replace(/\/index\.html$/, "");
}

function renderBreadcrumb(page) {
  const href = pathToHref(page.output);
  const zh = page.lang === "zh";
  const isGuide = contentKey(page.output).startsWith("guides/");
  const root = zh ? "/zh/" : "/";
  const section = isGuide ? (zh ? "指南" : "Guides") : (zh ? "竞品对比" : "Compare");
  const sectionHref = isGuide ? `${root}guides/` : `${root}compare/`;
  const current = page.body.match(/<h1\b[^>]*>([^<]+)<\/h1>/)?.[1];
  if (!current) throw new Error(`${page.source}: breadcrumb page needs a plain-text h1`);
  const items = [{ name: zh ? "首页" : "Home", item: `https://orbi.build${root}` }, { name: section, item: `https://orbi.build${sectionHref}` }, { name: current, item: `https://orbi.build${href}` }];
  const json = JSON.stringify({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map((entry, index) => ({ "@type": "ListItem", position: index + 1, name: entry.name, item: entry.item })) });
  return `<nav class="breadcrumbs compare-hero shell" aria-label="${zh ? "面包屑" : "Breadcrumb"}"><a href="${root}">${zh ? "首页" : "Home"}</a><span aria-hidden="true"> › </span><a href="${sectionHref}">${section}</a><span aria-hidden="true"> › </span><span aria-current="page" title="${escAttr(current)}">${escAttr(current)}</span></nav><script type="application/ld+json">${json}</script>`;
}

function renderRelated(page, data) {
  const key = contentKey(page.output);
  const related = data.related[key] || [];
  const zh = page.lang === "zh";
  if (!related.length) return "";
  const links = related.map((target) => {
    const slug = target.replace(/^guides\//, "").replace(/^compare\//, "");
    const guide = data.guides.find((entry) => entry.slug === slug);
    const label = target.startsWith("guides/") ? guide?.[zh ? "zh" : "en"]?.title : `Orbi vs ${slug.replaceAll("-", " ")}`;
    return `<li><a href="${zh ? "/zh/" : "/"}${target}/">${escAttr(label)}</a></li>`;
  }).join("");
  const heading = key.startsWith("guides/") ? (zh ? "相关对比" : "Related comparisons") : (zh ? "相关指南" : "Related guides");
  return `<section class="related-links shell" aria-labelledby="related-links-title"><h2 id="related-links-title">${heading}</h2><ul>${links}</ul></section>`;
}

function renderGuideIndex(page, data) {
  const zh = page.lang === "zh";
  return data.guides.map((guide) => { const copy = guide[zh ? "zh" : "en"]; return `<article class="guide-index-entry"><a class="guide-index-link" href="${zh ? "/zh/" : "/"}guides/${guide.slug}/"><h2 class="guide-index-title">${escAttr(copy.title)}</h2><p class="guide-index-summary">${escAttr(copy.summary)}</p></a></article>`; }).join("\n");
}

// Attribute-value escaping for the generated meta lines, index entries and
// feed items (the hand-written page bodies escape their own copy).
function escAttr(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// Issue #887: the author page a language's posts link to. The record in
// site/data/authors.json carries the slug, so the byline, the Article JSON-LD
// and the pages' own output all derive from one value.
function authorHref(author, lang) {
  return `${lang === "zh" ? "/zh" : ""}/about/${author.slug}/`;
}

// The author record the build renders bylines and structured data from. Every
// field is required: a missing one would ship a byline without a target.
export async function loadAuthor(path = AUTHORS_DATA_PATH) {
  const label = relative(ROOT, path).split("\\").join("/");
  const author = JSON.parse(await readFile(path, "utf8"));
  for (const field of ["name", "slug"]) {
    if (typeof author[field] !== "string" || author[field].trim() === "") {
      throw new Error(`${label}: missing "${field}"`);
    }
  }
  if (!Array.isArray(author.sameAs) || author.sameAs.length === 0) {
    throw new Error(`${label}: missing "sameAs"`);
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(author.slug)) {
    throw new Error(`${label}: "slug" is not URL-safe: ${author.slug}`);
  }
  return author;
}

// --- Blog posts: Markdown files under content/blog (Issue #212) ---

// The blog's YAML subset: one `key: value` per line, values are plain
// single-line strings (they may contain colons — the split is on the first
// one). This keeps the dependency count at one: marked renders, this reads.
export function parseFrontMatter(displayName, source) {
  const match = source.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) throw new Error(`${displayName}: missing the --- front-matter block`);
  const fields = {};
  for (const line of match[1].split("\n")) {
    if (!line.trim()) continue;
    const pair = line.match(/^([A-Za-z_]+):\s?(.*)$/);
    if (!pair) throw new Error(`${displayName}: front-matter line is not "key: value": ${JSON.stringify(line)}`);
    fields[pair[1]] = pair[2].trim();
  }
  return { fields, body: source.slice(match[0].length) };
}

// Issue #1657: the Markdown original that ships beside a rendered page, at
// `<page>/index.md`. The front matter carries only what a reader of the
// Markdown needs — title, date, the revision date when pinned — and the body
// is the authored Markdown with the build's own markers removed
// (`<!--@credits-calculator-->`, `<!--@series:…-->`).
function markdownOutput(output) {
  return output.replace(/index\.html$/, "index.md");
}

export function renderMarkdownSource({ title, date, updated, body }) {
  const fields = ["---", `title: ${JSON.stringify(title)}`, `date: ${date}`];
  if (updated) fields.push(`updated: ${updated}`);
  fields.push("---");
  // Only the build's own markers and the escapes of a build placeholder go:
  // the authored bytes (including a fenced block's blank lines) stay exactly
  // as written.
  const text = body
    .replace(/<!--@[\s\S]*?-->/g, "")
    // A placeholder the body had to write with every underscore escaped
    // (\_\_FREE\_TRIAL\_\_) so marked renders it literally instead of
    // <strong> goes back to its plain form: the Markdown original is not
    // rendered, and the serving code fills the plain token in.
    .replace(/(?:\\_){2}(?:[A-Za-z0-9]|\\_)+(?:\\_){2}/g, (run) => run.replaceAll("\\_", "_"))
    .trim();
  return `${fields.join("\n")}\n\n${text}\n`;
}

// One content file -> one validated post record. displayName is the path
// relative to the content directory ("docker-image-third-try.md",
// "zh/docker-image-third-try.md"); the directory half fixes the expected lang,
// so front matter contradicting the location fails the build. The slug is the
// file name; the output path follows the site's directory convention.
// `mirror` (Issue #214) is the optional declared counterpart slug in the
// other language directory; collectPosts resolves it to the switcher target
// once both sides exist.
const POST_HTML_TAGS = new Set(["figure", "figcaption", "img", "iframe"]);
const POST_SVG_TAGS = new Set([
  "svg", "title", "desc", "g", "defs", "use", "symbol", "rect", "circle", "ellipse", "line",
  "polyline", "polygon", "path", "text", "tspan", "textpath", "marker", "lineargradient",
  "radialgradient", "stop", "clippath", "mask", "pattern",
]);

const HTML_TAG = /<\/?([A-Za-z][\w-]*)(?:"[^"]*"|'[^']*'|[^'"<>])*>/g;
const HTML_ATTRIBUTE = /\s([A-Za-z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s'"=<>`]+)))?/g;

function tagAttributes(markup) {
  const attributes = new Map();
  for (const match of markup.matchAll(HTML_ATTRIBUTE)) {
    attributes.set(match[1].toLowerCase(), match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
}

function requireSvgAccessibleName(label, svg) {
  const ariaLabel = svg.attributes.get("aria-label")?.trim();
  const role = svg.attributes.get("role")?.trim().toLowerCase();
  if (!(role === "img" && ariaLabel) && !svg.hasTitle) {
    throw new Error(`${label}: every <svg> in a blog body needs a non-empty aria-label with role="img" or a non-empty <title>`);
  }
}

function validateSvgMarkup(label, html) {
  const svgStack = [];
  const titleStack = [];

  for (const match of html.matchAll(HTML_TAG)) {
    const markup = match[0];
    const tag = match[1].toLowerCase();
    const closing = markup.startsWith("</");
    const selfClosing = /\/\s*>$/.test(markup);
    const attributes = closing ? new Map() : tagAttributes(markup);

    for (const name of attributes.keys()) {
      if (name.startsWith("on")) throw new Error(`${label}: event handler attributes are not allowed in a blog body`);
    }

    if (closing) {
      if (tag === "title" && titleStack.length > 0) {
        const title = titleStack.pop();
        if (html.slice(title.contentStart, match.index).replace(/<[^>]*>/g, "").trim()) {
          for (const svg of svgStack) svg.hasTitle = true;
        }
      } else if (tag === "svg" && svgStack.length > 0) {
        requireSvgAccessibleName(label, svgStack.pop());
      }
      continue;
    }

    if (tag === "svg") {
      const svg = { attributes, hasTitle: false };
      svgStack.push(svg);
      if (selfClosing) requireSvgAccessibleName(label, svgStack.pop());
    }

    if (svgStack.length > 0) {
      for (const name of ["href", "xlink:href"]) {
        if (attributes.has(name) && !attributes.get(name).trim().startsWith("#")) {
          throw new Error(`${label}: external SVG href is not allowed; use a local #id reference`);
        }
      }
      if (tag === "title" && !selfClosing) titleStack.push({ contentStart: match.index + markup.length });
    }
  }

  for (const svg of svgStack) requireSvgAccessibleName(label, svg);
}

// Markdown remains CommonMark, but these tags are deliberately allowed for
// article media. SVG gets a separate safety/accessibility pass below.
export function validatePostBody(label, body) {
  const prose = body.replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, "");
  for (const match of prose.matchAll(/<\/?([A-Za-z][\w-]*)(?:\s[^>]*)?>/g)) {
    const tag = match[1].toLowerCase();
    if (!POST_HTML_TAGS.has(tag) && !POST_SVG_TAGS.has(tag)) throw new Error(`${label}: HTML tag <${tag}> is not allowed in blog body`);
    if (tag === "img" && !match[0].match(/\balt\s*=\s*["'][^"']+\s*["']/i)) {
      throw new Error(`${label}: every <img> in a blog body needs a non-empty alt`);
    }
  }
  validateSvgMarkup(label, prose);
}

// Every table of a Markdown article (blog post or guide) is the Design
// System's article table (components/DataTable, "Article comparison
// matrices"; Issue #975): it keeps its native form at every width with a pinned
// first column, inside one focusable .post-table-scroll region, so a wide table
// scrolls inside the article instead of dragging the page or stacking into
// bordered cards. This is the default, not an opt-in: #975 first shipped it
// behind a `table_layout: comparison` front-matter line, and the next post
// written without that line (codex-usage-limits) went out stacked. The
// localized hint is emitted just above the region, so a footnote directly
// under the table stays directly under the table; it ships hidden and demo.js
// shows it only while the table actually overflows.
export function wrapRenderedTables(html, lang) {
  const hint = TABLE_HINTS[lang];
  if (!hint) throw new Error(`wrapRenderedTables: no table hint for language "${lang}"`);
  const tableTag = /<\/?table\b[^>]*>/gi;

  function renderRange(start, end) {
    let output = "";
    let cursor = start;
    while (cursor < end) {
      tableTag.lastIndex = cursor;
      const opening = tableTag.exec(html);
      if (!opening || opening.index >= end || opening[0].startsWith("</")) {
        output += html.slice(cursor, end);
        break;
      }
      output += html.slice(cursor, opening.index);
      let depth = 1;
      let scan = opening.index + opening[0].length;
      let closingStart = -1;
      let closingEnd = -1;
      while (depth > 0) {
        tableTag.lastIndex = scan;
        const tag = tableTag.exec(html);
        if (!tag || tag.index >= end) throw new Error("rendered blog table is missing its closing tag");
        if (tag[0].startsWith("</")) {
          depth -= 1;
          if (depth === 0) {
            closingStart = tag.index;
            closingEnd = tag.index + tag[0].length;
          }
        } else {
          depth += 1;
        }
        scan = tag.index + tag[0].length;
      }
      const table = `${opening[0]}${renderRange(opening.index + opening[0].length, closingStart)}${html.slice(closingStart, closingEnd)}`;
      output += `<p class="post-table-hint" hidden>${escAttr(hint)}</p><div class="post-table-scroll" tabindex="0" role="region" aria-label="${escAttr(hint)}">${comparisonTable(table)}</div>`;
      cursor = closingEnd;
    }
    return output;
  }

  return renderRange(0, html.length);
}

// Issue #1459: the credits estimator that sits under the rate table of the
// Codex credits post. Its rates are the page's own: the build reads them out of
// the article table above the marker and writes them onto each <option>, and
// demo.js recalculates from those attributes, so the numbers exist once in the
// source — in the rate table — instead of a second time inside a script. The
// no-JavaScript result is computed here from the same rows, so it cannot drift
// from the table either.
const CREDITS_CALCULATOR_MARKER = "<!--@credits-calculator-->";
// The example the prose quotes: one task on GPT-6.1 Sol, paid from 1,000
// credits. The widget starts on these numbers.
const CREDITS_CALCULATOR_DEFAULT_MODEL = "GPT-6.1 Sol";
const CREDITS_CALCULATOR_EXAMPLE = { fresh: 50000, cached: 150000, output: 10000, balance: 1000 };

const CREDITS_CALCULATOR_COPY = {
  en: {
    title: "Estimate what a task costs in credits",
    model: "Model",
    fresh: "Fresh input tokens",
    cached: "Cached input tokens",
    output: "Output tokens",
    balance: "Credits balance",
    fast: "Fast (credits double)",
    error: "Enter 0 or a larger number in every token field and the balance.",
    result: (cost, tasks) =>
      `About <strong data-credits-cost>${cost}</strong> credits per task; your balance covers about <strong data-credits-tasks>${tasks}</strong> tasks like this.`,
  },
  zh: {
    title: "算一下你的任务要多少 credits",
    model: "模型",
    fresh: "新输入 token",
    cached: "缓存输入 token",
    output: "输出 token",
    balance: "credits 余额",
    fast: "Fast（扣量翻倍）",
    error: "每个 token 输入框和余额都填 0 或更大的数字。",
    result: (cost, tasks) =>
      `这个任务约花 <strong data-credits-cost>${cost}</strong> credits；手上的余额大约够 <strong data-credits-tasks>${tasks}</strong> 个这样的任务。`,
  },
};

function trimTrailingZeros(text) {
  return text.includes(".") ? text.replace(/0+$/, "").replace(/\.$/, "") : text;
}

// The prose quotes "about 5.4", "about 10.8" and "about 0.29" credits: one
// decimal at or above 1, two below it, where one decimal would erase the
// difference. A task count keeps three significant digits with thousands
// separators — 186, 93, 3,480 — the way the article reads.
export function formatCredits(value) {
  return trimTrailingZeros(value.toFixed(value < 1 ? 2 : 1));
}

export function formatTasks(value) {
  if (!(value >= 1)) return trimTrailingZeros(value.toFixed(2));
  const step = 10 ** Math.max(0, String(Math.floor(value)).length - 3);
  return String(Math.round(value / step) * step).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// The rows of the article table above the marker ("model | input | cached
// input | output", per million tokens). Anything else fails the build rather
// than shipping an estimator that reads a table it was not written for.
function creditsRateRows(label, tableHtml) {
  const body = tableHtml.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i)?.[1];
  if (!body) throw new Error(`${label}: the table above ${CREDITS_CALCULATOR_MARKER} has no body rows`);
  const rows = [];
  for (const row of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((cell) => tableCellText(cell[1]));
    const rates = cells.slice(1).map((cell) => (/^\d[\d,]*(?:\.\d+)?$/.test(cell) ? Number(cell.replaceAll(",", "")) : NaN));
    if (!cells[0] || rates.length !== 3 || rates.some((rate) => !Number.isFinite(rate))) {
      throw new Error(`${label}: ${CREDITS_CALCULATOR_MARKER} needs a rate table of "model | input | cached input | output", got ${JSON.stringify(cells)}`);
    }
    rows.push({ model: cells[0], input: rates[0], cached: rates[1], output: rates[2] });
  }
  if (rows.length === 0) throw new Error(`${label}: the table above ${CREDITS_CALCULATOR_MARKER} has no rate rows`);
  return rows;
}

// Replaces the marker with the widget, priced from the table above it. The
// rates reach the browser as data attributes on each <option>, and demo.js
// only re-reads them, so this page remains the one place the rates are written.
export function renderCreditsCalculator(html, lang, label) {
  if (!html.includes(CREDITS_CALCULATOR_MARKER)) return html;
  if (html.indexOf(CREDITS_CALCULATOR_MARKER) !== html.lastIndexOf(CREDITS_CALCULATOR_MARKER)) {
    throw new Error(`${label}: more than one ${CREDITS_CALCULATOR_MARKER} marker`);
  }
  const copy = CREDITS_CALCULATOR_COPY[lang];
  if (!copy) throw new Error(`renderCreditsCalculator: no copy for language "${lang}"`);
  const markerAt = html.indexOf(CREDITS_CALCULATOR_MARKER);
  const tableEnd = html.lastIndexOf("</table>", markerAt);
  const tableStart = html.lastIndexOf("<table", tableEnd);
  if (tableEnd < 0 || tableStart < 0) {
    throw new Error(`${label}: ${CREDITS_CALCULATOR_MARKER} needs the rate table directly above it`);
  }
  const rows = creditsRateRows(label, html.slice(tableStart, tableEnd));
  const selected = rows.find(({ model }) => model === CREDITS_CALCULATOR_DEFAULT_MODEL);
  if (!selected) {
    throw new Error(`${label}: the rate table has no "${CREDITS_CALCULATOR_DEFAULT_MODEL}" row for the calculator's default example`);
  }
  const options = rows.map(({ model, input, cached, output }) =>
    `<option value="${escAttr(model)}" data-rate-input="${input}" data-rate-cached="${cached}" data-rate-output="${output}"${model === selected.model ? " selected" : ""}>${escAttr(model)}</option>`).join("");
  const cost = (CREDITS_CALCULATOR_EXAMPLE.fresh * selected.input
    + CREDITS_CALCULATOR_EXAMPLE.cached * selected.cached
    + CREDITS_CALCULATOR_EXAMPLE.output * selected.output) / 1_000_000;
  const tasks = cost > 0 ? CREDITS_CALCULATOR_EXAMPLE.balance / cost : 0;
  const field = (name, step, value) =>
    `    <label class="credits-calculator-field"><span>${copy[name]}</span><input type="number" inputmode="decimal" min="0" step="${step}" value="${value}" data-credits-${name}></label>`;
  const widget = [
    `<div class="credits-calculator" data-credits-calculator>`,
    `  <p class="credits-calculator-title" id="credits-calculator-title">${copy.title}</p>`,
    `  <div class="credits-calculator-fields" role="group" aria-labelledby="credits-calculator-title">`,
    `    <label class="credits-calculator-field"><span>${copy.model}</span><select data-credits-model>${options}</select></label>`,
    field("fresh", 1, CREDITS_CALCULATOR_EXAMPLE.fresh),
    field("cached", 1, CREDITS_CALCULATOR_EXAMPLE.cached),
    field("output", 1, CREDITS_CALCULATOR_EXAMPLE.output),
    field("balance", "any", CREDITS_CALCULATOR_EXAMPLE.balance),
    `  </div>`,
    `  <label class="credits-calculator-fast"><input type="checkbox" data-credits-fast><span>${copy.fast}</span></label>`,
    `  <p class="credits-calculator-result" data-credits-result aria-live="polite">${copy.result(formatCredits(cost), formatTasks(tasks))}</p>`,
    `  <p class="credits-calculator-error" data-credits-error aria-live="polite" hidden>${copy.error}</p>`,
    `</div>`,
  ].join("\n");
  return html.replace(CREDITS_CALCULATOR_MARKER, () => widget);
}

// Issue #1181: every code block on every page — the homepage's install
// commands, blog posts, Markdown guides, hand-written guide pages, and any page
// added later — gets the same one-click copy button, labelled in the page's own
// language. The build writes the button (the deployed artifact has to carry it,
// and no page source marks a block by hand) and demo.js's existing [data-copy]
// wiring copies the text of the [data-copy-source] element inside the button's
// parent and reports the result in the button's own label. That is why the
// button is the block's sibling and never inside it: a button inside the block
// would put its label on the clipboard.
const CODE_COPY_LABELS = {
  en: { idle: "Copy", done: "Copied" },
  zh: { idle: "复制", done: "已复制" },
};

// marked renders a fenced block as <pre><code class="language-x">…</code></pre>
// and leaves the code's own bytes alone (entities aside), so the code text is
// copied verbatim. A guide may fence a block without an info string, hence the
// optional attributes. A hand-written guide page (site/pages/guides/**) writes
// the same block as a <figure class="code-block"> panel with its own caption,
// so a figure is one copyable unit too; other <figure> elements are not.
const CODE_UNIT = /<figure class="code-block">(?:(?!<figure\b|<\/figure>)[\s\S])*?<\/figure>|<pre><code([^>]*)>([\s\S]*?)<\/code><\/pre>/g;

// A block that already carries data-copy-source is wrapped already (this
// function must stay idempotent), so it is left alone.
const COPY_SOURCE = "data-copy-source";

export function wrapCodeBlocks(html, lang) {
  const labels = CODE_COPY_LABELS[lang];
  if (!labels) throw new Error(`wrapCodeBlocks: no copy labels for language "${lang}"`);
  const button = `<button class="code-copy-btn" type="button" data-copy data-copied-label="${labels.done}">${labels.idle}</button>`;
  return html.replace(CODE_UNIT, (unit, attributes, code) => {
    if (attributes === undefined) {
      if (!unit.includes("<pre><code") || unit.includes(COPY_SOURCE)) return unit;
      // The panel is copied as a whole, so its code element is what demo.js
      // reads; the caption never reaches the clipboard.
      const panel = unit.replace(/<pre><code([^>]*)>/, (tag, codeAttributes) => `<pre><code${codeAttributes} ${COPY_SOURCE}>`);
      return `<div class="code-copy">${button}${panel}</div>`;
    }
    if (attributes.includes(COPY_SOURCE)) return unit;
    return `<div class="code-copy">${button}<pre><code${attributes} ${COPY_SOURCE}>${code}</code></pre></div>`;
  });
}

// Issue #522: on the hand-written site pages (compare, cost, ...) phones stack
// the wide .compare-table tables row-by-row, so each cell must carry its
// column's header. The build marks such tables .table-stack and adds a
// data-label to every <td> (the matching thead text); tables with 2 or fewer
// columns stay plain, and page sources are never hand-labelled. Issue #526
// lowered #522's threshold from 4 columns to 3 (see the note inside). Markdown
// article tables never pass through here: they keep their table form and
// scroll (wrapRenderedTables).
const TABLE_TAG = /<\/?table\b[^>]*>/gi;
const TABLE_ROW_TAG = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
const TABLE_CELL_TAG = /<(t[dh])\b[^>]*>([\s\S]*?)<\/\1>/gi;
const COLSPAN_ATTR = /colspan\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

function decodeEntities(text) {
  return text.replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39|#\d+);/g, (entity) => {
    if (entity.startsWith("&#")) return String.fromCodePoint(Number(entity.slice(2, -1)));
    return NAMED_ENTITIES[entity.slice(1, -1)] ?? entity;
  });
}

// Keep a single inline token together (notably CLI flags containing hyphens),
// while marking code that contains spaces so it can still wrap at those spaces.
function classifyInlineCode(html) {
  return html.replace(/<code>([\s\S]*?)<\/code>/g, (tag, content) => {
    const className = /\s/.test(decodeEntities(content))
      ? "post-code--spaced"
      : "post-code--single";
    return `<code class="${className}">${content}</code>`;
  });
}

function tableCellText(markup) {
  return decodeEntities(markup.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}

function colspanOf(markup) {
  const value = markup.match(COLSPAN_ATTR);
  return Math.max(1, Number(value?.[1] ?? value?.[2] ?? value?.[3] ?? 1) || 1);
}

function withClass(openingTag, className) {
  if (/class\s*=\s*"/i.test(openingTag)) {
    return openingTag.replace(/class\s*=\s*"([^"]*)"/i, (attr, value) => `class="${value} ${className}"`);
  }
  if (/class\s*=\s*'/i.test(openingTag)) {
    return openingTag.replace(/class\s*=\s*'([^']*)'/i, (attr, value) => `class='${value} ${className}'`);
  }
  return openingTag.replace(/^<table\b/i, `<table class="${className}"`);
}

// Issue #975 / Design System components/DataTable "Article comparison
// matrices": an article table stays a native table at every width, so every
// column header keeps its scope and the first cell of each body row becomes the
// row header the pinned first column needs. The pinned-column and focus styling
// lives with the other table rules in public/styles.css.
function comparisonTable(html) {
  const opening = html.match(/^<table\b[^>]*>/i);
  if (!opening) throw new Error("article comparison table is missing its opening tag");
  const classed = withClass(opening[0], "table-comparison") + html.slice(opening[0].length);
  // A header cell that already states its scope (a guide may carry raw HTML)
  // keeps it; only marked's bare <th> gains scope="col".
  const scopedColumns = classed.replace(/<th(?![a-z-])([^>]*)>/gi, (tag, attributes) =>
    (/\sscope\s*=/i.test(attributes) ? tag : `<th scope="col"${attributes}>`));
  return scopedColumns.replace(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i, (body) =>
    body.replace(TABLE_ROW_TAG, (row) =>
      row.replace(/<td\b([^>]*)>([\s\S]*?)<\/td>/i, (cell, attributes, content) => `<th scope="row"${attributes}>${content}</th>`)));
}

function labelBodyRows(segment, labels) {
  return segment.replace(TABLE_ROW_TAG, (rowMarkup) => {
    let column = 0;
    return rowMarkup.replace(TABLE_CELL_TAG, (cellMarkup, tag) => {
      const index = column;
      column += colspanOf(cellMarkup);
      if (tag.toLowerCase() !== "td") return cellMarkup;
      const label = labels[index];
      // An empty header would render a nameless「：值」line; leave the cell
      // unlabelled rather than ship that.
      if (!label) return cellMarkup;
      return cellMarkup.replace(/^<td\b/i, `<td data-label="${escAttr(label)}"`);
    });
  });
}

export function addTableDataLabels(html) {
  let output = "";
  let cursor = 0;
  for (const opening of html.matchAll(/<table\b[^>]*>/gi)) {
    if (opening.index < cursor) continue; // inside an already-processed table
    let depth = 1;
    let scan = opening.index + opening[0].length;
    let closeStart = -1;
    while (depth > 0) {
      TABLE_TAG.lastIndex = scan;
      const tag = TABLE_TAG.exec(html);
      if (!tag) throw new Error("addTableDataLabels: table is missing its closing tag");
      if (tag[0].startsWith("</")) {
        depth -= 1;
        if (depth === 0) closeStart = tag.index;
      } else {
        depth += 1;
      }
      scan = tag.index + tag[0].length;
    }
    const inner = html.slice(opening.index + opening[0].length, closeStart);
    const head = inner.match(/<thead\b[^>]*>([\s\S]*?)<\/thead>/i);
    const headRow = head?.[1].match(/<tr\b[^>]*>([\s\S]*?)<\/tr>/i);
    let rendered = opening[0] + inner;
    if (head && headRow) {
      const labels = [];
      for (const cell of headRow[1].matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)) {
        const label = tableCellText(cell[1]);
        for (let i = 0; i < colspanOf(cell[0]); i += 1) labels.push(label);
      }
      // Issue #526: the threshold is 3, not 4 — at phone widths a table-form
      // 3-column layout crushes its first column below word width and splits
      // words mid-word, so every 3+-column site-page table stacks row-by-row.
      // Markdown article tables never reach this function (Issue #975).
      if (labels.length >= 3) {
        const headEnd = head.index + head[0].length;
        rendered = withClass(opening[0], "table-stack") + inner.slice(0, headEnd) + labelBodyRows(inner.slice(headEnd), labels);
      }
    }
    output += html.slice(cursor, opening.index) + rendered;
    cursor = closeStart;
  }
  return output + html.slice(cursor);
}

export function validateRenderedPostBody(label, html) {
  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    if (!match[0].match(/\balt\s*=\s*["'][^"']+\s*["']/i)) {
      throw new Error(`${label}: every image in a blog body needs a non-empty alt`);
    }
  }
  validateSvgMarkup(label, html);
}

function requiredField(label, fields, name) {
  if (typeof fields[name] !== "string" || fields[name].trim() === "") {
    throw new Error(`${label}: front matter needs a non-empty "${name}"`);
  }
  return fields[name];
}

function parseRelated(label, fields) {
  if (fields.related === undefined) return [];
  let related;
  try {
    related = JSON.parse(fields.related);
  } catch {
    const value = fields.related.trim();
    if (!value.startsWith("[") || !value.endsWith("]")) {
      throw new Error(`${label}: front matter "related" must be an array of English slugs`);
    }
    related = value.slice(1, -1).split(",").map((slug) => slug.trim().replace(/^['"]|['"]$/g, "")).filter(Boolean);
  }
  if (!Array.isArray(related) || related.some((slug) => typeof slug !== "string" || !slug)) {
    throw new Error(`${label}: front matter "related" must be a JSON array of English slugs`);
  }
  return related;
}

function parseVideo(label, fields) {
  const names = ["video_name", "video_description", "video_thumbnail", "video_upload_date", "video_duration", "video_embed_url"];
  const present = names.filter((name) => fields[name] !== undefined);
  if (present.length === 0) return null;
  if (present.length !== names.length) throw new Error(`${label}: video front matter needs all fields: ${names.join(", ")}`);
  return {
    name: requiredField(label, fields, "video_name"),
    description: requiredField(label, fields, "video_description"),
    thumbnailUrl: requiredField(label, fields, "video_thumbnail"),
    uploadDate: requiredField(label, fields, "video_upload_date"),
    duration: requiredField(label, fields, "video_duration"),
    embedUrl: requiredField(label, fields, "video_embed_url"),
  };
}

function headingText(html) {
  return decodeEntities(html.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}

function renderPostHeadings(html, label) {
  const used = new Set();
  const headings = [];
  const rendered = html.replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (full, level, inner) => {
    const text = headingText(inner);
    const base = text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "section";
    let id = base;
    for (let suffix = 2; used.has(id); suffix += 1) id = `${base}-${suffix}`;
    used.add(id);
    headings.push({ id, text, level: Number(level) });
    return `<h${level} id="${escAttr(id)}">${inner}</h${level}>`;
  });
  validateRenderedPostBody(label, rendered);
  return { html: rendered, headings };
}

function renderPostToc(post) {
  if (post.headings.length < 5) return { desktop: "", inline: "" };
  const title = post.lang === "zh" ? "本页目录" : "On this page";
  const tree = [];
  let parent;
  for (const heading of post.headings) {
    if (heading.level === 2) {
      parent = { ...heading, children: [] };
      tree.push(parent);
    } else if (parent) {
      parent.children.push(heading);
    } else {
      tree.push({ ...heading, children: [] });
    }
  }
  const renderEntries = (entries, indent) => entries.map(({ id, text, children = [] }) => {
    const nested = children.length ? `\n${" ".repeat(indent + 2)}<ol>\n${renderEntries(children, indent + 4)}\n${" ".repeat(indent + 2)}</ol>` : "";
    return `${" ".repeat(indent)}<li><a class="post-toc-link" href="#${escAttr(id)}">${escAttr(text)}</a>${nested}</li>`;
  }).join("\n");
  const entries = renderEntries(tree, 10);
  const h2Count = post.headings.filter(({ level }) => level === 2).length;
  return {
    desktop: `        <nav class="post-toc" aria-label="${title}">\n          <h2>${title}</h2>\n          <ol>\n${entries}\n          </ol>\n        </nav>`,
    inline: `        <details class="post-toc-inline">\n          <summary>${title} · ${h2Count} ${post.lang === "zh" ? "节" : "sections"}</summary>\n          <ol>\n${entries}\n          </ol>\n        </details>`,
  };
}

// Issue #975: the swipe hint of an article table, one per language, the same
// sentence the scroll region carries as its aria-label.
const TABLE_HINTS = {
  en: "Swipe horizontally to see all columns.",
  zh: "左右滑动查看所有列。",
};

export function postFromSource(displayName, source) {
  const label = `content/blog/${displayName}`;
  const lang = displayName.startsWith("zh/") ? "zh" : "en";
  const { fields, body } = parseFrontMatter(label, source);
  for (const field of ["title", "date", "summary", "lang", "author", "image"]) requiredField(label, fields, field);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.date)) {
    throw new Error(`${label}: front matter needs "date" as YYYY-MM-DD, got "${fields.date}"`);
  }
  // Issue #1226: `updated` is the day the post was last revised. It is
  // optional, but when present it is pinned as YYYY-MM-DD and cannot precede
  // the publish date, so the displayed date, the JSON-LD and the sitemap
  // lastmod cannot disagree with the post.
  if (fields.updated !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.updated)) {
      throw new Error(`${label}: front matter needs "updated" as YYYY-MM-DD, got "${fields.updated}"`);
    }
    if (fields.updated < fields.date) {
      throw new Error(`${label}: front matter "updated" (${fields.updated}) is earlier than "date" (${fields.date})`);
    }
  }
  if (fields.lang !== lang) {
    throw new Error(`${label}: front matter says lang: ${fields.lang}, but its directory fixes lang: ${lang}`);
  }
  if (fields.mirror !== undefined && fields.mirror === "") {
    throw new Error(`${label}: front matter needs a non-empty "mirror"`);
  }
  // Issue #1541: `review: pending` marks a post the maintainer has not approved
  // yet. The build accepts the line and renders the post exactly as without it
  // (the promotion gate in CI reads it); removing it on beta is the approval.
  // Any other value is a typo that would switch that gate off silently, so it
  // fails the build naming the file.
  if (fields.review !== undefined && fields.review !== "pending") {
    throw new Error(`${label}: front matter "review" accepts only "pending", got "${fields.review}"`);
  }
  validatePostBody(label, body);
  const parsedHtml = classifyInlineCode(wrapRenderedTables(marked.parse(body), lang));
  const { html, headings } = renderPostHeadings(parsedHtml, label);
  // Issue #1459: the credits estimator, priced from the article's own table.
  const withCalculator = renderCreditsCalculator(html, lang, label);
  const video = parseVideo(label, fields);
  const related = lang === "en" ? parseRelated(label, fields) : [];
  const slug = displayName.slice(displayName.lastIndexOf("/") + 1).replace(/\.md$/, "");
  const output = lang === "en" ? `blog/${slug}/index.html` : `zh/blog/${slug}/index.html`;
  return {
    slug,
    lang,
    source: displayName,
    output,
    // Issue #1657: the Markdown original served beside the HTML page.
    markdownOutput: markdownOutput(output),
    rawBody: body,
    mirror: fields.mirror,
    href: pathToHref(output),
    title: fields.title,
    headline: fields.title,
    date: fields.date,
    updated: fields.updated,
    summary: fields.summary,
    author: fields.author,
    image: fields.image,
    video,
    related,
    // Optional series membership (Issue #826): the guide page rendering
    // <!--@series:<name>--> lists these posts and each post links back to it.
    series: fields.series,
    html: withCalculator,
    headings,
  };
}

// Every post in the content directory, validated and paired (Issue #214),
// newest first (slug breaks ties). A post pairs with the file its `mirror:`
// names in the other language directory, or — with no declaration — with a
// same-slug file there (the Issue #212 default); with neither it publishes
// as a single-language post. A `mirror:` naming a file that does not exist,
// or one the named file does not name back, fails the build naming both
// files: no silent skip, no page whose language switcher 404s.
export async function collectPosts(contentDir = CONTENT_DIR) {
  const readDir = async (rel) => {
    try {
      return (await readdir(join(contentDir, rel), { withFileTypes: true }))
        .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
        .map((entry) => entry.name);
    } catch {
      return [];
    }
  };
  const enFiles = await readDir(".");
  const zhFiles = await readDir("zh");
  if (enFiles.length + zhFiles.length === 0) {
    throw new Error(`${contentDir}: no posts found (expected *.md and zh/*.md)`);
  }
  const posts = [];
  for (const [dir, names] of [[".", enFiles], ["zh", zhFiles]]) {
    for (const name of names) {
      const displayName = dir === "." ? name : `${dir}/${name}`;
      posts.push(postFromSource(displayName, await readFile(join(contentDir, dir, name), "utf8")));
    }
  }
  const label = (post) => `content/blog/${post.source}`;
  const otherLang = (post) => (post.lang === "en" ? "zh" : "en");
  const byKey = new Map(posts.map((post) => [`${post.lang}/${post.slug}`, post]));
  const englishSlugs = new Set(posts.filter((post) => post.lang === "en").map((post) => post.slug));
  for (const post of posts.filter((post) => post.lang === "en")) {
    for (const related of post.related) {
      if (related === post.slug) throw new Error(`${label(post)}: related: cannot name itself: ${related}`);
      if (!englishSlugs.has(related)) throw new Error(`${label(post)}: related: English slug does not exist: ${related}`);
    }
  }
  for (const post of posts) {
    if (post.mirror === undefined) continue;
    if (!byKey.has(`${otherLang(post)}/${post.mirror}`)) {
      const missing = post.lang === "en"
        ? `content/blog/zh/${post.mirror}.md`
        : `content/blog/${post.mirror}.md`;
      throw new Error(`${label(post)}: mirror: ${post.mirror} names a file that does not exist: ${missing} (Issue #214)`);
    }
  }
  // Counterpart per post: the declared mirror, else the same-slug default,
  // else none.
  for (const post of posts) {
    post.counterpartSlug = post.mirror
      ?? (byKey.has(`${otherLang(post)}/${post.slug}`) ? post.slug : null);
  }
  // The pairing is mutual: what a post names must name it back.
  for (const post of posts) {
    if (post.counterpartSlug === null) continue;
    const other = byKey.get(`${otherLang(post)}/${post.counterpartSlug}`);
    if (other.counterpartSlug !== post.slug) {
      const named = other.counterpartSlug === null
        ? "no mirror"
        : label(byKey.get(`${otherLang(other)}/${other.counterpartSlug}`));
      throw new Error(`${label(post)} names ${label(other)} as its mirror, but ${label(other)} names ${named} (Issue #214)`);
    }
  }
  for (const post of posts) {
    const other = post.counterpartSlug === null
      ? null
      : byKey.get(`${otherLang(post)}/${post.counterpartSlug}`);
    post.paired = other !== null;
    // A single-language post switches languages at the other language's blog
    // index — never at a page that does not exist.
    post.mirrorOutput = other
      ? other.output
      : post.lang === "en" ? "zh/blog/index.html" : "blog/index.html";
  }
  return posts.sort((a, b) => b.date.localeCompare(a.date) || a.href.localeCompare(b.href));
}

// The canonical + article og block the build derives from the post front
// matter, so the meta cannot drift from the title/summary/date the post ships.
function renderPostMeta(post, author) {
  const url = `https://orbi.build${post.href}`;
  const image = `https://orbi.build${post.image}`;
  // Issue #887: every post is attributed to the Person the byline links to —
  // the author page URL plus the two profiles that identify them.
  const article = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: post.headline,
    datePublished: post.date,
    ...(post.updated ? { dateModified: post.updated } : {}),
    author: {
      "@type": "Person",
      name: post.author,
      url: `https://orbi.build${authorHref(author, post.lang)}`,
      sameAs: [...author.sameAs],
    },
    publisher: {
      "@type": "Organization",
      name: "Orbi",
      url: "https://orbi.build/",
      logo: { "@type": "ImageObject", url: "https://orbi.build/logo-mark.svg" },
    },
    mainEntityOfPage: url,
    image,
    inLanguage: post.lang === "zh" ? "zh-CN" : "en",
    description: post.summary,
    url,
  };
  const blocks = [article];
  const alternates = post.paired ? [
    `  <link rel="alternate" hreflang="en" href="https://orbi.build${post.lang === "en" ? post.href : pathToHref(post.mirrorOutput)}">`,
    `  <link rel="alternate" hreflang="zh-CN" href="https://orbi.build${post.lang === "zh" ? post.href : pathToHref(post.mirrorOutput)}">`,
    `  <link rel="alternate" hreflang="x-default" href="https://orbi.build${post.lang === "en" ? post.href : pathToHref(post.mirrorOutput)}">`,
  ] : [];
  if (post.video) blocks.push({
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: post.video.name,
    description: post.video.description,
    thumbnailUrl: post.video.thumbnailUrl.startsWith("http") ? post.video.thumbnailUrl : `https://orbi.build${post.video.thumbnailUrl}`,
    uploadDate: post.video.uploadDate,
    duration: post.video.duration,
    embedUrl: post.video.embedUrl,
  });
  const json = (value) => JSON.stringify(value).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e").replaceAll("&", "\\u0026");
  return [
    `  <link rel="canonical" href="${url}">`,
    // Issue #1657: the page's Markdown original, at the same address plus
    // index.md (the build writes it next to the HTML page).
    `  <link rel="alternate" type="text/markdown" href="${url}index.md">`,
    ...alternates,
    `  <meta property="og:type" content="article">`,
    `  <meta property="og:title" content="${escAttr(post.headline)}">`,
    `  <meta property="og:description" content="${escAttr(post.summary)}">`,
    `  <meta property="og:url" content="${url}">`,
    `  <meta property="og:image" content="${image}">`,
    `  <meta property="og:image:alt" content="${escAttr(post.headline)}">`,
    `  <meta property="article:published_time" content="${post.date}">`,
    ...blocks.map((block) => `  <script type="application/ld+json">${json(block)}</script>`),
  ].join("\n");
}

// Per-language bits only the post template needs. Nav params mirror the
// hand-written content pages' (compare the old post page sources), except
// langSwitchHref, which the build derives from the post's own mirror.
const POST_LANG = {
  en: {
    htmlLang: "en",
    fontLink: `  <link rel="stylesheet" href="/fonts/fonts.css">`,
    skipLabel: "Skip to content",
    eyebrow: "Blog",
    nav: {
      navId: "primary-navigation",
      systemHref: "/#system",
      compareHref: "/compare/",
      compareLabel: "Compare",
      costHref: "/cloud/#pricing",
      docsHref: "https://docs.orbi.build",
      langCurrentFirst: true,
    },
  },
  zh: {
    htmlLang: "zh-CN",
    fontLink: `  <link rel="stylesheet" href="/fonts/fonts.css">`,
    skipLabel: "跳到正文",
    eyebrow: "博客",
    nav: {
      navId: "primary-navigation-zh",
      systemHref: "/zh/#system",
      compareHref: "/zh/compare/",
      compareLabel: "竞品对比",
      costHref: "/zh/cloud/#pricing",
      docsHref: "https://docs.orbi.build/zh",
      langCurrentFirst: true,
    },
  },
};

// --- Markdown guides: files under content/guides (Issue #826) ---

// One guide file -> one validated record. The five front-matter fields are
// mandatory and the two language files must name each other, exactly like a
// paired blog post (Issue #214). The raw body is kept for render time, when
// the <!--@series:name--> markers become the generated post list.
export function guideFromSource(displayName, source) {
  const label = `content/guides/${displayName}`;
  const lang = displayName.startsWith("zh/") ? "zh" : "en";
  const { fields, body } = parseFrontMatter(label, source);
  for (const field of ["title", "summary", "lang", "mirror", "published", "updated"]) {
    requiredField(label, fields, field);
  }
  // Issue #889: the guide's Article carries a real publish and update date.
  // `published` is the day the guide first shipped, `updated` the newest day
  // its Update log records; both are pinned as YYYY-MM-DD so the emitted
  // JSON-LD cannot drift into a guessed date.
  for (const field of ["published", "updated"]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fields[field])) {
      throw new Error(`${label}: front matter needs "${field}" as YYYY-MM-DD, got "${fields[field]}"`);
    }
  }
  if (fields.lang !== lang) {
    throw new Error(`${label}: front matter says lang: ${fields.lang}, but its directory fixes lang: ${lang}`);
  }
  const slug = displayName.slice(displayName.lastIndexOf("/") + 1).replace(/\.md$/, "");
  const output = lang === "en" ? `guides/${slug}/index.html` : `zh/guides/${slug}/index.html`;
  return {
    slug,
    lang,
    source: displayName,
    output,
    // Issue #1657: the Markdown original served beside the HTML page.
    markdownOutput: markdownOutput(output),
    mirror: fields.mirror,
    href: pathToHref(output),
    title: fields.title,
    summary: fields.summary,
    published: fields.published,
    updated: fields.updated,
    series: [...body.matchAll(/<!--@series:([A-Za-z0-9_-]+)-->/g)].map((match) => match[1]),
    rawBody: body,
  };
}

// Every guide in the content directory, validated and paired: a `mirror:` that
// names a missing file, or one the named file does not name back, fails the
// build naming both files. No silent skip.
export async function collectGuides(guidesDir = GUIDES_DIR) {
  const readDir = async (rel) => {
    try {
      return (await readdir(join(guidesDir, rel), { withFileTypes: true }))
        .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
        .map((entry) => entry.name);
    } catch {
      return [];
    }
  };
  const guides = [];
  for (const [dir, names] of [[".", await readDir(".")], ["zh", await readDir("zh")]]) {
    for (const name of names) {
      const displayName = dir === "." ? name : `${dir}/${name}`;
      guides.push(guideFromSource(displayName, await readFile(join(guidesDir, dir, name), "utf8")));
    }
  }
  const label = (guide) => `content/guides/${guide.source}`;
  const otherLang = (guide) => (guide.lang === "en" ? "zh" : "en");
  const byKey = new Map(guides.map((guide) => [`${guide.lang}/${guide.slug}`, guide]));
  for (const guide of guides) {
    const counterpart = byKey.get(`${otherLang(guide)}/${guide.mirror}`);
    if (!counterpart) {
      throw new Error(`${label(guide)}: mirror: ${guide.mirror} names a file that does not exist: content/guides/${otherLang(guide)}/${guide.mirror}.md (Issue #826)`);
    }
    if (counterpart.mirror !== guide.slug) {
      throw new Error(`${label(guide)} names ${label(counterpart)} as its mirror, but ${label(counterpart)} names ${counterpart.mirror} (Issue #826)`);
    }
    guide.mirrorOutput = counterpart.output;
  }
  return guides.sort((a, b) => a.slug.localeCompare(b.slug));
}

// The same series index in Markdown, for the guide's index.md (Issue #1657):
// absolute URLs, because the Markdown file is read away from the site.
function renderSeriesMarkdown(series, lang, posts) {
  return posts
    .filter((post) => post.series === series && post.lang === lang)
    .map((post) => `- [${post.headline}](https://orbi.build${post.href}) (${post.date})`)
    .join("\n");
}

// The generated series index: every post whose front matter carries
// `series: <name>`, in the guide's own language, newest first (collectPosts
// already sorts). Each entry is the post title linked to the post plus its date.
function renderSeriesIndex(series, lang, posts) {
  const items = posts
    .filter((post) => post.series === series && post.lang === lang)
    .map((post) => `  <li><a href="${post.href}">${escAttr(post.headline)}</a> <time datetime="${post.date}">${post.date}</time></li>`)
    .join("\n");
  return `<ul class="series-list">\n${items}\n</ul>`;
}

// The guide body: CommonMark except the series markers, which become their
// generated list; every other HTML comment is dropped before marked sees it.
// The headings are then passed through the blog's renderPostHeadings
// (Issue #835), so a guide gets the same Unicode-safe ids and TOC data as a
// post — the page reuses the blog TOC instead of growing a second one.
function renderGuideBody(guide, posts) {
  const html = guide.rawBody
    .split(/(<!--@series:[A-Za-z0-9_-]+-->)/)
    .map((chunk) => {
      const marker = chunk.match(/^<!--@series:([A-Za-z0-9_-]+)-->$/);
      if (marker) return renderSeriesIndex(marker[1], guide.lang, posts);
      return marked.parse(chunk.replace(/<!--[\s\S]*?-->/g, ""));
    })
    .join("\n");
  return renderPostHeadings(
    classifyInlineCode(wrapRenderedTables(html, guide.lang)),
    `content/guides/${guide.source}`,
  );
}

// A guide page: the shared content-page chrome (head meta, nav, breadcrumb,
// footer, related links) around the rendered Markdown body, matching the
// hand-written guide pages the guide template mirrors.
function renderGuide(guide, template, posts, guidesData) {
  const page = {
    lang: guide.lang,
    output: guide.output,
    mirror: guide.mirrorOutput,
    nav: { ...POST_LANG[guide.lang].nav, langSwitchHref: pathToHref(guide.mirrorOutput) },
  };
  const breadcrumb = renderBreadcrumb({
    output: guide.output,
    lang: guide.lang,
    source: `content/guides/${guide.source}`,
    body: `<h1>${guide.title}</h1>`,
  });
  const breadcrumbJson = breadcrumb.match(/<script[\s\S]*?<\/script>/)?.[0] ?? "";
  const breadcrumbNav = breadcrumb.replace(breadcrumbJson, "");
  const url = `https://orbi.build${guide.href}`;
  const mirrorHref = `https://orbi.build${pathToHref(guide.mirrorOutput)}`;
  // Issue #889: the hub carries an Article with its real dates. dateModified is
  // the newest day the page's own Update log records (the guide front matter's
  // `updated`); datePublished is the day the guide first shipped. Both come
  // from the validated front matter, so the JSON-LD cannot invent a date.
  const articleJson = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: guide.title,
    description: guide.summary,
    inLanguage: guide.lang === "zh" ? "zh-CN" : "en",
    url,
    datePublished: guide.published,
    dateModified: guide.updated,
    author: { "@type": "Person", name: "Larry 🍀 Orbi" },
    publisher: {
      "@type": "Organization",
      name: "Orbi",
      url: "https://orbi.build/",
      logo: { "@type": "ImageObject", url: "https://orbi.build/logo-mark.svg" },
    },
    isPartOf: { "@type": "WebSite", name: "Orbi", url: "https://orbi.build/" },
    about: { "@id": "https://orbi.build/#software" },
  }).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e").replaceAll("&", "\\u0026");
  // The guide reuses the blog TOC (Issue #835): same five-heading threshold,
  // same localized title, same layout and scroll-highlight script.
  const { html: bodyHtml, headings } = renderGuideBody(guide, posts);
  const toc = renderPostToc({ headings, lang: guide.lang });
  const tocScript = headings.length >= 5 ? TOC_HIGHLIGHT_SCRIPT : "";
  const html = fill(template, {
    LANG_ATTR: guide.lang === "zh" ? "zh-CN" : "en",
    TITLE: escAttr(guide.title),
    DESCRIPTION: escAttr(guide.summary),
    CANONICAL: url,
    MARKDOWN_HREF: `${url}index.md`,
    HREFLANG_EN: guide.lang === "en" ? url : mirrorHref,
    HREFLANG_ZH: guide.lang === "zh" ? url : mirrorHref,
    HREFLANG_XDEFAULT: guide.lang === "en" ? url : mirrorHref,
    OG_LOCALE: guide.lang === "zh" ? "zh_CN" : "en_US",
    OG_LOCALE_ALT: guide.lang === "zh" ? "en_US" : "zh_CN",
    SKIP_LABEL: guide.lang === "zh" ? "跳到正文" : "Skip to content",
    EYEBROW: guide.lang === "zh" ? "指南" : "Guide",
    NAV: toLayout(renderNav(page), "pretty"),
    BREADCRUMB: breadcrumbNav,
    HEADLINE: escAttr(guide.title),
    SUMMARY: escAttr(guide.summary),
    TOC: toc.desktop,
    INLINE_TOC: toc.inline,
    BODY: bodyHtml,
    RELATED_LINKS: renderRelated(page, guidesData),
    FOOTER: toLayout(renderFooter(page), "pretty"),
  });
  return html
    .replace("</head>", `<script type="application/ld+json">${articleJson}</script>${breadcrumbJson}</head>`)
    .replace("</body>", `${tocScript}${ENGAGEMENT_SCRIPT}${LOGIN_HANDOFF_SCRIPT}${CLOUDFLARE_ANALYTICS_SCRIPT}${POSTHOG_SCRIPT}</body>`);
}

// A post's page: the rendered CommonMark body inside the post template, with
// the shared nav and footer rendered exactly as for site/pages/**.
function renderSubscribe(lang) {
  const zh = lang === "zh";
  return fill(SUBSCRIBE_PARTIAL, {
    // Issue #1320: the newsletter now covers the week's new features, the
    // hands-on posts and the merge/release numbers from our own work, so the
    // box describes that instead of promising "one real delivery" a week.
    SUBSCRIBE_TITLE: zh ? "Orbi 这周又能多做什么" : "What is new in Orbi, every week",
    // Issue #1315: the newsletter runs double opt-in in production, so a
    // submission only sends the confirmation mail — it does not subscribe the
    // visitor. The hint has to say so, or a real visitor stops there thinking
    // it is done.
    SUBSCRIBE_SUCCESS: zh ? "请到邮箱点确认链接，确认后就订阅好了。" : "Check your inbox and click the confirmation link to finish subscribing.",
    SUBSCRIBE_INVALID: zh ? "邮箱格式不对" : "That email address doesn't look right",
    SUBSCRIBE_UNAVAILABLE: zh ? "暂时无法订阅，请重试。" : "Subscription is temporarily unavailable. Please try again.",
    SUBSCRIBE_LABEL: zh ? "邮箱地址" : "Email address",
    SUBSCRIBE_PLACEHOLDER: zh ? "你的邮箱" : "you@example.com",
    SUBSCRIBE_LANG: lang,
    SUBSCRIBE_BUTTON: zh ? "订阅" : "Subscribe",
    SUBSCRIBE_NOTE: zh
      ? "每周一封：新功能、实测文章，还有我们自己用 Orbi 干活的数据。随时退订。"
      : "One email a week: new features, hands-on posts and numbers from our own work with Orbi. Unsubscribe anytime.",
  });
}

export function insertInlinePostCta(html, cta) {
  const paragraphs = [...html.matchAll(/<p\b[\s\S]*?<\/p>/g)];
  if (paragraphs.length < 3) return html;
  const second = paragraphs[1];
  const end = second.index + second[0].length;
  return `${html.slice(0, end)}${cta}${html.slice(end)}`;
}

// The On this page TOC's scroll-highlight, shared by blog posts and guides:
// a guide TOC is the blog TOC (Issue #835). It marks the link whose heading is
// the last one above 40% of the viewport.
const TOC_HIGHLIGHT_SCRIPT = `<script>(()=>{try{const links=[...document.querySelectorAll('.post-toc-link')];const targetOf=(link)=>link.getAttribute('href').slice(1);const headings=[...new Set(links.map(link=>document.getElementById(targetOf(link))).filter(Boolean))];const setCurrent=(heading)=>{links.forEach((link)=>link.classList.toggle('is-current',targetOf(link)===heading.id));};if('IntersectionObserver' in window){const update=()=>{const current=headings.findLast((heading)=>heading.getBoundingClientRect().top<=innerHeight*.4)??headings[0];if(current)setCurrent(current);};const observer=new IntersectionObserver(update,{rootMargin:'-24px 0px -60% 0px',threshold:0});headings.forEach((heading)=>observer.observe(heading));addEventListener('scroll',update,{passive:true});update();}}catch(error){console.warn('post_toc_observer_failed',error);}})();</script>`;

// The publish date stays the post's own ISO date. An updated post carries the
// revision beside it in the page's language: "Updated 6 Nov 2026" in English,
// "更新于 2026-11-06" in Chinese (Issue #1226).
const UPDATED_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function updatedLabel(lang, updated) {
  if (lang === "zh") return `更新于 ${updated}`;
  const [year, month, day] = updated.split("-").map(Number);
  return `Updated ${day} ${UPDATED_MONTHS[month - 1]} ${year}`;
}

function renderPostUpdated(post) {
  if (!post.updated) return "";
  return ` · <time class="post-updated" datetime="${post.updated}">${updatedLabel(post.lang, post.updated)}</time>`;
}

// Issue #1465: the byline the posts carry, on every other page whose structured
// data names an author — the comparison pages, the hand-written guides, the
// Markdown guides and the benchmark page. Every such page runs through here, so
// a page added later gets the byline too, and one that names an author without a
// date, an author page or an <h1> to carry the byline fails the build instead of
// shipping unattributed. The links and dates come from the page's own JSON-LD
// and the one author record, so the visible byline cannot drift from either.
export function applyAuthorAttribution(html, author, lang, label) {
  let attributed = html;
  let published = null;
  let modified = null;
  for (const block of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    let data;
    try {
      data = JSON.parse(block[1]);
    } catch (error) {
      throw new Error(`${label}: JSON-LD does not parse: ${error.message}`);
    }
    if (data["@type"] !== "Article" || !data.author) continue;
    if (data.author.name !== author.name) {
      throw new Error(`${label}: structured data author "${data.author.name}" has no author page; site/data/authors.json publishes "${author.name}" at ${authorHref(author, lang)}`);
    }
    if (typeof data.datePublished !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.datePublished)) {
      throw new Error(`${label}: structured data names an author but carries no datePublished (YYYY-MM-DD) to show beside the byline`);
    }
    published = data.datePublished;
    modified = typeof data.dateModified === "string" ? data.dateModified : null;
    // The page sources carry the name alone; the author page URL and the two
    // profiles come from site/data/authors.json, exactly as the posts derive
    // them, so no page can drift from the blog's attribution.
    const person = {
      "@type": "Person",
      name: author.name,
      url: `https://orbi.build${authorHref(author, lang)}`,
      sameAs: [...author.sameAs],
    };
    const authorValue = /("author"\s*:\s*)\{[^{}]*\}/;
    if (!authorValue.test(block[0])) {
      throw new Error(`${label}: structured data author must be one Person object the build can fill in from site/data/authors.json`);
    }
    const enriched = block[0].replace(authorValue, (_, prefix) => `${prefix}${JSON.stringify(person)}`);
    attributed = attributed.replace(block[0], () => enriched);
  }
  if (published === null) return attributed;
  // The post template renders the byline from the post front matter.
  if (attributed.includes('class="post-byline"')) return attributed;
  const titleEnd = attributed.indexOf("</h1>");
  if (titleEnd < 0) {
    throw new Error(`${label}: structured data names an author but the page has no <h1> to carry the byline`);
  }
  const revised = modified && modified !== published
    ? ` · <time class="post-updated" datetime="${modified}">${updatedLabel(lang, modified)}</time>`
    : "";
  const byline = `<p class="post-byline"><a href="${escAttr(authorHref(author, lang))}">${escAttr(author.name)}</a> · <time datetime="${published}">${published}</time>${revised}</p>`;
  const at = titleEnd + "</h1>".length;
  // Keep the byline's indentation on the title's line, so a pretty-printed
  // page stays readable and a minified one gets no stray indentation.
  const indent = attributed.slice(attributed.lastIndexOf("\n", at) + 1).match(/^[ \t]*/)[0];
  return `${attributed.slice(0, at)}\n${indent}${byline}${attributed.slice(at)}`;
}

// `seriesGuide` is the same-language guide page that renders this post's
// series index; when set, the post carries a backlink to it (Issue #826).
function renderPost(post, template, seriesGuide, author) {
  const t = POST_LANG[post.lang];
  const toc = renderPostToc(post);
  const seriesLink = seriesGuide
    ? `          <p class="post-series">${post.lang === "zh" ? "系列：" : "Part of: "}<a href="${seriesGuide.href}">${escAttr(seriesGuide.title)}</a></p>`
    : "";
  const tocScript = post.headings.length >= 5 ? TOC_HIGHLIGHT_SCRIPT : "";
  const page = {
    lang: post.lang,
    output: post.output,
    mirror: post.mirrorOutput,
    nav: {
      ...t.nav,
      compareDataCta: false,
      compareCurrent: false,
      costCurrent: false,
      compareCostSameLine: false,
      langSwitchHref: pathToHref(post.mirrorOutput),
    },
  };
  const cta = post.lang === "zh"
    ? `<aside class="post-cta">
  <h2>Orbi 把你的 Issue 一路做到发版。</h2>
  <a class="button button-signal" data-cta="post-start" href="/zh/cloud/login">免费试用 Orbi Cloud →</a>
  <p class="post-cta-note">不用绑定信用卡 · 只授权你选的仓库</p>
  <a class="post-cta-link" data-cta="post-selfhost" href="https://github.com/orbi-build/orbi">想自己部署？开源免费（AGPL）→</a>
</aside>`
    : `<aside class="post-cta">
  <h2>Orbi takes your Issues all the way to a release.</h2>
  <a class="button button-signal" data-cta="post-start" href="/cloud/login">Try Orbi Cloud free →</a>
  <p class="post-cta-note">No credit card required · Orbi only sees the repos you pick</p>
  <a class="post-cta-link" data-cta="post-selfhost" href="https://github.com/orbi-build/orbi">Prefer to self-host? It's open source (AGPL) →</a>
</aside>`;
  const inlineCta = post.lang === "zh"
    ? `<aside class="post-cta-inline"><span>Orbi 把你的 Issue 一路做到发版。</span><a class="button button-signal" data-cta="post-inline-start" href="/zh/cloud/login">免费试用 Orbi Cloud →</a></aside>`
    : `<aside class="post-cta-inline"><span>Orbi takes your Issues all the way to a release.</span><a class="button button-signal" data-cta="post-inline-start" href="/cloud/login">Try Orbi Cloud free →</a></aside>`;
  const body = insertInlinePostCta(post.html, inlineCta).replace(/<h2 id="(?:related|相关)">/, `${cta}$&`);
  return fill(template, {
    BODY: body,
    LANG_ATTR: t.htmlLang,
    TITLE: escAttr(`${post.title} | Orbi`),
    DESCRIPTION: escAttr(post.summary),
    POST_META: renderPostMeta(post, author),
    FONT_LINK: t.fontLink,
    SKIP_LABEL: t.skipLabel,
    NAV: toLayout(renderNav(page), "pretty"),
    EYEBROW: t.eyebrow,
    DATE: post.date,
    UPDATED: renderPostUpdated(post),
    AUTHOR_NAME: escAttr(post.author),
    AUTHOR_HREF: escAttr(authorHref(author, post.lang)),
    HEADLINE: escAttr(post.title),
    SUMMARY: escAttr(post.summary),
    POST_TOC: toc.desktop,
    INLINE_TOC: toc.inline,
    SERIES_LINK: seriesLink,
    RELATED_MARKER: "<!--orbi:related-posts-->",
    FOOTER: toLayout(renderFooter(page), "pretty"),
  }).replace("</body>", `${tocScript}${ENGAGEMENT_SCRIPT}${LOGIN_HANDOFF_SCRIPT}${CLOUDFLARE_ANALYTICS_SCRIPT}${POSTHOG_SCRIPT}</body>`);
}

// The blog index entry list: title, date, one-line summary, link — one
// article per post, newest first, per language tree.
function renderPostList(posts) {
  return posts
    .map((post) => [
      `    <article class="post-entry">`,
      `      <h2 class="post-entry-title"><a href="${post.href}">${escAttr(post.headline)}</a></h2>`,
      `      <p class="post-entry-meta"><time datetime="${post.date}">${post.date}</time></p>`,
      `      <p class="post-entry-summary">${escAttr(post.summary)}</p>`,
      `    </article>`,
    ].join("\n"))
    .join("\n");
}

// RSS 2.0 feed of the English posts at /blog/feed.xml.
function renderFeed(posts) {
  const items = posts
    .map((post) => {
      const url = `https://orbi.build${post.href}`;
      return `    <item>
      <title>${escAttr(post.headline)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(`${post.date}T00:00:00Z`).toUTCString()}</pubDate>
      <description>${escAttr(post.summary)}</description>
    </item>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Orbi Blog</title>
    <link>https://orbi.build/blog/</link>
    <description>Notes from shipping Orbi in the open: delivery runs, failures, fixes, and measurements.</description>
    <language>en</language>
${items}
  </channel>
</rss>
`;
}

// llms.txt (Issues #215, #874): the hand-written prose lives in site/llms.txt,
// next to the other page sources, and stays editable there. The build generates
// two lists by replacing markers — the Blog section's post list (one entry per
// post per language, newest first) and the Guides section's guide list (one
// entry per guide per language from site/data/guides.json, with title, URL and
// summary, the same data /guides/ renders). A source without either marker
// fails the build instead of silently shipping a stale section.
export function renderLlms(source, posts, guides = []) {
  const blogMarker = "<!--@llms-blog-->";
  const guidesMarker = "<!--@llms-guides-->";
  if (!source.includes(blogMarker)) {
    throw new Error("site/llms.txt: missing the <!--@llms-blog--> marker for the generated Blog section");
  }
  if (!source.includes(guidesMarker)) {
    throw new Error("site/llms.txt: missing the <!--@llms-guides--> marker for the generated Guides section");
  }
  const label = { en: "English", zh: "Chinese" };
  const postList = posts
    .map((post) => `- ${post.title} (${label[post.lang]}):\n  https://orbi.build${post.href}`)
    .join("\n");
  const guideList = guides
    .flatMap((guide) => ["en", "zh"].map((lang) => {
      const copy = guide[lang];
      const href = `https://orbi.build${lang === "zh" ? "/zh" : ""}/guides/${guide.slug}/`;
      return `- ${copy.title} (${label[lang]}):\n  ${href}\n  ${copy.summary}`;
    }))
    .join("\n");
  return source.replace(blogMarker, () => postList).replace(guidesMarker, () => guideList);
}

// Issue #888: the sitemap lists indexable HTML pages only. A page is
// indexable at its orbi.build URL when its own canonical is exactly that URL:
// the two aiready pages canonically live on aiready.sh (they are served here
// but owned there), so they must not be listed again under orbi.build — GSC
// reported them as "discovered — currently not indexed". A non-page asset
// like /compare/matrix.csv has no canonical at all and stays out for the same
// reason. The rule is read from the page's own data, not from a per-page
// exception list.
function isIndexableAtOwnUrl(page) {
  const canonical = page.body.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
  return canonical === `https://orbi.build${pathToHref(page.output)}`;
}

// Issue #1123: the sitemap lists only pages this build renders. The
// delivery-summary pages under /proof/ are the Cloud worker's, announced by
// its own /proof/sitemap.xml that robots.txt points at — never listed here,
// where a hand-maintained copy could only drift from it.
function renderSitemap(pages, posts = [], guides = []) {
  const base = "https://orbi.build";
  // Issue #1656: every <url> carries a lastmod, so a crawler can tell which
  // pages changed. The date always comes from a committed source file — a blog
  // post's `updated` day or, without one, its publish `date`; a Markdown
  // guide's `updated` day; a hand-written page's own `lastmod` header field —
  // never from Git history or the build clock, so a rebuild of the same tree
  // reproduces this file byte-for-byte.
  const entry = (href, lastmod, alternates = []) => {
    const links = alternates
      .map(([hreflang, target]) => `\n    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${base}${target}"/>`)
      .join("");
    return `  <url>\n    <loc>${base}${href}</loc>\n    <lastmod>${lastmod}</lastmod>${links}\n  </url>`;
  };
  // A paired page names the other language's URL; x-default always points at
  // the English one (Issue #1065).
  const alternates = (lang, href, mirror) => [
    ["en", lang === "en" ? href : mirror],
    ["zh-CN", lang === "zh" ? href : mirror],
    ["x-default", lang === "en" ? href : mirror],
  ];
  const urls = pages.filter((page) => !page.standalone && isIndexableAtOwnUrl(page)).map((page) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(page.lastmod ?? "")) {
      throw new Error(`site/pages/${page.source}: header needs "lastmod" as YYYY-MM-DD, got "${page.lastmod}" (Issue #1656)`);
    }
    const href = pathToHref(page.output);
    return entry(href, page.lastmod, alternates(page.lang, href, pathToHref(page.mirror)));
  });
  // Blog posts: rendered from content/blog, one URL per published post
  // regardless of pairing (Issue #214). Paired posts carry hreflang
  // alternates to each other; a single-language post lists itself only — an
  // alternate to the blog index would promise a translation that does not
  // exist.
  for (const post of posts) {
    urls.push(entry(post.href, post.updated ?? post.date, post.paired
      ? alternates(post.lang, post.href, pathToHref(post.mirrorOutput))
      : []));
  }
  // Guides (Issue #826): always paired, so every entry carries the three
  // hreflang alternates; `updated` is the newest day their Update log records.
  for (const guide of guides) {
    urls.push(entry(guide.href, guide.updated, alternates(guide.lang, guide.href, pathToHref(guide.mirrorOutput))));
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`;
}

export async function loadPages() {
  const sources = await walkPages(PAGES_DIR);
  const pages = [];
  for (const path of sources) {
    const page = parsePage(path, await readFile(path, "utf8"));
    // The source path relative to site/pages, POSIX form: "blog/post.html".
    // Identity for the blog conventions, and the file name the build's
    // errors carry.
    page.source = relative(PAGES_DIR, path).split("\\").join("/");
    pages.push(page);
  }
  return pages;
}

async function walkPages(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walkPages(full)));
    else if (entry.name.endsWith(".html")) files.push(full);
  }
  return files.sort();
}

let NAV_PARTIAL;
let FOOTER_PARTIAL;
let SUBSCRIBE_PARTIAL;

function renderLlmsFull(template, renderedPages, matrixCsv) {
  const sections = {
    "<!--@cost-body-->": renderedPages.get("cost/index.html"),
    "<!--@evidence-body-->": renderedPages.get("evidence/index.html"),
  };
  let output = template;
  for (const [marker, html] of Object.entries(sections)) {
    const body = html?.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1]?.trim();
    if (!body) throw new Error(`llms-full.txt cannot extract ${marker} source body`);
    if (!output.includes(marker)) throw new Error(`llms-full.txt is missing ${marker}`);
    output = output.replace(marker, body);
  }
  if (!output.includes("<!--@comparison-matrix-->")) {
    throw new Error("llms-full.txt is missing <!--@comparison-matrix-->");
  }
  return output.replace("<!--@comparison-matrix-->", matrixCsv.trim()).trimEnd() + "\n";
}

export async function buildPages(outDir, { contentDir = CONTENT_DIR, guidesDir = GUIDES_DIR, socialProofPath = SOCIAL_PROOF_PATH, cloudEvidencePath = CLOUD_EVIDENCE_PATH } = {}) {
  NAV_PARTIAL = await readFile(join(PARTIALS_DIR, "nav.html"), "utf8");
  FOOTER_PARTIAL = await readFile(join(PARTIALS_DIR, "footer.html"), "utf8");
  SUBSCRIBE_PARTIAL = await readFile(join(PARTIALS_DIR, "subscribe.html"), "utf8");
  const CHAT_PARTIAL = await readFile(join(PARTIALS_DIR, "chat.html"), "utf8");
  const POST_TEMPLATE = await readFile(join(PARTIALS_DIR, "post.html"), "utf8");
  const GUIDE_TEMPLATE = await readFile(join(PARTIALS_DIR, "guide.html"), "utf8");
  const pages = await loadPages();
  const posts = await collectPosts(contentDir);
  const guides = await collectGuides(guidesDir);
  const guidesData = JSON.parse(await readFile(GUIDES_DATA_PATH, "utf8"));
  const author = await loadAuthor();
  // Issue #887: every byline links to the author page, so a post naming an
  // author the site has no page for is a build error, never an unlinked
  // byline that ships.
  for (const post of posts) {
    if (post.author === author.name) continue;
    throw new Error(`content/blog/${post.source}: author "${post.author}" has no author page; site/data/authors.json publishes "${author.name}" at ${authorHref(author, post.lang)}`);
  }
  // Issue #826: a post that declares a series must have a same-language guide
  // page rendering that series; otherwise its required backlink would 404.
  const guideBySeries = new Map();
  for (const guide of guides) {
    for (const series of guide.series) guideBySeries.set(`${guide.lang}/${series}`, guide);
  }
  for (const post of posts) {
    if (!post.series || guideBySeries.has(`${post.lang}/${post.series}`)) continue;
    throw new Error(`content/blog/${post.source}: series: ${post.series} has no guide page rendering <!--@series:${post.series}--> (Issue #826)`);
  }
  // Issue #226: the consent gate runs here, once, before anything renders —
  // a quote without recorded consent fails the build even if no page carried
  // the section marker.
  const socialProof = validateSocialProof(
    JSON.parse(await readFile(socialProofPath, "utf8")),
    relative(ROOT, socialProofPath).split("\\").join("/"),
  );
  // Issue #1238: the numbers beside the Cloud price. A number the weekly
  // refresh could not measure is null in that file, and the evidence line is
  // then not rendered — the quote still is.
  const cloudEvidence = validateCloudEvidence(
    JSON.parse(await readFile(cloudEvidencePath, "utf8")),
    relative(ROOT, cloudEvidencePath).split("\\").join("/"),
  );
  const postsFor = (indexSource) =>
    posts.filter((post) => post.lang === (indexSource.startsWith("zh/") ? "zh" : "en"));
  await mkdir(outDir, { recursive: true });
  const renderedPages = new Map();
  for (const page of pages) {
    let html = page.body;
    if (page.nav) {
      const nav = toLayout(renderNav(page), page.layout);
      if (!html.includes("<!--@nav-->")) {
        throw new Error(`${page.output}: source has nav params but no <!--@nav--> marker`);
      }
      html = html.replace("<!--@nav-->", () => nav);
    } else if (html.includes("<!--@nav-->")) {
      throw new Error(`${page.output}: source has an <!--@nav--> marker but no nav params`);
    }
    if (!page.standalone) {
      const footer = toLayout(renderFooter(page), page.layout);
      if (!html.includes("<!--@footer-->")) {
        throw new Error(`${page.output}: missing the <!--@footer--> marker`);
      }
      html = html.replace("<!--@footer-->", () => footer);
    } else if (html.includes("<!--@footer-->")) {
      throw new Error(`${page.output}: standalone page must not carry an <!--@footer--> marker`);
    }
    if (page.output === "guides/index.html" || page.output === "zh/guides/index.html") {
      if (!html.includes("<!--@guide-index-->")) throw new Error(`${page.source}: missing guide index marker`);
      html = html.replace("<!--@guide-index-->", () => renderGuideIndex(page, guidesData));
    }
    const isGuideOrCompare = page.output.includes("guides/") || page.output.includes("compare/");
    if (isGuideOrCompare && page.output !== "guides/index.html" && page.output !== "zh/guides/index.html") {
      if (!html.includes("<!--@related-links-->")) throw new Error(`${page.source}: missing related links marker`);
      html = html.replace("<!--@related-links-->", () => renderRelated(page, guidesData));
      const breadcrumb = renderBreadcrumb(page);
      const breadcrumbJson = breadcrumb.match(/<script[\s\S]*<\/script>/)?.[0] ?? "";
      const breadcrumbNav = breadcrumb.replace(breadcrumbJson, "");
      if (!html.includes('<div class="night">')) {
        throw new Error(`${page.source}: detail page is missing the hero night wrapper`);
      }
      html = html.replace('<div class="night">', `<div class="night">${breadcrumbNav}`);
      html = html.replace("</head>", `${breadcrumbJson}</head>`);
    }
    // Issue #1083: the chat.sh support widget loads only on the pages that
    // carry the <!--@chat--> marker; every other page ships without it.
    if (html.includes("<!--@chat-->")) {
      html = html.replace("<!--@chat-->", () => toLayout(CHAT_PARTIAL, page.layout));
    }
    if (!html.includes("</body>")) throw new Error(`${page.source}: missing </body> for engagement script`);
    html = html.replace("</body>", `${ENGAGEMENT_SCRIPT}${LOGIN_HANDOFF_SCRIPT}${CLOUDFLARE_ANALYTICS_SCRIPT}${POSTHOG_SCRIPT}</body>`);
    if (page.source === "blog/index.html" || page.source === "zh/blog/index.html") {
      if (!html.includes("<!--@posts-->")) {
        throw new Error(`${page.source}: blog index is missing the <!--@posts--> marker`);
      }
    }
    // Issue #887: the author page carries the same derived list — the marker
    // fills with the posts of the page's own language on any page that asks
    // for it, so the list never becomes a second hand-maintained copy.
    if (html.includes("<!--@posts-->")) {
      html = html.replace("<!--@posts-->", () => renderPostList(postsFor(page.source)));
    }
    // Issue #1238: the Cloud pages carry the pricing evidence block — the two
    // measured numbers and the signed quote — from site/data/cloud-evidence.json,
    // so the page source never hard-codes a number that goes stale.
    if (html.includes("<!--@cloud-evidence-->")) {
      html = html.replace(
        "<!--@cloud-evidence-->",
        () => renderCloudEvidence({ evidence: cloudEvidence, socialProof, lang: page.lang }),
      );
    }
    const socialVariant = SOCIAL_PROOF_VARIANTS[page.source];
    if (socialVariant) {
      if (!html.includes("<!--@social-proof-->")) {
        throw new Error(`${page.source}: missing the <!--@social-proof--> marker for the social-proof section`);
      }
      html = html.replace(
        "<!--@social-proof-->",
        () => toLayout(renderSocialProof(socialProof, page.lang, socialVariant), page.layout),
      );
    }
    const out = join(outDir, page.output);
    html = addTableDataLabels(html);
    // Issue #1181: every page's code blocks get the one copy button — the
    // homepage's install commands, blog posts, Markdown guides, the
    // hand-written guide panels and whatever page is added next. It is applied
    // where each page is written, so no page marks a block by hand.
    // Issue #1465: the same place adds the author byline to every page whose
    // structured data names an author.
    const shipped = applyAuthorAttribution(wrapCodeBlocks(html, page.lang), author, page.lang, page.output);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, shipped);
    renderedPages.set(page.output, shipped);
  }
  for (const post of posts) {
    const out = join(outDir, post.output);
    await mkdir(dirname(out), { recursive: true });
    const seriesGuide = post.series ? guideBySeries.get(`${post.lang}/${post.series}`) : null;
    await writeFile(out, applyAuthorAttribution(
      wrapCodeBlocks(renderPost(post, POST_TEMPLATE, seriesGuide, author), post.lang),
      author, post.lang, `content/blog/${post.source}`,
    ));
    await writeFile(join(outDir, post.markdownOutput), renderMarkdownSource({
      title: post.title,
      date: post.date,
      updated: post.updated,
      body: post.rawBody,
    }));
  }
  for (const guide of guides) {
    const out = join(outDir, guide.output);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, applyAuthorAttribution(
      wrapCodeBlocks(renderGuide(guide, GUIDE_TEMPLATE, posts, guidesData), guide.lang),
      author, guide.lang, `content/guides/${guide.source}`,
    ));
    // Issue #1657: the guide's series markers become the same list in Markdown.
    await writeFile(join(outDir, guide.markdownOutput), renderMarkdownSource({
      title: guide.title,
      date: guide.published,
      updated: guide.updated,
      body: guide.rawBody.replace(
        /<!--@series:([A-Za-z0-9_-]+)-->/g,
        (marker, series) => renderSeriesMarkdown(series, guide.lang, posts),
      ),
    }));
  }
  await writeFile(
    join(outDir, "sitemap.xml"),
    renderSitemap(pages, posts, guides),
  );
  await mkdir(join(outDir, "blog"), { recursive: true });
  const englishPosts = posts.filter((post) => post.lang === "en");
  await writeFile(join(outDir, "blog", "posts.json"), JSON.stringify(englishPosts.map((post) => {
    const zh = post.paired ? posts.find((candidate) => candidate.lang === "zh" && candidate.slug === post.counterpartSlug) : null;
    return {
      slug: post.slug,
      title: post.title,
      summary: post.summary,
      zhSlug: zh?.slug ?? null,
      zhTitle: zh?.title ?? null,
      related: post.related,
    };
  }), null, 2) + "\n");
  await writeFile(join(outDir, "blog", "feed.xml"), renderFeed(englishPosts));
  // Issue #874: the Guides list comes from the same site/data/guides.json the
  // /guides/ index renders, so it never drifts from the set of guides.
  await writeFile(join(outDir, "llms.txt"), renderLlms(await readFile(join(ROOT, "site", "llms.txt"), "utf8"), posts, guidesData.guides));
  await writeFile(
    join(outDir, "llms-full.txt"),
    renderLlmsFull(
      await readFile(join(ROOT, "site", "llms-full.txt"), "utf8"),
      renderedPages,
      await readFile(join(ROOT, "public", "compare", "matrix.csv"), "utf8"),
    ),
  );
  return pages.length + posts.length + guides.length;
}

// Run only when executed directly, so tests and the migration can import
// the render helpers without writing to public/.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const argv = process.argv.slice(2);
  const outIndex = argv.indexOf("--out");
  if (outIndex >= 0 && (!argv[outIndex + 1] || argv[outIndex + 1].startsWith("--"))) {
    console.error("usage: node scripts/build-pages.mjs [--out <dir>]");
    process.exit(2);
  }
  const outDir = outIndex >= 0 ? resolve(argv[outIndex + 1]) : join(ROOT, "public");
  buildPages(outDir)
    .then((count) => {
      console.log(`built ${count} pages into ${outDir}`);
    })
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}
