import { useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useDrafts, type DraftStep } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { isFailover } from "../../form/storage/failover";
import { needsKey, useVolumeWords } from "../../form/storage/useVolumeWords";
import { placeOf, plannedVolumes } from "../../form/storage/useVolumes";
import type { VolumeProps } from "../../form/storage/volume";
import { VolumeDialog, volumeKind } from "../../form/storage/VolumeDialog";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { ListCard } from "../../ui/ListCard";

interface Line {
  id: string;
  name: string;
  properties: VolumeProps;
  /** Нет — том ещё в плане */
  volume?: Unit;
}
const NONE: readonly DraftStep[] = [];

/** Тома хранилища и те, что ждут «Применить». */
export function Volumes({ unit, volumes }: { unit: Unit; volumes: readonly Unit[] }) {
  const t = useT();
  const system = useSystem();
  const go = useNav((s) => s.go);
  const words = useVolumeWords();
  const [adding, setAdding] = useState(false);
  const steps = useDrafts((s) => s.steps[unit.uid] ?? NONE);
  const place = placeOf(system, unit);
  const lines: Line[] = [
    ...volumes.map((volume) => ({
      id: volume.uid,
      name: words.name(place, volume.properties) || volume.name,
      properties: volume.properties,
      volume,
    })),
    ...plannedVolumes(system, steps).map((v) => ({
      id: `plan${v.step.step}`,
      name: v.name,
      properties: v.properties,
    })),
  ];
  return (
    <>
      <ListCard
        name={`avol:${unit.uid}`}
        title={t("arc.volumes")}
        items={lines}
        keyOf={(v) => v.id}
        text={(v) => [v.name, words.about(place, v.properties)]}
        placeholder={t("arc.volumes.search")}
        empty={t("arc.volumes.none")}
        noun={(n) => t("arc.volumes.noun", { n })}
        actions={
          system.can("createOperation") &&
          volumeKind(system, unit.kind) && (
            // Временный архив резервного сервера ведёт сам сервер: том не добавить, причина — в подсказке
            <Button
              small
              disabled={isFailover(unit)}
              {...(isFailover(unit) && { title: t("arc.failover.volumes") })}
              onClick={() => setAdding(true)}
            >
              <Icon name="plus" />
              {t("arc.volumes.add")}
            </Button>
          )
        }
        row={({ name, properties, volume }) => {
          const open = () => volume && go({ app: "hw", node: volume.uid }, { link: true });
          const bad =
            properties["state"] === "error" || properties["state"] === "broken" || (!!volume && needsKey(volume));
          const readOnly = properties["writeStopped"] === true && properties["enabled"] !== false;
          return (
            <div
              className={volume ? "it" : "it vol-new"}
              {...(volume && { role: "link", tabIndex: 0, "data-unit": volume.uid })}
              onClick={open}
              onKeyDown={(e) => {
                if (e.key === "Enter") open();
              }}
            >
              <span>
                <span className="ici ici-vol">
                  <Icon name="volume" />
                </span>
              </span>
              <span>
                {name}
                {!volume && (
                  <>
                    {" "}
                    <span className="tag vol-new-tag">{t("stor.planned")}</span>
                  </>
                )}
                <small>
                  {words.about(place, properties)}
                  {readOnly && ` · ${t("arc.volumes.readOnly")}`}
                  {!volume && properties["attachExisting"] === true && ` · ${t("arc.volumes.withRecords")}`}
                  {volume && (
                    <>
                      {" · "}
                      <span className={bad ? "bk-bad" : undefined}>{words.state(volume)}</span>
                    </>
                  )}
                </small>
              </span>
            </div>
          );
        }}
      />
      <p className="sub">{t(`arc.rules.${place.address}`)}</p>
      {place.address === "nas" && <p className="sub">{t("arc.rules.nasProtocols")}</p>}
      {adding && <VolumeDialog archive={unit} onClose={() => setAdding(false)} />}
    </>
  );
}
