export type NoteKind = "basic" | "cloze";

export interface Flashcard {
  id: string;
  kind: NoteKind;
  front: string;
  back: string;
  tags: string[];
  source: string;
}

const ENVIRONMENTS = ["definition", "theorem", "lemma", "proposition", "corollary", "example", "remark"];

export const MAX_PASSAGE_LENGTH = 100_000;
const CHUNK_TARGET = 8_000;

function chunkLongPassage(passage: string): string[] {
  if (passage.length <= MAX_PASSAGE_LENGTH) return [passage];
  const chunks: string[] = [];
  let rest = passage;
  while (rest.length > MAX_PASSAGE_LENGTH) {
    const window = rest.slice(0, CHUNK_TARGET);
    const cut = Math.max(window.lastIndexOf("\n"), window.lastIndexOf(". "), window.lastIndexOf(" "));
    const at = cut > CHUNK_TARGET / 2 ? cut + 1 : CHUNK_TARGET;
    chunks.push(rest.slice(0, at).trim());
    rest = rest.slice(at);
  }
  chunks.push(rest.trim());
  return chunks.filter(Boolean);
}

/** Splits on blank lines; passages above the card limit (e.g. PDF pages without blank lines) are chunked, not rejected. */
export function splitPassages(source: string): string[] {
  return source
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap(chunkLongPassage);
}

export function splitSourceText(source: string, isTex = false): string[] {
  return isTex || /\\(?:begin|section|chapter|subsection)/.test(source)
    ? extractTexEnvironments(source).flatMap(chunkLongPassage)
    : splitPassages(source);
}

export function suggestCards(source: string): Flashcard[] {
  return suggestCardsFromPassages(splitSourceText(source));
}

/** Builds one candidate per passage, so passages keep their internal blank lines and TeX environments. */
export function suggestCardsFromPassages(passages: string[], extraTags: string[] = []): Flashcard[] {
  return passages.map((passage, index) => {
    const env = passage.match(/^\\begin\{(definition|theorem|lemma|proposition|corollary|example|remark)\*?\}/i)?.[1];
    // Strip only the outer teaching environment, never nested mathematical markup.
    const plain = env ? passage.replace(/^\\begin\{[^}]+\}(?:\[[^\]]*\])?/, "").replace(new RegExp(`\\\\end\\{${env}\\*?\\}\\s*$`, "i"), "").trim() : passage;
    const firstLine = plain.split("\n")[0]?.slice(0, 100) ?? "";
    return {
      id: `note-${index + 1}-${hashText(passage)}`,
      kind: "basic" as const,
      front: env ? `State the ${env.toLowerCase()}.` : `Explain: ${firstLine}`,
      back: plain,
      tags: [...new Set([...(env ? [env.toLowerCase()] : []), ...extraTags])],
      source: passage,
    };
  });
}

export function makeCloze(text: string, selected: string, ordinal = 1): string {
  if (!selected.trim() || /\{\{|\}\}/.test(selected) || !Number.isSafeInteger(ordinal) || ordinal < 1) return text;
  const index = text.indexOf(selected);
  if (index < 0 || [...text.matchAll(/\{\{c\d+::[\s\S]*?\}\}/g)].some((match) =>
    index < match.index + match[0].length && index + selected.length > match.index)) return text;
  return text.slice(0, index) + `{{c${ordinal}::${selected}}}` + text.slice(index + selected.length);
}

const CLOZE_PATTERN = /\{\{c([1-9]\d*)::([\s\S]*?)\}\}/g;

