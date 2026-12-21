import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import type { Unit } from "../core/api/gen/contract.schemas";
import type { FolderTask } from "./FolderDialog";
import type { Row } from "./rows";

/** Окно, которое открывает меню объекта. */
type UnitTask =
  | { do: "remove"; ids: readonly string[] }
  | { do: "folder"; task: FolderTask }
  /** kinds null — всё, что бывает под объектом */
  | { do: "add"; parent: Unit; kinds: readonly string[] | null }
  /** Плагин на сервере или в домене */
  | { do: "plugin"; at: Unit }
  | { do: "volume"; archive: Unit }
  /** К другой камере */
  | { do: "camera"; unit: Unit }
  /** Принять в домен все нераспределённые серверы */
  | { do: "accept"; domainId: string; at: number }
  | { do: "clear"; folder: { uid: string; name: string } };
/** Имя, которое правят в строке дерева. */
export interface Renaming {
  id: string;
  field: "name" | "short";
  /** Новая папка: имя правят в строке дерева, где она появится. При поиске и отборе строки нет — в «Все параметры» */
  inline?: boolean;
}
interface Tasks {
  task: UnitTask | null;
  renaming: Renaming | null;
  /** Где вводят имя новой папки в таблице */
  addingIn: string | null;
  /** Строки дерева на экране и чем их сворачивают */
  rows: readonly Row[];
  fold: (row: Row, open: boolean) => void;
}
export const tasks = createStore<Tasks>(() => ({
  task: null,
  renaming: null,
  addingIn: null,
  rows: [],
  fold: () => undefined,
}));
export const useTasks = <T>(pick: (s: Tasks) => T): T => useStore(tasks, pick);
export const openTask = (task: UnitTask | null) => tasks.setState({ task });
export const renameInTree = (renaming: Renaming | null) => tasks.setState({ renaming });
/** Сколько ждать строку, к которой дерево раскрыло путь: ветку оно дочитывает (docs/design-rules.md, раздел 1). */
const ROW_WAIT_MS = 3_000;
/** Строка объекта появилась в дереве. false — за ROW_WAIT_MS её нет. */
export function rowAppears(id: string): Promise<boolean> {
  const has = () => tasks.getState().rows.some((r) => r.type === "node" && r.node.id === id);
  if (has()) return Promise.resolve(true);
  return new Promise((done) => {
    const stop = tasks.subscribe(() => {
      if (!has()) return;
      stop();
      clearTimeout(late);
      done(true);
    });
    const late = setTimeout(() => {
      stop();
      done(false);
    }, ROW_WAIT_MS);
  });
}
