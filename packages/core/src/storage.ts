import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export const STORAGE_NAME = "personal-web-guest-data";
export const STORAGE_VERSION = 2;
export const EXPORT_FORMAT = "personal-web-guest-data";
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const TIMER_SETTINGS_ID = "settings";

export type StoreName = "loyaltyCards" | "shoppingLists" | "pomodoroSessions" | "ankiDrafts" | "scratchpadNotes";

export interface ScratchpadNoteData extends Record<string, unknown> {
  id: string;
  title: string;
  content: string;
  tags: string[];
  updatedAt: number;
}

export interface ShoppingItemData {
  id: string;
  name: string;
  quantity: string;
  category: string;
  price: number | null;
  checked: boolean;
}

export interface ShoppingListData extends Record<string, unknown> {
  id: string;
  name: string;
  items: ShoppingItemData[];
  updatedAt: number;
}

interface GuestSchema extends DBSchema {
  loyaltyCards: { key: string; value: Record<string, unknown> };
  shoppingLists: { key: string; value: Record<string, unknown> };
  pomodoroSessions: { key: string; value: Record<string, unknown> };
  ankiDrafts: { key: string; value: Record<string, unknown> };
  scratchpadNotes: { key: string; value: Record<string, unknown> };
}

export interface DataExport {
  format: typeof EXPORT_FORMAT;
  version: typeof STORAGE_VERSION;
  exportedAt: string;
  stores: Record<StoreName, Record<string, unknown>[]>;
}

export interface ImportConflictSummary {
  incoming: number;
  conflicts: number;
  additions: number;
}

let databasePromise: Promise<IDBPDatabase<GuestSchema>> | undefined;

export const STORE_NAMES = ["loyaltyCards", "shoppingLists", "pomodoroSessions", "ankiDrafts", "scratchpadNotes"] as const;
const V1_STORE_NAMES = ["loyaltyCards", "shoppingLists", "pomodoroSessions", "ankiDrafts"] as const;

export type MigrationStep = (db: MigrationDb) => void;
export interface MigrationDb {
  objectStoreNames: { contains(name: string): boolean };
  createObjectStore(name: string, options?: { keyPath?: string }): unknown;
}

/** Each entry upgrades the database to the given version. Add `2: ...` here when the schema changes; never edit old steps. */
export const MIGRATIONS: Record<number, MigrationStep> = {
  1: (db) => {
    for (const name of V1_STORE_NAMES) {
      if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "id" });
    }
  },
  2: (db) => {
    if (!db.objectStoreNames.contains("scratchpadNotes")) {
      db.createObjectStore("scratchpadNotes", { keyPath: "id" });
    }
  },
};

export function runMigrations(db: MigrationDb, oldVersion: number, newVersion: number | null, migrations: Record<number, MigrationStep> = MIGRATIONS): void {
  const target = newVersion ?? oldVersion;
  for (let version = oldVersion + 1; version <= target; version += 1) {
    const step = migrations[version];
    if (!step) throw new Error(`Missing storage migration to version ${version}.`);
    step(db);
  }
}

/** Understandable message for IndexedDB failures; the original error stays available as `cause`. */
export class StorageError extends Error {
  constructor(message: string, readonly code: "unavailable" | "blocked" | "newer-version" | "quota" | "failed", cause?: unknown) {
    super(message, { cause });
    this.name = "StorageError";
  }
}

export function describeStorageError(reason: unknown): StorageError {
  if (reason instanceof StorageError) return reason;
  const name = typeof reason === "object" && reason && "name" in reason ? String((reason as { name: unknown }).name) : "";
  if (name === "QuotaExceededError") return new StorageError("The browser storage is full. Export or delete some data and try again.", "quota", reason);
  if (name === "VersionError") return new StorageError("Saved data was created by a newer version of this site. Update the page or export your data from the newer version.", "newer-version", reason);
  if (name === "InvalidStateError" || name === "SecurityError" || name === "UnknownError" || name === "NotAllowedError") {
    return new StorageError("Browser storage is unavailable (private browsing or blocked site data). Allow site data to keep local work; you can still export it manually.", "unavailable", reason);
  }
  if (name === "AbortError" || name === "TransactionInactiveError") return new StorageError("The browser interrupted saving. Try again.", "failed", reason);
  return new StorageError(reason instanceof Error && reason.message ? reason.message : "Browser storage failed.", "failed", reason);
}

