import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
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
import { usePage, useView, view } from "./view";
import { useTaskUnits } from "./work/objects";
import { NewTaskPage } from "./work/NewTaskPage";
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
  const problemText = useProblemText();
  const { rules, all, schedules, loading, failed } = useLists();
  if (loading) return <div className="sc" aria-busy="true" />;
  const gone = <Note bad text={failed ? problemText(failed) : t("rules.gone")} />;
  switch (page.type) {
    case "overview":
      return <Overview />;
    case "modes":
      return <ModesPage />;
    case "days":
      return <DaysPage />;
    case "between":
      return <BetweenPage />;
    case "rule": {
      const rule = rules.find((r) => r.id === page.id);
      if (rule) return <RulePage rule={rule} />;
      // По ссылке пришли в сценарий задачи: он есть, но страницы у него здесь нет
      return all.some((r) => r.id === page.id) ? <Note text={t("rules.hiddenScenario")} /> : gone;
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
    case "newTask":
      return <NewTaskPage from={page.from} gone={gone} />;
    case "schedule": {
      const schedule = schedules.find((s) => s.id === page.id);
      return schedule ? <SchedulePage schedule={schedule} /> : gone;
    }
    case "tasks":
      return <TasksPage />;
    case "task":
      return <TaskObject id={page.id} gone={gone} />;
    case "newSchedule":
      return <SchedulePage schedule={null} />;
  }
}

const Note = ({ text, bad }: { text: string; bad?: boolean }) => (
  <div className="sc">
    <div className={bad ? "nt err" : "nt"} role="status">
      {text}
    </div>
  </div>
);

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
