import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { listUnits } from "../core/api/gen/contract";
import type { AssistChange, AssistExport, AssistPlanItem } from "../core/api/gen/contract.schemas";
import { pointerPath } from "../core/draft/draft";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { timeText } from "../form/export/order";
import { asFields, type FieldSchema } from "../form/schema";
import { useFieldText } from "../form/useFieldText";
import { useValueText } from "../form/useValueText";
import type { Plan } from "./chat";
import { useUnapplied } from "./planEdits";
import { useInSelection } from "./planSelection";

interface Props {
  plan: Plan;
  items: readonly AssistPlanItem[];
}
/** План настройки: что изменится в объектах. */
export function PlanEntry({ plan, items }: Props) {
  const t = useT();
  const kinds = useKinds(plan.id, items);
  const drafted = useUnapplied(items);
  const inSelection = useInSelection(items);
  return (
    <div>
      <div className="asst-sum">{plan.summary}</div>
      {items.map(({ uid, name, changes }) => (
        <div key={uid}>
          <div className="asst-dev">{name}</div>
          {changes.map((c) => (
            <Change key={c.field} change={c} kind={kinds.get(uid)} />
          ))}
        </div>
      ))}
      {inSelection && <div className="asst-line">{t("asst.plan.inSelection")}</div>}
      {drafted && <div className="asst-line">{t("asst.plan.drafted")}</div>}
    </div>
  );
}

function Change({ change: { field, before, after, why }, kind }: { change: AssistChange; kind: string | undefined }) {
  const t = useT();
  const fieldText = useFieldText();
  const valueText = useValueText();
  const { kinds } = useSystem();
  const path = pointerPath(field);
  const own = path[0] === "properties" ? path.slice(1) : path;
  const schema = own.reduce<FieldSchema>(
    (s, key) => s.properties?.[key] ?? {},
    asFields(kinds.get(kind ?? "")?.schema),
  );
  const label = field === "/name" ? t("card.name") : fieldText.label(own.at(-1) ?? field, schema);
  // Секрет: сервер называет только его номер
  const show = (v: unknown) => (schema.writeOnly ? (typeof v === "string" ? v : "—") : valueText(schema, v));
  return <div className="asst-chg">{t("asst.plan.change", { label, from: show(before), to: show(after), why })}</div>;
}

/** Виды объектов плана: по ним известны подписи полей. */
function useKinds(planId: string, items: readonly AssistPlanItem[]): ReadonlyMap<string, string> {
  const { limits } = useSystem();
  const { data } = useQuery({
    queryKey: ["names", "assist", planId],
    staleTime: Infinity,
    queryFn: async () => {
      const uids = items.map((i) => i.uid);
      const found: [string, string][] = [];
      for (let i = 0; i < uids.length; i += limits.idsMax) {
        const page = await listUnits({ ids: uids.slice(i, i + limits.idsMax).join(","), limit: limits.idsMax });
        found.push(...page.items.map((u): [string, string] => [u.uid, u.kind]));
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
      {plan.summary && <div className="asst-sum">{plan.summary}</div>}
      <div className="asst-dev">{t("asst.order.cameras", { n: cameras.length })}</div>
      <div className="asst-chg">
        {[t(`asst.order.${mode}`), when, format.toUpperCase()].filter(Boolean).join(" · ")}
      </div>
      <div className="asst-note">{t(can("createExport") ? "asst.order.note" : "asst.order.none")}</div>
    </div>
  );
}
