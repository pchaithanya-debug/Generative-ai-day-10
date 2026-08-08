import { useEffect, useState } from "react";

/**
 * Persists a value to localStorage, initializing from a stored value
 * (or a provided default). Keeps storage and React state in sync.
 */
export function useLocalStorage<T>(key: string, defaultValue: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw !== null ? (JSON.parse(raw) as T) : defaultValue;
    } catch {
      return defaultValue;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage unavailable (private mode etc.) */
    }
  }, [key, value]);

  return [value, setValue] as const;
}
