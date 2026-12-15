import type { Unit } from "../core/api/gen/contract.schemas";
import { same, shown, valueAt } from "../core/draft/draft";
import { useDrafts } from "../core/draft/drafts";
import { useT } from "../core/i18n/I18n";
import { useText } from "../core/i18n/useText";
import { Icon } from "../ui/Icon";
import type { EditSection } from "./EditSections";
import { FieldsBody, pathsOf } from "./FieldList";
import { entries, isReadOnly, type Entry, type FieldSchema } from "./schema";

interface Options {
  /** Консоль не пишет в устройство: разделы с его параметрами заперты целиком */
  shut?: boolean;
  /** Раздел → что написать вместо пустого значения */
  empty?: Readonly<Record<string, string>>;
  /** Поля без вкладки и группы — в раздел «Параметры» */
  rest?: boolean;
  /** Поля других разделов карточки: поля открыты сразу, и одно поле в двух местах путает */
  skip?: readonly string[];
}
const REST = "rest";
/** Разделы параметров схемы с этой вкладкой (x-ui-tab.key) — по группам x-ui-group. */
export function useSchemaSections(
  unit: Unit,
  schema: FieldSchema,
  tabKey: string,
  { shut, empty, rest, skip = [] }: Options = {},
) {
  const t = useT();
  const text = useText();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const groups = new Map<string, Entry[]>();
  for (const entry of entries(schema)) {
    const [, p] = entry;
    const group = p["x-ui-group"];
    const tab = p["x-ui-tab"];
    const isRest = rest && !tab && !group && !skip.includes(entry[0]);
    if (!isRest && (tab?.key !== tabKey || !group)) continue;
    const key = group?.key ?? group?.text ?? REST;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups].map(([key, fields]): EditSection => {
    // Главный переключатель раздела: в просмотре «Включить: выключено» читается как приказ, поэтому он — строка «Сейчас»
    const main = fields.find(([, p]) => p.type === "boolean" && text(p["x-label"]) === t("sections.mainSwitch"));
    const open = fields.filter(([, p]) => !isReadOnly(p));
    const locked = (shut || !open.length) && fields.some(([, p]) => p["x-dev"]);
    const path = ["properties", main?.[0] ?? ""];
    const value = shown(unit, draft, path);
    const state = t((value ?? main?.[1].default) === true ? "common.on" : "common.off");
    return {
      id: key,
      title: key === REST ? t("card.params") : text(fields[0]?.[1]["x-ui-group"]),
      sum: main ? state : t("sections.params", { n: fields.length }),
      mark: locked && (
        <span className="cs-lock" title={t("sections.locked")}>
          <Icon name="lock" />
        </span>
      ),
      edits: locked ? [] : pathsOf(open),
      body: (editing) => (
        <>
          {main && !editing && (
            <div className="cs-state">
              {t("sections.now")} <b>{state}</b>
              {!same(value, valueAt(unit, path)) && <span className="cs-chg">{t("sections.changed")}</span>}
            </div>
          )}
          {(editing || fields.length > (main ? 1 : 0)) && (
            <FieldsBody
              unit={unit}
              schema={schema}
              fields={editing ? fields : fields.filter((f) => f !== main)}
              editing={editing}
              empty={empty?.[key]}
              described
              defaults
            />
          )}
        </>
      ),
    };
  });
}
