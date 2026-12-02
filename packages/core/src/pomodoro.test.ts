import { describe, expect, it } from "vitest";
import { measureRunning, nextPhase, parseWholeNumber, phaseDurationMs, remainingMilliseconds, restoreTimer, type TimerSnapshot } from "./pomodoro";

const snapshot: TimerSnapshot = {
  phase: "focus", status: "running", durationMs: 25 * 60_000, startedAt: 1_000,
  elapsedBeforeStartMs: 0, completedCycles: 0, task: "Study", savedAt: 1_000,
};

describe("timestamp timer", () => {
  it("uses elapsed wall time rather than counting ticks", () => {
    expect(remainingMilliseconds(snapshot, 61_000)).toBe(24 * 60_000);
  });

  it("does not silently mark a timer that expired while away as completed", () => {
    const restored = restoreTimer({ ...snapshot, durationMs: 10_000 }, 20_000);
    expect(restored.expiredUnconfirmed).toBe(true);
    expect(restored.snapshot.status).toBe("paused");
    expect(restored.snapshot.completedCycles).toBe(0);
  });

  it("pauses on a substantial clock change", () => {
    const restored = restoreTimer(snapshot, snapshot.savedAt + 25 * 60 * 60_000);
    expect(restored.clockChanged).toBe(true);
    expect(restored.snapshot.status).toBe("paused");
  });
});

describe("pomodoro helpers", () => {
  const durations = { focusMinutes: 25, shortMinutes: 5, longMinutes: 15, cycleCount: 4 };

  it("parses only whole numbers in range", () => {
    expect(parseWholeNumber(" 25 ", 1, 120)).toBe(25);
    for (const bad of ["", "0", "121", "1.5", "-3", "1e2", "abc"]) expect(parseWholeNumber(bad, 1, 120)).toBeNull();
  });

  it("chooses durations and the next phase", () => {
    expect(phaseDurationMs("longBreak", durations)).toBe(15 * 60_000);
    expect(nextPhase("focus", 1, 4)).toBe("shortBreak");
    expect(nextPhase("focus", 4, 4)).toBe("longBreak");
    expect(nextPhase("shortBreak", 1, 4)).toBe("focus");
  });

  it("counts suspended time using wall clock", () => {
    const result = measureRunning(snapshot, 1_000 + 10 * 60_000, 1_000);
    expect(result.remainingMs).toBe(15 * 60_000);
    expect(result.clockWentBackwards).toBe(false);
  });

  it("detects a clock moved backwards", () => {
    expect(measureRunning(snapshot, 1_000 + 60_000, 5 * 60_000).clockWentBackwards).toBe(true);
    expect(measureRunning(snapshot, -5_000, 0).clockWentBackwards).toBe(true);
  });
});
