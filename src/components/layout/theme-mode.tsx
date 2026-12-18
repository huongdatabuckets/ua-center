"use client";

// Light / dark mode, remembered in localStorage. useSyncExternalStore keeps server render (light) and the
// stored choice consistent without a setState-in-effect.
import { useCallback, useSyncExternalStore } from "react";

export type ThemeMode = "light" | "dark";

const STORAGE_KEY = "ua-center-theme";
const CHANGE_EVENT = "ua-center-theme-change";

function readMode(): ThemeMode {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

export function useThemeMode(): { mode: ThemeMode; toggle: () => void } {
  const mode = useSyncExternalStore(subscribe, readMode, () => "light" as const);
  const toggle = useCallback(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, readMode() === "dark" ? "light" : "dark");
    } catch {
      // Private mode without storage: the switch still works for this page view.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  return { mode, toggle };
}
