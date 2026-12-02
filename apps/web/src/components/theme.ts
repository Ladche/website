import { useSyncExternalStore } from "react";

export type Mode = "dark" | "light";
export type Profile = "lavender" | "forest" | "amber";

const CHANGE_EVENT = "site-theme-change";
const modes: readonly Mode[] = ["dark", "light"];
export const profiles: readonly Profile[] = ["lavender", "forest", "amber"];

export function nextProfile(current: Profile): Profile {
  const index = profiles.indexOf(current);
  return profiles[(index + 1) % profiles.length];
}

function subscribe(callback: () => void) {
  window.addEventListener(CHANGE_EVENT, callback);
  const onStorage = () => { syncThemeFromStorage(); callback(); };
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener("storage", onStorage);
  };
}

function readStored<T extends string>(key: string, allowed: readonly T[]): T | null {
  try {
    const value = localStorage.getItem(key);
    return allowed.find((item) => item === value) ?? null;
  } catch {
    return null;
  }
}

// The inline script in the layouts applies stored values before hydration; the dataset is the live source of truth.
function readMode(): Mode {
  const value = document.documentElement.dataset.mode;
  return modes.find((item) => item === value) ?? readStored("site-mode", modes) ?? "dark";
}
function readProfile(): Profile {
  const value = document.documentElement.dataset.profile;
  return profiles.find((item) => item === value) ?? readStored("site-profile", profiles) ?? "lavender";
}

export function useMode(): [Mode, (value: Mode) => void] {
  const mode = useSyncExternalStore(subscribe, readMode, () => "dark" as Mode);
  return [mode, (value) => {
    document.documentElement.dataset.mode = value;
    try { localStorage.setItem("site-mode", value); } catch { /* storage unavailable: preference lasts for this page only */ }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }];
}

export function useProfile(): [Profile, (value: Profile) => void] {
  const profile = useSyncExternalStore(subscribe, readProfile, () => "lavender" as Profile);
  return [profile, (value) => {
    document.documentElement.dataset.profile = value;
    try { localStorage.setItem("site-profile", value); } catch { /* storage unavailable: preference lasts for this page only */ }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }];
}

// Storage events from other tabs do not change this tab's dataset, so re-apply stored values.
export function syncThemeFromStorage() {
  const mode = readStored("site-mode", modes);
  const profile = readStored("site-profile", profiles);
  if (mode) document.documentElement.dataset.mode = mode;
  if (profile) document.documentElement.dataset.profile = profile;
}
