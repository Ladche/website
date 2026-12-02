import { describe, expect, it } from "vitest";
import initSqlJs from "sql.js";
import { buildAnkiApkg } from "./apkg";
import type { Flashcard } from "./anki";

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  const stream = new DecompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  await writer.write(copy);
  await writer.close();
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

async function extractZipEntries(zipBytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const decoder = new TextDecoder();
  const entries = new Map<string, Uint8Array>();
  let offset = 0;
  while (offset + 4 <= zipBytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const uncompSize = view.getUint32(offset + 22, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const name = decoder.decode(zipBytes.subarray(offset + 30, offset + 30 + nameLen));
    const dataStart = offset + 30 + nameLen + extraLen;
    const raw = zipBytes.subarray(dataStart, dataStart + compSize);
    const content = method === 8 ? await inflateRaw(raw) : raw;
    expect(content.length).toBe(uncompSize);
    entries.set(name, content);
    offset = dataStart + compSize;
  }
  return entries;
}

describe("buildAnkiApkg", () => {
  it("rejects an empty deck", async () => {
    await expect(buildAnkiApkg([], "Empty")).rejects.toThrow(/At least one card/);
  });

  it("creates a valid ZIP containing SQLite collection.anki2 with Basic and multi-cloze cards", async () => {
    const cards: Flashcard[] = [
      { id: "b1", kind: "basic", front: "Norm of $x$?", back: "Nonnegative\n\\(\\|x\\| \\ge 0\\)", tags: ["math", "algebra"], source: "" },
      { id: "c1", kind: "cloze", front: "{{c1::Groups}} have {{c2::inverses}}.", back: "Group axioms", tags: ["algebra"], source: "" },
    ];
    const apkg = await buildAnkiApkg(cards, "Linear Algebra", { nowMs: 1_700_000_000_000 });
    expect(apkg[0]).toBe(0x50); // 'P'
    expect(apkg[1]).toBe(0x4b); // 'K'

    const entries = await extractZipEntries(apkg);
    expect([...entries.keys()]).toEqual(["collection.anki2", "media"]);

    const mediaText = new TextDecoder().decode(entries.get("media"));
    expect(JSON.parse(mediaText)).toEqual({});

    const SQL = await initSqlJs();
    const db = new SQL.Database(entries.get("collection.anki2")!);
    try {
      const colRows = db.exec("SELECT ver, decks, models FROM col");
      expect(colRows[0]?.values[0]?.[0]).toBe(11);
      const decks = JSON.parse(String(colRows[0]?.values[0]?.[1])) as Record<string, { name: string }>;
      expect(Object.values(decks).map((d) => d.name)).toContain("Linear Algebra");
      const models = JSON.parse(String(colRows[0]?.values[0]?.[2])) as Record<string, { name: string; type: number }>;
      expect(Object.values(models).map((m) => [m.name, m.type])).toEqual([
        ["Basic", 0],
        ["Cloze", 1],
      ]);

      const noteRows = db.exec("SELECT id, tags, flds FROM notes ORDER BY id");
      expect(noteRows[0]?.values).toHaveLength(2);
      expect(noteRows[0]?.values[0]?.[1]).toBe(" math algebra ");
      expect(String(noteRows[0]?.values[0]?.[2])).toContain(String.raw`Norm of \(x\)?` + "\u001f" + String.raw`Nonnegative<br>\(\|x\| \ge 0\)`);

      // 1 basic card + 2 cloze cards (c1 and c2 -> ord 0 and 1)
      const cardRows = db.exec("SELECT nid, ord FROM cards ORDER BY id");
      expect(cardRows[0]?.values).toHaveLength(3);
      expect(cardRows[0]?.values.map((r) => r[1])).toEqual([0, 0, 1]);
    } finally {
      db.close();
    }
  });
});
