import { useCallback } from "react";
import { useIntl } from "react-intl";
import { problemKeys } from "../../core/api/problem";
import type { UnitCreate } from "../../core/api/gen/contract.schemas";
import type { MessageKey } from "../../core/i18n/languages";
import { useT } from "../../core/i18n/I18n";
import { isOf } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";

/** Общие слова о любом отказе: что с томом, из них не понять */
const COMMON = new Set(["problem.other", "problem.UPSTREAM_UNAVAILABLE"]);

/** Сервер не создал том в папке, а причину назвал общим словом или не назвал: что проверить. null — не том, или у
 * причины есть свой текст. Бакет и раздел целиком папки не имеют. */
export function useVolumeRefusal() {
  const t = useT();
  const system = useSystem();
  const { messages } = useIntl();
  return useCallback(
    (
      made: Pick<UnitCreate, "kind" | "properties"> | undefined,
      refusal: { code: string; params?: object },
      say: MessageKey = "vol.notMade",
    ) => {
      if (!made || !isOf(system, made.kind, "vms.volume/1")) return null;
      if (made.properties["bucket"] || made.properties["mode"] === "part") return null;
      const key = problemKeys(refusal).keys.find((k) => k in messages);
      return key === undefined || COMMON.has(key) ? t(say) : null;
    },
    [messages, system, t],
  );
}