function database(): Promise<IDBPDatabase<GuestSchema>> {
  if (typeof indexedDB === "undefined") return Promise.reject(describeStorageError(Object.assign(new Error("IndexedDB is unavailable in this browser."), { name: "InvalidStateError" })));
  if (!databasePromise) {
    const opening: Promise<IDBPDatabase<GuestSchema>> = openDB<GuestSchema>(STORAGE_NAME, STORAGE_VERSION, {
      upgrade(db, oldVersion, newVersion) { runMigrations(db as unknown as MigrationDb, oldVersion, newVersion); },
      blocked() { /* another tab keeps an old version open; the open request waits */ },
      blocking() { void opening.then((db) => db.close()).catch(() => undefined); databasePromise = undefined; },
      terminated() { databasePromise = undefined; },
    }).catch((reason: unknown) => {
      // A failed open must not poison every later call; the next attempt retries.
      databasePromise = undefined;
      throw describeStorageError(reason);
    });
    databasePromise = opening;
  }
  return databasePromise;
}

async function guarded<T>(operation: (db: IDBPDatabase<GuestSchema>) => Promise<T>): Promise<T> {
  const db = await database();
  try { return await operation(db); } catch (reason) {
    if (reason instanceof Error && reason.name === "InvalidStateError") databasePromise = undefined; // connection was closed underneath us
    throw describeStorageError(reason);
  }
}

export async function listRecords(store: StoreName): Promise<Record<string, unknown>[]> {
  return guarded((db) => db.getAll(store));
}

export async function putRecord(store: StoreName, record: Record<string, unknown>): Promise<void> {
  if (typeof record.id !== "string" || !record.id) throw new Error("Records require a stable string id.");
  await guarded((db) => db.put(store, record));
}

export async function deleteRecord(store: StoreName, id: string): Promise<void> {
  await guarded((db) => db.delete(store, id));
}

export function exportGuestData(): Promise<DataExport> { return guarded(exportWith); }

async function exportWith(db: IDBPDatabase<GuestSchema>): Promise<DataExport> {
  const stores = {} as DataExport["stores"];
  const tx = db.transaction([...STORE_NAMES], "readonly");
  await Promise.all(STORE_NAMES.map(async (name) => { stores[name] = await tx.objectStore(name).getAll(); }));
  await tx.done;
  return { format: EXPORT_FORMAT, version: STORAGE_VERSION, exportedAt: new Date().toISOString(), stores };
}

/** Upgrades older export versions to the current shape. Add `2: (data) => ...` here when a version 3 export exists. */
export const IMPORT_MIGRATIONS: Record<number, (data: Record<string, unknown>) => Record<string, unknown>> = {
  1: (data) => {
    const rawStores = data.stores && typeof data.stores === "object" && !Array.isArray(data.stores)
      ? (data.stores as Record<string, unknown>)
      : null;
    if (!rawStores) throw new Error("Unsupported export format or schema version.");
    return {
      ...data,
      version: 2,
      stores: {
        ...rawStores,
        scratchpadNotes: Array.isArray(rawStores.scratchpadNotes) ? rawStores.scratchpadNotes : [],
      },
    };
  },
};

function parseJson(raw: string): unknown {
  try { return JSON.parse(raw.replace(/^\uFEFF/, "")); } catch { throw new Error("The file is not valid JSON."); }
}

