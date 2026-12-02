import type initSqlJsType from "sql.js";
import { toAnkiMath, type Flashcard } from "./anki";

export interface ApkgOptions {
  /** URL or path to `sql-wasm.wasm` in browser builds; omitted in Node tests. */
  wasmUrl?: string;
  /** Override timestamp (ms) for deterministic testing. */
  nowMs?: number;
}

const BASIC_MODEL_ID = 1700000001001;
const CLOZE_MODEL_ID = 1700000001002;
const CUSTOM_DECK_BASE = 1700000002000;

const CARD_CSS = [
  ".card {",
  "  font-family: system-ui, -apple-system, sans-serif;",
  "  font-size: 20px;",
  "  text-align: center;",
  "  color: #151620;",
  "  background-color: #ffffff;",
  "  line-height: 1.5;",
  "}",
  ".cloze {",
  "  font-weight: bold;",
  "  color: #4e3183;",
  "}",
].join("\n");

function crc32(bytes: Uint8Array): number {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return ~crc >>> 0;
}

async function compressDeflateRaw(data: Uint8Array): Promise<{ compressed: Uint8Array; method: 0 | 8 }> {
  if (typeof CompressionStream === "undefined" || data.length === 0) {
    return { compressed: data, method: 0 };
  }
  try {
    const stream = new CompressionStream("deflate-raw");
    // Drain readable concurrently so Chromium does not deadlock on writable backpressure.
    const bufferPromise = new Response(stream.readable).arrayBuffer();
    const writer = stream.writable.getWriter();
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    await writer.write(copy);
    await writer.close();
    const buffer = await bufferPromise;
    const compressed = new Uint8Array(buffer);
    if (compressed.length < data.length) return { compressed, method: 8 };
  } catch {
    // Fall back to stored (uncompressed) ZIP entry if deflate-raw is unsupported.
  }
  return { compressed: data, method: 0 };
}

export interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

