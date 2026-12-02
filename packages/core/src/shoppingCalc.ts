export type UnitDimension = "mass" | "volume" | "length" | "area" | "count" | "sheet" | "dose" | "energy";

export type UnitId =
  | "mg" | "g" | "dkg" | "kg" | "oz" | "lb"
  | "ml" | "cl" | "dl" | "l" | "fl_oz"
  | "mm" | "cm" | "m"
  | "cm2" | "dm2" | "m2"
  | "pcs" | "dozen"
  | "sheet"
  | "dose"
  | "kcal" | "kJ";

export interface UnitDefinition {
  id: UnitId;
  dimension: UnitDimension;
  /** Multiplier to convert one unit into the dimension's canonical base (g, ml, m, m2, pcs, sheet, dose, kcal). */
  toBase: number;
  labelEn: string;
  labelCs: string;
}

export const UNIT_DEFINITIONS: Record<UnitId, UnitDefinition> = {
  mg: { id: "mg", dimension: "mass", toBase: 0.001, labelEn: "mg", labelCs: "mg" },
  g: { id: "g", dimension: "mass", toBase: 1, labelEn: "g", labelCs: "g" },
  dkg: { id: "dkg", dimension: "mass", toBase: 10, labelEn: "dkg (10 g)", labelCs: "dkg" },
  kg: { id: "kg", dimension: "mass", toBase: 1000, labelEn: "kg", labelCs: "kg" },
  oz: { id: "oz", dimension: "mass", toBase: 28.349523125, labelEn: "oz", labelCs: "oz" },
  lb: { id: "lb", dimension: "mass", toBase: 453.59237, labelEn: "lb", labelCs: "lb" },
  ml: { id: "ml", dimension: "volume", toBase: 1, labelEn: "ml", labelCs: "ml" },
  cl: { id: "cl", dimension: "volume", toBase: 10, labelEn: "cl", labelCs: "cl" },
  dl: { id: "dl", dimension: "volume", toBase: 100, labelEn: "dl", labelCs: "dl" },
  l: { id: "l", dimension: "volume", toBase: 1000, labelEn: "l", labelCs: "l" },
  fl_oz: { id: "fl_oz", dimension: "volume", toBase: 29.5735295625, labelEn: "fl oz", labelCs: "fl oz" },
  mm: { id: "mm", dimension: "length", toBase: 0.001, labelEn: "mm", labelCs: "mm" },
  cm: { id: "cm", dimension: "length", toBase: 0.01, labelEn: "cm", labelCs: "cm" },
  m: { id: "m", dimension: "length", toBase: 1, labelEn: "m", labelCs: "m" },
  cm2: { id: "cm2", dimension: "area", toBase: 0.0001, labelEn: "cm²", labelCs: "cm²" },
  dm2: { id: "dm2", dimension: "area", toBase: 0.01, labelEn: "dm²", labelCs: "dm²" },
  m2: { id: "m2", dimension: "area", toBase: 1, labelEn: "m²", labelCs: "m²" },
  pcs: { id: "pcs", dimension: "count", toBase: 1, labelEn: "pcs", labelCs: "ks" },
  dozen: { id: "dozen", dimension: "count", toBase: 12, labelEn: "dozen (12)", labelCs: "tucet (12)" },
  sheet: { id: "sheet", dimension: "sheet", toBase: 1, labelEn: "sheets", labelCs: "útržky / listy" },
  dose: { id: "dose", dimension: "dose", toBase: 1, labelEn: "doses / washes", labelCs: "dávky" },
  kcal: { id: "kcal", dimension: "energy", toBase: 1, labelEn: "kcal", labelCs: "kcal" },
  kJ: { id: "kJ", dimension: "energy", toBase: 1 / 4.184, labelEn: "kJ", labelCs: "kJ" },
};

export interface TargetUnitOption {
  id: string;
  dimension: UnitDimension;
  amountInBase: number;
  labelEn: string;
  labelCs: string;
}

