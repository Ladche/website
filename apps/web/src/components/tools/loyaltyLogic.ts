export type Format = "CODE128" | "EAN13" | "EAN8" | "QR";
export const FORMATS: readonly Format[] = ["CODE128", "EAN13", "EAN8", "QR"];

export interface LoyaltyCard {
  id: string;
  name: string;
  category: string;
  code: string;
  format: Format;
  favorite: boolean;
  image?: string;
  updatedAt: number;
}

/** EAN check digit: weights 3,1,3,1… counted from the digit left of the check digit. */
export function hasValidEanCheckDigit(value: string): boolean {
  if (!/^\d+$/.test(value) || value.length < 2) return false;
  const digits = [...value].map(Number);
  const check = digits.pop()!;
  const sum = digits.reduceRight((total, digit, index) => total + digit * ((digits.length - index) % 2 === 1 ? 3 : 1), 0);
  return (10 - sum % 10) % 10 === check;
}

export function validateCode(code: string, format: Format): { en: string; cs: string } | undefined {
  if (!code) return { en: "Enter a code.", cs: "Zadejte kód." };
  if (format === "EAN13" && (!/^\d{13}$/.test(code) || !hasValidEanCheckDigit(code))) return { en: "EAN-13 requires 13 digits with a valid check digit.", cs: "EAN-13 vyžaduje 13 číslic se správnou kontrolní číslicí." };
  if (format === "EAN8" && (!/^\d{8}$/.test(code) || !hasValidEanCheckDigit(code))) return { en: "EAN-8 requires 8 digits with a valid check digit.", cs: "EAN-8 vyžaduje 8 číslic se správnou kontrolní číslicí." };
  if (format === "CODE128" && !/^[\x20-\x7e]+$/.test(code)) return { en: "Code 128 supports printable ASCII characters.", cs: "Code 128 podporuje tisknutelné znaky ASCII." };
  return undefined;
}

/** Import failure message. Validation details are English-only, so Czech gets a generic message instead of leaking them. */
export function importErrorText(reason: unknown): { en: string; cs: string } {
  const detail = reason instanceof Error && !(reason instanceof SyntaxError) && reason.message ? ` ${reason.message}` : "";
  return { en: `Invalid card file.${detail}`, cs: "Neplatný soubor karet." };
}

export function sortCards(cards: LoyaltyCard[]): LoyaltyCard[] {
  return [...cards].sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id.localeCompare(b.id));
}

export function filterCards(cards: LoyaltyCard[], query: string, favoriteOnly: boolean): LoyaltyCard[] {
  const needle = query.trim().toLowerCase();
  return sortCards(cards.filter((card) => (!favoriteOnly || card.favorite) && `${card.name} ${card.category} ${card.code}`.toLowerCase().includes(needle)));
}

export function isDuplicate(cards: LoyaltyCard[], card: LoyaltyCard): boolean {
  return cards.some((old) => old.id === card.id || (old.code === card.code && old.format === card.format));
}

export function validateCard(value: unknown): LoyaltyCard {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid card record.");
  const card = value as Partial<LoyaltyCard>;
  if (typeof card.name !== "string" || !card.name.trim() || card.name.length > 100 ||
      typeof card.code !== "string" || !card.code.trim() || card.code.length > 500 ||
      !FORMATS.includes(card.format as Format)) throw new Error("Invalid card fields.");
  const invalid = validateCode(card.code, card.format as Format);
  if (invalid) throw new Error(invalid.en);
  const safeImage = typeof card.image === "string" && card.image.length <= 3_000_000 && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(card.image) ? card.image : undefined;
  return { id: typeof card.id === "string" && card.id.length > 0 && card.id.length <= 200 ? card.id : crypto.randomUUID(), name: card.name.trim(), category: typeof card.category === "string" ? card.category.slice(0, 60) : "", code: card.code, format: card.format as Format, favorite: card.favorite === true, image: safeImage, updatedAt: Date.now() };
}
