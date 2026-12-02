import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";

const viewports = [
  { name: "desktop", size: { width: 1280, height: 800 }, mobile: false },
  { name: "320px phone", size: { width: 320, height: 640 }, mobile: true },
  { name: "375px phone", size: { width: 375, height: 667 }, mobile: true },
  { name: "390px phone", size: { width: 390, height: 844 }, mobile: true },
];

/** The empty-state text renders only after hydration and the IndexedDB load; typing before hydration would be lost. */
async function openWallet(page: Page, locale: "en" | "cs" = "en") {
  await page.goto(`${locale}/tools/loyalty/`);
  await expect(page.getByText(locale === "en" ? "No cards yet" : "Zatím žádné karty")).toBeVisible();
}

// Next.js adds its own (empty) role="alert" route announcer outside <main>.
const alert = (page: Page) => page.getByRole("main").getByRole("alert");

async function addCard(page: Page, name: string, format: string, code: string) {
  await page.getByLabel(/Business name|Název obchodu/).fill(name);
  await page.getByLabel(/Code type|Typ kódu/).selectOption(format);
  await page.getByLabel(/Code number|Číslo \/ obsah/).fill(code);
  await page.getByRole("button", { name: /Save card|Uložit kartu/ }).click();
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    containers: [...document.querySelectorAll<HTMLElement>(".ls-tool .field, .ls-dialog, .ls-code")]
      .filter((element) => element.scrollWidth > element.clientWidth)
      .map((element) => ({ className: element.className, overflow: element.scrollWidth - element.clientWidth })),
  }));
  expect(overflow).toEqual({ page: 0, containers: [] });
}

async function expectReadableCode(code: Locator, viewportWidth: number) {
  await expect.poll(() => code.evaluate((element) => {
    if (element instanceof HTMLImageElement && !element.complete) return Infinity;
    if (element instanceof HTMLCanvasElement && element.width === 300 && element.height === 150) return Infinity;
    const width = element instanceof HTMLImageElement ? element.naturalWidth : (element as HTMLCanvasElement).width;
    const height = element instanceof HTMLImageElement ? element.naturalHeight : (element as HTMLCanvasElement).height;
    if (!width || !height) return Infinity;
    const box = element.getBoundingClientRect();
    return Math.abs((box.width / box.height) / (width / height) - 1);
  }), { message: "Code keeps its intrinsic aspect ratio" }).toBeLessThan(0.01);
  const box = await code.boundingBox();
  const viewportHeight = code.page().viewportSize()!.height;
  expect(box!.width).toBeGreaterThan(Math.min(viewportWidth, viewportHeight * 0.7, 560) * 0.6);
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewportWidth);
  const frame = await code.evaluate((element) => {
    const preview = element.closest(".ls-code")!;
    const box = preview.getBoundingClientRect();
    const style = getComputedStyle(preview);
    return {
      left: box.left + parseFloat(style.paddingLeft),
      right: box.right - parseFloat(style.paddingRight),
      top: box.top + parseFloat(style.paddingTop),
      bottom: box.bottom - parseFloat(style.paddingBottom),
    };
  });
  expect(box!.x).toBeGreaterThanOrEqual(frame.left - 1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(frame.right + 1);
  expect(box!.y).toBeGreaterThanOrEqual(frame.top - 1);
  expect(box!.y + box!.height).toBeLessThanOrEqual(frame.bottom + 1);
}

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations
    .filter((violation) => violation.impact === "critical" || violation.impact === "serious")
    .map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }));
}

