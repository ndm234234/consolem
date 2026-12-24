import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useNav } from "../../core/nav/nav";
import { unitKey, unitQuery } from "../../core/units/queries";
import { keepAll } from "../../form/allParams";
import { useUnitSchema } from "../../form/useUnitSchema";
import { useListGo, useListPlace } from "../../tree/detectors/listPlace";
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

/** Что было открыто до карточки детектора. Его поддетекторы и вкладки — та же карточка. */
function useBefore({ uid }: Unit): string | undefined {
  const client = useQueryClient();
  const isInside = (node: string | undefined) =>
    node === uid || (node !== undefined && client.getQueryData<Unit>(unitKey(node))?.parentId === uid);
  return useNav((s) => s.steps.slice(0, s.pos).findLast((x) => !isInside(x.place.node))?.place.node);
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
  const { data: camera, isLoading } = useQuery({ ...unitQuery(unit.parentId ?? ""), enabled: !!unit.parentId });
  // Пришли из карточки камеры — вернуть к ней; на срезе «Детекторы» иначе — к списку с тем же видом и фильтром
  const before = useBefore(unit);
  const toList = place.slice === "det" && (camera === undefined || before !== camera.uid);
  const at = useListPlace()?.id ?? "";
  const goList = useListGo();
  const schema = useUnitSchema(unit);
  if (!schema) return null;
  if (all) return <DetectorAll unit={unit} schema={schema} tab="gen" onBack={() => setAll(false)} />;
  return (
    <>
      {toList ? (
        <button type="button" className="lk dl-back" onClick={() => goList(at, { link: true })}>
          <Icon name="chevron-left" />
          {t("det.toList")}
        </button>
      ) : camera ? (
        <button
          type="button"
          className="lk dl-back"
          onClick={() => go({ app: "hw", node: camera.uid, tab: "det" }, { link: true })}
        >
          <Icon name="chevron-left" />
          {t("det.back", { name: camera.name })}
        </button>
      ) : (
        // Место под ссылку: камеру прочитают — страница не сдвинется
        isLoading && (
          <span className="lk dl-back" style={{ visibility: "hidden" }}>
            <Icon name="chevron-left" />
            {t("common.loading")}
          </span>
        )
      )}
      <DetectorWindow unit={unit} schema={schema} camera={camera ?? null} sub={sub} onAll={openAll} />
      {sub === null && <DetectorActions key={unit.uid} unit={unit} />}
    </>
  );
}
