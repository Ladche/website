import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const viewports = [{ width: 1280, height: 800, mobile: false }, { width: 320, height: 640, mobile: true }, { width: 375, height: 667, mobile: true }, { width: 390, height: 844, mobile: true }];
// A fixed local morning keeps the "Today" statistics away from midnight.
const T0 = new Date(2025, 2, 3, 9, 0, 0);
const at = (offsetMs: number) => new Date(T0.getTime() + offsetMs);

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Start/Resume stay disabled until the stored timer has been read from IndexedDB after hydration. */
async function waitReady(page: Page, name = "Start") {
  await expect(button(page, name)).toBeEnabled();
}

/** Reads a pomodoroSessions record directly, as evidence that a write finished before reloading. */
function storedRecord(page: Page, id: string) {
  return page.evaluate((key) => new Promise<Record<string, unknown> | null>((resolve, reject) => {
    const request = indexedDB.open("personal-web-guest-data");
    // Never create the database from the test; the app owns its schema.
    request.onupgradeneeded = () => request.transaction?.abort();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction("pomodoroSessions", "readonly").objectStore("pomodoroSessions").get(key);
      get.onsuccess = () => { db.close(); resolve((get.result as Record<string, unknown> | undefined) ?? null); };
      get.onerror = () => { db.close(); reject(get.error); };
    };
  }), id);
}

function storedPrefs(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("pomodoro-prefs") ?? "null") as Record<string, unknown> | null);
}

async function noHorizontalOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations
    .filter((violation) => ["critical", "serious"].includes(violation.impact ?? ""))
    .map(({ id, impact, description, nodes }) => ({ id, impact, description, elements: nodes.map(({ target }) => target) }));
}

test("Pomodoro: starts, pauses, resumes, resets and restores a paused timer after reload", async ({ page }) => {
  await page.clock.install({ time: T0 });
  await page.goto("en/tools/pomodoro/");
  await waitReady(page);
  const timer = page.getByRole("timer");
  await expect(timer).toHaveText("25:00");
  await expect(timer).toHaveAccessibleName("Focus: 25 minutes 0 seconds remaining");

  await page.clock.pauseAt(at(5 * 60_000));
  await button(page, "Start").click();
  await expect(button(page, "Pause")).toBeVisible();
  await page.clock.runFor(5_000);
  await expect(timer).toHaveText("24:55");
  await expect(timer).toHaveAccessibleName("Focus: 24 minutes 55 seconds remaining");
  await button(page, "Pause").click();
  await expect(button(page, "Resume")).toBeEnabled();
  await page.clock.runFor(5_000);
  await expect(timer).toHaveText("24:55");
  await expect.poll(() => storedRecord(page, "active-timer")).toMatchObject({ status: "paused", elapsedBeforeStartMs: 5_000 });

  // Next.js finishes hydration from a timer, so time must flow while the page reloads.
  await page.clock.resume();
  await page.reload();
  await waitReady(page, "Resume");
  await expect(timer).toHaveText("24:55");

  await page.clock.pauseAt(at(6 * 60_000));
  await button(page, "Resume").click();
  await expect(button(page, "Pause")).toBeVisible();
  await page.clock.runFor(60_000);
  await expect(timer).toHaveText("23:55");
  await button(page, "Pause").click();
  await expect(button(page, "Resume")).toBeVisible();
  await expect(timer).toHaveText("23:55");
  await button(page, "Reset").click();
  await expect(timer).toHaveText("25:00");
  await expect(button(page, "Start")).toBeEnabled();
});

