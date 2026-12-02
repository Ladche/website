"use client";

import katex from "katex";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildAnkiApkg, deleteRecord, describeStorageError, findClozeProblem, listRecords, makeCloze, parseAnkiDraft, putRecord, serializeAnkiTsv,
  splitSourceText, suggestCardsFromPassages, tokenizeMath, type AnkiDraftData, type Flashcard, type NoteKind,
} from "@site/core";
import { PageHeading } from "../Site";
import { SCRATCHPAD_HANDOFF_KEY } from "./ScratchpadTool";
import "./anki.css";

type Locale = "en" | "cs";
interface Msg { en: string; cs: string; error?: boolean }

const DRAFT_ID = "current-draft";
const MAX_SOURCE_BYTES = 5 * 1024 * 1024;
const MAX_PDF_BYTES = 30 * 1024 * 1024;
const MAX_CARDS = 2000;
const MAX_PASSAGES = 5000;
const PASSAGES_SHOWN = 200;
const CARDS_PAGE = 30;
const AUTOSAVE_MS = 600;

class Bilingual extends Error {
  constructor(en: string, readonly cs: string) { super(en); }
}

const parseTags = (value: string) => value.split(/[\s,]+/).filter(Boolean);
const tagsProblem = (tags: string[]) => tags.length > 100 || tags.some((tag) => tag.length > 60);
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `card-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

export function AnkiTool({ locale }: { locale: Locale }) {
  const cs = locale === "cs";
  const [source, setSource] = useState("");
  const [passages, setPassages] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [deck, setDeck] = useState("");
  const [tags, setTags] = useState("");
  const [message, setMessage] = useState<Msg | null>(null);
  const [storageError, setStorageError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const [pendingImport, setPendingImport] = useState<AnkiDraftData | null>(null);
  const [pendingHandoff, setPendingHandoff] = useState<{ title: string; content: string; tags: string[] } | null>(null);
  const [visibleCards, setVisibleCards] = useState(CARDS_PAGE);
  const handoffChecked = useRef(false);
  const autosaveTimer = useRef<number | undefined>(undefined);
  const flushSave = useRef<(() => void) | null>(null);
  const pendingSave = useRef<Promise<unknown>>(Promise.resolve());
  const hasStored = useRef(false);
  const isTex = useRef(false);
  const cardCount = useRef(0);
  cardCount.current = cards.length;

  const say = useCallback((en: string, czech: string, error = false) => setMessage({ en, cs: czech, error }), []);
  const sayError = useCallback((reason: unknown) => {
    if (reason instanceof Bilingual) setMessage({ en: reason.message, cs: reason.cs, error: true });
    else { const text = reason instanceof Error ? reason.message : String(reason); setMessage({ en: text, cs: text, error: true }); }
  }, []);

  const applyDraft = useCallback((draft: AnkiDraftData) => {
    setSource(draft.source); setPassages(draft.passages); setSelected(new Set(draft.passages.map((_, index) => index)));
    setCards(draft.cards); setDeck(draft.deck); setVisibleCards(CARDS_PAGE);
  }, []);

  useEffect(() => {
    let active = true;
    void listRecords("ankiDrafts").then((records) => {
      if (!active) return;
      const stored = records.find((record) => record.id === DRAFT_ID);
      if (!stored) return;
      hasStored.current = true;
      try {
        applyDraft(parseAnkiDraft({ ...stored, format: "anki-draft", version: 1 }));
        say("A local draft was restored.", "Obnoven byl místní koncept.");
      } catch {
        say("The saved local draft is damaged and was ignored. Starting a new draft replaces it.", "Uložený místní koncept je poškozený a byl ignorován. Nový koncept jej nahradí.", true);
      }
    }).catch((reason: unknown) => {
      if (active) setStorageError(describeStorageError(reason).message);
    }).finally(() => { if (active) setRecovered(true); });
    return () => { active = false; };
  }, [applyDraft, say]);

  useEffect(() => {
    flushSave.current = null;
    if (!recovered) return;
    const empty = !source && cards.length === 0 && !deck && passages.length === 0;
    if (empty && !hasStored.current) return;
    const save = () => {
      flushSave.current = null;
      pendingSave.current = (async () => {
        try {
          if (empty) { await deleteRecord("ankiDrafts", DRAFT_ID); hasStored.current = false; }
          else { await putRecord("ankiDrafts", { id: DRAFT_ID, source, passages, cards, deck, updatedAt: Date.now() }); hasStored.current = true; }
          setStorageError("");
        } catch (reason) { setStorageError(describeStorageError(reason).message); }
      })();
    };
    flushSave.current = save;
    autosaveTimer.current = window.setTimeout(save, AUTOSAVE_MS);
    return () => window.clearTimeout(autosaveTimer.current);
  }, [source, passages, cards, deck, recovered]);

  // Leaving the page (language toggle, links, reload) must not drop edits still waiting for the debounce.
  useEffect(() => {
    const flush = () => { window.clearTimeout(autosaveTimer.current); flushSave.current?.(); };
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
  }, []);

  const loadSource = useCallback((text: string, tex: boolean) => {
    const segments = splitSource(text, tex);
    setSource(text); setPassages(segments); setSelected(new Set(segments.map((_, index) => index)));
    return segments.length;
  }, []);

  const acceptHandoff = useCallback(
    (handoff: { title: string; content: string; tags: string[] }, clearCards: boolean) => {
      const texMode = /\\(?:begin|section|chapter|subsection)/.test(handoff.content);
      isTex.current = texMode;
      const segments = splitSource(handoff.content, texMode);
      setSource(handoff.content);
      setPassages(segments);
      setSelected(new Set(segments.map((_, index) => index)));
      const nextCards = clearCards ? [] : cards;
      if (clearCards) setCards([]);
      const nextDeck = handoff.title || deck;
      if (handoff.title) setDeck(handoff.title);
      if (handoff.tags.length) setTags(handoff.tags.join(" "));
      pendingSave.current = putRecord("ankiDrafts", {
        id: DRAFT_ID,
        source: handoff.content,
        passages: segments,
        cards: nextCards,
        deck: nextDeck,
        updatedAt: Date.now(),
      })
        .then(() => {
          hasStored.current = true;
          setStorageError("");
        })
        .catch((reason: unknown) => {
          setStorageError(describeStorageError(reason).message);
        });
      say(
        `Loaded note from Scratchpad (${segments.length} ${segments.length === 1 ? "passage" : "passages"}).`,
        `Načtena poznámka ze Zápisníku (${segments.length} ${segments.length === 1 ? "část" : segments.length >= 2 && segments.length <= 4 ? "části" : "částí"}).`,
      );
    },
    [cards, deck, say],
  );

  useEffect(() => {
    if (!recovered || handoffChecked.current) return;
    handoffChecked.current = true;
    try {
      const raw = window.sessionStorage.getItem(SCRATCHPAD_HANDOFF_KEY);
      if (!raw) return;
      window.sessionStorage.removeItem(SCRATCHPAD_HANDOFF_KEY);
      const data = JSON.parse(raw) as { title?: unknown; content?: unknown; tags?: unknown };
      if (typeof data.content !== "string" || !data.content.trim()) return;
      const handoff = {
        title: typeof data.title === "string" ? data.title.slice(0, 100) : "",
        content: data.content.slice(0, MAX_SOURCE_BYTES),
        tags: Array.isArray(data.tags) ? data.tags.filter((t): t is string => typeof t === "string").slice(0, 100) : [],
      };
      if (!source && cards.length === 0) {
        acceptHandoff(handoff, false);
      } else {
        setPendingHandoff(handoff);
      }
    } catch {
      // Ignore malformed sessionStorage handoff.
    }
  }, [recovered, source, cards.length, acceptHandoff]);

  async function readSource(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    const lowerName = file.name.toLowerCase();
    const isPdf = lowerName.endsWith(".pdf");
    if (!/\.(pdf|tex|txt|md|markdown)$/.test(lowerName)) { say("Only PDF, TEX, TXT and MD files are supported.", "Podporovány jsou pouze PDF, TEX, TXT a MD.", true); return; }
    if (file.size > (isPdf ? MAX_PDF_BYTES : MAX_SOURCE_BYTES)) {
      say("The file is too large for this tool: the limit is 30 MB for PDF and 5 MB for text.", "Soubor je pro tento nástroj příliš velký: limit je 30 MB pro PDF a 5 MB pro text.", true);
      return;
    }
    if (cards.length > 0 && !window.confirm(cs ? "Načíst nový soubor a odstranit stávající kartičky? Vaše úpravy se ztratí." : "Load a new file and remove the current cards? Your edits will be lost.")) return;
    setBusy(true); setMessage(null);
    try {
      const text = isPdf
        ? await extractPdf(file, (page, total) => say(`Reading PDF page ${page} of ${total}…`, `Čtu stranu ${page} z ${total}…`))
        : (await file.text()).replace(/^\uFEFF/, "");
      if (new Blob([text]).size > MAX_SOURCE_BYTES) throw new Bilingual("The extracted text exceeds 5 MB.", "Extrahovaný text překračuje 5 MB.");
      isTex.current = lowerName.endsWith(".tex");
      const count = loadSource(text, isTex.current);
      setCards([]);
      say(`Loaded ${count} ${count === 1 ? "passage" : "passages"}. Select which to turn into cards.`, `${count === 1 ? "Načtena" : count >= 2 && count <= 4 ? "Načteny" : "Načteno"} ${count} ${count === 1 ? "část" : count >= 2 && count <= 4 ? "části" : "částí"}. Vyberte pasáže ke kartičkám.`);
    } catch (reason) { sayError(reason); }
    finally { setBusy(false); }
  }

  function changeSource(text: string) {
    try {
      if (new Blob([text]).size > MAX_SOURCE_BYTES) throw new Bilingual("The text exceeds 5 MB.", "Text překračuje 5 MB.");
      loadSource(text, isTex.current);
    } catch (reason) { sayError(reason); }
  }

  function suggestSelected() {
    const chosen = [...selected].sort((a, b) => a - b).map((index) => passages[index]).filter((part): part is string => Boolean(part));
    const extra = parseTags(tags);
    if (tagsProblem(extra)) { say("Use at most 100 tags, each at most 60 characters.", "Nejvýše 100 štítků po 60 znacích.", true); return; }
    if (chosen.length > MAX_CARDS) { say("Select at most 2000 passages.", "Vyberte nejvýše 2000 pasáží.", true); return; }
    if (cards.length > 0 && !window.confirm(cs ? "Nahradit stávající kartičky novými návrhy? Vaše úpravy se ztratí." : "Replace the current cards with new suggestions? Your edits will be lost.")) return;
    const proposed = suggestCardsFromPassages(chosen, extra);
    setCards(proposed); setVisibleCards(CARDS_PAGE);
    say(`Created ${proposed.length} deterministic suggestions. Review and edit every card.`, `Vytvořeno ${proposed.length} návrhů pomocí průhledných pravidel. Každý návrh zkontrolujte a upravte.`);
  }

  const updateCard = useCallback((id: string, change: Partial<Flashcard>) => {
    setCards((current) => current.map((card) => card.id === id ? { ...card, ...change } : card));
  }, []);
  function addCard() {
    if (cards.length >= MAX_CARDS) { say("The limit is 2000 cards.", "Limit je 2000 kartiček.", true); return; }
    setCards((current) => [...current, { id: newId(), kind: "basic", front: "", back: "", tags: parseTags(tags), source: "" }]);
    setVisibleCards((count) => Math.max(count, cards.length + 1));
  }
  const removeCard = useCallback((id: string) => setCards((current) => current.filter((card) => card.id !== id)), []);
  const moveCard = useCallback((id: string, delta: number) => {
    setCards((current) => {
      const index = current.findIndex((card) => card.id === id);
      if (index < 0) return current;
      const nextIndex = Math.min(Math.max(0, index + delta), current.length - 1);
      if (nextIndex === index) return current;
      const copy = [...current]; const [card] = copy.splice(index, 1);
      if (card) copy.splice(nextIndex, 0, card);
      return copy;
    });
  }, []);
  const splitCard = useCallback((card: Flashcard): string | null => {
    const parts = card.back.split(/\n\s*\n+/).map((part) => part.trim()).filter(Boolean);
    if (parts.length < 2) return cs ? "Odpověď musí obsahovat alespoň dva odstavce oddělené prázdným řádkem." : "The answer needs at least two paragraphs separated by a blank line.";
    if (cardCount.current - 1 + parts.length > MAX_CARDS) return cs ? "Limit je 2000 kartiček." : "The limit is 2000 cards.";
    setCards((current) => current.flatMap((item) => item.id === card.id
      ? parts.map((part, index) => ({ ...card, id: newId(), front: `${card.front} (${index + 1})`, back: part }))
      : [item]));
    return null;
  }, [cs]);
  function applyTagsToAll() {
    const shared = parseTags(tags);
    if (tagsProblem(shared)) { say("Use at most 100 tags, each at most 60 characters.", "Nejvýše 100 štítků po 60 znacích.", true); return; }
    setCards((current) => current.map((card) => ({ ...card, tags: [...new Set([...card.tags, ...shared])].slice(0, 100) })));
  }

  function exportCards(kind: NoteKind) {
    const chosen = cards.map((card, index) => ({ card, number: index + 1 })).filter(({ card }) => card.kind === kind);
    if (!chosen.length) { say(`There are no ${kind} cards to export.`, `Pro typ ${kind} nejsou žádné kartičky.`, true); return; }
    const bad = chosen.find(({ card }) => cardProblem(card, cs) !== null);
    if (bad) {
      say(`Card ${bad.number}: ${cardProblem(bad.card, false)}`, `Kartička ${bad.number}: ${cardProblem(bad.card, true)}`, true);
      return;
    }
    downloadText(serializeAnkiTsv(cards, deck, kind), `${slugify(deck || (cs ? "balicek" : "deck"))}-${kind}.txt`, "text/tab-separated-values;charset=utf-8", true);
    say(`Exported ${chosen.length} ${kind} cards.`, `Exportováno ${chosen.length} kartiček typu ${kind}.`);
  }

  async function exportApkg() {
    if (!cards.length) { say("Add or suggest at least one card first.", "Nejprve přidejte nebo navrhněte alespoň jednu kartičku.", true); return; }
    for (let idx = 0; idx < cards.length; idx += 1) {
      const card = cards[idx]!;
      if (cardProblem(card, cs) !== null) {
        say(`Card ${idx + 1}: ${cardProblem(card, false)}`, `Kartička ${idx + 1}: ${cardProblem(card, true)}`, true);
        return;
      }
    }
    setBusy(true);
    say("Building .apkg package…", "Vytvářím balíček .apkg…");
    try {
      const bytes = await buildAnkiApkg(cards, deck, {
        wasmUrl: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/sql-wasm.wasm`,
      });
      downloadBinary(bytes, `${slugify(deck || (cs ? "balicek" : "deck"))}.apkg`, "application/octet-stream");
      say(`Exported ${cards.length} cards to .apkg.`, `Exportováno ${cards.length} kartiček do balíčku .apkg.`);
    } catch (reason) {
      sayError(reason);
    } finally {
      setBusy(false);
    }
  }

  function applyHandoff(clearCards: boolean) {
    if (!pendingHandoff) return;
    acceptHandoff(pendingHandoff, clearCards);
    setPendingHandoff(null);
  }
  function exportDraft() {
    const value = JSON.stringify({ format: "anki-draft", version: 1, source, passages, cards, deck }, null, 2);
    if (new Blob([value]).size > MAX_SOURCE_BYTES) { say("The draft exceeds the 5 MB import limit. Split it into smaller drafts.", "Koncept překračuje limit importu 5 MB. Rozdělte jej na menší koncepty.", true); return; }
    try {
      parseAnkiDraft(JSON.parse(value));
      downloadText(value, `${slugify(deck || "anki-draft")}.json`, "application/json");
    } catch (reason) { sayError(reason); }
  }
  async function importDraft(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.size > MAX_SOURCE_BYTES) { say("The file exceeds 5 MB.", "Soubor překračuje 5 MB.", true); return; }
    try {
      setPendingImport(parseAnkiDraft(JSON.parse((await file.text()).replace(/^\uFEFF/, ""))));
      setMessage(null);
    } catch { say("This is not a valid Anki draft file.", "Toto není platný soubor konceptu Anki.", true); }
  }
  function confirmImport(mode: "merge" | "replace") {
    const data = pendingImport;
    if (!data) return;
    if (mode === "merge") {
      if (cards.length + data.cards.length > MAX_CARDS) { say("Merging would exceed the 2000-card limit.", "Sloučení by překročilo limit 2000 kartiček.", true); return; }
      setCards((current) => [...current, ...data.cards.map((card) => ({ ...card, id: newId() }))]);
    } else { isTex.current = false; applyDraft(data); }
    setPendingImport(null);
    say("Draft imported.", "Koncept byl importován.");
  }
  async function deleteDraft() {
    if (!window.confirm(cs ? "Smazat místní koncept a všechny kartičky?" : "Delete the local draft and all cards?")) return;
    setBusy(true);
    window.clearTimeout(autosaveTimer.current);
    flushSave.current = null;
    try {
      await pendingSave.current;
      await deleteRecord("ankiDrafts", DRAFT_ID);
      hasStored.current = false; isTex.current = false;
      setSource(""); setPassages([]); setSelected(new Set()); setCards([]); setDeck(""); setTags(""); setPendingImport(null);
      setStorageError("");
      say("Draft deleted.", "Koncept byl smazán.");
    } catch (reason) { setStorageError(describeStorageError(reason).message); }
    finally { setBusy(false); }
  }

  const basicCount = cards.filter((card) => card.kind === "basic").length;
  const clozeCount = cards.length - basicCount;
  const shownMessage = storageError ? { en: storageError, cs: storageError, error: true } : message;

  return <section className="anki-tool">
    <PageHeading locale={locale} title={cs ? "Generátor kartiček Anki" : "Anki flashcard generator"} subtitle={cs ? "Kartičky z poznámek, Markdownu, TeXu nebo textového PDF do .apkg či TSV." : "Turn notes, Markdown, TeX or text PDFs into Anki .apkg or TSV."} />
    {shownMessage && <p role="status" aria-live="polite" className={`anki-status${shownMessage.error ? " is-error" : ""}`}>{cs ? shownMessage.cs : shownMessage.en}</p>}
    {pendingHandoff && (
      <div className="card stack" role="group" aria-label={cs ? "Poznámka ze Zápisníku" : "Note from Scratchpad"}>
        <p style={{ margin: 0 }}>
          {cs
            ? `Ze Zápisníku přišla poznámka „${pendingHandoff.title || "Bez názvu"}“. Chcete jí nahradit aktuální zdroj?`
            : `Note “${pendingHandoff.title || "Untitled"}” arrived from Scratchpad. Replace the current source?`}
        </p>
        <div className="anki-choice">
          <button type="button" className="primary" onClick={() => applyHandoff(true)}>
            {cs ? "Načíst a vymazat kartičky" : "Replace source & clear cards"}
          </button>
          <button type="button" className="secondary" onClick={() => applyHandoff(false)}>
            {cs ? "Nahradit jen zdroj" : "Replace source only"}
          </button>
          <button type="button" className="secondary" onClick={() => setPendingHandoff(null)}>
            {cs ? "Zavřít" : "Dismiss"}
          </button>
        </div>
      </div>
    )}
    <fieldset className="anki-fieldset" disabled={!recovered || busy}>
      <legend className="sr-only">{cs ? "Editor kartiček" : "Flashcard editor"}</legend>
      <div className="card stack">
        <h2>{cs ? "1. Zdrojový materiál" : "1. Source material"}</h2>
        <div className="field"><label htmlFor="anki-file">{cs ? "Vybrat textový PDF, .tex, Markdown nebo textový soubor" : "Choose a text PDF, .tex, Markdown or text file"}</label><input id="anki-file" className="file-input" type="file" accept=".pdf,.tex,.txt,.md,.markdown,text/plain,text/markdown,application/pdf" onChange={(event) => void readSource(event.target)} /></div>
        <div className="field"><label htmlFor="anki-source">{cs ? "Nebo vložte text" : "Or paste text"}</label><textarea id="anki-source" value={source} onChange={(event) => changeSource(event.target.value)} maxLength={MAX_SOURCE_BYTES} placeholder={cs ? "Vložte text přednášky, skript nebo definici…" : "Paste lecture text, notes or a definition…"} /></div>
        <div className="row"><button type="button" className="secondary" disabled={!source.trim()} onClick={() => changeSource(source)}>{cs ? "Rozdělit na pasáže" : "Split into passages"}</button><span className="muted">{busy ? (cs ? "Zpracovávám lokálně…" : "Processing locally…") : `${passages.length} ${cs ? "pasáží" : "passages"}`}</span></div>
        {passages.length > 0 && <fieldset className="stack anki-fieldset"><legend>{cs ? "2. Vyberte pasáže" : "2. Select passages"}</legend>
          <div className="row"><button type="button" className="secondary" onClick={() => setSelected(new Set(passages.map((_, index) => index)))}>{cs ? "Vybrat vše" : "Select all"}</button><button type="button" className="secondary" onClick={() => setSelected(new Set())}>{cs ? "Zrušit výběr" : "Select none"}</button><span className="muted">{cs ? `Vybráno ${selected.size}` : `${selected.size} selected`}</span></div>
          <div className="anki-passage-list">{passages.slice(0, PASSAGES_SHOWN).map((passage, index) => <label className="anki-passage" key={index}><input type="checkbox" checked={selected.has(index)} onChange={(event) => setSelected((current) => { const next = new Set(current); if (event.target.checked) next.add(index); else next.delete(index); return next; })} /><span><small>{index + 1}. </small>{passage.slice(0, 350)}{passage.length > 350 ? "…" : ""}</span></label>)}</div>
          {passages.length > PASSAGES_SHOWN && <p className="muted">{cs ? `Zobrazeno prvních ${PASSAGES_SHOWN} pasáží; ostatní zůstávají ve výběru podle tlačítek výše.` : `Showing the first ${PASSAGES_SHOWN} passages; the rest follow the select-all/none buttons above.`}</p>}
        </fieldset>}
        <div className="form-grid"><div className="field"><label htmlFor="anki-deck">{cs ? "Název balíčku" : "Deck name"}</label><input id="anki-deck" value={deck} onChange={(event) => setDeck(event.target.value)} maxLength={100} /></div><div className="field"><label htmlFor="anki-tags">{cs ? "Štítky (oddělené čárkou nebo mezerou)" : "Tags (comma or space separated)"}</label><input id="anki-tags" value={tags} onChange={(event) => setTags(event.target.value)} maxLength={300} /></div></div>
        <button type="button" className="primary" disabled={selected.size === 0} onClick={suggestSelected}>{cs ? "Navrhnout kartičky" : "Suggest cards"}</button>
      </div>
      <div className="section stack">
        <div className="row" style={{ justifyContent: "space-between" }}><h2>{cs ? `3. Kontrola kartiček (${cards.length})` : `3. Review cards (${cards.length})`}</h2><button type="button" className="secondary" onClick={addCard}>{cs ? "Přidat prázdnou" : "Add blank card"}</button></div>
        <p className="notice">{cs ? "Před exportem vygenerované kartičky zkontrolujte." : "Review generated cards before exporting."}</p>
        {cards.slice(0, visibleCards).map((card, index) => <CardEditor key={card.id} card={card} index={index} total={cards.length} cs={cs} onChange={updateCard} onMove={moveCard} onRemove={removeCard} onSplit={splitCard} />)}
        {cards.length > visibleCards && <button type="button" className="secondary" onClick={() => setVisibleCards((count) => count + CARDS_PAGE)}>{cs ? `Zobrazit další (${cards.length - visibleCards})` : `Show more cards (${cards.length - visibleCards} left)`}</button>}
        <div className="anki-actions">
          <button type="button" className="primary" disabled={!cards.length} onClick={() => void exportApkg()}>{cs ? `Exportovat .apkg (${cards.length})` : `Export .apkg (${cards.length})`}</button>
          <button type="button" className="primary" disabled={!basicCount} onClick={() => exportCards("basic")}>{cs ? `Exportovat Basic (${basicCount})` : `Export Basic (${basicCount})`}</button>
          <button type="button" className="primary" disabled={!clozeCount} onClick={() => exportCards("cloze")}>{cs ? `Exportovat Cloze (${clozeCount})` : `Export Cloze (${clozeCount})`}</button>
          <button type="button" className="secondary" onClick={applyTagsToAll}>{cs ? "Použít štítky na všechny" : "Apply tags to all"}</button>
          <button type="button" className="secondary" onClick={exportDraft}>{cs ? "Export konceptu JSON" : "Export draft JSON"}</button>
          <label className="button secondary anki-file-button">{cs ? "Import konceptu" : "Import draft"}<input className="sr-only" type="file" accept=".json,application/json" onChange={(event) => void importDraft(event.target)} /></label>
          <button type="button" className="secondary" onClick={() => void deleteDraft()}>{cs ? "Smazat koncept" : "Delete draft"}</button>
        </div>
        {pendingImport && <div className="card stack" role="group" aria-label={cs ? "Import konceptu" : "Draft import"}>
          <p>{cs ? `Soubor obsahuje ${pendingImport.cards.length} kartiček. Přidat je ke stávajícím, nebo nahradit aktuální koncept?` : `The file contains ${pendingImport.cards.length} cards. Add them to the current cards or replace the current draft?`}</p>
          <div className="anki-choice"><button type="button" className="primary" onClick={() => confirmImport("merge")}>{cs ? "Přidat (sloučit)" : "Merge"}</button><button type="button" className="secondary" onClick={() => confirmImport("replace")}>{cs ? "Nahradit" : "Replace"}</button><button type="button" className="secondary" onClick={() => setPendingImport(null)}>{cs ? "Zrušit" : "Cancel"}</button></div>
        </div>}
        <p className="muted">{cs ? ".apkg spojí Basic i Cloze kartičky do jednoho balíčku; TSV exportuje každý typ zvlášť." : ".apkg exports Basic and Cloze cards together; TSV exports each type separately."}</p>
        {cards.length > 0 && <p className="muted">{cs ? "Náhled balíčku" : "Deck preview"}: {deck || (cs ? "Nezadaný" : "Untitled")} · {Math.min(cards.length, visibleCards)} {cs ? "zobrazeno" : "shown"}</p>}
      </div>
    </fieldset>
  </section>;
}

