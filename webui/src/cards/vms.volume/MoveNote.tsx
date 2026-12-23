import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitQuery } from "../../core/units/queries";
import { isMoved, str } from "../../form/storage/volume";
import { placeOf, useDisksWithRecords } from "../../form/storage/useVolumes";
import { draftValues } from "../../form/useUnitSchema";
import "../../form/storage/volume.css";

/** Под планом: тому отдают весь диск, а сервер не ответил, есть ли на нём записи. */
export function MoveNote({ unit }: { unit: Unit }) {
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const archive = useQuery({ ...unitQuery(unit.parentId ?? ""), enabled: unit.parentId !== null }).data;
  const now = draftValues(unit, draft);
  if (!archive || now["mode"] !== "part" || !isMoved(now, unit.properties)) return null;
  return <Unknown unit={unit} archive={archive} disk={str(now["disk"])} />;
}

function Unknown({ unit, archive, disk }: { unit: Unit; archive: Unit; disk: string }) {
  const t = useT();
  const { unknown } = useDisksWithRecords(placeOf(useSystem(), archive), () => disk, unit);
  return (
    unknown && (
      <div className="nt err vol-left-note" style={{ marginBlockStart: 10 }}>
        {t("stor.left.unknown", { disk })}
      </div>
    )
  );
}
