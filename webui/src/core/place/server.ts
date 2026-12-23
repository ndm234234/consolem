import { createStore } from "zustand/vanilla";

// Встроенный сервер: файлы demo/ сборки (tools/vite-api-files.ts). Страница грузит их, только когда он нужен:
// учебный режим «Обучения» или demo: true в config.json (place.ts, embedded). Сам по себе сервер не включается.

const loading = createStore<{ done: Promise<boolean> | null }>(() => ({ done: null }));

/** Загрузить файлы один раз: все сразу, выполняет их браузер по порядку. false — не загрузились. */
export function loadServer(): Promise<boolean> {
  const { done } = loading.getState();
  if (done) return done;
  const next = (async () => {
    try {
      await Promise.all(__DEMO_FILES__.map(loadScript));
    } catch {
      return false;
    }
    return !!window.ConsolemServer;
  })();
  loading.setState({ done: next });
  return next;
}

function loadScript(src: string): Promise<void> {
  return new Promise((ok, no) => {
    const script = document.createElement("script");
    script.src = src;
    // Порядок выполнения — порядок вставки, а не загрузки
    script.async = false;
    script.onload = () => {
      ok();
    };
    script.onerror = () => {
      no(new Error(src));
    };
    document.head.append(script);
  });
}
