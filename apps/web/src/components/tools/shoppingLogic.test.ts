import { describe, expect, it } from "vitest";
import { parseShoppingListImport, type ShoppingItemData } from "@site/core";
import { fileSlug, filterItems, importErrorText, moveItem, parsePrice, total } from "./shoppingLogic";

const item = (id: string, over: Partial<ShoppingItemData> = {}): ShoppingItemData => ({ id, name: id, quantity: "1", category: "", price: null, checked: false, ...over });

describe("shopping logic", () => {
  const items = [item("a"), item("b", { checked: true }), item("c"), item("d", { category: "Dairy" })];
  it("filters by text and status", () => {
    expect(filterItems(items, "", "open").map((i) => i.id)).toEqual(["a", "c", "d"]);
    expect(filterItems(items, "", "done").map((i) => i.id)).toEqual(["b"]);
    expect(filterItems(items, "dairy", "all").map((i) => i.id)).toEqual(["d"]);
  });
  it("moves relative to visible neighbours", () => {
    const visible = new Set(["a", "c", "d"]);
    expect(moveItem(items, "c", -1, visible).map((i) => i.id)).toEqual(["c", "b", "a", "d"]);
    expect(moveItem(items, "a", -1, visible)).toBe(items);
    expect(moveItem(items, "d", 1, visible)).toBe(items);
    expect(moveItem(items, "a", 1, new Set(items.map((i) => i.id))).map((i) => i.id)).toEqual(["b", "a", "c", "d"]);
  });
  it("parses prices incl. Czech decimal comma", () => {
    expect(parsePrice("")).toBeNull();
    expect(parsePrice("12,5")).toBe(12.5);
    expect(parsePrice("-1")).toBe("invalid");
    expect(parsePrice("1e5")).toBe("invalid");
    expect(parsePrice("1.234")).toBe("invalid");
  });
  it("totals and slugs", () => {
    expect(total([item("a", { price: 0.1 }), item("b", { price: 0.2, checked: true })])).toBe(0.3);
    expect(total([item("a", { price: 0.1 }), item("b", { price: 0.2, checked: true })], true)).toBe(0.1);
    expect(fileSlug("Týdenní nákup!")).toBe("tydenni-nakup");
    expect(fileSlug("???")).toBe("shopping-list");
  });
  it("localises import errors; core details never leak into Czech", () => {
    const failure = (raw: string) => { try { parseShoppingListImport(raw); } catch (reason) { return reason; } throw new Error("expected a parse failure"); };
    expect(importErrorText(failure("nope"))).toEqual({ en: "Invalid file. The file is not valid JSON.", cs: "Neplatný soubor." });
    expect(importErrorText(failure(JSON.stringify({ format: "other", version: 1 })))).toEqual({ en: "Invalid file. Unsupported shopping list format.", cs: "Neplatný soubor." });
    expect(importErrorText(new SyntaxError("Unexpected token"))).toEqual({ en: "Invalid file.", cs: "Neplatný soubor." });
    expect(importErrorText("not an error")).toEqual({ en: "Invalid file.", cs: "Neplatný soubor." });
  });
});
