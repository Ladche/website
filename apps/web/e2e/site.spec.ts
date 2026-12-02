import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Buffer } from "node:buffer";
import { getVisiblePageSlugs, siteFeatures } from "../src/config/visibility.mjs";

const basePath = (process.env.BASE_PATH ?? "").replace(/\/+$/, "");
const routes = getVisiblePageSlugs();

function localizedPath(locale: "en" | "cs", route = "") {
  return `${locale}/${route ? `${route}/` : ""}`;
}

function pathPattern(path: string) {
  return new RegExp(`${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
}

/** Collects console errors, uncaught exceptions and any React hydration message. */
function trackProblems(page: Page) {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" || /hydrat/i.test(message.text())) problems.push(`${message.type()}: ${message.text()}`);
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  return problems;
}

async function expectNoSeriousAccessibilityViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const violations = results.violations.filter((violation) =>
    ["critical", "serious"].includes(violation.impact ?? ""),
  );
  expect(
    violations.map(({ id, impact, description, nodes }) => ({
      id,
      impact,
      description,
      elements: nodes.map(({ target }) => target),
    })),
  ).toEqual([]);
}

test.describe("Czech browser with an old Czech preference", () => {
  test.use({ locale: "cs-CZ" });

  test("root still shows English automatically, with no language chooser", async ({ page }) => {
    const problems = trackProblems(page);
    await page.addInitScript(() => { try { localStorage.setItem("site-locale", "cs"); } catch { /* ignore */ } });
    await page.goto("./");
    await expect(page).toHaveURL(pathPattern(`${basePath}/`));
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1, name: "Ladislav Vávra" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Home", exact: true }).first()).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
    await expect(page.getByText(/choose (your )?language|vyberte jazyk/i)).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const toggle = page.getByRole("group", { name: "Language" });
    await expect(toggle.getByRole("link", { name: "EN" })).toHaveAttribute("aria-current", "true");
    await expect(toggle.getByRole("link", { name: "CZ" })).not.toHaveAttribute("aria-current");
    await expect(toggle.getByRole("link", { name: "CZ" })).toHaveAttribute("href", `${basePath}/cs/`);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(problems).toEqual([]);
    await expectNoSeriousAccessibilityViolations(page);
  });
});

test("explicit /cs/ shows Czech and an old English preference never overrides it", async ({ page }) => {
  const problems = trackProblems(page);
  await page.addInitScript(() => { try { localStorage.setItem("site-locale", "en"); } catch { /* ignore */ } });
  await page.goto(localizedPath("cs"));
  await expect(page.locator("html")).toHaveAttribute("lang", "cs");
  await expect(page.getByRole("group", { name: "Jazyk" }).getByRole("link", { name: "CZ" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ladislav Vávra");
  await expect(page.getByRole("link", { name: "Domů", exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "cs");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ladislav Vávra");
  expect(problems).toEqual([]);
});

for (const route of routes) {
  test(`EN ⇄ CZ toggle keeps /${route || ""} and survives a refresh`, async ({ page }) => {
    const problems = trackProblems(page);
    await page.goto(localizedPath("en", route));
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
    const toggle = page.getByRole("group", { name: "Language" });
    await expect(toggle.getByRole("link", { name: "EN" })).toHaveAttribute("aria-current", "true");

    await toggle.getByRole("link", { name: "CZ" }).click();
    await expect(page).toHaveURL(pathPattern(`${basePath}/${localizedPath("cs", route)}`));
    await expect(page.locator("html")).toHaveAttribute("lang", "cs");
    await expect(page.getByRole("navigation", { name: "Hlavní navigace" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByText("Browser-only utility")).toHaveCount(0);
    const czToggle = page.getByRole("group", { name: "Jazyk" });
    await expect(czToggle.getByRole("link", { name: "CZ" })).toHaveAttribute("aria-current", "true");
    await expect(czToggle.getByRole("link", { name: "EN" })).not.toHaveAttribute("aria-current");

    await page.reload();
    await expect(page).toHaveURL(pathPattern(`${basePath}/${localizedPath("cs", route)}`));
    await expect(page.locator("html")).toHaveAttribute("lang", "cs");
    await expect(page.getByRole("navigation", { name: "Hlavní navigace" })).toBeVisible();

    await page.getByRole("group", { name: "Jazyk" }).getByRole("link", { name: "EN" }).click();
    await expect(page).toHaveURL(pathPattern(`${basePath}/${localizedPath("en", route)}`));
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    expect(problems).toEqual([]);
  });
}

test("root toggle links lead to the localized home pages", async ({ page }) => {
  const problems = trackProblems(page);
  await page.goto("./");
  await page.getByRole("group", { name: "Language" }).getByRole("link", { name: "CZ" }).click();
  await expect(page).toHaveURL(pathPattern(`${basePath}/cs/`));
  await expect(page.locator("html")).toHaveAttribute("lang", "cs");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ladislav Vávra");
  await page.goto("./");
  await page.getByRole("group", { name: "Language" }).getByRole("link", { name: "EN" }).click();
  await expect(page).toHaveURL(pathPattern(`${basePath}/en/`));
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect(problems).toEqual([]);
});

test("skip link moves keyboard focus to the main content", async ({ page }) => {
  await page.goto(localizedPath("en"));
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
});

test("desktop main navigation marks the current page and moves focus to new content", async ({ page }) => {
  const problems = trackProblems(page);
  await page.goto(localizedPath("en"));
  await expect(page.getByRole("button", { name: "Menu" })).toBeHidden();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "About" }).click();
  await expect(page).toHaveURL(pathPattern(`${basePath}/en/about/`));
  await expect(nav.getByRole("link", { name: "About" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("#main")).toBeFocused();
  await nav.getByRole("link", { name: "Tools" }).click();
  await expect(page).toHaveURL(pathPattern(`${basePath}/en/tools/`));
  await page.goBack();
  await expect(page).toHaveURL(pathPattern(`${basePath}/en/about/`));
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  expect(problems).toEqual([]);
});

test("theme and color profile are independent and survive language switching", async ({ page }) => {
  await page.goto(localizedPath("en"));
  const scene = page.locator(".woodland-scene");
  const modeButton = scene.locator(".mode-toggle");
  const profileButton = scene.locator(".profile-scene-toggle");
  await expect(scene).toBeVisible();
  await expect(modeButton).toHaveAttribute("aria-label", /Appearance: Dark/);
  await expect(profileButton).toHaveAttribute("aria-label", /Color profile: Lavender/);
  await expect(scene.locator(".scene-lavender")).toHaveCSS("opacity", "1");
  await expect(scene.locator(".scene-forest")).toHaveCSS("opacity", "0.24");
  await expect(scene.locator(".scene-amber")).toHaveCSS("opacity", "0.24");

  // Clicking cycles profiles: lavender -> forest -> amber
  await profileButton.click();
  await expect(page.locator("html")).toHaveAttribute("data-profile", "forest");
  await expect(profileButton).toHaveAttribute("aria-label", /Color profile: Forest/);
  await expect(scene.locator(".scene-forest")).toHaveCSS("opacity", "1");
  await expect(scene.locator(".scene-lavender")).toHaveCSS("opacity", "0.24");

  await profileButton.click();
  await expect(page.locator("html")).toHaveAttribute("data-profile", "amber");
  await expect(profileButton).toHaveAttribute("aria-label", /Color profile: Amber/);
  await expect(scene.locator(".scene-amber")).toHaveCSS("opacity", "1");
  await expect(scene.locator(".scene-forest")).toHaveCSS("opacity", "0.24");
  await expect(modeButton).toHaveAttribute("data-mode", "dark");

  await modeButton.click();
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  await expect(page.locator("html")).toHaveAttribute("data-profile", "amber");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
  await expect(page.locator("html")).toHaveCSS("--accent", "#81500e");
  await expect(page.getByRole("link", { name: "Open tools" })).toHaveCSS("color", "rgb(40, 36, 53)");

  await page.getByRole("group", { name: "Language" }).getByRole("link", { name: "CZ" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "cs");
  await expect(profileButton).toHaveAttribute("aria-label", /Barevný profil: Jantar/);
  await expect(modeButton).toHaveAttribute("aria-label", /Vzhled: Světlý/);
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  await expect(page.locator("html")).toHaveAttribute("data-profile", "amber");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
  await expect(page.locator("html")).toHaveCSS("--accent", "#81500e");
  await expect(page.getByRole("link", { name: "Otevřít nástroje" })).toHaveCSS("color", "rgb(40, 36, 53)");

  await page.reload();
  await expect(modeButton).toHaveAttribute("aria-label", /Vzhled: Světlý/);
  await expect(profileButton).toHaveAttribute("aria-label", /Barevný profil: Jantar/);
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  await expect(page.locator("html")).toHaveAttribute("data-profile", "amber");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");

  await page.getByRole("group", { name: "Jazyk" }).getByRole("link", { name: "EN" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(modeButton).toHaveAttribute("aria-label", /Appearance: Light/);
  await expect(profileButton).toHaveAttribute("aria-label", /Color profile: Amber/);
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  await expect(page.locator("html")).toHaveAttribute("data-profile", "amber");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
  await expect(page.locator("html")).toHaveCSS("--accent", "#81500e");
  await expect(page.getByRole("link", { name: "Open tools" })).toHaveCSS("color", "rgb(40, 36, 53)");
});

test("theme mode and color profile persist across reloads and the root page", async ({ page }) => {
  await page.goto(localizedPath("en"));
  await page.locator(".mode-toggle").click();
  await page.locator(".profile-scene-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  await expect(page.locator("html")).toHaveAttribute("data-profile", "forest");
  await page.reload();
  await expect(page.locator(".mode-toggle")).toHaveAttribute("data-mode", "light");
  await expect(page.locator(".profile-scene-toggle")).toHaveAttribute("data-profile", "forest");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  await expect(page.locator("html")).toHaveAttribute("data-profile", "forest");
  await page.goto("./");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  await expect(page.locator("html")).toHaveAttribute("data-profile", "forest");
  await expect(page.locator(".mode-toggle")).toHaveAttribute("data-mode", "light");
});

test("unknown URLs get the styled bilingual 404 page with working home links", async ({ page }) => {
  const response = await page.goto(`${localizedPath("en")}this-page-does-not-exist/`);
  expect(response?.status()).toBe(404);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Page not found");
  await page.getByRole("link", { name: "Český úvod" }).click();
  await expect(page).toHaveURL(pathPattern(`${basePath}/cs/`));
  await expect(page.locator("html")).toHaveAttribute("lang", "cs");
});

test("web app manifest is served with the expected type, scope, start URL and icons", async ({ page, request }) => {
  await page.goto("./");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBe(`${basePath}/manifest.webmanifest`);
  const response = await request.get(href!);
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("application/manifest+json");
  const manifest = await response.json();
  const appRoot = new URL(`${basePath}/`, response.url()).href;
  expect(manifest.display).toBe("standalone");
  expect(new URL(manifest.start_url, response.url()).href).toBe(appRoot);
  expect(new URL(manifest.scope, response.url()).href).toBe(appRoot);
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  for (const icon of manifest.icons) {
    const iconResponse = await request.get(new URL(icon.src, response.url()).href);
    expect(iconResponse.ok(), icon.src).toBe(true);
    expect(iconResponse.headers()["content-type"]).toBe("image/png");
  }
});

test.describe("mobile layout", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test("navigation menu opens, closes and the language toggle stays reachable", async ({ page }) => {
    const problems = trackProblems(page);
    await page.goto(localizedPath("en"));
    const menu = page.getByRole("button", { name: "Menu" });
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await expect(nav).toBeHidden();
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toHaveAttribute("aria-controls", "site-nav");
    await menu.tap();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await expect(nav).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(nav).toBeHidden();
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await menu.tap();
    await menu.tap();
    await expect(nav).toBeHidden();
    await menu.tap();
    await nav.getByRole("link", { name: "About" }).tap();
    await expect(page).toHaveURL(pathPattern(`${basePath}/en/about/`));
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
    const toggle = page.getByRole("group", { name: "Language" });
    await expect(toggle).toBeInViewport();
    await toggle.getByRole("link", { name: "CZ" }).tap();
    await expect(page).toHaveURL(pathPattern(`${basePath}/cs/about/`));
    await expect(page.locator("html")).toHaveAttribute("lang", "cs");
    await expect(page.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
    expect(problems).toEqual([]);
  });

  test("theme controls work by touch and persist", async ({ page }) => {
    await page.goto(localizedPath("cs", "tools"));
    await page.locator(".mode-toggle").tap();
    await page.locator(".profile-scene-toggle").tap();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
    await expect(page.locator("html")).toHaveAttribute("data-profile", "forest");
    await expect(page.locator(".mode-toggle")).toHaveAttribute("aria-label", /Vzhled: Světlý/);
    await expect(page.locator(".profile-scene-toggle")).toHaveAttribute("aria-label", /Barevný profil: Les/);
  });

  for (const locale of ["en", "cs"] as const) {
    test(`${locale} open mobile menu has no serious WCAG A/AA violations`, async ({ page }) => {
      await page.goto(localizedPath(locale));
      await page.getByRole("button", { name: "Menu" }).tap();
      await expect(page.locator("#site-nav")).toBeVisible();
      await expectNoSeriousAccessibilityViolations(page);
    });
  }

  const layoutCases = [
    ...routes.map((route) => ({ width: 320, locale: "en" as const, route })),
    ...routes.map((route) => ({ width: 320, locale: "cs" as const, route })),
    ...[375, 390, 768].flatMap((width) => routes.map((route) => ({ width, locale: "en" as const, route }))),
  ];
  for (const { width, locale, route } of layoutCases) {
    test(`${width}px ${locale}/${route || "home"} has no horizontal overflow and 44px controls`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(localizedPath(locale, route));
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow in px`).toBeLessThanOrEqual(0);
      if (route === "privacy") {
        const outside = await page.locator("#main .stack > *, #main input[type=file]").evaluateAll((elements) =>
          elements.map((element) => {
            const box = element.getBoundingClientRect();
            return { tag: element.tagName, left: box.left, right: box.right };
          }).filter((box) => box.left < 0 || box.right > document.documentElement.clientWidth),
        );
        expect(outside, "Privacy backup controls must fit the viewport without clipping").toEqual([]);
      }
      const small = await page.evaluate(() => {
        const visible = (el: HTMLElement) => el.offsetParent !== null && el.getClientRects().length > 0;
        const describe = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return { text: (el.textContent || el.getAttribute("aria-label") || el.id).trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) }; };
        const header = [...document.querySelectorAll<HTMLElement>("header a, header button, header select")]
          .filter(visible).map(describe).filter((r) => r.h < 43.5 || r.w < 43.5);
        const controls = [...document.querySelectorAll<HTMLElement>('#main button, #main select, #main .button, #main input:not([type="checkbox"]):not([type="radio"]):not([type="color"]):not([type="hidden"])')]
          .filter(visible).map(describe).filter((r) => r.h < 43.5);
        return [...header, ...controls];
      });
      expect(small).toEqual([]);
    });
  }
});