export function parseGuestImport(raw: string): DataExport {
  if (new Blob([raw]).size > MAX_IMPORT_BYTES) throw new Error("The import exceeds the 5 MB limit.");
  const data = parseJson(raw);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("The file must contain a JSON object.");
  let candidate = data as Record<string, unknown>;
  if (candidate.format !== EXPORT_FORMAT) throw new Error("Unsupported export format or schema version.");
  if (typeof candidate.version !== "number" || !Number.isInteger(candidate.version) || candidate.version < 1) throw new Error("Unsupported export format or schema version.");
  if (candidate.version > STORAGE_VERSION) throw new Error("This export was created by a newer version of the site. Unsupported export format or schema version.");
  while (candidate.version !== STORAGE_VERSION) {
    const migrate = IMPORT_MIGRATIONS[candidate.version as number];
    if (!migrate) throw new Error("Unsupported export format or schema version.");
    candidate = migrate(candidate);
  }
  const rawStores = candidate.stores;
  if (!rawStores || typeof rawStores !== "object" || Array.isArray(rawStores)) throw new Error("Unsupported export format or schema version.");
  const stores = {} as DataExport["stores"];
  for (const name of STORE_NAMES) {
    const values = (rawStores as Record<string, unknown>)[name];
    if (!Array.isArray(values) || values.length > 20_000) {
      throw new Error(`Invalid records in ${name}.`);
    }
    const records = values.map((value) => validateRecord(name, value));
    if (new Set(records.map((record) => record.id)).size !== records.length) throw new Error(`Duplicate record ids in ${name}.`);
    stores[name] = records;
  }
  if (typeof candidate.exportedAt !== "string") throw new Error("Missing export timestamp.");
  return { format: EXPORT_FORMAT, version: STORAGE_VERSION, exportedAt: candidate.exportedAt, stores };
}

/** True when a stored record would pass import validation; lets callers skip damaged records instead of crashing. */
export function isValidRecord(store: StoreName, value: unknown): boolean {
  try { validateRecord(store, value); return true; } catch { return false; }
}

/** Validates stored records and returns valid normalized items alongside the count of skipped corrupted records. */
export function filterValidRecords<T extends Record<string, unknown>>(store: StoreName, values: unknown[]): { valid: T[]; skipped: number } {
  const valid: T[] = [];
  let skipped = 0;
  for (const value of values) {
    try {
      valid.push(validateRecord(store, value) as T);
    } catch {
      skipped += 1;
    }
  }
  return { valid, skipped };
}

export function parseShoppingListImport(raw: string): ShoppingListData {
  if (new Blob([raw]).size > 1024 * 1024) throw new Error("The shopping list import exceeds the 1 MB limit.");
  const data = parseJson(raw);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid shopping list file.");
  const candidate = data as { format?: unknown; version?: unknown; list?: unknown };
  if (candidate.format !== "shopping-list" || candidate.version !== 1) throw new Error("Unsupported shopping list format.");
  return validateShoppingList(candidate.list);
}

export function previewImportConflicts(data: DataExport): Promise<Record<StoreName, ImportConflictSummary>> { return guarded((db) => previewWith(db, data)); }

async function previewWith(db: IDBPDatabase<GuestSchema>, data: DataExport): Promise<Record<StoreName, ImportConflictSummary>> {
  const summaries = {} as Record<StoreName, ImportConflictSummary>;
  for (const name of STORE_NAMES) {
    const existing = await db.getAll(name);
    const incoming = data.stores[name];
    const conflicts = incoming.filter((record) =>
      existing.some((old) => old.id === record.id) ||
      (name === "loyaltyCards" && existing.some((old) => old.code === record.code && old.format === record.format)),
    ).length;
    summaries[name] = { incoming: incoming.length, conflicts, additions: incoming.length - conflicts };
  }
  return summaries;
}

export function importGuestData(data: DataExport, mode: "merge" | "replace"): Promise<void> { return guarded((db) => importWith(db, data, mode)); }

