import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { unitsQuery } from "../../core/units/lists";
import { toast } from "../../ui/toasts";
import { ParamsForm } from "../ParamsForm";
import { isKeyboard, onePerServer, serverDetectors, serviceKinds, useServiceKinds } from "./kinds";
import { ObjectWindow, TextLine } from "./ObjectWindow";
import { useCreate } from "./useCreate";
import { isRecognizer, problemsOf, propertiesOf, type Problem } from "./recognizer";
import { RecognizerFields, RecognizerSwitch } from "./RecognizerFields";
import { asFields } from "../schema";
import { pointerPath } from "../../core/draft/draft";
import { dropObject, editObject, needsSecret, type ObjectDraft } from "./wizard";

/** Мастер «Добавить службу»: что добавить, затем сервер и параметры. */
export function AddService({ draft, onCancel }: { draft: ObjectDraft; onCancel: () => void }) {
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const go = useNav((s) => s.go);
  const place = useNav((s) => s.place);
  const { groups, label, about, valuesOf, schemaOf } = useServiceKinds();
  const { kind, step, values, domainId } = draft;
  const toServer = draft.what === "toServer";
  const schema = schemaOf(kind);
  const of = useQuery({ ...unitsQuery({ kind }), enabled: kind !== "" }).data ?? [];
  const taken = new Set(onePerServer(kind) ? of.map((u) => u.parentId) : []);
  const inDomain = useQuery(unitsQuery({ implements: "vms.server/1", ...(domainId && { domainId }) })).data;
  const servers = inDomain?.filter((s) => s.properties["allocated"] !== false);
  const free = servers?.filter((s) => !taken.has(s.uid)) ?? [];
  const at = free.find((s) => s.uid === draft.at) ?? free[0];
  const keyboard = isKeyboard(kind);
  const byDefault = keyboard
    ? `${label(kind)} ${of.length + 1}`
    : onePerServer(kind)
      ? label(kind)
      : t("svc.newName", { label: label(kind).toLowerCase() });
  const name = draft.name ?? byDefault;
  // Внешний распознаватель — все поля схемы вида, проверка до запроса (F147)
  const recognizer = isRecognizer(kind);
  const whole = asFields(system.kinds.get(kind)?.schema);
  const [problems, setProblems] = useState<Record<string, Problem>>({});
  const { add, busy, errors, forget } = useCreate({
    isField: (e) =>
      Object.keys((recognizer ? whole : schema).properties ?? {}).some((n) => pointerPath(e.field ?? "").includes(n)),
    onRefused: ({ params }) => {
      if (params?.["reason"] !== "onlyOne") return false;
      void client.invalidateQueries({ queryKey: ["units"] });
      toast(t("svc.takenNow"));
      return true;
    },
    onCreated: (unit) => {
      if (unit) {
        toast(t(keyboard ? "svc.keyboardAdded" : "svc.added", { name: unit.name }));
        // Детектор сервера открывают, не уходя из среза «Детекторы», как в старой
        const keep = toServer
          ? { ...(place.slice && { slice: place.slice }), ...(place.group && { group: place.group }) }
          : {};
        go({ app: "hw", ...keep, node: unit.uid, tab: keyboard ? "btn" : "gen" }, { link: true });
      }
      dropObject();
    },
  });
  const submit = () => {
    if (!at) return;
    const found = recognizer ? problemsOf(whole, values) : {};
    setProblems(found);
    if (Object.keys(found).length) return;
    const under = system.kinds.get(kind)?.createParents?.includes(at.kind) === true;
    const props = recognizer ? propertiesOf(whole, values) : values;
    void add({
      kind,
      name: name.trim() || byDefault,
      parentId: under ? at.uid : null,
      properties: under ? props : { ...props, serverId: at.uid },
      ...(at.domainId && { domainId: at.domainId }),
    });
  };
  const full = step === "where" && !!servers?.length && !free.length;
  return (
    <ObjectWindow
      title={t(toServer ? "svc.toServer" : "server.addService")}
      draft={draft}
      groups={groups(toServer ? serverDetectors(system) : serviceKinds(system)).map((g) => ({
        ...g,
        kinds: g.kinds.map((k) => ({ kind: k, label: label(k), about: about(k) })),
      }))}
      valuesOf={valuesOf}
      busy={busy}
      blocked={full ? t("svc.onlyOne") : needsSecret(draft) ? t("anew.block.key") : !at}
      onAdd={submit}
      onCancel={onCancel}
    >
      <div className="wsec">{t("svc.where")}</div>
      {servers?.length === 0 ? (
        <div className="nt">{t("svc.noServer")}</div>
      ) : (
        <ServerField
          servers={servers ?? []}
          taken={taken}
          value={at?.uid ?? ""}
          onChange={(uid) => editObject({ at: uid })}
        />
      )}
      {full && <div className="nt">{t("svc.allTaken")}</div>}
      <div className="wsec">{t("svc.params", { label: label(kind) })}</div>
      {draft.lost && <div className="nt">{t("anew.block.key")}</div>}
      <div className="g g-form">
        {recognizer && (
          <RecognizerSwitch
            schema={whole}
            values={values}
            onChange={(v) => {
              editObject({ values: v });
              forget();
            }}
          />
        )}
        <TextLine label={t("card.name")} value={name} onChange={(v) => editObject({ name: v })} />
        {recognizer && (
          <RecognizerFields
            schema={whole}
            values={values}
            problems={problems}
            errors={errors}
            onChange={(v, field) => {
              editObject({ values: v });
              setProblems((was) => Object.fromEntries(Object.entries(was).filter(([k]) => k !== field)));
              forget();
            }}
          />
        )}
        {Object.entries(schema.properties ?? {}).map(([field, p]) => (
          <div key={field}>
            <ParamsForm
              schema={{ ...schema, properties: { [field]: p } }}
              values={values}
              errors={errors}
              domainId={domainId || null}
              onChange={(v) => {
                editObject({ values: v });
                forget();
              }}
            />
            {keyboard && field === "port" && <p className="sub">{t("svc.portHint")}</p>}
          </div>
        ))}
      </div>
    </ObjectWindow>
  );
}

interface ServerFieldProps {
  servers: readonly Unit[];
  /** Где такая служба уже есть */
  taken: ReadonlySet<string | null | undefined>;
  value: string;
  onChange: (uid: string) => void;
}
function ServerField({ servers, taken, value, onChange }: ServerFieldProps) {
  const t = useT();
  const id = useId();
  return (
    <div className="g g-form">
      <div>
        <label htmlFor={id}>{t("add.f.server")}</label>
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          {servers.map(({ uid, name, properties: { ip } }) => (
            <option key={uid} value={uid} disabled={taken.has(uid)}>
              {taken.has(uid)
                ? `${name} — ${t("svc.taken")}`
                : `${name} · ${typeof ip === "string" && ip ? ip : t("svc.noIp")}`}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
