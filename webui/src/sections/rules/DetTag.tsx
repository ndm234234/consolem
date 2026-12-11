import { useQuery } from "@tanstack/react-query";
import type { Rule } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { unitQuery } from "../../core/units/queries";

// ── Метка правила детектора в списке (прототип 153, пункт D9) ──
// «детектор «…»», подсказка — с камерой; детектора нет — просто «детектор», как в старой (ruleDetTagHtml)

export function DetTag({ rule }: { rule: Rule }) {
  const t = useT();
  const uid = rule.triggers[0]?.match["detector"];
  const det = useQuery({ ...unitQuery(typeof uid === "string" ? uid : ""), enabled: typeof uid === "string" });
  const parent = det.data?.parentId ?? null;
  const camera = useQuery({ ...unitQuery(parent ?? ""), enabled: parent !== null });
  const name = det.data?.name;
  const text = name === undefined ? t("rules.detTagNone") : t("rules.detTag", { name });
  const tip = name !== undefined && camera.data ? t("rules.detTagTip", { name, camera: camera.data.name }) : text;
  return (
    <span className="tag rl-det-tag" title={tip}>
      {text}
    </span>
  );
}
