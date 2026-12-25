import { useId } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import type { ProfileCard } from "../../core/kinds/card";
import { canEditField } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Switch } from "../../form/Field";
import { useMailWarning } from "../../form/cloud/useMailWarning";
import { FolderField } from "../../form/storage/FolderField";
import { UnitCard, UnitFields } from "../../form/UnitCard";
import { useUnitSchema } from "../../form/useUnitSchema";
import { Card } from "../../ui/Card";
import { Grow } from "../../ui/Grow";

/** Почта: вкладки «SMTP» и «Получатели». */
function EmailCard({ unit, tab }: { unit: Unit; tab: string }) {
  const t = useT();
  const schema = useUnitSchema(unit);
  if (!schema) return null;
  const common = { unit, schema };
  if (tab === "params")
    return (
      <Card title={t("svc.email.to")}>
        <UnitFields {...common} fields={["from", "to"]} />
      </Card>
    );
  return (
    <UnitCard {...common} title={t("svc.email.smtp")} fields={["name", "mode", "smtp", "port"]}>
      <Ssl unit={unit} />
      <MailWarning unit={unit} />
    </UnitCard>
  );
}

/** Режим облака, а домен не подключён или без связи: письма не уйдут. */
function MailWarning({ unit }: { unit: Unit }) {
  const mode = useDrafts((s) => shown(unit, s.drafts[unit.uid], ["properties", "mode"]));
  const warning = useMailWarning(unit.domainId, mode);
  return (
    <Grow>
      {warning && (
        <div className="nt bk-warn" role="status">
          {warning.text}{" "}
          {warning.open && (
            <button type="button" className="lk" onClick={warning.open}>
              {warning.openText}
            </button>
          )}
        </div>
      )}
    </Grow>
  );
}

function Ssl({ unit }: { unit: Unit }) {
  const t = useT();
  const id = useId();
  const system = useSystem();
  const path = ["properties", "ssl"];
  const on = useDrafts((s) => shown(unit, s.drafts[unit.uid], path)) === true;
  return (
    <div className="ln">
      <div id={id}>{t("svc.email.ssl")}</div>
      <Switch
        on={on}
        labelId={id}
        disabled={!canEditField(system, unit, "ssl")}
        onChange={() => editUnit(unit, path, !on)}
      />
    </div>
  );
}

/** Шлюз SMS. */
function SmsCard({ unit }: { unit: Unit }) {
  const t = useT();
  const schema = useUnitSchema(unit);
  if (!schema) return null;
  return (
    <UnitCard
      unit={unit}
      schema={schema}
      title={t("svc.sms")}
      fields={["name", "gateway"]}
      labels={{ gateway: t("svc.sms.gateway") }}
    >
      <p className="sub">{t("svc.sms.about")}</p>
    </UnitCard>
  );
}

/** Агент экспорта: папки, формат, вход в сетевую папку. */
function ExportCard({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const schema = useUnitSchema(unit);
  if (!schema) return null;
  const text = (name: string) => {
    const v = shown(unit, draft, ["properties", name]);
    return typeof v === "string" ? v : "";
  };
  const set = (name: string, v: string) => editUnit(unit, ["properties", name], v);
  const server = unit.properties["serverId"];
  const folder = (name: string, label: MessageKey, hint?: MessageKey) => (
    <FolderField
      label={label}
      {...(hint && { hint })}
      allowNew
      disabled={!canEditField(system, unit, name)}
      source={{ serverId: typeof server === "string" ? server : null }}
      login={{ login: text("login"), password: text("password") }}
      value={text(name)}
      onChange={(path, { login, password }) => {
        set(name, path);
        if (login && login !== text("login")) set("login", login);
        if (password && password !== text("password")) set("password", password);
      }}
    />
  );
  const formats = { ...schema.properties?.["format"], enum: ["MP4", "AVI"] };
  return (
    <UnitCard
      unit={unit}
      schema={{ ...schema, properties: { ...schema.properties, format: formats } }}
      title={t("svc.export")}
      fields={["name", "path", "framesPath", "format"]}
      own={{
        path: folder("path", "svc.export.path"),
        framesPath: folder("framesPath", "svc.export.frames", "svc.export.framesHint"),
      }}
    >
      <UnitFields
        unit={unit}
        schema={schema}
        fields={["login", "password"]}
        labels={{ login: t("svc.export.login"), password: t("svc.export.password") }}
        grid="g exp-net"
        lead={
          <div className="g-full">
            <b>{t("svc.export.net")}</b>
            <div className="bk-hint">{t("svc.export.netHint")}</div>
          </div>
        }
      />
      <p className="sub">{t("svc.export.about")}</p>
    </UnitCard>
  );
}

const main = { id: "gen", label: "svc.export.tab" } as const;
export const serviceCards: ProfileCard[] = [
  {
    for: "kind:email",
    tabs: () => [
      { id: "gen", label: "svc.email.smtp" },
      { id: "params", label: "svc.email.to" },
    ],
    Card: EmailCard,
  },
  {
    for: "kind:sms",
    tabs: () => [{ id: "gen", label: "svc.sms.tab" }],
    Card: SmsCard,
    planNames: { gateway: "svc.sms.gateway" },
  },
  {
    for: "kind:export",
    tabs: () => [main],
    Card: ExportCard,
    planNames: {
      path: "svc.export.path",
      framesPath: "svc.export.frames",
      login: "svc.export.login",
      password: "svc.export.password",
    },
  },
];
