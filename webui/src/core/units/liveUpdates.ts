import type { InfiniteData, Query, QueryClient } from "@tanstack/react-query";
import type { GetTreeChildren200, Me, StreamMessage, TreeNode, Unit } from "../api/gen/contract.schemas";
import { noteClosed } from "./closedPrompts";
import { countsTouched } from "./liveCounts";
import { uidsIn, withFresh } from "./liveLists";
import { childrenKey, observedBrief, unitKey } from "./queries";

interface Options {
  /** ConsoleQueryClient: пометка во время чтения в нём не теряется */
  client: QueryClient;
  /** Объекты по uid, не больше idsMax за раз */
  readUnits: (uids: string[]) => Promise<Unit[]>;
  idsMax: number;
  /** Сколько копим события, мс */
  delay?: number;
}
/** Записи, которые не объекты: вид события потока → ключ кэша */
const RECORDS: Record<string, string> = {
  rule: "rules",
  schedule: "schedules",
  dayGroup: "dayGroups",
  modes: "modes",
  objectMode: "modeCurrent",
  rulePrompt: "rulePrompts",
  scenarios: "scenarios",
};
type Branch = InfiniteData<GetTreeChildren200, string | null>;

/** События потока → кэш объектов и дерева. Сотни событий за раз — одно обновление (правило 5). */
export function createLiveUpdates({ client, readUnits, idsMax, delay = 100 }: Options) {
  let queue: StreamMessage[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  function push(m: StreamMessage) {
    queue.push(m);
    timer ??= setTimeout(() => {
      timer = null;
      const batch = queue;
      queue = [];
      void apply(batch);
    }, delay);
  }

  async function apply(batch: StreamMessage[]) {
    if (batch.some((m) => m.type === "stream.reset" || m.type === "test.reset")) {
      reload();
      return;
    }
    if (batch.some((m) => m.type === "kinds.changed")) void client.invalidateQueries({ queryKey: ["kinds"] });

    // Удержание или отметку камеры добавили или сняли: их списки читают по камере
    for (const m of batch)
      if (m.kind === "hold" || m.kind === "bookmark")
        void client.invalidateQueries({ queryKey: [`${m.kind}s`, m.payload?.["deviceId"]] });
    // Запуски читают по правилу: сработало одно — остальные не перечитываем
    const fired = new Set(batch.flatMap((m) => (m.kind === "ruleFire" ? [m.payload?.["ruleId"]] : [])));
    for (const id of fired) void client.invalidateQueries({ queryKey: id ? ["ruleFires", id] : ["ruleFires"] });
    if (batch.some((m) => m.type.startsWith("license."))) void client.invalidateQueries({ queryKey: ["licenses"] });
    batch.forEach(noteClosed);
    const records = new Set(batch.flatMap((m) => RECORDS[m.kind ?? ""] ?? []));
    for (const key of records) void client.invalidateQueries({ queryKey: [key] });
    // Режим включает и выключает правила: от него зависит состояние правила (Rule.status)
    if (records.has("modeCurrent") || records.has("modes")) void client.invalidateQueries({ queryKey: ["rules"] });
    // Роли могли измениться у вошедшего. Не администратору объекты называют запреты (Unit.denied): читаем и их
    if (batch.some((m) => m.type === "entity.changed" && m.kind === "access")) {
      if (client.getQueryData<Me>(["me"])?.rights?.admin === false) reload();
      else void client.invalidateQueries({ queryKey: ["me"] });
    }
    // Права меняются целиком, без номера объекта
    for (const kind of ["access", "accessKeys"])
      if (batch.some((m) => m.type === "entity.changed" && m.kind === kind))
        void client.invalidateQueries({ queryKey: [kind] });

    const branches = new Set<string>();
    const changed = new Map<string, StreamMessage>();
    for (const m of batch) {
      if (m.type === "tree.changed") for (const id of m.parentIds ?? []) branches.add(`${m.layout ?? ""}|${id}`);
      if (m.type === "entity.changed" && m.entityId) changed.set(m.entityId, m);
      if (m.type === "entity.deleted" && m.entityId) void client.invalidateQueries({ queryKey: unitKey(m.entityId) });
    }
    for (const m of batch)
      if (m.type === "tree.changed")
        for (const id of m.parentIds ?? []) void client.invalidateQueries({ queryKey: childrenKey(id) });
    if (branches.size)
      void client.invalidateQueries({
        queryKey: ["tree"],
        // Группа «группа:область» меняется вместе с областью
        predicate: ({ queryKey: [, layout, id] }) =>
          branches.has(`${String(layout)}|${String(id)}`) ||
          branches.has(`${String(layout)}|${String(id).replace(/^[a-z][\w.-]*:/i, "")}`),
      });

    refreshLists(batch, changed);
    refreshRuns(batch);

    for (const [uid, m] of changed) {
      const open = client.getQueryData<Unit>(unitKey(uid));
      // Своя правка уже пришла ответом; событие состояния версию не меняет
      if (open && (open.version !== m.version || m.payload?.["status"]))
        void client.invalidateQueries({ queryKey: unitKey(uid) });
    }
    await refreshRows([...changed.keys()]);
  }

  // Списки: объект списка изменился или удалён, а в дереве мог появиться новый
  function refreshLists(batch: StreamMessage[], changed: ReadonlyMap<string, StreamMessage>) {
    const deleted = new Set(batch.flatMap((m) => (m.type === "entity.deleted" ? (m.entityId ?? []) : [])));
    const moved = batch.some((m) => m.type === "tree.changed");
    if (!moved && !batch.some((m) => m.type.startsWith("entity."))) return;
    // Новый детектор приходит в дерево: таблица среза «Детекторы» читает его заново
    const grown = ({ queryKey: [, what] }: Query) =>
      moved && (what === "storages" || what === "fill" || what === "detectors");
    const touched = ({ queryKey: [, what], state: { data } }: Query) =>
      // Устройства домена страницами: удалённое уходит из таблицы
      (what === "domain" && deleted.size > 0 && uidsIn(data).some((uid) => deleted.has(uid))) ||
      (what !== "runs" &&
        Array.isArray(data) &&
        (data as Partial<Unit>[]).some(({ uid = "", version }) => {
          const now = changed.get(uid)?.version;
          return deleted.has(uid) || (now !== undefined && now !== version);
        }));
    // Идущее чтение начинаем заново: прежний ответ вернул бы в строку старое имя
    void client.invalidateQueries({ queryKey: ["units"], predicate: (query) => touched(query) && !grown(query) });
    // Список first читают прямо сейчас — ответ мог уйти раньше события: из этих списков берут и отметки среза (fill).
    // У числа на кнопке среза событие своё — liveCounts.ts
    const counted = countsTouched(client, batch);
    const missed = (query: Query) => {
      if (query.queryKey[1] !== "first" || touched(query)) return false;
      const reading = query.state.fetchStatus !== "idle";
      return (counted(query) ?? (reading && moved)) || (reading && deleted.size > 0);
    };
    reread((query) => grown(query) || missed(query));
  }

  // Работу заводит и сама система, в дереве её нет: список её вида читают заново. Изменилась, пока список читают, —
  // ответ мог уйти раньше события: прочитать ещё раз. Строки прочитанного списка обновляет refreshRows
  function refreshRuns(batch: StreamMessage[]) {
    const kindsOf = (...types: string[]) =>
      new Set(batch.flatMap((m) => (types.includes(m.type) ? (m.kind ?? []) : [])));
    const listed = kindsOf("entity.created", "entity.deleted");
    const touched = kindsOf("entity.changed");
    reread(({ queryKey: [, what, kinds], state }) => {
      const has = (set: ReadonlySet<string>) => Array.isArray(kinds) && kinds.some((k: string) => set.has(k));
      return what === "runs" && (has(listed) || (state.fetchStatus !== "idle" && has(touched)));
    });
  }
  // События идут чередой: идущее чтение не обрываем, а дочитываем и читаем ещё раз (core/api/queryClient.ts)
  function reread(predicate: (query: Query) => boolean) {
    void client.invalidateQueries({ queryKey: ["units"], predicate }, { cancelRefetch: false });
  }

  // Строки дерева и таблиц: одно чтение на пачку событий
  async function refreshRows(uids: string[]) {
    const shown = shownIn(branchesOf(client));
    for (const [, data] of client.getQueriesData({ queryKey: ["units"], type: "active" }))
      for (const uid of uidsIn(data)) shown.add(uid);
    const ids = uids.filter((uid) => shown.has(uid));
    for (let i = 0; i < ids.length; i += idsMax) {
      let units: Unit[];
      try {
        units = await readUnits(ids.slice(i, i + idsMax));
      } catch {
        // Не прочитали — строки останутся прежними до следующего события
        return;
      }
      const byUid = new Map(units.map((u) => [u.uid, u]));
      client.setQueriesData<Branch>({ queryKey: ["tree"] }, (branch) => branch && withUnits(branch, byUid));
      client.setQueriesData({ queryKey: ["units"], type: "active" }, (data: unknown) =>
        withFresh(data, byUid, withUnit),
      );
    }
  }

  /** Поток потерян: перечитать открытое. Остальное прочитается, когда понадобится. */
  function reload() {
    void client.invalidateQueries();
  }

  return {
    push,
    reload,
    stop() {
      if (timer) clearTimeout(timer);
    },
  };
}

function branchesOf(client: QueryClient): Branch[] {
  return client.getQueriesData<Branch>({ queryKey: ["tree"] }).flatMap(([, branch]) => branch ?? []);
}

function shownIn(branches: Branch[]): Set<string> {
  return new Set(branches.flatMap((b) => b.pages.flatMap((p) => p.items.map((n) => n.id))));
}

/** Ветка с новыми данными объектов; ничего не изменилось — та же ссылка, строки не перерисуются. */
function withUnits(branch: Branch, units: ReadonlyMap<string, Unit>): Branch {
  const has = (page: GetTreeChildren200) => page.items.some((n) => units.has(n.id));
  if (!branch.pages.some(has)) return branch;
  const pages = branch.pages.map((page) =>
    has(page) ? { ...page, items: page.items.map((n) => withUnit(n, units.get(n.id))) } : page,
  );
  return { ...branch, pages };
}

function withUnit(node: TreeNode, unit: Unit | undefined): TreeNode {
  if (!unit || !node.unit) return node;
  const { uid, kind, name, version, status, properties } = unit;
  // Какие свойства несёт строка, решил сервер: обновляем только их
  const brief = Object.fromEntries(
    Object.entries(node.unit.brief ?? {}).map(([key, value]) => [key, key in properties ? properties[key] : value]),
  );
  const observed = observedBrief(status?.observed);
  return {
    ...node,
    name,
    unit: {
      ...node.unit,
      uid,
      kind,
      name,
      version,
      brief,
      status: { ...(status?.link && { link: status.link }), observed },
    },
  };
}
