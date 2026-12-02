import { expect, test, type Dialog, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";

const basePath = (process.env.BASE_PATH ?? "").replace(/\/+$/, "");

const markdown = "# Groups\n\nA group has an identity element.\n\nEvery norm satisfies $\\|x\\| \\ge 0$.\n";
const normPassage = String.raw`Every norm satisfies $\|x\| \ge 0$.`;
const normTsv = String.raw`Every norm satisfies \(\|x\| \ge 0\).`;
const normCloze = String.raw`Every {{c1::norm}} is $\|x\| \ge 0$.`;
const mathBack = String.raw`Inline $x^2 \ge 0$, display $$\sum_{i=1}^{n} i = \frac{n(n+1)}{2}$$ and $\href{https://example.test}{link}$ <img src=x onerror=alert(1)>`;
const mathBackTsv = String.raw`Inline \(x^2 \ge 0\), display \[\sum_{i=1}^{n} i = \frac{n(n+1)}{2}\] and \(\href{https://example.test}{link}\) &lt;img src=x onerror=alert(1)&gt;`;
const wideSource = [
  "VeryLongUnbrokenWord".repeat(20),
  String.raw`$$\sum_{i=1}^{n} x_i^2 = x_1^2 + x_2^2 + x_3^2 + x_4^2 + x_5^2 + x_6^2 + x_7^2 \ge 0$$`,
  String.raw`Inline $a_1 + a_2 + a_3 + a_4 + a_5 + a_6 + a_7 + a_8 + a_9 + a_{10} + a_{11}$ math.`,
  "# Groups",
].join("\n\n");
const tex = [
  String.raw`\documentclass{article}`,
  String.raw`\begin{document}`,
  String.raw`\section{Groups}`,
  String.raw`\begin{definition}[Group]`,
  "A group is a set with an associative operation, an identity and inverses.",
  String.raw`\end{definition}`,
  "",
  String.raw`\begin{theorem}`,
  "Every subgroup of a cyclic group is cyclic.",
  String.raw`\end{theorem}`,
  String.raw`\end{document}`,
  "",
].join("\n");

function pathPattern(path: string) {
  return new RegExp(`${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
}

function tsv(kind: "Basic" | "Cloze", deck: string, rows: string[]) {
  const columns = kind === "Basic" ? "#columns:Front\tBack\tTags" : "#columns:Text\tBack Extra\tTags";
  return ["#separator:Tab", "#html:true", `#notetype:${kind}`, `#deck:${deck}`, "#tags column:3", columns, ...rows].join("\n");
}

async function openTool(page: Page, locale: "en" | "cs" = "en") {
  await page.goto(`${locale}/tools/anki/`);
  // The editor stays disabled until the stored draft has been read.
  await expect(page.locator("#anki-source")).toBeEnabled();
}

const card = (page: Page, number: number, cs = false) =>
  page.getByRole("article", { name: `${cs ? "Kartička" : "Card"} ${number}`, exact: true });
const button = (scope: Page | Locator, name: string) => scope.getByRole("button", { name, exact: true });
const field = (scope: Page | Locator, label: string) => scope.getByLabel(label, { exact: true });
const reviewHeading = (page: Page, count: number, cs = false) =>
  page.getByRole("heading", { name: cs ? `3. Kontrola kartiček (${count})` : `3. Review cards (${count})`, exact: true });

async function press(target: Locator, touch: boolean) {
  if (touch) await target.tap();
  else await target.click();
}

/** Answers every dialog opened by `action`; without a listener Playwright silently dismisses window.confirm. */
async function answerDialogs(page: Page, accept: boolean, action: () => Promise<void>) {
  const seen: string[] = [];
  const handler = (dialog: Dialog) => {
    seen.push(`${dialog.type()}: ${dialog.message()}`);
    void (accept ? dialog.accept() : dialog.dismiss()).catch(() => undefined);
  };
  page.on("dialog", handler);
  try {
    await action();
  } finally {
    page.off("dialog", handler);
  }
  return seen;
}

async function exportTsv(page: Page, name: string, touch = false) {
  const download = page.waitForEvent("download");
  await press(button(page, name), touch);
  const file = await download;
  const bytes = await readFile(await file.path());
  // Anki needs the UTF-8 BOM to read diacritics reliably.
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  return { name: file.suggestedFilename(), text: bytes.subarray(3).toString("utf8") };
}

/** Reads the draft without ever creating or upgrading the app database (no version, upgrade aborted). */
async function readStoredDraft(page: Page) {
  return page.evaluate(() => new Promise<unknown>((resolve, reject) => {
    const request = indexedDB.open("personal-web-guest-data");
    request.onupgradeneeded = () => request.transaction?.abort();
    request.onerror = () => (request.error?.name === "AbortError" ? resolve(null) : reject(request.error));
    request.onsuccess = () => {
      const db = request.result;
      try {
        if (!db.objectStoreNames.contains("ankiDrafts")) { db.close(); resolve(null); return; }
        const get = db.transaction("ankiDrafts", "readonly").objectStore("ankiDrafts").get("current-draft");
        get.onsuccess = () => { db.close(); resolve(get.result ?? null); };
        get.onerror = () => { db.close(); reject(get.error); };
      } catch (reason) { db.close(); reject(reason); }
    };
  }));
}

async function storedSummary(page: Page) {
  const draft = await readStoredDraft(page);
  // A damaged record can still be present while the app's debounced replacement is pending.
  if (!draft || typeof draft !== "object" || !("source" in draft) || typeof draft.source !== "string"
    || !("deck" in draft) || typeof draft.deck !== "string" || !("cards" in draft) || !Array.isArray(draft.cards)
    || !draft.cards.every((item: unknown): item is { front: string } =>
      item !== null && typeof item === "object" && "front" in item && typeof item.front === "string")) return null;
  return { source: draft.source, deck: draft.deck, fronts: draft.cards.map((item) => item.front) };
}

async function writeStoredDraft(page: Page, record: Record<string, unknown>) {
  await page.evaluate((value) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("personal-web-guest-data");
    request.onupgradeneeded = () => request.transaction?.abort();
    request.onerror = () => reject(request.error ?? new Error("The app database does not exist yet."));
    request.onsuccess = () => {
      const db = request.result;
      try {
        const transaction = db.transaction("ankiDrafts", "readwrite");
        transaction.objectStore("ankiDrafts").put(value);
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = () => { db.close(); reject(transaction.error); };
      } catch (reason) { db.close(); reject(reason); }
    };
  }), record);
}

