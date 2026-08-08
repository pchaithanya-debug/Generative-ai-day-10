import { useEffect, useState } from "react";

/**
 * Returns a value that only updates after `delay` ms of inactivity.
 * Useful for search inputs and other debounced async triggers.
 */
export function useDebounce<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
