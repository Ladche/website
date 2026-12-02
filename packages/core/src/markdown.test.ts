import { describe, expect, it } from "vitest";
import { renderSafeMarkdown } from "./markdown";

const stubMath = (tex: string, display: boolean) =>
  `<span data-math="${display ? "display" : "inline"}">${tex}</span>`;

describe("renderSafeMarkdown", () => {
  it("renders headings, lists, emphasis, quotes, code and safe links", () => {
    const md = [
      "# Title",
      "",
      "Paragraph with **bold**, *italic*, `x * y` and [site](https://example.test/path?a=1&b=2).",
      "",
      "> Quote line 1",
      "> Quote line 2",
      "",
      "- One",
      "- Two",
      "",
      "1. First",
      "2. Second",
      "",
      "```ts",
      "const cost = '$5';",
      "```",
    ].join("\n");
    const html = renderSafeMarkdown(md, stubMath);
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>italic</em>");
    expect(html).toContain("<code>x * y</code>");
    expect(html).toContain('<a href="https://example.test/path?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">site</a>');
    expect(html).toContain("<blockquote><p>Quote line 1<br>Quote line 2</p></blockquote>");
    expect(html).toContain("<ul><li>One</li><li>Two</li></ul>");
    expect(html).toContain("<ol><li>First</li><li>Second</li></ol>");
    expect(html).toContain('<pre class="md-code" data-lang="ts"><code>const cost = &#39;$5&#39;;</code></pre>');
  });

  it("escapes raw HTML and rejects non-http links", () => {
    const md = `<img src=x onerror=alert(1)> [bad](javascript:alert(1)) <script>evil()</script>`;
    const html = renderSafeMarkdown(md, stubMath);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("href=");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("protects math underscores/asterisks and multiline display math from markdown rules", () => {
    const md = [
      "Let $x_1 * y_2 = z_3$ and `code $not_math$`.",
      "",
      "$$",
      "a_1 + b_2",
      "",
      "c_3 * d_4",
      "$$",
    ].join("\n");
    const html = renderSafeMarkdown(md, stubMath);
    expect(html).toContain('<span data-math="inline">x_1 * y_2 = z_3</span>');
    expect(html).toContain("<code>code $not_math$</code>");
    expect(html).toContain('<div class="md-math-block"><span data-math="display">\na_1 + b_2\n\nc_3 * d_4\n</span></div>');
    expect(html).not.toContain("<em>");
  });

  it("strips null bytes to prevent token collision", () => {
    const html = renderSafeMarkdown("Hello \u0000T0\u0000 $a$", stubMath);
    expect(html).toContain("Hello T0");
    expect(html).toContain('<span data-math="inline">a</span>');
  });
});