/** Builds a standard UTF-8 ZIP archive without external zip dependencies. */
export async function buildZip(entries: ZipEntryInput[]): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const { compressed, method } = await compressDeflateRaw(entry.data);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, method, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, compressed.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    localChunks.push(local, compressed);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, compressed.length, true);
    cv.setUint32(24, entry.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralChunks.push(central);

    offset += local.length + compressed.length;
  }

  const centralSize = centralChunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let cursor = 0;
  for (const chunk of localChunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  for (const chunk of centralChunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  output.set(eocd, cursor);
  return output;
}

function escapeFieldHtml(raw: string): string {
  return toAnkiMath(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r\n?|\n/g, "<br>");
}

function noteGuid(index: number, rawId: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const input = `${index}:${rawId}`;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(36)}${h2.toString(36)}`.slice(0, 10).padEnd(10, "0");
}

function hashDeckName(name: string): number {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i += 1) {
    hash = Math.imul(hash ^ name.charCodeAt(i), 16777619) >>> 0;
  }
  return CUSTOM_DECK_BASE + (hash % 900_000_000);
}

async function fieldChecksum(plainText: string): Promise<number> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(plainText));
    const view = new DataView(digest);
    return view.getUint32(0, false);
  }
  let hash = 0;
  for (let i = 0; i < plainText.length; i += 1) {
    hash = (Math.imul(hash, 31) + plainText.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function extractClozeOrdinals(front: string): number[] {
  const ordinals = new Set<number>();
  for (const match of front.matchAll(/\{\{c([1-9]\d*)::([\s\S]*?)\}\}/g)) {
    const ord = Number(match[1]);
    if (Number.isSafeInteger(ord) && ord >= 1) ordinals.add(ord - 1);
  }
  return [...ordinals].sort((a, b) => a - b);
}

function buildModelsJson(nowSec: number, deckId: number): Record<string, unknown> {
  const fieldTemplate = (name: string, ord: number) => ({
    name,
    ord,
    sticky: false,
    rtl: false,
    font: "Arial",
    size: 20,
    media: [],
  });

  const makeModel = (id: number, name: string, type: 0 | 1, flds: ReturnType<typeof fieldTemplate>[], tmpls: Record<string, unknown>[]) => ({
    id,
    name,
    type,
    mod: nowSec,
    usn: 0,
    sortf: 0,
    did: deckId,
    tmpls,
    flds,
    css: CARD_CSS,
    latexPre: "\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n",
    latexPost: "\\end{document}",
    latexsvg: false,
    req: [[0, "all", [0]]],
  });

  return {
    [String(BASIC_MODEL_ID)]: makeModel(
      BASIC_MODEL_ID,
      "Basic",
      0,
      [fieldTemplate("Front", 0), fieldTemplate("Back", 1)],
      [{
        name: "Card 1",
        ord: 0,
        qfmt: "{{Front}}",
        afmt: "{{FrontSide}}\n\n<hr id=answer>\n\n{{Back}}",
        bqfmt: "",
        bafmt: "",
        did: null,
        bfont: "",
        bsize: 0,
      }],
    ),
    [String(CLOZE_MODEL_ID)]: makeModel(
      CLOZE_MODEL_ID,
      "Cloze",
      1,
      [fieldTemplate("Text", 0), fieldTemplate("Back Extra", 1)],
      [{
        name: "Cloze",
        ord: 0,
        qfmt: "{{cloze:Text}}",
        afmt: "{{cloze:Text}}<br>\n{{Back Extra}}",
        bqfmt: "",
        bafmt: "",
        did: null,
        bfont: "",
        bsize: 0,
      }],
    ),
  };
}

/**
 * Generates a valid Anki `.apkg` archive (ZIP containing `collection.anki2` SQLite database and `media` map)
 * purely in the browser or Node via `sql.js`. Includes both Basic and Cloze cards in one package.
 */
export async function buildAnkiApkg(cards: Flashcard[], deckName: string, options: ApkgOptions = {}): Promise<Uint8Array> {
  if (cards.length === 0) throw new Error("At least one card is required to export an .apkg package.");

  const sqlModule = await import("sql.js");
  const initSqlJs = (typeof sqlModule.default === "function" ? sqlModule.default : sqlModule) as unknown as typeof initSqlJsType;
  const SQL = await initSqlJs({
    useOldExtensionFunctions: false,
    ...(options.wasmUrl ? { locateFile: () => options.wasmUrl! } : {}),
  });
  const db = new SQL.Database();

  try {
    const nowMs = options.nowMs ?? Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    const cleanDeck = deckName.replace(/[\r\n\t]+/g, " ").trim() || "Imported";
    const deckId = cleanDeck === "Default" ? 1 : hashDeckName(cleanDeck);

    db.run(`
      CREATE TABLE col (
        id integer primary key,
        crt integer not null,
        mod integer not null,
        scm integer not null,
        ver integer not null,
        dty integer not null,
        usn integer not null,
        ls integer not null,
        conf text not null,
        models text not null,
        decks text not null,
        dconf text not null,
        tags text not null
      );
      CREATE TABLE notes (
        id integer primary key,
        guid text not null,
        mid integer not null,
        mod integer not null,
        usn integer not null,
        tags text not null,
        flds text not null,
        sfld integer not null,
        csum integer not null,
        flags integer not null,
        data text not null
      );
      CREATE TABLE cards (
        id integer primary key,
        nid integer not null,
        did integer not null,
        ord integer not null,
        mod integer not null,
        usn integer not null,
        type integer not null,
        queue integer not null,
        due integer not null,
        ivl integer not null,
        factor integer not null,
        reps integer not null,
        lapses integer not null,
        left integer not null,
        odue integer not null,
        odid integer not null,
        flags integer not null,
        data text not null
      );
      CREATE TABLE revlog (
        id integer primary key,
        cid integer not null,
        usn integer not null,
        ease integer not null,
        ivl integer not null,
        lastIvl integer not null,
        factor integer not null,
        time integer not null,
        type integer not null
      );
      CREATE TABLE graves (
        usn integer not null,
        oid integer not null,
        type integer not null
      );
      CREATE INDEX ix_notes_usn on notes (usn);
      CREATE INDEX ix_cards_usn on cards (usn);
      CREATE INDEX ix_revlog_usn on revlog (usn);
      CREATE INDEX ix_cards_nid on cards (nid);
      CREATE INDEX ix_cards_sched on cards (did, queue, due);
      CREATE INDEX ix_revlog_cid on revlog (cid);
      CREATE INDEX ix_notes_csum on notes (csum);
    `);

    const decks: Record<string, unknown> = {
      "1": {
        id: 1,
        name: "Default",
        mod: nowSec,
        usn: 0,
        lrnToday: [0, 0],
        revToday: [0, 0],
        newToday: [0, 0],
        timeToday: [0, 0],
        collapsed: false,
        browserCollapsed: false,
        desc: "",
        dyn: 0,
        conf: 1,
        extendNew: 10,
        extendRev: 50,
      },
    };
    if (deckId !== 1) {
      decks[String(deckId)] = {
        id: deckId,
        name: cleanDeck,
        mod: nowSec,
        usn: 0,
        lrnToday: [0, 0],
        revToday: [0, 0],
        newToday: [0, 0],
        timeToday: [0, 0],
        collapsed: false,
        browserCollapsed: false,
        desc: "",
        dyn: 0,
        conf: 1,
        extendNew: 10,
        extendRev: 50,
      };
    }

    const conf = {
      nextPos: 1,
      estTimes: true,
      activeDecks: [deckId],
      sortType: "noteFld",
      timeLim: 0,
      sortBackwards: false,
      addToCur: true,
      curDeck: deckId,
      newBury: true,
      newSpread: 0,
      dueCounts: true,
      curModel: BASIC_MODEL_ID,
      collapseTime: 1200,
    };

    const dconf = {
      "1": {
        id: 1,
        name: "Default",
        mod: 0,
        usn: 0,
        maxTaken: 60,
        autoplay: true,
        timer: 0,
        replayq: true,
        new: { bury: true, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 7], order: 1, perDay: 20 },
        lapse: { delays: [10], leechAction: 0, leechFails: 8, minInt: 1, mult: 0 },
        rev: { bury: true, ease4: 1.3, fuzz: 0.05, ivlFct: 1, maxIvl: 36500, minSpace: 1, perDay: 200 },
      },
    };

    const models = buildModelsJson(nowSec, deckId);

    db.run(
      "INSERT INTO col (id, crt, mod, scm, ver, dty, usn, ls, conf, models, decks, dconf, tags) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        1,
        nowSec,
        nowMs,
        nowMs,
        11,
        0,
        0,
        0,
        JSON.stringify(conf),
        JSON.stringify(models),
        JSON.stringify(decks),
        JSON.stringify(dconf),
        "{}",
      ],
    );

    const insertNote = db.prepare(
      "INSERT INTO notes (id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const insertCard = db.prepare(
      "INSERT INTO cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );

    let nextCardId = nowMs + 1000;
    let dueCounter = 1;

    try {
      for (let idx = 0; idx < cards.length; idx += 1) {
        const card = cards[idx]!;
        const nid = nowMs + idx + 1;
        const mid = card.kind === "cloze" ? CLOZE_MODEL_ID : BASIC_MODEL_ID;
        const frontHtml = escapeFieldHtml(card.front);
        const backHtml = escapeFieldHtml(card.back);
        const flds = `${frontHtml}\u001f${backHtml}`;
        const sfld = toAnkiMath(card.front);
        const csum = await fieldChecksum(sfld);
        const cleanTags = card.tags.flatMap((tag) => tag.split(/[\s,]+/)).filter(Boolean);
        const tagString = cleanTags.length ? ` ${[...new Set(cleanTags)].join(" ")} ` : "";

        insertNote.run([nid, noteGuid(idx, card.id), mid, nowSec, 0, tagString, flds, sfld, csum, 0, ""]);

        const ords = card.kind === "cloze" ? extractClozeOrdinals(card.front) : [0];
        const cardOrds = ords.length > 0 ? ords : [0];
        for (const ord of cardOrds) {
          insertCard.run([nextCardId++, nid, deckId, ord, nowSec, 0, 0, 0, dueCounter++, 0, 2500, 0, 0, 0, 0, 0, 0, ""]);
        }
      }
    } finally {
      insertNote.free();
      insertCard.free();
    }

    const sqliteBytes = db.export();
    const mediaBytes = new TextEncoder().encode("{}");
    return await buildZip([
      { name: "collection.anki2", data: sqliteBytes },
      { name: "media", data: mediaBytes },
    ]);
  } finally {
    db.close();
  }
}
