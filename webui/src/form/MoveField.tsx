import { workedIn, working } from "../core/draft/working";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, type ReactNode } from "react";
import type { Unit } from "../core/api/gen/contract.schemas";
import { setOwnSteps, useOwnSteps } from "../core/draft/ownStep";
import { useT } from "../core/i18n/I18n";
import { hasAbility, isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { unitQuery } from "../core/units/queries";
import { RefField } from "./RefField";

const MOVE = "moveUnit";

/** «Камера»: перенести вход, выход или звук к другому устройству. */
export function MoveField({ unit, note }: { unit: Unit; note?: ReactNode }) {
  const t = useT();
  const id = useId();
  const system = useSystem();
  const client = useQueryClient();
  const [step] = useOwnSteps(unit.uid, MOVE);
  const parent = useQuery({ ...unitQuery(unit.parentId ?? ""), enabled: unit.parentId !== null }).data;
  // К серверу и в СКУД объект не переносят
  const kinds = (system.kinds.get(unit.kind)?.parents ?? []).filter(
    (k): k is string => k !== null && !isOf(system, k, "vms.server/1") && !isOf(system, k, "vms.acs/1"),
  );
  if (!parent || !kinds.includes(parent.kind) || unit.status?.observed?.["derived"] === true) return null;
  if (!hasAbility(system, unit.kind, "move") || !system.can("createOperation")) return null;
  const choose = async (uid: string | undefined) => {
    if (uid === undefined || uid === parent.uid) {
      setOwnSteps(unit.uid, MOVE, []);
      return;
    }
    const { at } = working.getState();
    const { name } = await client.query(unitQuery(uid));
    workedIn(at, () =>
      setOwnSteps(unit.uid, MOVE, [
        {
          item: { uid: unit.uid, move: uid },
          version: unit.version,
          label: t("folder.toCamera"),
          was: parent.name,
          result: name,
        },
      ]),
    );
  };
  return (
    <>
      <div className="g" style={{ marginBlockStart: 10 }}>
        <div>
          <label htmlFor={id}>{t("move.to")}</label>
          <RefField
            schema={{ "x-ref": { kinds, scope: "domain" } }}
            id={id}
            value={[step?.item.move ?? parent.uid]}
            multiple={false}
            bad={false}
            required
            owners
            self={{ uid: unit.uid, domainId: unit.domainId ?? null }}
            onChange={([uid]) => void choose(uid)}
          />
        </div>
      </div>
      {note}
    </>
  );
}
