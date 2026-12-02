import { describe, expect, it } from "vitest";
import { describeStorageError, filterValidRecords, isValidRecord, parseGuestImport, parseShoppingListImport, runMigrations, StorageError, MIGRATIONS, type DataExport } from "./storage";

const validV1 = {
  format: "personal-web-guest-data" as const,
  version: 1,
  exportedAt: "2026-10-18T00:00:00.000Z",
  stores: { loyaltyCards: [], shoppingLists: [], pomodoroSessions: [], ankiDrafts: [] },
};

const valid: DataExport = {
  format: "personal-web-guest-data",
  version: 2,
  exportedAt: "2026-10-18T00:00:00.000Z",
  stores: { loyaltyCards: [], shoppingLists: [], pomodoroSessions: [], ankiDrafts: [], scratchpadNotes: [] },
};

describe("guest data import validation", () => {
  it("accepts the supported versioned export and upgrades v1 backups to v2", () => {
    expect(parseGuestImport(JSON.stringify(valid))).toMatchObject({ format: valid.format, version: 2 });
    const upgraded = parseGuestImport(JSON.stringify(validV1));
    expect(upgraded.version).toBe(2);
    expect(upgraded.stores.scratchpadNotes).toEqual([]);
  });
  it("rejects unknown versions and malformed records", () => {
    expect(() => parseGuestImport(JSON.stringify({ ...valid, version: 9 }))).toThrow(/Unsupported/);
    expect(() => parseGuestImport(JSON.stringify({ ...valid, stores: { ...valid.stores, loyaltyCards: [{ name: "missing id" }] } }))).toThrow(/Invalid record id/);
  });
  it("rejects executable SVG data URLs and malformed lists", () => {
    const card = { id: "x", name: "Card", category: "", code: "123", format: "QR", favorite: false, updatedAt: 1, image: "data:image/svg+xml;base64,PHN2Zy8+" };
    expect(() => parseGuestImport(JSON.stringify({ ...valid, stores: { ...valid.stores, loyaltyCards: [card] } }))).toThrow(/image/);
    const malformedListExport = {
      ...valid,
      stores: {
        ...valid.stores,
        shoppingLists: [{
          id: "l",
          name: "List",
          items: [{ id: "i", name: "bad", quantity: "1", category: "", price: -2, checked: false }],
          updatedAt: 1,
        }],
      },
    };
    expect(() => parseGuestImport(JSON.stringify(malformedListExport))).toThrow(/shopping item fields/);
  });

  it("rejects empty shopping item IDs and invalid imported barcode values", () => {
    const list = {
      id: "list",
      name: "List",
      items: [{ id: "", name: "Milk", quantity: "1", category: "", price: null, checked: false }],
      updatedAt: 1,
    };
    expect(() => parseGuestImport(JSON.stringify({
      ...valid,
      stores: { ...valid.stores, shoppingLists: [list] },
    }))).toThrow(/shopping item fields/);

    const card = { id: "card", name: "Card", category: "", code: "1234567890123", format: "EAN13", favorite: false, updatedAt: 1 };
    expect(() => parseGuestImport(JSON.stringify({
      ...valid,
      stores: { ...valid.stores, loyaltyCards: [card] },
    }))).toThrow(/EAN-13/);
  });

  it("accepts a valid EAN-13 check digit in an imported card", () => {
    const card = { id: "card", name: "Card", category: "", code: "4006381333931", format: "EAN13", favorite: false, updatedAt: 1 };
    expect(parseGuestImport(JSON.stringify({
      ...valid,
      stores: { ...valid.stores, loyaltyCards: [card] },
    })).stores.loyaltyCards).toHaveLength(1);
  });

  it("checks EAN-8 digits with weights 3,1,3… counted from the right", () => {
    const backup = (code: string) => JSON.stringify({
      ...valid,
      stores: { ...valid.stores, loyaltyCards: [{ id: "card", name: "Card", category: "", code, format: "EAN8", favorite: false, updatedAt: 1 }] },
    });
    expect(parseGuestImport(backup("12345670")).stores.loyaltyCards).toHaveLength(1);
    expect(parseGuestImport(backup("96385074")).stores.loyaltyCards).toHaveLength(1);
    expect(() => parseGuestImport(backup("12345678"))).toThrow(/EAN-8/);
  });

  it("validates standalone shopping-list imports without coercing invalid data", () => {
    const list = {
      id: "list-1",
      name: "Groceries",
      items: [{ id: "item-1", name: "Apples", quantity: "2", category: "Produce", price: 3.5, checked: false }],
      updatedAt: 1,
    };
    expect(parseShoppingListImport(JSON.stringify({ format: "shopping-list", version: 1, list }))).toEqual(list);
    for (const invalidList of [
      { ...list, name: " " },
      { ...list, items: [{ ...list.items[0], name: "" }] },
      { ...list, items: [{ ...list.items[0], id: "" }] },
      { ...list, items: [{ ...list.items[0], price: -1 }] },
      { ...list, items: [{ ...list.items[0], price: "free" }] },
      { ...list, items: [{ ...list.items[0], checked: "false" }] },
    ]) {
      expect(() => parseShoppingListImport(JSON.stringify({ format: "shopping-list", version: 1, list: invalidList }))).toThrow();
    }
    expect(() => parseShoppingListImport(JSON.stringify({ format: "shopping-list", version: 2, list }))).toThrow(/Unsupported/);
  });
});

