import { compareText } from "../../../core/i18n/compare";
import type { RuleCheck } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { useWord } from "../../../core/i18n/useWord";
import { asFields, type FieldSchema } from "../../../form/schema";
import { sourceFits, without } from "../model";
import { IconButton, NumberInput } from "../parts";
import { useReference } from "../queries";
import { useUnitsOf } from "../useUnitsOf";
import type { StepContext } from "./context";
import { TargetButton } from "./TargetButton";

const DEPTH = 120;
type Props = StepContext & { step: RuleCheck; onChange: (step: RuleCheck) => void };

/** «Проверить и разветвить»: что, у кого и с какими параметрами. */
export function CheckFields({ step, onChange, content, words }: Props) {
  const t = useT();
  const text = useText();
  const word = useWord();
  const checks = useReference()?.ruleChecks ?? [];
  const desc = checks.find((c) => c.what === step.what);
  const fields = desc?.fields ?? [];
  const label = (what: string) => word(`rules.check.${what}`, what);
  const setWhat = (what: string) => {
    const next = checks.find((c) => c.what === what);
    const { control, target, yes, no, depthSec = DEPTH, params = {} } = step;
    const kept = Object.entries(params).filter(([id]) => next?.fields?.some((f) => f.id === id));
    onChange({
      control,
      target,
      yes,
      no,
      what,
      ...(next?.depth && { depthSec }),
      ...(kept.length > 0 && { params: Object.fromEntries(kept) }),
    });
  };
  const setParam = (id: string, value: unknown) => {
    const rest = without(step.params ?? {}, id);
    onChange({ ...step, params: value === undefined ? rest : { ...rest, [id]: value } });
  };
  const unknown = Object.entries(step.params ?? {}).filter(([id]) => desc && !fields.some((f) => f.id === id));
  return (
    <>
      <div className="rl-f">
        <select aria-label={t("rules.check.what")} value={step.what} onChange={(e) => setWhat(e.target.value)}>
          {checks.map((c) => (
            <option key={c.what} value={c.what}>
              {label(c.what)}
            </option>
          ))}
          {!desc && <option value={step.what}>{t("rules.absent", { name: label(step.what) })}</option>}
        </select>
      </div>
      <TargetButton
        target={step.target}
        kinds={words.checkKinds(step.what)}
        words={words}
        use="then"
        fromEvent={sourceFits(content, words.checkKinds(step.what), words.eventKinds)}
        onChange={(target) => onChange({ ...step, target })}
      />
      {fields.map((f) => {
        const schema = asFields(f.schema);
        const name = text(schema["x-label"]) || f.id;
        return (
          <div className="rl-f rl-dflt" key={f.id}>
            {name}{" "}
            <ParamField
              label={name}
              schema={schema}
              optional={f.optional ?? false}
              value={step.params?.[f.id]}
              onChange={(v) => setParam(f.id, v)}
            />
          </div>
        );
      })}
      {unknown.map(([id, v]) => (
        <div className="rl-f rl-dflt" key={id}>
          {t("rules.absent", { name: `${id} «${String(v)}»` })}{" "}
          <IconButton icon="x" label={t("rules.remove")} onClick={() => setParam(id, undefined)} />
        </div>
      ))}
      {desc?.depth && (
        <div className="rl-f rl-dflt">
          {t("rules.lastSec")}{" "}
          <NumberInput
            label={t("rules.seconds")}
            min={1}
            max={86400}
            free
            value={step.depthSec ?? DEPTH}
            onChange={(depthSec) => onChange({ ...step, depthSec })}
          />{" "}
          {t("rules.sec")}
        </div>
      )}
    </>
  );
}

interface ParamProps {
  label: string;
  schema: FieldSchema;
  optional: boolean;
  value: unknown;
  onChange: (value: unknown) => void;
}
const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
function ParamField({ label, schema, optional, value, onChange }: ParamProps) {
  const t = useT();
  const text = useText();
  const ref = schema["x-ref"];
  const { units } = useUnitsOf(ref ?? null);
  const now = str(value);
  const isNumber = schema.type === "integer" || schema.type === "number";
  if (!ref && !schema.enum)
    return (
      <input
        type={isNumber ? "number" : "text"}
        aria-label={label}
        value={now}
        onChange={(e) => {
          const typed = e.target.value;
          onChange(typed === "" ? undefined : isNumber ? Number(typed) : typed);
        }}
      />
    );
  const empty = ref?.implements?.includes("vms.archive/1") ? t("rules.check.anyArchive") : t("rules.check.unset");
  const options = ref
    ? units.map((u) => [u.uid, u.name] as const).sort((a, b) => compareText(a[1], b[1]))
    : (schema.enum ?? []).map((v) => [String(v), text(schema["x-enum-labels"]?.[String(v)]) || String(v)] as const);
  return (
    <select aria-label={label} value={now} onChange={(e) => onChange(e.target.value || undefined)}>
      {(optional || now === "" || ref) && <option value="">{optional ? empty : t("rules.pickOne")}</option>}
      {now !== "" && !options.some(([id]) => id === now) && <option value={now}>{now}</option>}
      {options.map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  );
}
