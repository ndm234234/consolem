import { defineConfig, devices } from "@playwright/test";
import { stopFullRun } from "./e2e/full-run.ts";
import type { Options } from "./e2e/stand.ts";

// Сессия Claude не запускает весь набор случайно
stopFullRun(process.argv);

// Сборку делает pnpm e2e перед запуском. Старая консоль (old/) заморожена: её проект есть только с OLD=1, для сравнения.
const ci = !!process.env["CI"];
const view = { viewport: { width: 1440, height: 900 }, locale: "ru-RU" };
// Firefox и WebKit — дорожка браузеров, не основной цикл (docs/tests-reorg.md, раздел 7): без --project их нет.
// Их берут pnpm e2e:browsers, browsers.yml, safari.yml (--project) или BROWSERS=1.
// Воркеры читают конфиг без аргументов командной строки: решение передаём им через окружение.
if (process.argv.some((a) => a === "--project" || a.startsWith("--project="))) process.env["BROWSERS"] = "1";
const browsers = !!process.env["BROWSERS"];
export default defineConfig<Options>({
  testDir: "e2e",
  // Один полный прогон на компьютере одновременно
  globalSetup: "./e2e/full-run.ts",
  // Скорость — отдельно: pnpm perf
  testIgnore: "perf/**",
  fullyParallel: true,
  // Доля ядер, а не число: 6 на 8 ядрах, 3 на машине GitHub (docs/tests-reorg.md, О10). Несколько сессий — --workers=N
  // или CONSOLEM_WORKERS=N в окружении своей машины: так не надо помнить о флаге
  // Сценарии целей на чужом сервере (CONSOLEM_API) — один воркер: сервер у них общий, две цели не берут один объект
  workers: process.env["CONSOLEM_API"] ? 1 : Number(process.env["CONSOLEM_WORKERS"]) || "75%",
  // Машины GitHub медленнее: ждём дольше, упавшее — ещё раз (в отчёте оно «flaky»)
  timeout: ci ? 90_000 : 30_000,
  expect: { timeout: ci ? 15_000 : 5_000 },
  retries: ci ? 1 : 0,
  forbidOnly: ci,
  // На GitHub упавшее видно аннотациями: журнал без входа не открыть
  reporter: ci ? [["list"], ["github"]] : "list",
  use: { trace: ci ? "on-first-retry" : "retain-on-failure", actionTimeout: ci ? 15_000 : 5_000 },
  projects: [
    ...(process.env["OLD"]
      ? [
          {
            name: "old",
            use: { ...devices["Desktop Chrome"], ...view, ui: "old" as const },
            testIgnore: ["perf/**", "react/**", "goals/**"],
          },
        ]
      : []),
    { name: "new-chromium", use: { ...devices["Desktop Chrome"], ...view, ui: "new" } },
    ...(browsers
      ? [
          { name: "new-firefox", use: { ...devices["Desktop Firefox"], ...view, ui: "new" as const } },
          { name: "new-webkit", use: { ...devices["Desktop Safari"], ...view, ui: "new" as const } },
        ]
      : []),
  ],
});
