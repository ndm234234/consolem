import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, onPageError, startStand, test } from "../stand.ts";
import { zipConsole } from "../../tools/zip.ts";
import type { Page } from "@playwright/test";

// Сборка одна для Pages, w2c и NGP (docs/react-plan.md, Д1): dist/console. Откуда данные — config.json рядом.
const dist = path.resolve(import.meta.dirname, "../../dist/console");
const SITE = "http://site.test/consolem/";

async function readsKinds(page: Page) {
  await expect(page.getByRole("tab", { name: "Оборудование" })).toBeVisible();
}

/** Сборка с сайта site.test, как на Pages; config — текст config.json, null — файла нет. */
async function openSite(page: Page, config: string | null) {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.route(`${SITE}**`, (route) => {
    const name = new URL(route.request().url()).pathname.slice(new URL(SITE).pathname.length) || "index.html";
    if (name === "config.json") {
      return config === null
        ? route.fulfill({ status: 404 })
        : route.fulfill({ body: config, contentType: "application/json" });
    }
    const file = path.join(dist, name);
    return fs.existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404 });
  });
  await page.goto(`${SITE}index.html`);
  return requests;
}

test("Pages: demo: true — учебные данные встроенного сервера, к API запросов нет", async ({ page }) => {
  const requests = await openSite(page, '{ "demo": true }');
  await readsKinds(page);
  expect(requests.filter((u) => u.endsWith("/kinds"))).toEqual([]);
  expect(requests.some((u) => u.includes("/demo/server.js"))).toBe(true);
});

test("нет config.json — умолчания: API под api/, разделы и показ без нарушений CSP", async ({ page }) => {
  const stand = await startStand(["--webui", dist]);
  try {
    const config = page.waitForResponse((r) => r.url() === `${stand.url}/backend/config.json`);
    const kinds = page.waitForResponse((r) => r.url() === `${stand.url}/backend/api/kinds`);
    const failed: string[] = [];
    onPageError(page, (e) => failed.push(e));
    await page.goto(`${stand.url}/backend/`);
    expect((await config).status()).toBe(404);
    expect((await kinds).status()).toBe(200);
    await readsKinds(page);
    const rail = page.getByRole("tablist").first().getByRole("tab");
    for (const name of await rail.allInnerTexts()) {
      await page.getByRole("tab", { name, exact: true }).click();
      await expect(page.locator("#main")).not.toBeEmpty();
    }
    // Глава из каталога: незнакомую консоль не показывает, а учебный режим включает и для неё
    await page.goto(`${stand.url}/backend/?demo&tour=tree&ch=tree.slices#`);
    await expect(page.locator(".tour-on")).toBeVisible();
    await expect(page.getByText("Срезы и папки")).toBeVisible();
    await expect(page.getByText("Глава не найдена")).toHaveCount(0);
    expect(failed).toEqual([]);
    expect(stand.log()).not.toMatch(/CSP-VIOLATION|STAND-ERROR/);
  } finally {
    stand.stop();
  }
});

test("другой api в config.json — запросы идут туда", async ({ page }) => {
  // Страница — на одном стенде, под CSP консоли, API — на другом: другой порт, другой источник
  const site = await startStand(["--webui", dist]);
  const api = await startStand([]);
  try {
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.route(`${site.url}/backend/config.json`, (route) =>
      route.fulfill({ json: { api: api.url, login: null } }),
    );
    const kinds = page.waitForResponse((r) => r.url() === `${api.url}/kinds`);
    await page.goto(`${site.url}/backend/`);
    expect((await kinds).status()).toBe(200);
    await readsKinds(page);
    expect(requests.filter((u) => u.startsWith(`${site.url}/backend/api/`))).toEqual([]);
    expect(requests.filter((u) => u.includes("/demo/"))).toEqual([]);
  } finally {
    site.stop();
    api.stop();
  }
});

test("неверный JSON в config.json — ошибка на экране, консоль не запущена", async ({ page }) => {
  const requests = await openSite(page, '{ "api": "/vms/api", }');
  await expect(page.getByRole("alert")).toContainText("Консоль не запущена");
  await expect(page.getByRole("alert")).toContainText("config.json — не JSON");
  expect(requests.filter((u) => u.endsWith("/kinds"))).toEqual([]);
});

test("незнакомое поле в config.json — ошибка с его именем", async ({ page }) => {
  await openSite(page, '{ "API": "/vms/api" }');
  await expect(page.getByRole("alert")).toContainText("незнакомое поле API");
});

test("сервер недоступен — ошибка, а не учебные камеры", async ({ page }) => {
  await page.route(`${SITE}api/**`, (route) => route.abort("connectionrefused"));
  const requests = await openSite(page, null);
  await expect(page.getByRole("alert").first()).toContainText("Сервер не ответил");
  await expect(page.getByRole("tab", { name: "Оборудование" })).toHaveCount(0);
  expect(requests.filter((u) => u.includes("/demo/"))).toEqual([]);
});

test("архив: MANIFEST.json сходится с файлами, config.json в нём нет", () => {
  const listed = JSON.parse(fs.readFileSync(path.join(dist, "MANIFEST.json"), "utf8")) as Record<string, string>[];
  const files = fs
    .readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name !== "MANIFEST.json")
    .map((e) => path.relative(dist, path.join(e.parentPath, e.name)).replaceAll(path.sep, "/"));
  const names = listed.map((f) => f["name"] ?? "");
  expect(names.sort()).toEqual(files.sort());
  expect(names).not.toContain("config.json");
  expect(names).toContain("config.example.json");
  for (const { name = "", sha256, size } of listed) {
    const data = fs.readFileSync(path.join(dist, name));
    expect([size, sha256], name).toEqual([data.length, createHash("sha256").update(data).digest("hex")]);
  }
  const page = fs.readFileSync(path.join(dist, "index.html"), "utf8");
  for (const [, ref = ""] of page.matchAll(/(?:src|href)="\.\/([^"?]+)/g)) expect(files).toContain(ref);

  // Zip — те же файлы и опись, байт в байт; проверяет его чужой распаковщик (zipfile из Python)
  const zip = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "consolem-zip-")), "consolem-webui.zip");
  zipConsole(dist, zip);
  const check = [
    "import hashlib, json, sys, zipfile",
    "z = zipfile.ZipFile(sys.argv[1])",
    "assert z.testzip() is None",
    "print(json.dumps({i.filename: hashlib.sha256(z.read(i)).hexdigest() for i in z.infolist()}))",
  ].join("\n");
  const run = spawnSync("python3", ["-c", check, zip], { encoding: "utf8" });
  expect(run.stderr).toBe("");
  const inZip = JSON.parse(run.stdout) as Record<string, string>;
  const manifest = createHash("sha256")
    .update(fs.readFileSync(path.join(dist, "MANIFEST.json")))
    .digest("hex");
  expect(inZip).toEqual({
    ...Object.fromEntries(listed.map((f) => [f["name"], f["sha256"]])),
    "MANIFEST.json": manifest,
  });
});

test("модули не загрузились: сообщение вместо пустой страницы", async ({ page, stand }) => {
  await page.route("**/assets/index-*.js", (route) => route.abort());
  await page.goto(`${stand.url}/webui/dist/e2e/index.html`);
  await expect(page.getByRole("alert")).toContainText("Консоль не загрузилась");
});