function cardProblem(card: Flashcard, cs: boolean): string | null {
  if (card.kind === "cloze") {
    const problem = findClozeProblem(card.front);
    if (problem === "missing") return cs ? "Cloze potřebuje alespoň jednu výpustku {{c1::…}}." : "Cloze needs at least one {{c1::…}} deletion.";
    if (problem === "malformed") return cs ? "Výpustka Cloze je neúplná, vnořená nebo má neplatné číslo (použijte {{c1::text}})." : "A Cloze deletion is unclosed, nested or has an invalid number (use {{c1::text}}).";
    return null;
  }
  return card.front.trim() && card.back.trim() ? null : (cs ? "Vyplňte přední i zadní stranu." : "Fill in both the front and the back.");
}

interface CardEditorProps {
  card: Flashcard; index: number; total: number; cs: boolean;
  onChange: (id: string, change: Partial<Flashcard>) => void;
  onMove: (id: string, delta: number) => void;
  onRemove: (id: string) => void;
  onSplit: (card: Flashcard) => string | null;
}

const CardEditor = memo(function CardEditor({ card, index, total, cs, onChange, onMove, onRemove, onSplit }: CardEditorProps) {
  const number = index + 1;
  const [tagText, setTagText] = useState(card.tags.join(" "));
  const [clozeText, setClozeText] = useState("");
  const [local, setLocal] = useState("");
  const tagKey = card.tags.join(" ");

  // Follow external changes (apply tags to all) without eating the space a user is typing.
  useEffect(() => { setTagText((current) => parseTags(current).join(" ") === tagKey ? current : tagKey); }, [tagKey]);

  const preview = useMemo(() => renderMath([card.front, card.back].filter(Boolean).join("\n\n")), [card.front, card.back]);
  const problem = cardProblem(card, cs);

  function changeTags(value: string) {
    setTagText(value);
    const next = parseTags(value);
    if (tagsProblem(next)) { setLocal(cs ? "Nejvýše 100 štítků po 60 znacích." : "Use at most 100 tags, each at most 60 characters."); return; }
    setLocal("");
    onChange(card.id, { tags: next });
  }
  function makeSelectionCloze() {
    if (!clozeText || !card.back.includes(clozeText)) { setLocal(cs ? "Text musí být obsažen v odpovědi." : "The text must appear in the answer."); return; }
    const front = makeCloze(card.back, clozeText);
    if (front === card.back) { setLocal(cs ? "Vyberte neprázdný text mimo existující výpustky a bez značek výpustky." : "Choose nonempty text outside existing cloze markup, without cloze delimiters."); return; }
    setLocal(""); setClozeText("");
    onChange(card.id, { kind: "cloze", front, back: "" });
  }

  return <article className="card stack" aria-label={`${cs ? "Kartička" : "Card"} ${number}`}>
    <div className="anki-card-head">
      <strong>{cs ? "Kartička" : "Card"} {number} / {total}</strong>
      <label className="anki-type">{cs ? "Typ" : "Type"} <select aria-label={`${cs ? "Typ kartičky" : "Card type"} ${number}`} value={card.kind} onChange={(event) => { setLocal(""); onChange(card.id, { kind: event.target.value === "cloze" ? "cloze" : "basic" }); }}><option value="basic">Basic</option><option value="cloze">Cloze</option></select></label>
      <button type="button" className="secondary anki-icon-button" aria-label={`${cs ? "Posunout kartičku nahoru" : "Move card up"} ${number}`} disabled={index === 0} onClick={() => onMove(card.id, -1)}>↑</button>
      <button type="button" className="secondary anki-icon-button" aria-label={`${cs ? "Posunout kartičku dolů" : "Move card down"} ${number}`} disabled={index === total - 1} onClick={() => onMove(card.id, 1)}>↓</button>
      <button type="button" className="secondary" aria-label={`${cs ? "Odebrat kartičku" : "Remove card"} ${number}`} onClick={() => onRemove(card.id)}>{cs ? "Odebrat" : "Remove"}</button>
    </div>
    <div className="form-grid">
      <div className="field"><label htmlFor={`front-${card.id}`}>{card.kind === "cloze" ? (cs ? "Text Cloze ({{c1::…}})" : "Cloze text ({{c1::…}})") : (cs ? "Přední strana / otázka" : "Front / question")}</label><textarea id={`front-${card.id}`} value={card.front} onChange={(event) => onChange(card.id, { front: event.target.value })} maxLength={100_000} /></div>
      <div className="field"><label htmlFor={`back-${card.id}`}>{card.kind === "cloze" ? (cs ? "Doplňující odpověď" : "Back Extra") : (cs ? "Zadní strana / odpověď" : "Back / answer")}</label><textarea id={`back-${card.id}`} value={card.back} onChange={(event) => onChange(card.id, { back: event.target.value })} maxLength={100_000} /></div>
    </div>
    {problem && <p className="anki-problem" role="note">{problem}</p>}
    <div className="field"><label htmlFor={`tags-${card.id}`}>{cs ? "Štítky" : "Tags"}</label><input id={`tags-${card.id}`} value={tagText} onChange={(event) => changeTags(event.target.value)} maxLength={300} /></div>
    {card.kind === "basic" && <div className="anki-cloze-row">
      <div className="field"><label htmlFor={`cloze-${card.id}`}>{cs ? "Text k zakrytí v odpovědi" : "Text to hide in the answer"}</label><input id={`cloze-${card.id}`} value={clozeText} onChange={(event) => setClozeText(event.target.value)} /></div>
      <button type="button" className="secondary" onClick={makeSelectionCloze}>{cs ? "Vytvořit Cloze" : "Make Cloze"}</button>
      <button type="button" className="secondary" onClick={() => setLocal(onSplit(card) ?? "")}>{cs ? "Rozdělit podle odstavců" : "Split by paragraphs"}</button>
    </div>}
    {local && <p className="anki-problem" role="alert">{local}</p>}
    <details><summary>{cs ? "Původní pasáž" : "Original passage"}</summary><p className="prose">{card.source || (cs ? "Vlastní kartička bez zdrojové pasáže." : "Manual card without an extracted source.")}</p></details>
    <div><strong>{cs ? "Náhled matematiky:" : "Math preview:"}</strong><div className="preview math-preview" role="group" tabIndex={0} aria-label={`${cs ? "Náhled matematiky" : "Math preview"} ${number}`} dangerouslySetInnerHTML={{ __html: preview }} /></div>
  </article>;
});

