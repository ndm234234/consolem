import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useNav } from "../../core/nav/nav";
import { unitQuery } from "../../core/units/queries";
import { keepAll } from "../../form/allParams";
import { useUnitSchema } from "../../form/useUnitSchema";
import { useListFolder, useListGo } from "../../tree/detectors/listFolder";
import { Icon } from "../../ui/Icon";
import { DetectorActions } from "./actions/DetectorActions";
import { DetectorAll } from "./DetectorAll";
import { DetectorWindow } from "./DetectorWindow";

export function DetectorCard({ unit }: { unit: Unit }) {
  return <Detector unit={unit} sub={null} />;
}

export function SubdetectorCard({ unit }: { unit: Unit }) {
  const detector = useParent(unit);
  return detector && <Detector key={unit.uid} unit={detector} sub={unit.uid} />;
}

function useParent({ parentId }: Unit): Unit | undefined {
  return useQuery({ ...unitQuery(parentId ?? ""), enabled: !!parentId }).data;
}

function Detector({ unit, sub }: { unit: Unit; sub: string | null }) {
  const t = useT();
  const go = useNav((s) => s.go);
  const place = useNav((s) => s.place);
  const [all, setAll] = useState(false);
  // Как в старой: «Все параметры» детектора — та же форма, что из меню «Ещё», со вкладками схемы
  const openAll = () => {
    if (sub !== null) {
      setAll(true);
      return;
    }
    keepAll(unit.kind, true);
    go({ ...place, app: "hw", node: unit.uid, tab: "gen", form: "all" });
  };
  const camera = useParent(unit);
  // Пришли из карточки камеры — вернуть к ней; на срезе «Детекторы» иначе — к списку с тем же видом и фильтром
  const before = useNav((s) => s.steps[s.pos - 1]?.place.node);
  const toList = place.slice === "det" && (camera === undefined || before !== camera.uid);
  const folder = useListFolder()?.id ?? "";
  const goList = useListGo();
  const schema = useUnitSchema(unit);
  if (!schema) return null;
  if (all) return <DetectorAll unit={unit} schema={schema} tab="gen" onBack={() => setAll(false)} />;
  return (
    <>
      {toList ? (
        <button type="button" className="lk dl-back" onClick={() => goList(folder, { link: true })}>
          <Icon name="chevron-left" />
          {t("det.toList")}
        </button>
      ) : (
        camera && (
          <button
            type="button"
            className="lk dl-back"
            onClick={() => go({ app: "hw", node: camera.uid, tab: "det" }, { link: true })}
          >
            <Icon name="chevron-left" />
            {t("det.back", { name: camera.name })}
          </button>
        )
      )}
      <DetectorWindow unit={unit} schema={schema} camera={camera ?? null} sub={sub} onAll={openAll} />
      {sub === null && <DetectorActions key={unit.uid} unit={unit} />}
    </>
  );
}
