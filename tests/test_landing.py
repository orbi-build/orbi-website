#!/usr/bin/env python3
"""Read the shipped landing HTML, not a fixture."""

from html.parser import HTMLParser
from html import unescape
from pathlib import Path
import json
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
EN_PATH = ROOT / "public" / "index.html"
ZH_PATH = ROOT / "public" / "zh" / "index.html"
WORKER_PATH = ROOT / "src" / "worker.js"
# Issue #102: the shipped files carry the price token; every reader below
# asserts what the Worker actually serves, so parse() resolves the token to
# the constant first. src/pricing.json is the single source of truth for the
# price. Issue #138 put the included-token quota on the same seam, so parse()
# resolves that token too.
PRICING = json.loads((ROOT / "src" / "pricing.json").read_text(encoding="utf-8"))


def paid_amount(value: float) -> str:
    """The price the visitor actually pays: the founding 50% while the places
    remain, the list price once they are gone (Issue #1237)."""
    amount = value * 0.5 if PRICING["foundingPartnerRemaining"] > 0 else value
    return str(int(amount)) if float(amount).is_integer() else str(amount)

GITHUB = "https://github.com/orbi-build/orbi"
DOCS_EN = "https://docs.orbi.build"
DOCS_ZH = "https://docs.orbi.build/zh"
ROADMAP = "https://github.com/orbi-build/orbi/milestones"


# Tags that start a new line in a rendered page. Text either side of one is
# separate words; text either side of an inline tag (<strong>, <span>, <em>)
# is not, and joining across those would invent boundaries the DOM lacks.
BREAKING_TAGS = frozenset(
    """br p div section article header footer main nav aside ul ol li dl dt dd
    h1 h2 h3 h4 h5 h6 figure figcaption blockquote pre table tr td th form
    fieldset legend hr button option""".split()
)

HEADING_TAGS = frozenset({"h1", "h2", "h3", "h4", "h5", "h6"})


class PageParser(HTMLParser):
    """Reads page text the way a browser builds textContent.

    Whitespace comes from the markup, never from the joining, so an
    assertion here fails on exactly what a crawler would misread.
    """

    def __init__(self) -> None:
        super().__init__()
        self.hrefs: list[tuple[str, str]] = []
        self._href: str | None = None
        self._buf: list[str] = []
        self.text_chunks: list[str] = []
        self.elements: list[tuple[str, dict[str, str]]] = []
        # Each heading twice: as textContent gives it (a crawler's view, where a
        # bare <br> leaves no separator) and as a reader sees it rendered.
        self.headings: list[str] = []
        self.headings_rendered: list[str] = []
        self._heading: list[str] | None = None
        self._heading_rendered: list[str] | None = None

    def _break(self) -> None:
        if self.text_chunks and self.text_chunks[-1] != "\n":
            self.text_chunks.append("\n")

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        got = {k: v or "" for k, v in attrs}
        self.elements.append((tag, got))
        if tag in BREAKING_TAGS:
            self._break()
            if self._heading_rendered is not None:
                self._heading_rendered.append("\n")
        if tag in HEADING_TAGS:
            self._heading = []
            self._heading_rendered = []
        if tag == "a":
            self._href = got.get("href", "")
            self._buf = []

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag: str) -> None:
        if tag in BREAKING_TAGS:
            self._break()
        if tag in HEADING_TAGS and self._heading is not None:
            self.headings.append("".join(self._heading).strip())
            self.headings_rendered.append(
                " ".join("".join(self._heading_rendered or []).split())
            )
            self._heading = None
            self._heading_rendered = None
        if tag == "a" and self._href is not None:
            self.hrefs.append(("".join(self._buf).strip(), self._href))
            self._href = None
            self._buf = []

    def handle_data(self, data: str) -> None:
        self.text_chunks.append(data)
        if self._href is not None:
            self._buf.append(data)
        if self._heading is not None:
            self._heading.append(data)
        if self._heading_rendered is not None:
            self._heading_rendered.append(data)

    @property
    def text(self) -> str:
        """Rendered text with runs of whitespace collapsed, as a reader sees it."""
        return " ".join("".join(self.text_chunks).split())


def parse(path: Path) -> tuple[str, PageParser]:
    html = path.read_text(encoding="utf-8")
    html = html.replace(PRICING["monthlyUsdToken"], str(PRICING["cloudMonthlyUsd"]))
    for token_key, value_key in (
        ("soloMonthlyUsdToken", "soloMonthlyUsd"),
        ("soloAnnualUsdToken", "soloAnnualUsd"),
        ("proAnnualUsdToken", "proAnnualUsd"),
        ("soloIncludedTokensToken", "soloIncludedTokensLabel"),
        ("soloRepositoriesToken", "soloRepositories"),
        ("proRepositoriesToken", "proRepositories"),
        ("foundingPartnerLimitToken", "foundingPartnerLimit"),
        ("foundingPartnerRemainingToken", "foundingPartnerRemaining"),
        ("foundingPromoCodeToken", "foundingPromoCode"),
    ):
        html = html.replace(PRICING[token_key], str(PRICING[value_key]))
    # Issue #1237: the pages write the price the visitor actually pays first
    # (the founding 50% while places remain) with the list price struck
    # through. This stand-in resolves it the way src/worker.js does.
    remaining = PRICING["foundingPartnerRemaining"]
    for token_key, amount in (
        ("soloPaidMonthlyUsdToken", paid_amount(PRICING["soloMonthlyUsd"])),
        ("soloPaidAnnualUsdToken", paid_amount(PRICING["soloAnnualUsd"])),
        ("soloPaidAnnualMonthlyUsdToken", str(round(float(paid_amount(PRICING["soloAnnualUsd"])) / 12))),
        ("proPaidMonthlyUsdToken", paid_amount(PRICING["cloudMonthlyUsd"])),
        ("proPaidAnnualUsdToken", paid_amount(PRICING["proAnnualUsd"])),
        ("proPaidAnnualMonthlyUsdToken", str(round(float(paid_amount(PRICING["proAnnualUsd"])) / 12))),
        ("foundingPriceStateToken", 'data-founding-price="on"' if remaining > 0 else 'data-founding-price="off"'),
    ):
        html = html.replace(PRICING[token_key], amount)
    # Issue #1281: every /api/checkout link carries the founding promo while
    # places remain, so the price Stripe shows is the founding price the card
    # shows. Resolved here the way src/pricing-tokens.js resolves it.
    html = html.replace(
        PRICING["foundingPromoQueryToken"],
        f"&amp;promo={PRICING['foundingPromoCode']}" if remaining > 0 else "",
    )
    html = html.replace(PRICING["includedTokensToken"], str(PRICING["includedTokensLabel"]))
    html = html.replace(PRICING["foundingTokensToken"], str(PRICING["foundingTokensLabel"]))
    html = html.replace(
        PRICING["measuredSmallRepositoryDeliveryRangeToken"],
        str(PRICING["measuredSmallRepositoryDeliveryRange"]),
    )
    html = html.replace(
        PRICING["measuredSoloRepositoryDeliveryRangeToken"],
        str(PRICING["measuredSoloRepositoryDeliveryRange"]),
    )
    html = html.replace(
        PRICING["measuredLargeCodebaseDeliveriesToken"],
        str(PRICING["measuredLargeCodebaseDeliveries"]),
    )
    html = html.replace(
        PRICING["measuredSoloLargeCodebaseDeliveriesToken"],
        str(PRICING["measuredSoloLargeCodebaseDeliveries"]),
    )
    page = PageParser()
    page.feed(html)
    return html, page


GITHUB_FIELD = re.compile(r"github\.(?:event_name|event(?:\.[\w-]+)+)")


def beta_deploy_jobs() -> tuple[str, str, str]:
    """deploy-beta.yml's deploy decision: its `require-ci` `if`, and both jobs.

    Issue #1301: `require-ci` decides whether a completed CI run deploys beta
    and `deploy` runs only when it did, so each assertion below stays on the
    job it belongs to.
    """
    workflow = (ROOT / ".github" / "workflows" / "deploy-beta.yml").read_text(encoding="utf-8")
    jobs = workflow.split("\njobs:\n", 1)[1]
    require_ci, deploy = jobs.split("\n  deploy:\n", 1)
    condition = re.search(r"^    if: (.+)$", require_ci, re.M)
    return (condition.group(1) if condition else ""), require_ci, deploy


def evaluates_for(condition: str, event_name: str, payload: dict) -> bool:
    """Evaluate a workflow `if` for one trigger payload.

    The subset the deploy decisions use is `&&`, `||`, `==`, parentheses and
    `github.*` field reads, which bind exactly as Python's `and`, `or` and
    `==` do once the operators are spelled out; a field the payload lacks is
    null, and null equals no string. So this runs the condition the workflow
    actually ships instead of a second copy of the decision.
    """

    def field(match: "re.Match[str]") -> str:
        # github.event_name is the trigger; every other github.event.* field
        # is read from the payload this test passes in
        path = match.group(0)[len("github."):]
        if path == "event_name":
            return repr(event_name)
        path = path[len("event."):]
        node: object = payload
        for part in path.split("."):
            if not isinstance(node, dict) or part not in node:
                return "None"
            node = node[part]
        return repr(node)

    expression = GITHUB_FIELD.sub(field, condition)
    expression = expression.replace(" && ", " and ").replace(" || ", " or ")
    return bool(eval(expression, {"__builtins__": {}}, {}))  # the workflow's own text


def assert_self_hosted_fonts(test: unittest.TestCase, *htmls: str) -> None:
    """Every audited page loads fonts the way Issue #585 shipped them.

    The page loads the self-hosted /fonts/fonts.css stylesheet; every font
    file that stylesheet declares ships in public/fonts/; and styles.css
    carries the design system's display and body stacks (the English
    families plus the CJK system stack from orbi-design-system tokens.json).
    """
    for html in htmls:
        test.assertIn('<link rel="stylesheet" href="/fonts/fonts.css">', html)
    fonts_css = (ROOT / "public" / "fonts" / "fonts.css").read_text(encoding="utf-8")
    for src in re.findall(r'url\("(/fonts/[^"]+)"\)', fonts_css):
        test.assertTrue((ROOT / "public" / src.lstrip("/")).is_file(), src)
    styles_css = (ROOT / "public" / "styles.css").read_text(encoding="utf-8")
    test.assertIn(
        '--display: "Familjen Grotesk", "PingFang SC", "Hiragino Sans GB", '
        '"Microsoft YaHei", "Noto Sans CJK SC", sans-serif;',
        styles_css,
    )
    test.assertIn(
        '--body: "Instrument Sans", "PingFang SC", "Hiragino Sans GB", '
        '"Microsoft YaHei", "Noto Sans CJK SC", sans-serif;',
        styles_css,
    )


class LandingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.en_html, cls.en = parse(EN_PATH)
        cls.zh_html, cls.zh = parse(ZH_PATH)

    # Issue #540: the search-term/length assertions on title and description
    # were removed — they pinned metadata copy that every rewrite re-broke.
    # Issue #1212: the canonical/hreflang/single-h1 checks that used to live
    # per page class here are asserted once, for every page, in
    # tests/pages.test.js ("per-page head parameters" and "SEO metadata").

    def test_titles_call_orbi_open_source_and_agree_with_llms_txt(self) -> None:
        """Issue #470: metadata and llms.txt must consistently describe Orbi
        as open source under AGPL-3.0, with the optional SUL stated in the
        detailed licence section."""
        llms = (ROOT / "public" / "llms.txt").read_text(encoding="utf-8")
        licence = llms.split("## Licence", 1)[1].split("\n## ", 1)[0]
        self.assertIn("AGPL-3.0", licence)
        self.assertIn("Sustainable Use License", licence)
        for html in (self.en_html, self.zh_html):
            search_title = re.search(r"<title>([^<]+)</title>", html).group(1)
            search_description = re.search(
                r'name="description" content="([^"]+)"', html
            ).group(1)
            slots = [
                ("title", search_title),
                ("og:title", re.search(r'property="og:title" content="([^"]+)"', html).group(1)),
                ("twitter:title", re.search(r'name="twitter:title" content="([^"]+)"', html).group(1)),
            ]
            self.assertIn("open source" if html is self.en_html else "开源", search_title.lower() + " " + search_description.lower())
            for slot, text in slots[1:]:
                if html is self.en_html:
                    self.assertIn("open source", text.lower(), (slot, text))
                else:
                    self.assertTrue("open source" in text.lower() or "开源" in text, (slot, text))

    def test_headings_carry_search_terms_not_only_rhetoric(self) -> None:
        """At least half the H2s should contain a term someone would search."""
        terms_en = ("ai", "agent", "github", "code review", "self-host",
                    "open-source", "model", "automat", "issue", "pr", "repository")
        terms_zh = ("ai", "agent", "github", "代码审查", "自托管",
                    "开源", "模型", "自动", "issue", "pr", "仓库")
        for page, terms in ((self.en, terms_en), (self.zh, terms_zh)):
            h2s = [h for h in page.headings_rendered if h]
            hits = [h for h in h2s if any(t in h.lower() for t in terms)]
            self.assertGreaterEqual(
                len(hits), len(h2s) // 2,
                f"only {len(hits)}/{len(h2s)} headings carry a search term: {h2s}",
            )

    def test_font_loading_follows_the_language(self) -> None:
        """Issue #585: both languages load the same self-hosted font
        stylesheet; the Google domains and Noto Sans SC are gone."""
        assert_self_hosted_fonts(self, self.en_html, self.zh_html)

    def test_docs_and_github_on_both_languages(self) -> None:
        en_hrefs = [href for _, href in self.en.hrefs]
        zh_hrefs = [href for _, href in self.zh.hrefs]
        self.assertTrue(any(href.rstrip("/").startswith(DOCS_EN) for href in en_hrefs), en_hrefs)
        self.assertTrue(any(href.rstrip("/").startswith(DOCS_ZH) for href in zh_hrefs), zh_hrefs)
        self.assertTrue(any(href.startswith(GITHUB) for href in en_hrefs), en_hrefs)
        self.assertTrue(any(href.startswith(GITHUB) for href in zh_hrefs), zh_hrefs)
        self.assertIn(ROADMAP, en_hrefs)
        self.assertIn(ROADMAP, zh_hrefs)
        self.assertTrue(any("/zh/" in href or href.endswith("/zh") for href in en_hrefs), en_hrefs)
        self.assertTrue(any(href == "/" or href.endswith("orbi.build/") for href in zh_hrefs), zh_hrefs)

    def test_public_roadmap_is_named_in_both_languages(self) -> None:
        self.assertTrue(any(text == "Roadmap" and href == ROADMAP for text, href in self.en.hrefs))
        self.assertTrue(any(text == "路线图" and href == ROADMAP for text, href in self.zh.hrefs))

    def test_homepage_exposes_localized_comparisons_entry(self) -> None:
        for page, label, href in (
            (self.en, "Orbi vs alternatives", "/compare/"),
            (self.zh, "与同类工具对比", "/zh/compare/"),
        ):
            matching = [(text, target) for text, target in page.hrefs if text == label]
            self.assertIn((label, href), matching)
            self.assertTrue(
                any(
                    text == label and target == href
                    for text, target in page.hrefs
                ),
                f"missing visible homepage entry: {label} -> {href}",
            )

    def test_primary_navigation_names_the_first_visit_actions(self) -> None:
        # Issue #711: every wide and narrow nav uses the same five-link element;
        # Guides, Resources and the language switch now live in the footer.
        # Issue #941: the Sign in link is gone — since orbi-cloud#1362 both
        # entries were the same GitHub route, so the label that promised "just
        # sign in" took new users to the App install page. The one remaining
        # CTA names GitHub instead.
        for html, labels in (
            (
                self.en_html,
                ("How it works", "Pricing", "Docs", "GitHub", "Start Cloud with GitHub"),
            ),
            (
                self.zh_html,
                ("产品怎么运作", "价格", "文档", "GitHub", "用 GitHub 登录 Cloud"),
            ),
        ):
            nav_start = html.index('data-primary-nav')
            nav_end = html.index("</nav>", nav_start)
            primary_nav = html[nav_start:nav_end]
            self.assertEqual(primary_nav.count("<a "), 5)
            self.assertNotIn('data-cta="nav-signin"', primary_nav)
            positions = [primary_nav.index(f">{label}<") for label in labels]
            self.assertEqual(positions, sorted(positions))

    def test_language_switch_uses_readable_names(self) -> None:
        # Issue #519: pure ASCII ZH/EN — 「中文」 renders as tofu on systems
        # with no CJK font; the full target name lives in aria-label.
        for html in (self.en_html, self.zh_html):
            self.assertIn(">EN<", html)
            self.assertIn(">ZH<", html)
        self.assertIn('aria-label="简体中文"', self.en_html)
        self.assertIn('aria-label="English"', self.zh_html)

    def test_mobile_navigation_exposes_an_accessible_toggle(self) -> None:
        for page in (self.en, self.zh):
            toggles = [
                attrs
                for tag, attrs in page.elements
                if tag == "button" and "data-menu-toggle" in attrs
            ]
            self.assertEqual(len(toggles), 1, toggles)
            toggle = toggles[0]
            self.assertEqual(toggle.get("aria-expanded"), "false")
            self.assertTrue(toggle.get("aria-label"))
            controlled_id = toggle.get("aria-controls")
            self.assertTrue(controlled_id)

            controlled_navs = [
                attrs
                for tag, attrs in page.elements
                if tag == "nav"
                and attrs.get("id") == controlled_id
                and "data-primary-nav" in attrs
            ]
            self.assertEqual(len(controlled_navs), 1, controlled_navs)

    def test_header_and_footer_use_the_selected_breakout_ring_logo(self) -> None:
        for page in (self.en, self.zh):
            marks = [
                attrs.get("src")
                for tag, attrs in page.elements
                if tag == "img" and "wordmark-mark" in attrs.get("class", "").split()
            ]
            self.assertEqual(
                marks,
                ["/logo-mark-on-dark.svg", "/logo-mark.svg"],
            )

    def test_homepages_only_make_shipping_claims(self) -> None:
        """Issue #712 removes the future-direction sections from home."""
        for page in (self.en, self.zh):
            sections = [attrs.get("data-status") for tag, attrs in page.elements if tag == "section"]
            self.assertIn("shipping", sections)
            self.assertNotIn("direction", sections)

    def test_factory_map_covers_the_current_delivery_graph(self) -> None:
        expected = {"delivery", "review", "release"}
        for page in (self.en, self.zh):
            capabilities = {
                attrs["data-capability"]
                for _, attrs in page.elements
                if "data-capability" in attrs
            }
            self.assertTrue(expected.issubset(capabilities), capabilities)

    # Issue #540: the hero trust-line wording test (Issue #119) was removed —
    # it pinned three claim sentences verbatim.

    def test_homepage_primary_action_goes_directly_to_login(self) -> None:
        for page, login in ((self.en, "/cloud/login"), (self.zh, "/zh/cloud/login")):
            ctas = {
                attrs.get("data-cta"): attrs.get("href")
                for tag, attrs in page.elements
                if tag == "a" and "data-cta" in attrs
            }
            self.assertEqual(ctas["cloud-start"], login)
            self.assertNotIn("install", ctas)
            self.assertNotIn("proof", ctas)

    def test_parser_reads_text_the_way_a_crawler_does(self) -> None:
        """Inline tags must not invent whitespace; <br> must produce it.

        The old parser joined every text chunk with a space, so it saw word
        boundaries the DOM does not have. That hid `Issuesinto` from these
        tests while crawlers and AI summarisers read it verbatim.
        """
        inline = PageParser()
        inline.feed("<p>Read the <strong>v0.2.0</strong> release</p>")
        self.assertEqual(inline.text, "Read the v0.2.0 release")

        glued = PageParser()
        glued.feed("<p>Read the<strong>v0.2.0</strong>release</p>")
        self.assertEqual(glued.text, "Read thev0.2.0release")

        broken = PageParser()
        broken.feed("<h1>Turn GitHub Issues<br>into reviewed software</h1>")
        self.assertEqual(broken.text, "Turn GitHub Issues into reviewed software")

        blocks = PageParser()
        blocks.feed("<p>First</p><p>Second</p>")
        self.assertEqual(blocks.text, "First Second")

    def test_display_headings_keep_word_boundaries_for_crawlers(self) -> None:
        """A heading must read the same to a crawler as it does on screen.

        `<br>` breaks the line visually but contributes nothing to
        textContent, so `Issues<br>into` reaches crawlers and AI summarisers
        as `Issuesinto`. Any heading whose collapsed textContent differs from
        its rendered text has lost a word boundary.
        """
        def normalize(heading: str) -> str:
            collapsed = " ".join(heading.split())
            return re.sub(r"([，。！？；：]) ", r"\1", collapsed)

        for page in (self.en, self.zh):
            for crawler, rendered in zip(page.headings, page.headings_rendered):
                self.assertEqual(
                    normalize(crawler),
                    normalize(rendered),
                    f"heading loses a word boundary for crawlers: {crawler!r}",
                )

    def test_share_cards_exist_and_agree_on_one_social_title(self) -> None:
        """Every share slot exists and the independently authored Open Graph
        and Twitter titles agree. Issue #413 intentionally gives the search
        title its own 60-character limit without rewriting social metadata."""
        for html in (self.en_html, self.zh_html):
            slots = [
                ("description", r'name="description" content="([^"]+)"'),
                ("og:title", r'property="og:title" content="([^"]+)"'),
                ("og:description", r'property="og:description" content="([^"]+)"'),
                ("og:image:alt", r'property="og:image:alt" content="([^"]+)"'),
                ("twitter:title", r'name="twitter:title" content="([^"]+)"'),
                ("twitter:description", r'name="twitter:description" content="([^"]+)"'),
            ]
            values = {}
            for slot, pattern in slots:
                match = re.search(pattern, html)
                self.assertIsNotNone(match, slot)
                values[slot] = match.group(1)
            self.assertEqual(values["og:title"], values["twitter:title"])

    def test_removed_run_orbi_section_stays_off_the_homepage(self) -> None:
        """Issue #712 removes the long run-orbi section in both languages."""
        for page in (self.en, self.zh):
            cloud_sections = [
                attrs for tag, attrs in page.elements
                if tag == "section" and attrs.get("id") == "run-orbi"
            ]
            self.assertEqual(cloud_sections, [])

    def test_cloud_entry_is_github_login_not_an_application(self) -> None:
        for page, explainer in (
            (self.en, "/cloud/"),
            (self.zh, "/zh/cloud/"),
        ):
            # Issue #441: both paid tiers sit on the card before the click.
            # Issue #1212: the amounts come from pricing.json, never a literal.
            for value in (PRICING["soloMonthlyUsd"], PRICING["cloudMonthlyUsd"]):
                self.assertIn("US$" + str(value), page.text)
            self.assertIn(explainer, [href for _, href in page.hrefs])

    def test_cloud_login_is_environment_configured_and_drops_tenant_query(self) -> None:
        import tomllib
        with open(ROOT / "wrangler.toml", "rb") as handle:
            config = tomllib.load(handle)
        # CLOUD_LOGIN_URL is a per-environment configuration decision, not a
        # contract: Issue #96 opened production with its verified control-plane
        # endpoint, and the assertNotIn here that locked the old unconfigured
        # state broke the beta deploy (Issue #103). The behavior under either
        # configuration — configured: /cloud/login 302s to the value and the
        # served pages keep their CTAs; unconfigured: 503 with every Cloud CTA
        # rewritten to https://docs.orbi.build — is locked where it runs, in
        # tests/worker.test.js. Only beta's value is pinned: it must stay the
        # one verified beta Cloud endpoint (docs/cloud-endpoints.md). Issue
        # #570: that endpoint is /api/login, the classic GitHub sign-in entry
        # (measured live 2026-09-26: 302 to GitHub's OAuth authorize URL) —
        # #528's one-step /api/start stranded a user who had installed the App
        # but was not signed in to Orbi on the installation page.
        self.assertEqual(config["env"]["beta"]["vars"]["CLOUD_LOGIN_URL"], "https://beta.orbi.build/api/login")

    def test_robots_lets_crawlers_see_the_login_redirect(self) -> None:
        """Issue #1596: a Disallowed URL is still indexed.

        Google reported /cloud/login as "Indexed, though blocked by robots.txt":
        the site's CTAs link there, robots.txt kept the crawler out, and the
        302 to /api/login that says "this is not a page" was never fetched. So
        the rule was inverted — the two Disallow lines are gone and the crawl
        is what keeps the URL out of the index. The sitemap lines stay.
        """
        robots = (ROOT / "public" / "robots.txt").read_text(encoding="utf-8")
        rules = [line.strip() for line in robots.splitlines()]
        self.assertNotIn("Disallow: /cloud/login", rules)
        self.assertNotIn("Disallow: /zh/cloud/login", rules)
        self.assertEqual(
            [rule for rule in rules if rule.startswith("Sitemap:")],
            [
                "Sitemap: https://orbi.build/sitemap.xml",
                "Sitemap: https://orbi.build/proof/sitemap.xml",
            ],
        )

    # Issue #540: the no-terminal-periods test with its verbatim approved
    # heading was removed — the approved set pinned homepage copy.

    def test_pages_declare_a_favicon_instead_of_requesting_a_missing_default(self) -> None:
        for page in (self.en, self.zh):
            icons = [
                attrs.get("href", "")
                for tag, attrs in page.elements
                if tag == "link" and "icon" in attrs.get("rel", "").split()
            ]
            self.assertTrue(icons, "browser would request missing /favicon.ico")

    def test_pages_ship_screenshots_and_diagrams(self) -> None:
        for html in (self.en_html, self.zh_html):
            self.assertIn("/img/issue-48.png", html)
            self.assertIn("/img/pr-193.png", html)
            self.assertIn('id="orbi-stats"', html)

    def test_hero_shows_a_real_delivery_receipt(self) -> None:
        """Issue #1212: the receipt is a real Issue -> PR -> Release record.

        The check reads the shape — one timeline, one release node, an Issue
        number, a merged PR and a tagged release inside the figure — so the
        sentence around the record stays the editors' to rewrite.
        """
        for html in (self.en_html, self.zh_html):
            self.assertIn('<figure class="hero-receipt"', html)
            receipt = html.split('<figure class="hero-receipt"', 1)[1].split("</figure>", 1)[0]
            self.assertRegex(receipt, r"Issue #\d+")
            self.assertRegex(receipt, r"PR #\d+")
            self.assertRegex(receipt, r"v\d+\.\d+\.\d+")
            self.assertEqual(html.count('class="hero-receipt-timeline"'), 1)
            self.assertEqual(html.count("hero-receipt-release"), 1)

        css = (ROOT / "public" / "styles.css").read_text(encoding="utf-8")
        self.assertIn(
            ".hero-receipt-timeline .hero-receipt-release strong,\n"
            ".hero-receipt-timeline .hero-receipt-release small { color: var(--run-on-light); }",
            css,
        )

    def test_stats_count_up_when_the_record_enters_the_viewport(self) -> None:
        js = (ROOT / "public" / "demo.js").read_text(encoding="utf-8")
        self.assertIn("IntersectionObserver", js)
        self.assertIn("startStats", js)
        self.assertIn("countUp(", js)
        self.assertIn('threshold: 0.25', js)

    def test_stats_animation_durations_are_fast_and_staggered(self) -> None:
        js = (ROOT / "public" / "demo.js").read_text(encoding="utf-8")
        durations = [
            int(value)
            for value in re.findall(r"(?:issues|prs|releases|deploys): \[[^,]+, (\d+)\]", js)
        ]
        self.assertEqual(len(durations), 4)
        self.assertEqual(len(set(durations)), 4)
        self.assertIn("if (prefersReducedMotion() || end === 0)", js)

    def test_stats_never_render_a_hollow_record(self) -> None:
        """The live counters are the page's only social proof. When /stats is
        unreachable they must fall back to conservative real numbers, not to
        em-dashes that read as a broken page."""
        js = (ROOT / "public" / "demo.js").read_text(encoding="utf-8")
        self.assertIn("data-floor", js)
        for html in (self.en_html, self.zh_html):
            stats_html = html.split('<section class="stats shell"', 1)[1].split("</section>", 1)[0]
            stats_parser = PageParser()
            stats_parser.feed(stats_html)
            stats = [
                attrs for tag, attrs in stats_parser.elements
                if tag == "strong" and "data-stat" in attrs and "data-floor" in attrs
            ]
            # Issue #101: three repositories, four counters each.
            self.assertEqual(len(stats), 12, stats)
            by_repo: dict[str, list[str]] = {}
            for attrs in stats:
                floor = attrs.get("data-floor", "")
                self.assertTrue(floor.isdigit() and int(floor) > 0, attrs)
                by_repo.setdefault(attrs.get("data-repo"), []).append(attrs.get("data-stat"))
            self.assertEqual(sorted(by_repo), ["orbi", "orbi-cloud", "orbi-website"], by_repo)
            for repo, stat_names in by_repo.items():
                # orbi-website ships by deploying, not tagging — deploys is
                # its fourth counter in place of releases.
                fourth = "deploys" if repo == "orbi-website" else "releases"
                self.assertEqual(
                    sorted(stat_names), sorted(["days", "issues", "prs", fourth]), by_repo,
                )

    def test_stats_show_three_repos_and_never_link_the_private_repos(self) -> None:
        """Issue #101: the LIVE block argues "Orbi builds Orbi" per repo —
        website, Cloud control plane, and Orbi itself, each on its own
        numbers. Issue #160 originally kept orbi-website private alongside
        orbi-cloud. On 2026-09-22, orbi-website became public, so it is now
        linked like orbi-build/orbi; only the still-private cloud group keeps
        its visible「私有仓库 / Private」label."""
        for page, html, lang, private_label in (
            (self.en, self.en_html, "en", "Private"),
            (self.zh, self.zh_html, "zh", "私有仓库"),
        ):
            groups = [
                attrs.get("data-repo-group")
                for tag, attrs in page.elements
                if tag == "div" and "data-repo-group" in attrs
            ]
            self.assertEqual(groups, ["orbi", "orbi-website", "orbi-cloud"], groups)
            hrefs = [href for _, href in page.hrefs]
            self.assertIn("https://github.com/orbi-build/orbi", hrefs)
            self.assertIn("https://github.com/orbi-build/orbi-website", hrefs)
            self.assertNotIn("https://github.com/orbi-build/orbi-cloud", hrefs)
            # Only the private cloud repo carries the visible label, and the
            # purposes read as the bootstrap loop in the page's language.
            self.assertEqual(
                html.count(f'<span class="stat-private">{private_label}</span>'), 1, html,
            )
            purposes = {
                # Issue #1217: "control plane" is internal vocabulary; the
                # purpose reads as the visitor's word for the private Cloud repo.
                "en": ["Orbi itself", "This website", "Cloud service"],
                "zh": ["Orbi 本身", "这个网站", "Cloud 服务"],
            }[lang]
            for purpose in purposes:
                self.assertIn(purpose, page.text)

    def test_install_is_one_published_command_with_a_manual_fallback(self) -> None:
        """"Install it yourself" is one curl line; the four hand-run steps
        survive only as the collapsed manual fallback, so nobody faces them
        up front."""
        command = "curl -fsSL https://aiready.sh | sh"
        for path, html in ((EN_PATH, self.en_html), (ZH_PATH, self.zh_html)):
            # exactly once: the primary install path, not repeated per locale
            self.assertEqual(html.count(command), 1, path)
            self.assertIn("git clone https://github.com/orbi-build/orbi.git", html)
            self.assertIn("orbi setup --config orbi.toml", html)
            # the fallback stays collapsed and secondary, behind the one-liner
            self.assertIn("<details", html)
            self.assertLess(html.index("<details"), html.index("git clone https://github.com"))
            # the honest prerequisites, so nobody discovers systemd halfway in
            self.assertIn("systemd", html)

    def test_install_sh_is_published_from_the_orbi_repo(self) -> None:
        """/install.sh must be the orbi repo's script byte for byte, with a
        documented repeatable sync path — two unattended copies drift."""
        published = (ROOT / "public" / "install.sh").read_text(encoding="utf-8")
        self.assertTrue(published.startswith("#!/usr/bin/env bash"), published[:60])
        self.assertIn("orbi setup", published)

        sync = (ROOT / "scripts" / "sync-install-sh.sh").read_text(encoding="utf-8")
        # the single named source of truth, and where it lands
        self.assertIn(
            "https://raw.githubusercontent.com/orbi-build/orbi/main/install.sh", sync,
        )
        self.assertIn("public/install.sh", sync)

        ci = (ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
        # CI red-lights any drift between the published copy and the source
        self.assertIn(
            "https://raw.githubusercontent.com/orbi-build/orbi/main/install.sh", ci,
        )
        self.assertIn("public/install.sh", ci)

    def test_install_commands_are_copyable_in_one_click(self) -> None:
        """Four lines with long flags are miserable to select by hand."""
        js = (ROOT / "public" / "demo.js").read_text(encoding="utf-8")
        self.assertIn("clipboard", js)
        for page, copied in ((self.en, "Copied"), (self.zh, "已复制")):
            buttons = [
                attrs for tag, attrs in page.elements
                if tag == "button" and "data-copy" in attrs
            ]
            # Issue #1181: the homepage's copy button is the one every code
            # block gets, so both the one-liner and the collapsed four-step
            # block carry it. Its visible label — Copy/复制, the accessible name
            # — is asserted in tests/code-copy.test.js together with the label
            # it reports back, which is the page's own language.
            self.assertEqual(len(buttons), 2, buttons)
            for attrs in buttons:
                self.assertEqual(attrs.get("class"), "code-copy-btn", attrs)
                self.assertEqual(attrs.get("data-copied-label"), copied, attrs)

    def test_wide_code_scrolls_inside_its_own_container(self) -> None:
        """A <pre> in a grid/flex track needs min-width:0, or its intrinsic
        width drags the whole page sideways on a phone."""
        css = (ROOT / "public" / "styles.css").read_text(encoding="utf-8")
        self.assertIn(".install-block", css)
        self.assertIn("overflow-x: auto", css)

    def test_worker_keeps_www_to_apex(self) -> None:
        worker = WORKER_PATH.read_text(encoding="utf-8")
        self.assertIn('"www.orbi.build"', worker)
        self.assertIn('"orbi.build"', worker)
        self.assertIn('"/stats"', worker)
        self.assertIn("type:issue state:closed", worker)
        self.assertIn("is:pr is:merged", worker)

    def test_stats_authenticate_github_server_side(self) -> None:
        """The counters are fed by the Worker, which holds the credential:
        the page ships no GitHub call of its own to authenticate."""
        worker = WORKER_PATH.read_text(encoding="utf-8")
        self.assertIn("env.GITHUB_TOKEN", worker)
        self.assertIn("Authorization", worker)
        self.assertIn("Bearer", worker)

    def test_star_chart_endpoint_stays_round(self) -> None:
        """`preserveAspectRatio="none"` stretched the SVG 2.6x horizontally,
        so the endpoint circle rendered as a 12x5 ellipse and the stroke
        thinned unevenly. The dot is positioned in CSS instead, and the
        stroke opts out of scaling."""
        demo = (ROOT / "public" / "demo.js").read_text(encoding="utf-8")
        css = (ROOT / "public" / "styles.css").read_text(encoding="utf-8")
        self.assertIn("non-scaling-stroke", demo)
        self.assertIn(".star-dot", css)
        self.assertIn("border-radius: 50%", css)

    def test_stats_carry_the_star_history(self) -> None:
        """The static counters show scale; only a curve shows acceleration.

        Ten days from 2 stars to 52 is the strongest thing this page can
        say, and a row of frozen numbers cannot say it.
        """
        worker = WORKER_PATH.read_text(encoding="utf-8")
        self.assertIn("stargazers", worker)
        self.assertIn("star.json", worker)
        self.assertIn("stars", worker)
        for page in (self.en_html, self.zh_html):
            self.assertIn("data-star-chart", page)
        demo = (ROOT / "public" / "demo.js").read_text(encoding="utf-8")
        self.assertIn("data-star-chart", demo)

    def test_proof_runs_all_the_way_to_the_release(self) -> None:
        """The evidence strip must end where the headline promises.

        The section claims Issue to tagged release, so stopping at the
        merged PR leaves the last and least-believed step unproven.
        """
        for page, html in ((self.en, self.en_html), (self.zh, self.zh_html)):
            self.assertIn("/img/release-v020.png", html)
            hrefs = [href for _, href in page.hrefs]
            self.assertIn(
                f"{GITHUB}/releases/tag/v0.2.0", hrefs,
                "the release shot must link to the real release",
            )
            self.assertEqual(
                html.count("proof-arrow"), 2,
                "two arrows: Issue -> PR -> release",
            )

    def test_x_account_is_reachable_and_credited(self) -> None:
        """X is where the audience actually comes from.

        Every star so far arrived because the author posted on X, but the
        site had no link back: visitors landed and lost the thread, share
        cards carried no attribution, and AI retrieval had no way to know
        which account is official.
        """
        for page in (self.en_html, self.zh_html):
            self.assertIn('name="twitter:site" content="@xqliu"', page)
            self.assertIn('name="twitter:creator" content="@xqliu"', page)
            self.assertIn("https://x.com/xqliu", page)
        for page in (self.en, self.zh):
            hrefs = [href for _, href in page.hrefs]
            self.assertIn("https://x.com/xqliu", hrefs, hrefs)

    # Issue #1083 sanctions chat.sh only on the two Cloud pricing pages and
    # the two support pages. Issue #1466 leaves the directory badge row — and
    # with it the EarlyLaunch widget and The Launch Directory official badge
    # script — on the two language homes only, so every other page loads the
    # analytics beacon and nothing else.
    CHAT_SH_PAGES = frozenset({
        "cloud/index.html",
        "zh/cloud/index.html",
        "support/index.html",
        "zh/support/index.html",
    })
    # The two "Featured on" homes (Issue #1466). Listing them here keeps the
    # equality below strict in both directions: the homes must still ship these
    # directory embeds, and no inner page may.
    BADGE_ROW_PAGES = frozenset({"index.html", "zh/index.html"})
    BADGE_ROW_SCRIPT_HOSTS = frozenset({
        "https://earlylaunch.co",
        "https://thelaunchdirectory.com",
    })

    def test_external_scripts_are_only_the_analytics_host(self) -> None:
        for path in (ROOT / "public").rglob("*.html"):
            page = path.relative_to(ROOT / "public").as_posix()
            hosts = set(re.findall(
                r'<script[^>]*src="(https?://[^/"]+)',
                path.read_text(encoding="utf-8"),
            ))
            expected = {"https://static.cloudflareinsights.com"}
            if page in self.BADGE_ROW_PAGES:
                expected |= self.BADGE_ROW_SCRIPT_HOSTS
            if page in self.CHAT_SH_PAGES:
                expected.add("https://chat.sh")
            self.assertEqual(hosts, expected, page)

    def test_beta_wrangler_environment_isolated_from_production(self) -> None:
        import tomllib

        with open(ROOT / "wrangler.toml", "rb") as handle:
            config = tomllib.load(handle)
        beta = config["env"]["beta"]
        self.assertEqual(beta["name"], "orbi-website-beta")
        self.assertFalse(beta["workers_dev"])
        # This is an ordinary Worker route through the existing proxied DNS
        # record, not a Custom Domain declaration that Wrangler would manage.
        self.assertEqual(
            beta["routes"],
            [
                {
                    "pattern": "beta.orbi.build/*",
                    "custom_domain": False,
                    "zone_name": "orbi.build",
                }
            ],
        )
        # Issue #1212: the isolation is the contract, the database ids in the
        # file are configuration. Beta's own database must not be production's,
        # and neither environment may borrow the other's e2e/production data.
        beta_d1 = {entry["binding"]: entry for entry in beta["d1_databases"]}
        production_d1 = {entry["binding"]: entry for entry in config["d1_databases"]}
        self.assertEqual(
            beta_d1["orbi_applications"]["database_name"], "orbi-applications-test"
        )
        self.assertEqual(
            production_d1["orbi_applications"]["database_name"], "orbi-applications"
        )
        self.assertNotEqual(
            beta_d1["orbi_applications"]["database_id"],
            production_d1["orbi_applications"]["database_id"],
        )
        for bindings in (production_d1, beta_d1):
            self.assertEqual(
                bindings["CONTROL_PLANE_DB"]["database_name"],
                "orbi_control_plane",
            )
            self.assertTrue(bindings["CONTROL_PLANE_DB"]["database_id"])
        self.assertEqual(
            production_d1["VISITOR_EVENTS_DB"]["database_name"],
            "orbi_control_plane",
        )
        self.assertEqual(
            beta_d1["VISITOR_EVENTS_DB"]["database_name"],
            "orbi_control_plane_e2e",
        )
        self.assertNotEqual(
            beta_d1["VISITOR_EVENTS_DB"]["database_id"],
            production_d1["VISITOR_EVENTS_DB"]["database_id"],
        )
        self.assertEqual(
            [route["pattern"] for route in config["routes"]],
            ["orbi.build", "www.orbi.build", "aiready.sh"],
        )

    def test_stats_kv_and_cron_are_declared_for_both_environments(self) -> None:
        """Issue #917: GitHub is pulled by the hourly cron into STATS_KV in
        both the production and the beta Worker, so a colo with no snapshot of
        its own never falls back to pulling GitHub per request.

        Issue #1212: the namespace ids are configuration; what matters is that
        each environment has its own STATS_KV binding and the same cron.
        """
        import tomllib

        with open(ROOT / "wrangler.toml", "rb") as handle:
            config = tomllib.load(handle)
        production_kv = {
            entry["binding"]: entry["id"] for entry in config["kv_namespaces"]
        }
        self.assertTrue(production_kv["STATS_KV"])
        self.assertEqual(config["triggers"]["crons"], ["0 * * * *"])
        beta = config["env"]["beta"]
        beta_kv = {entry["binding"]: entry["id"] for entry in beta["kv_namespaces"]}
        self.assertTrue(beta_kv["STATS_KV"])
        self.assertNotEqual(beta_kv["STATS_KV"], production_kv["STATS_KV"])
        self.assertEqual(beta["triggers"]["crons"], config["triggers"]["crons"])

    def test_beta_deployment_workflow_is_explicit_and_smoked(self) -> None:
        """Issue #1212: the behavior of the beta deploy, not its text.

        It runs after a completed CI run on beta, deploys the beta
        environment, and then smokes the deployed site — with the browser
        smoke pointed at beta and the environment's login contract injected.
        Step names, pinned action versions and the exact curl lines are
        configuration, not contract.
        """
        workflow = (ROOT / ".github" / "workflows" / "deploy-beta.yml").read_text(encoding="utf-8")
        self.assertIn("deploy --env beta", workflow)
        self.assertIn("workflow_run:", workflow)
        self.assertIn("branches:", workflow)
        self.assertIn("beta", workflow)
        self.assertIn("workflow_dispatch:", workflow)
        # gated on CI, and the deploy runs before the smoke
        self.assertIn("require-ci", workflow)
        self.assertLess(workflow.index("require-ci"), workflow.index("deploy --env beta"))
        self.assertLess(workflow.index("deploy --env beta"), workflow.index("test:browser"))
        # the browser smoke runs against the deployed beta host
        self.assertIn("npm run test:browser", workflow)
        self.assertIn("BASE_URL=https://beta.orbi.build", workflow)
        self.assertIn("CLOUD_LOGIN_EXPECT=github-app-302", workflow)
        # credentials come from the repository's Cloudflare configuration
        self.assertIn("CLOUDFLARE_API_TOKEN", workflow)
        self.assertIn("vars.CLOUDFLARE_ACCOUNT_ID", workflow)

    def test_beta_deploy_follows_only_a_successful_push_to_beta(self) -> None:
        """Issue #1301: a promotion PR's CI is not a push to beta.

        A `beta` → `main` PR runs CI with head branch `beta`, so the
        workflow_run trigger matched its CI completion and the same commit was
        deployed a second time. The trigger filter cannot tell the two apart,
        so the condition on the `require-ci` job reads the upstream run's own
        event and result. Its four event/result pairs:

          push + success        → runs, so the deploy runs (the beta deploy)
          push + failure        → no job starts (nothing deploys)
          push + cancelled      → no job starts
          pull_request + success → no job starts (the promotion PR)

        plus `workflow_dispatch`, whose dispatched commit is checked against
        the CI runs below. The condition sits on the job, not on a step, so a
        skipped event starts no job: the run stays `skipped` and is therefore
        not counted as one of the site's "deploys" — src/worker.js counts
        successful Deploy beta runs (`?status=success`) as deployments, and a
        green run that deployed nothing would claim one.
        """
        condition, require_ci, deploy = beta_deploy_jobs()
        # the four event/result pairs the Issue names, plus the manual dispatch,
        # evaluated against the condition the workflow ships
        cases = [
            ("push CI success", "workflow_run", {"event": "push", "conclusion": "success"}, True),
            ("push CI failure", "workflow_run", {"event": "push", "conclusion": "failure"}, False),
            ("push CI cancelled", "workflow_run", {"event": "push", "conclusion": "cancelled"}, False),
            ("promotion PR CI success", "workflow_run", {"event": "pull_request", "conclusion": "success"}, False),
            ("manual dispatch", "workflow_dispatch", {}, True),
        ]
        for name, event_name, workflow_run, expected in cases:
            with self.subTest(name):
                self.assertEqual(
                    evaluates_for(condition, event_name, {"workflow_run": workflow_run}),
                    expected,
                    f"require-ci {name}",
                )
        # no step precedes the decision, so a skipped event runs no job at all
        self.assertIsNone(re.search(r"^      if:", require_ci, re.M))
        # the deploy runs only when require-ci ran; a skipped require-ci skips it
        self.assertIn("needs: require-ci", deploy)
        self.assertIn("if: needs.require-ci.result == 'success'", deploy)
        # the manual path still asks GitHub about the dispatched commit's CI
        self.assertIn("gh run list", require_ci)
        self.assertIn("--commit \"$TEST_SHA\"", require_ci)
        self.assertIn("--status success", require_ci)

    def test_beta_deploy_skips_a_promotion_pr_without_cancelling_a_running_deploy(
        self,
    ) -> None:
        """Issue #1301: a run that deploys nothing never joins the deploy group.

        Concurrency is declared on the deploy job, not on the workflow: a run
        whose deploy job is skipped (a promotion PR's CI completion) never
        starts that job, so it cannot cancel a beta deploy still running. A
        newer push still replaces an older deploy — the group keeps
        `cancel-in-progress`.
        """
        workflow = (ROOT / ".github" / "workflows" / "deploy-beta.yml").read_text(encoding="utf-8")
        self.assertIsNone(re.search(r"^concurrency:", workflow, re.M))
        deploy = beta_deploy_jobs()[2]
        self.assertIn("concurrency:", deploy)
        self.assertIn("group: deploy-beta", deploy)
        self.assertIn("cancel-in-progress: true", deploy)

    def test_production_deployment_workflow_gates_deploys_and_rolls_back(self) -> None:
        """Issue #68: production deploys of orbi.build run behind the
        `production` environment approval gate, smoke the real site against
        the deployed commit's own copy, and roll back automatically when any
        smoke fails. Issue #210: dispatched manually only — merging into main
        deploys nothing."""
        workflow = (ROOT / ".github" / "workflows" / "deploy-production.yml").read_text(encoding="utf-8")
        # Issue #210: production deploys run only on a manual workflow_dispatch;
        # the push-triggered twin of that dispatch run was always redundant and
        # parked on the approval gate billing while it waited
        self.assertNotIn("push:", workflow)
        self.assertIn("workflow_dispatch:", workflow)
        # the one-confirmation human gate: the workflow must declare the
        # environment whose required reviewers hold the deployment
        self.assertIn("environment: production", workflow)
        self.assertIn("group: deploy-production", workflow)
        self.assertIn("cancel-in-progress: true", workflow)
        self.assertIn("CLOUDFLARE_API_TOKEN", workflow)
        self.assertIn("vars.CLOUDFLARE_ACCOUNT_ID", workflow)
        # top-level environment = the production Worker serving orbi.build;
        # the beta environment must stay untouched by this workflow
        self.assertIn("command: deploy\n", workflow)
        self.assertNotIn("--env beta", workflow)
        # the pipeline order: full tests before the deploy, smoke after
        self.assertLess(workflow.index("npm ci"), workflow.index("npm test"))
        self.assertLess(workflow.index("npm test"), workflow.index("command: deploy\n"))
        self.assertLess(workflow.index("tests.test_landing"), workflow.index("command: deploy\n"))
        self.assertLess(workflow.index("command: deploy\n"), workflow.index("https://orbi.build/"))
        # 2026-09-10: the browser smoke was removed from this workflow. It
        # asserted design contracts (CTA placement, footer link sets, anchor
        # wording) that a deploy gate must not own: three times in one day it
        # rolled a correct production build back to a three-day-old version
        # because a CTA had moved between the hero and the nav. Those checks
        # belong to CI, where failing is free; a deploy smoke answers only
        # "is the deployment alive", which the HTTP smoke below covers.
        self.assertNotIn("playwright install", workflow)
        self.assertNotIn("npm run test:browser", workflow)
        # the smoke compares the deployment against the checked-out pages of
        # the deployed commit, and requests the handed-out Cloud URLs
        self.assertIn("public/index.html", workflow)
        self.assertIn("https://orbi.build/cloud/", workflow)
        self.assertIn("https://orbi.build/cloud\"", workflow)
        # rollback: the pre-deploy version is recorded before the deploy, and
        # a smoke failure in the step below triggers the rollback command
        self.assertIn("rollback", workflow)
        self.assertLess(workflow.index("deployments list"), workflow.index("command: deploy\n"))
        failure_at = workflow.index("if: failure()")
        self.assertGreater(failure_at, workflow.index("https://orbi.build/cloud"))
        self.assertIn("rollback", workflow[failure_at:])
        # The production deploy is two jobs: require-main gates deploy, and
        # deploy runs under the production environment approval. The
        # rollback stays.
        jobs = re.findall(r"^  (\S+):", workflow.split("\njobs:\n", 1)[1], re.M)
        self.assertEqual(jobs, ["require-main", "deploy"])
        self.assertIn("needs: require-main", workflow)
        # the first `environment: production` declaration belongs to the
        # deploy job — the approval still gates the deploy itself
        deploy_at = workflow.index("  deploy:")
        self.assertLess(deploy_at, workflow.index("environment: production"))

    def test_playwright_install_is_cached_and_not_run_by_npm_ci(self) -> None:
        """Issue #1212: npm ci installs packages only; the browser is fetched
        once per lockfile and cached. Which cache step or key spells that is
        configuration."""
        package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
        self.assertNotIn("postinstall", package.get("scripts", {}))

        for name in ("ci.yml", "deploy-beta.yml"):
            workflow = (ROOT / ".github" / "workflows" / name).read_text(encoding="utf-8")
            self.assertIn("cache", workflow)
            self.assertIn("ms-playwright", workflow)
            self.assertIn("npm ci", workflow)
            self.assertIn("npx playwright install chromium", workflow)
            # commands only: the file explains in comments why the apt step
            # was dropped
            commands = "\n".join(
                line for line in workflow.splitlines()
                if not line.lstrip().startswith("#")
            )
            self.assertNotIn("install-deps", commands)
            self.assertLess(workflow.index("ms-playwright"), workflow.index("npm ci"))
            self.assertLess(workflow.index("npm ci"), workflow.index("npx playwright install chromium"))

    def test_ci_workflow_runs_for_pull_requests_and_beta_pushes(self) -> None:
        """Issue #1212: the trigger and the check set, not the yaml text."""
        workflow = (ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
        # Issue #347: CI is the single full-test gate for both PRs and beta
        # pushes; deploy-beta waits for this workflow instead of rerunning it.
        self.assertIn("pull_request:", workflow)
        self.assertRegex(workflow, r"push:\n\s+branches:\n\s+- beta")
        self.assertEqual(workflow.count("npm test"), 1)
        # Issue #210: a newer CI run for the same branch cancels the older one.
        self.assertIn("cancel-in-progress: true", workflow)
        # Issue #103: PR CI must run the same contract tests the deploy
        # workflows run. This suite used to execute only at deploy time,
        # so a contract violation passed PR review green and broke the
        # beta deploy after the merge instead of failing the PR.
        self.assertIn("python3 -m unittest tests.test_landing", workflow)
        for suite in ("npm test", "npm run test:ui", "npm run test:browser"):
            self.assertIn(suite, workflow, suite)

    def test_every_workflow_job_has_a_timeout(self) -> None:
        """Issue #210: a job without timeout-minutes bills 360 minutes when it
        hangs; the longest observed job is ~3 minutes, so every job in every
        workflow carries an explicit 15-minute cap."""
        for name in ("ci.yml", "deploy-beta.yml", "deploy-production.yml"):
            workflow = (ROOT / ".github" / "workflows" / name).read_text(encoding="utf-8")
            jobs = workflow.split("\njobs:\n", 1)[1]
            starts = [(m.group(1), m.start()) for m in re.finditer(r"^  (\S+):\n", jobs, re.M)]
            self.assertTrue(starts, f"no jobs found in {name}")
            for i, (job, start) in enumerate(starts):
                end = starts[i + 1][1] if i + 1 < len(starts) else len(jobs)
                self.assertIn(
                    "timeout-minutes: 15",
                    jobs[start:end],
                    f"{name} job {job} has no timeout-minutes",
                )

    def test_beta_deployment_docs_name_secrets_and_environments(self) -> None:
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        for text in (
            "beta.orbi.build",
            "CLOUDFLARE_API_TOKEN",
            "CLOUDFLARE_ACCOUNT_ID",
            "Secret `CLOUDFLARE_API_TOKEN`",
            "Variable `CLOUDFLARE_ACCOUNT_ID`",
            "wrangler deploy --env beta",
            "orbi.build",
            "production",
        ):
            self.assertIn(text, readme)

    def test_wrangler_config_keeps_every_binding_at_top_level(self) -> None:
        """A table header claims every key after it, so a stray [section]
        above `assets` swallows the binding and env.ASSETS goes undefined —
        which takes the whole site down with a 1101."""
        import tomllib

        with open(ROOT / "wrangler.toml", "rb") as handle:
            config = tomllib.load(handle)

        self.assertEqual(config["assets"]["binding"], "ASSETS")
        self.assertEqual(config["assets"]["directory"], "./public/")
        self.assertEqual(
            {database["binding"] for database in config["d1_databases"]},
            {"orbi_applications", "CONTROL_PLANE_DB", "VISITOR_EVENTS_DB"},
        )
        self.assertEqual(len(config["routes"]), 3)
        # observability must hold only its own keys
        self.assertEqual(
            set(config["observability"]), {"enabled", "head_sampling_rate"}
        )
        self.assertTrue(config["observability"]["enabled"])


COMPARE_EN_PATH = ROOT / "public" / "compare" / "openclaw" / "index.html"
COMPARE_ZH_PATH = ROOT / "public" / "zh" / "compare" / "openclaw" / "index.html"
CLOUD_EN_PATH = ROOT / "public" / "cloud" / "index.html"
CLOUD_ZH_PATH = ROOT / "public" / "zh" / "cloud" / "index.html"


class CloudLandingPageTests(unittest.TestCase):
    """Issue #79: /cloud/ and /zh/cloud/ — the indexable explainer page for
    anyone not ready to hit an OAuth consent screen directly.

    Three segments: what Cloud is, the Founding coupon price, and the three
    steps after the click. Its buttons reach the /cloud/login handoff, whose
    behavior (302 to CLOUD_LOGIN_URL when configured, fail-closed 503 with
    every Cloud CTA rewritten to https://docs.orbi.build otherwise) is locked
    where it runs, in tests/worker.test.js — not by page-target assertions
    (Issue #103)."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.en_html, cls.en = parse(CLOUD_EN_PATH)
        cls.zh_html, cls.zh = parse(CLOUD_ZH_PATH)

    # Issue #1212: the canonical / hreflang / single-h1 assertions this class
    # used to repeat are checked once for every page in tests/pages.test.js.

    def test_share_cards_and_jsonld_name_webpage_and_aggregate_offer(self) -> None:
        for html in (self.en_html, self.zh_html):
            for meta in (
                'property="og:title"',
                'property="og:image"',
                'name="twitter:card"',
                'name="twitter:site" content="@xqliu"',
            ):
                self.assertIn(meta, html, meta)
            scripts = re.findall(
                r'<script type="application/ld\+json">(.*?)</script>', html, re.DOTALL
            )
            self.assertTrue(scripts, "no JSON-LD on the page")
            types = []
            for script in scripts:
                data = json.loads(script)
                nodes = data.get("@graph", [data])
                types += [node.get("@type") for node in nodes]
            self.assertIn("WebPage", types, types)
            self.assertIn("AggregateOffer", types, types)

    def test_body_states_all_plans_and_the_founding_offer(self) -> None:
        """Issue #441: the rendered Cloud pages carry all approved prices,
        allowances, and founding terms from pricing.json.

        Issue #1212: the values are read from pricing.json, not restated here,
        and the sentences that carry them are copy.

        Issue #1237: the card leads with the founding price of the default
        (monthly) interval and strikes the list price beside it; the annual
        amounts stay stated on the same card, so the page text still carries
        every approved price.
        """
        for page in (self.en, self.zh):
            for value in (
                PRICING["soloMonthlyUsd"],
                PRICING["soloAnnualUsd"],
                PRICING["cloudMonthlyUsd"],
                PRICING["proAnnualUsd"],
                # Issue #1237: the price the visitor pays, written first.
                paid_amount(PRICING["soloMonthlyUsd"]),
                paid_amount(PRICING["cloudMonthlyUsd"]),
            ):
                self.assertIn("US$" + str(value), page.text)
            self.assertIn(str(PRICING["soloIncludedTokensLabel"]), page.text)
            self.assertIn(str(PRICING["includedTokensLabel"]), page.text)
            for value in (
                PRICING["foundingPartnerRemaining"],
                PRICING["foundingPartnerLimit"],
            ):
                self.assertIn(str(value), page.text)
            # Issue #1298: the promo code is no longer a value the page prints
            # — the checkout link applies it — so it is asserted where it now
            # lives (the hrefs), in
            # test_checkout_links_carry_the_founding_promo_while_places_remain.
            self.assertNotIn(PRICING["foundingPromoCode"], page.text)

    def test_checkout_links_carry_the_founding_promo_while_places_remain(self) -> None:
        """Issue #1281: Cloud hands the promo code to Stripe only when the link
        carries it, so the card's founding price is the price the visitor pays.

        The two subscriptions and the four pay-once links are the only
        /api/checkout links the pricing section ships.
        """
        if PRICING["foundingPartnerRemaining"] <= 0:
            self.skipTest("no founding places left: the links carry no promo")
        promo = f"promo={PRICING['foundingPromoCode']}"
        for page, relative in ((self.en, "/cloud/"), (self.zh, "/zh/cloud/")):
            checkout = [href for _, href in page.hrefs if href.startswith("/api/checkout")]
            self.assertEqual(len(checkout), 6, checkout)
            for href in checkout:
                self.assertIn(promo, href, f"{relative}: {href}")

    def test_cloud_points_measured_cost_at_the_cost_page(self) -> None:
        """Issue #744: measured delivery ranges live in the paid cards.

        Issue #1212: the ranges come from pricing.json and the door to the
        measurement is a link; the words around them are copy.
        """
        for page, cost_href in ((self.en, "/cost/"), (self.zh, "/zh/cost/")):
            for range_value in (
                PRICING["measuredSoloRepositoryDeliveryRange"],
                PRICING["measuredSmallRepositoryDeliveryRange"],
            ):
                self.assertIn(str(range_value), page.text, range_value)
            hrefs = [h for _, h in page.hrefs]
            self.assertIn(cost_href, hrefs, cost_href)

    def test_offer_jsonld_prices_solo_and_pro_and_states_founding_terms(self) -> None:
        """Issue #1212: the JSON-LD amounts and terms come from pricing.json.

        Issue #1237: the offers publish the price the visitor pays, so the
        structured data cannot contradict the card beside it.
        """
        solo = paid_amount(PRICING["soloMonthlyUsd"])
        pro = paid_amount(PRICING["cloudMonthlyUsd"])
        for html in (self.en_html, self.zh_html):
            scripts = re.findall(
                r'<script type="application/ld\+json">(.*?)</script>', html, re.DOTALL
            )
            offers = []
            for script in scripts:
                data = json.loads(script)
                offers += [node for node in data.get("@graph", [data]) if node.get("@type") == "AggregateOffer"]
            self.assertEqual(len(offers), 1, offers)
            self.assertEqual(offers[0]["lowPrice"], solo, offers[0])
            self.assertEqual(offers[0]["highPrice"], pro, offers[0])
            self.assertEqual([offer["price"] for offer in offers[0]["offers"]], [solo, pro])
            self.assertIn(str(PRICING["foundingPartnerLimit"]), offers[0]["description"], offers[0])

    # Issue #540: the four-steps test was removed — it pinned the step
    # labels and their order via verbatim strings. The login handoff links
    # stay guarded in tests/worker.test.js and pages.test.js.

    def test_pages_interlink_with_homepage_and_counterpart(self) -> None:
        self.assertIn("/zh/cloud/", [href for _, href in self.en.hrefs])
        self.assertIn("/cloud/", [href for _, href in self.zh.hrefs])
        for page, home in ((self.en, "/"), (self.zh, "/zh/")):
            self.assertIn(home, [href for _, href in page.hrefs])

    def test_sitemap_lists_both_cloud_pages(self) -> None:
        sitemap = (ROOT / "public" / "sitemap.xml").read_text(encoding="utf-8")
        for loc in ("https://orbi.build/cloud/", "https://orbi.build/zh/cloud/"):
            self.assertIn(f"<loc>{loc}</loc>", sitemap, loc)

    def test_font_loading_follows_the_language(self) -> None:
        """Issue #585: both languages load the same self-hosted font
        stylesheet; the Google domains and Noto Sans SC are gone."""
        assert_self_hosted_fonts(self, self.en_html, self.zh_html)
COMPARE_INDEX_EN_PATH = ROOT / "public" / "compare" / "index.html"
COMPARE_INDEX_ZH_PATH = ROOT / "public" / "zh" / "compare" / "index.html"


class OpenClawComparisonTests(unittest.TestCase):
    """The OpenClaw deep dive (Issue #10): every claim sourced, both languages,
    interlinked with the comparison overview. Issue #1212 keeps the sources,
    the verification dates and the interlinks here; the prose is copy."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.en_html, cls.en = parse(COMPARE_EN_PATH)
        cls.zh_html, cls.zh = parse(COMPARE_ZH_PATH)

    # Issue #1212: canonical / hreflang / single-h1 are asserted once for every
    # page in tests/pages.test.js, not again per comparison class.
    # Issue #540: the SEO keyword/length test on the titles was removed.

    def test_share_cards_are_complete(self) -> None:
        for html in (self.en_html, self.zh_html):
            for meta in (
                'property="og:title"',
                'property="og:image"',
                'name="twitter:card"',
                'name="twitter:site" content="@xqliu"',
            ):
                self.assertIn(meta, html, meta)

    def test_every_page_states_the_verification_date(self) -> None:
        self.assertIn("2026-09-07", self.en.text)
        self.assertIn("2026-09-07", self.zh.text)

    def test_the_named_sources_are_cited(self) -> None:
        for page in (self.en, self.zh):
            hrefs = [href for _, href in page.hrefs]
            self.assertIn("https://openclaw.ai", hrefs)
            # cited by name and date; the April post itself is no longer
            # retrievable, so the page must not link a guessed post URL
            self.assertIn("https://x.com/bcherny", hrefs)
            self.assertIn("2026-04-11", page.text)

    # Issue #1212 removed the pinned competitor facts (launch date, instance
    # counts, price points, the quoted article title) and the pinned
    # "choose X if" headings: they are the comparison's content, not its
    # contract, and every copy edit had to re-break them.

    def test_interlinks_with_the_overview_page(self) -> None:
        # A link to a 404 is not an interlink: the target page must exist,
        # and it must link back to the deep dive.
        for page, overview in ((self.en, "/compare/"), (self.zh, "/zh/compare/")):
            hrefs = [href for _, href in page.hrefs]
            self.assertIn(overview, hrefs)
            target = ROOT / "public" / overview.lstrip("/")
            self.assertTrue((target / "index.html").is_file(), target)

        for index_path, dive in (
            (COMPARE_INDEX_EN_PATH, "/compare/openclaw/"),
            (COMPARE_INDEX_ZH_PATH, "/zh/compare/openclaw/"),
        ):
            _, index = parse(index_path)
            self.assertIn(dive, [href for _, href in index.hrefs])

    def test_language_switch_crosses_to_the_counterpart(self) -> None:
        self.assertIn("/zh/compare/openclaw/", [href for _, href in self.en.hrefs])
        self.assertIn("/compare/openclaw/", [href for _, href in self.zh.hrefs])

    def test_headings_keep_word_boundaries_and_no_terminal_periods(self) -> None:
        for path in (COMPARE_EN_PATH, COMPARE_ZH_PATH, DEVIN_EN_PATH, DEVIN_ZH_PATH, ORCA_EN_PATH, ORCA_ZH_PATH, EVIDENCE_EN_PATH, EVIDENCE_ZH_PATH):
            html, page = parse(path)
            for crawler, rendered in zip(page.headings, page.headings_rendered):
                self.assertEqual(" ".join(crawler.split()), rendered, crawler)
            headings = re.findall(r"<h[12][^>]*>(.*?)</h[12]>", html, re.DOTALL)
            plain = [re.sub(r"<[^>]+>", "", heading).strip() for heading in headings]
            self.assertTrue(plain)
            for heading in plain:
                self.assertRegex(heading, r"[^.。]$", heading)

    def test_font_loading_follows_the_language(self) -> None:
        """Issue #585: both languages load the same self-hosted font
        stylesheet; the Google domains and Noto Sans SC are gone."""
        assert_self_hosted_fonts(self, self.en_html, self.zh_html)

    def test_sitemap_and_llms_txt_list_the_new_pages(self) -> None:
        sitemap = (ROOT / "public" / "sitemap.xml").read_text(encoding="utf-8")
        for loc in (
            "https://orbi.build/compare/",
            "https://orbi.build/zh/compare/",
            "https://orbi.build/compare/openclaw/",
            "https://orbi.build/zh/compare/openclaw/",
            "https://orbi.build/compare/hermes-agent/",
            "https://orbi.build/zh/compare/hermes-agent/",
        ):
            self.assertIn(f"<loc>{loc}</loc>", sitemap, loc)
        llms = (ROOT / "public" / "llms.txt").read_text(encoding="utf-8")
        self.assertIn("https://orbi.build/compare/openclaw/", llms)
        self.assertIn("https://orbi.build/zh/compare/openclaw/", llms)
        self.assertIn("https://orbi.build/compare/hermes-agent/", llms)
        self.assertIn("https://orbi.build/zh/compare/hermes-agent/", llms)


DEVIN_EN_PATH = ROOT / "public" / "compare" / "devin" / "index.html"
DEVIN_ZH_PATH = ROOT / "public" / "zh" / "compare" / "devin" / "index.html"
MANAGED_EN_PATH = ROOT / "public" / "compare" / "managed-agents" / "index.html"
MANAGED_ZH_PATH = ROOT / "public" / "zh" / "compare" / "managed-agents" / "index.html"
HERMES_EN_PATH = ROOT / "public" / "compare" / "hermes-agent" / "index.html"
HERMES_ZH_PATH = ROOT / "public" / "zh" / "compare" / "hermes-agent" / "index.html"
ORCA_EN_PATH = ROOT / "public" / "compare" / "orca" / "index.html"
ORCA_ZH_PATH = ROOT / "public" / "zh" / "compare" / "orca" / "index.html"


class HermesComparisonTests(unittest.TestCase):
    def test_bilingual_pages_are_sourced_and_dated(self) -> None:
        """Issue #1212: the claims live on the page as copy; the sources and
        their verification dates are the contract."""
        for path, date in (
            (HERMES_EN_PATH, "verified 2026-09-24"),
            (HERMES_ZH_PATH, "核实于 2026-09-24"),
        ):
            html, page = parse(path)
            self.assertIn(date, page.text)
            for source in (
                "https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/skills/bundled/software-development/software-development-github.md",
                "https://hermes-agent.nousresearch.com/docs/user-guide/features/skills",
            ):
                self.assertIn(source, html, source)

    # Issue #1212 removed the pinned "not an unattended queue"/"always-on"
    # sentences and the OpenClaw wording check: they were copy, not contract.

    def test_hermes_page_covers_openclaw_relationship(self) -> None:
        for path in (HERMES_EN_PATH, HERMES_ZH_PATH):
            html, _ = parse(path)
            self.assertIn("openclaw.ai", html)


class DevinComparisonTests(unittest.TestCase):
    """The Devin deep dive (Issue #9): every claim sourced, both languages,
    interlinked with the comparison overview. Issue #1212 keeps the sources,
    the verification dates and the interlinks here; the prose is copy."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.en_html, cls.en = parse(DEVIN_EN_PATH)
        cls.zh_html, cls.zh = parse(DEVIN_ZH_PATH)

    # Issue #1212: canonical / hreflang / single-h1 are asserted once for every
    # page in tests/pages.test.js.
    # Issue #540: the SEO keyword/length test on the titles was removed.

    def test_share_cards_are_complete(self) -> None:
        for html in (self.en_html, self.zh_html):
            for meta in (
                'property="og:title"',
                'property="og:image"',
                'name="twitter:card"',
                'name="twitter:site" content="@xqliu"',
            ):
                self.assertIn(meta, html, meta)

    def test_every_page_states_the_verification_date(self) -> None:
        self.assertIn("2026-09-07", self.en.text)
        self.assertIn("2026-09-07", self.zh.text)

    def test_the_named_sources_are_cited(self) -> None:
        for page in (self.en, self.zh):
            hrefs = [href for _, href in page.hrefs]
            # the competitor's own materials, linked — including the two
            # billing pages the pricing facts come from
            self.assertIn("https://cognition.com", hrefs)
            self.assertIn("https://docs.devin.ai", hrefs)
            self.assertIn("https://docs.devin.ai/admin/billing/self-serve", hrefs)
            self.assertIn("https://docs.devin.ai/admin/billing/usage", hrefs)
            self.assertIn("https://devin.ai/pricing", hrefs)
        # Issue #511 rechecked devin.ai's pricing page on 2026-09-24;
        # the page must record that dated fetch rather than retain the old access-wall caveat.
        self.assertIn("fetched 2026-09-24", self.en.text)
        self.assertIn("抓取于 2026-09-24", self.zh.text)

    # Issue #540: the deciding-dimensions test was removed — it pinned the
    # maintainer's own table row labels verbatim.
    # Issue #1212 removed the pinned competitor facts (plans, ACU, migrated
    # legacy plan), the two quoted sentences and the "choose X if"/"serious
    # managed product" copy checks.

    def test_interlinks_with_the_overview_page(self) -> None:
        # A link to a 404 is not an interlink: the target page must exist,
        # and it must link back to the deep dive.
        for page, overview in ((self.en, "/compare/"), (self.zh, "/zh/compare/")):
            hrefs = [href for _, href in page.hrefs]
            self.assertIn(overview, hrefs)
            target = ROOT / "public" / overview.lstrip("/")
            self.assertTrue((target / "index.html").is_file(), target)

        for index_path, dive in (
            (COMPARE_INDEX_EN_PATH, "/compare/devin/"),
            (COMPARE_INDEX_ZH_PATH, "/zh/compare/devin/"),
        ):
            _, index = parse(index_path)
            self.assertIn(dive, [href for _, href in index.hrefs])

    def test_language_switch_crosses_to_the_counterpart(self) -> None:
        self.assertIn("/zh/compare/devin/", [href for _, href in self.en.hrefs])
        self.assertIn("/compare/devin/", [href for _, href in self.zh.hrefs])

    def test_font_loading_follows_the_language(self) -> None:
        """Issue #585: both languages load the same self-hosted font
        stylesheet; the Google domains and Noto Sans SC are gone."""
        assert_self_hosted_fonts(self, self.en_html, self.zh_html)

    def test_sitemap_and_llms_txt_list_the_new_pages(self) -> None:
        sitemap = (ROOT / "public" / "sitemap.xml").read_text(encoding="utf-8")
        for loc in (
            "https://orbi.build/compare/devin/",
            "https://orbi.build/zh/compare/devin/",
        ):
            self.assertIn(f"<loc>{loc}</loc>", sitemap, loc)
        llms = (ROOT / "public" / "llms.txt").read_text(encoding="utf-8")
        self.assertIn("https://orbi.build/compare/devin/", llms)
        self.assertIn("https://orbi.build/zh/compare/devin/", llms)


class OrcaComparisonTests(unittest.TestCase):
    """The Orca deep dive (Issue #117): the first external positioning test
    (“我今天安装了 Orca，好像和你的项目差不多”) answered in Orca's own
    category language, with its sources and measurement date cited.

    Issue #1212: the positioning sentences and the competitor's quoted
    self-descriptions are copy; what this class still holds the page to is the
    sources, the measurement date, the licence names and the interlinks."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.en_html, cls.en = parse(ORCA_EN_PATH)
        cls.zh_html, cls.zh = parse(ORCA_ZH_PATH)

    # Issue #1212: canonical / hreflang / single-h1 are asserted once for every
    # page in tests/pages.test.js.
    # Issue #540: the SEO keyword/length test on the titles was removed.

    def test_share_cards_are_complete(self) -> None:
        for html in (self.en_html, self.zh_html):
            for meta in (
                'property="og:title"',
                'property="og:image"',
                'name="twitter:card"',
                'name="twitter:site" content="@xqliu"',
            ):
                self.assertIn(meta, html, meta)

    def test_every_page_states_the_verification_date(self) -> None:
        self.assertIn("2026-09-12", self.en.text)
        self.assertIn("2026-09-12", self.zh.text)

    def test_the_named_sources_are_cited(self) -> None:
        for html, page in ((self.en_html, self.en), (self.zh_html, self.zh)):
            hrefs = [href for _, href in page.hrefs]
            self.assertIn("https://github.com/stablyai/orca", hrefs)
            self.assertIn("https://github.com/stablyai/orca/blob/main/README.md", hrefs)
            self.assertIn("https://api.github.com/repos/stablyai/orca", hrefs)
            self.assertIn("https://www.onorca.dev", hrefs)

    # Issue #540: the Orca-language positioning test was removed — it pinned
    # the maintainer's own positioning sentences verbatim.
    # Issue #1212 removed the verbatim competitor self-descriptions, the
    # "Not verified" cell count, the measured GitHub counts and the pinned
    # licence/positioning sentences: the sources below are the contract.

    def test_the_licence_names_are_stated(self) -> None:
        for page in (self.en, self.zh):
            self.assertIn("MIT", page.text)
            self.assertIn("AGPL-3.0", page.text)
            self.assertIn("Sustainable Use", page.text)

    def test_every_claim_carries_its_measurement_date(self) -> None:
        for page, measured in (
            (self.en, "measured 2026-09-12"),
            (self.zh, "实测于 2026-09-12"),
        ):
            self.assertIn(measured, page.text, measured)

    def test_interlinks_with_the_overview_page(self) -> None:
        for page, overview in ((self.en, "/compare/"), (self.zh, "/zh/compare/")):
            hrefs = [href for _, href in page.hrefs]
            self.assertIn(overview, hrefs)
            target = ROOT / "public" / overview.lstrip("/")
            self.assertTrue((target / "index.html").is_file(), target)

        for index_path, dive in (
            (COMPARE_INDEX_EN_PATH, "/compare/orca/"),
            (COMPARE_INDEX_ZH_PATH, "/zh/compare/orca/"),
        ):
            _, index = parse(index_path)
            self.assertIn(dive, [href for _, href in index.hrefs])

    def test_language_switch_crosses_to_the_counterpart(self) -> None:
        self.assertIn("/zh/compare/orca/", [href for _, href in self.en.hrefs])
        self.assertIn("/compare/orca/", [href for _, href in self.zh.hrefs])

    def test_font_loading_follows_the_language(self) -> None:
        """Issue #585: both languages load the same self-hosted font
        stylesheet; the Google domains and Noto Sans SC are gone."""
        assert_self_hosted_fonts(self, self.en_html, self.zh_html)

    def test_sitemap_and_llms_txt_list_the_new_pages(self) -> None:
        sitemap = (ROOT / "public" / "sitemap.xml").read_text(encoding="utf-8")
        for loc in (
            "https://orbi.build/compare/orca/",
            "https://orbi.build/zh/compare/orca/",
        ):
            self.assertIn(f"<loc>{loc}</loc>", sitemap, loc)
        llms = (ROOT / "public" / "llms.txt").read_text(encoding="utf-8")
        self.assertIn("https://orbi.build/compare/orca/", llms)
        self.assertIn("https://orbi.build/zh/compare/orca/", llms)


class CompareIndexTests(unittest.TestCase):
    """The /compare/ section index links every published deep dive."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.en_html, cls.en = parse(COMPARE_INDEX_EN_PATH)
        cls.zh_html, cls.zh = parse(COMPARE_INDEX_ZH_PATH)

    # Issue #1212: canonical / hreflang are asserted once for every page in
    # tests/pages.test.js, and the competitor-roster name list is copy.

    def test_hero_leads_with_the_most_similar_competitor(self) -> None:
        """Issue #56: the hero primary deep dive is the closest peer, OpenHands;
        OpenClaw stays reachable as the hero secondary, Hermes from the page."""
        for html, page, primary, secondary, hermes in (
            (self.en_html, self.en, "/compare/openhands/", "/compare/openclaw/", "/compare/hermes-agent/"),
            (self.zh_html, self.zh, "/zh/compare/openhands/", "/zh/compare/openclaw/", "/zh/compare/hermes-agent/"),
        ):
            hero = re.search(r'<section class="compare-hero.*?</section>', html, re.DOTALL)
            self.assertIsNotNone(hero, "compare hero section not found")
            hero_html = hero.group(0)
            self.assertIn(f'class="button button-signal" href="{primary}"', hero_html)
            self.assertIn(f'class="button button-ghost" href="{secondary}"', hero_html)
            self.assertIn(hermes, [href for _, href in page.hrefs])

    def test_every_deep_dive_links_its_page(self) -> None:
        """Twelve deep dives, each a link."""
        for html, href_pattern in (
            (self.en_html, r"^/compare/[a-z-]+/$"),
            (self.zh_html, r"^/zh/compare/[a-z-]+/$"),
        ):
            dive_list = re.search(r'<ul class="dive-list">(.*?)</ul>', html, re.DOTALL)
            self.assertIsNotNone(dive_list, "deep-dive list not found")
            entries = re.findall(r'<li(?: class="[^"]+")?>(.*?)</li>', dive_list.group(1), re.DOTALL)
            self.assertEqual(len(entries), 12, entries)
            for entry in entries:
                link = re.search(r'<a(?: class="[^"]+")? href="([^"]+)">', entry)
                self.assertIsNotNone(link, entry)
                href = link.group(1)
                self.assertRegex(href, href_pattern, entry)

    # Issue #540: the closing-heading test was removed — it pinned the
    # maintainer's own H2 wording verbatim.


class ManagedAgentsComparisonTests(unittest.TestCase):
    def test_bilingual_pages_are_sourced_and_dated(self) -> None:
        """Issue #1212: canonical/hreflang live in tests/pages.test.js; the
        competitor's own documentation link and the fetch date are the
        contract, the terms around them are copy."""
        for path, date in (
            (MANAGED_EN_PATH, "verified 2026-09-07"),
            (MANAGED_ZH_PATH, "核实于 2026-09-07"),
        ):
            html, page = parse(path)
            self.assertIn(date, page.text)
            self.assertIn("https://www.anthropic.com/engineering/managed-agents", html)

    def test_overviews_link_the_managed_agents_dive(self) -> None:
        for path, href in ((COMPARE_INDEX_EN_PATH, "/compare/managed-agents/"), (COMPARE_INDEX_ZH_PATH, "/zh/compare/managed-agents/")):
            html, page = parse(path)
            self.assertIn(href, [link for _, link in page.hrefs])

    # Issue #540: the matrix-section terms test was removed — it pinned the
    # section titles verbatim. The table-presence check survives:
    def test_overviews_ship_the_matrix_tables(self) -> None:
        for path in (COMPARE_INDEX_EN_PATH, COMPARE_INDEX_ZH_PATH):
            html, page = parse(path)
            tables = [tag for tag, _ in page.elements if tag == "table"]
            self.assertGreaterEqual(len(tables), 2)
            if path == COMPARE_INDEX_EN_PATH:
                for href in ("/compare/managed-agents/", "/compare/github-copilot-coding-agent/", "/compare/devin/"):
                    self.assertIn(href, [link for _, link in page.hrefs])


OPENHANDS_EN_PATH = ROOT / "public" / "compare" / "openhands" / "index.html"
OPENHANDS_ZH_PATH = ROOT / "public" / "zh" / "compare" / "openhands" / "index.html"


class OpenHandsComparisonTests(unittest.TestCase):
    """Issue #12: bilingual, sourced OpenHands comparison."""

    def test_pages_are_dated(self) -> None:
        """Issue #1212: canonical/hreflang live in tests/pages.test.js."""
        for path, date in (
            (OPENHANDS_EN_PATH, "verified 2026-09-07"),
            (OPENHANDS_ZH_PATH, "核实于 2026-09-07"),
        ):
            _, page = parse(path)
            self.assertIn(date, page.text)

    def test_openhands_contract_is_sourced(self) -> None:
        for path in (OPENHANDS_EN_PATH, OPENHANDS_ZH_PATH):
            html, _ = parse(path)
            for source in (
                "https://github.com/All-Hands-AI/OpenHands",
                "https://github.com/OpenHands/software-agent-sdk",
                "https://github.com/OpenHands/automation",
            ):
                self.assertIn(source, html, source)

    def test_overviews_and_indexes_publish_the_pages(self) -> None:
        for index_path, href in (
            (COMPARE_INDEX_EN_PATH, "/compare/openhands/"),
            (COMPARE_INDEX_ZH_PATH, "/zh/compare/openhands/"),
        ):
            _, page = parse(index_path)
            self.assertIn(href, [link for _, link in page.hrefs])
        sitemap = (ROOT / "public" / "sitemap.xml").read_text(encoding="utf-8")
        llms = (ROOT / "public" / "llms.txt").read_text(encoding="utf-8")
        for url in ("https://orbi.build/compare/openhands/", "https://orbi.build/zh/compare/openhands/"):
            self.assertIn(url, sitemap)
            self.assertIn(url, llms)


def compare_tables(html: str) -> list[tuple[str, list[str]]]:
    """(class attribute, header texts) for every shipped .compare-table."""
    tables = []
    for match in re.finditer(r'<table class="([^"]*)">(.*?)</table>', html, re.DOTALL):
        head = re.search(r"<thead>(.*?)</thead>", match.group(2), re.DOTALL)
        headers = []
        if head:
            headers = [
                unescape(re.sub(r"<[^>]+>", "", cell)).strip()
                for cell in re.findall(r"<th[^>]*>(.*?)</th>", head.group(1), re.DOTALL)
            ]
        tables.append((match.group(1), headers))
    return tables


class CompareTableOrbiColumnTests(unittest.TestCase):
    """Issue #53: every .compare-table marks its Orbi column for the CSS.

    The stylesheet tints column 2 by default; risk tables carry the Orbi
    trade-off in column 3 and mark .compare-table-orbi-last; the hermes
    sources table has no Orbi column and marks .compare-table-no-orbi.
    Assertions read the shipped markup so a table rework that moves or drops
    the Orbi column fails here instead of silently losing the highlight.
    """

    ORBI_LAST_PAGES = (
        COMPARE_INDEX_EN_PATH,
        COMPARE_INDEX_ZH_PATH,
        ROOT / "public" / "compare" / "codex" / "index.html",
        ROOT / "public" / "zh" / "compare" / "codex" / "index.html",
    )
    NO_ORBI_PAGES = (HERMES_EN_PATH, HERMES_ZH_PATH)
    ALL_PAGES = sorted(
        {
            COMPARE_INDEX_EN_PATH,
            COMPARE_INDEX_ZH_PATH,
            *ROOT.glob("public/compare/*/index.html"),
            *ROOT.glob("public/zh/compare/*/index.html"),
        }
    )

    def test_stylesheet_marks_the_orbi_column(self) -> None:
        css = (ROOT / "public" / "styles.css").read_text(encoding="utf-8")
        self.assertIn(
            ".compare-table:not(.compare-table-no-orbi):not(.compare-table-orbi-last) thead th:nth-child(2)",
            css,
        )
        self.assertIn(
            ".compare-table:not(.compare-table-no-orbi):not(.compare-table-orbi-last) tbody td:nth-child(2)",
            css,
        )
        self.assertIn(".compare-table-orbi-last thead th:nth-child(3)", css)
        self.assertIn(".compare-table-orbi-last tbody td:nth-child(3)", css)
        self.assertIn("background: rgba(92, 214, 181, 0.13);", css)
        self.assertIn("box-shadow: inset 2px 0 0 var(--run), inset -2px 0 0 var(--run);", css)

    def test_every_compare_table_marks_its_orbi_column(self) -> None:
        for path in self.ALL_PAGES:
            with self.subTest(page=str(path)):
                html = path.read_text(encoding="utf-8")
                tables = compare_tables(html)
                self.assertTrue(tables, f"{path} ships no compare-table")
                for classes, headers in tables:
                    names = classes.split()
                    self.assertEqual(names[0], "compare-table", (path, names))
                    if "compare-table-orbi-last" in names:
                        self.assertGreaterEqual(len(headers), 3, (path, headers))
                        self.assertIn("Orbi", headers[2], (path, headers))
                    elif "compare-table-no-orbi" in names:
                        self.assertTrue(headers, path)
                    else:
                        self.assertGreaterEqual(len(headers), 2, (path, headers))
                        self.assertEqual(headers[1], "Orbi", (path, headers))

    def test_the_risk_tables_carry_the_orbi_last_mark(self) -> None:
        for path in self.ORBI_LAST_PAGES:
            with self.subTest(page=str(path)):
                html = path.read_text(encoding="utf-8")
                marked = [
                    classes
                    for classes, _ in compare_tables(html)
                    if "compare-table-orbi-last" in classes.split()
                ]
                self.assertEqual(len(marked), 1, path)

    def test_the_hermes_sources_table_opts_out(self) -> None:
        for path in self.NO_ORBI_PAGES:
            with self.subTest(page=str(path)):
                html = path.read_text(encoding="utf-8")
                marked = [
                    classes
                    for classes, _ in compare_tables(html)
                    if "compare-table-no-orbi" in classes.split()
                ]
                self.assertEqual(len(marked), 1, path)


EVIDENCE_EN_PATH = ROOT / "public" / "evidence" / "index.html"
EVIDENCE_ZH_PATH = ROOT / "public" / "zh" / "evidence" / "index.html"


class BootstrapEvidenceTests(unittest.TestCase):
    """Issue #177: /evidence/ is a visitor page pointing at public GitHub records.

    The visitor must be able to click at least three public GitHub records.
    orbi-cloud stays unlinked. Ticket-voice copy stays out. Copy must not
    invent a licence name.
    """

    PUBLIC_RECORDS = (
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
    )
    PRIVATE_REPOS = (
        "https://github.com/orbi-build/orbi-cloud",
    )

    @classmethod
    def setUpClass(cls) -> None:
        cls.en_html, cls.en = parse(EVIDENCE_EN_PATH)
        cls.zh_html, cls.zh = parse(EVIDENCE_ZH_PATH)

    # Issue #1212: canonical / hreflang are asserted once for every page in
    # tests/pages.test.js.

    def test_homes_link_to_the_evidence_page_outside_the_hero(self) -> None:
        _, home_en = parse(EN_PATH)
        _, home_zh = parse(ZH_PATH)
        self.assertIn("/evidence/", [href for _, href in home_en.hrefs])
        self.assertIn("/zh/evidence/", [href for _, href in home_zh.hrefs])
        for page in (home_en, home_zh):
            self.assertNotIn(
                "proof",
                [
                    attrs.get("data-cta")
                    for tag, attrs in page.elements
                    if tag == "a" and "data-cta" in attrs
                ],
            )

    def test_at_least_three_public_github_records_are_clickable(self) -> None:
        for page in (self.en, self.zh):
            hrefs = [href for _, href in page.hrefs]
            for record in self.PUBLIC_RECORDS:
                self.assertIn(record, hrefs, record)
            marked = [
                attrs.get("href")
                for tag, attrs in page.elements
                if tag == "a" and attrs.get("data-evidence")
            ]
            self.assertGreaterEqual(len(set(marked)), 3, marked)
            kinds = {
                attrs.get("data-evidence")
                for tag, attrs in page.elements
                if tag == "a" and attrs.get("data-evidence")
            }
            self.assertTrue({"issue", "pr", "release"}.issubset(kinds), kinds)

    def test_private_repos_are_not_linked(self) -> None:
        for page, html in ((self.en, self.en_html), (self.zh, self.zh_html)):
            hrefs = [href for _, href in page.hrefs]
            for private in self.PRIVATE_REPOS:
                self.assertNotIn(private, hrefs, private)
            self.assertNotIn("Apache", html)
            self.assertNotIn("Apache 2.0", html)

    def test_each_sample_carries_its_author_and_review_terms(self) -> None:
        """Issue #1212 / #1217: the invitation sentence is copy, and the
        `review_rounds` field name is internal vocabulary that a visitor page
        may not carry. What every sample still has to show is the author handle
        and a note pointing at the review record on the timeline."""
        for html, review_word in ((self.en_html, "review"), (self.zh_html, "评审")):
            self.assertGreaterEqual(html.count("xqliu"), 3)
            samples = html.split('class="orbi-event-list-li"')[1:]
            self.assertGreaterEqual(len(samples), 3, "fewer than three samples")
            for sample in samples:
                body = sample.split("</li>")[0]
                self.assertIn("xqliu", body)
                self.assertIn(review_word, body)

    def test_licence_wording_is_not_invented(self) -> None:
        for html in (self.en_html, self.zh_html):
            # Issue #270: the shared footer carries the opensourcealternatives.to
            # backlink on every content page, including this one. The anchor text
            # is a third-party site name, not a licence claim about Orbi — strip
            # it before the bans below.
            body = html.replace(
                '<a href="https://www.opensourcealternatives.to/" rel="noopener">'
                "Open Source Alternatives</a>",
                "",
            )
            self.assertNotIn("Apache", body)

    def test_font_loading_follows_the_language(self) -> None:
        """Issue #585: both languages load the same self-hosted font
        stylesheet; the Google domains and Noto Sans SC are gone."""
        assert_self_hosted_fonts(self, self.en_html, self.zh_html)

    def test_sitemap_and_llms_txt_list_the_new_pages(self) -> None:
        sitemap = (ROOT / "public" / "sitemap.xml").read_text(encoding="utf-8")
        llms = (ROOT / "public" / "llms.txt").read_text(encoding="utf-8")
        for loc in (
            "https://orbi.build/evidence/",
            "https://orbi.build/zh/evidence/",
        ):
            self.assertIn(f"<loc>{loc}</loc>", sitemap, loc)
            self.assertIn(loc, llms)

    def test_language_switch_crosses_to_the_counterpart(self) -> None:
        self.assertIn("/zh/evidence/", [href for _, href in self.en.hrefs])
        self.assertIn("/evidence/", [href for _, href in self.zh.hrefs])


TERMS_EN_PATH = ROOT / "public" / "terms" / "index.html"
TERMS_ZH_PATH = ROOT / "public" / "zh" / "terms" / "index.html"
PRIVACY_EN_PATH = ROOT / "public" / "privacy" / "index.html"
PRIVACY_ZH_PATH = ROOT / "public" / "zh" / "privacy" / "index.html"
SUPPORT_EN_PATH = ROOT / "public" / "support" / "index.html"
SUPPORT_ZH_PATH = ROOT / "public" / "zh" / "support" / "index.html"
AIREADY_EN_PATH = ROOT / "public" / "aiready" / "index.html"
AIREADY_ZH_PATH = ROOT / "public" / "aiready" / "zh" / "index.html"
CLAUDE_CODE_EN_PATH = ROOT / "public" / "compare" / "claude-code" / "index.html"
CLAUDE_CODE_ZH_PATH = ROOT / "public" / "zh" / "compare" / "claude-code" / "index.html"


class SelfHostedFontsOnEveryAuditedPageTests(unittest.TestCase):
    """Issue #604: the ten pages that shipped without the /fonts/fonts.css
    link fell through the CJK system stack to Microsoft YaHei / PingFang SC,
    which rendered their English with full-width quotes and broken words."""

    PAGES = (
        TERMS_EN_PATH,
        TERMS_ZH_PATH,
        PRIVACY_EN_PATH,
        PRIVACY_ZH_PATH,
        SUPPORT_EN_PATH,
        SUPPORT_ZH_PATH,
        AIREADY_EN_PATH,
        AIREADY_ZH_PATH,
        CLAUDE_CODE_EN_PATH,
        CLAUDE_CODE_ZH_PATH,
    )

    def test_font_loading_follows_the_language(self) -> None:
        for path in self.PAGES:
            with self.subTest(page=str(path)):
                html, _ = parse(path)
                assert_self_hosted_fonts(self, html)


if __name__ == "__main__":
    unittest.main()
