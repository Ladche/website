import { expect, test, type Page } from "@playwright/test";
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
async function openLists(page: Page, locale: "en" | "cs" = "en") {
  await page.goto(`${locale}/tools/lists/`);
  await expect(page.getByText(locale === "en" ? "Create your first list." : "Vytvořte svůj první seznam.")).toBeVisible();
}

// Next.js adds its own (empty) role="alert" route announcer outside <main>.
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const itemInput = (page: Page) => page.getByLabel(/^(Item|Položka)$/);
const activeOption = (page: Page) => page.getByLabel(/^(Active list|Aktivní seznam)$/).locator("option:checked");
const itemTexts = (page: Page) => page.getByRole("list", { name: /^(List items|Položky seznamu)$/ }).locator(".ls-item-text > span");

/** Waiting for the new list to become active also lets the item form reset for the new list before typing. */
async function createList(page: Page, name: string) {
  await page.getByLabel(/^(New list|Nový seznam)$/).fill(name);
  await page.getByRole("button", { name: /^(Create|Vytvořit)$/ }).click();
  await expect(activeOption(page)).toHaveText(name);
  await expect(page.getByLabel(/^(New list|Nový seznam)$/)).toHaveValue("");
}

async function addItem(page: Page, name: string) {
  await itemInput(page).fill(name);
  await itemInput(page).press("Enter");
  await expect(itemTexts(page).filter({ hasText: name })).toHaveCount(1);
  await expect(itemInput(page)).toHaveValue("");
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations
    .filter((violation) => violation.impact === "critical" || violation.impact === "serious")
    .map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }));
}

