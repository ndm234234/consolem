import { Held } from "../../ui/Held";
import { useId, useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { same, shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { isWritable } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { modelsOf, vendorsOf } from "../../form/add/device";
import { ChangedMark } from "../../form/ChangedMark";
import { FieldList } from "../../form/FieldList";
import { PasswordInput } from "../../form/PasswordInput";
import type { FieldSchema } from "../../form/schema";
import { UnitField } from "../../form/SchemaFields";
import { ReadOnly } from "../../form/UnitCard";
import { Labelled } from "../../ui/Labelled";
import { Suggest } from "../../ui/Suggest";
import { ownValue, problemsOf, usePutReplacement, useReplacement, type Problem, type Replacement } from "./replacement";

const string = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");

interface Props {
  unit: Unit;
  schema: FieldSchema;
  editing: boolean;
}
/** Подключение IP-сервера. Другие производитель, модель, адрес или порт — замена устройства: один шаг плана. */
export function Connection({ unit, schema, editing }: Props) {
  return editing ? <Form unit={unit} schema={schema} /> : <View unit={unit} schema={schema} />;
}

function View({ unit, schema }: Omit<Props, "editing">) {
  const t = useT();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const value = (name: string) => shown(unit, draft, ["properties", name]);
  const get = (name: string) => string(value(name));
  const row = (id: string, label: string, text: string) => ({
    id,
    label,
    value: text,
    changed: !same(value(id), unit.properties[id]),
  });
  const next = useReplacement(unit);
  const { modelDisplayName } = unit.properties;
  const of = (name: keyof Replacement) => next[name] ?? ownValue(unit, name);
  const replaced = (id: string, label: string, text: string, ...names: (keyof Replacement)[]) => ({
    id,
    label,
    value: text,
    changed: names.some((name) => next[name] !== undefined),
  });
  const address = of("ip") && schema.properties?.["port"] ? `${of("ip")}:${of("port")}` : of("ip");
  const isSet = get("password") !== "" || unit.secrets?.["password"] === true;
  const rows = [
    replaced("vendor", t("add.f.vendor"), of("vendor"), "vendor"),
    replaced("model", t("add.f.model"), of("model"), "model"),
    modelDisplayName !== undefined && {
      ...row("modelDisplayName", t("ips.conn.modelName"), ""),
      value: <span title={t("ips.conn.modelNameHint")}>{string(modelDisplayName)}</span>,
    },
    schema.properties?.["ip"] && replaced("ip", t("cam.conn.address"), address, "ip", "port"),
    row("login", t("add.f.login"), get("login") || t("add.auto")),
    {
      ...row("password", t("add.f.password"), ""),
      value: isSet ? "••••" : <span className="cs-empty">{t("cam.conn.noPassword")}</span>,
    },
    row("mac", "MAC", get("mac") || "—"),
  ];
  return <FieldList rows={rows.filter((r) => r !== false && r !== undefined)} />;
}

function Form({ unit, schema }: Omit<Props, "editing">) {
  const t = useT();
  const id = useId();
  const system = useSystem();
  const put = usePutReplacement(unit);
  const [next, setNext] = useState(useReplacement(unit));
  const password = useDrafts((s) => string(shown(unit, s.drafts[unit.uid], ["properties", "password"])));
  const { modelDisplayName, mac } = unit.properties;
  const { login, ip, port } = schema.properties ?? {};
  const replace = system.kinds.get(unit.kind)?.actions?.some((a) => a.id === "replace");
  const fixed = !replace || !system.can("runUnitAction");
  const limits = { min: port?.minimum ?? 1, max: port?.maximum ?? 65535 };
  const bad = problemsOf(unit, next, limits);
  const get = (name: keyof Replacement) => next[name] ?? ownValue(unit, name);
  const isNew = (name: keyof Replacement) => get(name) !== ownValue(unit, name);
  const set = (change: Replacement) => {
    const now = { ...next, ...change };
    // Модель другого производителя не подходит
    if (change.vendor !== undefined && !modelsOf(system, unit.kind, change.vendor).includes(get("model")))
      now.model = "";
    setNext(now);
    put(problemsOf(unit, now, limits).size ? {} : now);
  };
  const error = (name: Problem) =>
    bad.has(name) && <p className="sub dev-addr-warn">{t(`ips.replace.bad.${name}`, limits)}</p>;
  const field = (name: "ip" | "port", label: string) =>
    fixed ? (
      <ReadOnly label={label} value={get(name)} />
    ) : (
      <div>
        <label htmlFor={id + name}>
          {label}
          {isNew(name) && <ChangedMark />}
        </label>
        <input
          id={id + name}
          type={name === "port" ? "number" : "text"}
          placeholder={name === "ip" ? "192.168.1.100" : ""}
          value={get(name)}
          onChange={(e) => set({ [name]: e.target.value })}
        />
        {error(name)}
      </div>
    );
  const choice = (name: "vendor" | "model", label: string, options: string[]) =>
    fixed ? (
      <ReadOnly label={label} value={get(name)} />
    ) : (
      <div>
        <label htmlFor={id + name}>
          {label}
          {isNew(name) && <ChangedMark />}
        </label>
        <Suggest
          id={id + name}
          className={undefined}
          value={get(name)}
          options={options}
          onChange={(v) => set({ [name]: v })}
        />
        {name === "model" && error(name)}
      </div>
    );
  return (
    <>
      {bad.size > 0 && <Held />}
      <div className="g cam-conn">
        {choice("vendor", t("add.f.vendor"), vendorsOf(system, unit.kind))}
        {choice("model", t("add.f.model"), modelsOf(system, unit.kind, get("vendor")))}
        {modelDisplayName !== undefined && (
          <ReadOnly label={t("ips.conn.modelName")} value={string(modelDisplayName)} />
        )}
        {ip && field("ip", t("add.f.ip"))}
        {port && field("port", t("add.f.port"))}
        {login && (
          <UnitField
            unit={unit}
            parent={schema}
            path={["properties", "login"]}
            schema={{ ...login, examples: [t("add.auto")] }}
            locked={false}
          />
        )}
        <Labelled label={t("add.f.password")}>
          {(inputId) => (
            <PasswordInput
              id={inputId}
              value={password}
              disabled={!isWritable(unit, "password")}
              onChange={(v) => editUnit(unit, ["properties", "password"], v || undefined)}
            />
          )}
        </Labelled>
        <ReadOnly label="MAC" value={string(mac) || "—"} />
      </div>
      <p className="sub">{t("ips.replaceNote")}</p>
    </>
  );
}