for (const locale of ["en", "cs"] as const) {
  for (const route of routes) {
    test(`${locale}/${route || "home"} has a single page heading and no serious WCAG A/AA violations`, async ({ page }) => {
      await page.goto(localizedPath(locale, route));
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectNoSeriousAccessibilityViolations(page);
    });
  }
}

test("Privacy page uses inline confirmations for backup import and local data deletion without browser prompts", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss().catch(() => undefined);
  });

  await page.goto(localizedPath("en", "tools/loyalty"));
  await page.getByLabel("Business name").fill("Backup Market");
  await page.getByLabel(/Code number/).fill("BM-42");
  await page.getByRole("button", { name: "Save card" }).click();
  await expect(page.getByRole("heading", { name: "Backup Market" })).toBeVisible();

  await page.goto(localizedPath("en", "privacy"));
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export all local data" }).click();
  const download = await downloadPromise;
  const { readFile } = await import("node:fs/promises");
  const exported = JSON.parse((await readFile(await download.path())).toString("utf8")) as { version: number; stores: Record<string, unknown[]> };
  expect(exported.version).toBe(2);
  expect(exported.stores.loyaltyCards).toHaveLength(1);
  expect(exported.stores.scratchpadNotes).toEqual([]);

  await page.getByRole("button", { name: "Delete all local data" }).click();
  const clearGroup = page.getByRole("group", { name: "Confirm data deletion" });
  await expect(clearGroup).toBeVisible();
  await clearGroup.getByRole("button", { name: "Yes, delete all" }).click();
  await expect(page.getByRole("status")).toHaveText("Local data deleted.");
  await expect(page.getByRole("status")).toBeFocused();

  await page.getByLabel(/Import a JSON backup/).setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(exported)),
  });
  const importGroup = page.getByRole("group", { name: "Import confirmation" });
  await expect(importGroup).toContainText("Loyalty cards: 1 incoming, 0 conflicts");
  await expect(importGroup).toContainText("Scratchpad notes: 0 incoming, 0 conflicts");
  await importGroup.getByRole("button", { name: "Merge (keep existing)" }).click();
  await expect(page.getByRole("status")).toContainText("Backup imported (merged).");

  await page.goto(localizedPath("en", "tools/loyalty"));
  await expect(page.getByRole("heading", { name: "Backup Market" })).toBeVisible();
  expect(dialogs).toEqual([]);
});

