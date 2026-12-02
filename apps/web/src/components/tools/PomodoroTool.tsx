"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { listRecords, measureRunning, nextPhase, parseWholeNumber, phaseDurationMs, restoreTimer, type TimerSnapshot } from "@site/core";
import { PageHeading } from "../Site";
import { useRecords } from "./useRecords";
import "./pomodoro-qr.css";

type Locale = "en" | "cs";
type Phase = TimerSnapshot["phase"];
interface Session { id: string; phase: Phase; task: string; durationMs: number; completedAt: number; }
interface PomodoroSettings { id: "settings"; focusMinutes: number; shortMinutes: number; longMinutes: number; cycleCount: number; }
type SettingKey = "focusMinutes" | "shortMinutes" | "longMinutes" | "cycleCount";
type NotificationState = "unsupported" | "default" | "granted" | "denied";
type MessageKey = "" | "completed" | "expiredAway" | "expiredInactive" | "clockChanged" | "clockBackwards" | "notifyEnabled" | "notifyDenied" | "notifyUnsupported" | "notifyDismissed";

const ACTIVE_ID = "active-timer";
const SETTINGS_ID = "settings";
const PREFS_KEY = "pomodoro-prefs";
const minute = 60_000;
const defaults = { focusMinutes: 25, shortMinutes: 5, longMinutes: 15, cycleCount: 4 };
const limits: Record<SettingKey, number> = { focusMinutes: 120, shortMinutes: 120, longMinutes: 120, cycleCount: 12 };

const text = {
  en: {
    title: "Pomodoro timer",
    phases: { focus: "Focus", shortBreak: "Short break", longBreak: "Long break" },
    cycles: "Completed cycles",
    start: "Start", resume: "Resume", pause: "Pause", reset: "Reset", record: "Record completed session",
    settings: "Settings",
    labels: { focusMinutes: "Focus (min)", shortMinutes: "Short break (min)", longMinutes: "Long break (min)", cycleCount: "Focus sessions before long break" },
    invalid: (max: number) => `Enter a whole number from 1 to ${max}.`,
    task: "Task (optional)",
    notify: "Notify when a phase ends",
    sound: "Sound on completion",
    autoStart: "Start the next phase automatically",
    notifyStatus: { unsupported: "Notifications: not supported by this browser.", default: "Notifications: permission not requested yet.", granted: "Notifications: permission granted.", denied: "Notifications: blocked in browser settings." } as Record<NotificationState, string>,
    background: "Notifications and sound require an open tab. Mobile browsers may suspend background tabs.",
    stats: "Statistics", today: "Today", week: "Last 7 days",
    history: "Focus history", untitled: "Untitled task", noHistory: "No completed focus sessions yet.",
    notificationTitle: "Timer complete", notificationBody: "Well done.",
    timerLabel: (phase: string, m: number, s: number) => `${phase}: ${m} minutes ${s} seconds remaining`,
    messages: {
      "": "", completed: "Session completed and recorded.",
      expiredAway: "Time elapsed while this page was inactive. Review it and choose whether to record the session.",
      expiredInactive: "The timer expired while inactive and was not automatically counted.",
      clockChanged: "The system clock changed significantly; the timer was paused.",
      clockBackwards: "The system clock moved backwards; the timer was safely paused.",
      notifyEnabled: "Notifications enabled.", notifyDenied: "Notifications are blocked. Allow them in your browser's site settings.",
      notifyUnsupported: "This browser does not support notifications.", notifyDismissed: "Notification permission was not granted.",
    } as Record<MessageKey, string>,
    locale: "en-GB",
  },
  cs: {
    title: "Pomodoro časovač",
    phases: { focus: "Soustředění", shortBreak: "Krátká pauza", longBreak: "Dlouhá pauza" },
    cycles: "Dokončené cykly",
    start: "Spustit", resume: "Pokračovat", pause: "Pozastavit", reset: "Resetovat", record: "Započítat dokončený běh",
    settings: "Nastavení",
    labels: { focusMinutes: "Soustředění (min)", shortMinutes: "Krátká pauza (min)", longMinutes: "Dlouhá pauza (min)", cycleCount: "Soustředění do dlouhé pauzy" },
    invalid: (max: number) => `Zadejte celé číslo od 1 do ${max}.`,
    task: "Úkol (volitelně)",
    notify: "Upozornit na konec fáze",
    sound: "Zvuk při dokončení",
    autoStart: "Další fázi spustit automaticky",
    notifyStatus: { unsupported: "Oznámení: tento prohlížeč je nepodporuje.", default: "Oznámení: oprávnění zatím nebylo vyžádáno.", granted: "Oznámení: oprávnění uděleno.", denied: "Oznámení: zablokována v nastavení prohlížeče." } as Record<NotificationState, string>,
    background: "Oznámení a zvuk fungují jen při otevřené kartě. Mobilní prohlížeče mohou karty na pozadí uspat.",
    stats: "Statistiky", today: "Dnes", week: "Posledních 7 dní",
    history: "Historie soustředění", untitled: "Bez názvu úkolu", noHistory: "Zatím bez dokončených běhů.",
    notificationTitle: "Časovač dokončen", notificationBody: "Hotovo.",
    timerLabel: (phase: string, m: number, s: number) => `${phase}: zbývá ${m} min ${s} s`,
    messages: {
      "": "", completed: "Běh dokončen a zaznamenán.",
      expiredAway: "Čas vypršel mimo aktivní kartu. Zkontrolujte jej a rozhodněte, zda se má započítat.",
      expiredInactive: "Čas během nečinnosti vypršel, ale běh nebyl automaticky započítán.",
      clockChanged: "Systémový čas se výrazně změnil; časovač byl pozastaven.",
      clockBackwards: "Systémový čas se posunul zpět; časovač byl bezpečně pozastaven.",
      notifyEnabled: "Oznámení povolena.", notifyDenied: "Oznámení jsou zablokována. Povolte je v nastavení webu v prohlížeči.",
      notifyUnsupported: "Tento prohlížeč nepodporuje oznámení.", notifyDismissed: "Oprávnění k oznámením nebylo uděleno.",
    } as Record<MessageKey, string>,
    locale: "cs-CZ",
  },
};