/** "none" means every deletion is well-formed and at least one exists. */
export function findClozeProblem(text: string): "none" | "missing" | "malformed" {
  let valid = 0;
  const rest = text.replace(CLOZE_PATTERN, (_all, ordinal: string, body: string) => {
    if (Number.isSafeInteger(Number(ordinal)) && Boolean(body.split("::")[0]?.trim()) && !body.includes("{{")) valid += 1;
    else valid -= 1_000_000;
    return " ";
  });
  if (valid < 0 || /\{\{c\d*::?/.test(rest)) return "malformed";
  return valid > 0 ? "none" : "missing";
}

export function hasValidCloze(text: string): boolean {
  return findClozeProblem(text) === "none";
}

export interface MathToken { type: "text" | "math"; value: string; tex: string; display: boolean; }

const MATH_PATTERN = /(\$\$[\s\S]+?\$\$|(?<!\\)\$(?=[^\s$])[^$\n]*[^\s$\\]\$(?!\d)|(?<!\\)\$[^\s$\\]\$(?!\d)|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\])/g;

/** Shared by the preview and the export so both agree on what counts as math (prices like "$5 and $6" are text). */
export function tokenizeMath(input: string): MathToken[] {
  const tokens: MathToken[] = [];
  let previous = 0;
  for (const match of input.matchAll(MATH_PATTERN)) {
    const value = match[0];
    const index = match.index ?? 0;
    if (index > previous) tokens.push({ type: "text", value: input.slice(previous, index), tex: "", display: false });
    const display = value.startsWith("$$") || value.startsWith("\\[");
    const tex = value.startsWith("$$") || value.startsWith("\\") ? value.slice(2, -2) : value.slice(1, -1);
    tokens.push({ type: "math", value, tex, display });
    previous = index + value.length;
  }
  if (previous < input.length) tokens.push({ type: "text", value: input.slice(previous), tex: "", display: false });
  return tokens;
}

/** Anki renders MathJax delimiters \(...\) and \[...\], not dollar signs. */
export function toAnkiMath(input: string): string {
  return tokenizeMath(input).map((token) => token.type === "text" || token.value.startsWith("\\")
    ? token.value
    : token.display ? `\\[${token.tex}\\]` : `\\(${token.tex}\\)`).join("");
}

export function serializeAnkiTsv(cards: Flashcard[], deck: string, kind: NoteKind): string {
  const chosen = cards.filter((card) => card.kind === kind);
  const noteType = kind === "cloze" ? "Cloze" : "Basic";
  const columns = kind === "cloze" ? "Text\tBack Extra\tTags" : "Front\tBack\tTags";
  const rows = chosen.map((card) => {
    return [card.front, card.back, card.tags.flatMap((tag) => tag.split(/[\s,]+/)).filter(Boolean).join(" ")].map((value) => ankiField(toAnkiMath(value))).join("\t");
  });
  return [
    "#separator:Tab",
    "#html:true",
    `#notetype:${noteType}`,
    `#deck:${deck.replace(/[\r\n\t]+/g, " ").trim() || "Imported"}`,
    "#tags column:3",
    `#columns:${columns}`,
    ...rows,
  ].join("\n");
}

function ankiField(value: string): string {
  const escaped = value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\t/g, "&#9;")
    .replace(/\r\n?|\n/g, "<br>");
  // Anki's text importer treats leading quotes and # as syntax.
  return escaped.includes('"') || escaped.startsWith("#") ? `"${escaped.replace(/"/g, '""')}"` : escaped;
}

function hashText(input: string): string {
  let hash = 2166136261;
  for (const char of input) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(36);
}

export function extractTexEnvironments(input: string): string[] {
  const normalized = input.replace(/\r\n?/g, "\n");
  // Mask comments without changing offsets; TeX commands remain inert source text.
  const maskComments = (value: string) => value.replace(/(\\.)|%[^\n]*/g, (match, escaped: string | undefined) => escaped ?? " ".repeat(match.length));
  const masked = maskComments(normalized);
  const start = masked.indexOf("\\begin{document}");
  const end = masked.indexOf("\\end{document}", start < 0 ? 0 : start);
  const body = normalized.slice(start < 0 ? 0 : start + "\\begin{document}".length, end < 0 ? undefined : end);
  const visible = maskComments(body);
  const boundaries = new Set<number>([0, body.length]);
  let depth = 0;
  for (const match of visible.matchAll(/\\(?:begin|end)\{([^}]+)\}|\\(?:chapter|section|subsection|subsubsection)\*?\{/g)) {
    const name = match[1]?.replace(/\*$/, "").toLowerCase();
    if (match[0].startsWith("\\begin")) {
      if (depth === 0 && name && ENVIRONMENTS.includes(name)) boundaries.add(match.index);
      depth += 1;
    } else if (match[0].startsWith("\\end")) {
      depth = Math.max(0, depth - 1);
      if (depth === 0 && name && ENVIRONMENTS.includes(name)) boundaries.add(match.index + match[0].length);
    } else if (depth === 0) boundaries.add(match.index);
  }
  const offsets = [...boundaries].sort((a, b) => a - b);
  return offsets.slice(1).map((end, index) => body.slice(offsets[index], end).trim()).filter(Boolean);
}

export interface AnkiDraftData {
  format: "anki-draft";
  version: 1;
  source: string;
  passages: string[];
  cards: Flashcard[];
  deck: string;
}

export function parseAnkiDraft(input: unknown): AnkiDraftData {
  const fail = () => { throw new Error("Unsupported or malformed Anki draft."); };
  if (!input || typeof input !== "object" || Array.isArray(input)) return fail();
  const data = input as Record<string, unknown>;
  const string = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;
  if (data.format !== "anki-draft" || data.version !== 1 || !string(data.source, 5 * 1024 * 1024) ||
      !string(data.deck, 100) || !Array.isArray(data.passages) || data.passages.length > 5000 ||
      data.passages.some((part) => !string(part, 100_000)) || !Array.isArray(data.cards) || data.cards.length > 2000) return fail();
  const ids = new Set<string>();
  const cards = data.cards.map((raw: unknown): Flashcard => {
    if (!raw || typeof raw !== "object") return fail();
    const card = raw as Record<string, unknown>;
    if (!string(card.id, 200) || !card.id.trim() || ids.has(card.id) || (card.kind !== "basic" && card.kind !== "cloze") ||
        !string(card.front, 100_000) || !string(card.back, 100_000) || !string(card.source, 100_000) ||
        !Array.isArray(card.tags) || card.tags.length > 100 || card.tags.some((tag) => !string(tag, 60))) return fail();
    ids.add(card.id);
    return { id: card.id, kind: card.kind, front: card.front, back: card.back, source: card.source, tags: [...card.tags] };
  });
  return { format: "anki-draft", version: 1, source: data.source, passages: [...data.passages], cards, deck: data.deck };
}
