import { workedIn, working } from "../../core/draft/working";
import { useId, type ReactNode } from "react";
import { runKind } from "../../core/ops/kindAction";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { same, shown } from "../../core/draft/draft";
import { editUnit, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { isWritable } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { modelsOf, vendorsOf } from "../../form/add/device";
import { ChangedAt } from "../../form/ChangedMark";
import { FieldList, pick, type Row } from "../../form/FieldList";
import { PasswordInput } from "../../form/PasswordInput";
import type { Entry, FieldSchema } from "../../form/schema";
import { UnitField } from "../../form/SchemaFields";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Suggest } from "../../ui/Suggest";
import { toast } from "../../ui/toasts";

const isRtsp = (vendor: unknown) => typeof vendor === "string" && /^rtsp$/i.test(vendor.trim());
const string = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");

/** Поля подключения под выбранного производителя: у RTSP — адрес потока вместо IP и порта. */
export function useConnectionFields(unit: Unit, schema: FieldSchema): Entry[] {
  const vendor = useDrafts((s) => shown(unit, s.drafts[unit.uid], ["properties", "vendor"]));
  const address = isRtsp(vendor) ? ["rtspUrl"] : ["ip", "port"];
  return pick(schema, ["vendor", "model", ...address, "login", "password", "mac"]);
}
function useValue(unit: Unit) {
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  return (name: string) => string(shown(unit, draft, ["properties", name]));
}

interface Props {
  unit: Unit;
  schema: FieldSchema;
  fields: Entry[];
}

/** Подключение текстом: адрес и порт — одной строкой. */
export function ConnectionView({ unit, fields }: Omit<Props, "schema">) {
  const t = useT();
  const get = useValue(unit);
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  // MAC узнаёт поиск: нет его — нет и строки
  const has = new Set(fields.map(([name]) => name).filter((name) => name !== "mac" || get("mac")));
  const row = (id: string, label: string, value: ReactNode, ...also: string[]): Row => ({
    id,
    label,
    value,
    changed: [id, ...also].some((name) => !same(shown(unit, draft, ["properties", name]), unit.properties[name])),
  });
  const address = get("ip") && (has.has("port") ? `${get("ip")}:${get("port") || "80"}` : get("ip"));
  const isSet = get("password") !== "" || unit.secrets?.["password"] === true;
  const rows = [
    row("vendor", t("add.f.vendor"), get("vendor")),
    row("model", t("add.f.model"), get("model")),
    row("rtspUrl", "RTSP", get("rtspUrl")),
    row("ip", t("cam.conn.address"), address, "port"),
    row("login", t("add.f.login"), get("login") || t("add.auto")),
    row("password", t("add.f.password"), isSet ? "••••" : <span className="cs-empty">{t("cam.conn.noPassword")}</span>),
    row("mac", "MAC", get("mac") || "—"),
  ];
  return <FieldList rows={rows.filter((r) => has.has(r.id))} />;
}