test("CV page renders print layout cleanly, offers downloadable PDF, and hides navigation on print", async ({ page, request }) => {
  await page.goto(localizedPath("cs", "cv"));
  await expect(page.getByRole("heading", { level: 1, name: "Životopis (CV)" })).toBeVisible();
  const pdfLink = page.getByRole("link", { name: "Stáhnout PDF" });
  await expect(pdfLink).toBeVisible();
  const href = await pdfLink.getAttribute("href");
  expect(href).toBe(`${basePath}/cv/Ladislav-Vavra-CV-cs.pdf`);
  for (const locale of ["en", "cs"] as const) {
    const res = await request.get(`${basePath}/cv/Ladislav-Vavra-CV-${locale}.pdf`);
    expect(res.ok()).toBe(true);
    expect(res.headers()["content-type"]).toContain("application/pdf");
    const bytes = await res.body();
    expect(bytes.subarray(0, 5).toString("utf8")).toBe("%PDF-");
  }
  await expect(page.getByRole("button", { name: "Vytisknout / Uložit jako PDF" })).toBeVisible();
  await expect(page.getByRole("article", { name: "Náhled životopisu pro tisk" })).toBeVisible();
  await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".topbar")).toBeHidden();
  await expect(page.locator(".site-footer")).toBeHidden();
  await expect(page.locator(".cv-sheet")).toBeVisible();
});