function splitSource(text: string, tex: boolean): string[] {
  const passages = splitSourceText(text, tex);
  if (passages.length > MAX_PASSAGES) throw new Bilingual(`The text has ${passages.length} passages; at most ${MAX_PASSAGES} are supported. Use a shorter excerpt.`, `Text má ${passages.length} pasáží; podporováno je nejvýše ${MAX_PASSAGES}. Použijte kratší výňatek.`);
  return passages;
}

async function extractPdf(file: File, progress: (page: number, total: number) => void): Promise<string> {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const maxPages = memory && memory <= 2 ? 60 : 200;
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/pdf.worker.min.mjs`;
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), enableXfa: false, useWorkerFetch: false });
  const pages: string[] = [];
  let bytes = 0;
  try {
    const pdf = await loadingTask.promise;
    if (pdf.numPages > maxPages) throw new Bilingual(`This PDF has ${pdf.numPages} pages; this device is limited to ${maxPages}. Split the PDF or paste an excerpt.`, `Toto PDF má ${pdf.numPages} stran; toto zařízení zvládne nejvýše ${maxPages}. Rozdělte PDF nebo vložte výňatek.`);
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      progress(pageNumber, pdf.numPages);
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items.map((item) => "str" in item ? `${item.str}${item.hasEOL ? "\n" : " "}` : "").join("");
      page.cleanup();
      bytes += text.length * 2;
      if (bytes > MAX_SOURCE_BYTES * 2) throw new Bilingual("The extracted text exceeds 5 MB.", "Extrahovaný text překračuje 5 MB.");
      pages.push(text);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }
  } catch (reason) {
    if (reason instanceof Bilingual) throw reason;
    throw new Bilingual("The PDF could not be read. It may be damaged or password protected.", "PDF se nepodařilo přečíst. Může být poškozené nebo chráněné heslem.");
  } finally { await loadingTask.destroy(); }
  const text = pages.join("\n\n");
  if (!text.trim()) throw new Bilingual("The PDF contains no extractable text. OCR for scans is not supported.", "PDF neobsahuje extrahovatelný text. OCR skenů není podporováno.");
  return text;
}

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r\n?|\n/g, "<br>");

function renderMath(input: string): string {
  return tokenizeMath(input).map((token) => {
    if (token.type === "text") return escapeHtml(token.value);
    try { return katex.renderToString(token.tex, { displayMode: token.display, throwOnError: false, trust: false, strict: "ignore" }); }
    catch { return escapeHtml(token.value); }
  }).join("");
}

function downloadText(value: string, name: string, type: string, bom = false) {
  const blob = new Blob(bom ? ["\uFEFF", value] : [value], { type });
  const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
  anchor.href = url; anchor.download = name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function downloadBinary(bytes: Uint8Array, name: string, type: string) {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const url = URL.createObjectURL(new Blob([copy], { type }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function slugify(value: string) { return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "anki-deck"; }
