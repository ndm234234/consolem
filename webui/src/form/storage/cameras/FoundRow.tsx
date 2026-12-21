import type { DiscoveryCandidate } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { FoundCard } from "../../add/FoundCard";
import { removeRow, useAdd } from "../../add/store";
import type { Found } from "./useFound";

interface Props {
  candidate: DiscoveryCandidate;
  found: Found;
  /** Имя хранилища */
  archive: string;
  columns: number;
  checked: boolean;
  onCheck: (on: boolean) => void;
}
/** Устройство из сети, которого ещё нет в системе. */
export function FoundRow({ candidate, found, archive, columns, checked, onCheck }: Props) {
  const t = useT();
  const planned = useAdd((s) => s.rows.find((r) => r.candidateId === candidate.id)?.id);
  const actions = (
    <>
      <span className="lan-bind lan-bind-none">{t("acam.filter.none")}</span>
      {planned !== undefined ? (
        <>
          <span className="tag plan-tag">{t("add.planned")}</span>
          <button type="button" className="lk lk-act" onClick={() => removeRow(planned)}>
            {t("acam.unplan")}
          </button>
        </>
      ) : (
        <Button
          small
          primary={found.canPut(candidate)}
          disabled={!found.canPut(candidate)}
          title={found.canPut(candidate) ? undefined : t(found.closed ?? "acam.noVendor")}
          onClick={() => found.put([candidate])}
        >
          {t("add.toPlan")}
        </Button>
      )}
    </>
  );
  return (
    <tr className="lan-net">
      <td colSpan={columns}>
        <FoundCard
          candidate={candidate}
          device={found.deviceOf(candidate)}
          facts={found.facts}
          serverId={found.serverOf(candidate)}
          view="standard"
          marked={checked}
          onMark={onCheck}
          onChange={(device) => found.edit(candidate.id, device)}
          onPut={() => found.put([candidate])}
          inTable={{ archive, actions }}
        />
      </td>
    </tr>
  );
}