for (const viewport of viewports) {
  test.describe(`shopping lists — ${viewport.name}`, () => {
    test.use(viewport.mobile ? { viewport: viewport.size, isMobile: true, hasTouch: true } : { viewport: viewport.size });

    test("adds with Enter, checks, edits, reorders, filters, persists and removes", async ({ page }) => {
      await openLists(page);
      await expect(page.getByRole("heading", { name: "Shopping lists" })).toBeVisible();
      await createList(page, "Weekly");
      await expect(page.getByText("This list is empty. Add your first item.")).toBeVisible();

      await itemInput(page).press("Enter");
      await expect(alert(page)).toHaveText("Enter an item name.");
      await expect(itemInput(page)).toHaveAttribute("aria-invalid", "true");
      await expect(itemInput(page)).toBeFocused();
      await addItem(page, "Milk");
      await expect(alert(page)).toHaveCount(0);
      await expect(itemInput(page)).toBeFocused();
      await addItem(page, "Bread");
      await addItem(page, "Eggs");
      await expect(itemTexts(page)).toHaveText(["1 × Milk", "1 × Bread", "1 × Eggs"]);
      await expect(page.getByRole("button", { name: "Move up: Milk" })).toBeDisabled();
      await expect(page.getByRole("button", { name: "Move down: Eggs" })).toBeDisabled();

      await page.getByRole("button", { name: "Move up: Eggs" }).click();
      await expect(itemTexts(page)).toHaveText(["1 × Milk", "1 × Eggs", "1 × Bread"]);
      await page.getByRole("button", { name: "Move down: Milk" }).click();
      await expect(itemTexts(page)).toHaveText(["1 × Eggs", "1 × Milk", "1 × Bread"]);

      // The checkbox is controlled by stored data, so it flips only after the IndexedDB write; check() would reject that.
      const milkDone = page.getByRole("checkbox", { name: "Done: Milk" });
      if (viewport.mobile) await milkDone.tap();
      else await milkDone.click();
      await expect(milkDone).toBeChecked();
      await expect(page.getByTestId("list-summary")).toHaveText("1 of 3 done");

      await page.getByRole("button", { name: "Edit: Bread" }).click();
      await expect(page.getByRole("heading", { name: "Edit item" })).toBeVisible();
      await expect(itemInput(page)).toBeFocused();
      await expect(itemInput(page)).toHaveValue("Bread");
      await itemInput(page).fill("Rye bread");
      await page.getByLabel("Quantity").fill("2");
      await page.getByLabel("Price (optional)").fill("not a price");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(alert(page)).toHaveText("Enter a price such as 12.50, or leave it empty.");
      await expect(itemInput(page)).toHaveValue("Rye bread");
      await expect(page.getByLabel("Price (optional)")).toHaveValue("not a price");
      await page.getByLabel("Price (optional)").fill("24,5");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(itemTexts(page)).toHaveText(["1 × Eggs", "1 × Milk", "2 × Rye bread"]);
      await expect(page.getByTestId("list-summary")).toHaveText("1 of 3 done · Total: 24.50");
      await expect(page.getByRole("heading", { name: "Add an item" })).toBeVisible();
      await expect(alert(page)).toHaveCount(0);

      const show = page.getByLabel("Show", { exact: true });
      await show.selectOption("open");
      await expect(itemTexts(page)).toHaveText(["1 × Eggs", "2 × Rye bread"]);
      await show.selectOption("done");
      await expect(itemTexts(page)).toHaveText(["1 × Milk"]);
      await show.selectOption("all");
      await page.getByLabel("Filter items").fill("rye");
      await expect(itemTexts(page)).toHaveText(["2 × Rye bread"]);
      await page.getByLabel("Filter items").fill("zzz");
      await expect(page.getByText("No items match the filter.")).toBeVisible();
      await page.getByLabel("Filter items").fill("");
      await expect(itemTexts(page)).toHaveCount(3);

      await page.reload();
      await expect(activeOption(page)).toHaveText("Weekly");
      await expect(itemTexts(page)).toHaveText(["1 × Eggs", "1 × Milk", "2 × Rye bread"]);
      await expect(page.getByRole("checkbox", { name: "Done: Milk" })).toBeChecked();
      await expect(page.getByTestId("list-summary")).toHaveText("1 of 3 done · Total: 24.50");

      await expectNoHorizontalOverflow(page);
      for (const button of await page.getByRole("list", { name: "List items" }).getByRole("button").all()) {
        const box = await button.boundingBox();
        expect(box, await button.getAttribute("aria-label") ?? "").not.toBeNull();
        expect(box!.height, await button.getAttribute("aria-label") ?? "").toBeGreaterThanOrEqual(43.5);
      }

      await page.getByRole("button", { name: "Remove checked (1)" }).click();
      await expect(itemTexts(page)).toHaveText(["1 × Eggs", "2 × Rye bread"]);
      await page.getByRole("button", { name: "Remove: Eggs" }).click();
      await expect(itemTexts(page)).toHaveText(["2 × Rye bread"]);

      const longName = "Watermelon".repeat(15);
      await addItem(page, longName);
      await expect(itemTexts(page)).toHaveCount(2);
      await expectNoHorizontalOverflow(page);
    });

    test("exports, imports as new list, replaces the active list, rejects bad files and deletes with confirmation", async ({ page }) => {
      await openLists(page);
      await createList(page, "Party");
      await addItem(page, "Chips");
      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Export list" }).click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe("party.json");
      const exported = await readFile(await download.path());
      expect(JSON.parse(exported.toString("utf8"))).toMatchObject({ format: "shopping-list", version: 1, list: { name: "Party", items: [{ name: "Chips", quantity: "1", category: "", price: null, checked: false }] } });

      const confirm = page.getByRole("group", { name: "Import confirmation" });
      const list = { id: "l1", name: "Imported list", updatedAt: 1, items: [{ id: "i1", name: "Tea", quantity: "3", category: "", price: null, checked: false }] };
      await page.getByLabel("Import list").setInputFiles({ name: "l.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "shopping-list", version: 1, list })) });
      await expect(confirm).toContainText("Read list “Imported list” (1 items).");
      await confirm.getByRole("button", { name: "Add as new list" }).click();
      await expect(activeOption(page)).toHaveText("Imported list");
      await expect(itemTexts(page)).toHaveText(["3 × Tea"]);
      await expect(page.getByRole("status")).toHaveText("List imported.");
      await expect(confirm).toBeHidden();

      await page.getByLabel("Import list").setInputFiles({ name: "party.json", mimeType: "application/json", buffer: exported });
      await expect(confirm).toContainText("Read list “Party” (1 items).");
      await confirm.getByRole("button", { name: "Replace active list" }).click();
      await expect(confirm).toContainText("Items of “Imported list” will be replaced. Continue?");
      await confirm.getByRole("button", { name: "Yes, replace" }).click();
      await expect(itemTexts(page)).toHaveText(["1 × Chips"]);
      await expect(activeOption(page)).toHaveText("Imported list");
      await expect(confirm).toBeHidden();

      await page.getByLabel("Import list").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("nope") });
      await expect(page.getByRole("status")).toHaveText("Invalid file. The file is not valid JSON.");
      await expect(confirm).toBeHidden();

      const deleteList = page.getByRole("button", { name: "Delete list", exact: true });
      const confirmDelete = page.getByRole("group", { name: "Confirm list deletion" });
      await deleteList.click();
      await expect(confirmDelete).toContainText("Delete list “Imported list”?");
      await confirmDelete.getByRole("button", { name: "Cancel" }).click();
      await expect(confirmDelete).toBeHidden();
      await expect(activeOption(page)).toHaveText("Imported list");
      await deleteList.click();
      await confirmDelete.getByRole("button", { name: "Yes, delete list" }).click();
      await expect(activeOption(page)).toHaveText("Party");
      await expect(page.getByLabel("Active list")).not.toContainText("Imported list");

      await page.reload();
      await expect(activeOption(page)).toHaveText("Party");
      await expect(page.getByLabel("Active list").locator("option")).toHaveCount(1);
      await expect(itemTexts(page)).toHaveText(["1 × Chips"]);
      await expectNoHorizontalOverflow(page);
    });
  });
}

test("switching lists keeps items separate and the active list survives reload", async ({ page }) => {
  await openLists(page);
  await createList(page, "Weekly");
  await addItem(page, "Milk");
  await createList(page, "Party");
  await expect(page.getByText("This list is empty. Add your first item.")).toBeVisible();
  await addItem(page, "Chips");
  await expect(itemTexts(page)).toHaveText(["1 × Chips"]);

  await page.getByLabel("Active list").selectOption({ label: "Weekly" });
  await expect(itemTexts(page)).toHaveText(["1 × Milk"]);
  await page.reload();
  await expect(activeOption(page)).toHaveText("Weekly");
  await expect(itemTexts(page)).toHaveText(["1 × Milk"]);
});

