import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const viewports = [{ width: 1280, height: 800, mobile: false }, { width: 320, height: 640, mobile: true }, { width: 375, height: 667, mobile: true }, { width: 390, height: 844, mobile: true }];

/**
 * Inputs filled before React hydrates are silently ignored. Next.js appends
 * <next-route-announcer> from an effect of the hydration commit and the tool sits in
 * no Suspense boundary, so once it exists the tool's handlers are attached.
 */
async function gotoHydrated(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("next-route-announcer")).toBeAttached();
}

/** The route announcer has its own role="alert" outside <main>; only the tool's alerts are wanted. */
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const qrImage = (page: Page, name = "Generated QR code") => page.getByRole("img", { name, exact: true });

async function download(page: Page, name: string) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name, exact: true }).click()]);
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations
    .filter((violation) => ["critical", "serious"].includes(violation.impact ?? ""))
    .map(({ id, impact, description, nodes }) => ({ id, impact, description, elements: nodes.map(({ target }) => target) }));
}

function trackProblems(page: Page) {
  const problems: string[] = [];
  page.on("console", (message) => { if (["error", "warning"].includes(message.type())) problems.push(`${message.type()}: ${message.text()}`); });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  return problems;
}

test("QR: invalid URL shows an error that clears once the input is valid, input is preserved", async ({ page }) => {
  await gotoHydrated(page, "en/tools/qr/");
  const url = page.getByLabel("URL", { exact: true });
  const png = page.getByRole("button", { name: "Download PNG", exact: true });
  await expect(png).toBeDisabled();
  await expect(page.getByText("Enter content to create a QR code.", { exact: true })).toBeVisible();
  await url.fill("example.com");
  await expect(alert(page)).toHaveText("Enter a complete URL beginning with http:// or https://.");
  await expect(url).toHaveValue("example.com");
  await expect(url).toHaveAttribute("aria-invalid", "true");
  await expect(png).toBeDisabled();
  await url.fill("https://example.com/");
  await expect(alert(page)).toHaveCount(0);
  await expect(url).not.toHaveAttribute("aria-invalid");
  await expect(qrImage(page)).toBeVisible();
  await expect(png).toBeEnabled();
  await page.getByLabel("Content type").selectOption("text");
  await expect(page.getByLabel("Text", { exact: true })).toHaveValue("https://example.com/");
  await expect(qrImage(page)).toBeVisible();
  await page.getByLabel("Content type").selectOption("url");
  await expect(url).toHaveValue("https://example.com/");
});

