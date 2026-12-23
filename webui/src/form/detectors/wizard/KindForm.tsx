import { useId } from "react";
import { isRecord, same } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { useFieldText } from "../../useFieldText";
import { Field, Switch } from "../../Field";
import type { FieldSchema } from "../../schema";
import { Icon } from "../../../ui/Icon";
import { RuleFields } from "../RuleFields";
import { Help, Section } from "../rows";
import { useNoDecoder } from "../useNoDecoder";
import { toast } from "../../../ui/toasts";
import { dropFieldError, editWizard, useWizard, type WizardDraft } from "./draft";
import { ALL_CHOSEN, byDefault, formOf, isMask, isShown, LATER, maskParts } from "./kindFields";
import type { Choice } from "./plan";

interface Props {
  choice: Choice;
  draft: WizardDraft;
  schema: FieldSchema;
  /** Серверы камер плана */
  servers: readonly string[];
}
/** Поле вида: значение, равное умолчанию, в черновике не держим. */
const put = (schema: FieldSchema, name: string, value: unknown) =>
  editWizard(({ values }) => {
    const rest = Object.fromEntries(Object.entries(values).filter(([k]) => k !== name));
    return { values: value === undefined || same(value, byDefault(schema, name)) ? rest : { ...rest, [name]: value } };
  });

/** Свойства вида одним набором по схеме семейства: уходят всем детекторам плана. */
export function KindForm({ choice, draft, schema, servers }: Props) {
  const t = useT();
  const errors = useWizard((s) => s.errors) ?? {};
  const labelOf = (c: Choice, name: string) =>
    c.values["analyticsKind"] === "fight" && name === "analysisFps" ? t("det.wz.k.fightFps") : undefined;
  const form = formOf(schema, choice);
  const noDecoder = useNoDecoder(servers, form?.schema.properties?.["decoder"]);
  if (!form)
    return (
      <section className="dw-sec">
        <p className="sub">{t("det.wz.propsUnnamed")}</p>
      </section>
    );
  const value = (name: string) => draft.values[name] ?? byDefault(form.schema, name);
  const mask = isMask(choice) && form.schema.properties?.["maskParts"] !== undefined;
  const shown = form.list.filter(([name]) => isShown(choice, name, value));
  if (!mask && !form.list.length)
    return (
      <section className="dw-sec">
        <p className="sub">{t("det.wz.propsNone")}</p>
      </section>
    );
  return (
    <>
      {mask && <Mask schema={form.schema} value={value} />}
      {form.list.length > 0 && (
        <section className="dw-sec">
          <div className="dc-form">
            {shown.map(([name, p]) => (
              <Field
                key={name}
                name={name}
                schema={p}
                value={value(name)}
                described
                error={errors[name]}
                label={labelOf(choice, name)}
                gone={name === "decoder" ? noDecoder : undefined}
                emptyLabel={name === "soundEvent" ? t("det.wz.k.anySound") : undefined}
                onChange={(v) => {
                  dropFieldError(name);
                  // Последнюю проверку снять нельзя: нет поля — значит «все»
                  if (ALL_CHOSEN.includes(name) && Array.isArray(v) && !v.length) {
                    toast(t("det.wz.k.keepOne"));
                    return;
                  }
                  put(form.schema, name, v);
                }}
              />
            ))}
          </div>
          <Later schema={form.schema} />
        </section>
      )}
    </>
  );
}

/** Поля, которые форма не умеет (файлы нейросетей средств защиты, размер человека, классы): их задают в окне детектора. */
function Later({ schema }: { schema: FieldSchema }) {
  const t = useT();
  const fieldText = useFieldText();
  const names = LATER.flatMap((name) => {
    const p = schema.properties?.[name];
    return p && !p["x-hidden"] ? [`«${fieldText.label(name, p)}»`] : [];
  });
  return names.length > 0 && <p className="sub dc-skip">{t("det.wz.k.later", { names: names.join(", ") })}</p>;
}

/** Маскирование по людям: части тела и запись маски в архив. */
function Mask({ schema, value }: { schema: FieldSchema; value: (name: string) => unknown }) {
  const t = useT();
  const id = useId();
  const fieldText = useFieldText();
  const items = schema.properties?.["maskParts"]?.items ?? {};
  const all = maskParts(schema);
  const raw = value("maskParts");
  const on: unknown[] = Array.isArray(raw) ? raw : [];
  const record = value("recordMask") === true;
  return (
    <>
      <Section title={t("det.wz.mask")}>
        <div className="dw-chips" role="group" aria-label={t("det.wz.mask")}>
          {all.map((c) => (
            <button
              key={c}
              type="button"
              className={on.includes(c) ? "dw-chip on" : "dw-chip"}
              aria-pressed={on.includes(c)}
              onClick={() =>
                put(
                  schema,
                  "maskParts",
                  all.filter((x) => (x === c ? !on.includes(x) : on.includes(x))),
                )
              }
            >
              {on.includes(c) && <Icon name="check" size={12} />}
              {fieldText.value(items, c)}
            </button>
          ))}
        </div>
        <Help>{t("det.wz.maskHelp")}</Help>
      </Section>
      {schema.properties?.["recordMask"] !== undefined && (
        <section className="dw-sec">
          <div className="ln ln-sw">
            <div id={id}>{t("det.wz.maskRecord")}</div>
            <Switch on={record} labelId={id} onChange={() => put(schema, "recordMask", !record)} />
          </div>
        </section>
      )}
    </>
  );
}

/** Правило ONVIF Profile M: настройки задаёт устройство, общих блоков вида у него нет. Тронутые поля — в ruleParams. */
export function RuleForm({ schema, draft }: { schema: FieldSchema; draft: WizardDraft }) {
  const raw = draft.values["ruleParams"];
  const own = isRecord(raw) ? raw : {};
  return (
    <RuleFields
      schema={schema}
      values={own}
      onSet={(name, value, byDefault) =>
        editWizard(({ values }) => {
          const rest = Object.fromEntries(Object.entries(own).filter(([k]) => k !== name));
          const next = value === undefined || same(value, byDefault) ? rest : { ...rest, [name]: value };
          const others = Object.fromEntries(Object.entries(values).filter(([k]) => k !== "ruleParams"));
          return { values: Object.keys(next).length ? { ...others, ruleParams: next } : others };
        })
      }
    />
  );
}
