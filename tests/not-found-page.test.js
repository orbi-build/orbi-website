import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

// A missing URL used to answer an empty 404 with no content type, which
// browsers offered as a file download. Static assets now serve the nearest
// 404.html (wrangler.toml not_found_handling = "404-page"); these are the
// pages a visitor reads.
describe("not-found pages", () => {
  for (const [file, heading, hub] of [
    ["public/404.html", "This page does not exist", 'href="/proof/"'],
    ["public/zh/404.html", "这个页面不存在", 'href="/zh/proof/"'],
  ]) {
    it(`${file} tells the visitor the page is missing and where to go`, async () => {
      const html = await readFile(file, "utf8");
      expect(html).toContain(`<h1 id="nf-title">${heading}</h1>`);
      expect(html).toContain('<meta name="robots" content="noindex">');
      expect(html).not.toContain('rel="canonical"');
      expect(html).toContain(hub);
      expect(html).toContain(hub.replace('proof/"', '"'));
    });
  }
});
