import { useQueries } from "@tanstack/react-query";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Confirm } from "../../../ui/Confirm";
import { allSteps, isScenario, isSystemStep } from "../model";
import { firesQuery, useLists, versionsQuery } from "../queries";
import { useRuleActions } from "../useRuleActions";
import { useView } from "../view";
import { useScenarios } from "../work/objects";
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
  // У сценария имя одно: его объекта
  const list = rules.filter((r) => ids.includes(r.id)).map((r) => ({ ...r, name: scenarios.of(r.id)?.name ?? r.name }));
  const buttons = list.filter((r) => r.operatorMenu).length;
  const drafted = list.find((r) => r.id === draft?.id);
  // «История версий» пропадёт, только если она есть: у правила без версий строки нет
  const versions = useQueries({
    queries: ids.map((id) => ({ ...versionsQuery(id), enabled: can("listRuleVersions") })),
  });
  const history = versions.some((q) => !!q.data?.length);
  const callers = rules.filter(
    (r) =>
      !ids.includes(r.id) &&
      allSteps(r.steps).some((s) => isSystemStep(s) && s.ruleId !== undefined && ids.includes(s.ruleId)),
  );
  const works = list.filter(isScenario);
  const all = works.length === list.length;
  // Удаление идущие запуски сценария не останавливает: человек должен это знать
  const live = useQueries({
    queries: works.map((r) => ({ ...firesQuery(r.id), enabled: can("listRuleFires") })),
  })
    .flatMap((q) => q.data ?? [])
    .filter((f) => f.by === "work" && f.result === "waiting").length;
  const n = list.length;
  const label = n === 1 && list[0] ? `«${list[0].name}»` : t("rules.count", { n });
  if (!n) return null;
  return (
    <Confirm
      title={t(all ? "work.deleteScenario" : "rules.deleteTitle", { n })}
      warn={live ? t("work.deleteLive", { n: live }) : undefined}
      action={t("rules.deleteDo")}
      count={n}
      onConfirm={() =>
        deleteLater(
          // Объект сценария удаляется вместе с правилом: пока идёт отсчёт, его тоже не правят
          list.flatMap((r) => [r.id, ...(isScenario(r) ? [scenarios.of(r.id)?.uid ?? []].flat() : [])]),
          label,
        )
      }
      onClose={onClose}
    >
      <p>{t("rules.deleteLoss")}</p>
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
      <p>{t(all ? "work.deleteStays" : "rules.deleteStays")}</p>
    </Confirm>
  );
}
