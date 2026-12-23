import type { InfiniteData, Query, QueryClient, QueryFilters } from "@tanstack/react-query";
import type { AccessPolicy, GetTreeChildren200, Me, StreamMessage, TreeNode, Unit } from "../api/gen/contract.schemas";
import { noteClosed } from "./closedPrompts";
import { countsTouched } from "./liveCounts";
import { createPacedReads, groupNews, isGroup } from "./liveGroups";
import { uidsIn, withFresh } from "./liveLists";
import { isByUid, nameNews } from "./liveNames";
import {
  areaOf,
  createServerHomes,
  deletedIn,
  placesTouched,
  readsDomain,
  rowsTouched,
  unnamedBranches,
} from "./livePlaces";
import { isTable, tableNews } from "./liveTables";
import { childrenKey, observedBrief, unitKey, unitNode } from "./queries";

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
  const homes = createServerHomes(client);
  const open = createPacedReads(client);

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

    // Длину и сложность пароля показывает и справочник. Своя правка политики уже пришла ответом
    const policy = batch.findLast((m) => m.type === "entity.changed" && m.kind === "accessPolicy");
    if (policy && client.getQueryData<AccessPolicy>(["access", "policy"])?.version !== policy.version)
      for (const queryKey of [["access", "policy"], ["reference"]]) void client.invalidateQueries({ queryKey });

    const servers = homes.changedIn(batch);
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
    // Группа, которую знает сервер, меняется вместе с областью. Самого удалённого узла уже нет: читать нечего
    const deleted = deletedIn(batch);
    const named = ({ queryKey: [, layout, id] }: Query) => {
      const area = areaOf(String(id));
      return [String(id), area].some((at) => branches.has(`${String(layout)}|${at}`) && !deleted.has(area));
    };
    if (branches.size)
      void client.invalidateQueries({ queryKey: ["tree"], predicate: (query) => !isGroup(query) && named(query) });
    const unnamed = unnamedBranches(batch);
    reread(["tree"], (query) => !isGroup(query) && !named(query) && unnamed(query));
    const touched = homes.touchedIn(batch);
    const inGroup = groupNews(client, batch, touched);
    const inTable = tableNews(client, batch, touched);
    const inNames = nameNews(client, batch);
    open.touch((query) => inGroup(query) ?? inTable(query) ?? inNames(query));
    // Имена с закрытого экрана прочитаем, когда они понадобятся
    void client.invalidateQueries({ predicate: (query) => !query.isActive() && inNames(query) !== null });

    refreshLists(batch);
    refreshRuns(batch);

    for (const [uid, m] of changed) {
      const card = client.getQueryData<Unit>(unitKey(uid));
      // Своя правка уже пришла ответом; событие состояния версию не меняет
      if (card && (card.version !== m.version || m.payload?.["status"]))
        void client.invalidateQueries({ queryKey: unitKey(uid) });
    }
    const read = await refreshRows([...changed.keys()], servers);
    const domains = homes.movedBetween(read.filter((u) => servers.has(u.uid)));
    if (!domains.size) return;
    const reads = readsDomain(domains);
    open.touch((query) => (isGroup(query) && reads(query) ? "all" : null));
    reread(["units"], reads);
  }

  // Списки: объект списка изменился или удалён, а в дереве мог появиться новый
  function refreshLists(batch: StreamMessage[]) {
    const deleted = deletedIn(batch);
    const rows = rowsTouched(batch);
    const moved = batch.some((m) => m.type === "tree.changed");
    if (!moved && !batch.some((m) => m.type.startsWith("entity."))) return;
    // Новый детектор приходит в дерево: таблица среза «Детекторы» читает его заново
    const grown = ({ queryKey: [, what] }: Query) =>
      moved && (what === "storages" || what === "fill" || what === "detectors");
    const touched = ({ queryKey: [, what], state: { data } }: Query) => what !== "runs" && rows(data);
    // Открытые таблицы и объекты ради имени читает open, с паузами
    const paced = (query: Query) => (isTable(query) || isByUid(query)) && query.isActive();
    // Идущее чтение начинаем заново: прежний ответ вернул бы в строку старое имя
    void client.invalidateQueries({
      queryKey: ["units"],
      predicate: (query) => touched(query) && !grown(query) && !paced(query),
    });
    // Список first читают прямо сейчас — ответ мог уйти раньше события: из этих списков берут и отметки среза (fill).
    // У числа на кнопке среза событие своё — liveCounts.ts
    const counted = countsTouched(client, batch);
    const places = placesTouched(client, batch);
    const missed = (query: Query) => {
      if (touched(query)) return false;
      if (query.queryKey[1] !== "first") return places(query);
      const reading = query.state.fetchStatus !== "idle";
      return (counted(query) ?? (reading && moved)) || (reading && deleted.size > 0);
    };
    reread(["units"], (query) => grown(query) || missed(query));
  }

  // Работу заводит и сама система, в дереве её нет: список её вида читают заново. Изменилась, пока список читают, —
  // ответ мог уйти раньше события: прочитать ещё раз. Строки прочитанного списка обновляет refreshRows
  function refreshRuns(batch: StreamMessage[]) {
    const kindsOf = (...types: string[]) =>
      new Set(batch.flatMap((m) => (types.includes(m.type) ? (m.kind ?? []) : [])));
    const listed = kindsOf("entity.created", "entity.deleted");
    const touched = kindsOf("entity.changed");
    reread(["units"], ({ queryKey: [, what, kinds], state }) => {
      const has = (set: ReadonlySet<string>) => Array.isArray(kinds) && kinds.some((k: string) => set.has(k));
      return what === "runs" && (has(listed) || (state.fetchStatus !== "idle" && has(touched)));
    });
  }
  // События идут чередой: идущее чтение не обрываем, а дочитываем и читаем ещё раз (core/api/queryClient.ts)
  function reread(queryKey: string[], predicate: (query: Query) => boolean) {
    void client.invalidateQueries({ queryKey, predicate }, { cancelRefetch: false });
  }

  // Строки дерева и таблиц: одно чтение на пачку событий. Объекты needed читаем, даже если их нет на экране
  async function refreshRows(uids: string[], needed: ReadonlySet<string>): Promise<Unit[]> {
    const read: Unit[] = [];
    const shown = shownIn(branchesOf(client));
    // У прочитанных ради имени состояния на экране нет
    const rows = client.getQueriesData({ queryKey: ["units"], type: "active", predicate: (q) => !isByUid(q) });
    for (const [, data] of rows) for (const uid of uidsIn(data)) shown.add(uid);
    const ids = uids.filter((uid) => shown.has(uid) || needed.has(uid));
    for (let i = 0; i < ids.length; i += idsMax) {
      let units: Unit[];
      try {
        units = await readUnits(ids.slice(i, i + idsMax));
      } catch {
        // Не прочитали — строки останутся прежними до следующего события
        return read;
      }
      read.push(...units);
      const byUid = new Map(units.map((u) => [u.uid, u]));
      patchRows({ queryKey: ["tree"] }, ({ state: { data }, meta }) =>
        // Группу консоль собирает из объектов: в её строках все их свойства
        withUnits(data as Branch | undefined, byUid, meta?.["units"] ? unitNode : withUnit),
      );
      patchRows({ queryKey: ["units"], type: "active" }, ({ state }) => withFresh(state.data, byUid, withUnit));
    }
    return read;
  }
  // Запись в кэш снимает пометку «устарело», а закрытую ветку прочитают только по ней: пишем лишь изменённое,
  // пометку возвращаем
  function patchRows(filters: QueryFilters, change: (query: Query) => unknown) {
    for (const query of client.getQueryCache().findAll(filters)) {
      const { data, isInvalidated } = query.state;
      const next = change(query);
      if (next === data) continue;
      client.setQueryData(query.queryKey, next);
      if (isInvalidated) query.invalidate();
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
      open.stop();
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
function withUnits(
  branch: Branch | undefined,
  units: ReadonlyMap<string, Unit>,
  row: (unit: Unit, node: TreeNode) => TreeNode,
): Branch | undefined {
  const has = (page: GetTreeChildren200) => page.items.some((n) => units.has(n.id));
  if (!branch?.pages.some(has)) return branch;
  const fresh = (node: TreeNode) => {
    const unit = units.get(node.id);
    return unit ? row(unit, node) : node;
  };
  const pages = branch.pages.map((page) => (has(page) ? { ...page, items: page.items.map(fresh) } : page));
  return { ...branch, pages };
}

function withUnit(unit: Unit, node: TreeNode): TreeNode {
  if (!node.unit) return node;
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