export function PomodoroTool({ locale }: { locale: Locale }) {
  const t = text[locale];
  const { records, error, save, reload } = useRecords<Session | PomodoroSettings | (TimerSnapshot & { id: string })>("pomodoroSessions");
  const sessions = useMemo(() => records.filter((record): record is Session => "completedAt" in record), [records]);
  const [settings, setSettings] = useState(defaults);
  const [drafts, setDrafts] = useState<Record<SettingKey, string>>({ focusMinutes: "25", shortMinutes: "5", longMinutes: "15", cycleCount: "4" });
  const [snapshot, setSnapshotState] = useState<TimerSnapshot>(() => ({ phase: "focus", status: "idle", durationMs: 25 * minute, startedAt: null, elapsedBeforeStartMs: 0, completedCycles: 0, task: "", savedAt: 0 }));
  const [now, setNow] = useState(0);
  const [ready, setReady] = useState(false);
  const [expired, setExpired] = useState(false);
  const [clockWarning, setClockWarning] = useState(false);
  const [notifyPref, setNotifyPref] = useState(false);
  const [permission, setPermission] = useState<NotificationState>("default");
  const [sound, setSound] = useState(false);
  const [autoStart, setAutoStart] = useState(false);
  const [messageKey, setMessageKey] = useState<MessageKey>("");
  const [rawError, setRawError] = useState("");
  const snapshotRef = useRef(snapshot);
  const settingsRef = useRef(settings);
  const prefsRef = useRef({ sound: false, autoStart: false, notify: false });
  const monotonicStartRef = useRef<number | null>(null);
  const finishedRef = useRef(false);
  const saveRef = useRef(save);
  const reloadRef = useRef(reload);
  const tRef = useRef(t);
  saveRef.current = save;
  reloadRef.current = reload;
  tRef.current = t;
  prefsRef.current = { sound, autoStart, notify: notifyPref };

  const remaining = ready ? measureRunning(snapshot, now, monotonicElapsed(monotonicStartRef.current)).remainingMs : snapshot.durationMs;

  function setSnap(next: TimerSnapshot) {
    snapshotRef.current = next;
    setSnapshotState(next);
  }
  async function persist(next: TimerSnapshot) {
    setSnap(next);
    setNow(Date.now());
    if (next.status !== "running") monotonicStartRef.current = null;
    await saveRef.current({ ...next, id: ACTIVE_ID });
  }

  useEffect(() => {
    const syncPermission = () => {
      setPermission("Notification" in window ? Notification.permission : "unsupported");
    };
    syncPermission();
    window.addEventListener("focus", syncPermission);
    document.addEventListener("visibilitychange", syncPermission);
    return () => {
      window.removeEventListener("focus", syncPermission);
      document.removeEventListener("visibilitychange", syncPermission);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    try {
      const raw = window.localStorage.getItem(PREFS_KEY);
      const prefs = raw ? JSON.parse(raw) as Record<string, unknown> : {};
      setSound(prefs.sound === true);
      setAutoStart(prefs.autoStart === true);
      setNotifyPref(prefs.notify === true);
    } catch { /* preferences are optional */ }
    void (async () => {
      try {
        const stored = await listRecords("pomodoroSessions");
        if (!mounted) return;
        let loaded = defaults;
        const storedSettings = stored.find((item) => item.id === SETTINGS_ID);
        if (storedSettings && isSettings(storedSettings)) {
          loaded = { focusMinutes: storedSettings.focusMinutes, shortMinutes: storedSettings.shortMinutes, longMinutes: storedSettings.longMinutes, cycleCount: storedSettings.cycleCount };
          setSettings(loaded);
          setDrafts({ focusMinutes: String(loaded.focusMinutes), shortMinutes: String(loaded.shortMinutes), longMinutes: String(loaded.longMinutes), cycleCount: String(loaded.cycleCount) });
        }
        settingsRef.current = loaded;
        const current = Date.now();
        const active = stored.find((item) => item.id === ACTIVE_ID);
        if (active && isTimerSnapshot(active)) {
          const restored = restoreTimer(active, current);
          if (restored.snapshot.status === "running" && active.startedAt !== null) {
            const elapsed = Math.min(active.durationMs, active.elapsedBeforeStartMs + Math.max(0, current - active.startedAt));
            const resumed = { ...restored.snapshot, elapsedBeforeStartMs: elapsed, startedAt: current, savedAt: current };
            setSnap(resumed);
            monotonicStartRef.current = performance.now();
            void saveRef.current({ ...resumed, id: ACTIVE_ID });
          } else setSnap(restored.snapshot);
          setExpired(restored.expiredUnconfirmed);
          setClockWarning(restored.clockChanged);
          if (restored.expiredUnconfirmed) { finishedRef.current = true; setMessageKey("expiredAway"); }
          if (restored.clockChanged) setMessageKey("clockChanged");
        } else {
          setSnap({ ...snapshotRef.current, durationMs: phaseDurationMs("focus", loaded), savedAt: current });
        }
        setNow(current);
      } catch (reason) {
        setRawError(reason instanceof Error ? reason.message : String(reason));
      } finally { if (mounted) setReady(true); }
    })();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { window.localStorage.setItem(PREFS_KEY, JSON.stringify({ sound, autoStart, notify: notifyPref })); } catch { /* optional */ }
  }, [ready, sound, autoStart, notifyPref]);

  useEffect(() => {
    if (ready) void saveRef.current({ id: SETTINGS_ID, ...settings });
  }, [ready, settings]);

  useEffect(() => {
    if (!ready) return;
    const check = (current: number, visible: boolean) => {
      const snap = snapshotRef.current;
      if (snap.status !== "running" || finishedRef.current) return;
      const measured = measureRunning(snap, current, monotonicElapsed(monotonicStartRef.current));
      if (measured.clockWentBackwards) pauseForClockChange(current, measured.remainingMs);
      else if (measured.remainingMs === 0) {
        if (visible) void completeSession(current, true);
        else pauseAsUnconfirmed(current, true);
      }
    };
    const tick = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      check(current, document.visibilityState === "visible");
    }, 250);
    const persistTimer = window.setInterval(() => {
      if (snapshotRef.current.status === "running") void saveRef.current({ ...snapshotRef.current, id: ACTIVE_ID, savedAt: Date.now() });
    }, 15_000);
    const visibility = () => {
      const current = Date.now();
      setNow(current);
      if (document.visibilityState === "visible") check(current, false);
      else if (snapshotRef.current.status === "running") void saveRef.current({ ...snapshotRef.current, id: ACTIVE_ID, savedAt: current });
    };
    document.addEventListener("visibilitychange", visibility);
    return () => { window.clearInterval(tick); window.clearInterval(persistTimer); document.removeEventListener("visibilitychange", visibility); };
  }, [ready]);

  function notify(task: string) {
    if (!prefsRef.current.notify || !("Notification" in window) || Notification.permission !== "granted") return;
    try { new Notification(tRef.current.notificationTitle, { body: task || tRef.current.notificationBody }); } catch { /* some mobile browsers only allow service-worker notifications */ }
  }

  async function completeSession(completedAt: number, allowAutoStart: boolean) {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const snap = snapshotRef.current;
    const completed = snap.phase === "focus" ? snap.completedCycles + 1 : snap.completedCycles;
    const upcoming = nextPhase(snap.phase, completed, settingsRef.current.cycleCount);
    const session: Session = { id: crypto.randomUUID(), phase: snap.phase, task: snap.task, durationMs: snap.durationMs, completedAt };
    if (!(await saveRef.current(session))) { pauseAsUnconfirmed(completedAt, false); return; }
    const start = allowAutoStart && prefsRef.current.autoStart && document.visibilityState === "visible";
    const next: TimerSnapshot = { ...snap, phase: upcoming, status: start ? "running" : "idle", durationMs: phaseDurationMs(upcoming, settingsRef.current), startedAt: start ? completedAt : null, elapsedBeforeStartMs: 0, completedCycles: completed, savedAt: completedAt };
    setExpired(false);
    finishedRef.current = false;
    monotonicStartRef.current = start ? performance.now() : null;
    await persist(next);
    setMessageKey("completed");
    notify(snap.task);
    if (prefsRef.current.sound) beep();
    await reloadRef.current();
  }

  function pauseAsUnconfirmed(at: number, alert: boolean) {
    finishedRef.current = true;
    const snap = snapshotRef.current;
    monotonicStartRef.current = null;
    setExpired(true);
    const paused = { ...snap, status: "paused" as const, startedAt: null, elapsedBeforeStartMs: snap.durationMs, savedAt: at };
    setSnap(paused);
    void saveRef.current({ ...paused, id: ACTIVE_ID });
    setMessageKey("expiredInactive");
    if (alert) notify(snap.task);
  }

  function pauseForClockChange(at: number, timeLeft: number) {
    const snap = snapshotRef.current;
    const paused = { ...snap, status: "paused" as const, startedAt: null, elapsedBeforeStartMs: Math.min(snap.durationMs, Math.max(0, snap.durationMs - timeLeft)), savedAt: at };
    monotonicStartRef.current = null;
    setSnap(paused);
    setClockWarning(true);
    setMessageKey("clockBackwards");
    void saveRef.current({ ...paused, id: ACTIVE_ID });
  }

  function start() {
    finishedRef.current = false;
    setClockWarning(false);
    setMessageKey("");
    const startAt = Date.now();
    monotonicStartRef.current = performance.now();
    void persist({ ...snapshotRef.current, status: "running", startedAt: startAt, savedAt: startAt });
  }
  function pause() {
    const current = Date.now();
    const snap = snapshotRef.current;
    const measured = measureRunning(snap, current, monotonicElapsed(monotonicStartRef.current));
    if (measured.clockWentBackwards) { pauseForClockChange(current, measured.remainingMs); return; }
    void persist({ ...snap, status: "paused", startedAt: null, elapsedBeforeStartMs: Math.min(snap.durationMs, snap.durationMs - measured.remainingMs), savedAt: current });
  }
  function reset() {
    const snap = snapshotRef.current;
    finishedRef.current = false;
    setExpired(false);
    setClockWarning(false);
    setMessageKey("");
    void persist({ ...snap, status: "idle", durationMs: phaseDurationMs(snap.phase, settingsRef.current), startedAt: null, elapsedBeforeStartMs: 0, savedAt: Date.now() });
  }
  async function recordExpired() {
    if (!expired) return;
    finishedRef.current = false;
    await completeSession(Date.now(), false);
  }

  function changeSetting(key: SettingKey, value: string) {
    setDrafts((current) => ({ ...current, [key]: value }));
    const parsed = parseWholeNumber(value, 1, limits[key]);
    if (parsed === null) return;
    const next = { ...settingsRef.current, [key]: parsed };
    settingsRef.current = next;
    setSettings(next);
    const snap = snapshotRef.current;
    const phaseKey: Record<Phase, SettingKey> = { focus: "focusMinutes", shortBreak: "shortMinutes", longBreak: "longMinutes" };
    if (snap.status === "idle" && phaseKey[snap.phase] === key) void persist({ ...snap, durationMs: parsed * minute, savedAt: Date.now() });
  }
  function changeTask(value: string) {
    setSnap({ ...snapshotRef.current, task: value });
  }

  async function toggleNotifications(checked: boolean) {
    if (!checked) { setNotifyPref(false); return; }
    if (!("Notification" in window)) { setPermission("unsupported"); setMessageKey("notifyUnsupported"); return; }
    let result = Notification.permission as NotificationState;
    if (result === "default") {
      try { result = await Notification.requestPermission() as NotificationState; } catch { result = "denied"; }
    }
    setPermission(result);
    setNotifyPref(result === "granted");
    setMessageKey(result === "granted" ? "notifyEnabled" : result === "denied" ? "notifyDenied" : "notifyDismissed");
  }

  const stats = useMemo(() => {
    const date = new Date();
    const today = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6).getTime();
    const focus = sessions.filter((item) => item.phase === "focus");
    return { today: focus.filter((item) => item.completedAt >= today.getTime()).length, week: focus.filter((item) => item.completedAt >= weekStart).length };
  }, [sessions]);
  const focusHistory = useMemo(() => sessions.filter((item) => item.phase === "focus").sort((a, b) => b.completedAt - a.completedAt).slice(0, 8), [sessions]);
  const phaseName = t.phases[snapshot.phase];
  const minutes = Math.floor(remaining / minute);
  const seconds = Math.floor((remaining % minute) / 1000);
  const timerText = `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  const invalidKeys = (Object.keys(limits) as SettingKey[]).filter((key) => parseWholeNumber(drafts[key], 1, limits[key]) === null);
  const notifyChecked = notifyPref && permission === "granted";

  return <section className="tool-pomodoro">
    <PageHeading locale={locale} title={t.title} />
    <div className="grid"><article className="card"><p className="eyebrow">{phaseName}</p>
      <div className="timer pomodoro-timer" role="timer" aria-live="off" aria-label={t.timerLabel(phaseName, minutes, seconds)}>{timerText}</div>
      <p className="muted pomodoro-cycles">{t.cycles}: {snapshot.completedCycles}</p>
      <div className="row pomodoro-controls">
        {snapshot.status !== "running" && !expired && <button type="button" className="primary" onClick={start} disabled={!ready}>{snapshot.status === "paused" ? t.resume : t.start}</button>}
        {snapshot.status === "running" && <button type="button" className="primary" onClick={pause}>{t.pause}</button>}
        <button type="button" className="secondary" onClick={reset} disabled={!ready}>{t.reset}</button>
        {expired && <button type="button" className="primary" onClick={() => void recordExpired()}>{t.record}</button>}
      </div></article>
      <article className="card stack"><h2>{t.settings}</h2>
        <div className="form-grid">{(Object.keys(limits) as SettingKey[]).map((key) => <div className="field" key={key}>
          <label htmlFor={`pomodoro-${key}`}>{t.labels[key]}</label>
          <input id={`pomodoro-${key}`} type="number" inputMode="numeric" min={1} max={limits[key]} step={1} value={drafts[key]} aria-invalid={invalidKeys.includes(key)} aria-describedby={invalidKeys.includes(key) ? `pomodoro-${key}-error` : undefined} onChange={(event) => changeSetting(key, event.target.value)} />
          {invalidKeys.includes(key) && <small id={`pomodoro-${key}-error`} className="error">{t.invalid(limits[key])}</small>}
        </div>)}</div>
        <div className="field"><label htmlFor="timer-task">{t.task}</label><input id="timer-task" value={snapshot.task} onChange={(event) => changeTask(event.target.value)} maxLength={120} onBlur={() => void persist({ ...snapshotRef.current, savedAt: Date.now() })} /></div>
        <div className="stack pomodoro-options">
          <label className="check-row"><input type="checkbox" checked={notifyChecked} disabled={permission === "unsupported" || permission === "denied"} onChange={(event) => void toggleNotifications(event.target.checked)} />{t.notify}</label>
          <label className="check-row"><input type="checkbox" checked={sound} onChange={(event) => setSound(event.target.checked)} />{t.sound}</label>
          <label className="check-row"><input type="checkbox" checked={autoStart} onChange={(event) => setAutoStart(event.target.checked)} />{t.autoStart}</label>
        </div>
        <p className="muted">{t.notifyStatus[permission]}</p>
        <p className="muted">{t.background}</p>
      </article></div>
    <div className="section grid"><article className="card"><h2>{t.stats}</h2><p>{t.today}: <strong>{stats.today}</strong></p><p>{t.week}: <strong>{stats.week}</strong></p></article>
      <article className="card"><h2>{t.history}</h2>{focusHistory.map((item) => <p key={item.id}>{new Date(item.completedAt).toLocaleString(t.locale)} · {item.task || t.untitled}</p>)}{focusHistory.length === 0 && <p className="muted">{t.noHistory}</p>}</article></div>
    <p role="status" aria-live="polite" className={clockWarning ? "notice" : "muted"}>{error || rawError || t.messages[messageKey]}</p>
  </section>;
}

function monotonicElapsed(start: number | null) {
  return start === null ? null : Math.max(0, performance.now() - start);
}

function isTimerSnapshot(value: Record<string, unknown>): value is Record<string, unknown> & TimerSnapshot & { id: string } {
  return typeof value.durationMs === "number" && ["focus", "shortBreak", "longBreak"].includes(String(value.phase)) && ["idle", "paused", "running"].includes(String(value.status)) && typeof value.savedAt === "number";
}

function isSettings(value: Record<string, unknown>): value is Record<string, unknown> & PomodoroSettings {
  return [value.focusMinutes, value.shortMinutes, value.longMinutes].every((item) => typeof item === "number" && Number.isInteger(item) && item >= 1 && item <= 120) &&
    typeof value.cycleCount === "number" && Number.isInteger(value.cycleCount) && value.cycleCount >= 1 && value.cycleCount <= 12;
}

function beep() {
  if (typeof AudioContext === "undefined") return;
  try {
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.connect(gain); gain.connect(context.destination);
    oscillator.frequency.value = 740; gain.gain.value = 0.07;
    oscillator.start(); oscillator.stop(context.currentTime + 0.18);
    oscillator.addEventListener("ended", () => void context.close(), { once: true });
  } catch { /* audio may be blocked until a user gesture */ }
}