export const TARGET_UNITS: readonly TargetUnitOption[] = [
  { id: "100g", dimension: "mass", amountInBase: 100, labelEn: "100 g", labelCs: "100 g" },
  { id: "1kg", dimension: "mass", amountInBase: 1000, labelEn: "1 kg", labelCs: "1 kg" },
  { id: "100ml", dimension: "volume", amountInBase: 100, labelEn: "100 ml", labelCs: "100 ml" },
  { id: "1l", dimension: "volume", amountInBase: 1000, labelEn: "1 l", labelCs: "1 l" },
  { id: "1m", dimension: "length", amountInBase: 1, labelEn: "1 m", labelCs: "1 m" },
  { id: "10m", dimension: "length", amountInBase: 10, labelEn: "10 m", labelCs: "10 m" },
  { id: "1m2", dimension: "area", amountInBase: 1, labelEn: "1 m²", labelCs: "1 m²" },
  { id: "1pcs", dimension: "count", amountInBase: 1, labelEn: "1 pc", labelCs: "1 ks" },
  { id: "10pcs", dimension: "count", amountInBase: 10, labelEn: "10 pcs", labelCs: "10 ks" },
  { id: "100sheets", dimension: "sheet", amountInBase: 100, labelEn: "100 sheets", labelCs: "100 útržků/listů" },
  { id: "1sheet", dimension: "sheet", amountInBase: 1, labelEn: "1 sheet", labelCs: "1 útržek/list" },
  { id: "1dose", dimension: "dose", amountInBase: 1, labelEn: "1 dose", labelCs: "1 dávka" },
  { id: "100kcal", dimension: "energy", amountInBase: 100, labelEn: "100 kcal", labelCs: "100 kcal" },
];

export interface ComparisonItemInput {
  id: string;
  name: string;
  price: number;
  packCount: number;
  size: number;
  unit: UnitId;
  discountPercent?: number;
}

export interface ComparisonOptions {
  targetUnitId: string;
  /** Optional density (g per ml) enabling direct mass <-> volume comparison (e.g. ice cream, oil, milk). */
  densityGPerMl?: number | null;
}

export interface ComparisonItemResult {
  id: string;
  name: string;
  effectivePrice: number;
  totalAmountInTarget: number | null;
  unitPrice: number | null;
  rank: number | null;
  isBest: boolean;
  percentMoreExpensive: number | null;
  extraPerTarget: number | null;
  error: "invalidValues" | "incompatibleDimension" | null;
}

export function defaultTargetForUnit(unit: UnitId): string {
  const dim = UNIT_DEFINITIONS[unit].dimension;
  if (dim === "mass") return "100g";
  if (dim === "volume") return "1l";
  if (dim === "length") return "1m";
  if (dim === "area") return "1m2";
  if (dim === "count") return "1pcs";
  if (dim === "sheet") return "100sheets";
  if (dim === "dose") return "1dose";
  return "100kcal";
}

export function compatibleTargets(dimension: UnitDimension, allowMassVolumeBridge: boolean): TargetUnitOption[] {
  return TARGET_UNITS.filter((option) => {
    if (option.dimension === dimension) return true;
    if (allowMassVolumeBridge && ((dimension === "mass" && option.dimension === "volume") || (dimension === "volume" && option.dimension === "mass"))) return true;
    return false;
  });
}

function convertToTargetBase(
  amount: number,
  fromUnit: UnitId,
  target: TargetUnitOption,
  densityGPerMl: number | null | undefined,
): number | null {
  const def = UNIT_DEFINITIONS[fromUnit];
  const baseQty = amount * def.toBase;
  if (def.dimension === target.dimension) return baseQty;
  if (densityGPerMl && Number.isFinite(densityGPerMl) && densityGPerMl > 0) {
    // 1 ml * density(g/ml) = g; 1 g / density(g/ml) = ml
    if (def.dimension === "volume" && target.dimension === "mass") return baseQty * densityGPerMl;
    if (def.dimension === "mass" && target.dimension === "volume") return baseQty / densityGPerMl;
  }
  return null;
}

