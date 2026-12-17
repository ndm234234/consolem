import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Confirm } from "../../ui/Confirm";
import { useNames } from "../RefField";
import { isCamera, lacksLogin } from "./device";
import type { Issue } from "./issues";
import { modelLimits } from "./ModelWarn";
import type { PlanRow } from "./store";

interface Props {
  /** Что добавят и что останется в плане */
  rows: readonly PlanRow[];
  bad: readonly PlanRow[];
  issues: ReadonlyMap<string, readonly Issue[]>;
  onConfirm: () => void;
  onClose: () => void;
}
/** «Применить план»: что добавят, чего устройствам не хватает, что останется. */
export function PlanQuestion({ rows, bad, issues, onConfirm, onClose }: Props) {
  const t = useT();
  const system = useSystem();
  const servers = [...new Set(rows.map((r) => r.serverId))];
  const names = useNames(servers.filter(Boolean));
  const where = servers
    .map((uid) => {
      const name = uid ? (names.get(uid) ?? "—") : t("add.anyServerSmall");
      return `${name} — ${rows.filter((r) => r.serverId === uid).length}`;
    })
    .join(", ");
  const off = rows.filter((r) => lacksLogin(system, r.device)).length;
  const noArchive = !system.allows("ARCHIVES_SETUP")
    ? 0
    : rows.filter((r) => isCamera(system, r.device.kind) && !r.device.archive).length;
  const generic = rows.filter((r) => modelLimits(system, r.device)).length;
  const why = bad.flatMap((r) => issues.get(r.id)?.find((i) => i.bad)?.key ?? []);
  return (
    <Confirm title={t("add.ask")} action={t("add.askGo", { n: rows.length })} onConfirm={onConfirm} onClose={onClose}>
      {[
        t("add.askAbout", { n: rows.length, where }),
        off > 0 && t("add.askOff", { n: off }),
        noArchive > 0 && t("add.askNoArchive", { n: noArchive }),
        generic > 0 && t("add.askGeneric", { n: generic }),
        bad.length > 0 && t("add.askBad", { n: bad.length }),
      ]
        .filter(Boolean)
        .join(" ")}
      {[...new Set(why)].map((key) => (
        <div key={key}>
          {t("add.askWhy", {
            what: t(key, { id: "" }).replace(/\s*[«“][»”]/g, ""),
            n: why.filter((k) => k === key).length,
          })}
        </div>
      ))}
    </Confirm>
  );
}
