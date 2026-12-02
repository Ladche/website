"use client";

import { useMemo, useState } from "react";
import {
  compareUnitPrices,
  compatibleTargets,
  defaultTargetForUnit,
  TARGET_UNITS,
  UNIT_DEFINITIONS,
  type ComparisonItemInput,
  type UnitDimension,
  type UnitId,
} from "@site/core";

type Locale = "en" | "cs";

interface DraftItem {
  id: string;
  name: string;
  price: string;
  packCount: string;
  size: string;
  unit: UnitId;
  discountPercent: string;
}

const DIMENSION_ORDER: readonly UnitDimension[] = ["mass", "volume", "sheet", "dose", "count", "length", "area", "energy"];

const DIMENSION_LABELS: Record<UnitDimension, { en: string; cs: string }> = {
  mass: { en: "Weight / Mass", cs: "Hmotnost" },
  volume: { en: "Volume", cs: "Objem" },
  sheet: { en: "Sheets / Rolls", cs: "Útržky / Listy" },
  dose: { en: "Doses / Washes", cs: "Dávky / Praní" },
  count: { en: "Pieces", cs: "Kusy" },
  length: { en: "Length", cs: "Délka" },
  area: { en: "Area", cs: "Plocha" },
  energy: { en: "Energy", cs: "Energie" },
};

const DENSITY_PRESETS = [
  { id: "water", value: "1.0", en: "Water / milk (1.0 g/ml)", cs: "Voda / mléko (1,0 g/ml)" },
  { id: "oil", value: "0.92", en: "Cooking oil (0.92 g/ml)", cs: "Olej (0,92 g/ml)" },
  { id: "honey", value: "1.42", en: "Honey (1.42 g/ml)", cs: "Med (1,42 g/ml)" },
  { id: "icecream", value: "0.55", en: "Ice cream (0.55 g/ml)", cs: "Zmrzlina (0,55 g/ml)" },
] as const;

