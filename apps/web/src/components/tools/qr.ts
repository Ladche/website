export type QrKind = "url" | "text" | "wifi" | "contact";
export type QrLevel = "L" | "M" | "Q" | "H";
export type QrIssue = "url" | "wifiSsid" | "wifiPassword" | "contactName" | "contactPhone" | "contactEmail" | "tooLong";

export interface QrInput {
  kind: QrKind;
  text: string;
  ssid: string;
  password: string;
  security: string;
  name: string;
  phone: string;
  email: string;
  level: QrLevel;
}

export interface QrPayloadResult { payload: string; issue: QrIssue | null; maxBytes: number }

// Byte-mode capacity of the largest QR version (40) per error-correction level.
export const QR_CAPACITY: Record<QrLevel, number> = { L: 2953, M: 2331, Q: 1663, H: 1273 };

export function escapeWifi(value: string) {
  return value.replace(/([\\;,:"])/g, "\\$1");
}

export function escapeMecard(value: string) {
  return value.replace(/([\\;,:])/g, "\\$1");
}

function utf8Length(value: string) {
  return new TextEncoder().encode(value).length;
}

export function isHttpUrl(value: string) {
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.hostname.length > 0;
  } catch { return false; }
}

export function buildQrPayload(input: QrInput): QrPayloadResult {
  const maxBytes = QR_CAPACITY[input.level];
  const result = (payload: string, issue: QrIssue | null): QrPayloadResult => {
    if (!issue && utf8Length(payload) > maxBytes) return { payload: "", issue: "tooLong", maxBytes };
    return { payload: issue ? "" : payload, issue, maxBytes };
  };
  if (input.kind === "wifi") {
    if (!input.ssid) return result("", null);
    if (utf8Length(input.ssid) > 32) return result("", "wifiSsid");
    if (input.security === "WPA" && (input.password.length < 8 || input.password.length > 63)) return result("", "wifiPassword");
    if (input.security === "WEP" && input.password.length === 0) return result("", "wifiPassword");
    const password = input.security === "nopass" ? "" : escapeWifi(input.password);
    return result(`WIFI:T:${input.security};S:${escapeWifi(input.ssid)};P:${password};;`, null);
  }
  if (input.kind === "contact") {
    const name = input.name.trim();
    if (!name) return result("", null);
    const phone = input.phone.trim();
    const email = input.email.trim();
    if (phone && !/^[+\d][\d\s().-]{2,}$/.test(phone)) return result("", "contactPhone");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return result("", "contactEmail");
    const parts = [`N:${escapeMecard(name)}`];
    if (phone) parts.push(`TEL:${escapeMecard(phone)}`);
    if (email) parts.push(`EMAIL:${escapeMecard(email)}`);
    return result(`MECARD:${parts.join(";")};;`, null);
  }
  const value = input.text.trim();
  if (!value) return result("", null);
  if (input.kind === "url" && !isHttpUrl(value)) return result("", "url");
  return result(value, null);
}

function luminance(hex: string) {
  const channels = [1, 3, 5].map((index) => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function contrastRatio(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

export type ContrastWarning = "low" | "inverted" | null;

export function contrastWarning(foreground: string, background: string): ContrastWarning {
  if (contrastRatio(foreground, background) < 3) return "low";
  return luminance(foreground) > luminance(background) ? "inverted" : null;
}
