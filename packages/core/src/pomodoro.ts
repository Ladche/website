export interface TimerSnapshot {
  phase: "focus" | "shortBreak" | "longBreak";
  status: "idle" | "running" | "paused";
  durationMs: number;
  startedAt: number | null;
  elapsedBeforeStartMs: number;
  completedCycles: number;
  task: string;
  savedAt: number;
}

export interface RestoredTimer {
  snapshot: TimerSnapshot;
  clockChanged: boolean;
  expiredUnconfirmed: boolean;
  remainingMs: number;
}

export function remainingMilliseconds(snapshot: TimerSnapshot, now = Date.now()): number {
  const elapsed = snapshot.elapsedBeforeStartMs +
    (snapshot.status === "running" && snapshot.startedAt !== null ? Math.max(0, now - snapshot.startedAt) : 0);
  return Math.max(0, snapshot.durationMs - elapsed);
}

export function restoreTimer(snapshot: TimerSnapshot, now = Date.now()): RestoredTimer {
  const delta = now - snapshot.savedAt;
  const clockChanged = delta < 0 || delta > 24 * 60 * 60 * 1000;
  const remainingMs = remainingMilliseconds(snapshot, now);
  const expiredUnconfirmed = snapshot.status === "running" && !clockChanged && remainingMs === 0;
  if (snapshot.status !== "running" || clockChanged || expiredUnconfirmed) {
    const paused: TimerSnapshot = { ...snapshot, status: snapshot.status === "running" ? "paused" : snapshot.status, startedAt: null };
    if (expiredUnconfirmed) paused.elapsedBeforeStartMs = paused.durationMs;
    return { snapshot: paused, clockChanged, expiredUnconfirmed, remainingMs: remainingMilliseconds(paused, now) };
  }
  return { snapshot, clockChanged: false, expiredUnconfirmed: false, remainingMs };
}

export interface PomodoroDurations { focusMinutes: number; shortMinutes: number; longMinutes: number; cycleCount: number }

export function parseWholeNumber(text: string, min: number, max: number): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,4}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= min && value <= max ? value : null;
}

export function phaseDurationMs(phase: TimerSnapshot["phase"], settings: PomodoroDurations): number {
  const minutes = phase === "focus" ? settings.focusMinutes : phase === "shortBreak" ? settings.shortMinutes : settings.longMinutes;
  return minutes * 60_000;
}

export function nextPhase(phase: TimerSnapshot["phase"], completedCyclesAfter: number, cycleCount: number): TimerSnapshot["phase"] {
  if (phase !== "focus") return "focus";
  return completedCyclesAfter > 0 && completedCyclesAfter % cycleCount === 0 ? "longBreak" : "shortBreak";
}

export interface RunningMeasurement { remainingMs: number; clockWentBackwards: boolean }

/**
 * Wall-clock time is authoritative so that a suspended tab or sleeping device still
 * consumes time; the monotonic reading only detects clocks that were moved backwards.
 */
export function measureRunning(snapshot: TimerSnapshot, wallNow: number, monotonicElapsedMs: number | null): RunningMeasurement {
  if (snapshot.status !== "running" || snapshot.startedAt === null) {
    return { remainingMs: remainingMilliseconds(snapshot, wallNow), clockWentBackwards: false };
  }
  const wallElapsed = wallNow - snapshot.startedAt;
  const mono = monotonicElapsedMs ?? 0;
  const clockWentBackwards = wallElapsed < -1000 || (monotonicElapsedMs !== null && mono - wallElapsed > 60_000);
  const elapsed = Math.max(0, wallElapsed, mono);
  return { remainingMs: Math.max(0, snapshot.durationMs - snapshot.elapsedBeforeStartMs - elapsed), clockWentBackwards };
}
