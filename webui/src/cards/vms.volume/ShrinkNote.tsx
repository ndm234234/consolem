import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { patchUnit } from "../../core/api/gen/contract";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { ifMatch } from "../../core/api/request";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { canEditField } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { unitKey } from "../../core/units/queries";
import { useSizeText } from "../../form/storage/size";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";

/** Объявлен меньший объём: старые записи сотрутся, поэтому сервер ждёт второго слова. */
export function ShrinkNote({ unit }: { unit: Unit }) {
  const t = useT();
  const sizeText = useSizeText();
  const problemText = useProblemText();
  const system = useSystem();
  const client = useQueryClient();
  const [asking, setAsking] = useState(false);
  const to = unit.status?.observed?.["shrinkPendingBytes"];
  if (typeof to !== "number") return null;
  const shrink = async () => {
    try {
      const done = await patchUnit(
        unit.uid,
        { properties: { sizeBytes: to, confirmShrinkBytes: to } },
        undefined,
        ifMatch(unit.version),
      );
      client.setQueryData(unitKey(unit.uid), done);
    } catch (e) {
      toast(problemText(e));
    }
  };
  return (
    <div className="nt err">
      {t("vol.shrink", { size: sizeText(to) })}{" "}
      {canEditField(system, unit, "sizeBytes") && (
        <button type="button" className="lk lk-act" onClick={() => setAsking(true)}>
          {t("vol.shrink.ask")}
        </button>
      )}
      {asking && (
        <Confirm
          title={t("vol.shrink.title")}
          action={t("vol.shrink.do")}
          danger
          onConfirm={() => void shrink()}
          onClose={() => setAsking(false)}
        >
          <p>{t("vol.shrink.text", { name: unit.name, size: sizeText(to) })}</p>
          <p className="sub">{t("vol.shrink.lost")}</p>
        </Confirm>
      )}
    </div>
  );
}
