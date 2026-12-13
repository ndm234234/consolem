import { afterEach, expect, test, vi } from "vitest";
import type { Operation } from "../core/api/gen/contract.schemas";
import { queue } from "../core/ops/queue";
import { toast } from "../ui/toasts";
import { useQueueFree } from "./useQueueFree";

// Пробел E опыта 2 (docs/tests-reorg.md, 4.6, О22): отказ «уже выполняется» на запуске
vi.mock("../core/i18n/I18n", () => ({ useT: () => (key: string) => key }));
vi.mock("../ui/toasts", () => ({ toast: vi.fn() }));

// Хук без React: useT подменён, состояния у хука нет
const make = useQueueFree;
const running = { title: "", rows: [], operation: { id: "op", state: "running", items: [] } as unknown as Operation };

afterEach(() => {
  queue.setState({ job: null });
  vi.mocked(toast).mockClear();
});

test("очередь свободна — да, без тоста", () => {
  expect(make()("queue.busy")).toBe(true);
  expect(make()()).toBe(true);
  expect(toast).not.toHaveBeenCalled();
});

test("идёт операция: отказ «уже выполняется» на запуске и «ещё не закончена» до окна", () => {
  queue.setState({ job: running });
  expect(make()("queue.busy")).toBe(false);
  expect(toast).toHaveBeenLastCalledWith("queue.busy");
  expect(make()()).toBe(false);
  expect(toast).toHaveBeenLastCalledWith("queue.wait");
});

test("операция кончилась — снова свободна", () => {
  queue.setState({ job: { ...running, operation: { ...running.operation, state: "done" } } });
  expect(make()("queue.busy")).toBe(true);
});
