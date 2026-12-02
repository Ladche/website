"use client";

import bwipjs from "bwip-js/browser";
import QRCode from "qrcode";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { PageHeading } from "../Site";
import { useRecords } from "./useRecords";
import { filterCards, importErrorText, isDuplicate, validateCard, validateCode, type Format, type LoyaltyCard } from "./loyaltyLogic";
import "./loyalty-shopping.css";

type Locale = "en" | "cs";
type Text = { en: string; cs: string };
interface PendingImport { cards: LoyaltyCard[]; duplicates: number; confirmReplace: boolean }

export function LoyaltyTool({ locale }: { locale: Locale }) {
  const cs = locale === "cs";
  const t = (text: Text) => (cs ? text.cs : text.en);
  const { records, loaded, error: storageError, save, update, remove } = useRecords<LoyaltyCard>("loyaltyCards");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [code, setCode] = useState("");
  const [format, setFormat] = useState<Format>("CODE128");
  const [image, setImage] = useState<string | undefined>();
  const [fileKey, setFileKey] = useState(0);
  const [editing, setEditing] = useState("");
  const [query, setQuery] = useState("");
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [confirmDelete, setConfirmDelete] = useState("");
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [notice, setNotice] = useState<Text | string | null>(null);
  const [fieldError, setFieldError] = useState<Text | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const [importKey, setImportKey] = useState(0);

  const cards = filterCards(records, query, favoriteOnly);
  const selected = records.find((card) => card.id === selectedId) ?? null;
  const say = (text: Text | string) => setNotice(text);
  const noticeText = notice === null ? "" : typeof notice === "string" ? notice : t(notice);

  useEffect(() => { if (selectedId && loaded && !selected) setSelectedId(""); }, [selectedId, loaded, selected]);

  function chooseImage(file?: File) {
    if (!file) { setImage(undefined); return; }
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      say({ en: "Choose a PNG, JPEG or WebP image no larger than 2 MB.", cs: "Vyberte rastrový obrázek PNG, JPEG nebo WebP do 2 MB." });
      setFileKey((key) => key + 1);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImage(typeof reader.result === "string" ? reader.result : undefined);
    reader.onerror = () => say({ en: "The image could not be read.", cs: "Obrázek se nepodařilo načíst." });
    reader.readAsDataURL(file);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanCode = code.trim();
    const cleanName = name.trim();
    if (!cleanName) { setFieldError({ en: "Enter a business name.", cs: "Zadejte název obchodu." }); return; }
    const validation = validateCode(cleanCode, format);
    if (validation) { setFieldError(validation); return; }
    setFieldError(null);
    const old = records.find((card) => card.id === editing);
    const saved = await save({ id: old ? old.id : crypto.randomUUID(), name: cleanName, category: category.trim(), code: cleanCode, format, favorite: old?.favorite ?? false, image, updatedAt: Date.now() });
    if (!saved) return;
    reset();
    say({ en: "Card saved in this browser.", cs: "Karta uložena v tomto prohlížeči." });
  }

  function editCard(card: LoyaltyCard) {
    setEditing(card.id); setName(card.name); setCategory(card.category); setCode(card.code); setFormat(card.format); setImage(card.image); setFieldError(null);
    setFileKey((key) => key + 1);
    formRef.current?.scrollIntoView({ block: "start" });
    document.getElementById("loyalty-name")?.focus({ preventScroll: true });
  }
  function reset() { setEditing(""); setName(""); setCategory(""); setCode(""); setFormat("CODE128"); setImage(undefined); setFieldError(null); setFileKey((key) => key + 1); }

  function exportCards() {
    if (cards.length === 0) { say({ en: "There are no cards to export.", cs: "Nejsou žádné karty k exportu." }); return; }
    saveDownload(new Blob([JSON.stringify({ format: "loyalty-cards", version: 1, cards }, null, 2)], { type: "application/json" }), "loyalty-cards.json");
  }

  async function readImport(file?: File) {
    setImportKey((key) => key + 1);
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { say({ en: "The file exceeds 5 MB.", cs: "Soubor je větší než 5 MB." }); return; }
    try {
      const data: unknown = JSON.parse(await file.text());
      const envelope = data as { format?: unknown; version?: unknown; cards?: unknown };
      if (!data || typeof data !== "object" || envelope.format !== "loyalty-cards" || envelope.version !== 1 || !Array.isArray(envelope.cards)) throw new Error("Unsupported card export.");
      const imported = envelope.cards.map(validateCard);
      setPending({ cards: imported, duplicates: imported.filter((card) => isDuplicate(records, card)).length, confirmReplace: false });
      setNotice(null);
    } catch (reason) {
      say(importErrorText(reason));
    }
  }

  function cancelImport() {
    flushSync(() => setPending(null));
    document.getElementById("loyalty-import")?.focus();
  }

  async function applyImport(mode: "merge" | "replace") {
    if (!pending) return;
    const incoming = pending.cards;
    const toWrite = mode === "merge" ? incoming.filter((card) => !isDuplicate(records, card)) : incoming;
    for (const card of toWrite) {
      if (!await save(card)) { say({ en: "A card could not be saved.", cs: "Kartu se nepodařilo uložit." }); return; }
    }
    if (mode === "replace") {
      const keep = new Set(incoming.map((card) => card.id));
      for (const card of records) {
        if (!keep.has(card.id) && !await remove(card.id)) { say({ en: "Existing cards could not be safely replaced.", cs: "Stávající karty se nepodařilo bezpečně nahradit." }); return; }
      }
    }
    setPending(null);
    say({ en: "Import complete.", cs: "Import dokončen." });
  }

  const typeLabel = (card: LoyaltyCard) => card.format === "EAN13" ? "EAN-13" : card.format === "EAN8" ? "EAN-8" : card.format === "CODE128" ? "Code 128" : "QR";

  return <section className="ls-tool">
    <PageHeading locale={locale} title={cs ? "Peněženka věrnostních karet" : "Loyalty card wallet"} />
    <p ref={statusRef} tabIndex={-1} role="status" aria-live="polite" className={storageError ? "error" : "muted"}>{storageError || noticeText}</p>

    <div className="stack">
      <div className="form-grid"><div className="field"><label htmlFor="loyalty-search">{cs ? "Hledat" : "Search"}</label><input id="loyalty-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></div><label className="ls-check"><input type="checkbox" checked={favoriteOnly} onChange={(event) => setFavoriteOnly(event.target.checked)} />{cs ? "Jen oblíbené" : "Favorites only"}</label></div>
      {!loaded && <p className="muted">…</p>}
      <ul className="grid" style={{ listStyle: "none", padding: 0, margin: 0 }} aria-label={cs ? "Uložené karty" : "Saved cards"}>{cards.map((card) => <li key={card.id} className="card stack">
        <div className="ls-card-head"><h3>{card.name}</h3><button type="button" className="secondary ls-fav" aria-pressed={card.favorite} aria-label={`${card.favorite ? (cs ? "Odebrat z oblíbených" : "Remove favorite") : (cs ? "Přidat do oblíbených" : "Add favorite")}: ${card.name}`} onClick={() => void update(card.id, (current) => ({ ...current, favorite: !current.favorite }))}>{card.favorite ? "★" : "☆"}</button></div>
        <p style={{ margin: 0 }}>{card.category || (cs ? "Bez kategorie" : "No category")} · {typeLabel(card)}</p>
        <button type="button" className="primary ls-show" aria-label={`${cs ? "Zobrazit kód" : "Show code"}: ${card.name}`} onClick={() => setSelectedId(card.id)}>{cs ? "Zobrazit kód" : "Show code"}</button>
        {confirmDelete === card.id
          ? <div className="ls-confirm" role="group" aria-label={`${cs ? "Smazat kartu" : "Delete card"}: ${card.name}`}><span>{cs ? "Smazat kartu?" : "Delete this card?"}</span><div className="row"><button type="button" className="primary" onClick={() => { setConfirmDelete(""); if (editing === card.id) reset(); void remove(card.id).then((ok) => { if (ok) { say({ en: "Card deleted.", cs: "Karta byla smazána." }); statusRef.current?.focus(); } }); }}>{cs ? "Ano, smazat" : "Yes, delete"}</button><button type="button" className="secondary" autoFocus onClick={() => { flushSync(() => setConfirmDelete("")); document.getElementById(`loyalty-delete-${card.id}`)?.focus(); }}>{cs ? "Zrušit" : "Cancel"}</button></div></div>
          : <div className="row"><button type="button" className="secondary" aria-label={`${cs ? "Upravit" : "Edit"}: ${card.name}`} onClick={() => editCard(card)}>{cs ? "Upravit" : "Edit"}</button><button type="button" className="secondary" id={`loyalty-delete-${card.id}`} aria-label={`${cs ? "Smazat" : "Delete"}: ${card.name}`} onClick={() => setConfirmDelete(card.id)}>{cs ? "Smazat" : "Delete"}</button></div>}
      </li>)}</ul>
      {loaded && cards.length === 0 && <p className="muted">{records.length > 0 ? (cs ? "Žádná karta neodpovídá hledání." : "No cards match.") : (cs ? "Zatím žádné karty. Zadejte své vlastní údaje." : "No cards yet. Add your own card details.")}</p>}
    </div>

    <form ref={formRef} className="card stack section" noValidate onSubmit={(event) => void submit(event)}>
      <h2>{editing ? (cs ? "Upravit kartu" : "Edit card") : (cs ? "Přidat kartu" : "Add a card")}</h2>
      <div className="form-grid">
        <div className="field"><label htmlFor="loyalty-name">{cs ? "Název obchodu" : "Business name"}</label><input required id="loyalty-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} autoComplete="off" /></div>
        <div className="field"><label htmlFor="loyalty-category">{cs ? "Kategorie (volitelně)" : "Category (optional)"}</label><input id="loyalty-category" value={category} onChange={(event) => setCategory(event.target.value)} maxLength={60} autoComplete="off" /></div>
        <div className="field"><label htmlFor="loyalty-format">{cs ? "Typ kódu" : "Code type"}</label><select id="loyalty-format" value={format} onChange={(event) => { setFormat(event.target.value as Format); setFieldError(null); }}><option value="CODE128">Code 128</option><option value="EAN13">EAN-13</option><option value="EAN8">EAN-8</option><option value="QR">QR</option></select></div>
        <div className="field"><label htmlFor="loyalty-code">{cs ? "Číslo / obsah kódu" : "Code number / content"}</label><input required id="loyalty-code" value={code} onChange={(event) => setCode(event.target.value)} maxLength={500} autoComplete="off" autoCapitalize="off" spellCheck={false} inputMode={format === "EAN13" || format === "EAN8" ? "numeric" : "text"} aria-invalid={fieldError ? true : undefined} aria-describedby={fieldError ? "loyalty-field-error" : undefined} /></div>
      </div>
      {fieldError && <p id="loyalty-field-error" role="alert" className="error">{t(fieldError)}</p>}
      <div className="field"><label htmlFor="loyalty-image">{cs ? "Obrázek kódu (volitelně, max. 2 MB)" : "Code image (optional, max 2 MB)"}</label><input key={fileKey} id="loyalty-image" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => chooseImage(event.target.files?.[0])} /></div>
      {image && <div className="row"><span className="muted">{cs ? "Obrázek je připojen." : "An image is attached."}</span><button type="button" className="secondary" onClick={() => { setImage(undefined); setFileKey((key) => key + 1); }}>{cs ? "Odebrat obrázek" : "Remove image"}</button></div>}
      <div className="row"><button className="primary" type="submit">{cs ? "Uložit kartu" : "Save card"}</button>{editing && <button type="button" className="secondary" onClick={reset}>{cs ? "Zrušit úpravy" : "Cancel edit"}</button>}</div>
    </form>

    <div className="card stack">
      <h2>{cs ? "Záloha" : "Backup"}</h2>
      <div className="row"><button type="button" className="secondary" onClick={exportCards}>{cs ? "Exportovat zobrazené karty" : "Export visible cards"}</button><label className="button secondary ls-file">{cs ? "Importovat JSON" : "Import JSON"}<input key={importKey} id="loyalty-import" type="file" accept=".json,application/json" aria-label={cs ? "Importovat JSON" : "Import JSON"} onChange={(event) => void readImport(event.target.files?.[0])} /></label></div>
      {pending && <div className="ls-confirm" role="group" aria-label={cs ? "Potvrzení importu" : "Import confirmation"}>
        <p style={{ margin: 0 }}>{cs ? `Načteno ${pending.cards.length} karet; ${pending.duplicates} možných duplicit.` : `Read ${pending.cards.length} cards; ${pending.duplicates} possible duplicates.`}</p>
        {pending.confirmReplace
          ? <><p style={{ margin: 0 }} className="error">{cs ? "Nahrazení smaže současné karty. Pokračovat?" : "Replace will delete the existing cards. Continue?"}</p><div className="row"><button type="button" className="primary" onClick={() => void applyImport("replace")}>{cs ? "Ano, nahradit" : "Yes, replace"}</button><button type="button" className="secondary" autoFocus onClick={cancelImport}>{cs ? "Zrušit" : "Cancel"}</button></div></>
          : <div className="row"><button type="button" className="primary" onClick={() => void applyImport("merge")}>{cs ? "Sloučit (přeskočit duplicity)" : "Merge (skip duplicates)"}</button><button type="button" className="secondary" onClick={() => setPending({ ...pending, confirmReplace: true })}>{cs ? "Nahradit vše" : "Replace all"}</button><button type="button" className="secondary" onClick={cancelImport}>{cs ? "Zrušit" : "Cancel"}</button></div>}
      </div>}
    </div>

    {selected && <CodeDialog key={selected.id} card={selected} cs={cs} onClose={() => setSelectedId("")} />}
  </section>;
}