describe("storage robustness", () => {
  const fakeDb = (existing: string[] = []) => {
    const created: string[] = [];
    return { created, db: { objectStoreNames: { contains: (name: string) => existing.includes(name) }, createObjectStore: (name: string) => { created.push(name); } } };
  };

  it("creates every store on a fresh install, upgrades v1 to v2, and skips existing ones", () => {
    const fresh = fakeDb();
    runMigrations(fresh.db, 0, 2);
    expect(fresh.created).toEqual(["loyaltyCards", "shoppingLists", "pomodoroSessions", "ankiDrafts", "scratchpadNotes"]);
    const upgraded = fakeDb(["loyaltyCards", "shoppingLists", "pomodoroSessions", "ankiDrafts"]);
    runMigrations(upgraded.db, 1, 2);
    expect(upgraded.created).toEqual(["scratchpadNotes"]);
    const partial = fakeDb(["loyaltyCards"]);
    runMigrations(partial.db, 0, 1);
    expect(partial.created).not.toContain("loyaltyCards");
  });

  it("runs only the pending migrations in order and fails on gaps", () => {
    const calls: number[] = [];
    const steps = { 1: () => calls.push(1), 2: () => calls.push(2), 3: () => calls.push(3) };
    runMigrations(fakeDb().db, 1, 3, steps);
    expect(calls).toEqual([2, 3]);
    expect(() => runMigrations(fakeDb().db, 1, 3, { 1: MIGRATIONS[1]! })).toThrow(/Missing storage migration to version 2/);
  });

  it("turns raw browser errors into understandable messages", () => {
    expect(describeStorageError(Object.assign(new Error("x"), { name: "QuotaExceededError" })).code).toBe("quota");
    expect(describeStorageError(Object.assign(new Error("x"), { name: "VersionError" })).code).toBe("newer-version");
    const blocked = describeStorageError(Object.assign(new Error("A mutation operation was attempted on a database that did not allow mutations."), { name: "InvalidStateError" }));
    expect(blocked).toBeInstanceOf(StorageError);
    expect(blocked.message).toMatch(/private browsing/);
    expect(describeStorageError(blocked)).toBe(blocked);
  });

  it("gives a friendly error for non-JSON and newer-version imports", () => {
    expect(() => parseGuestImport("{broken")).toThrow("The file is not valid JSON.");
    expect(() => parseGuestImport(JSON.stringify({ ...valid, version: 3 }))).toThrow(/newer version/);
    expect(() => parseGuestImport(JSON.stringify({ ...valid, version: 0 }))).toThrow(/Unsupported/);
    expect(() => parseGuestImport(JSON.stringify({ ...valid, stores: null }))).toThrow(/Unsupported/);
    expect(parseGuestImport("\uFEFF" + JSON.stringify(validV1)).version).toBe(2);
  });

  it("validates scratchpad notes and filters damaged stored records", () => {
    const goodNote = { id: "n1", title: "Algebra", content: "Let $x=1$", tags: ["math"], updatedAt: 100 };
    const badNote = { id: "n2", title: 123, content: "bad", tags: [], updatedAt: 100 };
    expect(isValidRecord("scratchpadNotes", goodNote)).toBe(true);
    expect(isValidRecord("scratchpadNotes", badNote)).toBe(false);
    expect(filterValidRecords("scratchpadNotes", [goodNote, badNote, null])).toEqual({
      valid: [goodNote],
      skipped: 2,
    });
  });

  it("rejects duplicate ids in one store and duplicate Anki card ids", () => {
    const list = { id: "l", name: "List", items: [], updatedAt: 1 };
    expect(() => parseGuestImport(JSON.stringify({ ...valid, stores: { ...valid.stores, shoppingLists: [list, list] } }))).toThrow(/Duplicate/);
    const card = { id: "c", kind: "basic", front: "f", back: "b", tags: [], source: "" };
    const draft = { id: "current-draft", source: "", passages: [], cards: [card, card], deck: "", updatedAt: 1 };
    expect(isValidRecord("ankiDrafts", draft)).toBe(false);
    expect(isValidRecord("ankiDrafts", { ...draft, cards: [card] })).toBe(true);
    expect(isValidRecord("ankiDrafts", { ...draft, cards: [{ ...card, id: " " }] })).toBe(false);
  });
});