/**
 * Elements of the tool that stick out of the viewport (or are cut off by a clipping parent), plus interactive
 * targets smaller than 44 px. Content inside a horizontal scroll container (math preview) is reachable by scrolling.
 */
async function layoutReport(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector(".anki-tool");
    if (!root) throw new Error("The Anki tool is not rendered.");
    const viewport = document.documentElement.clientWidth;
    const describe = (element: Element) =>
      `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}.${(element.getAttribute("class") ?? "").trim().replace(/\s+/g, ".")} "${(element.textContent ?? "").trim().slice(0, 40)}"`;
    const outside: string[] = [];
    for (const element of root.querySelectorAll("*")) {
      if (element.closest(".sr-only")) continue;
      // KaTeX keeps a clipped MathML copy for assistive technology. Its descendants still have
      // wide layout boxes; ignore them only while that copy is actually visually hidden.
      const mathml = element.closest(".katex-mathml");
      if (mathml) {
        const style = getComputedStyle(mathml);
        const box = mathml.getBoundingClientRect();
        if (style.position === "absolute" && style.clipPath === "inset(50%)"
          && style.overflowX === "hidden" && box.width <= 1 && box.height <= 1) continue;
      }
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      let left = 0;
      let right = viewport;
      let scrollable = false;
      for (let parent = element.parentElement; parent && parent !== root; parent = parent.parentElement) {
        const overflow = getComputedStyle(parent).overflowX;
        if (overflow === "auto" || overflow === "scroll") { scrollable = true; break; }
        if (overflow === "hidden" || overflow === "clip") { const box = parent.getBoundingClientRect(); left = box.left; right = box.right; break; }
      }
      if (!scrollable && (rect.left < left - 1 || rect.right > right + 1)) {
        outside.push(`${describe(element)} spans ${Math.round(rect.left)}..${Math.round(rect.right)}, allowed ${Math.round(left)}..${Math.round(right)}`);
      }
    }
    const small: string[] = [];
    const targets = root.querySelectorAll("button, select, textarea, summary, input:not([type=checkbox]):not(.sr-only), label.button, label.anki-passage");
    for (const element of targets) {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.width < 43.5 || rect.height < 43.5) small.push(`${describe(element)} ${Math.round(rect.width)}x${Math.round(rect.height)}`);
    }
    return { pageOverflow: document.documentElement.scrollWidth - viewport, outside, small };
  });
}

async function seriousAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .include(".anki-tool")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return results.violations
    .filter((violation) => ["critical", "serious"].includes(violation.impact ?? ""))
    .map(({ id, impact, nodes }) => ({ id, impact, elements: nodes.map(({ target }) => target) }));
}

