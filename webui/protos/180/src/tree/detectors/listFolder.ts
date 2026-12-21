import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { useDomainChoice, useDomains } from "../../core/domain/domain";
import { keep, useKept } from "../../core/kept";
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

/** Папка, до которой сужен список детекторов. Её держит адрес: ссылка, «Назад» и другой срез открывают ту же. */
interface ListFolder {
  /** uid папки или «Без папки» домена */
  id: string;
  name: string;
  /** В ней есть подпапки */
  nested: boolean;
  /** Её принёс адрес: другой срез или ссылка, а не выбор в фильтре */
  opened: boolean;
}

const isNone = (id: string | undefined) => id !== undefined && groupPlace(id)?.group === "nofolder";

/** Папка списка. Открыт детектор — та, из списка которой его открыли; null — вся система. */
export function useListFolder(): ListFolder | null {
  const system = useSystem();
  const node = useNav((s) => s.place.node);
  const on = useNav((s) => s.place.slice) === "det";
  const domain = useDomainChoice();
  const domains = useDomains().data;
  const folders = useFolders(on);
  const [at] = useKept(AT, "");
  const [chosen] = useKept(CHOSEN, "");
  const here = node !== undefined && (folders.get(node) !== undefined || isNone(node));
  const unit = useQuery({ ...unitQuery(node ?? ""), enabled: on && node !== undefined && !here }).data;
  if (!on) return null;
  // Домен и сервер папку не помнят: их список — целиком
  const home =
    node === undefined ||
    domains?.some((d) => d.uid === node) === true ||
    (unit !== undefined && isOf(system, unit.kind, "vms.server/1"));
  const id = here ? node : home ? "" : at;
  const folder = folders.get(id);
  // В рельсе выбрали другой домен: папка не из него
  const owner = folder?.domainId ?? groupPlace(id)?.ownerId;
  if (!owner || (domain !== null && owner !== domain)) return null;
  return { id, name: folder?.name ?? "", nested: folders.nested(id).length > 1, opened: chosen !== id };
}

/** Открыть список детекторов: папку или, без неё, всю систему. */
export function useListGo() {
  const go = useNav((s) => s.go);
  const place = useNav((s) => s.place);
  const chosen = useDomainChoice();
  const first = useDomains().data?.[0]?.uid;
  return useCallback(
    (folder: string, how?: { link: boolean }) => {
      const node = folder || chosen || first;
      go(node ? nodePlace(place, node) : { ...place, app: "hw" }, how);
    },
    [go, place, chosen, first],
  );
}

/** Фильтр изменил человек: папка теперь — его выбор, строка о ней не выделена. */
export const takeFolder = (id: string) => keep(CHOSEN, id);

/** Человек только что пришёл на срез: строка о папке вспыхнет один раз. */
export const useFresh = () => useKept(FRESH, true);

/** Запомнить папку списка: к ней вернёт карточка детектора. */
export function useKeepListFolder(id: string) {
  useEffect(() => keep(AT, id), [id]);
}

/** Прийти на срез с другого: та же папка — список прежний, другая — вид, поиск и фильтр прошлой её не прячут. */
export function useArrive() {
  const [at] = useKept(AT, "");
  return (folder: string) => {
    keep(CHOSEN, "");
    keep(FRESH, true);
    if (folder === at) return;
    chooseKind(null);
    keep(`${LIST}.q`, "");
    keep(`${LIST}.filter`, {});
    keep(`${LIST}.page`, 1);
  };
}