test("Czech lists: localized validation and import errors, data shared with English", async ({ page }) => {
  await openLists(page, "cs");
  await expect(page.getByRole("heading", { name: "Nákupní seznamy" })).toBeVisible();
  await createList(page, "Týden");
  await addItem(page, "Mléko");
  await expect(page.getByRole("button", { name: "Odebrat: Mléko" })).toBeVisible();
  await itemInput(page).fill("Chléb");
  await page.getByLabel("Cena (volitelně)").fill("abc");
  await itemInput(page).press("Enter");
  await expect(alert(page)).toHaveText("Zadejte cenu, např. 12,50, nebo pole nechte prázdné.");
  await page.getByLabel("Importovat seznam").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("nope") });
  await expect(page.getByRole("status")).toHaveText("Neplatný soubor.");

  await page.goto("en/tools/lists/");
  await expect(activeOption(page)).toHaveText("Týden");
  await expect(page.getByRole("button", { name: "Remove: Mléko" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("");
  await expect(alert(page)).toHaveCount(0);
});

test("populated list, validation error and delete confirmation have no serious WCAG A/AA violations", async ({ page }) => {
  await openLists(page);
  await createList(page, "Axe");
  await addItem(page, "Milk");
  await addItem(page, "Bread");
  await page.getByRole("checkbox", { name: "Done: Milk" }).click();
  await expect(page.getByRole("checkbox", { name: "Done: Milk" })).toBeChecked();
  await page.getByRole("button", { name: "Delete list", exact: true }).click();
  await expect(page.getByRole("group", { name: "Confirm list deletion" })).toBeVisible();
  await itemInput(page).press("Enter");
  await expect(alert(page)).toHaveText("Enter an item name.");
  expect(await seriousViolations(page)).toEqual([]);
});

test("renames a list and restores focus on delete", async ({ page }) => {
  await openLists(page);
  await createList(page, "Weekly");
  await addItem(page, "Butter");

  await page.getByRole("button", { name: "Rename list" }).click();
  await page.getByLabel("New list name").fill("Groceries");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(activeOption(page)).toHaveText("Groceries");
  await expect(page.getByRole("status")).toHaveText("List renamed.");
  await page.reload();
  await expect(activeOption(page)).toHaveText("Groceries");

  await page.getByRole("button", { name: "Delete list", exact: true }).click();
  await page.getByRole("button", { name: "Yes, delete list" }).click();
  await expect(page.getByLabel("New list")).toBeFocused();
  await expectNoHorizontalOverflow(page);
});

test("compares multi-item units and splits shared bills", async ({ page }) => {
  await openLists(page);
  await createList(page, "Groceries");
  await addItem(page, "Butter");

  await page.getByRole("tab", { name: "Unit comparator" }).click();
  await page.getByRole("button", { name: "+ Add product" }).click();
  const productRows = page.locator(".cmp-row");
  await expect(productRows).toHaveCount(3);

  await productRows.nth(0).getByLabel("Name (optional)").fill("Deli 15 dkg");
  await productRows.nth(0).getByLabel("Pack price").fill("45");
  await productRows.nth(0).getByLabel("Size per item").fill("15");
  await productRows.nth(0).getByLabel("Unit").selectOption("dkg");

  await productRows.nth(1).getByLabel("Name (optional)").fill("Pack 200 g");
  await productRows.nth(1).getByLabel("Pack price").fill("50");
  await productRows.nth(1).getByLabel("Size per item").fill("200");
  await productRows.nth(1).getByLabel("Unit").selectOption("g");

  await productRows.nth(2).getByLabel("Name (optional)").fill("Bulk 1 kg");
  await productRows.nth(2).getByLabel("Pack price").fill("200");
  await productRows.nth(2).getByLabel("Size per item").fill("1");
  await productRows.nth(2).getByLabel("Unit").selectOption("kg");

  const ranked = page.getByRole("list", { name: "Ranked value results" });
  await expect(ranked).toContainText(/#1\s+Bulk 1 kg.*Best value.*20\.00 \/ 100 g/);
  await expect(ranked).toContainText(/#2\s+Pack 200 g.*25\.00 \/ 100 g/);
  await page.getByRole("button", { name: "Add best value to active list" }).click();

  await page.getByRole("tab", { name: "Lists" }).click();
  await expect(itemTexts(page)).toHaveText(["1 × Butter", "1 kg × Bulk 1 kg"]);

  await page.getByRole("tab", { name: "Split bill" }).click();
  await page.getByRole("button", { name: /Use total from “Groceries”/ }).click();
  await expect(page.getByLabel("Total bill amount")).toHaveValue("200");
  const splitRows = page.locator(".cmp-row");
  await splitRows.nth(0).getByLabel("Already paid").fill("200");
  await expect(page.getByText("Person 2 → Person 1: 100.00")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