/** Minimal hand-written one-page PDF; an empty string gives a page that only draws a rectangle. */
function textPdf(text: string) {
  const content = text ? `BT /F1 18 Tf 36 100 Td (${text}) Tj ET` : "0 0 1 rg 20 20 100 50 re f";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

const viewports = [
  { label: "desktop", width: 1280, height: 800 },
  { label: "mobile 390", width: 390, height: 844 },
  { label: "mobile 375", width: 375, height: 667 },
  { label: "mobile 320", width: 320, height: 640 },
] as const;

for (const { label, width, height } of viewports) {
  test.describe(`Anki generator on ${label}`, () => {
    // Touch emulation stays on Chromium; spreading devices["iPhone …"] here would switch the project to WebKit.
    test.use(width < 600 ? { viewport: { width, height }, isMobile: true, hasTouch: true } : { viewport: { width, height } });

    test("selects passages, edits, reorders, splits and exports Basic and Cloze TSV", async ({ page, hasTouch }) => {
      test.slow();
      await openTool(page);
      await field(page, "Deck name").fill("Algebra 1: Groups");
      await field(page, "Tags (comma or space separated)").fill("algebra, exam");
      await page.locator("#anki-source").fill(markdown);
      await expect(page.getByText("3 passages", { exact: true })).toBeVisible();
      await expect(page.getByText("3 selected", { exact: true })).toBeVisible();

      const passages = page.getByRole("group", { name: "2. Select passages", exact: true });
      const suggest = button(page, "Suggest cards");
      await press(button(passages, "Select none"), hasTouch);
      await expect(page.getByText("0 selected", { exact: true })).toBeVisible();
      await expect(passages.getByRole("checkbox", { checked: true })).toHaveCount(0);
      await expect(suggest).toBeDisabled();
      await press(button(passages, "Select all"), hasTouch);
      await expect(passages.getByRole("checkbox", { checked: true })).toHaveCount(3);
      await passages.getByRole("checkbox", { name: "1. # Groups", exact: true }).uncheck();
      await expect(page.getByText("2 selected", { exact: true })).toBeVisible();

      await press(suggest, hasTouch);
      await expect(reviewHeading(page, 2)).toBeVisible();
      await expect(page.getByRole("status")).toHaveText("Created 2 deterministic suggestions. Review and edit every card.");
      await expect(field(card(page, 1), "Front / question")).toHaveValue("Explain: A group has an identity element.");
      await expect(field(card(page, 1), "Tags")).toHaveValue("algebra exam");

      // Suggesting again asks before replacing edited cards.
      await press(button(passages, "Select all"), hasTouch);
      const replace = "confirm: Replace the current cards with new suggestions? Your edits will be lost.";
      expect(await answerDialogs(page, false, () => press(suggest, hasTouch))).toEqual([replace]);
      await expect(reviewHeading(page, 2)).toBeVisible();
      await expect(field(card(page, 1), "Front / question")).toHaveValue("Explain: A group has an identity element.");
      expect(await answerDialogs(page, true, () => press(suggest, hasTouch))).toEqual([replace]);
      await expect(reviewHeading(page, 3)).toBeVisible();
      await expect(field(card(page, 1), "Front / question")).toHaveValue("Explain: # Groups");

      await field(card(page, 1), "Front / question").fill("What is a group?");
      await field(card(page, 1), "Back / answer").fill("Closure and associativity.\n\nIdentity and inverses.");
      await field(card(page, 1), "Tags").fill("algebra groups");

      // Card-local cloze text and messages belong to their own card.
      await field(card(page, 2), "Text to hide in the answer").fill("identity");
      await expect(field(card(page, 3), "Text to hide in the answer")).toHaveValue("");
      await field(card(page, 3), "Text to hide in the answer").fill("absent");
      await press(button(card(page, 3), "Make Cloze"), hasTouch);
      await expect(card(page, 3).getByRole("alert")).toHaveText("The text must appear in the answer.");
      await expect(card(page, 2).getByRole("alert")).toHaveCount(0);
      await press(button(card(page, 2), "Make Cloze"), hasTouch);
      await expect(card(page, 2).getByRole("combobox", { name: "Card type 2", exact: true })).toHaveValue("cloze");
      await expect(field(card(page, 2), "Cloze text ({{c1::…}})")).toHaveValue("A group has an {{c1::identity}} element.");
      await expect(field(card(page, 2), "Back Extra")).toHaveValue("");
      await expect(card(page, 3).getByRole("combobox", { name: "Card type 3", exact: true })).toHaveValue("basic");
      await expect(field(card(page, 3), "Text to hide in the answer")).toHaveValue("absent");
      await expect(button(page, "Export Basic (2)")).toBeEnabled();
      await expect(button(page, "Export Cloze (1)")).toBeEnabled();

      // Reordering moves the card together with its unsaved cloze text and message.
      await field(card(page, 3), "Text to hide in the answer").fill("norm");
      await press(button(card(page, 3), "Move card up 3"), hasTouch);
      await expect(field(card(page, 2), "Back / answer")).toHaveValue(normPassage);
      await expect(field(card(page, 2), "Text to hide in the answer")).toHaveValue("norm");
      await expect(card(page, 2).getByRole("alert")).toHaveText("The text must appear in the answer.");
      await expect(field(card(page, 3), "Cloze text ({{c1::…}})")).toHaveValue("A group has an {{c1::identity}} element.");
      await expect(button(card(page, 3), "Move card down 3")).toBeDisabled();
      await expect(button(card(page, 1), "Move card up 1")).toBeDisabled();

      // Switching the type keeps the text, then cloze validation blocks export until fixed.
      const second = card(page, 2);
      await second.getByRole("combobox", { name: "Card type 2", exact: true }).selectOption("cloze");
      await expect(second.getByRole("alert")).toHaveCount(0);
      await expect(field(second, "Text to hide in the answer")).toHaveCount(0);
      await expect(field(second, "Cloze text ({{c1::…}})")).toHaveValue(`Explain: ${normPassage}`);
      await expect(field(second, "Back Extra")).toHaveValue(normPassage);
      await expect(second.getByRole("note")).toHaveText("Cloze needs at least one {{c1::…}} deletion.");
      await press(button(page, "Export Cloze (2)"), hasTouch);
      await expect(page.getByRole("status")).toHaveText("Card 2: Cloze needs at least one {{c1::…}} deletion.");
      // Feedback stays in flow instead of covering earlier controls when scrolling back.
      await expect(page.getByRole("status")).toHaveCSS("position", "static");
      await field(second, "Cloze text ({{c1::…}})").fill("{{c1::norm}} and {{c2::");
      await expect(second.getByRole("note")).toHaveText("A Cloze deletion is unclosed, nested or has an invalid number (use {{c1::text}}).");
      await field(second, "Cloze text ({{c1::…}})").fill(normCloze);
      await expect(second.getByRole("note")).toHaveCount(0);
      await expect(second.locator(".math-preview .katex")).toHaveCount(2);

      const split = button(card(page, 1), "Split by paragraphs");
      if (hasTouch) {
        await expect(card(page, 1)).toHaveCSS("transform", "none");
        await expect(split).toHaveCSS("transform", "none");
      }
      await press(split, hasTouch);
      await expect(reviewHeading(page, 4)).toBeVisible();
      await expect(field(card(page, 1), "Front / question")).toHaveValue("What is a group? (1)");
      await expect(field(card(page, 1), "Back / answer")).toHaveValue("Closure and associativity.");
      await expect(field(card(page, 2), "Front / question")).toHaveValue("What is a group? (2)");
      await expect(field(card(page, 2), "Back / answer")).toHaveValue("Identity and inverses.");
      await expect(field(card(page, 2), "Tags")).toHaveValue("algebra groups");
      await press(button(card(page, 2), "Split by paragraphs"), hasTouch);
      await expect(card(page, 2).getByRole("alert")).toHaveText("The answer needs at least two paragraphs separated by a blank line.");
      await expect(reviewHeading(page, 4)).toBeVisible();

      await press(button(card(page, 2), "Remove card 2"), hasTouch);
      await expect(reviewHeading(page, 3)).toBeVisible();
      await expect(field(card(page, 2), "Cloze text ({{c1::…}})")).toHaveValue(normCloze);

      await press(button(page, "Add blank card"), hasTouch);
      await expect(reviewHeading(page, 4)).toBeVisible();
      const blank = card(page, 4);
      await expect(field(blank, "Tags")).toHaveValue("algebra exam");
      await expect(blank.getByRole("note")).toHaveText("Fill in both the front and the back.");
      await press(button(page, "Export Basic (2)"), hasTouch);
      await expect(page.getByRole("status")).toHaveText("Card 4: Fill in both the front and the back.");
      await field(blank, "Front / question").fill("Q");
      await field(blank, "Back / answer").fill("Line 1\nLine 2 <b>&</b>");
      await expect(blank.getByRole("note")).toHaveCount(0);

      await field(page, "Tags (comma or space separated)").fill("final");
      await press(button(page, "Apply tags to all"), hasTouch);
      await expect(field(card(page, 1), "Tags")).toHaveValue("algebra groups final");
      await expect(field(blank, "Tags")).toHaveValue("algebra exam final");

      expect(await exportTsv(page, "Export Basic (2)", hasTouch)).toEqual({
        name: "algebra-1-groups-basic.txt",
        text: tsv("Basic", "Algebra 1: Groups", [
          "What is a group? (1)\tClosure and associativity.\talgebra groups final",
          "Q\tLine 1<br>Line 2 &lt;b&gt;&amp;&lt;/b&gt;\talgebra exam final",
        ]),
      });
      await expect(page.getByRole("status")).toHaveText("Exported 2 basic cards.");
      expect(await exportTsv(page, "Export Cloze (2)", hasTouch)).toEqual({
        name: "algebra-1-groups-cloze.txt",
        text: tsv("Cloze", "Algebra 1: Groups", [
          String.raw`Every {{c1::norm}} is \(\|x\| \ge 0\).` + `\t${normTsv}\talgebra exam final`,
          "A group has an {{c1::identity}} element.\t\talgebra exam final",
        ]),
      });
      await expect(page.getByRole("status")).toHaveText("Exported 2 cloze cards.");

      const apkgDownload = page.waitForEvent("download");
      await press(button(page, "Export .apkg (4)"), hasTouch);
      const apkgFile = await apkgDownload;
      expect(apkgFile.suggestedFilename()).toBe("algebra-1-groups.apkg");
      const apkgBytes = await readFile(await apkgFile.path());
      expect(apkgBytes[0]).toBe(0x50);
      expect(apkgBytes[1]).toBe(0x4b);
      await expect(page.getByRole("status")).toHaveText("Exported 4 cards to .apkg.");
    });

    test("previews math safely with KaTeX and exports Anki math delimiters", async ({ page, hasTouch }) => {
      const dialogs: string[] = [];
      page.on("dialog", (dialog) => {
        dialogs.push(dialog.message());
        void dialog.dismiss().catch(() => undefined);
      });
      await openTool(page);
      await page.locator("#anki-source").fill("Every norm satisfies $x^2 \\ge 0$.");
      await press(button(page, "Suggest cards"), hasTouch);
      const only = card(page, 1);
      const preview = only.getByRole("group", { name: "Math preview 1", exact: true });
      await expect(preview.locator(".katex")).toHaveCount(2);

      await field(only, "Front / question").fill("Norm?");
      await field(only, "Back / answer").fill(mathBack);
      await expect(preview.locator(".katex")).toHaveCount(3);
      await expect(preview.locator(".katex-display .katex")).toHaveCount(1);
      // trust: false keeps \href from becoming a link; raw HTML in the text stays inert, escaped text.
      await expect(preview.locator("a, [href], img, script")).toHaveCount(0);
      await expect(preview).toContainText("<img src=x onerror=alert(1)>");

      expect(await exportTsv(page, "Export Basic (1)", hasTouch)).toEqual({
        name: "deck-basic.txt",
        text: tsv("Basic", "Imported", [`Norm?\t${mathBackTsv}\t`]),
      });

      await only.getByRole("combobox", { name: "Card type 1", exact: true }).selectOption("cloze");
      await expect(only.getByRole("note")).toHaveText("Cloze needs at least one {{c1::…}} deletion.");
      await expect(button(page, "Export Basic (0)")).toBeDisabled();
      await field(only, "Cloze text ({{c1::…}})").fill("{{c1::$x^2$}} is nonnegative");
      await expect(only.getByRole("note")).toHaveCount(0);
      await expect(preview.locator(".katex")).toHaveCount(4);
      expect(await exportTsv(page, "Export Cloze (1)", hasTouch)).toEqual({
        name: "deck-cloze.txt",
        text: tsv("Cloze", "Imported", [String.raw`{{c1::\(x^2\)}} is nonnegative` + `\t${mathBackTsv}\t`]),
      });
      expect(dialogs).toEqual([]);
    });

    test("keeps long words and formulas inside the viewport with touch-sized controls", async ({ page, hasTouch }) => {
      await openTool(page);
      await page.locator("#anki-source").fill(wideSource);
      await press(button(page, "Suggest cards"), hasTouch);
      await expect(reviewHeading(page, 4)).toBeVisible();
      // A suggestion previews both the question ("Explain: …") and answer, not just the answer.
      const preview = card(page, 2).getByRole("group", { name: "Math preview 2", exact: true });
      await expect(preview.locator(".katex-display")).toHaveCount(2);
      await expect(preview.locator(".katex-display > .katex > .katex-html")).toHaveCount(2);
      await press(card(page, 1).getByText("Original passage", { exact: true }), hasTouch);
      await expect(card(page, 1).locator("details p")).toHaveText("VeryLongUnbrokenWord".repeat(20));
      expect(await layoutReport(page)).toEqual({ pageOverflow: 0, outside: [], small: [] });
    });

    test("has no serious axe violations with cards, notes, alerts and wide math", async ({ page, hasTouch }) => {
      await openTool(page);
      await page.locator("#anki-source").fill(wideSource);
      await press(button(page, "Suggest cards"), hasTouch);
      await expect(reviewHeading(page, 4)).toBeVisible();
      await card(page, 4).getByRole("combobox", { name: "Card type 4", exact: true }).selectOption("cloze");
      await expect(card(page, 4).getByRole("note")).toBeVisible();
      await press(button(card(page, 1), "Make Cloze"), hasTouch);
      await expect(card(page, 1).getByRole("alert")).toBeVisible();
      await press(card(page, 1).getByText("Original passage", { exact: true }), hasTouch);
      await expect(card(page, 1).locator("details p")).toBeVisible();
      expect(await seriousAxeViolations(page)).toEqual([]);
    });

    test("language switch keeps the saved draft in both directions", async ({ page, hasTouch }) => {
      await openTool(page);
      await field(page, "Deck name").fill("Algebra");
      await page.locator("#anki-source").fill(markdown);
      await press(button(page, "Suggest cards"), hasTouch);
      await field(card(page, 1), "Front / question").fill("Edited front");
      // Autosave is debounced with no visible indicator, so wait until IndexedDB holds the edit.
      await expect.poll(() => storedSummary(page)).toEqual({
        source: markdown,
        deck: "Algebra",
        fronts: ["Edited front", "Explain: A group has an identity element.", `Explain: ${normPassage}`],
      });

      await press(page.getByRole("group", { name: "Language", exact: true }).getByRole("link", { name: "CZ", exact: true }), hasTouch);
      await expect(page).toHaveURL(pathPattern(`${basePath}/cs/tools/anki/`));
      await expect(page.locator("html")).toHaveAttribute("lang", "cs");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Generátor kartiček Anki");
      await expect(reviewHeading(page, 3, true)).toBeVisible();
      await expect(field(page, "Název balíčku")).toHaveValue("Algebra");
      await expect(page.locator("#anki-source")).toHaveValue(markdown);
      await expect(field(card(page, 1, true), "Přední strana / otázka")).toHaveValue("Edited front");

      await field(card(page, 2, true), "Přední strana / otázka").fill("Upravená otázka");
      await expect.poll(async () => (await storedSummary(page))?.fronts[1]).toBe("Upravená otázka");
      await press(page.getByRole("group", { name: "Jazyk", exact: true }).getByRole("link", { name: "EN", exact: true }), hasTouch);
      await expect(page).toHaveURL(pathPattern(`${basePath}/en/tools/anki/`));
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(reviewHeading(page, 3)).toBeVisible();
      await expect(field(card(page, 1), "Front / question")).toHaveValue("Edited front");
      await expect(field(card(page, 2), "Front / question")).toHaveValue("Upravená otázka");
      await expect(field(page, "Deck name")).toHaveValue("Algebra");
    });
  });
}

test.describe("Czech Anki generator at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });

  test("keeps Czech controls and messages inside the viewport and touch-sized", async ({ page }) => {
    await openTool(page, "cs");
    await page.locator("#anki-source").fill(wideSource);
    await button(page, "Navrhnout kartičky").tap();
    await expect(reviewHeading(page, 4, true)).toBeVisible();
    await card(page, 4, true).getByRole("combobox", { name: "Typ kartičky 4", exact: true }).selectOption("cloze");
    await expect(card(page, 4, true).getByRole("note")).toHaveText("Cloze potřebuje alespoň jednu výpustku {{c1::…}}.");
    await button(card(page, 1, true), "Vytvořit Cloze").tap();
    await expect(card(page, 1, true).getByRole("alert")).toHaveText("Text musí být obsažen v odpovědi.");
    await card(page, 1, true).getByText("Původní pasáž", { exact: true }).tap();
    await expect(card(page, 1, true).locator("details p")).toBeVisible();
    expect(await layoutReport(page)).toEqual({ pageOverflow: 0, outside: [], small: [] });

    // Negative controls: a visible clipped formula must fail, even if it has the MathML class.
    await page.evaluate(() => {
      const root = document.querySelector(".anki-tool")!;
      for (const className of ["katex-html", "katex-mathml"]) {
        const parent = document.createElement("span");
        parent.className = className;
        parent.dataset.ankiLayoutProbe = "";
        parent.style.cssText = "position:fixed;left:0;top:0;width:10px;height:10px;overflow:hidden";
        const child = document.createElement("span");
        child.textContent = `visible-${className}`;
        child.style.cssText = "display:block;width:50px;height:10px";
        parent.append(child);
        root.append(parent);
      }
    });
    try {
      const report = await layoutReport(page);
      expect(report.outside.some((entry) => entry.includes("visible-katex-html"))).toBe(true);
      expect(report.outside.some((entry) => entry.includes("visible-katex-mathml"))).toBe(true);
    } finally {
      await page.locator("[data-anki-layout-probe]").evaluateAll((elements) => elements.forEach((element) => element.remove()));
    }
  });
});

