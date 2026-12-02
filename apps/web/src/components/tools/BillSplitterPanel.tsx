"use client";

import { useMemo, useState } from "react";
import { calculateBillSplit, type ShoppingItemData, type SplitParticipant } from "@site/core";

type Locale = "en" | "cs";

interface PersonDraft {
  id: string;
  name: string;
  weight: string;
  paid: string;
}

function parseNonNeg(raw: string): number {
  const clean = raw.trim().replace(",", ".");
  if (!clean) return 0;
  const parsed = Number(clean);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function BillSplitterPanel({
  locale,
  activeListName,
  activeItems,
}: {
  locale: Locale;
  activeListName?: string;
  activeItems?: ShoppingItemData[];
}) {
  const cs = locale === "cs";
  const [totalText, setTotalText] = useState("0");
  const [people, setPeople] = useState<PersonDraft[]>(() => [
    { id: crypto.randomUUID(), name: cs ? "Osoba 1" : "Person 1", weight: "1", paid: "0" },
    { id: crypto.randomUUID(), name: cs ? "Osoba 2" : "Person 2", weight: "1", paid: "0" },
  ]);
  const [itemOwners, setItemOwners] = useState<Record<string, string[]>>({});
  const [showItemized, setShowItemized] = useState(false);

  const pricedItems = useMemo(
    () => (activeItems ?? []).filter((item) => item.price !== null && item.price > 0),
    [activeItems],
  );

  const participants: SplitParticipant[] = useMemo(() => {
    if (showItemized && pricedItems.length > 0) {
      const owedById = new Map<string, number>();
      for (const p of people) owedById.set(p.id, 0);
      for (const item of pricedItems) {
        const assigned = itemOwners[item.id]?.filter((id) => people.some((p) => p.id === id)) ?? [];
        const targets = assigned.length > 0 ? assigned : people.map((p) => p.id);
        const part = (item.price ?? 0) / Math.max(1, targets.length);
        for (const id of targets) {
          owedById.set(id, (owedById.get(id) ?? 0) + part);
        }
      }
      return people.map((person, index) => ({
        id: person.id,
        name: person.name.trim() || `${cs ? "Osoba" : "Person"} ${index + 1}`,
        weight: owedById.get(person.id) ?? 0,
        paid: parseNonNeg(person.paid),
      }));
    }
    return people.map((person, index) => ({
      id: person.id,
      name: person.name.trim() || `${cs ? "Osoba" : "Person"} ${index + 1}`,
      weight: parseNonNeg(person.weight),
      paid: parseNonNeg(person.paid),
    }));
  }, [people, showItemized, pricedItems, itemOwners, cs]);

  const itemizedTotal = useMemo(
    () => Math.round(pricedItems.reduce((sum, item) => sum + (item.price ?? 0), 0) * 100) / 100,
    [pricedItems],
  );

  const effectiveTotal = showItemized && pricedItems.length > 0 ? itemizedTotal : parseNonNeg(totalText);
  const split = useMemo(() => calculateBillSplit(effectiveTotal, participants), [effectiveTotal, participants]);

  const fmt = (value: number) =>
    value.toLocaleString(cs ? "cs-CZ" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function updatePerson(id: string, patch: Partial<PersonDraft>) {
    setPeople((current) => current.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function addPerson() {
    setPeople((current) => [
      ...current,
      { id: crypto.randomUUID(), name: `${cs ? "Osoba" : "Person"} ${current.length + 1}`, weight: "1", paid: "0" },
    ]);
  }

  function removePerson(id: string) {
    if (people.length <= 2) return;
    setPeople((current) => current.filter((p) => p.id !== id));
  }

  function toggleItemOwner(itemId: string, personId: string) {
    setItemOwners((current) => {
      const existing = current[itemId] ?? [];
      const next = existing.includes(personId) ? existing.filter((id) => id !== personId) : [...existing, personId];
      return { ...current, [itemId]: next };
    });
  }

  return (
    <div className="stack">
      <div className="card stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2>{cs ? "Rozdělení společného účtu" : "Split shared bill"}</h2>
          <button type="button" className="secondary" onClick={addPerson}>
            {cs ? "+ Přidat osobu" : "+ Add person"}
          </button>
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="split-total">{cs ? "Celková částka účtu" : "Total bill amount"}</label>
            <input
              id="split-total"
              inputMode="decimal"
              value={showItemized ? String(itemizedTotal) : totalText}
              disabled={showItemized}
              onChange={(event) => setTotalText(event.target.value)}
            />
          </div>
          {pricedItems.length > 0 && (
            <div className="row">
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setShowItemized(false);
                  setTotalText(String(itemizedTotal).replace(".", cs ? "," : "."));
                }}
              >
                {cs
                  ? `Načíst součet ze seznamu „${activeListName}“ (${fmt(itemizedTotal)})`
                  : `Use total from “${activeListName}” (${fmt(itemizedTotal)})`}
              </button>
              <label className="ls-check">
                <input
                  type="checkbox"
                  checked={showItemized}
                  onChange={(event) => setShowItemized(event.target.checked)}
                />
                {cs ? "Rozdělit po položkách seznamu" : "Split by list items"}
              </label>
            </div>
          )}
        </div>

        <div className="stack">
          {people.map((person, index) => (
            <div key={person.id} className="form-grid cmp-row card">
              <div className="field">
                <label htmlFor={`person-name-${person.id}`}>{cs ? `Osoba ${index + 1}` : `Person ${index + 1}`}</label>
                <input
                  id={`person-name-${person.id}`}
                  value={person.name}
                  maxLength={60}
                  onChange={(event) => updatePerson(person.id, { name: event.target.value })}
                />
              </div>
              {!showItemized && (
                <div className="field">
                  <label htmlFor={`person-weight-${person.id}`}>{cs ? "Podíl (váha)" : "Share weight"}</label>
                  <input
                    id={`person-weight-${person.id}`}
                    inputMode="decimal"
                    value={person.weight}
                    onChange={(event) => updatePerson(person.id, { weight: event.target.value })}
                  />
                </div>
              )}
              <div className="field">
                <label htmlFor={`person-paid-${person.id}`}>{cs ? "Zaplatil/a předem" : "Already paid"}</label>
                <input
                  id={`person-paid-${person.id}`}
                  inputMode="decimal"
                  value={person.paid}
                  onChange={(event) => updatePerson(person.id, { paid: event.target.value })}
                />
              </div>
              {people.length > 2 && (
                <button type="button" className="secondary" onClick={() => removePerson(person.id)}>
                  {cs ? "Odebrat" : "Remove"}
                </button>
              )}
            </div>
          ))}
        </div>

        {showItemized && pricedItems.length > 0 && (
          <div className="stack">
            <h3>{cs ? "Přiřazení položek (prázdné = všichni rovným dílem)" : "Assign items (none checked = split evenly)"}</h3>
            <ul className="ls-list" aria-label={cs ? "Položky k rozdělení" : "Items to split"}>
              {pricedItems.map((item) => (
                <li key={item.id} className="stack" style={{ padding: "0.5rem 0", borderBottom: "1px solid var(--border)" }}>
                  <div>
                    <strong>{item.name}</strong> <small className="muted">({fmt(item.price ?? 0)})</small>
                  </div>
                  <div className="row">
                    {people.map((person, idx) => (
                      <label key={person.id} className="ls-check">
                        <input
                          type="checkbox"
                          checked={(itemOwners[item.id] ?? []).includes(person.id)}
                          onChange={() => toggleItemOwner(item.id, person.id)}
                        />
                        {person.name.trim() || `${cs ? "Osoba" : "Person"} ${idx + 1}`}
                      </label>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="card stack" aria-live="polite">
        <h2>{cs ? "Vyrovnání" : "Settlement"}</h2>
        {split.unbalanced && (
          <p className="notice" style={{ margin: 0 }}>
            {cs
              ? `Pozor: součet zaplacených částek (${fmt(split.totalPaid)}) nesouhlasí s celkovou částkou (${fmt(split.total)}).`
              : `Note: total paid (${fmt(split.totalPaid)}) differs from the bill total (${fmt(split.total)}).`}
          </p>
        )}
        <ul className="ls-list" aria-label={cs ? "Podíly osob" : "Participant shares"}>
          {split.shares.map((share) => (
            <li key={share.id} className="ls-item">
              <div className="ls-item-text">
                <strong>{share.name}:</strong>
                <span>
                  {cs ? "podíl" : "share"} {fmt(share.owed)}
                </span>
                {share.paid > 0 && (
                  <small className="muted">
                    ({cs ? "zaplaceno" : "paid"} {fmt(share.paid)} · {share.net >= 0 ? "+" : ""}
                    {fmt(share.net)})
                  </small>
                )}
              </div>
            </li>
          ))}
        </ul>

        {split.transfers.length > 0 && (
          <div className="stack">
            <h3>{cs ? "Kdo komu pošle" : "Who pays whom"}</h3>
            <ul>
              {split.transfers.map((tr) => (
                <li key={`${tr.fromId}-${tr.toId}`}>
                  <strong>{tr.fromName}</strong> → <strong>{tr.toName}</strong>: {fmt(tr.amount)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