/** Подключение полями, как в окне «Добавить устройства». */
export function ConnectionForm({ unit, schema, fields }: Props) {
  const t = useT();
  const id = useId();
  const system = useSystem();
  const get = useValue(unit);
  const probe = useProbe(unit);
  const set = (name: string, value: unknown) => editUnit(unit, ["properties", name], value);
  const setVendor = (vendor: string) => {
    set("vendor", vendor);
    // Новый производитель — модель из его списка
    const own = modelsOf(system, unit.kind, vendor);
    if (own.length && !own.includes(get("model")) && isWritable(unit, "model")) set("model", own[0]);
  };
  const suggest = (name: string, options: string[], onChange: (v: string) => void) => (
    <Suggest id={id + name} className={undefined} value={get(name)} options={options} onChange={onChange} />
  );
  const hints: Readonly<Record<string, string>> = { ip: "192.168.1.100", login: t("add.auto") };
  return (
    <div className="g cam-conn">
      {fields.map(([name, p]) => {
        const own = isWritable(unit, name);
        if (name === "vendor" && own)
          return (
            <div key={name}>
              <label htmlFor={id + name}>
                {t("add.f.vendor")}
                <ChangedAt unit={unit} path={["properties", name]} />
              </label>
              {suggest(name, vendorsOf(system, unit.kind), setVendor)}
            </div>
          );
        if (name === "model" && own)
          return (
            <div key={name}>
              <label htmlFor={id + name}>
                {t("add.f.model")}
                <ChangedAt unit={unit} path={["properties", name]} />
              </label>
              <div className="inline-field">
                {suggest(name, modelsOf(system, unit.kind, get("vendor")), (v) => set(name, v))}
                {probe && (
                  <Button small title={t("cam.probe.hint")} onClick={() => void probe()}>
                    <Icon name="search" /> {t("cam.probe")}
                  </Button>
                )}
              </div>
            </div>
          );
        if (name === "password" && own)
          return (
            <div key={name}>
              <label htmlFor={id + name}>
                {t("add.f.password")}
                <ChangedAt unit={unit} path={["properties", name]} />
              </label>
              <PasswordInput id={id + name} value={get(name)} onChange={(v) => set(name, v || undefined)} />
            </div>
          );
        const hint = hints[name];
        const field = (
          <UnitField
            key={name}
            unit={unit}
            parent={schema}
            path={["properties", name]}
            schema={hint === undefined ? p : { ...p, examples: [hint] }}
            locked={false}
            label={name === "ip" ? t("add.f.ip") : name === "rtspUrl" ? "RTSP" : undefined}
          />
        );
        if (name !== "rtspUrl") return field;
        return (
          <div key={name} className="cam-conn-full">
            {field}
          </div>
        );
      })}
    </div>
  );
}

/** Камера регистратора без своего адреса: видео идёт через регистратор. */
export function ByRecorder({ unit, recorder }: { unit: Unit; recorder: Unit }) {
  const t = useT();
  const go = useNav((s) => s.go);
  const { vendor, model, ip, port } = recorder.properties;
  const link = (text: string) => (
    <button
      type="button"
      className="lk"
      onClick={() => go({ app: "hw", node: recorder.uid, tab: "gen" }, { link: true })}
    >
      {text}
    </button>
  );
  const rows = [
    { id: "recorder", label: t("cam.conn.recorder"), value: link(recorder.name) },
    { id: "channel", label: t("cam.conn.channel"), value: string(unit.properties["videoChannel"]) },
    { id: "model", label: t("cam.conn.vendorModel"), value: [vendor, model].map(string).filter(Boolean).join(" ") },
    { id: "ip", label: t("cam.conn.address"), value: ip ? `${string(ip)}:${string(port) || "80"}` : "" },
  ];
  return (
    <>
      <FieldList rows={rows} />
      <p className="sub">
        {t("cam.conn.byRecorder")} {link(t("cam.conn.openRecorder"))}
      </p>
    </>
  );
}

/** Опрос модели по данным подключения; вид его не умеет — null. */
function useProbe(unit: Unit): (() => Promise<void>) | null {
  const t = useT();
  const { kinds, can } = useSystem();
  const problemText = useProblemText();
  const get = useValue(unit);
  const able = kinds.get(unit.kind)?.actions?.some((a) => a.id === "probe");
  if (!able || !can("runKindAction") || isRtsp(get("vendor"))) return null;
  return async () => {
    const [ip, vendor, login, password] = [get("ip"), get("vendor"), get("login"), get("password")];
    if (!ip || !vendor) {
      toast(t("cam.probe.need"));
      return;
    }
    const { at } = working.getState();
    try {
      const { result } = await runKind(unit.kind, "probe", {
        params: { ip, vendor, port: Number(get("port")) || 80, ...(login && { login }), ...(password && { password }) },
      });
      const model = string(result["model"]);
      if (model) workedIn(at, () => editUnit(unit, ["properties", "model"], model));
      toast(t(model ? "cam.probe.done" : "cam.probe.unknown"));
    } catch (e) {
      toast(problemText(e));
    }
  };
}