test("Pomodoro: a running timer keeps counting from its original start after reload", async ({ page }) => {
  await page.clock.install({ time: T0 });
  await page.goto("en/tools/pomodoro/");
  await waitReady(page);
  await button(page, "Start").click();
  await expect(button(page, "Pause")).toBeVisible();
  await expect.poll(() => storedRecord(page, "active-timer")).toMatchObject({ status: "running" });
  await page.reload();
  await expect(button(page, "Pause")).toBeVisible();
  await page.clock.pauseAt(at(5 * 60_000));
  // About five minutes have passed since Start (plus the few real seconds of loading).
  await expect(page.getByRole("timer")).toHaveText(/^20:0\d$/);
  await expect(button(page, "Record completed session")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("");
});

test("Pomodoro: settings reject invalid values, accept valid ones and persist after reload", async ({ page }) => {
  await page.goto("en/tools/pomodoro/");
  await waitReady(page);
  const timer = page.getByRole("timer");
  const focus = page.getByLabel("Focus (min)", { exact: true });
  const cycles = page.getByLabel("Focus sessions before long break", { exact: true });
  const task = page.getByLabel("Task (optional)", { exact: true });
  const sound = page.getByLabel("Sound on completion", { exact: true });
  const autoStart = page.getByLabel("Start the next phase automatically", { exact: true });

  await focus.fill("");
  await expect(page.getByText("Enter a whole number from 1 to 120.", { exact: true })).toBeVisible();
  await expect(focus).toHaveAttribute("aria-invalid", "true");
  await expect(timer).toHaveText("25:00");
  await focus.fill("0");
  await expect(focus).toHaveAttribute("aria-invalid", "true");
  await expect(timer).toHaveText("25:00");
  await focus.fill("30");
  await expect(focus).toHaveAttribute("aria-invalid", "false");
  await expect(page.getByText("Enter a whole number from 1 to 120.", { exact: true })).toHaveCount(0);
  await expect(timer).toHaveText("30:00");
  await cycles.fill("13");
  await expect(page.getByText("Enter a whole number from 1 to 12.", { exact: true })).toBeVisible();
  await cycles.fill("3");
  await expect(page.getByText("Enter a whole number from 1 to 12.", { exact: true })).toHaveCount(0);

  await task.fill("Read");
  await task.blur();
  await sound.check();
  await autoStart.check();
  await expect.poll(() => storedRecord(page, "settings")).toMatchObject({ focusMinutes: 30, shortMinutes: 5, longMinutes: 15, cycleCount: 3 });
  await expect.poll(() => storedRecord(page, "active-timer")).toMatchObject({ status: "idle", task: "Read", durationMs: 30 * 60_000 });
  await expect.poll(() => storedPrefs(page)).toEqual({ sound: true, autoStart: true, notify: false });

  await page.reload();
  await waitReady(page);
  await expect(focus).toHaveValue("30");
  await expect(cycles).toHaveValue("3");
  await expect(timer).toHaveText("30:00");
  await expect(task).toHaveValue("Read");
  await expect(sound).toBeChecked();
  await expect(autoStart).toBeChecked();
});

test("Pomodoro: a finished focus session is recorded in history and the short break follows", async ({ page }) => {
  await page.clock.install({ time: T0 });
  await page.goto("en/tools/pomodoro/");
  await waitReady(page);
  const timer = page.getByRole("timer");
  const history = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Focus history", exact: true }) });
  await page.getByLabel("Focus (min)", { exact: true }).fill("1");
  await expect(timer).toHaveText("01:00");
  await page.getByLabel("Task (optional)", { exact: true }).fill("Essay");
  await expect(history).toContainText("No completed focus sessions yet.");
  await button(page, "Start").click();
  await expect(button(page, "Pause")).toBeVisible();

  await page.clock.fastForward(61_000);
  await expect(page.getByRole("status")).toHaveText("Session completed and recorded.");
  await expect(page.getByText("Short break", { exact: true })).toBeVisible();
  await expect(timer).toHaveText("05:00");
  await expect(timer).toHaveAccessibleName("Short break: 5 minutes 0 seconds remaining");
  await expect(page.getByText("Completed cycles: 1", { exact: true })).toBeVisible();
  // Auto-start is off by default, so the break waits for the user.
  await expect(button(page, "Start")).toBeEnabled();
  await expect(history).toContainText("Essay");
  await expect(history).not.toContainText("No completed focus sessions yet.");
  await expect(page.getByText("Today: 1", { exact: true })).toBeVisible();

  await expect.poll(() => storedRecord(page, "active-timer")).toMatchObject({ phase: "shortBreak", status: "idle", completedCycles: 1 });
  await page.reload();
  await waitReady(page);
  await expect(page.getByText("Short break", { exact: true })).toBeVisible();
  await expect(timer).toHaveText("05:00");
  await expect(page.getByText("Completed cycles: 1", { exact: true })).toBeVisible();
  await expect(history).toContainText("Essay");
});

test("Pomodoro: notifications are reported as unsupported when the API is missing", async ({ page }) => {
  await page.addInitScript(() => { delete (window as { Notification?: unknown }).Notification; });
  await page.goto("en/tools/pomodoro/");
  await waitReady(page);
  const toggle = page.getByLabel("Notify when a phase ends", { exact: true });
  await expect(page.getByText("Notifications: not supported by this browser.", { exact: true })).toBeVisible();
  await expect(toggle).toBeDisabled();
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText(/Mobile browsers may suspend background tabs/)).toBeVisible();
});

