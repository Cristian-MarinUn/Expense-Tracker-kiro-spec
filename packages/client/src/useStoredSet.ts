// Conjunto de textos guardado en localStorage (preferencia solo de este navegador). Si el
// almacenamiento no está disponible o está corrupto, funciona en memoria sin fallar.

import { useCallback, useState } from 'react';

function read(key: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []);
  } catch {
    return new Set();
  }
}

function write(key: string, value: Set<string>): void {
  try {
    window.localStorage.setItem(key, JSON.stringify([...value]));
  } catch {
    // Sin almacenamiento (modo privado, cuota): la preferencia dura solo mientras la página está abierta.
  }
}

export function useStoredSet(key: string): { has: (value: string) => boolean; toggle: (value: string) => void } {
  const [set, setSet] = useState(() => read(key));
  const toggle = useCallback(
    (value: string) => {
      setSet((previous) => {
        const next = new Set(previous);
        if (!next.delete(value)) next.add(value);
        write(key, next);
        return next;
      });
    },
    [key],
  );
  return { has: (value) => set.has(value), toggle };
}
