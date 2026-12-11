import { useT } from "../../core/i18n/I18n";
import { Field } from "../Field";
import { entries, type FieldSchema } from "../schema";
import { Help, Section } from "./rows";

interface Props {
  /** Схема правила от устройства (ruleSchema шаблона камеры) */
  schema: FieldSchema;
  /** Значения; поля нет — умолчание схемы */
  values: Readonly<Record<string, unknown>>;
  onSet: (name: string, value: unknown, byDefault: unknown) => void;
  /** Окно детектора объясняет, откуда настройки */
  about?: boolean;
  locked?: boolean;
}
/** Настройки правила ONVIF Profile M: форма по схеме, которую сообщило устройство. Порядок полей — как у устройства. */
export function RuleFields({ schema, values, onSet, about = false, locked = false }: Props) {
  const t = useT();
  const list = entries(schema);
  return (
    <Section title={t("det.pm.title")}>
      {about && <Help>{t("det.pm.about")}</Help>}
      {list.length ? (
        <div className="dc-form">
          {list.map(([name, p]) => (
            <Field
              key={name}
              name={name}
              schema={p}
              value={values[name] ?? p.default}
              readOnly={locked}
              described
              onChange={(value) => onSet(name, value, p.default)}
            />
          ))}
        </div>
      ) : (
        <p className="sub">{t("det.pm.none")}</p>
      )}
    </Section>
  );
}