async function importWith(db: IDBPDatabase<GuestSchema>, data: DataExport, mode: "merge" | "replace"): Promise<void> {
  const tx = db.transaction([...STORE_NAMES], "readwrite");
  for (const name of STORE_NAMES) {
    const store = tx.objectStore(name);
    if (mode === "replace") await store.clear();
    const existing = mode === "merge" ? await store.getAll() : [];
    const existingIds = new Set(existing.map((record) => record.id));
    const existingCardCodes = new Set(name === "loyaltyCards"
      ? existing.map((record) => `${String(record.format)}:${String(record.code)}`)
      : []);
    for (const record of data.stores[name]) {
      const cardCode = `${String(record.format)}:${String(record.code)}`;
      if (mode === "merge" && (existingIds.has(record.id) || (name === "loyaltyCards" && existingCardCodes.has(cardCode)))) continue;
      await store.put(record);
      existingIds.add(record.id);
      if (name === "loyaltyCards") existingCardCodes.add(cardCode);
    }
  }
  await tx.done;
}

export function clearGuestData(): Promise<void> { return guarded(clearWith); }

async function clearWith(db: IDBPDatabase<GuestSchema>): Promise<void> {
  const tx = db.transaction([...STORE_NAMES], "readwrite");
  await Promise.all(STORE_NAMES.map((name) => tx.objectStore(name).clear()));
  await tx.done;
}

function validateRecord(store: StoreName, value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`Invalid record in ${store}.`);
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.length < 1 || record.id.length > 200) throw new Error(`Invalid record id in ${store}.`);
  if (store === "loyaltyCards") {
    const format = record.format;
    if (typeof record.name !== "string" || !record.name.trim() || record.name.length > 100 ||
        typeof record.code !== "string" || !record.code.trim() || record.code.length > 500 ||
        !["CODE128", "EAN13", "EAN8", "QR"].includes(String(format)) ||
        typeof record.category !== "string" || record.category.length > 60 ||
        typeof record.favorite !== "boolean" || !finite(record.updatedAt)) throw new Error("Invalid loyalty card fields.");
    if (format === "CODE128" && !/^[\x20-\x7e]+$/.test(record.code)) throw new Error("Invalid Code 128 value.");
    if (format === "EAN13" && !validEan(record.code, 13)) throw new Error("Invalid EAN-13 value.");
    if (format === "EAN8" && !validEan(record.code, 8)) throw new Error("Invalid EAN-8 value.");
    if (record.image !== undefined && (typeof record.image !== "string" || record.image.length > 3_000_000 ||
        !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(record.image))) throw new Error("Invalid loyalty card image.");
    return { id: record.id, name: record.name, category: record.category, code: record.code, format, favorite: record.favorite, ...(record.image ? { image: record.image } : {}), updatedAt: record.updatedAt };
  }
  if (store === "shoppingLists") return validateShoppingList(record);
  if (store === "pomodoroSessions") {
    if (record.id === TIMER_SETTINGS_ID) {
      if (!integerBetween(record.focusMinutes, 1, 120) || !integerBetween(record.shortMinutes, 1, 120) ||
          !integerBetween(record.longMinutes, 1, 120) || !integerBetween(record.cycleCount, 1, 12)) throw new Error("Invalid Pomodoro settings.");
      return { id: record.id, focusMinutes: record.focusMinutes, shortMinutes: record.shortMinutes, longMinutes: record.longMinutes, cycleCount: record.cycleCount };
    }
    if (record.id === "active-timer") {
      if (!["focus", "shortBreak", "longBreak"].includes(String(record.phase)) || !["idle", "running", "paused"].includes(String(record.status)) ||
          !finite(record.durationMs) || record.durationMs < 60_000 || record.durationMs > 7_200_000 ||
          !(record.startedAt === null || finite(record.startedAt)) || !finite(record.elapsedBeforeStartMs) || record.elapsedBeforeStartMs < 0 || record.elapsedBeforeStartMs > record.durationMs ||
          !Number.isInteger(record.completedCycles) || Number(record.completedCycles) < 0 || typeof record.task !== "string" || record.task.length > 120 || !finite(record.savedAt)) throw new Error("Invalid saved timer.");
      return { id: record.id, phase: record.phase, status: record.status, durationMs: record.durationMs, startedAt: record.startedAt, elapsedBeforeStartMs: record.elapsedBeforeStartMs, completedCycles: record.completedCycles, task: record.task, savedAt: record.savedAt };
    }
    if (!["focus", "shortBreak", "longBreak"].includes(String(record.phase)) || !typeofString(record.task, 120) ||
        !finite(record.durationMs) || record.durationMs <= 0 || !finite(record.completedAt)) throw new Error("Invalid Pomodoro session.");
    return { id: record.id, phase: record.phase, task: record.task, durationMs: record.durationMs, completedAt: record.completedAt };
  }
  if (store === "scratchpadNotes") {
    if (!typeofString(record.title, 150) || !typeofString(record.content, 1_000_000) ||
        !Array.isArray(record.tags) || record.tags.length > 100 || !record.tags.every((tag) => typeofString(tag, 60)) ||
        !finite(record.updatedAt)) throw new Error("Invalid scratchpad note.");
    return { id: record.id, title: record.title, content: record.content, tags: [...record.tags], updatedAt: record.updatedAt };
  }
  if (typeof record.source !== "string" || record.source.length > MAX_IMPORT_BYTES || !Array.isArray(record.passages) ||
      record.passages.length > 5_000 || record.passages.some((passage) => typeof passage !== "string" || passage.length > 100_000) ||
      !Array.isArray(record.cards) || record.cards.length > 2_000 || record.cards.some((card) => !validFlashcard(card)) ||
      new Set(record.cards.map((card) => (card as { id: string }).id)).size !== record.cards.length ||
      typeof record.deck !== "string" || record.deck.length > 100 || !finite(record.updatedAt)) throw new Error("Invalid Anki draft.");
  return { id: record.id, source: record.source, passages: record.passages, cards: record.cards, deck: record.deck, updatedAt: record.updatedAt };
}

