import { useQuery } from "@tanstack/react-query";
import { listUnits } from "../../../core/api/gen/contract";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { allPages } from "../../../core/units/queries";
import { cloudName } from "../../../form/cloud/model";
import { useMailMode } from "../../../form/cloud/useMailWarning";
import { Confirm } from "../../../ui/Confirm";

const NAMES = 5;

interface Props {
  domain: Unit;
  onConfirm: () => void;
  onClose: () => void;
}
/** «Отключить домен?»: что перестанет работать и какие оповещатели этого домена шлют письма через облако. */
export function DisconnectQuestion({ domain, onConfirm, onClose }: Props) {
  const t = useT();
  const modes = useMailMode();
  const { kinds } = useSystem();
  const cloud = cloudName(kinds) ?? t("opt.page.cloud");
  const notifiers = useQuery({
    queryKey: ["units", "cloudMail", domain.uid],
    enabled: modes.has("axxonnet"),
    queryFn: () => allPages((page) => listUnits({ kind: "email", domainId: domain.uid, ...page })),
  }).data;
  const names = (notifiers ?? []).filter((u) => u.properties["mode"] === "axxonnet").map((u) => u.name);
  const list = names.slice(0, NAMES).join(", ");
  return (
    <Confirm
      title={t("cloud.unbind.title", { domain: domain.name, cloud })}
      action={t("cloud.unbind.action")}
      cancel={t("common.cancel")}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <p>
        {modes.has("axxonnet")
          ? t("cloud.unbind.text", { cloud, mode: modes.text("axxonnet") })
          : t("cloud.unbind.textNoMail", { cloud })}
      </p>
      {names.length > 0 && (
        <p>
          {t("cloud.unbind.notifiers", {
            cloud,
            mode: modes.text("smtp"),
            names: names.length > NAMES ? t("cloud.unbind.more", { names: list, n: names.length - NAMES }) : list,
          })}
        </p>
      )}
      <p>{t("cloud.unbind.again")}</p>
    </Confirm>
  );
}
