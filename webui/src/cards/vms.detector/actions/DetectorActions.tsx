import { useQuery } from "@tanstack/react-query";
import { useEffectEvent, useLayoutEffect } from "react";
import { useStore } from "zustand";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitQuery } from "../../../core/units/queries";
import { toast } from "../../../ui/toasts";
import { serverOf } from "../MainFields";
import { CopyWindow } from "./CopyWindow";
import { asked, clearAsked, whyNot } from "./request";
import { ResetWindow } from "./ResetWindow";

/** Окна из меню детектора: «Сбросить к умолчаниям…» и «Применить к другим…». */
export function DetectorActions({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const action = useStore(asked, (s) => (s.uid === unit.uid ? s.action : undefined));
  const camera = useQuery({ ...unitQuery(unit.parentId ?? ""), enabled: !!unit.parentId }).data ?? null;
  const serverId = serverOf(unit, camera);
  const server = useQuery({ ...unitQuery(serverId ?? ""), enabled: serverId !== null }).data?.name ?? "";
  // Из меню дерева объект ещё не прочитан, и причину пункт не знал: проверить здесь, до отрисовки окна. Решение — один
  // раз, когда пункт выбрали: своя операция окна его не закрывает
  const check = useEffectEvent(() => {
    const kind = system.kinds.get(unit.kind);
    const why = action && kind && whyNot(action, unit.uid, kind, system);
    if (!why) return;
    toast(t(why));
    clearAsked();
  });
  useLayoutEffect(() => check(), [action]);
  if (!action) return null;
  return action === "reset" ? (
    <ResetWindow unit={unit} onClose={clearAsked} />
  ) : (
    <CopyWindow unit={unit} camera={camera} server={server} onClose={clearAsked} />
  );
}