/**
 * Compares 1..N grocery or household products on a shared normalized unit price,
 * supporting packs (e.g. 6 x 1.5 l), discounts, and optional mass<->volume density conversion.
 */
export function compareUnitPrices(items: ComparisonItemInput[], options: ComparisonOptions): ComparisonItemResult[] {
  const target = TARGET_UNITS.find((entry) => entry.id === options.targetUnitId) ?? TARGET_UNITS[0]!;
  const preliminary = items.map((item) => {
    const discount = item.discountPercent ?? 0;
    const valid =
      Number.isFinite(item.price) && item.price >= 0 &&
      Number.isFinite(item.packCount) && item.packCount > 0 &&
      Number.isFinite(item.size) && item.size > 0 &&
      Number.isFinite(discount) && discount >= 0 && discount < 100;
    if (!valid) {
      return { item, effectivePrice: 0, totalAmountInTarget: null, unitPrice: null, error: "invalidValues" as const };
    }
    const effectivePrice = item.price * (1 - discount / 100);
    const totalBase = convertToTargetBase(item.packCount * item.size, item.unit, target, options.densityGPerMl);
    if (totalBase === null || totalBase <= 0) {
      return { item, effectivePrice, totalAmountInTarget: null, unitPrice: null, error: "incompatibleDimension" as const };
    }
    const totalAmountInTarget = totalBase / target.amountInBase;
    const unitPrice = effectivePrice / totalAmountInTarget;
    return { item, effectivePrice, totalAmountInTarget, unitPrice, error: null };
  });

  const comparable = preliminary
    .filter((entry): entry is typeof entry & { unitPrice: number } => entry.unitPrice !== null)
    .sort((a, b) => a.unitPrice - b.unitPrice);

  const bestPrice = comparable[0]?.unitPrice ?? null;
  const rankMap = new Map<string, number>();
  let currentRank = 0;
  let lastPrice: number | null = null;
  for (const entry of comparable) {
    if (lastPrice === null || Math.abs(entry.unitPrice - lastPrice) > 1e-9) {
      currentRank += 1;
      lastPrice = entry.unitPrice;
    }
    rankMap.set(entry.item.id, currentRank);
  }

  return preliminary.map((entry) => {
    if (entry.unitPrice === null || bestPrice === null) {
      return {
        id: entry.item.id,
        name: entry.item.name,
        effectivePrice: entry.effectivePrice,
        totalAmountInTarget: entry.totalAmountInTarget,
        unitPrice: null,
        rank: null,
        isBest: false,
        percentMoreExpensive: null,
        extraPerTarget: null,
        error: entry.error,
      };
    }
    const rank = rankMap.get(entry.item.id) ?? null;
    const extraPerTarget = entry.unitPrice - bestPrice;
    const percentMoreExpensive = bestPrice > 0 ? (extraPerTarget / bestPrice) * 100 : 0;
    return {
      id: entry.item.id,
      name: entry.item.name,
      effectivePrice: entry.effectivePrice,
      totalAmountInTarget: entry.totalAmountInTarget,
      unitPrice: entry.unitPrice,
      rank,
      isBest: rank === 1,
      percentMoreExpensive: Math.abs(percentMoreExpensive) < 1e-9 ? 0 : percentMoreExpensive,
      extraPerTarget: Math.abs(extraPerTarget) < 1e-9 ? 0 : extraPerTarget,
      error: null,
    };
  });
}

export interface SplitParticipant {
  id: string;
  name: string;
  weight: number;
  paid: number;
}

export interface SplitTransfer {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
}

export interface SplitParticipantShare {
  id: string;
  name: string;
  owed: number;
  paid: number;
  net: number;
}

