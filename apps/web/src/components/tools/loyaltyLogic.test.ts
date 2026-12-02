import { describe, expect, it } from "vitest";
import { filterCards, hasValidEanCheckDigit, importErrorText, isDuplicate, validateCard, validateCode, type LoyaltyCard } from "./loyaltyLogic";

const card = (over: Partial<LoyaltyCard>): LoyaltyCard => ({ id: "1", name: "Shop", category: "", code: "12345670", format: "EAN8", favorite: false, updatedAt: 0, ...over });

describe("EAN validation", () => {
  it("accepts known-good EAN-8 and EAN-13", () => {
    expect(hasValidEanCheckDigit("96385074")).toBe(true);
    expect(hasValidEanCheckDigit("12345670")).toBe(true);
    expect(hasValidEanCheckDigit("4006381333931")).toBe(true);
    expect(hasValidEanCheckDigit("5901234123457")).toBe(true);
  });
  it("rejects wrong check digits and bad lengths", () => {
    expect(validateCode("12345671", "EAN8")).toBeDefined();
    expect(validateCode("4006381333932", "EAN13")).toBeDefined();
    expect(validateCode("123", "EAN8")).toBeDefined();
    expect(validateCode("12345670", "EAN13")).toBeDefined();
    expect(validateCode("12345670", "EAN8")).toBeUndefined();
  });
  it("validates Code 128 and QR", () => {
    expect(validateCode("ABC-123", "CODE128")).toBeUndefined();
    expect(validateCode("čau", "CODE128")).toBeDefined();
    expect(validateCode("čau", "QR")).toBeUndefined();
    expect(validateCode("", "QR")).toBeDefined();
  });
});

describe("card list", () => {
  it("puts favorites first and filters", () => {
    const list = [card({ id: "a", name: "Zed" }), card({ id: "b", name: "Alpha" }), card({ id: "c", name: "Mid", favorite: true })];
    expect(filterCards(list, "", false).map((c) => c.id)).toEqual(["c", "b", "a"]);
    expect(filterCards(list, "", true).map((c) => c.id)).toEqual(["c"]);
    expect(filterCards(list, " alp ", false).map((c) => c.id)).toEqual(["b"]);
  });
  it("detects duplicates by id or code+format", () => {
    expect(isDuplicate([card({})], card({ id: "2" }))).toBe(true);
    expect(isDuplicate([card({})], card({ id: "2", format: "CODE128" }))).toBe(false);
  });
  it("validates imported cards", () => {
    expect(validateCard({ name: " X ", code: "abc", format: "CODE128" }).name).toBe("X");
    expect(() => validateCard({ name: "X", code: "abc", format: "BAD" })).toThrow();
    expect(() => validateCard(null)).toThrow();
    expect(() => validateCard({ name: "X", code: "12345671", format: "EAN8" })).toThrow();
    expect(validateCard({ name: "X", code: "a", format: "QR", image: "javascript:alert(1)" }).image).toBeUndefined();
  });
  it("localises import errors; English validation details never leak into Czech", () => {
    let syntax: unknown;
    try { JSON.parse("{nope"); } catch (reason) { syntax = reason; }
    expect(importErrorText(syntax)).toEqual({ en: "Invalid card file.", cs: "Neplatný soubor karet." });
    let invalid: unknown;
    try { validateCard({ name: "X", code: "12345671", format: "EAN8" }); } catch (reason) { invalid = reason; }
    expect(importErrorText(invalid)).toEqual({ en: "Invalid card file. EAN-8 requires 8 digits with a valid check digit.", cs: "Neplatný soubor karet." });
    expect(importErrorText(undefined)).toEqual({ en: "Invalid card file.", cs: "Neplatný soubor karet." });
  });
});
