import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Buffer } from "node:buffer";

async function openScratchpad(page: import("@playwright/test").Page, locale: "en" | "cs" = "en") {
  await page.goto(`${locale}/tools/scratchpad/`);
  const empty = page.getByText(locale === "en" ? "No saved notes yet." : "Zatím žádné uložené poznámky.");
  const list = page.getByRole("list", { name: locale === "en" ? "Notes list" : "Seznam poznámek" });
  await expect(empty.or(list)).toBeVisible();
}

for (const viewport of [
  { name: "desktop", size: { width: 1280, height: 800 }, mobile: false },
  { name: "320px phone", size: { width: 320, height: 640 }, mobile: true },
]) {
  test.describe(`scratchpad — ${viewport.name}`, () => {
    test.use(viewport.mobile ? { viewport: viewport.size, isMobile: true, hasTouch: true } : { viewport: viewport.size });

    test("previews Markdown and KaTeX safely, saves, imports/exports and sends to Anki studio", async ({ page }) => {
      test.slow();
      const dialogs: string[] = [];
      page.on("dialog", (dialog) => {
        dialogs.push(dialog.message());
        void dialog.dismiss().catch(() => undefined);
      });

      await openScratchpad(page);
      await page.getByLabel("Note title").fill("Norms");
      await page.getByLabel("Tags (space or comma separated)").fill("algebra");
      await page.getByLabel("Markdown / TeX source").fill(
        "# Inner product\n\nEvery norm satisfies $x^2 \\ge 0$ and <img src=x onerror=alert(1)>.\n\n$$\\sum_{i=1}^n i$$",
      );

      const preview = page.getByRole("region", { name: "Note preview" });
      await expect(preview.getByRole("heading", { name: "Inner product" })).toBeVisible();
      await expect(preview.locator(".katex")).toHaveCount(2);
      await expect(preview.locator("img, script")).toHaveCount(0);
      await expect(preview).toContainText("<img src=x onerror=alert(1)>");

      await page.getByRole("button", { name: "Save note" }).click();
      await expect(page.getByRole("status")).toHaveText("Note saved in this browser.");

      await page.reload();
      await expect(page.getByRole("list", { name: "Notes list" })).toContainText("Norms");
      await page.getByRole("button", { name: "Load", exact: true }).click();
      await expect(page.getByLabel("Note title")).toHaveValue("Norms");
      await expect(preview.locator(".katex")).toHaveCount(2);

      // Export .md
      const mdDownload = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download .md" }).click();
      const mdFile = await mdDownload;
      expect(mdFile.suggestedFilename()).toBe("norms.md");

      // Send to Anki studio cleanly
      await page.getByRole("button", { name: "Send to Anki studio" }).click();
      await expect(page).toHaveURL(/\/en\/tools\/anki\/$/);
      await expect(page.locator("#anki-source")).toBeEnabled();
      await expect(page.locator("#anki-source")).toHaveValue(/Every norm satisfies/);
      await expect(page.getByLabel("Deck name")).toHaveValue("Norms");
      await expect(page.getByLabel("Tags (comma or space separated)")).toHaveValue("algebra");
      await expect(page.getByRole("status")).toContainText("Loaded note from Scratchpad");
      await page.getByRole("button", { name: "Suggest cards" }).click();
      await expect(page.getByRole("heading", { name: /3\. Review cards \(3\)/ })).toBeVisible();

      // Sending a second note when Anki already has content asks instead of overwriting.
      await openScratchpad(page);
      await page.getByLabel("Note title").fill("Rings");
      await page.getByLabel("Markdown / TeX source").fill("A ring has two operations.");
      await page.getByRole("button", { name: "Send to Anki studio" }).click();
      await expect(page).toHaveURL(/\/en\/tools\/anki\/$/);
      const handoffDialog = page.getByRole("group", { name: "Note from Scratchpad" });
      await expect(handoffDialog).toBeVisible();
      await handoffDialog.getByRole("button", { name: "Replace source & clear cards" }).click();
      await expect(page.locator("#anki-source")).toHaveValue("A ring has two operations.");

      // Delete saved note with focus restoration
      await openScratchpad(page);
      await page.getByRole("button", { name: "Delete note: Norms" }).click();
      await page.getByRole("button", { name: "Yes, delete" }).click();
      await expect(page.getByRole("status")).toHaveText("Note deleted.");
      await expect(page.getByRole("status")).toBeFocused();
      await expect(page.getByText("No saved notes yet.")).toBeVisible();

      // Import .tex
      await page.getByLabel("Import .md / .tex").setInputFiles({
        name: "groups.tex",
        mimeType: "text/x-tex",
        buffer: Buffer.from("\\section{Groups}\n$a \\cdot e = a$"),
      });
      await expect(page.getByLabel("Note title")).toHaveValue("groups");
      await expect(preview.locator(".katex")).toHaveCount(1);

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(axe.violations.filter((v) => ["critical", "serious"].includes(v.impact ?? ""))).toEqual([]);
      expect(dialogs).toEqual([]);
    });
  });
}
