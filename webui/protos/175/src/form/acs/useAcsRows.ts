import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { isRecord } from "../../core/draft/draft";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitsQuery } from "../../core/units/lists";

/** Строка таблицы объектов СКУД. */
export interface AcsRow {
  id: string;
  unit: Unit;
  name: string;
  /** Вид словами */
  type: string;
  /** Шаблон словами */
  template: string;
  address: string;
  /** Верхний объект системы СКУД */
  system: string;
  systemId: string;
  vendor: string;
  model: string;
  state: "run" | "nosignal" | "off";
  cameras: string[];
  /** uid предков по порядку, от верхнего; не только из СКУД */
  up: string[];
}

const KNOWN = ["acfa", "acfa_sensor", "acfa_lock", "acfa_fence", "acfa_zone", "acfa_zonegroup"] as const;
const known = (kind: string): kind is (typeof KNOWN)[number] => KNOWN.some((k) => k === kind);
const text = (x: unknown) => (typeof x === "string" ? x : "");

/** Все объекты СКУД домена по виду, страницами; строки собраны по parentId. Пока читаются — rows undefined. */
export function useAcsRows(domainId: string) {
  const t = useT();
  const words = useText();
  const { kinds } = useSystem();
  const read = useQuery(unitsQuery({ implements: "vms.acs/1", ...(domainId && { domainId }) }));
  const rows = useMemo(() => {
    const list = read.data;
    if (!list) return undefined;
    const byId = new Map(list.map((u) => [u.uid, u]));
    const top = (u: Unit): Unit => {
      const parent = u.parentId ? byId.get(u.parentId) : undefined;
      return parent ? top(parent) : u;
    };
    const chain = (u: Unit): string[] => {
      const parent = u.parentId ? byId.get(u.parentId) : undefined;
      return u.parentId ? [...(parent ? chain(parent) : []), u.parentId] : [];
    };
    return list.map((u): AcsRow => {
      const root = top(u);
      const options: unknown = root.properties["unitOptions"];
      const template: unknown = Array.isArray(options)
        ? (options as unknown[]).find(
            (x) => isRecord(x) && x["model"] === u.properties["model"] && x["type"] === u.kind,
          )
        : undefined;
      const cameras: unknown = u.properties["cameras"];
      return {
        id: u.uid,
        unit: u,
        name: u.name,
        type: known(u.kind) ? t(`acs.kind.${u.kind}` as MessageKey) : words(kinds.get(u.kind)?.label) || u.kind,
        template: isRecord(template) ? text(template["name"]) || text(template["model"]) : "",
        address: text(u.properties["path"]) || text(u.properties["ip"]),
        system: root.name,
        systemId: root.uid,
        vendor: text(root.properties["vendor"]),
        model: text(root.properties["model"]),
        state: u.properties["enabled"] === false ? "off" : u.status?.link === "offline" ? "nosignal" : "run",
        cameras: Array.isArray(cameras) ? cameras.filter((c): c is string => typeof c === "string") : [],
        up: chain(u),
      };
    });
  }, [read.data, t, words, kinds]);
  return { rows, error: read.error };
}
