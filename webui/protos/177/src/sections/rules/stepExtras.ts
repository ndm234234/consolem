import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useWord } from "../../core/i18n/useWord";
import { useSystem } from "../../core/kinds/SystemProvider";
import type { FieldSchema } from "../../form/schema";
import { useValueText } from "../../form/useValueText";
import { useQuery } from "@tanstack/react-query";
import { listUnits } from "../../core/api/gen/contract";
import { isRecord } from "../../core/draft/draft";
import { commandsOf } from "./editor/unitSpec";
import { declaredFields } from "./limits";
import { isUnitStep } from "./model";
import { useReference } from "./queries";
import { extraParams, STEPS } from "./stepTable";
import { stepKey, type Action } from "./stepWords";

interface Names {
  unit: (uid: string) => string;
  role: (id: string) => string;
  schedule: (id: string) => string;
  valueOf: (s: Action, name: string, v: string) => string;
  endEvents: (v: unknown) => string;
}
// Те же имена скрывает журнал сервера (AUDIT_HIDE в api/server.js)
const SECRET = /pass(word)?|secret|token|apikey|api_key|private|credential|authorization|cookie|headers/i;
/** В теле веб-запроса тоже бывает ключ доступа, а сводку видно в списке правил */
const isSecret = (key: string, id: string, schema: FieldSchema | undefined) =>
  !!schema?.writeOnly || SECRET.test(id) || (key === "net.http" && id === "body");
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

/** Заполненные параметры действия, для которых нет своих слов: «Кадров в секунду: 12». */
export function useStepExtras({ unit, role, schedule, valueOf, endEvents }: Names) {
  const t = useT();
  const text = useText();
  const word = useWord();
  const valueText = useValueText();
  const { kinds } = useSystem();
  const reference = useReference();
  // Подписи параметров команд единиц СКУД: «операция/ключ» → name (прототип 177, F251)
  const unitKinds = [...kinds.values()].filter((k) => k.actions?.some((a) => a.id === "unit")).map((k) => k.kind);
  const { data: unitUnits } = useQuery({
    queryKey: ["units", "ruleUnitParamNames", unitKinds],
    enabled: unitKinds.length > 0,
    staleTime: 60_000,
    queryFn: async () => (await listUnits({ kind: unitKinds.join(","), limit: 1000 })).items,
  });
  const paramNames = new Map(
    (unitUnits ?? []).flatMap((u) =>
      commandsOf(u.properties["commands"]).flatMap((c) =>
        c.params.map((p): [string, string] => [`${c.id}/${p.key}`, p.name]),
      ),
    ),
  );

  const extras = (s: Action, fill: (s: string) => string = (x) => x): string[] => {
    const key = stepKey(s);
    const declared = new Map(declaredFields(kinds, reference, s, undefined));
    const labelOf = (id: string, schema: FieldSchema) => {
      // Как в форме: ParamGrid
      if (id === "scheduleId") return t("rules.cond.time");
      const own = word(`rules.param.${key}.${id}`, word(`rules.param.${id}`, ""));
      // Как в форме: у действий, которые консоль знает, подпись своя, у остальных — от системы
      return (STEPS[key] ? own || text(schema["x-label"]) : text(schema["x-label"]) || own) || id;
    };
    const valueIn = (id: string, schema: FieldSchema, v: unknown): string => {
      if (isSecret(key, id, schema)) return t("rules.rest.secret");
      if (id === "endEvents") return endEvents(v);
      if (typeof v !== "string") return valueText(schema, v);
      if (id === "roleId") return role(v);
      if (id === "scheduleId") return schedule(v);
      if (id === "operation") return word(`unit.op.${v}`, v);
      if (schema.enum) return valueOf(s, id, v);
      return UUID.test(v) ? unit(v) : `«${fill(v)}»`;
    };
    return extraParams(key, isUnitStep(s) ? s.params : s).map(([id, v]) => {
      if (key === "unit" && id === "parameters" && isRecord(v) && isUnitStep(s)) {
        const op = typeof s.params["operation"] === "string" ? s.params["operation"] : "";
        return Object.entries(v)
          .map(([k, x]) => t("rules.unit.sumParam", { name: paramNames.get(`${op}/${k}`) ?? k, value: String(x) }))
          .join("; ");
      }
      const schema = declared.get(id) ?? {};
      return t("rules.rest.param", { label: labelOf(id, schema), value: valueIn(id, schema, v) });
    });
  };
  /** Значение параметра не показывают: ни словами, ни в подсказке плана */
  const hidden = (s: Action, id: string) =>
    isSecret(stepKey(s), id, declaredFields(kinds, reference, s, undefined).find(([x]) => x === id)?.[1]);
  return { extras, hidden };
}