test("Pomodoro: a denied notification request is reported and the toggle stays off", async ({ page }) => {
  // Simulates a user who answers the browser prompt with "Block".
  await page.addInitScript(() => {
    let permission: NotificationPermission = "default";
    Object.defineProperty(window, "Notification", {
      configurable: true,
      writable: true,
      value: class {
        static requests = 0;
        static get permission() { return permission; }
        static async requestPermission() { this.requests++; permission = "denied"; return permission; }
      },
    });
  });
  await page.goto("en/tools/pomodoro/");
  await waitReady(page);
  const toggle = page.getByLabel("Notify when a phase ends", { exact: true });
  await expect(page.getByText("Notifications: permission not requested yet.", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (Notification as typeof Notification & { requests: number }).requests)).toBe(0);
  await expect(toggle).toBeEnabled();
  // click(), not check(): the controlled checkbox correctly stays unchecked.
  await toggle.click();
  await expect(page.getByRole("status")).toHaveText("Notifications are blocked. Allow them in your browser's site settings.");
  await expect(page.getByText("Notifications: blocked in browser settings.", { exact: true })).toBeVisible();
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeDisabled();
  expect(await page.evaluate(() => (Notification as typeof Notification & { requests: number }).requests)).toBe(1);

  // Returning from the browser's site settings must refresh the permission without another prompt.
  await page.evaluate(() => {
    Object.defineProperty(Notification, "permission", { configurable: true, get: () => "granted" });
    window.dispatchEvent(new Event("focus"));
  });
  await expect(page.getByText("Notifications: permission granted.", { exact: true })).toBeVisible();
  await expect(toggle).toBeEnabled();
  await toggle.check();
  await expect(toggle).toBeChecked();
  await expect.poll(() => storedPrefs(page)).toMatchObject({ notify: true });
  await page.evaluate(() => {
    Object.defineProperty(Notification, "permission", { configurable: true, get: () => "denied" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByText("Notifications: blocked in browser settings.", { exact: true })).toBeVisible();
  await expect(toggle).toBeDisabled();
  await expect(toggle).not.toBeChecked();
  expect(await page.evaluate(() => (Notification as typeof Notification & { requests: number }).requests)).toBe(1);
});

// A separate fixture pool selects full Chromium only for the real permission test.
// Headless shell has no PlatformNotificationService and reports denied even after a grant.
const notificationTest = test.extend({ channel: "chromium" });

notificationTest("Pomodoro: notifications can be enabled once the browser grants permission", async ({ page, context, baseURL, browser, channel }, testInfo) => {
  const origin = new URL(baseURL!).origin;
  await context.grantPermissions(["notifications"], { origin });
  await page.goto("en/tools/pomodoro/");
  await waitReady(page);
  const permissionState = await page.evaluate(async () => ({
    origin: location.origin,
    secureContext: isSecureContext,
    notification: "Notification" in window ? Notification.permission : "unsupported",
    permissionsAPI: (await navigator.permissions.query({ name: "notifications" })).state,
  }));
  await testInfo.attach("notification-permission.json", {
    body: JSON.stringify({ ...permissionState, expectedOrigin: origin, channel, browserVersion: browser.version() }, null, 2),
    contentType: "application/json",
  });
  expect(permissionState.origin).toBe(origin);
  expect(permissionState.secureContext).toBe(true);
  expect(permissionState.permissionsAPI).toBe("granted");
  expect(permissionState.notification, "Real Notification API requires full Chromium, not headless shell; see notification-permission.json").toBe("granted");
  const toggle = page.getByLabel("Notify when a phase ends", { exact: true });
  await expect(page.getByText("Notifications: permission granted.", { exact: true })).toBeVisible();
  await toggle.click();
  await expect(page.getByRole("status")).toHaveText("Notifications enabled.");
  await expect(toggle).toBeChecked();
  await expect.poll(() => storedPrefs(page)).toMatchObject({ notify: true });
});

test("Pomodoro: Czech labels, no console problems and no serious accessibility violations", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (message) => { if (["error", "warning"].includes(message.type())) problems.push(`${message.type()}: ${message.text()}`); });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  await page.goto("cs/tools/pomodoro/");
  await waitReady(page, "Spustit");
  await expect(page.getByRole("timer")).toHaveAccessibleName("Soustředění: zbývá 25 min 0 s");
  await expect(page.getByLabel("Soustředění (min)", { exact: true })).toHaveValue("25");
  await expect(page.getByLabel("Krátká pauza (min)", { exact: true })).toHaveValue("5");
  await expect(button(page, "Resetovat")).toBeEnabled();
  expect(await seriousViolations(page)).toEqual([]);
  expect(problems).toEqual([]);
});

for (const viewport of viewports) {
  test.describe(`layout ${viewport.width}px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, hasTouch: viewport.mobile, isMobile: viewport.mobile });
    test("Pomodoro has no horizontal overflow, a readable timer and touch-sized controls", async ({ page }) => {
      await page.goto("en/tools/pomodoro/");
      await waitReady(page);
      await noHorizontalOverflow(page);
      const timer = page.getByRole("timer");
      const timerBox = await timer.boundingBox();
      expect(timerBox!.x).toBeGreaterThanOrEqual(0);
      expect(timerBox!.x + timerBox!.width).toBeLessThanOrEqual(viewport.width);
      expect(await timer.evaluate((element) => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(48);
      for (const name of ["Start", "Reset"]) expect((await button(page, name).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const start = button(page, "Start");
      if (viewport.mobile) await start.tap();
      else await start.click();
      await expect(button(page, "Pause")).toBeVisible();
      expect((await button(page, "Pause").boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await noHorizontalOverflow(page);
    });
  });
}
