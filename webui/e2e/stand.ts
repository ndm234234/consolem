import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { expect, test as base, type Locator, type Page, type TestInfo } from "@playwright/test";
import { check, isWrite, record, serverBusy } from "./journal.ts";
import { collect } from "./requests.ts";

export interface Options {
  /** Какой интерфейс открываем: сборку React или старую консоль (old/, только с OLD=1). */
  ui: "old" | "new";
  /**
   * Ход правила. list — открылся схемой, и сценарий сам переключает его на «Список», как человек: сценарии о полях
   * правила написаны под список. asIs — остаётся вид по умолчанию: сценарии о схеме и «Обучение».
   */
  look: "list" | "asIs";
}
interface Stand {
  url: string;
  /** Всё, что стенд напечатал: CSP-VIOLATION, STAND-ERROR. */
  log(): string;
}

const repo = path.resolve(import.meta.dirname, "../..");

/**
 * Стенд tools/serve_api.mjs; остановить — stop(). Порт — любой свободный (0): его даёт система в миг запуска, и занять
 * его раньше стенда некому. Свой порт — первым словом args; он занят — ошибка.
 */
export async function startStand(args: string[]): Promise<Stand & { stop(): void }> {
  const node = spawn("node", [path.join(repo, "tools/serve_api.mjs"), ...args, "0"], { cwd: repo });
  let log = "";
  const url = await new Promise<string>((ok, fail) => {
    const read = (data: string) => {
      log += data;
      // Строка готовности, а не порт в тексте: порт называет и отказ — «EADDRINUSE … 127.0.0.1:порт»
      const ready = /^Стенд: (http\S+)\n/m.exec(log)?.[1];
      if (ready) ok(ready);
    };
    node.stdout.setEncoding("utf8").on("data", read);
    node.stderr.setEncoding("utf8").on("data", read);
    // close, а не exit: к нему прочитан весь вывод, в нём причина
    node.once("close", (code) => {
      fail(new Error(`Стенд не поднялся, код ${code ?? "?"}: ${log}`));
    });
  });
  return { url, log: () => log, stop: () => node.kill() };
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
/**
 * При запуске страница сдвигается дважды: в рельсе появляется выбор домена, над консолью — полоса о целостности.
 * Щелчок по разделу, начатый до сдвига, кончается уже на другой кнопке и пропадает (И-42 в docs/ideas.md, e2e/BROWSERS.md).
 * Ждём не дольше предела: сценарий мог задержать эти ответы или открыть консоль, где ни того, ни другого нет. Предел
 * везде один: с коротким у себя сценарий, который меряет время от начала загрузки, падал бы только на GitHub.
 */
const SHIFTS = ["#domainBtn", ".int-note"];
async function settled(page: Page, shifts = SHIFTS) {
  // Не waitForFunction: в Firefox она нарушает CSP страницы
  await Promise.all(shifts.map((what) => page.locator(what).waitFor({ timeout: 5000 }))).catch(() => undefined);
}
/** Перезагрузка сдвигает страницу так же, как запуск. Ждём только то, что было на ней до перезагрузки. */
function settleReloads(page: Page) {
  const reload = page.reload.bind(page);
  page.reload = async (options) => {
    const seen = await Promise.all(SHIFTS.map((what) => page.locator(what).isVisible()));
    const answer = await reload(options);
    await settled(
      page,
      SHIFTS.filter((_, i) => seen[i]),
    );
    return answer;
  };
}
/** Первая же схема на странице — щелчок по «Список»: вид действует, пока страницу не загрузили снова. */
const OPEN_LIST = `new MutationObserver((_, seen) => {
  const list = document.querySelector('.rch-tools [role="radio"]:first-child');
  if (!list) return;
  seen.disconnect();
  if (list.getAttribute("aria-checked") === "false") list.click();
}).observe(document, { childList: true, subtree: true });`;
export const test = base.extend<TestFixtures, { stand: Stand }>({
  ui: ["new", { option: true }],
  look: ["list", { option: true }],
  // У каждого параллельного процесса свой стенд
  stand: [
    async ({}, use) => {
      const stand = await startStand(["--page"]);
      await use(stand);
      stand.stop();
    },
    { scope: "worker" },
  ],
  // Запросы всех вкладок теста — для отчёта «что не проверил ни один сценарий» (e2e/requests.ts): только с REQUESTS=1
  context: async ({ context, ui }, use, testInfo) => {
    const save = process.env["REQUESTS"] && ui === "new" ? collect(context) : null;
    await use(context);
    await save?.(testInfo);
  },
  // Карта тестов (tools/test-map.mjs, docs/tests-reorg.md, 4.2): при COV=1 в Chromium записать, какие функции сборки
  // выполнил тест. В карту идут только прошедшие тесты
  page: async ({ page, browserName, ui, look, stand }, use, testInfo) => {
    if (ui === "new" && look === "list") await page.context().addInitScript(OPEN_LIST);
    const on = !!process.env["COV"] && browserName === "chromium" && ui === "new";
    if (on) await page.coverage.startJSCoverage({ resetOnNavigation: false });
    // Журнал записей (e2e/journal.ts) — в сценариях e2e/app; упавший тест и notYet на new не сверяем
    const done = /[/\\]e2e[/\\]app[/\\]/.test(testInfo.file) ? record(page, stand.url) : null;
    const started = Date.now();
    await use(page);
    // Тест кончился, а page.route ещё отвечает на запрос страницы: его «Response has been disposed» — не сбой теста
    await page.unrouteAll({ behavior: "ignoreErrors" });
    if (done && testInfo.status === "passed" && testInfo.expectedStatus === "passed") check(testInfo, ui, await done());
    if (!on) return;
    const entries = await page.coverage.stopJSCoverage();
    if (testInfo.status !== "passed") return;
    const scripts = entries
      .filter((e) => e.url.includes("/webui/dist/e2e/assets/"))
      .map((e) => ({
        file: e.url.slice(e.url.indexOf("/assets/") + 1),
        // Тело функции, которая выполнялась; сам модуль (смещение 0) — не в счёт
        fns: e.functions.flatMap(({ ranges: [r] }) =>
          r && r.count > 0 && r.startOffset > 0 ? [[r.startOffset, r.endOffset]] : [],
        ),
      }));
    const dir = path.join(repo, "webui/node_modules/.cache/test-map/cov");
    fs.mkdirSync(dir, { recursive: true });
    const test = `${path.relative(path.join(repo, "webui"), testInfo.file)}:${String(testInfo.line)}`;
    const out = { test, title: testInfo.titlePath.slice(1).join(" › "), ms: Date.now() - started, scripts };
    fs.writeFileSync(path.join(dir, `${testInfo.testId}.json`), JSON.stringify(out));
  },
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
      settleReloads(page);
      page.on("console", (m) => /Content.Security.Policy/i.test(m.text()) && violations.push(m.text()));
    }
    await use(async (query = "", fixture = "demo") => {
      await reset(stand, fixture);
      await page.goto(`${stand.url}/${ui === "old" ? "old/index.html" : "webui/dist/e2e/index.html"}${query}`);
      if (ui === "new" && fixture === "demo") await settled(page);
    });
    if (violations.length) throw new Error(`Нарушена CSP:\n${violations.join("\n")}`);
  },
});
/** Экран ещё не переведён: на новом сценарий обязан падать. Прошёл — Playwright скажет, и строку снимают. */
export function notYet(info: TestInfo) {
  info.fail(info.project.name.startsWith("new"), "экран ещё не переведён на React");
}
export { expect };

