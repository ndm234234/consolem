import { useQuery } from "@tanstack/react-query";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { shown } from "../../core/draft/draft";
import { useDrafts } from "../../core/draft/drafts";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitQuery } from "../../core/units/queries";
import { hasSendMode, SEND_PATH } from "../deviceEdits";

/** Отправляет ли консоль настройки встроенного хранилища на устройство: они идут вместе с настройками камеры или регистратора. */
export interface EdgeSend {
  /** У кого переключатель «Отправлять настройки устройству»: камера или регистратор */
  owner: Unit;
  onRecorder: boolean;
  on: boolean;
}

/**
 * Режим берём у того, у кого переключатель: у камеры регистратора — у него, если его вид объявил режим.
 * null — сказать нечего: режима никто не объявил, устройство работает по RTSP или регистратор ещё не прочитан.
 */
export function useEdgeSend(owner: Unit | undefined, onRecorder: boolean): EdgeSend | null {
  const { kinds } = useSystem();
  const drafts = useDrafts((s) => s.drafts);
  const under = owner !== undefined && !onRecorder && owner.parentId !== null;
  const parent = useQuery({ ...unitQuery(owner?.parentId ?? ""), enabled: under }).data;
  if (!owner || (under && !parent)) return null;
  const recorder = parent?.kind === "ipsrv" ? parent : null;
  const isRtsp = (u: Unit) => {
    const vendor = shown(u, drafts[u.uid], ["properties", "vendor"]);
    return typeof vendor === "string" && /^rtsp$/i.test(vendor.trim());
  };
  if (isRtsp(owner) || (recorder && isRtsp(recorder))) return null;
  const byRecorder = recorder !== null && hasSendMode(kinds, recorder.kind);
  const holder = byRecorder ? recorder : owner;
  if (!hasSendMode(kinds, holder.kind)) return null;
  return {
    owner: holder,
    onRecorder: onRecorder || byRecorder,
    on: shown(holder, drafts[holder.uid], SEND_PATH) === "console",
  };
}
