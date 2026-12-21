import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { useDrafts } from "../../core/draft/drafts";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitQuery } from "../../core/units/queries";
import { hasSendMode, SEND_PATH } from "../deviceEdits";

/** Отправляет ли консоль настройки встроенного хранилища на устройство: они идут вместе с настройками камеры или регистратора. */
export interface EdgeSend {
  /** Чьи настройки: камера или регистратор */
  owner: Unit;
  onRecorder: boolean;
  /** Консоль отправляет; нет — у владельца (или у регистратора камеры) режим «настройки устройства» */
  on: boolean;
}

/** Правила те же, что у «Отправлять настройки устройству» камеры: режим `console` у владельца и у его регистратора. */
export function useEdgeSend(owner: Unit | undefined, onRecorder: boolean): EdgeSend | null {
  const { kinds } = useSystem();
  const drafts = useDrafts((s) => s.drafts);
  const parent = useQuery({
    ...unitQuery(owner?.parentId ?? ""),
    enabled: owner !== undefined && !onRecorder && owner.parentId !== null,
  }).data;
  if (!owner) return null;
  // Камера регистратора берёт режим у него
  const recorder = parent?.kind === "ipsrv" ? parent : null;
  const sends = (u: Unit) => !hasSendMode(kinds, u.kind) || shown(u, drafts[u.uid], SEND_PATH) === "console";
  return { owner, onRecorder, on: sends(owner) && (recorder === null || sends(recorder)) };
}
