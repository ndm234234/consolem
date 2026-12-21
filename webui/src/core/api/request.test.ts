import { describe, expect, test, vi } from "vitest";
import { createAction } from "./action";
import { ApiError, problemKeys } from "./problem";
import { createRequest, ifMatch, type RawResponse } from "./request";

const answer = (status: number, body: unknown = null, headers = {}): RawResponse => ({ status, body, headers });
function setup(...answers: (RawResponse | Error)[]) {
  const raw = vi.fn(() => {
    const next = answers.shift();
    return next instanceof Error || !next ? Promise.reject(next ?? new Error("лишний запрос")) : Promise.resolve(next);
  });
  const hooks = { lang: () => "en", starting: vi.fn(), partial: vi.fn(), wait: vi.fn(() => Promise.resolve()) };
  return { raw, hooks, request: createRequest(raw, hooks) };
}
const failure = async (p: Promise<unknown>) => {
  const e: unknown = await p.catch((x: unknown) => x);
  if (!(e instanceof ApiError)) throw new Error(`ждали ApiError, пришло ${String(e)}`);
  return e;
};

describe("запрос", () => {
  test("язык подписей — в Accept-Language, версия — в If-Match", async () => {
    const { raw, request } = setup(answer(200));
    await request("PATCH", "/units/1", { name: "К" }, ifMatch("v7").headers);
    expect(raw).toHaveBeenCalledWith(
      "PATCH",
      "/units/1",
      { name: "К" },
      { "Accept-Language": "en", "If-Match": '"v7"' },
      undefined,
    );
  });
  test("412 — отказ с актуальной записью", async () => {
    const problem = { code: "VERSION_MISMATCH", message: "", current: { version: "v8" } };
    const e = await failure(setup(answer(412, problem)).request("PATCH", "/units/1", {}));
    expect(e.status).toBe(412);
    expect(e.problem?.current).toEqual({ version: "v8" });
  });
  test("401 и 422 — отказ с кодом и полем", async () => {
    expect((await failure(setup(answer(401, null)).request("GET", "/me"))).status).toBe(401);
    const problem = { code: "VALIDATION_FAILED", message: "", field: "/properties/port" };
    const e = await failure(setup(answer(422, problem)).request("PATCH", "/units/1", {}));
    expect(e.problem).toEqual(problem);
  });
  test("обрыв сети — отказ со status 0, запись не повторяется", async () => {
    const { raw, request } = setup(new TypeError("Failed to fetch"));
    expect((await failure(request("POST", "/units", {}))).status).toBe(0);
    expect(raw).toHaveBeenCalledTimes(1);
  });
});

describe("бэкенд запускается (503 и Retry-After)", () => {
  test("чтение ждёт и повторяется", async () => {
    const { hooks, request } = setup(answer(503, null, { "retry-after": "5" }), answer(200, "ок"));
    expect((await request("GET", "/kinds")).body).toBe("ок");
    expect(hooks.wait).toHaveBeenCalledWith(5000, undefined);
    expect(hooks.starting.mock.calls).toEqual([[{ sec: 5, starting: false }], [null]]);
  });
  test("«запускается» — только при params.reason: starting (запрос ngp 172800Z, п. 3)", async () => {
    const body = { code: "UPSTREAM_UNAVAILABLE", message: "", params: { reason: "starting", retryAfter: 3 } };
    const { hooks, request } = setup(answer(503, body), answer(200));
    await request("GET", "/journal");
    expect(hooks.starting.mock.calls).toEqual([[{ sec: 3, starting: true }], [null]]);
  });
  test("секунды — из params, если заголовка не видно", async () => {
    const body = { code: "UPSTREAM_UNAVAILABLE", message: "", params: { retryAfter: 2 } };
    const { hooks, request } = setup(answer(503, body), answer(200));
    await request("GET", "/kinds");
    expect(hooks.wait).toHaveBeenCalledWith(2000, undefined);
  });
  test("запись не повторяется", async () => {
    const { raw, request } = setup(answer(503, null, { "retry-after": "5" }));
    expect((await failure(request("POST", "/units", {}))).status).toBe(503);
    expect(raw).toHaveBeenCalledTimes(1);
  });
  test("ждут двое: уведомление снимает тот, кто дождался последним", async () => {
    const busy = answer(503, null, { "retry-after": "5" });
    const { hooks, request } = setup(busy, busy, answer(200), answer(200));
    const resume: (() => void)[] = [];
    hooks.wait.mockImplementation(() => new Promise((ok) => resume.push(ok)));
    const reads = [request("GET", "/kinds"), request("GET", "/journal")];
    await vi.waitFor(() => {
      expect(resume).toHaveLength(2);
    });
    resume[0]?.();
    await reads[0];
    expect(hooks.starting).not.toHaveBeenCalledWith(null);
    resume[1]?.();
    await reads[1];
    expect(hooks.starting).toHaveBeenLastCalledWith(null);
  });
  test("дольше пяти минут не ждём", async () => {
    const { raw, request } = setup(...Array.from({ length: 9 }, () => answer(503, null, { "retry-after": "100" })));
    await failure(request("GET", "/kinds"));
    expect(raw).toHaveBeenCalledTimes(4);
  });
});

