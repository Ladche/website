import { tokenizeMath } from "./anki";

export type RenderMathFn = (tex: string, display: boolean) => string;

interface TokenEntry {
  kind: "codeblock" | "code" | "math";
  html: string;
  block: boolean;
}

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function defaultMathFallback(tex: string, display: boolean): string {
  const escaped = escapeHtml(tex);
  return display ? `<div class="md-math-block">\\[${escaped}\\]</div>` : `<span class="md-math-inline">\\(${escaped}\\)</span>`;
}

/**
 * Renders untrusted Markdown + LaTeX math into sanitized HTML.
 * Strips null bytes, protects code and math before inline Markdown rules,
 * escapes all HTML text, and accepts only http/https links.
 */
export function renderSafeMarkdown(input: string, renderMath: RenderMathFn = defaultMathFallback): string {
  const normalized = input.replace(/\u0000/g, "").replace(/\r\n?/g, "\n");
  if (!normalized.trim()) return "";

  const tokens: TokenEntry[] = [];
  const stash = (entry: TokenEntry): string => {
    const id = tokens.length;
    tokens.push(entry);
    return `\u0000T${id}\u0000`;
  };

  // 1. Protect fenced code blocks first so backticks/math inside code stay literal.
  let text = normalized.replace(/```([a-zA-Z0-9_+-]*)[ \t]*\n([\s\S]*?)```/g, (_all, lang: string, body: string) => {
    const langAttr = lang ? ` data-lang="${escapeHtml(lang)}"` : "";
    return `\n\n${stash({
      kind: "codeblock",
      block: true,
      html: `<pre class="md-code"${langAttr}><code>${escapeHtml(body.replace(/\n$/, ""))}</code></pre>`,
    })}\n\n`;
  });

  // 2. Protect inline code spans before math tokenization.
  text = text.replace(/`([^`\n]+)`/g, (_all, code: string) =>
    stash({ kind: "code", block: false, html: `<code>${escapeHtml(code)}</code>` }),
  );

  // 3. Protect math tokens via shared Anki math tokenizer so underscores/asterisks inside TeX stay intact.
  text = tokenizeMath(text)
    .map((part) => {
      if (part.type === "text") return part.value;
      let rendered: string;
      try {
        rendered = renderMath(part.tex, part.display);
      } catch {
        rendered = defaultMathFallback(part.tex, part.display);
      }
      const wrapped = part.display ? `<div class="md-math-block">${rendered}</div>` : rendered;
      return stash({ kind: "math", block: part.display, html: wrapped });
    })
    .join("");

  const restoreTokens = (html: string): string =>
    html.replace(/\u0000T(\d+)\u0000/g, (_all, idx: string) => tokens[Number(idx)]?.html ?? "");

  const renderInline = (raw: string): string => {
    let escaped = escapeHtml(raw);
    // Safe http/https links: [label](url)
    escaped = escaped.replace(/\[([^\]]+)\]\((https?:\/\/[^\s<>]+)\)/g, (_all, label: string, url: string) => {
      const decodedUrl = url.replace(/&amp;/g, "&");
      if (!isSafeHttpUrl(decodedUrl)) return `${label} (${url})`;
      return `<a href="${escapeHtml(decodedUrl)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });
    // Strong (**...** or __...__) and emphasis (*...* or _..._)
    escaped = escaped.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    escaped = escaped.replace(/(^|[\s(])__([^_\n]+)__(?=[\s).,!?:;]|$)/g, "$1<strong>$2</strong>");
    escaped = escaped.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    escaped = escaped.replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");
    return restoreTokens(escaped);
  };

  // 4. Parse block structure.
  const lines = text.split("\n");
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Standalone fenced code block or display math placeholder on its own line
    const tokenOnly = trimmed.match(/^\u0000T(\d+)\u0000$/);
    if (tokenOnly) {
      const entry = tokens[Number(tokenOnly[1])];
      if (entry?.block) {
        blocks.push(entry.html);
        i += 1;
        continue;
      }
    }

    // Heading (# ... ######)
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1]!.length;
      blocks.push(`<h${level}>${renderInline(heading[2]!.trim())}</h${level}>`);
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(?:---+|===+|\*\*\*+)$/.test(trimmed)) {
      blocks.push("<hr>");
      i += 1;
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i] ?? "")) {
        quoteLines.push((lines[i] ?? "").replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(`<blockquote><p>${quoteLines.map(renderInline).join("<br>")}</p></blockquote>`);
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i] ?? "")) {
        items.push(`<li>${renderInline((lines[i] ?? "").replace(/^[-*+]\s+/, ""))}</li>`);
        i += 1;
      }
      blocks.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i] ?? "")) {
        items.push(`<li>${renderInline((lines[i] ?? "").replace(/^\d+\.\s+/, ""))}</li>`);
        i += 1;
      }
      blocks.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    // Paragraph (stop at blank line or next block opener)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i] ?? "";
      const curTrim = cur.trim();
      if (!curTrim) break;
      if (/^(#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+|(?:---+|===+|\*\*\*+)$)/.test(curTrim)) break;
      const standalone = curTrim.match(/^\u0000T(\d+)\u0000$/);
      if (standalone && tokens[Number(standalone[1])]?.block) break;
      paraLines.push(cur);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push(`<p>${paraLines.map(renderInline).join("<br>")}</p>`);
    }
  }

  return blocks.join("\n");
}
