"use client";

import katex from "katex";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { renderSafeMarkdown, type ScratchpadNoteData } from "@site/core";
import { PageHeading } from "../Site";
import { useRecords } from "./useRecords";
import "./anki.css";

type Locale = "en" | "cs";
export const SCRATCHPAD_HANDOFF_KEY = "scratchpad-to-anki-handoff";

const MAX_NOTE_BYTES = 1_000_000;
const parseTags = (value: string) => value.split(/[\s,]+/).filter(Boolean).slice(0, 100);

function renderKaTeX(tex: string, displayMode: boolean): string {
  return katex.renderToString(tex, {
    displayMode,
    throwOnError: false,
    trust: false,
    strict: "ignore",
  });
}

function slugify(value: string): string {
  return (
    value
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "note"
  );
}

export function ScratchpadTool({ locale }: { locale: Locale }) {
  const cs = locale === "cs";
  const router = useRouter();
  const { records: notes, loaded, error: storageError, skippedCount, save, remove } =
    useRecords<ScratchpadNoteData>("scratchpadNotes");

  const sortedNotes = useMemo(
    () => [...notes].sort((a, b) => b.updatedAt - a.updatedAt),
    [notes],
  );

  const [activeId, setActiveId] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tagText, setTagText] = useState("");
  const [dirty, setDirty] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeError, setNoticeError] = useState(false);
  const [importKey, setImportKey] = useState(0);

  const statusRef = useRef<HTMLParagraphElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  const previewHtml = useMemo(() => renderSafeMarkdown(content, renderKaTeX), [content]);

  function loadNoteIntoEditor(note: ScratchpadNoteData) {
    setActiveId(note.id);
    setTitle(note.title);
    setContent(note.content);
    setTagText(note.tags.join(" "));
    setDirty(false);
    setConfirmDeleteId("");
  }

  function startNewNote() {
    setActiveId("");
    setTitle("");
    setContent("");
    setTagText("");
    setDirty(false);
    setConfirmDeleteId("");
    setNotice("");
    setNoticeError(false);
    titleRef.current?.focus();
  }

  async function saveCurrentNote(): Promise<boolean> {
    if (!title.trim() && !content.trim()) {
      setNotice(cs ? "Zadejte název nebo text poznámky." : "Enter a note title or content.");
      setNoticeError(true);
      return false;
    }
    if (new Blob([content]).size > MAX_NOTE_BYTES) {
      setNotice(cs ? "Poznámka překračuje limit 1 MB." : "The note exceeds the 1 MB limit.");
      setNoticeError(true);
      return false;
    }
    const id = activeId || crypto.randomUUID();
    const record: ScratchpadNoteData = {
      id,
      title: title.trim().slice(0, 150) || (cs ? "Poznámka bez názvu" : "Untitled note"),
      content,
      tags: parseTags(tagText),
      updatedAt: Date.now(),
    };
    const ok = await save(record);
    if (!ok) return false;
    setActiveId(id);
    if (!title.trim()) setTitle(record.title);
    setDirty(false);
    setNotice(cs ? "Poznámka uložena v tomto prohlížeči." : "Note saved in this browser.");
    setNoticeError(false);
    return true;
  }

  async function confirmDelete(id: string) {
    const ok = await remove(id);
    setConfirmDeleteId("");
    if (!ok) return;
    if (activeId === id) {
      setActiveId("");
      setTitle("");
      setContent("");
      setTagText("");
      setDirty(false);
    }
    setNotice(cs ? "Poznámka byla smazána." : "Note deleted.");
    setNoticeError(false);
    statusRef.current?.focus();
  }

  async function importFile(file?: File) {
    setImportKey((key) => key + 1);
    if (!file) return;
    if (!/\.(md|markdown|tex|txt)$/i.test(file.name)) {
      setNotice(cs ? "Podporovány jsou pouze soubory .md, .tex a .txt." : "Only .md, .tex and .txt files are supported.");
      setNoticeError(true);
      return;
    }
    if (file.size > MAX_NOTE_BYTES) {
      setNotice(cs ? "Soubor překračuje limit 1 MB." : "The file exceeds the 1 MB limit.");
      setNoticeError(true);
      return;
    }
    const text = (await file.text()).replace(/^\uFEFF/, "");
    const baseName = file.name.replace(/\.[^.]+$/, "").slice(0, 150);
    setActiveId("");
    setTitle(baseName);
    setContent(text);
    setDirty(true);
    setNotice(cs ? `Načten soubor „${file.name}“.` : `Loaded “${file.name}”.`);
    setNoticeError(false);
  }

  function exportFile(ext: "md" | "tex") {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${slugify(title || "note")}.${ext}`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function sendToAnkiStudio() {
    if (!content.trim()) {
      setNotice(cs ? "Nejprve napište text poznámky." : "Write some note content first.");
      setNoticeError(true);
      return;
    }
    try {
      window.sessionStorage.setItem(
        SCRATCHPAD_HANDOFF_KEY,
        JSON.stringify({
          title: title.trim().slice(0, 100),
          content,
          tags: parseTags(tagText),
        }),
      );
      router.push(`/${locale}/tools/anki/`);
    } catch {
      setNotice(cs ? "Přenos do Anki studia se nezdařil." : "Could not pass the note to Anki studio.");
      setNoticeError(true);
    }
  }

  const shownStatus = storageError || notice || (skippedCount > 0 ? (cs ? `Přeskočeno poškozených záznamů: ${skippedCount}.` : `Skipped ${skippedCount} damaged records.`) : "");

  return (
    <section className="anki-tool scratchpad-tool">
      <PageHeading
        locale={locale}
        title={cs ? "Markdown a TeX zápisník" : "Markdown & TeX scratchpad"}
        subtitle={
          cs
            ? "Poznámky v Markdownu a KaTeXu s předáním do Anki."
            : "Markdown & KaTeX math notes with handoff to Anki."
        }
      />

      <p
        ref={statusRef}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className={`anki-status${storageError || noticeError ? " is-error" : ""}`}
      >
        {shownStatus}
      </p>

      <div className="card stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2>{cs ? "Uložené poznámky" : "Saved notes"}</h2>
          <button type="button" className="secondary" onClick={startNewNote}>
            {cs ? "Nová poznámka" : "New note"}
          </button>
        </div>

        {!loaded && <p className="muted">…</p>}
        {loaded && sortedNotes.length === 0 && (
          <p className="muted">
            {cs ? "Zatím žádné uložené poznámky. Napište první níže." : "No saved notes yet. Write your first note below."}
          </p>
        )}
        {loaded && sortedNotes.length > 0 && (
          <ul className="grid" style={{ listStyle: "none", padding: 0, margin: 0 }} aria-label={cs ? "Seznam poznámek" : "Notes list"}>
            {sortedNotes.map((note) => (
              <li key={note.id} className="card stack">
                <strong>{note.title}</strong>
                {note.tags.length > 0 && <small className="muted">{note.tags.join(" · ")}</small>}
                <div className="row">
                  <button
                    type="button"
                    className={activeId === note.id ? "primary" : "secondary"}
                    onClick={() => loadNoteIntoEditor(note)}
                  >
                    {activeId === note.id ? (cs ? "Otevřeno" : "Open") : (cs ? "Otevřít" : "Load")}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    id={`scratchpad-delete-${note.id}`}
                    aria-label={`${cs ? "Smazat poznámku" : "Delete note"}: ${note.title}`}
                    onClick={() => setConfirmDeleteId(note.id)}
                  >
                    {cs ? "Smazat" : "Delete"}
                  </button>
                </div>
                {confirmDeleteId === note.id && (
                  <div className="ls-confirm" role="group" aria-label={`${cs ? "Potvrdit smazání" : "Confirm delete"}: ${note.title}`}>
                    <span>{cs ? "Smazat tuto poznámku?" : "Delete this note?"}</span>
                    <div className="row">
                      <button type="button" className="primary" onClick={() => void confirmDelete(note.id)}>
                        {cs ? "Ano, smazat" : "Yes, delete"}
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        autoFocus
                        onClick={() => {
                          flushSync(() => setConfirmDeleteId(""));
                          document.getElementById(`scratchpad-delete-${note.id}`)?.focus();
                        }}
                      >
                        {cs ? "Zrušit" : "Cancel"}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card stack section">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="scratchpad-title">{cs ? "Název poznámky" : "Note title"}</label>
            <input
              ref={titleRef}
              id="scratchpad-title"
              value={title}
              maxLength={150}
              onChange={(event) => {
                setTitle(event.target.value);
                setDirty(true);
              }}
              placeholder={cs ? "Např. Lineární algebra — grupy" : "e.g. Linear Algebra — Groups"}
            />
          </div>
          <div className="field">
            <label htmlFor="scratchpad-tags">{cs ? "Štítky (oddělené mezerou nebo čárkou)" : "Tags (space or comma separated)"}</label>
            <input
              id="scratchpad-tags"
              value={tagText}
              maxLength={300}
              onChange={(event) => {
                setTagText(event.target.value);
                setDirty(true);
              }}
            />
          </div>
        </div>

        <div className="scratchpad-panes">
          <div className="field">
            <label htmlFor="scratchpad-editor">{cs ? "Markdown / TeX zdroj" : "Markdown / TeX source"}</label>
            <textarea
              id="scratchpad-editor"
              className="scratchpad-textarea"
              value={content}
              maxLength={MAX_NOTE_BYTES}
              onChange={(event) => {
                setContent(event.target.value);
                setDirty(true);
              }}
              placeholder={
                cs
                  ? "# Věta\n\nPro každé $x \\in \\mathbb{R}$ platí $x^2 \\ge 0$.\n\n$$\\sum_{i=1}^n i = \\frac{n(n+1)}{2}$$"
                  : "# Theorem\n\nFor every $x \\in \\mathbb{R}$, $x^2 \\ge 0$.\n\n$$\\sum_{i=1}^n i = \\frac{n(n+1)}{2}$$"
              }
            />
          </div>

          <div className="field">
            <span className="scratchpad-preview-label">{cs ? "Živý náhled (KaTeX)" : "Live preview (KaTeX)"}</span>
            <div
              className="preview math-preview scratchpad-preview"
              role="region"
              aria-label={cs ? "Náhled poznámky" : "Note preview"}
            >
              {previewHtml ? (
                <div className="md-rendered" dangerouslySetInnerHTML={{ __html: previewHtml }} />
              ) : (
                <p className="muted">{cs ? "Náhled se zobrazí po zadání textu." : "Preview appears once you enter text."}</p>
              )}
            </div>
          </div>
        </div>

        <div className="anki-actions">
          <button type="button" className="primary" onClick={() => void saveCurrentNote()}>
            {dirty || !activeId ? (cs ? "Uložit poznámku" : "Save note") : (cs ? "Uloženo" : "Saved")}
          </button>
          <button type="button" className="primary" disabled={!content.trim()} onClick={sendToAnkiStudio}>
            {cs ? "Poslat do Anki studia" : "Send to Anki studio"}
          </button>
          <button type="button" className="secondary" disabled={!content.trim()} onClick={() => exportFile("md")}>
            {cs ? "Stáhnout .md" : "Download .md"}
          </button>
          <button type="button" className="secondary" disabled={!content.trim()} onClick={() => exportFile("tex")}>
            {cs ? "Stáhnout .tex" : "Download .tex"}
          </button>
          <label className="button secondary anki-file-button">
            {cs ? "Načíst .md / .tex" : "Import .md / .tex"}
            <input
              key={importKey}
              className="sr-only"
              type="file"
              accept=".md,.markdown,.tex,.txt,text/markdown,text/plain"
              onChange={(event) => void importFile(event.target.files?.[0])}
            />
          </label>
        </div>
      </div>
    </section>
  );
}