test("Service worker caches static pages so tools work offline", async ({ page, context }) => {
  await page.goto(localizedPath("en"));
  await expect.poll(async () => {
    return page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return false;
      await navigator.serviceWorker.ready;
      return Boolean(navigator.serviceWorker.controller);
    });
  }, { timeout: 15_000 }).toBe(true);

  try {
    await context.setOffline(true);
    await page.goto(localizedPath("en", "tools/loyalty"));
    await expect(page.getByRole("heading", { level: 1, name: "Loyalty card wallet" })).toBeVisible();
    await page.goto(localizedPath("cs", "tools/lists"));
    await expect(page.getByRole("heading", { level: 1, name: "Nákupní seznamy" })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});

test("Contact page and CV show configured email without extra placeholder details", async ({ page }) => {
  await page.goto(localizedPath("cs", "contact"));
  const mailLink = page.getByRole("link", { name: "noreflection@atomicmail.io" });
  await expect(mailLink).toBeVisible();
  await expect(mailLink).toHaveAttribute("href", "mailto:noreflection@atomicmail.io");
  await expect(page.getByText(/Veřejné kontaktní údaje|Veřejný kontakt|Public contact/)).toHaveCount(0);
  await expect(page.getByText("GitHub")).toHaveCount(0);

  await page.goto(localizedPath("cs", "cv"));
  await expect(page.getByRole("link", { name: "noreflection@atomicmail.io" })).toBeVisible();
});