function num(raw: string): number {
  const clean = raw.trim().replace(",", ".");
  if (!clean) return NaN;
  const parsed = Number(clean);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function makeDraft(index: number, unit: UnitId = "g"): DraftItem {
  return {
    id: crypto.randomUUID(),
    name: "",
    price: "",
    packCount: "1",
    size: "",
    unit,
    discountPercent: "",
  };
}

export function UnitComparatorPanel({
  locale,
  onAddBestToList,
}: {
  locale: Locale;
  onAddBestToList?: (name: string, quantity: string, price: number) => void;
}) {
  const cs = locale === "cs";
  const [items, setItems] = useState<DraftItem[]>(() => [makeDraft(1, "g"), makeDraft(2, "g")]);
  const [targetUnitId, setTargetUnitId] = useState("100g");
  const [useDensity, setUseDensity] = useState(false);
  const [densityText, setDensityText] = useState("1.0");
  const [addedNotice, setAddedNotice] = useState("");

  const firstValidUnit = items[0]?.unit ?? "g";
  const primaryDim = UNIT_DEFINITIONS[firstValidUnit].dimension;
  const hasMassAndVolume =
    items.some((item) => UNIT_DEFINITIONS[item.unit].dimension === "mass") &&
    items.some((item) => UNIT_DEFINITIONS[item.unit].dimension === "volume");

  const availableTargets = useMemo(() => {
    const dims = new Set(items.map((item) => UNIT_DEFINITIONS[item.unit].dimension));
    if (dims.size === 1) {
      return compatibleTargets(primaryDim, useDensity);
    }
    return TARGET_UNITS;
  }, [items, primaryDim, useDensity]);

  const parsedInputs: ComparisonItemInput[] = useMemo(
    () =>
      items.map((item, index) => ({
        id: item.id,
        name: item.name.trim() || `${cs ? "Položka" : "Item"} ${index + 1}`,
        price: num(item.price),
        packCount: num(item.packCount || "1"),
        size: num(item.size),
        unit: item.unit,
        discountPercent: item.discountPercent.trim() ? num(item.discountPercent) : 0,
      })),
    [items, cs],
  );

  const densityValue = useDensity ? num(densityText) : null;
  const results = useMemo(
    () => compareUnitPrices(parsedInputs, { targetUnitId, densityGPerMl: densityValue }),
    [parsedInputs, targetUnitId, densityValue],
  );

  const activeTarget = TARGET_UNITS.find((entry) => entry.id === targetUnitId) ?? TARGET_UNITS[0]!;
  const targetLabel = cs ? activeTarget.labelCs : activeTarget.labelEn;

  const ranked = useMemo(() => {
    const byId = new Map(results.map((r) => [r.id, r]));
    return items
      .map((item, idx) => ({ item, idx, result: byId.get(item.id)! }))
      .sort((a, b) => {
        if (a.result.rank !== null && b.result.rank !== null) return a.result.rank - b.result.rank;
        if (a.result.rank !== null) return -1;
        if (b.result.rank !== null) return 1;
        return a.idx - b.idx;
      });
  }, [items, results]);

  const bestEntry = ranked.find((entry) => entry.result.isBest && entry.result.unitPrice !== null);

  function updateItem(id: string, patch: Partial<DraftItem>) {
    setItems((current) => current.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)));
    setAddedNotice("");
  }

  function addRow() {
    const lastUnit = items[items.length - 1]?.unit ?? "g";
    setItems((current) => [...current, makeDraft(current.length + 1, lastUnit)]);
  }

  function removeRow(id: string) {
    if (items.length <= 2) return;
    setItems((current) => current.filter((entry) => entry.id !== id));
  }

  function changeFirstUnit(id: string, nextUnit: UnitId) {
    const isFirst = items[0]?.id === id;
    const prevDim = UNIT_DEFINITIONS[items[0]?.unit ?? "g"].dimension;
    const nextDim = UNIT_DEFINITIONS[nextUnit].dimension;
    updateItem(id, { unit: nextUnit });
    if (isFirst && prevDim !== nextDim && !useDensity) {
      setTargetUnitId(defaultTargetForUnit(nextUnit));
    }
  }

  const fmt = (value: number) =>
    value.toLocaleString(cs ? "cs-CZ" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="stack">
      <div className="card stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2>{cs ? "Porovnání jednotkové ceny více položek" : "Multi-product unit price comparison"}</h2>
          <button type="button" className="secondary" onClick={addRow}>
            {cs ? "+ Přidat potravinu / položku" : "+ Add product"}
          </button>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          {cs
            ? "Porovnání výrobků napříč hmotností, objemem, kusy, útržky, dávkami, délkou či plochou včetně vícebalení a slev."
            : "Compare items across weight, volume, pieces, sheets, doses, length or area, including multipacks and discounts."}
        </p>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="cmp-target">{cs ? "Porovnat cenu za" : "Compare price per"}</label>
            <select id="cmp-target" value={targetUnitId} onChange={(event) => setTargetUnitId(event.target.value)}>
              {availableTargets.map((option) => (
                <option key={option.id} value={option.id}>
                  {cs ? option.labelCs : option.labelEn}
                </option>
              ))}
            </select>
          </div>
          <label className="ls-check">
            <input
              type="checkbox"
              checked={useDensity}
              onChange={(event) => setUseDensity(event.target.checked)}
            />
            {cs ? "Převádět hmotnost ↔ objem (hustota)" : "Bridge weight ↔ volume (density)"}
          </label>
        </div>

        {(useDensity || hasMassAndVolume) && (
          <div className="form-grid">
            {useDensity ? (
              <>
                <div className="field">
                  <label htmlFor="cmp-density">{cs ? "Hustota (g/ml)" : "Density (g/ml)"}</label>
                  <input
                    id="cmp-density"
                    inputMode="decimal"
                    value={densityText}
                    onChange={(event) => setDensityText(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="cmp-density-preset">{cs ? "Předvolba hustoty" : "Density preset"}</label>
                  <select
                    id="cmp-density-preset"
                    value=""
                    onChange={(event) => {
                      if (event.target.value) setDensityText(event.target.value);
                    }}
                  >
                    <option value="">{cs ? "Vybrat…" : "Choose…"}</option>
                    {DENSITY_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.value}>
                        {cs ? preset.cs : preset.en}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <p className="notice" style={{ margin: 0 }}>
                {cs
                  ? "Mícháte hmotnost a objem (např. gramy a litry). Zapněte přepínač hustoty výše, pokud chcete porovnat třeba zmrzlinu v ml proti gramům."
                  : "You mixed mass and volume units. Enable the density bridge above to compare e.g. ml vs g."}
              </p>
            )}
          </div>
        )}

        <div className="stack">
          {items.map((item, index) => (
            <div key={item.id} className="card stack cmp-row">
              <div className="ls-card-head">
                <strong>{cs ? `Položka ${index + 1}` : `Product ${index + 1}`}</strong>
                {items.length > 2 && (
                  <button
                    type="button"
                    className="secondary"
                    aria-label={`${cs ? "Odebrat položku" : "Remove product"} ${index + 1}`}
                    onClick={() => removeRow(item.id)}
                  >
                    {cs ? "Odebrat" : "Remove"}
                  </button>
                )}
              </div>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor={`cmp-name-${item.id}`}>{cs ? "Název (volitelně)" : "Name (optional)"}</label>
                  <input
                    id={`cmp-name-${item.id}`}
                    value={item.name}
                    maxLength={80}
                    onChange={(event) => updateItem(item.id, { name: event.target.value })}
                    placeholder={cs ? `Výrobek ${index + 1}` : `Product ${index + 1}`}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`cmp-price-${item.id}`}>{cs ? "Cena za balení" : "Pack price"}</label>
                  <input
                    id={`cmp-price-${item.id}`}
                    inputMode="decimal"
                    value={item.price}
                    onChange={(event) => updateItem(item.id, { price: event.target.value })}
                    placeholder="49.90"
                  />
                </div>
                <div className="field">
                  <label htmlFor={`cmp-pack-${item.id}`}>{cs ? "Kusů v balení" : "Pack count"}</label>
                  <input
                    id={`cmp-pack-${item.id}`}
                    inputMode="decimal"
                    value={item.packCount}
                    onChange={(event) => updateItem(item.id, { packCount: event.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`cmp-size-${item.id}`}>{cs ? "Velikost 1 ks" : "Size per item"}</label>
                  <input
                    id={`cmp-size-${item.id}`}
                    inputMode="decimal"
                    value={item.size}
                    onChange={(event) => updateItem(item.id, { size: event.target.value })}
                    placeholder="150"
                  />
                </div>
                <div className="field">
                  <label htmlFor={`cmp-unit-${item.id}`}>{cs ? "Jednotka" : "Unit"}</label>
                  <select
                    id={`cmp-unit-${item.id}`}
                    value={item.unit}
                    onChange={(event) => changeFirstUnit(item.id, event.target.value as UnitId)}
                  >
                    {DIMENSION_ORDER.map((dim) => (
                      <optgroup key={dim} label={cs ? DIMENSION_LABELS[dim].cs : DIMENSION_LABELS[dim].en}>
                        {Object.values(UNIT_DEFINITIONS)
                          .filter((u) => u.dimension === dim)
                          .map((u) => (
                            <option key={u.id} value={u.id}>
                              {cs ? u.labelCs : u.labelEn}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor={`cmp-disc-${item.id}`}>{cs ? "Sleva % (volitelně)" : "Discount % (optional)"}</label>
                  <input
                    id={`cmp-disc-${item.id}`}
                    inputMode="decimal"
                    value={item.discountPercent}
                    onChange={(event) => updateItem(item.id, { discountPercent: event.target.value })}
                    placeholder="0"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card stack" aria-live="polite">
        <h2>{cs ? "Výsledek porovnání" : "Comparison results"}</h2>
        <ul className="ls-list" aria-label={cs ? "Pořadí podle výhodnosti" : "Ranked value results"}>
          {ranked.map(({ item, idx, result }) => (
            <li key={item.id} className="ls-item cmp-result-row">
              <div className="ls-item-text">
                <strong>
                  {result.rank !== null ? `#${result.rank} ` : ""}
                  {item.name.trim() || `${cs ? "Položka" : "Product"} ${idx + 1}`}
                </strong>
                {result.isBest && result.unitPrice !== null && (
                  <span className="cmp-badge">{cs ? "Nejvýhodnější" : "Best value"}</span>
                )}
                {result.unitPrice !== null ? (
                  <span>
                    {fmt(result.unitPrice)} / {targetLabel}
                    {result.percentMoreExpensive !== null && result.percentMoreExpensive > 0.05 && (
                      <small className="muted">
                        {" "}
                        (+{result.percentMoreExpensive.toFixed(1)} % · +{fmt(result.extraPerTarget ?? 0)} / {targetLabel})
                      </small>
                    )}
                  </span>
                ) : result.error === "incompatibleDimension" ? (
                  <small className="error">
                    {cs
                      ? `Nelze převést jednotku „${UNIT_DEFINITIONS[item.unit].labelCs}“ na ${targetLabel}.`
                      : `Cannot convert “${UNIT_DEFINITIONS[item.unit].labelEn}” to ${targetLabel}.`}
                  </small>
                ) : (
                  <small className="muted">{cs ? "Vyplňte cenu a velikost." : "Enter price and size."}</small>
                )}
              </div>
            </li>
          ))}
        </ul>

        {bestEntry && onAddBestToList && (
          <div className="row">
            <button
              type="button"
              className="primary"
              onClick={() => {
                const qty =
                  Number(bestEntry.item.packCount) > 1
                    ? `${bestEntry.item.packCount}×${bestEntry.item.size} ${UNIT_DEFINITIONS[bestEntry.item.unit][cs ? "labelCs" : "labelEn"]}`
                    : `${bestEntry.item.size} ${UNIT_DEFINITIONS[bestEntry.item.unit][cs ? "labelCs" : "labelEn"]}`;
                onAddBestToList(
                  bestEntry.result.name,
                  qty,
                  Math.round(bestEntry.result.effectivePrice * 100) / 100,
                );
                setAddedNotice(cs ? "Nejvýhodnější položka přidána do seznamu." : "Best-value product added to active list.");
              }}
            >
              {cs ? "Přidat nejvýhodnější do aktivního seznamu" : "Add best value to active list"}
            </button>
            {addedNotice && <span role="status">{addedNotice}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
