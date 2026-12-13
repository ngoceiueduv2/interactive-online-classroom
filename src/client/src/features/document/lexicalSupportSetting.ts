import { useSyncExternalStore } from "react";

export type LexicalSupportLevel = 0 | 1 | 2 | 3 | 4;

const STORAGE_KEY = "ilw.reading.lexicalLevel";
const listeners = new Set<() => void>();
let serverDefaultLevel: LexicalSupportLevel = 2;

function clampLevel(value: unknown): LexicalSupportLevel | null {
  const num = typeof value === "number" ? value : Number(value);
  if (num === 0 || num === 1 || num === 2 || num === 3 || num === 4) {
    return num;
  }
  return null;
}

export function readStoredLexicalLevel(): LexicalSupportLevel | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return null;
    return clampLevel(raw);
  } catch {
    return null;
  }
}

export function getServerDefaultLexicalLevel(): LexicalSupportLevel {
  return serverDefaultLevel;
}

export function setServerDefaultLexicalLevel(level: number | undefined) {
  const next = clampLevel(level);
  if (next === null || next === serverDefaultLevel) return;
  serverDefaultLevel = next;
  notify();
}

export function setStoredLexicalLevel(level: LexicalSupportLevel | null) {
  try {
    if (level === null) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, String(level));
  } catch {
    // Ignore storage quota / private-mode restrictions.
  }
  notify();
}

function getEffectiveSnapshot(): LexicalSupportLevel {
  return readStoredLexicalLevel() ?? serverDefaultLevel;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function notify() {
  listeners.forEach((listener) => listener());
}

export function useLexicalSupportLevel() {
  const level = useSyncExternalStore(subscribe, getEffectiveSnapshot);
  const defaultLevel = useSyncExternalStore(
    subscribe,
    getServerDefaultLexicalLevel,
  );
  const storedLevel = useSyncExternalStore(subscribe, readStoredLexicalLevel);
  return {
    level,
    defaultLevel,
    storedLevel,
    setLevel: (next: LexicalSupportLevel) => setStoredLexicalLevel(next),
  };
}
