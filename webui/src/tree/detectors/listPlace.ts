import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { ApiError } from "../../core/api/problem";
import { useDomainChoice, useDomains } from "../../core/domain/domain";
import { keep, keptNow, useKept } from "../../core/kept";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { nodePlace } from "../../core/nav/usualTab";
import { groupPlace } from "../../core/units/group";
import { unitQuery } from "../../core/units/queries";
import { useFolders } from "../../core/units/useFolders";
import { chooseKind } from "./kindChoice";

/** Имя списка: под ним живут поиск, фильтр и страница. */
export const LIST = "dets";
const AT = `${LIST}.at`;
const CHOSEN = `${LIST}.chosen`;
const FRESH = `${LIST}.fresh`;
const LEFT = `${LIST}.left`;
const NONE: readonly string[] = [];

/** Место, до которого сужен список детекторов. Его держит адрес: ссылка, «Назад» и другой срез открывают то же. */
export interface ListPlace {
  of: "folder" | "server";
  /** uid папки или сервера, «Без папки» домена */
  id: string;
  name: string;
  /** В папке есть подпапки */
  nested: boolean;
  /** Его принёс адрес: другой срез, путь в шапке или ссылка, а не выбор в фильтре */
  opened: boolean;
}
type Found = Omit<ListPlace, "opened" | "of"> & { of: ListPlace["of"] | "domain"; domainId: string | null | undefined };

/**
 * Чей список открывает этот объект: домен — всей системы, папка и сервер — свой.
 * null — это не место, его удалили или ещё не прочитали; undefined — это папка, но среди прочитанных папок её нет.
 */
export function usePlaceAt(id: string, on: boolean): Found | null | undefined {
  const system = useSystem();
  const folders = useFolders(on);
  const domain = useDomains().data?.find((d) => d.uid === id);
  const group = groupPlace(id);
  const folder = folders.get(id);
  // Домен и папка уже прочитаны: список не уходит с экрана, пока читают сам объект
  const known = id === "" || domain !== undefined || group !== null || folder !== undefined;
  const { data: unit, error } = useQuery({ ...unitQuery(id), enabled: on && !known });
  if (domain) return found("domain", domain);
  if (group) return group.group === "nofolder" ? found("folder", { uid: id, name: "", domainId: group.ownerId }) : null;
  if (folder) return found("folder", folder, folders.nested(id).length > 1);
  if (!unit || (error instanceof ApiError && error.status === 404)) return null;
  const is = (profile: string) => isOf(system, unit.kind, profile);
  if (is("core.folder/1")) return undefined;
  return is("vms.server/1") ? found("server", unit) : is("core.domain/1") ? found("domain", unit) : null;
}
const found = (of: Found["of"], { uid, name, domainId }: Pick<Unit, "uid" | "name" | "domainId">, nested = false) => ({
  of,
  id: uid,
  name,
  nested,
  domainId,
});

/** Место списка. Открыт детектор — то, из списка которого его открыли; null — вся система, undefined — ещё не известно. */
export function useListPlace(): ListPlace | null | undefined {
  const node = useNav((s) => s.place.node);
  const on = useNav((s) => s.place.slice) === "det";
  const domain = useDomainChoice();
  const [at] = useKept(AT, "");
  const [chosen] = useKept(CHOSEN, NONE);
  const here = usePlaceAt(node ?? "", on);
  const before = usePlaceAt(here === null ? at : "", on);
  if (!on || node === undefined) return null;
  const place = here === null ? before : here;
  if (place === undefined) return undefined;
  // В рельсе выбрали другой домен: место не из него
  if (!place || place.of === "domain" || (domain !== null && place.domainId !== domain)) return null;
  const { of, id, name, nested } = place;
  return { of, id, name, nested, opened: !chosen.includes(id) };
}

/** Папка или сервер, чей список открыт за карточкой детектора; "" — вся система. */
export const listPlaceId = () => keptNow(AT, "");

/** Открыть список детекторов: папку, сервер или, без них, всю систему. */
export function useListGo() {
  const go = useNav((s) => s.go);
  const place = useNav((s) => s.place);
  const chosen = useDomainChoice();
  const first = useDomains().data?.[0]?.uid;
  return useCallback(
    (id: string, how?: { link: boolean }) => {
      const node = id || chosen || first;
      go(node ? nodePlace(place, node) : { ...place, app: "hw" }, how);
    },
    [go, place, chosen, first],
  );
}

/** Выбрать вид: список — с первой страницы. */
export function pickKind(kind: string | null) {
  chooseKind(kind);
  keep(`${LIST}.page`, 1);
}

/** Открыть список вида: место списка остаётся. */
export function useKindGo() {
  const at = useListPlace();
  const id = at === undefined ? undefined : (at?.id ?? "");
  const goList = useListGo();
  return useCallback(
    (kind: string | null) => {
      pickKind(kind);
      if (id !== undefined) goList(id);
    },
    [id, goList],
  );
}

/** Фильтр изменил человек: место теперь — его выбор, строка о нём не выделена и больше не вспыхнет. */
export function useTakePlace() {
  const [chosen, setChosen] = useKept(CHOSEN, NONE);
  return (id: string) => {
    keep(FRESH, false);
    setChosen([...new Set([...chosen, id])]);
  };
}

/** Человек только что пришёл на срез: строка о месте вспыхнет один раз. */
export const useFresh = () => useKept(FRESH, true);

/** Запомнить место списка: к нему вернёт карточка детектора. */
export function useKeepListPlace(at: ListPlace | null | undefined) {
  const { ready, error, retry } = useFolders();
  const id = at === undefined ? undefined : (at?.id ?? "");
  useEffect(() => {
    if (id !== undefined) keep(AT, id);
  }, [id]);
  // Папки прочитаны, а открытой среди них нет: её создали только что
  const lost = at === undefined && ready && !error;
  useEffect(() => {
    if (lost) retry();
  }, [lost, retry]);
}

/** Переход между срезами: что станет со списком детекторов. */
export function useSliceMoves() {
  const [at] = useKept(AT, "");
  const [left] = useKept(LEFT, "");
  /** Прийти на срез: то же место — список прежний, другое — вид, поиск и фильтр прошлого его не прячут. */
  const arrive = (id: string) => {
    keep(CHOSEN, NONE);
    keep(FRESH, true);
    if (id === at) return;
    keep(AT, id);
    chooseKind(null);
    keep(`${LIST}.q`, "");
    keep(`${LIST}.filter`, {});
    keep(`${LIST}.page`, 1);
  };
  return {
    arrive,
    /** Прийти с открытым детектором. С ним же и ушли — список прежний; его открыли на другом срезе — списка у него нет. */
    arriveWith: (detector: string) => {
      if (detector !== left) arrive("");
    },
    /** Уйти со среза: что было открыто. */
    leave: (node: string) => keep(LEFT, node),
  };
}
