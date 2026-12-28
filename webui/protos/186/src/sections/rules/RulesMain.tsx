import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { hasWork } from "../../core/kinds/work";
import { AgtSettingsPage } from "./agt/AgtSettingsPage";
import { BetweenPage } from "./BetweenPage";
import { RuleDialogs } from "./dialogs/RuleDialogs";
import { contentOf } from "./model";
import { ModesPage } from "./modes/ModesPage";
import { NewRulePage } from "./NewRulePage";
import { Overview } from "./Overview";
import { useLists } from "./queries";
import { RulePage } from "./RulePage";
import { DaysPage } from "./schedule/DaysPage";
import { SchedulePage } from "./schedule/SchedulePage";
import { pageOption, type Page } from "../../core/nav/rulesPage";
import { ScriptPage } from "./scripts/ScriptPage";
import { hasScripts, useScripts } from "./scripts/scripts";
import { ScriptsPage } from "./scripts/ScriptsPage";
import { usePage, useView, view } from "./view";
import { useScenarios, useTaskUnits } from "./work/objects";
import { NewWorkPage } from "./work/NewWorkPage";
import { ScenarioPage } from "./work/ScenarioPage";
import { TaskPage } from "./work/TaskPage";
import { TasksPage } from "./work/TasksPage";
import { useQuery } from "@tanstack/react-query";
import { unitQuery } from "../../core/units/queries";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { useEffect, type ReactNode } from "react";

/** Содержимое раздела «Автоматизация». */
export function RulesMain() {
  const { page } = usePage();
  const run = useView((s) => s.newRun);
  // Страница, которую просили сразу создать, не открылась: позже она сама создавать не должна
  useEffect(() => {
    const { asked } = view.getState();
    if (asked && asked !== page.type) view.setState({ asked: null });
  }, [page.type]);
  return (
    <>
      <PageBody key={page.type === "new" ? `${pageOption(page)}#${run}` : pageOption(page)} page={page} />
      <RuleDialogs />
    </>
  );
}

function PageBody({ page }: { page: Page }) {
  const t = useT();
  const system = useSystem();
  const { can } = system;
  const problemText = useProblemText();
  const { rules, schedules, loading, failed } = useLists();
  if (loading) return <div className="sc" aria-busy="true" />;
  const gone = (
    <div className="sc">
      <div className="nt err" role="status">
        {failed ? problemText(failed) : t("rules.gone")}
      </div>
    </div>
  );
  switch (page.type) {
    case "overview":
      return <Overview />;
    case "credentials":
      return hasWork(system) ? <AgtSettingsPage /> : <Overview />;
    case "modes":
      return can("getModes") ? <ModesPage /> : <Overview />;
    case "days":
      return <DaysPage />;
    case "between":
      return <BetweenPage />;
    case "rule": {
      const rule = rules.find((r) => r.id === page.id);
      return rule ? <RulePage rule={rule} /> : gone;
    }
    case "new": {
      const source = rules.find((r) => r.id === page.from);
      return (
        <NewRulePage
          start={page.start}
          template={page.from}
          copy={source && contentOf(source)}
          unit={page.unit}
          seed={page.seed}
        />
      );
    }
    case "newWork":
      return <NewWorkPage what={page.what} from={page.from} gone={gone} />;
    case "schedule": {
      const schedule = schedules.find((s) => s.id === page.id);
      return schedule ? <SchedulePage schedule={schedule} /> : gone;
    }
    case "tasks":
      return hasWork(system) ? <TasksPage /> : <Overview />;
    case "task":
      return <TaskObject id={page.id} gone={gone} />;
    case "scripts":
      return hasScripts(system) ? <ScriptsPage /> : <Overview />;
    case "script":
      return <ScriptObject id={page.id} gone={gone} />;
    case "scenario":
      return <ScenarioObject id={page.id} gone={gone} />;
    case "newSchedule":
      return <SchedulePage schedule={null} />;
  }
}

interface ObjectProps {
  id: string;
  gone: ReactNode;
}
/** Объект страницы: из перечня, пока не прочитан сам. undefined — ещё читается, null — его нет. */
function useObject(id: string, units: readonly Unit[] | null): Unit | null | undefined {
  const listed = units?.find((u) => u.uid === id);
  // Список перечитывается позже объекта: поле на миг показало бы прежнее
  // Перечня объектов система не даёт — верен сам объект
  const alone = !useSystem().can("listUnits");
  const { data: own, isError } = useQuery({ ...unitQuery(id), enabled: alone || listed !== undefined });
  if (alone) return own ?? (isError ? null : undefined);
  return units === null ? undefined : listed ? (own ?? listed) : null;
}
const Reading = () => <div className="sc" aria-busy="true" />;
function TaskObject({ id, gone }: ObjectProps) {
  const unit = useObject(id, useTaskUnits().units);
  return unit ? <TaskPage unit={unit} /> : unit === null ? gone : <Reading />;
}
function ScriptObject({ id, gone }: ObjectProps) {
  const t = useT();
  const { units, failed } = useScripts();
  const unit = useObject(id, units);
  if (unit === undefined && failed)
    return (
      <div className="sc">
        <p className="sub">{t("script.unread")}</p>
      </div>
    );
  return unit ? <ScriptPage unit={unit} /> : unit === null ? gone : <Reading />;
}
function ScenarioObject({ id, gone }: ObjectProps) {
  const { units, of, flow } = useScenarios();
  const draft = useView((s) => s.draft);
  const unit = useObject(id, units);
  if (!unit) return unit === null ? gone : <Reading />;
  const rule = flow(unit);
  // Черновик другого правила страница этого затёрла бы: ход — по ссылке, она о черновике спросит
  const busy = !!draft && draft.option !== pageOption({ type: "rule", id: rule?.id ?? "" });
  return rule && !busy && of(rule.id)?.uid === id ? <RulePage rule={rule} /> : <ScenarioPage unit={unit} />;
}