for (const viewport of viewports) {
  test.describe(`loyalty wallet — ${viewport.name}`, () => {
    test.use(viewport.mobile ? { viewport: viewport.size, isMobile: true, hasTouch: true } : { viewport: viewport.size });

    test("validates, saves, shows full-screen code, favorites, filters and deletes", async ({ page }) => {
      await openWallet(page);
      await expect(page.getByRole("heading", { name: "Loyalty card wallet" })).toBeVisible();
      const nameInput = page.getByLabel("Business name");
      const codeInput = page.getByLabel(/Code number/);

      await addCard(page, "Bad EAN", "EAN13", "4006381333932");
      await expect(alert(page)).toContainText("EAN-13 requires 13 digits");
      await expect(codeInput).toHaveAttribute("aria-invalid", "true");
      await expect(nameInput).toHaveValue("Bad EAN");
      await expect(codeInput).toHaveValue("4006381333932");

      await page.getByLabel("Code type").selectOption("EAN8");
      await expect(alert(page)).toHaveCount(0);
      await expect(codeInput).toHaveValue("4006381333932");
      await codeInput.fill("12345671");
      await page.getByRole("button", { name: "Save card" }).click();
      await expect(alert(page)).toContainText("EAN-8 requires 8 digits");
      await expect(nameInput).toHaveValue("Bad EAN");

      await codeInput.fill("96385074");
      await page.getByRole("button", { name: "Save card" }).click();
      await expect(page.getByRole("status")).toContainText("Card saved");
      await expect(alert(page)).toHaveCount(0);
      await expect(nameInput).toHaveValue("");
      await expect(page.getByText("No category · EAN-8")).toBeVisible();
      await addCard(page, "Qr Shop", "QR", "https://example.test/member/1");
      await expect(page.getByRole("heading", { name: "Qr Shop" })).toBeVisible();

      const show = page.getByRole("button", { name: "Show code: Bad EAN" });
      await show.click();
      const dialog = page.getByRole("dialog", { name: "Bad EAN" });
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAttribute("aria-modal", "true");
      const close = dialog.getByRole("button", { name: "Close" });
      await expect(close).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(close).toBeFocused();
      const barcode = dialog.getByRole("img", { name: "Bad EAN barcode: 96385074" });
      await expect(barcode).toBeVisible();
      await expectReadableCode(barcode, viewport.size.width);
      if (viewport.mobile) {
        const frame = await dialog.boundingBox();
        expect(frame!.width).toBeGreaterThanOrEqual(viewport.size.width - 1);
        expect(frame!.height).toBeGreaterThanOrEqual(viewport.size.height - 1);
      }
      await expectNoHorizontalOverflow(page);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(show).toBeFocused();

      const showQr = page.getByRole("button", { name: "Show code: Qr Shop" });
      await showQr.click();
      const qrDialog = page.getByRole("dialog", { name: "Qr Shop" });
      const qr = qrDialog.getByRole("img", { name: "Qr Shop QR code" });
      await expect(qr).toBeVisible();
      await expectReadableCode(qr, viewport.size.width);
      const closeQr = qrDialog.getByRole("button", { name: "Close" });
      if (viewport.mobile) await closeQr.tap();
      else await closeQr.click();
      await expect(qrDialog).toBeHidden();
      await expect(showQr).toBeFocused();

      await page.getByRole("button", { name: "Add favorite: Qr Shop" }).click();
      const unfavorite = page.getByRole("button", { name: "Remove favorite: Qr Shop" });
      await expect(unfavorite).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByRole("list", { name: "Saved cards" }).getByRole("heading").first()).toHaveText("Qr Shop");
      await page.reload();
      await expect(unfavorite).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByRole("button", { name: "Add favorite: Bad EAN" })).toHaveAttribute("aria-pressed", "false");

      await page.getByLabel("Favorites only").check();
      await expect(page.getByRole("heading", { name: "Bad EAN" })).toBeHidden();
      await expect(page.getByRole("heading", { name: "Qr Shop" })).toBeVisible();
      await page.getByLabel("Favorites only").uncheck();
      await page.getByLabel("Search").fill("member/1");
      await expect(page.getByRole("heading", { name: "Bad EAN" })).toBeHidden();
      await page.getByLabel("Search").fill("no such card");
      await expect(page.getByText("No cards match.")).toBeVisible();
      await page.getByLabel("Search").fill("");
      await expect(page.getByRole("heading", { name: "Bad EAN" })).toBeVisible();

      await page.getByRole("button", { name: "Delete: Bad EAN" }).click();
      const confirm = page.getByRole("group", { name: "Delete card: Bad EAN" });
      await expect(confirm).toContainText("Delete this card?");
      await confirm.getByRole("button", { name: "Yes, delete" }).click();
      await expect(page.getByRole("heading", { name: "Bad EAN" })).toBeHidden();
      await expect(page.getByRole("status")).toHaveText("Card deleted.");
      await expect(page.getByRole("status")).toBeFocused();
      await page.reload();
      await expect(page.getByRole("heading", { name: "Qr Shop" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Bad EAN" })).toBeHidden();
      await expectNoHorizontalOverflow(page);
    });

    test("edits a card in place and keeps its favorite state", async ({ page }) => {
      await openWallet(page);
      await addCard(page, "Corner", "CODE128", "CRN-1");
      await page.getByRole("button", { name: "Add favorite: Corner" }).click();
      await expect(page.getByRole("button", { name: "Remove favorite: Corner" })).toBeVisible();

      await page.getByRole("button", { name: "Edit: Corner" }).click();
      await expect(page.getByRole("heading", { name: "Edit card" })).toBeVisible();
      const nameInput = page.getByLabel("Business name");
      await expect(nameInput).toBeFocused();
      await expect(nameInput).toHaveValue("Corner");
      await expect(page.getByLabel("Code type")).toHaveValue("CODE128");
      await expect(page.getByLabel(/Code number/)).toHaveValue("CRN-1");
      await nameInput.fill("Corner Market");
      await page.getByLabel("Code type").selectOption("EAN13");
      await page.getByLabel(/Code number/).fill("4006381333931");
      await page.getByRole("button", { name: "Save card" }).click();

      await expect(page.getByRole("heading", { name: "Add a card" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Remove favorite: Corner Market" })).toHaveAttribute("aria-pressed", "true");
      await expect(page.getByRole("list", { name: "Saved cards" }).getByRole("listitem")).toHaveCount(1);
      await page.reload();
      await expect(page.getByRole("button", { name: "Show code: Corner Market" })).toBeVisible();
      await expect(page.getByText("No category · EAN-13")).toBeVisible();
    });

    for (const locale of ["en", "cs"] as const) test(`${locale}: touch targets are at least 44px and long names do not overflow`, async ({ page }) => {
      const longName = "Hypermarket".repeat(9);
      await openWallet(page, locale);
      await expectNoHorizontalOverflow(page);
      await addCard(page, longName, "CODE128", "ABC123");
      const show = page.getByRole("button", { name: `${locale === "en" ? "Show code" : "Zobrazit kód"}: ${longName}` });
      await expect(show).toBeVisible();
      await expectNoHorizontalOverflow(page);
      for (const button of await page.getByRole("main").getByRole("button").all()) {
        const box = await button.boundingBox();
        if (box) expect(box.height, await button.innerText()).toBeGreaterThanOrEqual(43.5);
      }

      await show.click();
      const dialog = page.getByRole("dialog");
      const close = dialog.getByRole("button", { name: /Close|Zavřít/ });
      await expect(close).toBeVisible();
      const closeBox = await close.boundingBox();
      expect(closeBox!.height).toBeGreaterThanOrEqual(43.5);
      expect(closeBox!.x).toBeGreaterThanOrEqual(0);
      expect(closeBox!.x + closeBox!.width).toBeLessThanOrEqual(viewport.size.width);
      await expectReadableCode(dialog.getByRole("img"), viewport.size.width);
      await expectNoHorizontalOverflow(page);
      await close.click();
      await addCard(page, `${longName}Q`, "QR", "https://example.test/member/long-name");
      await page.getByRole("button", { name: `${locale === "en" ? "Show code" : "Zobrazit kód"}: ${longName}Q` }).click();
      await expect(dialog.getByRole("img")).toBeVisible();
      await expectReadableCode(dialog.getByRole("img"), viewport.size.width);
      await expectNoHorizontalOverflow(page);
    });

    test("exports, deletes and re-imports cards; merge skips duplicates; replace and bad files", async ({ page }) => {
      await openWallet(page);
      await addCard(page, "Exported", "CODE128", "EXP-1");
      await expect(page.getByRole("status")).toContainText("Card saved");
      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Export visible cards" }).click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe("loyalty-cards.json");
      const exported = await readFile(await download.path());
      expect(JSON.parse(exported.toString("utf8"))).toMatchObject({ format: "loyalty-cards", version: 1, cards: [{ name: "Exported", code: "EXP-1", format: "CODE128", favorite: false }] });

      await page.getByRole("button", { name: "Delete: Exported" }).click();
      await page.getByRole("button", { name: "Yes, delete" }).click();
      await expect(page.getByText("No cards yet")).toBeVisible();

      const confirm = page.getByRole("group", { name: "Import confirmation" });
      await page.getByLabel("Import JSON").setInputFiles({ name: "loyalty-cards.json", mimeType: "application/json", buffer: exported });
      await expect(confirm).toContainText("Read 1 cards; 0 possible duplicates.");
      await expectNoHorizontalOverflow(page);
      await confirm.getByRole("button", { name: "Merge (skip duplicates)" }).click();
      await expect(page.getByRole("heading", { name: "Exported" })).toBeVisible();
      await expect(page.getByRole("status")).toContainText("Import complete");
      await expect(confirm).toBeHidden();

      await page.getByLabel("Import JSON").setInputFiles({ name: "cards.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "loyalty-cards", version: 1, cards: [{ id: "x1", name: "Imported", code: "IMP-1", format: "CODE128" }, { id: "x2", name: "Dup", code: "EXP-1", format: "CODE128" }] })) });
      await expect(confirm).toContainText("Read 2 cards; 1 possible duplicates.");
      await confirm.getByRole("button", { name: "Merge (skip duplicates)" }).click();
      await expect(page.getByRole("heading", { name: "Imported" })).toBeVisible();
      await expect(page.getByRole("list", { name: "Saved cards" }).getByRole("listitem")).toHaveCount(2);
      await expect(page.getByRole("heading", { name: "Dup" })).toBeHidden();

      await page.getByLabel("Import JSON").setInputFiles({ name: "only.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "loyalty-cards", version: 1, cards: [{ id: "x3", name: "Only", code: "ONLY-1", format: "CODE128" }] })) });
      await confirm.getByRole("button", { name: "Replace all" }).click();
      await expect(confirm).toContainText("Replace will delete the existing cards");
      await confirm.getByRole("button", { name: "Yes, replace" }).click();
      await expect(page.getByRole("list", { name: "Saved cards" }).getByRole("listitem")).toHaveCount(1);
      await expect(page.getByRole("heading", { name: "Only" })).toBeVisible();
      await expect(page.getByRole("status")).toContainText("Import complete");

      await page.getByLabel("Import JSON").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{nope") });
      await expect(page.getByRole("status")).toContainText("Invalid card file");
      await expect(confirm).toBeHidden();
    });
  });
}

test.describe("loyalty wallet — landscape phone", () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

  test("barcode and QR fit the short height without stretching or clipping", async ({ page }) => {
    await openWallet(page);
    for (const format of ["EAN8", "QR"] as const) {
      await addCard(page, format, format, format === "EAN8" ? "96385074" : "https://example.test/member/1");
      await page.getByRole("button", { name: `Show code: ${format}`, exact: true }).click();
      const dialog = page.getByRole("dialog", { name: format, exact: true });
      const code = dialog.getByRole("img");
      await expect(code).toBeVisible();
      await expectReadableCode(code, 844);
      const box = await code.boundingBox();
      expect(box!.height).toBeLessThanOrEqual(390 * 0.7 + 1);
      await expectNoHorizontalOverflow(page);
      await dialog.getByRole("button", { name: "Close", exact: true }).click();
    }
  });
});

test("Czech wallet: localized validation and import errors, no Czech left after switching to English", async ({ page }) => {
  await openWallet(page, "cs");
  await expect(page.getByRole("heading", { name: "Peněženka věrnostních karet" })).toBeVisible();
  await addCard(page, "Obchod", "EAN8", "12345671");
  await expect(alert(page)).toContainText("EAN-8 vyžaduje 8 číslic");
  await page.getByLabel("Importovat JSON").setInputFiles({ name: "other.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "other", version: 1, cards: [] })) });
  await expect(page.getByRole("status")).toHaveText("Neplatný soubor karet.");

  await openWallet(page, "en");
  await expect(page.getByRole("heading", { name: "Loyalty card wallet" })).toBeVisible();
  await expect(alert(page)).toHaveCount(0);
  await expect(page.getByText("vyžaduje")).toHaveCount(0);
});

test("populated wallet, validation error, confirmation and code dialog have no serious WCAG A/AA violations", async ({ page }) => {
  await openWallet(page);
  await addCard(page, "Axe Market", "EAN13", "4006381333931");
  await page.getByRole("button", { name: "Add favorite: Axe Market" }).click();
  await expect(page.getByRole("button", { name: "Remove favorite: Axe Market" })).toBeVisible();
  await page.getByRole("button", { name: "Delete: Axe Market" }).click();
  await expect(page.getByRole("group", { name: "Delete card: Axe Market" })).toBeVisible();
  await addCard(page, "Broken", "EAN8", "12345671");
  await expect(alert(page)).toContainText("EAN-8 requires");
  const pageViolations = await seriousViolations(page);

  await page.getByRole("button", { name: "Show code: Axe Market" }).click();
  await expect(page.getByRole("dialog").getByRole("img", { name: "Axe Market barcode: 4006381333931" })).toBeVisible();
  const dialogViolations = await seriousViolations(page);
  expect({ page: pageViolations, dialog: dialogViolations }).toEqual({ page: [], dialog: [] });
});
