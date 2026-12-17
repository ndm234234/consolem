import fs from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { byCommit, pick, watched } from "../tools/site-commit.mjs";

const run = (head_sha: string, conclusion: string | null) => ({
  head_sha,
  conclusion,
  name: "Проверки",
  html_url: "#",
});
const ok = (sha: string) => run(sha, "success");
/** Новые первыми: d, c, b, a — каждый отдельным push. */
const history = ["d", "c", "b", "a"];
const pushes = new Map(history.map((sha) => [sha, ok(sha)]));
const check = (runs: ReturnType<typeof run>[], skips = true) => ({ runs: byCommit(runs), skips: () => skips });
const site = (webui: ReturnType<typeof run>[], api = [ok("a")], current: string | null = null) =>
  pick(history, pushes, [check(webui), check(api)], current).sha;

test("публикуем самый новый push с зелёными проверками", () => {
  expect(site([ok("d"), ok("c")])).toBe("d");
  expect(site([run("d", null), ok("c")])).toBe("c");
  expect(site([run("d", "failure"), run("c", "cancelled"), ok("b")])).toBe("b");
});
test("push без своих проверок отвечает за код под ним", () => {
  // d — документы поверх c
  expect(site([ok("c")])).toBe("d");
  expect(site([run("c", "failure"), ok("b")])).toBe("b");
  // API красный с c, а d правил только консоль
  expect(site([ok("d"), ok("b")], [run("c", "failure"), ok("a")])).toBe("b");
});
test("на сайте уже этот коммит или новее — ничего", () => {
  expect(site([ok("d")], [ok("a")], "d")).toBeNull();
  // Проверки c перезапустили: назад, к b, сайт не идёт
  expect(site([run("c", null), ok("b")], [ok("a")], "c")).toBeNull();
});
test("середину push не публикуем: её никто не проверял", () => {
  const tips = new Map([
    ["d", ok("d")],
    ["b", ok("b")],
  ]);
  expect(pick(history, tips, [check([run("d", null), ok("b")]), check([ok("a")])]).sha).toBe("b");
});
test("повтор прогона заменяет прежний итог, причина отказа названа", () => {
  expect(byCommit([ok("d"), run("d", "failure")]).get("d")?.conclusion).toBe("success");
  expect(pick(["d"], pushes, [check([run("d", "failure")]), check([])]).why).toEqual([
    "d: Проверки — failure, #; прогона проверок нет",
  ]);
});
test("push менял код, а прогона ещё нет: ждём его, а не берём итог прежнего", () => {
  const { sha, why } = pick(history, pushes, [check([ok("c")], false), check([ok("a")])]);
  expect(sha).toBe("c");
  expect(why).toEqual(["d: Проверки — ещё не начались"]);
});
test("что смотрит проверка — из paths её файла", () => {
  const looks = (file: string) =>
    watched(fs.readFileSync(path.resolve(import.meta.dirname, "../../.github/workflows", file), "utf8"));
  const webui = looks("webui.yml");
  for (const f of ["webui/src/main.tsx", "api/server.js", "api/fixtures/demo.json", "css/app.css"])
    expect(webui(f), f).toBe(true);
  for (const f of ["docs/ideas.md", "webui/CLAUDE.md", "README.md", "api/requests/x.json", "protos.html"])
    expect(webui(f), f).toBe(false);
  const api = looks("api.yml");
  expect(api("api/server.js")).toBe(true);
  expect(api("api/requests/x.json")).toBe(false);
  expect(() => watched("on: push\n")).toThrow("paths");
});
