"use client";

import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { PageHeading } from "../Site";
import { buildQrPayload, contrastWarning, type QrIssue, type QrKind, type QrLevel } from "./qr";
import "./pomodoro-qr.css";

type Locale = "en" | "cs";

const text = {
  en: {
    title: "QR code generator",
    kind: "Content type", plain: "Plain text", contact: "Contact (MECARD)", url: "URL", text: "Text",
    password: "Password", security: "Security", none: "None", name: "Name", phone: "Phone", email: "Email",
    size: "Size", level: "Error correction", fg: "Foreground", bg: "Background",
    preview: "Preview", previewAlt: "Generated QR code", empty: "Enter content to create a QR code.",
    png: "Download PNG", svg: "Download SVG", copy: "Copy content", copyImage: "Copy image", share: "Share",
    copied: "Copied to the clipboard.", copiedImage: "Image copied to the clipboard.", shared: "Shared.",
    copyFailed: "Clipboard access is unavailable. Select and copy the text manually.",
    shareFailed: "Sharing failed. Download the image instead.",
    contrastLow: "Foreground and background have low contrast; many scanners will fail to read this code.",
    contrastInverted: "A light code on a dark background is not read by some scanners. Prefer dark on light.",
    issues: {
      url: "Enter a complete URL beginning with http:// or https://.",
      wifiSsid: "The network name (SSID) can be at most 32 bytes.",
      wifiPassword: "WPA passwords need 8–63 characters; WEP needs a password.",
      contactName: "Enter a name.",
      contactPhone: "Enter a valid phone number, for example +420 123 456 789.",
      contactEmail: "Enter a valid email address.",
      tooLong: (max: number) => `This content is too long for this error-correction level (maximum ${max} bytes). Shorten it or lower the correction level.`,
    },
    generateFailed: "The QR code could not be generated.",
  },
  cs: {
    title: "Generátor QR kódů",
    kind: "Typ obsahu", plain: "Text", contact: "Kontakt (MECARD)", url: "URL", text: "Text",
    password: "Heslo", security: "Zabezpečení", none: "Bez hesla", name: "Jméno", phone: "Telefon", email: "E-mail",
    size: "Velikost", level: "Korekce chyb", fg: "Popředí", bg: "Pozadí",
    preview: "Náhled", previewAlt: "Vygenerovaný QR kód", empty: "Zadejte obsah pro vytvoření QR kódu.",
    png: "Stáhnout PNG", svg: "Stáhnout SVG", copy: "Kopírovat obsah", copyImage: "Kopírovat obrázek", share: "Sdílet",
    copied: "Zkopírováno do schránky.", copiedImage: "Obrázek zkopírován do schránky.", shared: "Sdíleno.",
    copyFailed: "Kopírování není dostupné. Vyberte a zkopírujte text ručně.",
    shareFailed: "Sdílení se nezdařilo. Obrázek si raději stáhněte.",
    contrastLow: "Popředí a pozadí mají nízký kontrast; mnoho čteček tento kód nepřečte.",
    contrastInverted: "Světlý kód na tmavém pozadí některé čtečky nepřečtou. Raději použijte tmavý kód na světlém.",
    issues: {
      url: "Zadejte úplnou adresu začínající http:// nebo https://.",
      wifiSsid: "Název sítě (SSID) může mít nejvýše 32 bajtů.",
      wifiPassword: "Heslo WPA musí mít 8–63 znaků; WEP vyžaduje heslo.",
      contactName: "Zadejte jméno.",
      contactPhone: "Zadejte platné telefonní číslo, například +420 123 456 789.",
      contactEmail: "Zadejte platnou e-mailovou adresu.",
      tooLong: (max: number) => `Obsah je pro tuto úroveň korekce příliš dlouhý (nejvýše ${max} bajtů). Zkraťte jej nebo snižte korekci.`,
    },
    generateFailed: "QR kód se nepodařilo vytvořit.",
  },
};

