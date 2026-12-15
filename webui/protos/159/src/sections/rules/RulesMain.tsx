import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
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
import { usePage, useView } from "./view";
import { LibraryPage } from "./work/LibraryPage";
import { PartPage } from "./work/PartPage";
import { ProtoBar } from "./work/ProtoBar";
import { ScenarioPage } from "./work/ScenarioPage";
import { WorkDialogs } from "./work/WorkDialogs";

/** Содержимое раздела «Автоматизация». */
export function RulesMain() {
  const { page } = usePage();
  const run = useView((s) => s.newRun);
  return (
    <>
      <PageBody key={page.type === "new" ? `${pageOption(page)}#${run}` : pageOption(page)} page={page} />
      <RuleDialogs />
      <WorkDialogs />
      <ProtoBar />
    </>
  );
}

function PageBody({ page }: { page: Page }) {
  const t = useT();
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
    case "modes":
      return <ModesPage />;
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
    case "schedule": {
      const schedule = schedules.find((s) => s.id === page.id);
      return schedule ? <SchedulePage schedule={schedule} /> : gone;
    }
    case "scenario":
      return <ScenarioPage id={page.id} />;
    case "part":
      return <PartPage id={page.id} />;
    case "library":
      return <LibraryPage />;
    case "newSchedule":
      return <SchedulePage schedule={null} />;
  }
}