test("Resources route visibility follows siteFeatures.resources", async ({ page }) => {
  await page.goto(localizedPath("cs"));
  const nav = page.getByRole("navigation", { name: "Hlavní navigace" });
  if (siteFeatures.resources) {
    await expect(nav.getByRole("link", { name: "Zdroje" })).toBeVisible();
    await page.goto(localizedPath("cs", "resources"));
    await expect(page.getByRole("heading", { level: 1, name: "Zdroje" })).toBeVisible();
  } else {
    await expect(nav.getByRole("link", { name: "Zdroje" })).toHaveCount(0);
    const response = await page.goto(localizedPath("cs", "resources"));
    expect(response?.status()).toBe(404);
  }
});

test("Tools overview omits internal Hub/guest-data boilerplate", async ({ page }) => {
  await page.goto(localizedPath("cs", "tools"));
  await expect(page.getByRole("heading", { level: 1, name: "Nástroje" })).toBeVisible();
  await expect(page.getByText(/Data hosta|soukromého Hubu/)).toHaveCount(0);
  await expect(page.locator(".site-footer")).not.toContainText(/Bez analytiky|Statický web/);

  await page.goto(localizedPath("cs", "tools/pomodoro"));
  await expect(page.locator(".page-heading .lede")).toHaveCount(0);

  await page.goto(localizedPath("cs", "tools/loyalty"));
  await expect(page.locator(".page-heading .lede")).toHaveCount(0);

  await page.goto(localizedPath("cs", "tools/qr"));
  await expect(page.locator(".page-heading .lede")).toHaveCount(0);

  await page.goto(localizedPath("cs", "tools/scratchpad"));
  await expect(page.locator(".page-heading .lede")).toBeVisible();
});

