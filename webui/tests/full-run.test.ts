import { expect, test } from "vitest";
import { isFullRun, takeTurn } from "../e2e/full-run.ts";

const files = ["app/nav", "app/rules", "react/menu", "react/search", "react/server"].map(
  (f) => `/repo/webui/e2e/${f}.spec.ts`,
);
const full = (line: string, failedKnown = true) => isFullRun(line.split(" ").filter(Boolean), files, failedKnown);

test("без отбора — весь набор, и значения ключей отбором не считаются", () => {
  for (const line of [
    "",
    "--project=new-chromium --reporter=line",
    "--project new-chromium --workers 4 --reporter line --output out",
    "--project new-firefox new-webkit",
    "--shuffle 42 -u all --debug cli",
    "--grep-invert обход",
  ])
    expect(full(line), line).toBe(true);
});
test("папка, в которой больше половины файлов, — тоже весь набор", () => {
  expect(full("e2e/react")).toBe(true);
  expect(full("e2e/app")).toBe(false);
});
test("--only-changed и --last-failed без списка прошлых падений берут всё", () => {
  expect(full("--only-changed")).toBe(true);
  expect(full("--only-changed origin/main")).toBe(true);
  expect(full("--last-failed", false)).toBe(true);
  expect(full("--last-failed")).toBe(false);
});
test("отбор по файлу, имени и части — не весь набор", () => {
  expect(full("--project=new-chromium e2e/react/menu.spec.ts:54")).toBe(false);
  expect(full("menu search --workers 2")).toBe(false);
  expect(full("--only-changed HEAD menu")).toBe(false);
  for (const line of ["-g имя", "-gимя", "--grep=имя", "--shard=1/3"]) expect(full(line), line).toBe(false);
});
test("опечатка в имени файла — не весь набор: Playwright сам скажет, что тестов нет", () => {
  expect(full("e2e/react/mneu.spec.ts")).toBe(false);
});
test("много тестов по строкам — не весь набор: их выбрал pnpm e2e:changed", () => {
  expect(full(files.map((f) => `${f}:54`).join(" "))).toBe(false);
  expect(full("e2e/react menu:54")).toBe(true);
});

test("второй полный прогон ждёт первого и называет его", async () => {
  const said: string[] = [];
  const at = { port: 47_914, pause: 20 };
  const first = await takeTurn({ ...at, about: "/первый" });
  let second: (() => void) | null = null;
  const waiting = takeTurn({ ...at, about: "/второй" }, (text) => said.push(text)).then((done) => (second = done));
  await expect.poll(() => said).toEqual([expect.stringMatching(/Жду очереди: .*\/первый/)]);
  expect(second).toBeNull();
  first();
  (await waiting)();
});
test("очередь не ждут вечно", async () => {
  const at = { port: 47_915, pause: 10 };
  const first = await takeTurn(at);
  await expect(takeTurn({ ...at, limit: 50 }, () => undefined)).rejects.toThrow("Не дождался очереди");
  first();
});
