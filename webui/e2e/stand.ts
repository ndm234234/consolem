import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { test as base, type Page, type TestInfo } from "@playwright/test";

export interface Options {
  /** Какой интерфейс открываем: нынешний index.html или сборку React. */
  ui: "old" | "new";
}
interface Stand {
  url: string;
  /** Всё, что стенд напечатал: CSP-VIOLATION, STAND-ERROR. */
  log(): string;
}

const repo = path.resolve(import.meta.dirname, "../..");

async function freePort(): Promise<number> {
  const server = net.createServer().listen(0, "127.0.0.1");
  await new Promise((ok) => server.once("listening", ok));
  const { port } = server.address() as net.AddressInfo;
  await new Promise((ok) => server.close(ok));
  return port;
}

/** Стенд tools/serve_api.mjs на своём порту; остановить — stop(). */
export async function startStand(args: string[]): Promise<Stand & { stop(): void }> {
  const port = await freePort();
  const node = spawn("node", [path.join(repo, "tools/serve_api.mjs"), String(port), ...args], { cwd: repo });
  let log = "";
  await new Promise<void>((ok, fail) => {
    const read = (data: Buffer) => {
      log += data.toString();
      if (log.includes(`:${port}`)) ok();
    };
    node.stdout.on("data", read);
    node.stderr.on("data", read);
    node.once("exit", (code) => {
      fail(new Error(`Стенд не поднялся, код ${code ?? "?"}: ${log}`));
    });
  });
  return { url: `http://127.0.0.1:${port}`, log: () => log, stop: () => node.kill() };
}

interface TestFixtures extends Options {
  /** Стенд сброшен на набор, страница открыта. */
  openApp: (query?: string, fixture?: string) => Promise<void>;
  /** Стенд сброшен на demo до начала теста (сама собой) */
  fresh: undefined;
}

/** Сбросить стенд на набор. */
async function reset(stand: Stand, fixture: string) {
  const res = await fetch(`${stand.url}/test/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fixture, freezeClock: false }),
  });
  if (!res.ok) throw new Error(`Стенд не сбросился: ${res.status} ${await res.text()}`);
}
export const test = base.extend<TestFixtures, { stand: Stand }>({
  ui: ["new", { option: true }],
  // У каждого параллельного процесса свой стенд
  stand: [
    async ({}, use) => {
      const stand = await startStand(["--page"]);
      await use(stand);
      stand.stop();
    },
    { scope: "worker" },
  ],
  // Стенд воркера общий для его тестов. Тест, который читает стенд до openApp, видел бы след прошлого теста:
  // после сброса id идут заново, и правило прошлого теста совпадало с новым (docs/tests-reorg.md, О23)
  fresh: [
    async ({ stand }, use) => {
      await reset(stand, "demo");
      await use(undefined);
    },
    { auto: true },
  ],
  openApp: async ({ page, stand, ui }, use) => {
    // Политику ставит сборка e2e (vite.config.ts)
    const violations: string[] = [];
    if (ui === "new") {
      page.on("console", (m) => /Content.Security.Policy/i.test(m.text()) && violations.push(m.text()));
    }
    await use(async (query = "", fixture = "demo") => {
      await reset(stand, fixture);
      await page.goto(`${stand.url}/${ui === "old" ? "index.html" : "webui/dist/e2e/index.html"}${query}`);
    });
    if (violations.length) throw new Error(`Нарушена CSP:\n${violations.join("\n")}`);
  },
});
/** Экран ещё не переведён: на новом сценарий обязан падать. Прошёл — Playwright скажет, и строку снимают. */
export function notYet(info: TestInfo) {
  info.fail(info.project.name.startsWith("new"), "экран ещё не переведён на React");
}
export { expect } from "@playwright/test";

/** Отсчёт удаления (src/core/deletion/deletion.ts: 10 с, у пакета больше трёх объектов — 15 с) промотать, а не ждать.
 * Часы страницы ставит page.clock.install() до openApp. Мышь на уведомление не наводить: наведение ставит отсчёт на паузу.
 * Отсчёт на настоящих часах проверяет один сценарий — storage.spec.ts, «удаление хранилища» (docs/tests-reorg.md, О9). */
export async function skipCountdown(page: Page, objects = 1) {
  await page.clock.runFor(objects > 3 ? 15_000 : 10_000);
}
