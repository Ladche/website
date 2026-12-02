import { describe, expect, it } from "vitest";
import { calculateBillSplit, compareUnitPrices } from "./shoppingCalc";

describe("compareUnitPrices", () => {
  it("compares multiple products across different units in the same dimension with packs and discounts", () => {
    const results = compareUnitPrices(
      [
        { id: "a", name: "Bottle 2l", price: 48, packCount: 1, size: 2, unit: "l" },
        { id: "b", name: "Sixpack 6x1.5l", price: 180, packCount: 6, size: 1.5, unit: "l", discountPercent: 10 },
        { id: "c", name: "Can 33cl", price: 24, packCount: 1, size: 33, unit: "cl" },
      ],
      { targetUnitId: "1l" },
    );
    // a = 24/l, b = 162/9 = 18/l (best!), c = 24/0.33 = 72.727/l
    expect(results[1]?.isBest).toBe(true);
    expect(results[1]?.rank).toBe(1);
    expect(results[1]?.unitPrice).toBeCloseTo(18, 5);
    expect(results[0]?.rank).toBe(2);
    expect(results[0]?.unitPrice).toBeCloseTo(24, 5);
    expect(results[0]?.percentMoreExpensive).toBeCloseTo(33.3333, 3);
    expect(results[2]?.rank).toBe(3);
  });

  it("supports sheets, doses, dkg, length and area", () => {
    const sheets = compareUnitPrices(
      [
        { id: "s1", name: "8 rolls x 150 sheets", price: 96, packCount: 8, size: 150, unit: "sheet" },
        { id: "s2", name: "12 rolls x 120 sheets", price: 144, packCount: 12, size: 120, unit: "sheet" },
      ],
      { targetUnitId: "100sheets" },
    );
    expect(sheets[0]?.unitPrice).toBeCloseTo(8, 5);
    expect(sheets[1]?.unitPrice).toBeCloseTo(10, 5);
    expect(sheets[0]?.isBest).toBe(true);

    const dkg = compareUnitPrices(
      [
        { id: "d1", name: "Deli 15 dkg", price: 45, packCount: 1, size: 15, unit: "dkg" },
        { id: "d2", name: "Pack 200 g", price: 50, packCount: 1, size: 200, unit: "g" },
      ],
      { targetUnitId: "100g" },
    );
    expect(dkg[0]?.unitPrice).toBeCloseTo(30, 5);
    expect(dkg[1]?.unitPrice).toBeCloseTo(25, 5);
    expect(dkg[1]?.isBest).toBe(true);
  });

  it("bridges mass and volume only when density is supplied", () => {
    const blocked = compareUnitPrices(
      [
        { id: "m", name: "Ice cream g", price: 110, packCount: 1, size: 450, unit: "g" },
        { id: "v", name: "Ice cream ml", price: 110, packCount: 1, size: 900, unit: "ml" },
      ],
      { targetUnitId: "100g" },
    );
    expect(blocked[0]?.unitPrice).toBeCloseTo(24.4444, 3);
    expect(blocked[1]?.error).toBe("incompatibleDimension");

    // With density 0.55 g/ml, 900 ml = 495 g -> cheaper per 100 g than 450 g at same price
    const bridged = compareUnitPrices(
      [
        { id: "m", name: "Ice cream g", price: 110, packCount: 1, size: 450, unit: "g" },
        { id: "v", name: "Ice cream ml", price: 110, packCount: 1, size: 900, unit: "ml" },
      ],
      { targetUnitId: "100g", densityGPerMl: 0.55 },
    );
    expect(bridged[1]?.isBest).toBe(true);
    expect(bridged[1]?.unitPrice).toBeCloseTo(110 / 4.95, 5);
  });
});

describe("calculateBillSplit", () => {
  it("splits unevenly divisible totals to the exact cent and computes settlements", () => {
    const res = calculateBillSplit(100, [
      { id: "1", name: "Alice", weight: 1, paid: 100 },
      { id: "2", name: "Bob", weight: 1, paid: 0 },
      { id: "3", name: "Cara", weight: 1, paid: 0 },
    ]);
    const totalOwed = res.shares.reduce((s, p) => s + Math.round(p.owed * 100), 0);
    expect(totalOwed).toBe(10000);
    expect(res.transfers).toEqual([
      { fromId: "2", fromName: "Bob", toId: "1", toName: "Alice", amount: 33.33 },
      { fromId: "3", fromName: "Cara", toId: "1", toName: "Alice", amount: 33.33 },
    ]);
  });

  it("supports weighted shares and multi-payer settlement", () => {
    const res = calculateBillSplit(300, [
      { id: "1", name: "Alice", weight: 2, paid: 250 },
      { id: "2", name: "Bob", weight: 1, paid: 50 },
    ]);
    expect(res.shares[0]?.owed).toBe(200);
    expect(res.shares[1]?.owed).toBe(100);
    expect(res.transfers).toEqual([{ fromId: "2", fromName: "Bob", toId: "1", toName: "Alice", amount: 50 }]);
    expect(res.unbalanced).toBe(false);
  });
});