test("Czech draft is restored after reload, survives a damaged record and can be deleted", async ({ page }) => {
  await openTool(page, "cs");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Generátor kartiček Anki");
  await field(page, "Název balíčku").fill("Lineární algebra");
  await page.locator("#anki-source").fill(markdown);
  await expect(page.getByText("3 pasáží", { exact: true })).toBeVisible();
  await expect(page.getByText("Vybráno 3", { exact: true })).toBeVisible();
  await button(page, "Navrhnout kartičky").click();
  await expect(page.getByRole("status")).toHaveText("Vytvořeno 3 návrhů pomocí průhledných pravidel. Každý návrh zkontrolujte a upravte.");
  await field(card(page, 1, true), "Přední strana / otázka").fill("Co je grupa?");
  await expect.poll(() => storedSummary(page)).toEqual({
    source: markdown,
    deck: "Lineární algebra",
    fronts: ["Co je grupa?", "Explain: A group has an identity element.", `Explain: ${normPassage}`],
  });

  await page.reload();
  await expect(page.locator("#anki-source")).toBeEnabled();
  await expect(page.getByRole("status")).toHaveText("Obnoven byl místní koncept.");
  await expect(field(page, "Název balíčku")).toHaveValue("Lineární algebra");
  await expect(page.locator("#anki-source")).toHaveValue(markdown);
  await expect(page.getByText("Vybráno 3", { exact: true })).toBeVisible();
  await expect(reviewHeading(page, 3, true)).toBeVisible();
  await expect(field(card(page, 1, true), "Přední strana / otázka")).toHaveValue("Co je grupa?");

  expect(await answerDialogs(page, false, () => button(page, "Navrhnout kartičky").click()))
    .toEqual(["confirm: Nahradit stávající kartičky novými návrhy? Vaše úpravy se ztratí."]);
  await expect(field(card(page, 1, true), "Přední strana / otázka")).toHaveValue("Co je grupa?");

  expect(await exportTsv(page, "Exportovat Basic (3)")).toEqual({
    name: "linearni-algebra-basic.txt",
    text: tsv("Basic", "Lineární algebra", [
      "Co je grupa?\t\"# Groups\"\t",
      "Explain: A group has an identity element.\tA group has an identity element.\t",
      `Explain: ${normTsv}\t${normTsv}\t`,
    ]),
  });
  await expect(page.getByRole("status")).toHaveText("Exportováno 3 kartiček typu basic.");

  // Corrupt the record from a page without the tool, so no pending autosave can overwrite it.
  await page.goto("cs/");
  const damaged = { id: "current-draft", source: 1, cards: "broken" };
  await writeStoredDraft(page, damaged);
  expect(await readStoredDraft(page)).toEqual(damaged);
  expect(await storedSummary(page)).toBeNull();
  await openTool(page, "cs");
  await expect(page.getByRole("status")).toHaveText("Uložený místní koncept je poškozený a byl ignorován. Nový koncept jej nahradí.");
  await expect(page.locator("#anki-source")).toHaveValue("");
  await expect(field(page, "Název balíčku")).toHaveValue("");
  await expect(page.getByRole("article", { name: /^Kartička \d+$/ })).toHaveCount(0);
  await expect(reviewHeading(page, 0, true)).toBeVisible();
  await page.locator("#anki-source").fill("Nový text");
  await expect.poll(() => storedSummary(page)).toEqual({ source: "Nový text", deck: "", fronts: [] });

  const deleteDraft = button(page, "Smazat koncept");
  const deletePrompt = "confirm: Smazat místní koncept a všechny kartičky?";
  expect(await answerDialogs(page, false, () => deleteDraft.click())).toEqual([deletePrompt]);
  await expect(page.locator("#anki-source")).toHaveValue("Nový text");
  expect(await answerDialogs(page, true, () => deleteDraft.click())).toEqual([deletePrompt]);
  await expect(page.getByRole("status")).toHaveText("Koncept byl smazán.");
  await expect(page.locator("#anki-source")).toHaveValue("");
  await expect.poll(() => readStoredDraft(page)).toBeNull();
});