/**
 * Нажать «Применить» в окне плана и дождаться, когда сервер всё записал: дальше сценарий читает сервер.
 * Ждём трёх вещей: сервер принял запись; окно закрылось — запросов бывает несколько; операция кончилась — создание и
 * удаление сервер выполняет после ответа. Отказ проверяют без этого помощника. Шаг, который консоль шлёт после операции
 * (DraftStep.late — правило детектора), сюда не входит.
 * Записи не доказывают: уведомление «Применено» — прошлое висит 10 с; кнопка страницы — под открытым окном поиск по роли
 * её не находит.
 */
export async function clickApply(button: Locator) {
  const [answer] = await Promise.all([button.page().waitForResponse((r) => isWrite(r.request())), button.click()]);
  expect(answer.ok(), `ответ на запись: ${String(answer.status())} ${answer.url()}`).toBe(true);
  await expect(button).toHaveCount(0);
  await expect.poll(() => serverBusy(new URL(answer.url()).origin)).toBe(false);
}

/** Отсчёт удаления (src/core/deletion/deletion.ts: 10 с, у пакета больше трёх объектов — 15 с) промотать, а не ждать.
 * Часы страницы ставит page.clock.install() до openApp. Мышь на уведомление не наводить: наведение ставит отсчёт на паузу.
 * Отсчёт на настоящих часах проверяет один сценарий — storage.spec.ts, «удаление хранилища» (docs/tests-reorg.md, О9). */
export async function skipCountdown(page: Page, objects = 1) {
  await page.clock.runFor(objects > 3 ? 15_000 : 10_000);
}

/** Открыть или закрыть ассистента кнопкой шапки. При запуске кнопка сдвигается: слева от неё появляется кнопка режима, —
 * и щелчок в этот миг проходит мимо. */
export async function clickAssistant(page: Page) {
  await expect(page.getByRole("button", { name: /^Режим: / })).toBeVisible();
  await page.getByRole("button", { name: "Ассистент" }).click();
}

/** Промотать отсчёт до уведомления. По секунде: короткое уведомление живёт 2 с, а на медленной машине отсчёт кончается в начале
 * промотки — за одну промотку skipCountdown оно успело бы и появиться, и погаснуть. */
export async function countdownUntil(page: Page, said: Locator) {
  for (let s = 0; s < 15 && !(await said.isVisible()); s++) await page.clock.runFor(1000);
  await expect(said).toBeVisible();
}

/** Что лежит в буфере обмена: вставить в поле соседней вкладки, как человек. navigator.clipboard.readText просит право,
 * которое знает только Chromium. */
export async function pasted(page: Page): Promise<string> {
  const tab = await page.context().newPage();
  try {
    await tab.setContent("<textarea></textarea>");
    const field = tab.locator("textarea");
    await field.press("ControlOrMeta+V");
    await expect(field).not.toHaveValue("");
    return await field.inputValue();
  } finally {
    await tab.close();
  }
}

/** Ошибки страницы. Не ошибка: WebKit так говорит, что размер блока сменился в ответ на прошлую смену и придёт в следующем кадре. */
export function onPageError(page: Page, said: (message: string) => void) {
  const webkit = page.context().browser()?.browserType().name() === "webkit";
  page.on("pageerror", ({ message }) => {
    if (!webkit || !message.startsWith("ResizeObserver loop completed")) said(message);
  });
}
