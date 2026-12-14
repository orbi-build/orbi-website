(function () {
  "use strict";

  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function bootNavigation(header) {
    const toggle = header.querySelector("[data-menu-toggle]");
    const nav = header.querySelector("[data-primary-nav]");
    const dropdowns = Array.from(header.querySelectorAll("[data-dropdown-toggle]")).map((dropdownToggle) => ({
      toggle: dropdownToggle,
      menu: header.querySelector(`#${dropdownToggle.getAttribute("aria-controls")}`),
    }));
    if (!toggle || !nav) {
      return;
    }

    function setDropdownOpen(dropdown, open, restoreFocus) {
      if (!dropdown.menu) return;
      dropdown.menu.classList.toggle("is-open", open);
      dropdown.toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (!open && restoreFocus) dropdown.toggle.focus();
    }

    function closeDropdowns(except) {
      dropdowns.forEach((dropdown) => {
        if (dropdown !== except) setDropdownOpen(dropdown, false, false);
      });
    }

    function setOpen(open, restoreFocus) {
      nav.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.setAttribute(
        "aria-label",
        open ? toggle.getAttribute("data-label-close") : toggle.getAttribute("data-label-open"),
      );
      if (!open && restoreFocus) {
        toggle.focus();
      }
    }

    toggle.addEventListener("click", function () {
      setOpen(toggle.getAttribute("aria-expanded") !== "true", false);
    });

    dropdowns.forEach((dropdown) => {
      // A native button already turns Enter and Space into click events. Keep
      // one activation path so keyboard use cannot toggle the menu twice.
      dropdown.toggle.addEventListener("click", function () {
        const open = dropdown.toggle.getAttribute("aria-expanded") !== "true";
        closeDropdowns(dropdown);
        setDropdownOpen(dropdown, open, false);
      });
      dropdown.menu?.addEventListener("click", function (event) {
        if (event.target.closest("a")) setDropdownOpen(dropdown, false, false);
      });
    });

    nav.addEventListener("click", function (event) {
      if (event.target.closest("a")) {
        setOpen(false, false);
      }
    });

    document.addEventListener("click", function (event) {
      if (!header.contains(event.target)) {
        setOpen(false, false);
        closeDropdowns();
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      const openDropdown = dropdowns.find((dropdown) => dropdown.toggle.getAttribute("aria-expanded") === "true");
      if (openDropdown) {
        setDropdownOpen(openDropdown, false, true);
      } else if (toggle.getAttribute("aria-expanded") === "true") {
        setOpen(false, true);
      }
    });

    window.matchMedia("(min-width: 901px)").addEventListener("change", function (event) {
      if (event.matches) {
        setOpen(false, false);
      }
    });
  }

  function bootFactoryTrace(root) {
    const nodes = Array.prototype.slice.call(root.querySelectorAll("[data-trace-node]"));
    if (!nodes.length) {
      return;
    }

    let current = 0;
    let timer = null;

    function paint(index) {
      nodes.forEach(function (node, nodeIndex) {
        node.classList.toggle("active", nodeIndex <= index);
        node.setAttribute("aria-current", nodeIndex === index ? "step" : "false");
      });
      root.className = root.className.replace(/\s*trace-step-\d/g, "");
      root.classList.add("trace-step-" + index);
    }

    function advance() {
      paint(current);
      current = (current + 1) % nodes.length;
      timer = window.setTimeout(advance, current === 0 ? 1200 : 700);
    }

    function stop() {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    }

    if (prefersReducedMotion()) {
      paint(nodes.length - 1);
      return;
    }

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        stop();
      } else if (timer === null) {
        current = 0;
        advance();
      }
    });

    advance();
  }

  function formatStarted(iso, lang) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
      return "";
    }
    if (lang === "zh") {
      return date.getUTCFullYear() + "年" + (date.getUTCMonth() + 1) + "月" + date.getUTCDate() + "日启动";
    }
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return "since " + date.getUTCDate() + " " + months[date.getUTCMonth()] + " " + date.getUTCFullYear();
  }

  /* Count from where the number already is, never from 0 (Issue #882).
   *
   * The Worker writes the live totals — or the element's data-floor on a
   * cache miss (Issue #873) — into the served HTML. Animating from 0 blanked
   * that number to "0 PRs merged" for about a second after load, which is what
   * a screenshot taken in that window showed. So the animation starts at the
   * number the element shows; only a text that is not a number falls back to
   * data-floor, and only when neither exists does it start at 0. A target at
   * or below the current value is written directly: a counter never counts
   * down.
   */
  function countUp(element, target, duration) {
    const end = Number(target);
    if (!element || !Number.isFinite(end)) {
      return;
    }
    if (prefersReducedMotion() || end === 0) {
      element.textContent = String(end);
      return;
    }

    const shown = Number.parseInt(element.textContent, 10);
    const floor = Number.parseInt(element.getAttribute("data-floor"), 10);
    const from = Number.isFinite(shown) ? shown : (Number.isFinite(floor) ? floor : 0);
    if (end <= from) {
      element.textContent = String(end);
      return;
    }

    const start = performance.now();
    function frame(now) {
      // rAF's timestamp can precede the performance.now() that opened the
      // animation; a negative progress would push the count below its start.
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = 1 - Math.pow(1 - progress, 3);
      element.textContent = String(Math.round(from + (end - from) * eased));
      if (progress < 1) {
        window.requestAnimationFrame(frame);
      }
    }
    window.requestAnimationFrame(frame);
  }

  /* Draw the star history as a filled sparkline.
   *
   * The viewBox is 120x46 with a 3px inset so the endpoint dot and the
   * 1.5px stroke stay inside the box; preserveAspectRatio="none" lets the
   * curve stretch to whatever width the stats cell gets. Fewer than two
   * points is not a trend, so the block stays hidden.
   */
  function drawStarChart(root, stats) {
    const box = root.querySelector("[data-star-chart]");
    const history = stats && stats.star_history;
    if (!box || !Array.isArray(history) || history.length < 2) {
      return;
    }

    const svg = box.querySelector("svg");
    const W = 120;
    const H = 46;
    const pad = 3;
    const values = history.map(function (point) { return point.stars; });
    const max = Math.max.apply(null, values);
    const min = Math.min.apply(null, values);
    const span = max - min || 1;

    const points = values.map(function (value, index) {
      const x = pad + (index / (values.length - 1)) * (W - pad * 2);
      const y = H - pad - ((value - min) / span) * (H - pad * 2);
      return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
    });

    const line = points
      .map(function (p, i) { return (i === 0 ? "M" : "L") + p[0] + " " + p[1]; })
      .join(" ");
    const area = line + " L" + points[points.length - 1][0] + " " + (H - pad) +
      " L" + points[0][0] + " " + (H - pad) + " Z";
    const last = points[points.length - 1];

    const ns = "http://www.w3.org/2000/svg";
    function shape(tag, attrs) {
      const node = document.createElementNS(ns, tag);
      Object.keys(attrs).forEach(function (key) {
        node.setAttribute(key, attrs[key]);
      });
      return node;
    }

    svg.appendChild(shape("path", { class: "star-area", d: area }));
    svg.appendChild(shape("path", {
      class: "star-line",
      d: line,
      "vector-effect": "non-scaling-stroke",
    }));

    // The SVG stretches horizontally (preserveAspectRatio="none"), which
    // would squash a <circle> into an ellipse. Place the endpoint as an
    // element positioned in percentages instead, so it stays round at any
    // width.
    const dot = document.createElement("span");
    dot.className = "star-dot";
    dot.style.left = ((last[0] / W) * 100) + "%";
    dot.style.top = ((last[1] / H) * 100) + "%";
    box.querySelector(".star-plot").appendChild(dot);

    const total = box.querySelector("[data-star-total]");
    if (total) {
      countUp(total, stats.stars || values[values.length - 1], 1000);
    }
    box.hidden = false;
  }

  /* The /stats response answers one group per repository (Issue #101), so
     each group fills from its own repo object and degrades on its own: a
     repo that came back null (GitHub failed for that one repo) shows its
     conservative floor values while the other groups still show live
     numbers. Only a failed /stats call itself raises the error note. */
  function bootStats(root) {
    const lang = root.getAttribute("data-lang") === "zh" ? "zh" : "en";
    // Staggered durations keep the four counters settling at different
    // moments, as before; deploys inherits releases' slot.
    const statFields = {
      issues: ["issues_closed", 1100],
      prs: ["prs_merged", 1000],
      releases: ["releases", 800],
      deploys: ["deploys", 700],
    };
    let startedCounting = false;

    function fallBackToFloors(scope) {
      scope.querySelectorAll("[data-stat]").forEach(function (element) {
        const floor = element.getAttribute("data-floor");
        if (floor) {
          countUp(element, floor, 900);
        }
      });
    }

    function fillStat(element, repo) {
      const stat = element.getAttribute("data-stat");
      let value;
      let duration = 900;
      if (repo) {
        if (stat === "days") {
          value = Math.max(0, Math.floor((Date.now() - Date.parse(repo.started)) / 86400000));
        } else {
          const [field, statDuration] = statFields[stat];
          value = repo[field];
          duration = statDuration;
        }
      }
      if (Number.isFinite(value)) {
        countUp(element, value, duration);
      } else {
        fallBackToFloors(element.parentElement);
      }
    }

    function fillGroup(group, repo) {
      group.querySelectorAll("[data-stat]").forEach(function (element) {
        fillStat(element, repo);
      });
      const started = group.querySelector("[data-started]");
      if (started) {
        started.textContent = repo && repo.started ? formatStarted(repo.started, lang) : "";
      }
    }

    function startStats() {
      if (startedCounting) {
        return;
      }
      startedCounting = true;
      fetch("/stats")
        .then(function (response) {
          if (!response.ok) {
            throw new Error("stats " + response.status);
          }
          return response.json();
        })
        .then(function (stats) {
          const repos = (stats && stats.repos) || {};
          const proof = root.parentElement.querySelector("[data-runtime-proof]");
          const flagship = repos.orbi;
          const started = flagship && Date.parse(flagship.started);
          if (proof && flagship && Number.isFinite(flagship.prs_merged) && Number.isFinite(flagship.releases) && Number.isFinite(started)) {
            proof.querySelector("[data-proof-prs]").textContent = flagship.prs_merged;
            proof.querySelector("[data-proof-releases]").textContent = flagship.releases;
            proof.querySelector("[data-proof-since]").textContent = new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-US", {
              month: "short",
              day: "numeric",
              timeZone: "UTC",
            }).format(new Date(started));
            proof.hidden = false;
          }
          document.querySelectorAll("[data-avatar-wall]").forEach(function (wall) {
            const images = Array.from(wall.querySelectorAll("[data-avatar-list] img"));
            if (!images.length) return;
            let failed = false;
            let remaining = images.length;
            images.forEach(function (image) {
              image.addEventListener("load", function () {
                remaining -= 1;
                if (!failed && remaining === 0) wall.hidden = false;
              });
              image.addEventListener("error", function () {
                failed = true;
                wall.hidden = true;
              });
              if (image.complete && image.naturalWidth > 0) image.dispatchEvent(new Event("load"));
            });
          });
          root.querySelectorAll("[data-repo-group]").forEach(function (group) {
            fillGroup(group, repos[group.getAttribute("data-repo-group")]);
          });
          root.ownerDocument.querySelectorAll(".hero-proof-bar [data-repo][data-stat]").forEach(function (element) {
            fillStat(element, repos[element.getAttribute("data-repo")]);
          });
          drawStarChart(root, repos.orbi);
        })
        .catch(function () {
          const error = root.querySelector("[data-stats-error]");
          if (error) {
            error.hidden = false;
          }
          // The counters are the page's only social proof. Twelve em-dashes
          // read as a broken page, so fall back to the conservative floor
          // values in the HTML, which under-state the real record and need
          // no network.
          fallBackToFloors(root.ownerDocument);
        });
    }

    if (root.ownerDocument.querySelector(".hero-proof-bar") || !("IntersectionObserver" in window)) {
      startStats();
      return;
    }

    const observer = new IntersectionObserver(function (entries) {
      if (entries.some(function (entry) { return entry.isIntersecting; })) {
        observer.disconnect();
        startStats();
      }
    }, { threshold: 0.25 });
    observer.observe(root);
  }

  /* Issue #1457: /cost/ turns a reader's own monthly volume into the sample's
   * median and P90 cost. The unit prices are not repeated here: the two
   * [data-cost-unit] cells of the page's own statistics table are the one copy,
   * and the peak window applies the rule the page already states — double.
   * The HTML ships the 30-delivery default, so a reader without JavaScript
   * still gets an answer.
   */
  function bootCostEstimator(root) {
    const countInput = root.querySelector("[data-cost-count]");
    const results = root.querySelector("[data-cost-results]");
    const medianOutput = root.querySelector("[data-cost-median]");
    const p90Output = root.querySelector("[data-cost-p90]");
    const status = root.querySelector("[data-cost-status]");
    const windowButtons = Array.from(root.querySelectorAll("[data-cost-window]"));
    function unitPrice(name) {
      const cell = document.querySelector(`[data-cost-unit="${name}"]`);
      const value = cell ? Number.parseFloat(cell.textContent.replace(/[^0-9.]/g, "")) : Number.NaN;
      return Number.isFinite(value) ? value : null;
    }
    const offPeak = { median: unitPrice("median"), p90: unitPrice("p90") };
    // Without both cells there is nothing to read, so the shipped default stays.
    if (offPeak.median === null || offPeak.p90 === null) {
      return;
    }
    let priceWindow = "offpeak";
    function money(amount) {
      // Cents, never more: 100 deliveries must read "$8.10", not a float tail.
      return "$" + amount.toFixed(2);
    }
    function render() {
      const raw = countInput.value.trim();
      const count = /^\d+$/.test(raw) ? Number(raw) : 0;
      if (count < 1 || count > 10000) {
        results.hidden = true;
        countInput.setAttribute("aria-invalid", "true");
        status.textContent = root.getAttribute("data-invalid");
        return;
      }
      status.textContent = "";
      countInput.setAttribute("aria-invalid", "false");
      results.hidden = false;
      const multiplier = priceWindow === "peak" ? 2 : 1;
      medianOutput.textContent = money(count * offPeak.median * multiplier);
      p90Output.textContent = money(count * offPeak.p90 * multiplier);
    }
    function setWindow(name) {
      priceWindow = name;
      windowButtons.forEach(function (button) {
        const selected = button.getAttribute("data-cost-window") === name;
        button.classList.toggle("is-selected", selected);
        button.setAttribute("aria-pressed", selected ? "true" : "false");
      });
      render();
    }
    windowButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        setWindow(button.getAttribute("data-cost-window"));
      });
    });
    countInput.addEventListener("input", render);
    render();
  }

  function bootPricingToggle(root) {
    const intervalButtons = Array.from(root.querySelectorAll("[data-pricing-interval]"));
    const prices = Array.from(document.querySelectorAll("[data-pricing-price]"));
    // Issue #1237: the struck-through list price follows the same interval.
    const listPrices = Array.from(document.querySelectorAll("[data-pricing-list-price]"));
    const details = Array.from(document.querySelectorAll("[data-pricing-detail]"));
    const ctas = Array.from(document.querySelectorAll("[data-pricing-cta]"));
    const subscriptions = Array.from(document.querySelectorAll("[data-pricing-subscribe]"));
    // Issue #1263: the entry name rides on every checkout link this toggle
    // rewrites, so the Cloud funnel still sees /cloud/ pricing as the source.
    // Issue #1281: the served link also carries the founding promo code while
    // places remain, so the toggle moves the interval on the link's own query
    // instead of rebuilding the URL — a rebuilt one would drop the code and
    // land the visitor on the list price the card strikes through.
    const servedHrefs = new Map();
    ctas.concat(subscriptions).forEach(function (link) {
      servedHrefs.set(link, link.getAttribute("href"));
    });
    function checkoutHref(link, interval) {
      const url = new URL(servedHrefs.get(link), window.location.origin);
      if (interval === "year") url.searchParams.set("interval", "year");
      else url.searchParams.delete("interval");
      return url.pathname + url.search;
    }
    function setInterval(interval) {
      intervalButtons.forEach(function (button) {
        const selected = button.getAttribute("data-pricing-interval") === interval;
        button.classList.toggle("is-selected", selected);
        button.setAttribute("aria-pressed", selected ? "true" : "false");
      });
      prices.forEach(function (price) {
        price.textContent = price.getAttribute(`data-${interval}-price`);
      });
      listPrices.forEach(function (price) {
        price.textContent = price.getAttribute(`data-${interval}-price`);
      });
      details.forEach(function (detail) {
        // The yearly line strikes the list price through (Issue #1237), so it
        // carries markup and cannot be set with textContent.
        detail.innerHTML = detail.getAttribute(`data-${interval}-detail`);
      });
      ctas.forEach(function (cta) {
        const plan = cta.getAttribute("data-pricing-cta");
        cta.href = checkoutHref(cta, interval);
        cta.dataset.cta = `pricing-${plan}-${interval}`;
      });
      subscriptions.forEach(function (link) {
        const plan = link.getAttribute("data-pricing-subscribe");
        link.href = checkoutHref(link, interval);
        link.dataset.cta = `pricing-${plan}-${interval}`;
      });
    }
    intervalButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        setInterval(button.getAttribute("data-pricing-interval"));
      });
    });
    // Issue #1237: the founding price the visitor pays is written first, and
    // the founding 50% is the monthly list price halved, so monthly leads.
    setInterval("month");
  }

  /* One-click copy for the install commands.
   *
   * navigator.clipboard needs a secure context and can still reject (denied
   * permission, older Safari), so fall back to a hidden textarea + execCommand.
   * The button reports the result in place rather than through a toast, and
   * restores its label so a second copy still reads as an action.
   */
  function bootCopy(button) {
    const source = button.parentElement.querySelector("[data-copy-source]");
    if (!source) {
      return;
    }

    const idleLabel = button.textContent;
    const doneLabel = button.getAttribute("data-copied-label") || idleLabel;
    let restore = null;

    function legacyCopy(text) {
      const scratch = document.createElement("textarea");
      scratch.value = text;
      scratch.setAttribute("readonly", "");
      scratch.style.position = "fixed";
      scratch.style.top = "-1000px";
      document.body.appendChild(scratch);
      scratch.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (error) {
        ok = false;
      }
      document.body.removeChild(scratch);
      return ok;
    }

    function report(ok) {
      button.textContent = ok ? doneLabel : idleLabel;
      button.classList.toggle("is-copied", ok);
      if (!ok) {
        // Nothing was copied, so leave the text selectable and say nothing
        // misleading. Selecting it makes the manual path one gesture shorter.
        const range = document.createRange();
        range.selectNodeContents(source);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        return;
      }
      window.clearTimeout(restore);
      restore = window.setTimeout(function () {
        button.textContent = idleLabel;
        button.classList.remove("is-copied");
      }, 2000);
    }

    button.addEventListener("click", function () {
      const text = source.textContent;
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () {
          report(true);
        }, function () {
          report(legacyCopy(text));
        });
        return;
      }
      report(legacyCopy(text));
    });
  }

  // Issue #975: the article comparison matrix is a focusable scroll region
  // (Design System DataTable "Article comparison matrices"). Browsers do not
  // uniformly scroll a focused overflow container with the arrow keys — the
  // headless Chromium this repository's own tests run in scrolls nothing at all
  // from the keyboard — so the left/right arrows move the region here, in the
  // same 40px step a native arrow scroll uses, and consume the key so a browser
  // that does implement it cannot double the step.
  //
  // Every Markdown article table is built as such a region, wide or not. While
  // the table fits, the region is not a scroll region: its swipe hint (the
  // <p hidden> the build puts just above it) stays hidden and the region drops
  // its Tab stop, role and "swipe" label, so neither sighted, keyboard nor
  // screen-reader users are told to scroll a table that does not scroll.
  // Re-measured whenever the region or the table changes size (rotation, web
  // fonts arriving).
  function bootComparisonMatrix(wrapper) {
    wrapper.addEventListener("keydown", function (event) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      wrapper.scrollBy(event.key === "ArrowRight" ? 40 : -40, 0);
      event.preventDefault();
    });
    const hint = wrapper.previousElementSibling;
    if (!hint || !hint.classList.contains("post-table-hint")) return;
    const label = wrapper.getAttribute("aria-label");
    function syncScrollRegion() {
      const scrolls = wrapper.scrollWidth > wrapper.clientWidth;
      hint.hidden = !scrolls;
      if (scrolls) {
        wrapper.setAttribute("tabindex", "0");
        wrapper.setAttribute("role", "region");
        wrapper.setAttribute("aria-label", label);
      } else {
        wrapper.removeAttribute("tabindex");
        wrapper.removeAttribute("role");
        wrapper.removeAttribute("aria-label");
      }
    }
    syncScrollRegion();
    if (!("ResizeObserver" in window)) return;
    const observer = new ResizeObserver(syncScrollRegion);
    observer.observe(wrapper);
    if (wrapper.firstElementChild) observer.observe(wrapper.firstElementChild);
  }

  // Issue #1173: the footer badge wall is one self-scrolling line. The strip
  // holds one copy of the track in the page source, so every directory link is
  // crawlable exactly once; the copy that makes the loop seamless is built
  // here, hidden from screen readers and out of the tab order.
  //
  // The scroll itself is a CSS animation on the track's transform, not a
  // scripted scrollLeft: it runs on the compositor, so a moving strip costs the
  // page no main-thread work, and pausing it is one class. The distance and
  // duration come from the measured strip width, so the loop ends exactly where
  // the copy begins and the reset is invisible.
  //
  // Nothing runs until the footer is near the viewport: the copy is built, the
  // animation starts and the strip advances only then, so a page whose reader
  // never reaches the footer never pays for any of it. Hover, keyboard focus and
  // the pause button stop it (WCAG 2.2.2: a strip that moves by itself for more
  // than five seconds needs a pause control), and with reduced motion the CSS
  // turns the same box into a plain horizontal scroller and nothing here runs.
  function bootFooterBadges(viewport) {
    const track = viewport.querySelector("[data-footer-badges-track]");
    const toggle = viewport.parentElement.querySelector("[data-footer-badges-toggle]");
    if (!track || !toggle) {
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const SPEED = 40; // px per second
    let copy = null;
    let paused = false;
    let hovered = false;
    let focused = false;
    let visible = false;

    function syncPaused() {
      viewport.classList.toggle("is-paused", paused || hovered || focused || !visible || reduced.matches);
    }

    // The seamless loop needs a second copy of the same entries. Building it
    // here keeps every link in the page source exactly once, and building it
    // lazily keeps the page from fetching the badge images twice before anyone
    // scrolls to the footer.
    function ensureCopy() {
      if (copy) {
        return;
      }
      copy = track.cloneNode(true);
      copy.removeAttribute("data-footer-badges-track");
      copy.setAttribute("aria-hidden", "true");
      copy.setAttribute("inert", "");
      copy.querySelectorAll("a").forEach(function (link) {
        link.setAttribute("tabindex", "-1");
      });
      viewport.append(copy);
      measure();
    }

    function measure() {
      if (!copy) {
        return;
      }
      // One loop is the distance from the first copy of the track to the
      // second: exactly the width of the strip plus one gap.
      const period = copy.getBoundingClientRect().left - track.getBoundingClientRect().left;
      const scrolls = period > viewport.clientWidth + 1;
      viewport.style.setProperty("--footer-badges-period", period + "px");
      viewport.style.setProperty("--footer-badges-duration", period / SPEED + "s");
      viewport.classList.toggle("is-scrolling", scrolls);
      // A control that would stop nothing is not shown at all.
      toggle.hidden = !scrolls;
      syncPaused();
    }

    toggle.addEventListener("click", function () {
      paused = !paused;
      // The label states the action the next click performs, the way a media
      // player's play/pause control does.
      toggle.textContent = paused ? toggle.dataset.labelPlay : toggle.dataset.labelPause;
      syncPaused();
    });
    viewport.addEventListener("pointerenter", function () {
      hovered = true;
      syncPaused();
    });
    viewport.addEventListener("pointerleave", function () {
      hovered = false;
      syncPaused();
    });
    viewport.addEventListener("focusin", function () {
      focused = true;
      syncPaused();
    });
    viewport.addEventListener("focusout", function (event) {
      if (!viewport.contains(event.relatedTarget)) {
        focused = false;
        syncPaused();
      }
    });
    reduced.addEventListener("change", measure);
    if ("ResizeObserver" in window) {
      const sizes = new ResizeObserver(function () {
        measure();
      });
      sizes.observe(track);
      sizes.observe(viewport);
    }

    function syncVisible(entries) {
      visible = entries.some(function (entry) {
        return entry.isIntersecting;
      });
      if (visible) {
        ensureCopy();
      }
      syncPaused();
    }
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(syncVisible, { rootMargin: "80px" });
      observer.observe(viewport);
    } else {
      syncVisible([{ isIntersecting: true }]);
    }
  }

  // Issue #1459: the credits estimator under the Codex credits article's rate
  // table. Its rates are the page's own — the build writes each model's
  // per-million-token rates onto that <option> from the table above it, and
  // nothing here restates them. It reads the controls, recalculates, and
  // rewrites two numbers in the sentence the build already rendered: no
  // request, no storage, nothing about the reader leaves the page. A field
  // that is empty, negative or not a number hides the result and shows the
  // hint instead, so NaN or Infinity never reaches the reader.
  function bootCreditsCalculator(root) {
    const model = root.querySelector("[data-credits-model]");
    const fields = ["fresh", "cached", "output", "balance"].map(function (name) {
      return root.querySelector("[data-credits-" + name + "]");
    });
    const fast = root.querySelector("[data-credits-fast]");
    const result = root.querySelector("[data-credits-result]");
    const costOut = root.querySelector("[data-credits-cost]");
    const tasksOut = root.querySelector("[data-credits-tasks]");
    const error = root.querySelector("[data-credits-error]");
    if (!model || fields.some(function (field) { return !field; }) ||
        !fast || !result || !costOut || !tasksOut || !error) {
      return;
    }

    function readNumber(field) {
      if (field.value.trim() === "") return NaN;
      const value = Number(field.value);
      return value >= 0 && isFinite(value) ? value : NaN;
    }

    function trim(text) {
      return text.indexOf(".") === -1 ? text : text.replace(/0+$/, "").replace(/\.$/, "");
    }

    function formatCredits(value) {
      return trim(value.toFixed(value < 1 ? 2 : 1));
    }

    function formatTasks(value) {
      if (!(value >= 1)) return trim(value.toFixed(2));
      const step = Math.pow(10, Math.max(0, String(Math.floor(value)).length - 3));
      return String(Math.round(value / step) * step).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    }

    function update() {
      const values = fields.map(readNumber);
      const option = model.options[model.selectedIndex];
      const rates = option
        ? ["input", "cached", "output"].map(function (name) {
            return Number(option.getAttribute("data-rate-" + name));
          })
        : [];
      const valid = values.every(isFinite) && rates.length === 3 && rates.every(isFinite);
      result.hidden = !valid;
      error.hidden = valid;
      if (!valid) return;
      const cost = (values[0] * rates[0] + values[1] * rates[1] + values[2] * rates[2]) / 1000000 * (fast.checked ? 2 : 1);
      costOut.textContent = formatCredits(cost);
      tasksOut.textContent = formatTasks(cost > 0 ? values[3] / cost : 0);
    }

    [model].concat(fields, fast).forEach(function (control) {
      control.addEventListener("input", update);
      control.addEventListener("change", update);
    });
    update();
  }

    // Issue #1685: the free Issue checker on /aiready/check/. A public GitHub
  // Issue link is read through api.github.com (unauthenticated, 60 reads an
  // hour per network) and a pasted body is used as it is; either way the text
  // goes to this origin's /aiready/check, which answers the three checks. The
  // copy is the page's own — data-* attributes, one card per language — so
  // nothing here restates a sentence the visitor reads. Nothing is stored.
  function bootIssueChecker(root) {
    const field = root.querySelector("[data-aiready-check-text]");
    const button = root.querySelector("[data-aiready-check-submit]");
    const summary = root.querySelector("[data-aiready-check-summary]");
    const results = root.querySelector("[data-aiready-check-results]");
    const error = root.querySelector("[data-aiready-check-error]");
    const keys = ["observable_result", "acceptance_condition", "single_outcome"];
    const rows = keys.map(function (key) {
      return root.querySelector('[data-check="' + key + '"]');
    });
    if (!field || !button || !summary || !results || !error || rows.some(function (row) { return !row; })) {
      return;
    }
    const copy = root.dataset;
    const label = button.textContent;
    const lang = document.documentElement.lang === "zh-CN" ? "zh" : "en";
    const asUrl = /^https?:\/\//i;
    const githubIssue = /^https:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/issues\/(\d+)(?:[?#]\S*)?$/;

    function clear() {
      error.hidden = true;
      error.textContent = "";
      summary.hidden = true;
      results.hidden = true;
    }

    function fail(message) {
      summary.hidden = true;
      results.hidden = true;
      error.textContent = message;
      error.hidden = false;
    }

    function busy(on) {
      button.disabled = on;
      button.textContent = on ? copy.checking : label;
    }

    // The read behind a pasted link. A private or missing Issue is 404/410; a
    // spent 60-an-hour budget is 403 or 429 with x-ratelimit-remaining: 0;
    // anything else is "could not reach GitHub". Every failure is a sentence
    // the visitor can act on, never a silent fallback.
    function readIssue(owner, repo, number) {
      const missing = function () { return { message: copy.unreachable }; };
      const api = "https://api.github.com/repos/" + owner + "/" + repo + "/issues/" + number;
      return fetch(api, { headers: { Accept: "application/vnd.github+json" } }).then(function (response) {
        if (response.status === 404 || response.status === 410) return { message: copy.missing };
        if ((response.status === 403 || response.status === 429)
            && response.headers.get("x-ratelimit-remaining") === "0") {
          return { message: copy.rate };
        }
        if (!response.ok) return missing();
        return response.json().then(function (issue) {
          if (!issue || typeof issue.title !== "string") return missing();
          const body = typeof issue.body === "string" ? issue.body : "";
          return { text: issue.title + "\n\n" + body };
        }, missing);
      }, missing);
    }

    function show(checks) {
      error.hidden = true;
      error.textContent = "";
      let passed = 0;
      keys.forEach(function (key, index) {
        const pass = checks[key].pass === true;
        if (pass) passed += 1;
        rows[index].querySelector(".aiready-check-mark").textContent = pass ? "✓" : "✗";
        rows[index].querySelector("[data-check-reason]").textContent = checks[key].reason;
      });
      summary.textContent = "";
      const template = passed === keys.length ? copy.summaryPass : copy.summaryFail;
      const parts = template.split("{n}");
      summary.append(parts[0]);
      if (parts.length > 1) {
        const count = document.createElement("strong");
        count.textContent = String(passed);
        summary.append(count, parts[1]);
      }
      summary.hidden = false;
      results.hidden = false;
    }

    function check(text) {
      busy(true);
      fetch("/aiready/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text, lang: lang }),
      }).then(function (response) {
        if (!response.ok) return { message: response.status === 400 ? copy.tooLong : copy.failed };
        return response.json().then(function (body) {
          const checks = body && body.checks;
          const valid = checks && keys.every(function (key) {
            return checks[key] && typeof checks[key].pass === "boolean" && typeof checks[key].reason === "string";
          });
          return valid ? { checks: checks } : { message: copy.failed };
        }, function () { return { message: copy.failed }; });
      }, function () { return { message: copy.failed }; }).then(function (outcome) {
        busy(false);
        if (outcome.message) fail(outcome.message);
        else show(outcome.checks);
      });
    }

    button.addEventListener("click", function () {
      const value = field.value.trim();
      clear();
      if (!value) return fail(copy.empty);
      if (!asUrl.test(value)) return check(value);
      const match = value.match(githubIssue);
      if (!match) return fail(copy.linkOnly);
      busy(true);
      readIssue(match[1], match[2], match[3]).then(function (issue) {
        if (issue.message) {
          busy(false);
          return fail(issue.message);
        }
        check(issue.text);
      });
    });
  }

  document.querySelectorAll('[role="region"].post-table-scroll').forEach(bootComparisonMatrix);
  document.querySelectorAll("[data-credits-calculator]").forEach(bootCreditsCalculator);
  document.querySelectorAll("[data-aiready-check]").forEach(bootIssueChecker);
  document.querySelectorAll("[data-cost-estimator]").forEach(bootCostEstimator);
  document.querySelectorAll("[data-pricing-toggle]").forEach(bootPricingToggle);
  document.querySelectorAll("[data-copy]").forEach(bootCopy);
  document.querySelectorAll(".site-header").forEach(bootNavigation);
  document.querySelectorAll("#factory-trace").forEach(bootFactoryTrace);
  document.querySelectorAll("#orbi-stats").forEach(bootStats);
  document.querySelectorAll(".footer-badges").forEach(bootFooterBadges);
})();
