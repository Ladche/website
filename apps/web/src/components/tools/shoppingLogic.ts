import type { ShoppingItemData } from "@site/core";

export type StatusFilter = "all" | "open" | "done";

export function filterItems(items: ShoppingItemData[], query: string, status: StatusFilter): ShoppingItemData[] {
  const needle = query.trim().toLowerCase();
  return items.filter((item) =>
    (status === "all" || (status === "done") === item.checked) &&
    (!needle || `${item.name} ${item.category} ${item.quantity}`.toLowerCase().includes(needle)));
}

/** Swaps an item with its nearest neighbour among the visible ids, so reordering works while filtered. */
export function moveItem(items: ShoppingItemData[], id: string, direction: -1 | 1, visibleIds: ReadonlySet<string>): ShoppingItemData[] {
  const from = items.findIndex((item) => item.id === id);
  if (from < 0) return items;
  let to = from + direction;
  while (to >= 0 && to < items.length && !visibleIds.has(items[to]!.id)) to += direction;
  if (to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

export function parsePrice(raw: string): number | null | "invalid" {
  const text = raw.trim().replace(",", ".");
  if (!text) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return "invalid";
  const value = Number(text);
  return value <= 100_000_000 ? value : "invalid";
}

export function total(items: ShoppingItemData[], onlyOpen = false): number {
  return Math.round(items.reduce((sum, item) => sum + (item.price !== null && (!onlyOpen || !item.checked) ? item.price : 0), 0) * 100) / 100;
}

/** Import failure message. Validation details from `@site/core` are English-only, so Czech gets a generic message instead of leaking them. */
export function importErrorText(reason: unknown): { en: string; cs: string } {
  const detail = reason instanceof Error && !(reason instanceof SyntaxError) && reason.message ? ` ${reason.message}` : "";
  return { en: `Invalid file.${detail}`, cs: "Neplatný soubor." };
}

export function fileSlug(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 60) || "shopping-list";
}
