import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { listUnits } from "../core/api/gen/contract";
import type { AssistChange, AssistExport, AssistPlanItem, Unit } from "../core/api/gen/contract.schemas";
import { pointerPath } from "../core/draft/draft";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { timeText } from "../form/export/order";
import { isRecordMode, modeWord } from "../form/storage/recording";
import { asFields, type FieldSchema } from "../form/schema";
import { useFieldText } from "../form/useFieldText";
import { useValueText } from "../form/useValueText";
import type { Plan } from "./chat";
import { MarkdownText } from "./MarkdownText";
import { useUnapplied } from "./planEdits";
import { useInSelection } from "./planSelection";

interface Props {
  plan: Plan;
  items: readonly AssistPlanItem[];
}
/** План настройки: что изменится в объектах. */
export function PlanEntry({ plan, items }: Props) {
  const t = useT();
  const units = usePlanUnits(plan.id, items);
  const drafted = useUnapplied(items);
  const inSelection = useInSelection(items);
  return (
    <div>
      {plan.summary && (
        <div className="asst-sum">
          <MarkdownText text={plan.summary} />
        </div>
      )}
      {items.map(({ uid, name, changes }) => (
        <div key={uid}>
          <div className="asst-dev">{name}</div>
          {changes.map((c) => (
            <Change key={c.field} change={c} unit={units.get(uid)} archive={archiveAfter(changes)} />
          ))}
        </div>
      ))}
      {inSelection && <div className="asst-line">{t("asst.plan.inSelection")}</div>}
      {drafted && <div className="asst-line">{t("asst.plan.drafted")}</div>}
    </div>
  );
}

type PlanUnit = Pick<Unit, "kind" | "properties">;
/** Хранилище камеры по плану; план его не меняет — undefined. */
const archiveAfter = (changes: readonly AssistChange[]) =>
  changes.find((c) => c.field === "/properties/archiveId")?.after;

interface ChangeProps {
  change: AssistChange;
  unit: PlanUnit | undefined;
  archive: unknown;
}
function Change({ change: { field, before, after, why }, unit, archive }: ChangeProps) {
  const t = useT();
  const fieldText = useFieldText();
  const valueText = useValueText();
  const { kinds } = useSystem();
  const path = pointerPath(field);
  const own = path[0] === "properties" ? path.slice(1) : path;
  const schema = own.reduce<FieldSchema>(
    (s, key) => s.properties?.[key] ?? {},
    asFields(kinds.get(unit?.kind ?? "")?.schema),
  );
  const label = field === "/name" ? t("card.name") : fieldText.label(own.at(-1) ?? field, schema);
  // Секрет: сервер называет только его номер
  const show = (v: unknown) => (schema.writeOnly ? (typeof v === "string" ? v : "—") : valueText(schema, v));
  const now = unit?.properties["archiveId"];
  const mode = field === "/properties/recordMode";
  const said = (v: unknown, stored: boolean) => (mode && isRecordMode(v) ? t(modeWord(v, stored)) : show(v));
  const to = said(after, !!(archive === undefined ? now : archive));
  return <div className="asst-chg">{t("asst.plan.change", { label, from: said(before, !!now), to, why })}</div>;
}

/** Объекты плана: по виду известны подписи полей, по хранилищу — смысл режима записи. */
function usePlanUnits(planId: string, items: readonly AssistPlanItem[]): ReadonlyMap<string, PlanUnit> {
  const { limits } = useSystem();
  const { data } = useQuery({
    queryKey: ["names", "assist", planId],
    staleTime: Infinity,
    queryFn: async () => {
      const uids = items.map((i) => i.uid);
      const found: [string, PlanUnit][] = [];
      for (let i = 0; i < uids.length; i += limits.idsMax) {
        const page = await listUnits({ ids: uids.slice(i, i + limits.idsMax).join(","), limit: limits.idsMax });
        found.push(...page.items.map((u): [string, PlanUnit] => [u.uid, u]));
      }
      return found;
    },
  });
  return new Map(data);
}

/** План выгрузки: заказ открывается в окне. */
export function OrderEntry({ plan, order }: { plan: Plan; order: AssistExport }) {
  const t = useT();
  const { can } = useSystem();
  const intl = useIntl();
  const { mode, source, at, periods, format, cameras } = order;
  const period = periods?.[0];
  const when =
    source === "live"
      ? t("asst.order.now")
      : at !== undefined
        ? timeText(Date.parse(at))
        : period
          ? `${timeText(Date.parse(period.from))}–${intl.formatTime(period.to, { timeStyle: "medium" })}`
          : "";
  return (
    <div>
      {plan.summary && (
        <div className="asst-sum">
          <MarkdownText text={plan.summary} />
        </div>
      )}
      <div className="asst-dev">{t("asst.order.cameras", { n: cameras.length })}</div>
      <div className="asst-chg">
        {[t(`asst.order.${mode}`), when, format.toUpperCase()].filter(Boolean).join(" · ")}
      </div>
      <div className="asst-note">{t(can("createExport") ? "asst.order.note" : "asst.order.none")}</div>
    </div>
  );
}