function validateShoppingList(value: unknown): ShoppingListData {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid shopping list.");
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.length < 1 || record.id.length > 200 ||
      typeof record.name !== "string" || !record.name.trim() || record.name.length > 100 || !Array.isArray(record.items) ||
      record.items.length > 10_000 || !finite(record.updatedAt)) throw new Error("Invalid shopping list fields.");
  const items = record.items.map((value): ShoppingItemData => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid shopping item.");
    const item = value as Record<string, unknown>;
    if (typeof item.id !== "string" || item.id.length < 1 || item.id.length > 200 || typeof item.name !== "string" || !item.name.trim() || item.name.length > 150 ||
        typeof item.quantity !== "string" || item.quantity.length > 30 || typeof item.category !== "string" || item.category.length > 60 ||
        !(item.price === null || (finite(item.price) && item.price >= 0 && item.price <= 100_000_000)) || typeof item.checked !== "boolean") throw new Error("Invalid shopping item fields.");
    return { id: item.id, name: item.name, quantity: item.quantity, category: item.category, price: item.price, checked: item.checked };
  });
  return { id: record.id, name: record.name, items, updatedAt: record.updatedAt };
}

function finite(value: unknown): value is number { return typeof value === "number" && Number.isFinite(value); }
function integerBetween(value: unknown, min: number, max: number): value is number { return finite(value) && Number.isInteger(value) && value >= min && value <= max; }
function typeofString(value: unknown, max: number): value is string { return typeof value === "string" && value.length <= max; }
function validEan(value: string, length: number): boolean {
  if (!new RegExp(`^\\d{${length}}$`).test(value)) return false;
  const digits = [...value].map(Number);
  const checkDigit = digits.pop();
  // Weights alternate 3,1,3… starting from the digit left of the check digit, so EAN-8 and EAN-13 share one rule.
  const sum = digits.reduceRight((total, digit, index) => total + digit * ((digits.length - index) % 2 === 1 ? 3 : 1), 0);
  return (10 - sum % 10) % 10 === checkDigit;
}
function validFlashcard(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const card = value as Record<string, unknown>;
  return typeof card.id === "string" && card.id.trim().length > 0 && card.id.length <= 200 && ["basic", "cloze"].includes(String(card.kind)) &&
    typeofString(card.front, 100_000) && typeofString(card.back, 100_000) &&
    Array.isArray(card.tags) && card.tags.length <= 100 && card.tags.every((tag) => typeofString(tag, 60)) &&
    typeofString(card.source, 100_000);
}