test("uploaded Markdown is split into selectable passages and unsupported files are rejected", async ({ page }) => {
  await openTool(page);
  await page.locator("#anki-file").setInputFiles({ name: "notes.md", mimeType: "text/markdown", buffer: Buffer.from(`\uFEFF${markdown}`) });
  await expect(page.getByRole("status")).toHaveText("Loaded 3 passages. Select which to turn into cards.");
  await expect(page.locator("#anki-source")).toHaveValue(markdown);
  const firstPassage = page.getByRole("group", { name: "2. Select passages", exact: true }).getByRole("checkbox", { name: "1. # Groups", exact: true });
  await expect(firstPassage).toBeChecked();
  await firstPassage.uncheck();
  await button(page, "Suggest cards").click();
  await expect(reviewHeading(page, 2)).toBeVisible();
  await expect(field(card(page, 1), "Back / answer")).toHaveValue("A group has an identity element.");

  await page.locator("#anki-file").setInputFiles({ name: "notes.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
  await expect(page.getByRole("status")).toHaveText("Only PDF, TEX, TXT and MD files are supported.");
  await expect(reviewHeading(page, 2)).toBeVisible();
  await expect(page.locator("#anki-source")).toHaveValue(markdown);

  // Loading another file over reviewed cards must ask first; cancelling keeps the cards and the source.
  const replacement = "# Rings\n\nA ring has two operations.\n";
  const upload = () => page.locator("#anki-file").setInputFiles({ name: "rings.md", mimeType: "text/markdown", buffer: Buffer.from(replacement) });
  const dismissed = await answerDialogs(page, false, upload);
  expect(dismissed).toEqual(["confirm: Load a new file and remove the current cards? Your edits will be lost."]);
  await expect(reviewHeading(page, 2)).toBeVisible();
  await expect(page.locator("#anki-source")).toHaveValue(markdown);
  const accepted = await answerDialogs(page, true, upload);
  expect(accepted).toHaveLength(1);
  await expect(page.getByRole("status")).toHaveText("Loaded 2 passages. Select which to turn into cards.");
  await expect(page.locator("#anki-source")).toHaveValue(replacement);
  await expect(reviewHeading(page, 0)).toBeVisible();
});

test("uploaded TeX turns theorem-like environments into typed cards", async ({ page }) => {
  await openTool(page);
  await page.locator("#anki-file").setInputFiles({ name: "groups.tex", mimeType: "text/x-tex", buffer: Buffer.from(tex) });
  await expect(page.getByRole("status")).toHaveText("Loaded 3 passages. Select which to turn into cards.");
  await button(page, "Suggest cards").click();
  await expect(reviewHeading(page, 3)).toBeVisible();
  await expect(field(card(page, 2), "Front / question")).toHaveValue("State the definition.");
  await expect(field(card(page, 2), "Back / answer")).toHaveValue("A group is a set with an associative operation, an identity and inverses.");
  await expect(field(card(page, 2), "Tags")).toHaveValue("definition");
  await expect(field(card(page, 3), "Front / question")).toHaveValue("State the theorem.");
  await expect(field(card(page, 3), "Tags")).toHaveValue("theorem");
});

test("reads a small text PDF through the PDF.js worker served under the base path", async ({ page, request }) => {
  const worker = await request.get("pdf.worker.min.mjs");
  expect(worker.ok()).toBe(true);
  expect(worker.headers()["content-type"]).toMatch(/javascript/);

  await openTool(page);
  await page.locator("#anki-file").setInputFiles({ name: "groups.pdf", mimeType: "application/pdf", buffer: textPdf("Groups have identity elements") });
  // Starting the PDF.js worker can take longer than the default expect timeout on CI.
  await expect(page.getByRole("status")).toHaveText(/^Loaded 1 passages?\. Select which to turn into cards\.$/, { timeout: 15_000 });
  await expect(page.locator("#anki-source")).toHaveValue(/Groups\s+have\s+identity\s+elements/);
  await button(page, "Suggest cards").click();
  await expect(field(card(page, 1), "Back / answer")).toHaveValue(/^Groups\s+have\s+identity\s+elements$/);
});

test("reports PDFs without text and unreadable PDFs", async ({ page }) => {
  await openTool(page);
  await page.locator("#anki-file").setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: textPdf("") });
  await expect(page.getByRole("status")).toHaveText("The PDF contains no extractable text. OCR for scans is not supported.", { timeout: 15_000 });
  await page.locator("#anki-file").setInputFiles({ name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
  await expect(page.getByRole("status")).toHaveText("The PDF could not be read. It may be damaged or password protected.", { timeout: 15_000 });
  await expect(page.locator("#anki-source")).toHaveValue("");
  await expect(page.getByText("0 passages", { exact: true })).toBeVisible();
});