test("Portfolio pages render real CV, projects, volunteering and PDF links without starter prompts", async ({ page }) => {
  for (const locale of ["en", "cs"] as const) {
    for (const route of ["", "projects", "about", "cv"] as const) {
      await page.goto(localizedPath(locale, route));
      await expect(page.getByText("portfolio.ts")).toHaveCount(0);
      await expect(page.getByText(/\(professional\)|\(v praxi\)/i)).toHaveCount(0);
    }
  }

  await page.goto(localizedPath("en"));
  await expect(page.getByRole("link", { name: "Open on GitHub" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open CASSINI website" })).toBeVisible();

  await page.goto(localizedPath("cs"));
  await expect(page.getByRole("heading", { level: 3, name: /PondAI/ })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: /CASSINI/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Otevřít na GitHubu" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Otevřít web CASSINI" })).toBeVisible();

  await page.goto(localizedPath("cs", "projects"));
  await expect(page.getByRole("heading", { level: 2, name: /zimní údržbu silnic/i })).toBeVisible();
  await page.getByRole("button", { name: "Julia", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: /PondAI/ })).toHaveCount(0);

  await page.goto(localizedPath("cs", "about"));
  await expect(page.getByRole("link", { name: "Stáhnout CV (PDF)" })).toBeVisible();
  await expect(page.getByText(/EU Directors General for Youth Meeting/)).toBeVisible();
  await expect(page.getByText(/ÚLET/)).toBeVisible();
  await expect(page.getByText(/A2–B1 \(bez certifikátu\)/)).toBeVisible();
  await expect(page.getByText(/ADRA/)).toBeVisible();
  await expect(page.getByText(/CORO VALACCO \(bývalý člen\)/)).toBeVisible();

  await page.goto(localizedPath("en", "about"));
  await expect(page.getByText(/CORO VALACCO choir \(former member\)/)).toBeVisible();

  await page.goto(localizedPath("en", "cv"));
  await expect(page.getByText(/EU Directors General for Youth Meeting/)).toBeVisible();
  await expect(page.getByText(/ÚLET/)).toBeVisible();
  await expect(page.getByText(/A2–B1 \(not certified\)/)).toBeVisible();
});
