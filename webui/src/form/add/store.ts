import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { leaveGuards } from "../../core/draft/leave";
import { useKept } from "../../core/kept";
import type { CsvRow } from "./csv";
import type { Device } from "./device";
import { addressOf } from "./issues";
import { uuid } from "../../core/uuid";

export type TabId = "net" | "hand" | "file" | "system";
export interface PlanRow {
  id: string;
  /** Откуда: адрес найденного в сети не меняют */
  source: Exclude<TabId, "system">;
  device: Device;
  serverId: string;
  domainId: string;
  candidateId?: string;
  /** Папка, если своей у устройства нет */
  folderId?: string;
  /** Отказ сервера */
  failed?: { code: string; field?: string };
}
interface Added {
  uid: string;
  name: string;
  address?: string;
}
interface State {
  open: boolean;
  /** Которое открытие: номер */
  opening: number;
  /** Только что закрыли: строка внизу моргает */
  flash: boolean;
  step: "what" | "plan";
  tab: TabId;
  domainId: string;
  /** Куда ставить новые строки */
  folder: string;
  /** Пусто — первый сервер со связью */
  server: string;
  config: Device["config"];
  /** То же у найденных */
  foundConfig: "current" | "default";
  template: string;
  send: boolean;
  rows: readonly PlanRow[];
  /** Заведённое раньше, что кладут в папку */
  links: readonly (Added & { kind: string; folder: string })[];
  added: readonly Added[];
  /** Правила, которые сервер создал добавленному */
  rules: readonly { id: string; name: string }[];
  /** Сколько добавили в последний раз; null — ещё не добавляли */
  lastDone: number | null;
  /** Вкладка «По адресу»: что введено */
  hand: Partial<Device>;
  /** Вкладка «Из файла» */
  file: { name: string; rows: readonly CsvRow[]; n: number } | null;
  /** Вкладка «В сети»: правки найденного и отметки */
  edits: Readonly<Record<string, Partial<Device>>>;
  marked: ReadonlySet<string>;
  /** Что из найденного уже добавили: кандидат → объект */
  done: Readonly<Record<string, string>>;
}

/** Мастер добавления устройств. План живёт, пока открыта вкладка: закрытое окно его не теряет. */
export const wizard = createStore<State>(() => ({
  open: false,
  opening: 0,
  flash: false,
  step: "what",
  tab: "net",
  domainId: "",
  folder: "",
  server: "",
  config: "current",
  foundConfig: "current",
  template: "",
  send: false,
  rows: [],
  links: [],
  added: [],
  rules: [],
  lastDone: null,
  hand: {},
  file: null,
  edits: {},
  marked: new Set(),
  done: {},
}));
export const useAdd = <T>(pick: (s: State) => T): T => useStore(wizard, pick);
/** Как useState, но до следующего открытия мастера: другая вкладка и другой шаг значения не теряют. */
export const useAddKept = <T>(name: string, first: T) =>
  useKept(
    `add.${name}`,
    first,
    useAdd((s) => String(s.opening)),
  );
export const planSize = ({ rows, links }: Pick<State, "rows" | "links">) => rows.length + links.length;

leaveGuards.add(() => planSize(wizard.getState()) > 0);

/** Набранное, но не попавшее в план: каждое открытие начинает заново. */
const FRESH = {
  hand: {},
  file: null,
  edits: {},
  marked: new Set<string>(),
  config: "current",
  foundConfig: "current",
  template: "",
  send: false,
} as const;

export interface Place {
  domainId: string;
  serverId?: string;
  folderId?: string;
}
export function openAddWizard({ domainId, serverId = "", folderId = "" }: Place) {
  wizard.setState({
    open: true,
    opening: wizard.getState().opening + 1,
    step: "what",
    tab: "net",
    domainId,
    server: serverId,
    folder: folderId,
    added: [],
    ...FRESH,
  });
}
export const openPlan = () => wizard.setState({ open: true, step: "plan" });
export const closeAdd = () => wizard.setState({ open: false, added: [] });
export const editAdd = (change: Partial<State>) => wizard.setState(change);
/** Забыть план; ответ его вернёт. */
export function clearPlan(): () => void {
  const { rows, links } = wizard.getState();
  wizard.setState({ rows: [], links: [] });
  return () => wizard.setState({ rows, links });
}

/** Строки — в план. Тот же адрес дважды не берём; ответ — сколько взяли. */
export function addRows(rows: readonly Omit<PlanRow, "id">[]): number {
  const { rows: was } = wizard.getState();
  const keyOf = ({ candidateId, device, domainId, serverId }: Omit<PlanRow, "id">) => {
    const address = addressOf(device) || device.rtsp.trim();
    return candidateId ?? (address && `${domainId}|${serverId}|${address}`);
  };
  const seen = new Set(was.map(keyOf));
  const fresh = rows.flatMap((row) => {
    const key = keyOf(row);
    if (key && seen.has(key)) return [];
    seen.add(key);
    return [{ ...row, id: uuid() }];
  });
  wizard.setState({ rows: [...was, ...fresh], added: [] });
  return fresh.length;
}
/** Правка строк. Исправленная строка — уже не отказ. */
export function editRows(ids: ReadonlySet<string>, change: (row: PlanRow) => Partial<PlanRow>) {
  wizard.setState(({ rows }) => ({
    rows: rows.map((row) => {
      if (!ids.has(row.id)) return row;
      const next: PlanRow = { ...row, ...change(row) };
      delete next.failed;
      return next;
    }),
  }));
}
export const removeRow = (id: string) => wizard.setState(({ rows }) => ({ rows: rows.filter((r) => r.id !== id) }));

/** Строка файла среди добавленного. */
export const fileKey = (domainId: string, d: Device) => `${domainId}|${addressOf(d) || d.rtsp}`;

/** Ответ сервера на план: добавленное ушло, отказы остались с причиной. */
export function settle(
  added: ReadonlyMap<string, Added>,
  failed: ReadonlyMap<string, { code: string; field?: string }>,
  rules: State["rules"] = [],
) {
  wizard.setState(({ rows, done, lastDone }) => ({
    added: [...added.values()],
    rules,
    // Повтор прибавляет к добавленному раньше
    lastDone: added.size + (rows.some((r) => r.failed && (added.has(r.id) || failed.has(r.id))) ? (lastDone ?? 0) : 0),
    done: {
      ...done,
      ...Object.fromEntries(
        rows.flatMap((r) => {
          const unit = added.get(r.id);
          const key = r.candidateId ?? (r.source === "file" ? fileKey(r.domainId, r.device) : "");
          return unit && key ? [[key, unit.uid]] : [];
        }),
      ),
    },
    rows: rows
      .filter((r) => !added.has(r.id))
      .map((r) => {
        const why = failed.get(r.id);
        return why ? { ...r, failed: why } : r;
      }),
  }));
}