export function QRTool({ locale }: { locale: Locale }) {
  const t = text[locale];
  const [kind, setKind] = useState<QrKind>("url");
  const [content, setContent] = useState("");
  const [ssid, setSsid] = useState("");
  const [password, setPassword] = useState("");
  const [security, setSecurity] = useState("WPA");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [size, setSize] = useState(320);
  const [foreground, setForeground] = useState("#17131d");
  const [background, setBackground] = useState("#ffffff");
  const [level, setLevel] = useState<QrLevel>("M");
  const [dataUrl, setDataUrl] = useState("");
  const [svg, setSvg] = useState("");
  const [generationFailed, setGenerationFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [canCopyImage, setCanCopyImage] = useState(false);

  const built = useMemo(() => buildQrPayload({ kind, text: content, ssid, password, security, name, phone, email, level }), [kind, content, ssid, password, security, name, phone, email, level]);
  const { payload, issue } = built;
  const issueText = issue ? (issue === "tooLong" ? t.issues.tooLong(built.maxBytes) : t.issues[issue as Exclude<QrIssue, "tooLong">]) : "";
  const warning = contrastWarning(foreground, background);

  useEffect(() => {
    setCanShare(typeof navigator.share === "function");
    setCanCopyImage(typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function");
  }, []);

  useEffect(() => { setNotice(""); }, [payload, size, level, foreground, background, locale]);

  useEffect(() => {
    let active = true;
    if (!payload) { setDataUrl(""); setSvg(""); setGenerationFailed(false); return; }
    const options = { width: size, margin: 2, errorCorrectionLevel: level, color: { dark: foreground, light: background } };
    void Promise.all([QRCode.toDataURL(payload, options), QRCode.toString(payload, { ...options, type: "svg" })]).then(([image, vector]) => {
      if (active) { setDataUrl(image); setSvg(vector); setGenerationFailed(false); }
    }).catch(() => {
      if (active) { setDataUrl(""); setSvg(""); setGenerationFailed(true); }
    });
    return () => { active = false; };
  }, [payload, size, level, foreground, background]);

  function report(message: string, isError: boolean) { setNotice(message); setNoticeIsError(isError); }

  function downloadSvg() {
    downloadUrl(URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), "qr-code.svg", true);
  }
  async function pngBlob() {
    return (await fetch(dataUrl)).blob();
  }
  async function downloadPng() {
    try { downloadUrl(URL.createObjectURL(await pngBlob()), "qr-code.png", true); }
    catch { report(t.generateFailed, true); }
  }
  async function copyPayload() {
    try { await navigator.clipboard.writeText(payload); report(t.copied, false); }
    catch { report(t.copyFailed, true); }
  }
  async function copyImage() {
    try { await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob() })]); report(t.copiedImage, false); }
    catch { report(t.copyFailed, true); }
  }
  async function share() {
    try {
      const file = new File([await pngBlob()], "qr-code.png", { type: "image/png" });
      const data: ShareData = navigator.canShare?.({ files: [file] }) ? { files: [file], title: t.title } : { title: t.title, text: payload };
      await navigator.share(data);
      report(t.shared, false);
    } catch (reason) {
      if (reason instanceof Error && reason.name !== "AbortError") report(t.shareFailed, true);
    }
  }

  const fieldIssue = (key: QrIssue) => issue === key;
  const errorId = (key: string) => `qr-${key}-error`;
  const describe = (key: QrIssue, id: string) => fieldIssue(key) ? { "aria-invalid": true, "aria-describedby": errorId(id) } : {};

  return <section className="tool-qr">
    <PageHeading locale={locale} title={t.title} />
    <div className="card stack">
      <div className="field"><label htmlFor="qr-kind">{t.kind}</label><select id="qr-kind" value={kind} onChange={(event) => setKind(event.target.value as QrKind)}><option value="url">{t.url}</option><option value="text">{t.plain}</option><option value="wifi">Wi-Fi</option><option value="contact">{t.contact}</option></select></div>
      {(kind === "url" || kind === "text") && <div className="field"><label htmlFor="qr-text">{kind === "url" ? t.url : t.text}</label><textarea id="qr-text" value={content} onChange={(event) => setContent(event.target.value)} maxLength={4000} inputMode={kind === "url" ? "url" : "text"} autoCapitalize="off" spellCheck={false} {...describe("url", "text")} /></div>}
      {kind === "wifi" && <div className="form-grid">
        <div className="field"><label htmlFor="ssid">SSID</label><input id="ssid" value={ssid} onChange={(event) => setSsid(event.target.value)} maxLength={128} autoCapitalize="off" {...describe("wifiSsid", "ssid")} /></div>
        <div className="field"><label htmlFor="wifi-security">{t.security}</label><select id="wifi-security" value={security} onChange={(event) => setSecurity(event.target.value)}><option>WPA</option><option>WEP</option><option value="nopass">{t.none}</option></select></div>
        {security !== "nopass" && <div className="field"><label htmlFor="wifi-password">{t.password}</label><input id="wifi-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} maxLength={256} {...describe("wifiPassword", "wifi-password")} /></div>}
      </div>}
      {kind === "contact" && <div className="form-grid">
        <div className="field"><label htmlFor="contact-name">{t.name}</label><input id="contact-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} autoComplete="off" /></div>
        <div className="field"><label htmlFor="contact-phone">{t.phone}</label><input id="contact-phone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={50} autoComplete="off" {...describe("contactPhone", "contact-phone")} /></div>
        <div className="field"><label htmlFor="contact-email">{t.email}</label><input id="contact-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={150} autoComplete="off" {...describe("contactEmail", "contact-email")} /></div>
      </div>}
      {issueText && <p className="error" role="alert" id={errorId(kind === "url" || kind === "text" ? "text" : kind === "wifi" ? (issue === "wifiSsid" ? "ssid" : "wifi-password") : issue === "contactPhone" ? "contact-phone" : "contact-email")}>{issueText}</p>}
      <div className="form-grid">
        <div className="field"><label htmlFor="qr-size">{t.size}: {size} px</label><input id="qr-size" type="range" min={128} max={1024} step={32} value={size} onChange={(event) => setSize(Number(event.target.value))} /></div>
        <div className="field"><label htmlFor="qr-level">{t.level}</label><select id="qr-level" value={level} onChange={(event) => setLevel(event.target.value as QrLevel)}><option value="L">L · 7%</option><option value="M">M · 15%</option><option value="Q">Q · 25%</option><option value="H">H · 30%</option></select></div>
        <div className="field"><label htmlFor="qr-fg">{t.fg}</label><input id="qr-fg" type="color" value={foreground} onChange={(event) => setForeground(event.target.value)} /></div>
        <div className="field"><label htmlFor="qr-bg">{t.bg}</label><input id="qr-bg" type="color" value={background} onChange={(event) => setBackground(event.target.value)} /></div>
      </div>
      {warning && <p className="notice" role="status">{warning === "low" ? t.contrastLow : t.contrastInverted}</p>}
    </div>
    <div className="section stack"><h2>{t.preview}</h2>
      <div className="preview qr-preview">{dataUrl ? <img src={dataUrl} alt={t.previewAlt} width={size} height={size} /> : <p className="muted">{generationFailed ? t.generateFailed : t.empty}</p>}</div>
      <div className="row qr-actions">
        <button type="button" className="primary" disabled={!dataUrl} onClick={() => void downloadPng()}>{t.png}</button>
        <button type="button" className="secondary" disabled={!svg} onClick={downloadSvg}>{t.svg}</button>
        <button type="button" className="secondary" disabled={!payload} onClick={() => void copyPayload()}>{t.copy}</button>
        {canCopyImage && <button type="button" className="secondary" disabled={!dataUrl} onClick={() => void copyImage()}>{t.copyImage}</button>}
        {canShare && <button type="button" className="secondary" disabled={!dataUrl} onClick={() => void share()}>{t.share}</button>}
      </div>
      <p role="status" aria-live="polite" className={noticeIsError ? "error" : "muted"}>{notice}</p>
    </div>
  </section>;
}

function downloadUrl(url: string, name: string, revoke: boolean) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  if (revoke) setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
