import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import type { PlanValueProps } from "../../core/kinds/card";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { useTimezones, useZoneName } from "../../core/units/timezones";
import { asFields } from "../../form/schema";
import { UnitField } from "../../form/SchemaFields";
import { Prop, useLocked } from "./Prop";

const ZONE = "timezoneId";
const NO_DST = "daylightSavingOff";
/** Сервер сообщает часовой пояс своего компьютера. */
export const hasTime = (unit: Unit) => typeof unit.properties[ZONE] === "string";

/** Часы компьютера сервера: часовой пояс и летнее время. */
export function ServerTime({ unit }: { unit: Unit }) {
  const t = useT();
  const { kinds } = useSystem();
  const go = useNav((s) => s.go);
  const { zones, error } = useTimezones(unit);
  const locked = useLocked(unit, ZONE);
  const root = asFields(kinds.get(unit.kind)?.schema);
  const schema = root.properties?.[ZONE];
  const zone = unit.properties[ZONE];
  const offline = unit.status?.link === "offline";
  if (!schema || typeof zone !== "string") return null;
  return (
    <>
      <div className="g">
        <UnitField
          unit={unit}
          parent={{ ...root, required: [] }}
          path={["properties", ZONE]}
          schema={{
            ...schema,
            enum: zones?.map((z) => z.id) ?? [zone],
            "x-enum-labels": Object.fromEntries((zones ?? []).map((z) => [z.id, { text: z.name }])),
          }}
          locked={locked || !zones}
          hint={
            <div className="bk-hint">
              {t(offline ? "server.time.offline" : error ? "server.time.noList" : "server.time.hint")}
            </div>
          }
        />
      </div>
      {/* Только у Windows: у Linux это решает сам часовой пояс */}
      {unit.properties[NO_DST] !== undefined && <Prop unit={unit} name={NO_DST} />}
      <p className="sub" style={{ marginBlockStart: 10 }}>
        {t("server.time.ntp")}{" "}
        <button
          type="button"
          className="lk"
          onClick={() =>
            go({ app: "sys", option: "ntp.on" }, { link: true, ...(unit.domainId && { domain: unit.domainId }) })
          }
        >
          {t("server.time.open")}
        </button>
      </p>
    </>
  );
}

/** Пояс в плане — названием, как в списке. */
export function PlanZone({ unit, value }: PlanValueProps) {
  return useZoneName(unit).name(value);
}
