import type { Unit } from "../../core/api/gen/contract.schemas";
import type { PlanRow } from "../../core/draft/draft";
import { openDrafts, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { useDomains } from "../../core/domain/domain";
import { useSystem } from "../../core/kinds/SystemProvider";
import { asFields } from "../../form/schema";
import { PROVIDERS, secretsOf } from "./maps/model";
import { SETTINGS } from "./settings";
import { isOffline, useDrafted } from "./useSettings";
import { same, valueOf } from "./values";

/** Сервер не помнит прежних ключей и паролей: «Отменить» такую правку домена не вернёт. */
function useLosesSecret() {
  const { kinds } = useSystem();
  return (unit: Unit, edits: readonly Pick<PlanRow, "path" | "to">[]) => {
    const { properties } = asFields(kinds.get(unit.kind)?.schema);
    return edits.some(({ path: [, name = "", id, ...rest], to }) => {
      if (properties?.[name]?.writeOnly) return true;
      const provider = PROVIDERS.find((p) => p === id);
      const gone = name === "mapProviders" && provider && !rest.length && !to;
      return gone && secretsOf(provider).some((key) => unit.secrets?.[key] === true);
    });
  };
}
export function OptionPlanNote({ unit, rows }: { unit: Unit; rows: readonly PlanRow[] }) {
  const t = useT();
  const losesSecret = useLosesSecret();
  return losesSecret(unit, rows) && <p className="sub">{t("opt.plan.secret", { x: unit.name })}</p>;
}

/** Под таблицей плана раздела: можно ли отменить. */
export function OptionsNote() {
  const t = useT();
  const { can } = useSystem();
  // План раздела — правки всех доменов, что бы ни показывал рельс
  const domains = useDomains().data ?? [];
  const drafts = openDrafts(useDrafts((s) => s));
  const losesSecret = useLosesSecret();
  const edited = domains.flatMap((d) => drafts[d.uid] ?? []);
  const isLost = edited.some(({ base, edits }) =>
    losesSecret(
      base,
      edits.map(({ path, value }) => ({ path, to: value })),
    ),
  );
  // Правки доменов возвращает сервер, политику входа — сама консоль
  const canUndo = !edited.length || (can("createOperation") && can("revertOperation") && !isLost);
  return canUndo && <p className="sub">{t("opt.plan.undo")}</p>;
}

/** Поле правили сразу у всех доменов, а домена без связи в таблице плана нет: он останется с прежним значением. */
export function OfflineNote() {
  const t = useT();
  const drafted = useDrafted();
  const domains = useDomains().data ?? [];
  const online = domains.filter((d) => !isOffline(d));
  const left = domains.filter(isOffline).filter((d) =>
    SETTINGS.some((setting) => {
      if (!setting.property) return false;
      const [next, ...rest] = online.map((o) => valueOf(setting, drafted(o), undefined));
      const isEdited = online.some(
        (o) => !same(valueOf(setting, drafted(o), undefined), valueOf(setting, o, undefined)),
      );
      return isEdited && rest.every((v) => same(v, next)) && !same(valueOf(setting, d, undefined), next);
    }),
  );
  return (
    left.length > 0 && (
      <p className="sub">{t("opt.plan.offline", { n: left.length, list: left.map((d) => d.name).join(", ") })}</p>
    )
  );
}
