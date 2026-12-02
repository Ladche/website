import { describe, expect, it } from "vitest";
import QRCode from "qrcode";
import { buildQrPayload, contrastRatio, contrastWarning, escapeMecard, escapeWifi, type QrInput } from "./qr";

const base: QrInput = { kind: "url", text: "", ssid: "", password: "", security: "WPA", name: "", phone: "", email: "", level: "M" };

describe("browser QR implementation", () => {
  it("generates local PNG and SVG outputs without contacting a service", async () => {
    const [png, svg] = await Promise.all([
      QRCode.toDataURL("https://example.test/", { errorCorrectionLevel: "H" }),
      QRCode.toString("https://example.test/", { type: "svg", errorCorrectionLevel: "H" }),
    ]);
    expect(png).toMatch(/^data:image\/png;base64,/);
    expect(svg).toContain("<svg");
    expect(svg).toContain("path");
  });

  it("rejects payloads that cannot be encoded", async () => {
    await expect(QRCode.toString("x".repeat(5000), { type: "svg" })).rejects.toThrow();
  });

  it("applies colors, size and error correction to the output", async () => {
    const options = { type: "svg" as const, width: 200, color: { dark: "#112233", light: "#fffff0" } };
    const svg = await QRCode.toString("hello", { ...options, errorCorrectionLevel: "L" });
    const high = await QRCode.toString("hello", { ...options, errorCorrectionLevel: "H" });
    expect(svg).toContain("#112233");
    expect(svg).toContain("#fffff0");
    expect(svg).toContain('width="200"');
    expect(high).not.toBe(svg);
  });
});

describe("QR payload building", () => {
  it("validates URLs and keeps empty input silent", () => {
    expect(buildQrPayload(base)).toMatchObject({ payload: "", issue: null });
    expect(buildQrPayload({ ...base, text: "example.com" }).issue).toBe("url");
    expect(buildQrPayload({ ...base, text: "javascript:alert(1)" }).issue).toBe("url");
    expect(buildQrPayload({ ...base, text: " https://example.com/a?b=1 " })).toMatchObject({ payload: "https://example.com/a?b=1", issue: null });
  });

  it("clears the issue as soon as the input becomes valid", () => {
    expect(buildQrPayload({ ...base, text: "https://" }).issue).toBe("url");
    expect(buildQrPayload({ ...base, text: "https://x.test" }).issue).toBeNull();
  });

  it("escapes Wi-Fi and MECARD special characters", () => {
    expect(escapeWifi('a;b,c:d"e\\')).toBe('a\\;b\\,c\\:d\\"e\\\\');
    expect(escapeMecard('a;b,c:d"')).toBe('a\\;b\\,c\\:d"');
    expect(buildQrPayload({ ...base, kind: "wifi", ssid: "Home;Net", password: "pass;word1" }).payload).toBe("WIFI:T:WPA;S:Home\\;Net;P:pass\\;word1;;");
    expect(buildQrPayload({ ...base, kind: "wifi", ssid: "Open", security: "nopass", password: "ignored" }).payload).toBe("WIFI:T:nopass;S:Open;P:;;");
    expect(buildQrPayload({ ...base, kind: "contact", name: "Doe;Jane", email: "j@x.test" }).payload).toBe("MECARD:N:Doe\\;Jane;EMAIL:j@x.test;;");
  });

  it("validates Wi-Fi and contact fields", () => {
    expect(buildQrPayload({ ...base, kind: "wifi", ssid: "Home", password: "short" }).issue).toBe("wifiPassword");
    expect(buildQrPayload({ ...base, kind: "wifi", ssid: "x".repeat(33), security: "nopass" }).issue).toBe("wifiSsid");
    expect(buildQrPayload({ ...base, kind: "contact", name: "A", email: "nope" }).issue).toBe("contactEmail");
    expect(buildQrPayload({ ...base, kind: "contact", name: "A", phone: "abc" }).issue).toBe("contactPhone");
  });

  it("reports oversize content per error-correction level", () => {
    const text = "x".repeat(1500);
    expect(buildQrPayload({ ...base, kind: "text", text, level: "M" }).issue).toBeNull();
    expect(buildQrPayload({ ...base, kind: "text", text, level: "H" }).issue).toBe("tooLong");
  });
});

describe("QR contrast", () => {
  it("computes ratios and warnings", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrastWarning("#17131d", "#ffffff")).toBeNull();
    expect(contrastWarning("#777777", "#888888")).toBe("low");
    expect(contrastWarning("#ffffff", "#000000")).toBe("inverted");
  });
});
