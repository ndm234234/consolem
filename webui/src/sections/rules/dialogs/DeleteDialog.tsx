import { useQueries } from "@tanstack/react-query";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Confirm } from "../../../ui/Confirm";
import { allSteps, isScenario, isSystemStep } from "../model";
import { firesQuery, useLists, versionsQuery } from "../queries";
import { useRuleActions } from "../useRuleActions";
import { useView } from "../view";
import { useDeletable, useScenarios } from "../work/objects";
import { nameItems } from "./NameList";

const CALLERS = 5;
/** Удалить правила: что пропадёт, потом отсчёт. */
export function DeleteDialog({ ids, onClose }: { ids: readonly string[]; onClose: () => void }) {
  const t = useT();
  const { can } = useSystem();
  const { rules } = useLists();
  const { deleteLater } = useRuleActions();
  const draft = useView((s) => s.draft);
  const scenarios = useScenarios();
  const deletable = useDeletable();
  const named = rules.filter((r) => ids.includes(r.id));
  const list = named.filter(deletable);
  const kept = named.filter((r) => !deletable(r));
  const buttons = list.filter((r) => r.operatorMenu).length;
  const drafted = list.find((r) => r.id === draft?.id);
  // «История версий» пропадёт, только если она есть: у правила без версий строки нет
  const versions = useQueries({
    queries: ids.map((id) => ({ ...versionsQuery(id), enabled: can("listRuleVersions") })),
  });
  const history = versions.some((q) => !!q.data?.length);
  const callers = rules.filter(
    (r) =>
      !list.some((x) => x.id === r.id) &&
      allSteps(r.steps).some((s) => isSystemStep(s) && s.ruleId !== undefined && list.some((x) => x.id === s.ruleId)),
  );
  const works = list.filter(isScenario);
  const all = works.length === named.length;
  // Удаление идущие запуски сценария не останавливает: человек должен это знать
  const live = useQueries({
    queries: works.map((r) => ({ ...firesQuery(r.id), enabled: can("listRuleFires") })),
  })
    .flatMap((q) => q.data ?? [])
    .filter((f) => f.by === "work" && f.result === "waiting").length;
  const n = list.length;
  const label = n === 1 && list[0] ? `«${list[0].name}»` : t("rules.count", { n });
  if (!named.length) return null;
  return (
    <Confirm
      title={t(all ? "work.deleteScenario" : "rules.deleteTitle", { n })}
      warn={live ? t("work.deleteLive", { n: live }) : undefined}
      action={t("rules.deleteDo")}
      {...(n > 0 ? { count: n } : { off: t("rules.deleteKept") })}
      onConfirm={() =>
        deleteLater(
          // Объект сценария удаляется вместе с правилом: пока идёт отсчёт, его тоже не правят
          list.flatMap((r) => [r.id, ...(isScenario(r) ? [scenarios.of(r.id)?.uid ?? []].flat() : [])]),
          label,
        )
      }
      onClose={onClose}
    >
      {kept.length > 0 && (
        <>
          <p>{t("rules.deleteKept")}</p>
          <ul className="bk-del">{nameItems(kept, t)}</ul>
        </>
      )}
      {n > 0 && <p>{t("rules.deleteLoss")}</p>}
      <ul className="bk-del">
        {nameItems(list, t)}
        {history && <li>{t("rules.deleteHistory", { n })}</li>}
        {buttons > 0 && <li>{t("rules.deleteButtons", { n: buttons })}</li>}
        {drafted && <li>{t("rules.deleteDraft", { name: drafted.name })}</li>}
      </ul>
      {callers.length > 0 && (
        <>
          <p>{t("rules.deleteCallers")}</p>
          <ul className="bk-del">
            {callers.slice(0, CALLERS).map((r) => (
              <li key={r.id}>{t("rules.deleteCaller", { name: r.name, n })}</li>
            ))}
          </ul>
        </>
      )}
      {n > 0 && <p>{t(all ? "work.deleteStays" : "rules.deleteStays")}</p>}
    </Confirm>
  );
}