export interface BillSplitResult {
  total: number;
  totalPaid: number;
  shares: SplitParticipantShare[];
  transfers: SplitTransfer[];
  unbalanced: boolean;
}

/**
 * Splits a shared bill in integer cents so individual shares always sum to the exact total.
 * Also computes minimal greedy peer-to-peer settlements when participants paid unequal amounts.
 */
export function calculateBillSplit(totalAmount: number, participants: SplitParticipant[]): BillSplitResult {
  const cleanTotal = Number.isFinite(totalAmount) && totalAmount >= 0 ? Math.round(totalAmount * 100) : 0;
  const active = participants.filter((person) => person.weight >= 0 && Number.isFinite(person.weight));
  const totalWeight = active.reduce((sum, person) => sum + person.weight, 0);

  // Largest-remainder (Hamilton) method keeps sum(owedCents) === cleanTotal exactly.
  const rawCents = active.map((person) => {
    const exact = totalWeight > 0 ? (cleanTotal * person.weight) / totalWeight : 0;
    const floored = Math.floor(exact);
    return { person, floored, remainder: exact - floored };
  });
  let leftover = cleanTotal - rawCents.reduce((sum, entry) => sum + entry.floored, 0);
  const byRemainder = [...rawCents].sort((a, b) => b.remainder - a.remainder);
  const owedMap = new Map<string, number>();
  for (const entry of rawCents) owedMap.set(entry.person.id, entry.floored);
  for (let idx = 0; idx < byRemainder.length && leftover > 0; idx += 1) {
    const entry = byRemainder[idx]!;
    if (entry.person.weight <= 0) continue;
    owedMap.set(entry.person.id, (owedMap.get(entry.person.id) ?? 0) + 1);
    leftover -= 1;
  }

  const shares: SplitParticipantShare[] = active.map((person) => {
    const owedCents = owedMap.get(person.id) ?? 0;
    const paidCents = Number.isFinite(person.paid) && person.paid >= 0 ? Math.round(person.paid * 100) : 0;
    return {
      id: person.id,
      name: person.name,
      owed: owedCents / 100,
      paid: paidCents / 100,
      net: (paidCents - owedCents) / 100,
    };
  });

  const totalPaidCents = shares.reduce((sum, s) => sum + Math.round(s.paid * 100), 0);
  const unbalanced = totalPaidCents > 0 && Math.abs(totalPaidCents - cleanTotal) > 1;

  // Compute greedy settlement transfers only when someone recorded payments.
  const transfers: SplitTransfer[] = [];
  if (totalPaidCents > 0) {
    const debtors = shares
      .map((s) => ({ id: s.id, name: s.name, cents: Math.round((s.owed - s.paid) * 100) }))
      .filter((d) => d.cents > 0)
      .sort((a, b) => b.cents - a.cents);
    const creditors = shares
      .map((s) => ({ id: s.id, name: s.name, cents: Math.round((s.paid - s.owed) * 100) }))
      .filter((c) => c.cents > 0)
      .sort((a, b) => b.cents - a.cents);

    let di = 0;
    let ci = 0;
    while (di < debtors.length && ci < creditors.length) {
      const debtor = debtors[di]!;
      const creditor = creditors[ci]!;
      const settle = Math.min(debtor.cents, creditor.cents);
      if (settle > 0) {
        transfers.push({
          fromId: debtor.id,
          fromName: debtor.name,
          toId: creditor.id,
          toName: creditor.name,
          amount: settle / 100,
        });
      }
      debtor.cents -= settle;
      creditor.cents -= settle;
      if (debtor.cents === 0) di += 1;
      if (creditor.cents === 0) ci += 1;
    }
  }

  return {
    total: cleanTotal / 100,
    totalPaid: totalPaidCents / 100,
    shares,
    transfers,
    unbalanced,
  };
}
