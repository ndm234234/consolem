import { loadServer } from "../place/server";
import { learnCatalog } from "./catalog";
import { learning } from "./mode";

// Первый импорт main.tsx: учебный режим отделяет хранилище браузера раньше, чем его прочитает остальной код.
// Черновики и настройки человека показ не видит и не меняет, в показ идут только тема и ширина панели.

export type Refusal = "storage" | "server" | "nolearn";
const KEEP = ["kit-theme", "cfg.asideW"];
/** ?demoFail=storage|server — проверка отказа */
const fail = new URLSearchParams(location.search).get("demoFail");

function isolate(): boolean {
  try {
    if (fail === "storage") return false;
    const memory = new Map<string, string>();
    for (const key of KEEP) {
      const value = localStorage.getItem(key);
      if (value !== null) memory.set(key, value);
    }
    const copy: Storage = {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => void memory.set(key, value),
      removeItem: (key) => void memory.delete(key),
      clear: () => {
        memory.clear();
      },
      key: (i) => [...memory.keys()][i] ?? null,
      get length() {
        return memory.size;
      },
    };
    Object.defineProperty(window, "localStorage", { value: copy, configurable: true });
    return window.localStorage === copy;
  } catch {
    return false;
  }
}
const isolated = !learning || isolate();

/** Можно ли показывать. Сервер показа грузит loadServer (place/server.ts). */
export async function prepareLearning(): Promise<Refusal | null> {
  if (!learning) return null;
  if (!learnCatalog.available) return "nolearn";
  if (!isolated) return "storage";
  if (fail === "server") return "server";
  return (await loadServer()) ? null : "server";
}