test("QR: correction, colour and size change the generated output; SVG and PNG downloads contain it", async ({ page }) => {
  await gotoHydrated(page, "en/tools/qr/");
  await page.getByLabel("URL", { exact: true }).fill("https://example.com/");
  const image = qrImage(page);
  await expect(image).toHaveAttribute("src", /^data:image\/png;base64,/);
  const initial = await image.getAttribute("src");
  const firstSvg = await download(page, "Download SVG");
  expect(firstSvg.name).toBe("qr-code.svg");
  expect(firstSvg.bytes.toString("utf8")).toContain('width="320" height="320"');
  expect(firstSvg.bytes.toString("utf8")).toContain('stroke="#17131d"');

  await page.getByLabel("Error correction").selectOption("H");
  await expect(image).not.toHaveAttribute("src", initial ?? "");
  const afterLevel = await image.getAttribute("src");
  await page.getByLabel("Foreground").fill("#0000ff");
  await expect(image).not.toHaveAttribute("src", afterLevel ?? "");
  const afterColour = await image.getAttribute("src");
  await page.getByLabel("Size").fill("1024");
  await expect(page.getByText("Size: 1024 px", { exact: true })).toBeVisible();
  await expect(image).toHaveAttribute("width", "1024");
  // The SVG state is set together with the image source, so a new source means a new SVG too.
  await expect(image).not.toHaveAttribute("src", afterColour ?? "");

  const svg = await download(page, "Download SVG");
  expect(svg.name).toBe("qr-code.svg");
  const markup = svg.bytes.toString("utf8");
  expect(markup).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  expect(markup).toContain('width="1024" height="1024"');
  expect(markup).toContain('stroke="#0000ff"');
  expect(markup).toContain('fill="#ffffff"');
  expect(markup).not.toBe(firstSvg.bytes.toString("utf8"));

  const png = await download(page, "Download PNG");
  expect(png.name).toBe("qr-code.png");
  expect([...png.bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
});

test("QR: Wi-Fi and contact types validate, keep input and warn about poor contrast", async ({ page }) => {
  await gotoHydrated(page, "en/tools/qr/");
  const image = qrImage(page);
  await page.getByLabel("Content type").selectOption("wifi");
  await page.getByLabel("SSID", { exact: true }).fill("Home");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("short");
  await expect(alert(page)).toHaveText("WPA passwords need 8–63 characters; WEP needs a password.");
  await expect(password).toHaveValue("short");
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(image).toHaveCount(0);
  await password.fill("longenough1");
  await expect(alert(page)).toHaveCount(0);
  await expect(image).toBeVisible();
  await page.getByLabel("Security").selectOption("nopass");
  await expect(password).toHaveCount(0);
  await expect(image).toBeVisible();

  await page.getByLabel("Content type").selectOption("contact");
  await expect(image).toHaveCount(0);
  await page.getByLabel("Name", { exact: true }).fill("Jane");
  await expect(image).toBeVisible();
  const email = page.getByLabel("Email", { exact: true });
  await email.fill("nope");
  await expect(alert(page)).toHaveText("Enter a valid email address.");
  await expect(email).toHaveValue("nope");
  await expect(image).toHaveCount(0);
  await email.fill("jane@example.com");
  await expect(alert(page)).toHaveCount(0);
  await expect(image).toBeVisible();

  await page.getByLabel("Foreground").fill("#777777");
  await page.getByLabel("Background").fill("#888888");
  await expect(page.getByText("Foreground and background have low contrast; many scanners will fail to read this code.", { exact: true })).toBeVisible();
  await page.getByLabel("Foreground").fill("#ffffff");
  await page.getByLabel("Background").fill("#000000");
  await expect(page.getByText("A light code on a dark background is not read by some scanners. Prefer dark on light.", { exact: true })).toBeVisible();
  await expect(page.getByText(/low contrast/)).toHaveCount(0);
});

test("QR: Copy content puts the exact payload on the clipboard", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await gotoHydrated(page, "en/tools/qr/");
  await page.getByLabel("Content type").selectOption("text");
  await page.getByLabel("Text", { exact: true }).fill("hello QR");
  await page.getByRole("button", { name: "Copy content", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Copied to the clipboard.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("hello QR");
});

test("QR: without clipboard access copying reports the manual fallback and Copy image is not offered", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, "clipboard", { configurable: true, get: () => undefined }); });
  await gotoHydrated(page, "en/tools/qr/");
  const url = page.getByLabel("URL", { exact: true });
  await url.fill("https://example.com/");
  await expect(qrImage(page)).toBeVisible();
  await page.getByRole("button", { name: "Copy content", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Clipboard access is unavailable. Select and copy the text manually.");
  await expect(page.getByRole("button", { name: "Copy image", exact: true })).toHaveCount(0);
  await expect(url).toHaveValue("https://example.com/");
});

test("QR: Share is not offered when Web Share is unavailable", async ({ page }) => {
  // Desktop Chrome exposes navigator.share on some platforms, so remove it explicitly.
  await page.addInitScript(() => {
    delete (Navigator.prototype as { share?: unknown }).share;
    delete (Navigator.prototype as { canShare?: unknown }).canShare;
  });
  await gotoHydrated(page, "en/tools/qr/");
  await page.getByLabel("URL", { exact: true }).fill("https://example.com/");
  await expect(qrImage(page)).toBeVisible();
  // Copy image is enabled by the same feature-detection effect, proving that it already ran.
  await expect(page.getByRole("button", { name: "Copy image", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Share", exact: true })).toHaveCount(0);
});

test("QR: Share sends the generated PNG through Web Share when files are supported", async ({ page }) => {
  await page.addInitScript(() => {
    const calls: { title?: string; text?: string; files: { name: string; type: string; size: number }[] }[] = [];
    Object.assign(window, { __shareCalls: calls });
    Object.defineProperty(Navigator.prototype, "canShare", { configurable: true, writable: true, value: (data?: ShareData) => (data?.files?.length ?? 0) > 0 });
    Object.defineProperty(Navigator.prototype, "share", {
      configurable: true,
      writable: true,
      value: async (data: ShareData) => { calls.push({ title: data.title, text: data.text, files: (data.files ?? []).map(({ name, type, size }) => ({ name, type, size })) }); },
    });
  });
  await gotoHydrated(page, "en/tools/qr/");
  const share = page.getByRole("button", { name: "Share", exact: true });
  await expect(share).toBeDisabled();
  await page.getByLabel("URL", { exact: true }).fill("https://example.com/");
  await expect(share).toBeEnabled();
  await share.click();
  await expect(page.getByRole("status")).toHaveText("Shared.");
  const calls = await page.evaluate(() => (window as unknown as { __shareCalls: { title?: string; text?: string; files: { name: string; type: string; size: number }[] }[] }).__shareCalls);
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ title: "QR code generator", files: [{ name: "qr-code.png", type: "image/png" }] });
  expect(calls[0].files[0].size).toBeGreaterThan(0);
});

test("QR: Czech labels, validation, no console problems and no serious accessibility violations", async ({ page }) => {
  const problems = trackProblems(page);
  await gotoHydrated(page, "cs/tools/qr/");
  await expect(page.getByLabel("Typ obsahu")).toBeVisible();
  const url = page.getByLabel("URL", { exact: true });
  await url.fill("x");
  await expect(alert(page)).toHaveText("Zadejte úplnou adresu začínající http:// nebo https://.");
  await expect(page.getByText("Zadejte obsah pro vytvoření QR kódu.", { exact: true })).toBeVisible();
  expect(await seriousViolations(page)).toEqual([]);
  await url.fill("https://example.com/");
  await expect(qrImage(page, "Vygenerovaný QR kód")).toBeVisible();
  await expect(page.getByRole("button", { name: "Stáhnout PNG", exact: true })).toBeEnabled();
  expect(await seriousViolations(page)).toEqual([]);
  expect(problems).toEqual([]);
});

for (const viewport of viewports) {
  test.describe(`layout ${viewport.width}px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.mobile, isMobile: viewport.mobile });
    test("QR has no horizontal overflow and touch-sized controls", async ({ page }) => {
      await gotoHydrated(page, "en/tools/qr/");
      await page.getByLabel("URL", { exact: true }).fill("https://example.com/");
      await page.getByLabel("Size").fill("1024");
      const image = qrImage(page);
      await expect(image).toHaveAttribute("width", "1024");
      await expect(image).toBeVisible();
      await noHorizontalOverflow(page);
      // The preview scrolls internally, so also check that the code itself is not cropped.
      expect(await page.locator(".qr-preview").evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
      const box = await image.boundingBox();
      expect(box!.width).toBeLessThanOrEqual(viewport.width);
      for (const name of ["Download PNG", "Download SVG", "Copy content"]) {
        const button = await page.getByRole("button", { name, exact: true }).boundingBox();
        expect(button!.height).toBeGreaterThanOrEqual(44);
      }
    });
  });
}
