/** Имя скрипта в пути программы: файл .bat или .sh прямо в папке UserScripts. Другой путь — пусто. */
export const scriptOfPath = (path: unknown): string =>
  typeof path === "string" ? (/(?:^|[\\/])UserScripts[\\/]([^\\/]+)\.(?:bat|sh)$/i.exec(path.trim())?.[1] ?? "") : "";
