import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitQuery } from "../../core/units/queries";
import { draftValues } from "../../form/useUnitSchema";
import { useDrafts } from "../../core/draft/drafts";
import { useArchiveWords } from "../../form/storage/archive";
import { SwitchRow } from "../../form/storage/SwitchRow";
import { Closed, FailoverNote } from "../../form/storage/Closed";
import { isFailover } from "../../form/storage/failover";
import { UnitLink } from "../../form/storage/UnitLink";
import { Refusals, useEdits } from "../../form/storage/useEdits";
import { needsKey, useVolumeWords } from "../../form/storage/useVolumeWords";
import { placeOf, useStorages } from "../../form/storage/useVolumes";
import { VolumeFields } from "../../form/storage/VolumeFields";
import { volumeName } from "../../form/storage/volume";
import { KeyNeeded } from "../../form/storage/KeyFields";
import { Tiles } from "../../ui/Tiles";
import { asFields } from "../../form/schema";
import { VolumeActions } from "./VolumeActions";
import { ShrinkNote } from "./ShrinkNote";
import { Card } from "../../ui/Card";

/** Том хранилища: место, размер, состояние и действия. */
export function VolumeCard({ unit }: { unit: Unit }) {
  const archive = useQuery(unitQuery(unit.parentId ?? "")).data;
  return archive ? <Volume unit={unit} archive={archive} /> : null;
}

function Volume({ unit, archive }: { unit: Unit; archive: Unit }) {
  const t = useT();
  const system = useSystem();
  const words = useVolumeWords();
  const { kindFull } = useArchiveWords();
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const edits = useEdits(unit);
  const place = placeOf(system, archive);
  // Диск и вид места меняют вместе с собой папку, файл и размер (changeVolume)
  const schema = asFields(system.kinds.get(unit.kind)?.schema).properties ?? {};
  const open = (name: string) =>
    (name === "disk" || name === "mode" ? [name, "dir", "file", "sizeBytes"] : [name]).every(
      (x) => (x !== name && !schema[x]) || edits.can(x),
    );
  const { volumes } = useStorages(place.domainId);
  const count = volumes.filter((v) => v.parentId === archive.uid).length;
  const records = words.records(unit.properties);
  const readOnly = edits.get("writeStopped") === true;
  // Том временного архива резервного сервера ведёт сервер: поля и действия закрыты
  const failover = isFailover(archive);
  return (
    <Card title={t("vol.title")}>
      {failover && <FailoverNote />}
      <ShrinkNote unit={unit} />
      {records && <div className="nt ok">{t("vol.attached", { records })}</div>}
      {unit.properties["state"] === "unfmt" && !records && <div className="nt err">{t("vol.unformatted")}</div>}
      <Refusals unit={unit} />
      {needsKey(unit) && (
        <KeyNeeded
          disabled={!edits.can("encryptionKey")}
          value={edits.get("encryptionKey")}
          onChange={(key) => edits.set("encryptionKey", key)}
        />
      )}
      <div className={needsKey(unit) ? "nt" : "nt ok"}>
        {t("vol.title")}{" "}
        <UnitLink uid={archive.uid} className="lk">
          <b>{archive.name}</b>
        </UnitLink>
        {` · ${kindFull(archive.kind, archive.properties["provider"])}`}
      </div>
      <Closed on={failover}>
        <VolumeFields
          place={place}
          value={draftValues(unit, draft)}
          self={unit}
          open={open}
          onChange={(change) => {
            // Имя тома — его место, как в старой: новое место — новое имя; в плане оно первым — «Имя, Объём»
            // Шифрование места не меняет — не меняет и имени
            const moves = Object.keys(change).some((key) => key !== "encrypted" && key !== "encryptionKey");
            const name = volumeName(place, { ...draftValues(unit, draft), ...change });
            if (moves && edits.canName && name !== edits.name) edits.rename(name);
            for (const [key, value] of Object.entries(change)) edits.set(key, value);
          }}
        />
        <div className="sw-grp">
          <SwitchRow
            label="vol.enabled"
            field="enabled"
            on={edits.get("enabled") !== false}
            disabled={!edits.can("enabled")}
            onChange={(on) => edits.set("enabled", on)}
          />
          <SwitchRow
            label="vol.readOnly"
            field="writeStopped"
            on={readOnly}
            disabled={!edits.can("writeStopped")}
            onChange={(on) => edits.set("writeStopped", on)}
          />
        </div>
        <div style={{ marginBlockStart: 10 }}>
          <Tiles
            items={[
              { id: "state", label: t("vol.state"), value: words.state(unit), words: true },
              { id: "count", label: t("vol.count"), value: count },
            ]}
          />
        </div>
        <VolumeActions unit={unit} archive={archive} last={count <= 1} />
      </Closed>
      <p className="sub" style={{ marginBlockStart: 10 }}>
        {t("vol.note")}
      </p>
      <p className="sub">{t(readOnly ? "vol.readOnly.on" : "vol.readOnly.off")}</p>
    </Card>
  );
}