function CodeDialog({ card, cs, onClose }: { card: LoyaltyCard; cs: boolean; onClose: () => void }) {
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [qr, setQr] = useState("");
  const [codeRatio, setCodeRatio] = useState(1);
  const [renderError, setRenderError] = useState(false);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); onCloseRef.current(); return; }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")].filter((el) => !el.hasAttribute("disabled"));
      if (focusable.length === 0) return;
      const first = focusable[0]!; const last = focusable[focusable.length - 1]!;
      if (!dialogRef.current.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  useEffect(() => {
    if (card.image || card.format !== "QR") return;
    let current = true;
    QRCode.toDataURL(card.code, { width: 720, margin: 4, errorCorrectionLevel: "M" }).then((url) => { if (current) setQr(url); }).catch(() => { if (current) setRenderError(true); });
    return () => { current = false; };
  }, [card]);

  useEffect(() => {
    if (card.image || card.format === "QR" || !canvasRef.current) return;
    try {
      bwipjs.toCanvas(canvasRef.current, { bcid: card.format.toLowerCase(), text: card.code, scale: 4, height: 18, includetext: true, textxalign: "center", paddingwidth: 10, paddingheight: 8, backgroundcolor: "FFFFFF" });
      setCodeRatio(canvasRef.current.width / canvasRef.current.height);
    } catch { setRenderError(true); }
  }, [card]);

  return <div className="ls-dialog-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={dialogRef} className="ls-dialog" role="dialog" aria-modal="true" aria-labelledby="card-title">
      <div className="ls-dialog-top"><h2 id="card-title">{card.name}</h2><button ref={closeRef} type="button" className="secondary" onClick={onClose}>{cs ? "Zavřít" : "Close"}</button></div>
      <div className="ls-code">
        {renderError
          ? <p role="alert" className="ls-code-text">{cs ? "Kód nelze vykreslit. Zkontrolujte typ a hodnotu." : "This code cannot be rendered. Check its format and value."}</p>
          : <div className="ls-code-media" style={{ "--ls-code-ratio": codeRatio } as CSSProperties}>
            {card.image ? <img className="ls-photo" src={card.image} onLoad={(event) => setCodeRatio(event.currentTarget.naturalWidth / event.currentTarget.naturalHeight)} alt={cs ? `Kód karty ${card.name}` : `${card.name} card code`} />
              : card.format === "QR" ? (qr ? <img src={qr} alt={cs ? `QR kód: ${card.name}` : `${card.name} QR code`} /> : <p className="ls-code-text">…</p>)
              : <canvas ref={canvasRef} role="img" aria-label={cs ? `Čárový kód ${card.name}: ${card.code}` : `${card.name} barcode: ${card.code}`} />}
          </div>}
      </div>
      <p className="muted" style={{ margin: 0 }}>{cs ? "Dynamické nebo časově omezené kódy některých aplikací nemusejí při skenování fungovat." : "Dynamic or rotating app codes may not scan from a static image."}</p>
    </section>
  </div>;
}

function saveDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
