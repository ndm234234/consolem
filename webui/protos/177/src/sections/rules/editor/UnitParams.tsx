import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { isRecord } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitsByIds } from "../../../core/units/lists";
import type { FieldSchema } from "../../../form/schema";
import { limitError, limitValues } from "../limits";
import { without, type UnitStep } from "../model";
import type { RuleWords } from "../words";
import type { StepContext } from "./context";
import { commandsOf, sameParams, type Param } from "./unitSpec";
import { useParamRefusal } from "./unitParamError";
import "./unit.css";

type Parameters = Readonly<Record<string, unknown>>;
interface Props extends Pick<StepContext, "content"> {
  step: UnitStep;
  values: Readonly<Record<string, unknown>>;
  words: RuleWords;
  onChange: (values: Record<string, unknown>) => void;
}
/** Столько единиц цели сравниваем: цель из тысяч единиц одним запросом не читают */
const MOST_UNITS = 100;

/** Параметры команды единицы: описание берётся у единиц цели, поля пишут params.parameters. */
export function UnitParams({ step, values, words, content, onChange }: Props) {
  const t = useT();
  const system = useSystem();
  const refusal = useParamRefusal();
  const operation = typeof values["operation"] === "string" ? values["operation"] : "";
  const uids = step.target
    ? words
        .devices(step.target, words.actionKinds(step.action))
        .map((u) => u.uid)
        .slice(0, MOST_UNITS)
    : [];
  const { data } = useQuery({
    queryKey: ["units", "ruleUnitCommands", uids],
    enabled: uids.length > 0 && operation !== "",
    staleTime: 10_000,
    queryFn: () => unitsByIds(uids, system.limits.idsMax),
  });
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  if (!data || data.length === 0 || operation === "") return null;
  const described = data.map((u) => commandsOf(u.properties["commands"]).find((c) => c.id === operation)?.params ?? []);
  const [params = []] = described;
  if (!described.every((p) => sameParams(p, params)))
    return <div className="sub rl-cond-sub">{t("rules.unit.differ")}</div>;
  if (params.length === 0) return null;

  const now: Parameters = isRecord(values["parameters"]) ? values["parameters"] : {};
  const rest = without(values, "parameters");
  const set = (key: string, value: string | number | undefined) => {
    const next = Object.entries({ ...now, [key]: value }).filter(
      ([k, v]) => v !== undefined && v !== "" && params.some((p) => p.key === k),
    );
    onChange(next.length > 0 ? { ...rest, parameters: Object.fromEntries(next) } : rest);
  };
  const index = content.steps.indexOf(step);
  return (
    <div className="rl-f rl-params un-params" role="group" aria-label={t("rules.unit.params")}>
      {params.map((p) => (
        <ParamField
          key={p.key}
          param={p}
          value={now[p.key]}
          refused={refusal && refusal.step === index && refusal.key === p.key ? refusal.reason : null}
          touched={seen.has(p.key)}
          onTouch={() => setSeen(new Set([...seen, p.key]))}
          onChange={(v) => set(p.key, v)}
        />
      ))}
    </div>
  );
}

interface FieldProps {
  param: Param;
  value: unknown;
  /** Причина отказа сервера (params.reason); null — отказа нет */
  refused: string | null;
  touched: boolean;
  onTouch: () => void;
  onChange: (value: string | number | undefined) => void;
}
const REASONS = ["unknown", "type", "range", "option", "required"] as const;

function ParamField({ param, value, refused, touched, onTouch, onChange }: FieldProps) {
  const t = useT();
  const id = useId();
  const { name, min, max, options } = param;
  const schema: FieldSchema = {
    type: "number",
    ...(min !== undefined && { minimum: min }),
    ...(max !== undefined && { maximum: max }),
  };
  const empty = value === undefined || value === "";
  const code = param.type === "number" ? limitError(schema, value) : null;
  const hint =
    param.type !== "number" || (min === undefined && max === undefined)
      ? ""
      : min === undefined
        ? t("rules.limit.hintMost", { max: max ?? "" })
        : max === undefined
          ? t("rules.unit.least", { min })
          : t("rules.limit.hint", { min, max });
  const reason = REASONS.find((r) => r === refused);
  const problem = reason
    ? t(`rules.unit.refused.${reason}`, { name })
    : refused !== null
      ? t("rules.unit.refused.other", { name })
      : code
        ? t(`rules.mf.err.${code}`, limitValues(schema))
        : param.required && empty && touched
          ? t("rules.unit.required")
          : "";
  const described = [hint && `${id}hint`, problem && `${id}err`].filter(Boolean).join(" ") || undefined;
  const common = {
    id,
    "aria-describedby": described,
    "aria-invalid": problem ? true : undefined,
    onBlur: onTouch,
  };
  return (
    <div className="un-row">
      <label htmlFor={id}>{name}</label>
      <div className="un-ctl">
        {options ? (
          <select
            {...common}
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value || undefined)}
          >
            <option value="">{t("rules.unit.noValue")}</option>
            {options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ) : param.type === "number" ? (
          <input
            {...common}
            type="number"
            step="any"
            min={min}
            max={max}
            value={typeof value === "number" ? value : ""}
            onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
          />
        ) : (
          <input
            {...common}
            type="text"
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value)}
          />
        )}
        {hint && (
          <div className="sub" id={`${id}hint`}>
            {hint}
          </div>
        )}
        {problem && (
          <div className="sub rl-err" role="alert" id={`${id}err`}>
            {problem}
          </div>
        )}
      </div>
    </div>
  );
}