test("частичный ответ — не ошибка: названо, кто не ответил; полный снимает пометку", async () => {
  const gone = [{ what: "server", id: "s1" }];
  const { hooks, request } = setup(answer(200, { items: [], unavailable: gone }), answer(200, { items: [] }));
  await request("GET", "/units?q=1");
  await request("GET", "/tree/children?layout=folders");
  expect(hooks.partial.mock.calls).toEqual([[gone], [null]]);
});

describe("действие с idempotencyKey", () => {
  function action(...results: (string | Error)[]) {
    let n = 0;
    const keys: string[] = [];
    const run = createAction<{ name: string }, string>(
      (body) => {
        keys.push(body.idempotencyKey);
        const r = results.shift();
        return typeof r === "string" ? Promise.resolve(r) : Promise.reject(r ?? new Error());
      },
      () => `k${++n}`,
    );
    return { run, keys };
  }
  test("повтор после обрыва — с прежним ключом, новое действие — с новым", async () => {
    const { run, keys } = action(new ApiError(0, null), "ок", "ок");
    await expect(run({ name: "а" })).rejects.toThrow();
    await run({ name: "а" });
    await run({ name: "а" });
    expect(keys).toEqual(["k1", "k1", "k2"]);
  });
  test("отказ сервера или другое тело — новый ключ", async () => {
    const { run, keys } = action(new ApiError(409, null), new ApiError(0, null), "ок");
    await expect(run({ name: "а" })).rejects.toThrow();
    await expect(run({ name: "а" })).rejects.toThrow();
    await run({ name: "б" });
    expect(keys).toEqual(["k1", "k2", "k3"]);
  });
});

describe("слова для отказа", () => {
  const p = (code: string, more = {}) => new ApiError(409, { code, message: "", ...more } as ApiError["problem"]);
  test("от точного к общему", () => {
    expect(problemKeys(p("NOT_REVERTIBLE", { params: { reason: "notLast" } })).keys).toEqual([
      "problem.NOT_REVERTIBLE.notLast",
      "problem.NOT_REVERTIBLE",
      "problem.other",
    ]);
  });
  test("принято, но не применено", () => {
    expect(problemKeys(p("SERVER_OFFLINE", { params: { kept: "x" } })).keys[0]).toBe("problem.SERVER_OFFLINE.kept");
  });
  test("не хватает права класса — слова этого класса", () => {
    expect(problemKeys(p("PERMISSION_DENIED", { params: { right: { class: "macro", level: "FULL" } } })).keys).toEqual([
      "problem.PERMISSION_DENIED.macro",
      "problem.PERMISSION_DENIED",
      "problem.other",
    ]);
  });
  test("сервер не меняет имя", () => {
    expect(problemKeys(p("NOT_SUPPORTED", { field: "/name" })).keys[0]).toBe("problem.NOT_SUPPORTED.name");
  });
  test("неоткуда забирать записи: поле — в отказе или в params итога операции", () => {
    const key = "problem.VALIDATION_FAILED.replicaFrom";
    const field = "/properties/replicaFrom";
    expect(problemKeys(p("VALIDATION_FAILED", { field })).keys[0]).toBe(key);
    expect(problemKeys({ code: "VALIDATION_FAILED", params: { field } }).keys[0]).toBe(key);
  });
  test("итог по объекту группового запроса", () => {
    expect(problemKeys({ code: "BUSY" }).keys[0]).toBe("problem.BUSY");
  });
  test("ответа нет", () => {
    expect(problemKeys(new ApiError(0, null)).keys).toEqual(["problem.noAnswer"]);
  });
});
