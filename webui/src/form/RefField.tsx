import { Combobox } from "@base-ui/react/combobox";
import { keepPreviousData, queryOptions, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { fullName } from "../core/kinds/packages";
import type { System } from "../core/kinds/system";
import { useSystem } from "../core/kinds/SystemProvider";
import { findUnits, unitsByIds } from "../core/units/lists";
import { namesKey, type Named } from "../core/units/liveNames";
import { Icon } from "../ui/Icon";
import type { FieldSchema } from "./schema";
import { refOf } from "./schema";

interface Choice {
  uid: string;
  name: string;
}
interface Props {
  schema: FieldSchema;
  id: string;
  /** uid выбранных; у одиночного — не больше одного */
  value: string[];
  multiple: boolean;
  bad: boolean;
  /** Что написано, пока ничего не выбрано */
  empty?: string;
  className?: string;
  /** Имя поля без подписи */
  label?: string;
  /** Чем назвать выбранный объект, которого больше нет; без него — uid */
  gone?: string;
  /** Пустым поле не бывает */
  required?: boolean;
  /** Канал назвать вместе с его устройством: «Канал 1 · Dahua NVR»; `all` — так назвать каждый объект списка */
  owners?: boolean | "all";
  self: { uid: string; domainId: string | null } | null;
  /** Выбранные uid и те из объектов, что уже прочитаны списком */
  onChange: (value: string[], units: readonly Unit[]) => void;
}

/** Объектов больше — вместо списка поле с поиском по серверу */
const SHORT = 200;

/** Ссылка на объекты x-ref: одна страница перечня списком; не поместился — поиск по серверу. */
export function RefField({
  schema,
  id,
  value,
  multiple,
  bad,
  empty = "—",
  required = false,
  owners = false,
  className = "",
  label,
  gone,
  self,
  onChange: onPick,
}: Props) {
  const t = useT();
  const system = useSystem();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const q = useDeferredValue(typed.trim());
  const ref = refOf(schema);
  const found = useQuery({
    queryKey: ["ref", ref, self?.domainId, q],
    enabled: open || !multiple,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    queryFn: ({ signal }) =>
      findUnits(
        {
          ...(ref?.implements && { implements: ref.implements.join(",") }),
          ...(ref?.kinds && { kind: ref.kinds.join(",") }),
          ...(ref?.scope === "domain" && self?.domainId && { domainId: self.domainId }),
          ...(q && { q }),
        },
        SHORT + 1,
        signal,
      ),
  });
  const onChange = (next: string[]) => onPick(next, found.data?.filter((u) => next.includes(u.uid)) ?? []);
  const names = useNames(value);
  const chosen: Choice[] = value.map((uid) => ({ uid, name: names.get(uid) ?? gone ?? uid }));
  const owned = owners ? (found.data ?? []).filter((u) => owners === "all" || u.kind === "channel") : [];
  const ownerNames = useNames([...new Set(owned.flatMap((u) => u.parentId ?? []))]);
  const ownerOf = (u: Unit) => (owned.includes(u) ? ownerNames.get(u.parentId ?? "") : undefined);
  const isOwn = (u: { domainId?: string | null }) => !!self && u.domainId === self.domainId;
  // Нераспределённый сервер ещё не в домене
  const list = (found.data?.slice(0, SHORT) ?? [])
    .filter((u) => u.uid !== self?.uid && !(ref?.scope === "domain" && u.properties["allocated"] === false))
    // Свой домен — первым
    .toSorted((a, b) => Number(isOwn(b)) - Number(isOwn(a)))
    .map((u) => ({ uid: u.uid, name: [fullName(system, u), ownerOf(u)].filter(Boolean).join(" · ") }));
  const common = {
    items: list,
    filter: null,
    open,
    onOpenChange: setOpen,
    onInputValueChange: setTyped,
    itemToStringLabel: (c: Choice) => c.name,
    isItemEqualToValue: (a: Choice, b: Choice) => a.uid === b.uid,
  };
  const popup = (
    <Combobox.Portal>
      <Combobox.Positioner sideOffset={4} style={{ zIndex: 70 }}>
        <Combobox.Popup className="cbx" style={{ position: "static", width: "var(--anchor-width)" }}>
          <Combobox.Input className="cbx-q" placeholder={t("ui.searchInList")} />
          <Combobox.Empty className="cbx-n">
            {found.isFetching ? t("common.loading") : t("common.nothing")}
          </Combobox.Empty>
          <Combobox.List className="cbx-l">
            {(c: Choice) => (
              <Combobox.Item key={c.uid} value={c} className="cbx-o">
                {c.name}
              </Combobox.Item>
            )}
          </Combobox.List>
        </Combobox.Popup>
      </Combobox.Positioner>
    </Combobox.Portal>
  );
  const trigger = (
    <Combobox.Trigger id={id} aria-label={label} className={bad ? "dev-tpl-btn bad sf-bad" : "dev-tpl-btn"}>
      <span className="dev-tpl-val">{chosen.map((c) => c.name).join(", ") || empty}</span>
    </Combobox.Trigger>
  );
  if (!multiple && (found.data?.length ?? 0) <= SHORT && !q)
    return (
      <select
        id={id}
        aria-label={label}
        className={[className, bad && "bad sf-bad"].filter(Boolean).join(" ") || undefined}
        value={value[0] ?? ""}
        onChange={(e) => onChange(e.target.value ? [e.target.value] : [])}
      >
        {!(required && value.length) && <option value="">{empty}</option>}
        {[...list, ...chosen.filter((c) => !list.some((x) => x.uid === c.uid))].map((c) => (
          <option key={c.uid} value={c.uid}>
            {c.name}
          </option>
        ))}
      </select>
    );
  if (multiple)
    return (
      <Combobox.Root
        {...common}
        multiple
        value={chosen}
        onValueChange={(next: Choice[]) => {
          onChange(next.map((c) => c.uid));
        }}
      >
        {trigger}
        {popup}
      </Combobox.Root>
    );
  return (
    <div className="gb-in">
      <Combobox.Root
        {...common}
        value={chosen[0] ?? null}
        onValueChange={(next: Choice | null) => {
          onChange(next ? [next.uid] : []);
        }}
      >
        {trigger}
        {popup}
      </Combobox.Root>
      {value.length > 0 && !required && (
        <button
          type="button"
          className="btn s"
          aria-label={t("common.clear")}
          onClick={() => {
            onChange([]);
          }}
        >
          <Icon name="x" />
        </button>
      )}
    </div>
  );
}

/** Запрос имён: useNames, а вне отрисовки — client.query */
export const namesQuery = (system: System, uids: readonly string[]) =>
  queryOptions({
    queryKey: namesKey(uids),
    staleTime: 60_000,
    queryFn: async (): Promise<Named> =>
      (await unitsByIds([...new Set(uids)], system.limits.idsMax)).map((u) => [u.uid, fullName(system, u), u.kind]),
  });
/** Имена объектов по uid; чего нет или не видно — нет и в ответе. */
export function useNames(uids: string[]): ReadonlyMap<string, string> {
  const system = useSystem();
  const { data } = useQuery({
    ...namesQuery(system, uids),
    enabled: uids.join(",") !== "",
    placeholderData: keepPreviousData,
  });
  return namesOf(data);
}
export const namesOf = (data: Named = []): ReadonlyMap<string, string> =>
  new Map(data.map(([uid, name]) => [uid, name]));
