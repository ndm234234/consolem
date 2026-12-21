import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, describe, expect, test } from "vitest";

// Контракт или профиль изменился, а типы нет — отказ. Правим копию api/, не сам контракт.
const webui = path.resolve(import.meta.dirname, "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "consolem-api-"));
afterAll(() => {
  fs.rmSync(tmp, { recursive: true });
});

function genCheck(edit?: [file: string, from: string, to: string]) {
  fs.rmSync(path.join(tmp, "api"), { recursive: true, force: true });
  fs.mkdirSync(path.join(tmp, "api"));
  fs.copyFileSync(path.join(webui, "../api/openapi.json"), path.join(tmp, "api/openapi.json"));
  fs.cpSync(path.join(webui, "../api/profiles"), path.join(tmp, "api/profiles"), { recursive: true });
  if (edit) {
    const file = path.join(tmp, "api", edit[0]);
    const text = fs.readFileSync(file, "utf8");
    expect(text).toContain(edit[1]);
    fs.writeFileSync(file, text.replace(edit[1], edit[2]));
  }
  const env = { ...process.env, CONSOLEM_API_DIR: path.join(tmp, "api") };
  return spawnSync("node", ["tools/gen.mjs", "--check"], { cwd: webui, env, encoding: "utf8" });
}

describe("типы и контракт", { timeout: 60_000 }, () => {
  test("без правок — совпадают", () => {
    expect(genCheck().status).toBe(0);
  });
  test("новое поле контракта без pnpm gen — отказ", () => {
    const r = genCheck(["openapi.json", '"hasChildren": {', '"newField": { "type": "string" }, "hasChildren": {']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("pnpm gen");
  });
  test("новое поле профиля без pnpm gen — отказ", () => {
    const add = '"properties": { "newField": { "schema": { "type": "string" }, "meaning": "x", "since": "1.0" },';
    expect(genCheck(["profiles/vms.archive.json", '"properties": {', add]).status).toBe(1);
  });
  // Другие тесты в это время обходят весь src: папка, которая появилась и исчезла, роняет их с ENOENT
  test("проверка не создаёт папок в src", async () => {
    const src = path.join(webui, "src");
    const folders = () =>
      fs
        .readdirSync(src, { recursive: true, withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => path.relative(src, path.join(e.parentPath, e.name)));
    const before = folders();
    const exit = once(spawn("node", ["tools/gen.mjs", "--check"], { cwd: webui, stdio: "ignore" }), "exit");
    let code: unknown[] | null;
    do {
      expect(folders().filter((f) => !before.includes(f))).toEqual([]);
      code = await Promise.race([exit, sleep(10, null)]);
    } while (!code);
    expect(code[0]).toBe(0);
  });
});
