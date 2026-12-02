"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { parseShoppingListImport, type ShoppingItemData, type ShoppingListData } from "@site/core";
import { PageHeading } from "../Site";
import { useRecords } from "./useRecords";
import { fileSlug, filterItems, importErrorText, moveItem, parsePrice, total, type StatusFilter } from "./shoppingLogic";
import { UnitComparatorPanel } from "./UnitComparatorPanel";
import { BillSplitterPanel } from "./BillSplitterPanel";
import "./loyalty-shopping.css";

type Locale = "en" | "cs";
type Text = { en: string; cs: string };
type Tab = "lists" | "compare" | "split";
const ACTIVE_KEY = "shopping-active-list";

export function ShoppingTool({ locale }: { locale: Locale }) {
  const cs = locale === "cs";
  const t = (text: Text) => (cs ? text.cs : text.en);
  const { records: lists, loaded, error, save, update, remove } = useRecords<ShoppingListData>("shoppingLists");
  const [activeId, setActiveId] = useState("");
  const active = lists.find((list) => list.id === activeId) ?? lists[0];
  const [listName, setListName] = useState("");
  const [itemName, setItemName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [category, setCategory] = useState("");
  const [price, setPrice] = useState("");
  const [editingItem, setEditingItem] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [notice, setNotice] = useState<Text | string | null>(null);
  const [fieldError, setFieldError] = useState<Text | null>(null);
  const [tab, setTab] = useState<Tab>("lists");
  const [renamingList, setRenamingList] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDeleteList, setConfirmDeleteList] = useState(false);
  const [pending, setPending] = useState<{ list: ShoppingListData; confirmReplace: boolean } | null>(null);
  const [importKey, setImportKey] = useState(0);
  const nameRef = useRef<HTMLInputElement>(null);
  const itemFormRef = useRef<HTMLFormElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const newListRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLSelectElement>(null);
  const say = (text: Text | string) => setNotice(text);
  const noticeText = notice === null ? "" : typeof notice === "string" ? notice : t(notice);

  useEffect(() => {
    try { setActiveId(window.localStorage.getItem(ACTIVE_KEY) ?? ""); } catch { /* storage may be blocked */ }
  }, []);
  const activeKey = active?.id ?? "";
  useEffect(() => {
    clearItemForm();
    setConfirmDeleteList(false);
    setRenamingList(false);
    setQuery(""); setStatus("all");
  }, [activeKey]);

  async function saveRename(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active) return;
    const clean = renameDraft.trim();
    if (!clean) return;
    const ok = await update(active.id, (list) => ({ ...list, name: clean.slice(0, 100), updatedAt: Date.now() }));
    if (ok) {
      setRenamingList(false);
      say({ en: "List renamed.", cs: "Seznam byl přejmenován." });
      pickerRef.current?.focus();
    }
  }

  async function addFromComparator(name: string, qty: string, priceValue: number) {
    if (!active) return;
    const ok = await update(active.id, (list) => ({
      ...list,
      items: [
        ...list.items,
        { id: crypto.randomUUID(), name: name.slice(0, 150), quantity: qty.slice(0, 30) || "1", category: "", price: priceValue, checked: false },
      ],
      updatedAt: Date.now(),
    }));
    if (ok) say({ en: `Added “${name}” to ${active.name}.`, cs: `Položka „${name}“ přidána do seznamu ${active.name}.` });
  }

  function clearItemForm() { setItemName(""); setQuantity("1"); setCategory(""); setPrice(""); setEditingItem(""); setFieldError(null); }
  function chooseList(id: string) {
    setActiveId(id);
    try { window.localStorage.setItem(ACTIVE_KEY, id); } catch { /* ignore */ }
  }

  async function addList(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = listName.trim();
    if (!clean) return;
    const list: ShoppingListData = { id: crypto.randomUUID(), name: clean, items: [], updatedAt: Date.now() };
    if (await save(list)) { chooseList(list.id); setListName(""); }
  }

  async function submitItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active) return;
    const cleanName = itemName.trim();
    if (!cleanName) { setFieldError({ en: "Enter an item name.", cs: "Zadejte název položky." }); nameRef.current?.focus(); return; }
    const parsed = parsePrice(price);
    if (parsed === "invalid") { setFieldError({ en: "Enter a price such as 12.50, or leave it empty.", cs: "Zadejte cenu, např. 12,50, nebo pole nechte prázdné." }); return; }
    const editId = editingItem;
    const draft = { name: cleanName, quantity: quantity.trim() || "1", category: category.trim(), price: parsed };
    const ok = await update(active.id, (list) => ({
      ...list,
      items: editId && list.items.some((entry) => entry.id === editId)
        ? list.items.map((entry) => entry.id === editId ? { ...entry, ...draft } : entry)
        : [...list.items, { id: crypto.randomUUID(), ...draft, checked: false } satisfies ShoppingItemData],
      updatedAt: Date.now(),
    }));
    if (!ok) return;
    clearItemForm();
    nameRef.current?.focus();
  }

  const changeItems = (change: (items: ShoppingItemData[]) => ShoppingItemData[]) => active ? update(active.id, (list) => ({ ...list, items: change(list.items), updatedAt: Date.now() })) : Promise.resolve(false);
  const toggleItem = (id: string, checked: boolean) => void changeItems((items) => items.map((entry) => entry.id === id ? { ...entry, checked } : entry));
  const removeItem = (id: string) => { if (editingItem === id) clearItemForm(); void changeItems((items) => items.filter((entry) => entry.id !== id)); };

  function startEdit(item: ShoppingItemData) {
    setEditingItem(item.id); setItemName(item.name); setQuantity(item.quantity); setCategory(item.category); setPrice(item.price === null ? "" : String(item.price).replace(".", cs ? "," : ".")); setFieldError(null);
    itemFormRef.current?.scrollIntoView({ block: "center" });
    nameRef.current?.focus({ preventScroll: true });
  }

  function exportList() {
    if (!active) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify({ format: "shopping-list", version: 1, list: active }, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `${fileSlug(active.name)}.json`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function readImport(file?: File) {
    setImportKey((key) => key + 1);
    if (!file) return;
    if (file.size > 1024 * 1024) { say({ en: "The file exceeds 1 MB.", cs: "Soubor je větší než 1 MB." }); return; }
    try {
      setPending({ list: parseShoppingListImport(await file.text()), confirmReplace: false });
      setNotice(null);
    } catch (reason) {
      say(importErrorText(reason));
    }
  }

  function cancelImport() {
    flushSync(() => setPending(null));
    document.getElementById("shopping-import")?.focus();
  }

  async function applyImport(mode: "new" | "replace") {
    if (!pending) return;
    const items = pending.list.items.map((item) => ({ ...item, id: crypto.randomUUID() }));
    if (mode === "replace" && active) {
      if (!await update(active.id, (list) => ({ ...list, items, updatedAt: Date.now() }))) return;
      chooseList(active.id);
    } else {
      const list: ShoppingListData = { id: crypto.randomUUID(), name: pending.list.name, items, updatedAt: Date.now() };
      if (!await save(list)) return;
      chooseList(list.id);
    }
    setPending(null);
    say({ en: "List imported.", cs: "Seznam byl importován." });
  }

  const visible = active ? filterItems(active.items, query, status) : [];
  const visibleIds = new Set(visible.map((item) => item.id));
  const doneCount = active?.items.filter((item) => item.checked).length ?? 0;
  const sum = active ? total(active.items) : 0;
  const money = (value: number) => value.toLocaleString(cs ? "cs-CZ" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return <section className="ls-tool">
    <PageHeading locale={locale} title={cs ? "Nákupní seznamy" : "Shopping lists"} subtitle={cs ? "Seznamy, srovnání cen za jednotku a rozdělení účtu." : "Lists, unit-price comparator, and group bill splitting."} />
    <div className="row ls-tabs" role="tablist" aria-label={cs ? "Nástroje pro nákupy" : "Shopping utilities"}>
      <button type="button" role="tab" aria-selected={tab === "lists"} className={tab === "lists" ? "primary" : "secondary"} onClick={() => setTab("lists")}>{cs ? "Seznamy" : "Lists"}</button>
      <button type="button" role="tab" aria-selected={tab === "compare"} className={tab === "compare" ? "primary" : "secondary"} onClick={() => setTab("compare")}>{cs ? "Porovnání cen" : "Unit comparator"}</button>
      <button type="button" role="tab" aria-selected={tab === "split"} className={tab === "split" ? "primary" : "secondary"} onClick={() => setTab("split")}>{cs ? "Rozdělení účtu" : "Split bill"}</button>
    </div>
    <p ref={statusRef} tabIndex={-1} role="status" aria-live="polite" className={error ? "error" : "muted"}>{error || noticeText}</p>
    {tab === "compare" && <UnitComparatorPanel locale={locale} onAddBestToList={active ? (n, q, p) => { void addFromComparator(n, q, p); } : undefined} />}
    {tab === "split" && <BillSplitterPanel locale={locale} activeListName={active?.name} activeItems={active?.items} />}
    {tab === "lists" && <>
    <div className="stack">
      {loaded && lists.length > 0 && <div className="ls-list-header">
        <div className="field"><label htmlFor="list-picker">{cs ? "Aktivní seznam" : "Active list"}</label><select ref={pickerRef} id="list-picker" value={active?.id ?? ""} onChange={(event) => chooseList(event.target.value)}>{lists.map((list) => <option value={list.id} key={list.id}>{list.name}</option>)}</select></div>
        {active && !renamingList && <div className="row"><button type="button" id="shopping-rename-list" className="secondary" onClick={() => { setRenameDraft(active.name); setRenamingList(true); }}>{cs ? "Přejmenovat seznam" : "Rename list"}</button></div>}
        {active && renamingList && <form className="row" onSubmit={(event) => void saveRename(event)}>
          <div className="field" style={{ flex: "1 1 12rem" }}><label htmlFor="rename-list-input">{cs ? "Nový název seznamu" : "New list name"}</label><input id="rename-list-input" value={renameDraft} onChange={(event) => setRenameDraft(event.target.value)} maxLength={100} required autoFocus /></div>
          <button type="submit" className="primary">{cs ? "Uložit název" : "Save name"}</button>
          <button type="button" className="secondary" onClick={() => { flushSync(() => setRenamingList(false)); document.getElementById("shopping-rename-list")?.focus(); }}>{cs ? "Zrušit" : "Cancel"}</button>
        </form>}
      </div>}
      {!loaded && <p className="muted">…</p>}
      {active && <>
        <form ref={itemFormRef} className="card stack" noValidate onSubmit={(event) => void submitItem(event)}>
          <h2>{editingItem ? (cs ? "Upravit položku" : "Edit item") : (cs ? "Přidat položku" : "Add an item")}</h2>
          <div className="field"><label htmlFor="item-name">{cs ? "Položka" : "Item"}</label><input ref={nameRef} id="item-name" required value={itemName} onChange={(event) => setItemName(event.target.value)} maxLength={150} enterKeyHint="done" autoComplete="off" aria-invalid={fieldError ? true : undefined} aria-describedby={fieldError ? "item-error" : undefined} /></div>
          <div className="form-grid"><div className="field"><label htmlFor="item-quantity">{cs ? "Množství" : "Quantity"}</label><input id="item-quantity" value={quantity} onChange={(event) => setQuantity(event.target.value)} maxLength={30} autoComplete="off" /></div><div className="field"><label htmlFor="item-category">{cs ? "Kategorie" : "Category"}</label><input id="item-category" value={category} onChange={(event) => setCategory(event.target.value)} maxLength={60} autoComplete="off" /></div><div className="field"><label htmlFor="item-price">{cs ? "Cena (volitelně)" : "Price (optional)"}</label><input id="item-price" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} maxLength={12} autoComplete="off" /></div></div>
          {fieldError && <p id="item-error" role="alert" className="error" style={{ margin: 0 }}>{t(fieldError)}</p>}
          <div className="row"><button type="submit" className="primary">{editingItem ? (cs ? "Uložit změny" : "Save changes") : (cs ? "Přidat" : "Add item")}</button>{editingItem && <button type="button" className="secondary" onClick={clearItemForm}>{cs ? "Zrušit" : "Cancel"}</button>}</div>
        </form>

        <div className="form-grid"><div className="field"><label htmlFor="item-filter">{cs ? "Filtrovat položky" : "Filter items"}</label><input id="item-filter" type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></div><div className="field"><label htmlFor="item-status">{cs ? "Zobrazit" : "Show"}</label><select id="item-status" value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)}><option value="all">{cs ? "Vše" : "All"}</option><option value="open">{cs ? "Nezakoupené" : "To buy"}</option><option value="done">{cs ? "Zakoupené" : "Done"}</option></select></div></div>
        <p className="muted" style={{ margin: 0 }} data-testid="list-summary">{cs ? `${doneCount} z ${active.items.length} hotovo` : `${doneCount} of ${active.items.length} done`}{sum > 0 && ` · ${cs ? "Celkem" : "Total"}: ${money(sum)}`}</p>

        <ul className="card ls-list" aria-label={cs ? "Položky seznamu" : "List items"}>
          {visible.map((item) => {
            const first = visible[0]?.id === item.id; const last = visible[visible.length - 1]?.id === item.id;
            return <li className={`ls-item${item.checked ? " done" : ""}`} key={item.id}>
              <input type="checkbox" id={`chk-${item.id}`} style={{ width: "1.6rem", height: "1.6rem" }} checked={item.checked} aria-label={`${cs ? "Dokončeno" : "Done"}: ${item.name}`} onChange={(event) => toggleItem(item.id, event.target.checked)} />
              <label htmlFor={`chk-${item.id}`} className="ls-item-text"><span>{item.quantity} × {item.name}</span>{item.category && <small> · {item.category}</small>}{item.price !== null && <small> · {money(item.price)}</small>}</label>
              <div className="ls-item-actions">
                <button type="button" className="secondary" aria-label={`${cs ? "Posunout nahoru" : "Move up"}: ${item.name}`} disabled={first} onClick={() => void changeItems((items) => moveItem(items, item.id, -1, visibleIds))}>↑</button>
                <button type="button" className="secondary" aria-label={`${cs ? "Posunout dolů" : "Move down"}: ${item.name}`} disabled={last} onClick={() => void changeItems((items) => moveItem(items, item.id, 1, visibleIds))}>↓</button>
                <button type="button" className="secondary" aria-label={`${cs ? "Upravit" : "Edit"}: ${item.name}`} onClick={() => startEdit(item)}>{cs ? "Upravit" : "Edit"}</button>
                <button type="button" className="secondary" aria-label={`${cs ? "Odebrat" : "Remove"}: ${item.name}`} onClick={() => removeItem(item.id)}>{cs ? "Odebrat" : "Remove"}</button>
              </div>
            </li>;
          })}
        </ul>
        {visible.length === 0 && <p className="muted">{active.items.length === 0 ? (cs ? "Seznam je prázdný. Přidejte první položku." : "This list is empty. Add your first item.") : (cs ? "Žádná položka neodpovídá filtru." : "No items match the filter.")}</p>}
        {doneCount > 0 && <div className="row"><button type="button" className="secondary" onClick={() => void changeItems((items) => items.filter((entry) => !entry.checked))}>{cs ? `Odebrat hotové (${doneCount})` : `Remove checked (${doneCount})`}</button></div>}
      </>}
      {loaded && !active && <p className="muted">{cs ? "Vytvořte svůj první seznam." : "Create your first list."}</p>}
    </div>

    <form className="card stack section" onSubmit={(event) => void addList(event)}>
      <div className="field"><label htmlFor="new-list">{cs ? "Nový seznam" : "New list"}</label><input ref={newListRef} id="new-list" value={listName} onChange={(event) => setListName(event.target.value)} maxLength={100} placeholder={cs ? "Název seznamu" : "List name"} autoComplete="off" required /></div>
      <div className="row"><button type="submit" className="primary">{cs ? "Vytvořit" : "Create"}</button></div>
    </form>

    <div className="card stack">
      <h2>{cs ? "Správa seznamu" : "Manage list"}</h2>
      <div className="row">
        {active && <button type="button" className="secondary" onClick={exportList}>{cs ? "Exportovat seznam" : "Export list"}</button>}
        <label className="button secondary ls-file">{cs ? "Importovat seznam" : "Import list"}<input key={importKey} id="shopping-import" type="file" accept=".json,application/json" aria-label={cs ? "Importovat seznam" : "Import list"} onChange={(event) => void readImport(event.target.files?.[0])} /></label>
        {active && !confirmDeleteList && <button type="button" className="secondary" id="shopping-delete-list" onClick={() => setConfirmDeleteList(true)}>{cs ? "Smazat seznam" : "Delete list"}</button>}
      </div>
      {active && confirmDeleteList && <div className="ls-confirm" role="group" aria-label={cs ? "Potvrzení smazání seznamu" : "Confirm list deletion"}><span>{cs ? `Smazat seznam „${active.name}“?` : `Delete list “${active.name}”?`}</span><div className="row"><button type="button" className="primary" onClick={() => { const remaining = lists.length - 1; setConfirmDeleteList(false); void remove(active.id).then((ok) => { if (ok) { say({ en: "List deleted.", cs: "Seznam byl smazán." }); requestAnimationFrame(() => { if (remaining > 0) pickerRef.current?.focus(); else newListRef.current?.focus(); }); } }); }}>{cs ? "Ano, smazat seznam" : "Yes, delete list"}</button><button type="button" className="secondary" autoFocus onClick={() => { flushSync(() => setConfirmDeleteList(false)); document.getElementById("shopping-delete-list")?.focus(); }}>{cs ? "Zrušit" : "Cancel"}</button></div></div>}
      {pending && <div className="ls-confirm" role="group" aria-label={cs ? "Potvrzení importu" : "Import confirmation"}>
        <p style={{ margin: 0 }}>{cs ? `Načten seznam „${pending.list.name}“ (${pending.list.items.length} položek).` : `Read list “${pending.list.name}” (${pending.list.items.length} items).`}</p>
        {pending.confirmReplace && active
          ? <><p className="error" style={{ margin: 0 }}>{cs ? `Položky seznamu „${active.name}“ budou nahrazeny. Pokračovat?` : `Items of “${active.name}” will be replaced. Continue?`}</p><div className="row"><button type="button" className="primary" onClick={() => void applyImport("replace")}>{cs ? "Ano, nahradit" : "Yes, replace"}</button><button type="button" className="secondary" autoFocus onClick={cancelImport}>{cs ? "Zrušit" : "Cancel"}</button></div></>
          : <div className="row"><button type="button" className="primary" onClick={() => void applyImport("new")}>{cs ? "Přidat jako nový seznam" : "Add as new list"}</button>{active && <button type="button" className="secondary" onClick={() => setPending({ ...pending, confirmReplace: true })}>{cs ? "Nahradit aktivní seznam" : "Replace active list"}</button>}<button type="button" className="secondary" onClick={cancelImport}>{cs ? "Zrušit" : "Cancel"}</button></div>}
      </div>}
    </div>
    </>}
  </section>;
}
