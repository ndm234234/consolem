import { useId } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { hasAbility } from "../../core/kinds/abilities";
import { cardFieldOff, withCardWords } from "../../core/kinds/cardMenu";
import { useText } from "../../core/i18n/useText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useFieldText } from "../../form/useFieldText";
import { Card } from "../../ui/Card";
import { useKindNames } from "../contents/useKindNames";
import { useAllFolders } from "../useAllFolders";
import { BulkField, BulkSelect } from "./BulkField";
import { setChange, useBulk } from "./draft";
import { bulkFields, paramsOf } from "./fields";
import type { World } from "./plan";
import { tally } from "./scopeOf";

interface Props {
  units: readonly Unit[];
  world: World;
  /** Встать в поле «Имя пользователя» */
  focus: boolean;
}
/** Общие параметры: раздел виден, если он есть у всех; чего нет — сказано, у кого. */
export function GeneralTab({ units, world, focus }: Props) {
  const t = useT();
  const text = useText();
  const fieldText = useFieldText();
  const system = useSystem();
  const kindName = useKindNames();
  const fields = bulkFields(system, units);
  const login = fields.find(([name]) => name === "login")?.[1];
  const password = fields.find(([name]) => name === "password")?.[1];
  const kinds = tally(units, (u) => u.kind);
  const [only] = kinds.length === 1 ? (kinds[0] ?? []) : [];
  const values = useBulk((s) => s.change.values);
  // Поле, которое у части отмеченных не действует после правки, сервер у них отклонит: его нет, причина — в «Скрыто»
  const offWhy = (name: string) =>
    units.map((u) => cardFieldOff(system, u, name, values)).find((why) => why !== null) ?? null;
  const all = only === undefined ? [] : paramsOf(only, fields);
  const params = all.filter(([name]) => offWhy(name) === null);
  const off = new Map<MessageKey, string[]>();
  for (const [name, schema] of all) {
    const why = offWhy(name);
    if (why)
      off.set(why, [
        ...(off.get(why) ?? []),
        fieldText.label(name, withCardWords(system, only ?? "", name, schema, t, text)),
      ]);
  }
  const lack = (has: (u: Unit) => boolean) =>
    tally(
      units.filter((u) => !has(u)),
      (u) => u.kind,
    )
      .map(([kind, n]) => t("bulk.sum.kind", { kind: kindName(kind).toLowerCase(), n }))
      .join(", ");
  const noSwitch = lack((u) => hasAbility(system, u.kind, "enable") && world.has(u, "enabled"));
  const noAccess = lack((u) => bulkFields(system, [u]).some(([name]) => name === "login"));
  const noFolders = lack(world.inFolders);
  const miss = [
    noSwitch && t("bulk.miss.enabled", { kinds: noSwitch }),
    noAccess && t("bulk.miss.access", { kinds: noAccess }),
    noFolders && t("bulk.miss.folders", { kinds: noFolders }),
    kinds.length > 1 ? t("bulk.miss.params") : "",
    ...[...off].map(([why, names]) =>
      t("bulk.miss.off", { names: names.map((n) => `«${n}»`).join(", "), why: t(why) }),
    ),
  ].filter(Boolean);
  return (
    <>
      {!noSwitch && (
        <Card title={t("bulk.state")}>
          <div className="g">
            <BulkSelect
              units={units}
              name="enabled"
              label={t("bulk.enabled")}
              said={(v) => t(v === false ? "bulk.enabled.off" : "bulk.enabled.on")}
              options={[
                { value: true, label: t("bulk.enable") },
                { value: false, label: t("bulk.disable") },
              ]}
            />
          </div>
        </Card>
      )}
      {params.length > 0 && (
        <Card title={t("bulk.params", { kind: kindName(only ?? "").toLowerCase() })}>
          <div className="g">
            {params.map(([name, schema]) => (
              // Подписи, которых нет в схеме, знает карточка вида
              <BulkField
                key={name}
                units={units}
                name={name}
                schema={withCardWords(system, only ?? "", name, schema, t, text)}
              />
            ))}
          </div>
        </Card>
      )}
      {!noAccess && login && password && (
        <Card title={t("bulk.access")}>
          <div className="g">
            <BulkField
              key={String(focus)}
              units={units}
              name="login"
              schema={login}
              note={t("bulk.loginSet")}
              focus={focus}
            />
            <BulkField units={units} name="password" schema={password} note={t("bulk.secret")} />
          </div>
          <p className="sub">{t("bulk.accessNote")}</p>
        </Card>
      )}
      {!noFolders && <Folders units={units} />}
      {miss.length > 0 && (
        <Card title={t("bulk.hidden")}>
          <ul className="bk-miss">
            {miss.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p className="sub" style={{ margin: 0 }}>
            {t("bulk.missNote")}
          </p>
        </Card>
      )}
      <Card title={t("bulk.own")}>
        <p className="sub" style={{ margin: 0 }}>
          {t("bulk.ownNote")}
        </p>
      </Card>
    </>
  );
}

function Folders({ units }: { units: readonly Unit[] }) {
  const t = useT();
  const { addTo, removeFrom } = useBulk((s) => s.change);
  const { all = [] } = useAllFolders();
  const domains = new Set(units.map((u) => u.domainId));
  const names = new Map(all.map((f) => [f.uid, f.name]));
  const here = tally(
    units.flatMap((u) => u.folders ?? []),
    (uid) => uid,
  );
  return (
    <Card title={t("bulk.place")}>
      <div className="g">
        <FolderSelect
          label={t("folder.add")}
          value={addTo}
          list={domains.size === 1 ? all.filter((f) => domains.has(f.domainId)) : []}
          note={domains.size > 1 ? t("folder.mixed") : ""}
          onChange={(v) => setChange({ addTo: v })}
        />
        <FolderSelect
          label={t("bulk.removeFrom")}
          value={removeFrom}
          list={here.map(([uid, n]) => ({ uid, name: `${names.get(uid) ?? ""} (${n})` }))}
          note={here.length ? "" : t("bulk.noFolders")}
          onChange={(v) => setChange({ removeFrom: v })}
        />
      </div>
      {units.some((u) => u.kind === "ipsrv") && (
        <p className="sub" style={{ margin: 0 }}>
          {t("bulk.hubFolders")}
        </p>
      )}
    </Card>
  );
}

interface FolderSelectProps {
  label: string;
  value: string | null;
  list: readonly { uid: string; name: string }[];
  note: string;
  onChange: (value: string | null) => void;
}
function FolderSelect({ label, value, list, note, onChange }: FolderSelectProps) {
  const t = useT();
  const id = useId();
  return (
    <div className={value === null ? undefined : "bk-set"}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">{t("bulk.keep")}</option>
        {list.map((f) => (
          <option key={f.uid} value={f.uid}>
            {f.name}
          </option>
        ))}
      </select>
      {note && <div className="bk-hint">{note}</div>}
    </div>
  );
}
