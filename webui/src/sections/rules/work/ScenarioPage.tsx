import type { RuleContent, Unit } from "../../../core/api/gen/contract.schemas";
import { useQuery } from "@tanstack/react-query";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import type { FieldSchema } from "../../../form/schema";
import { useUnitSchema } from "../../../form/useUnitSchema";
import { Icon } from "../../../ui/Icon";
import { Sections } from "../../../ui/Sections";
import { PageHead, PageTabs } from "../parts";
import { firesQuery } from "../queries";
import { usePage } from "../view";
import { useRuleWords } from "../words";
import { MainFields, ObjectFoot, ObjectMore, PendingBand, useObjectSections } from "./ObjectFields";
import { useScenarios } from "./objects";
import { RunsTab } from "./RunsTab";
import { SCENARIO_OWN, useLaunchSection } from "./useLaunchSection";
import { useRuns } from "./useRuns";

const NO_FIELDS: FieldSchema = {};
const NO_RULES: readonly RuleContent[] = [];
/** Карточка сценария, у которого нет своего хода: поля объекта. С ходом он — карточка правила (RulePage). */
export function ScenarioPage({ unit }: { unit: Unit }) {
  const t = useT();
  const { open, openTab, tab: wanted } = usePage();
  const { of, flow } = useScenarios();
  const schema = useUnitSchema(unit) ?? NO_FIELDS;
  const { main, groups } = useObjectSections(unit, schema, SCENARIO_OWN);
  const launch = useLaunchSection(unit, schema);
  const shared = flow(unit);
  const own = shared !== undefined && of(shared.id)?.uid === unit.uid;
  // Запустить сценарий без хода нельзя, но его работы могла завести сама система: они ждут
  const { can } = useSystem();
  // Ход общий с другим сценарием: его журнал — и о чужих запусках, свои карточка спросит по работе
  const fires = useQuery({ ...firesQuery(shared?.id ?? ""), enabled: own && can("listRuleFires") });
  const { runs, failed } = useRuns(unit, fires);
  const n = runs?.length ?? 0;
  const tabs = n > 0 || !!failed;
  const tab = wanted === "runs" && tabs ? "runs" : "cfg";
  const words = useRuleWords(NO_RULES);
  return (
    <>
      <PageHead
        under={t("rules.group.work")}
        title={
          <span className="rl-h1" title={unit.name}>
            <span className="rl-ic">
              <Icon name="circle-pause" size={14} />
            </span>{" "}
            {unit.name}
          </span>
        }
        actions={<ObjectMore what="scenario" unit={unit} />}
      >
        {tabs && (
          <PageTabs
            tabs={[
              { id: "cfg", label: t("rules.tab.cfg") },
              {
                id: "runs",
                label: (
                  <>
                    {t("rules.tab.runs")} <span className="acc-tabcnt">{n}</span>
                  </>
                ),
              },
            ]}
            value={tab}
            onChange={(id) => openTab({ type: "scenario", id: unit.uid }, id)}
          />
        )}
      </PageHead>
      <div className="sc">
        <PendingBand uid={unit.uid} />
        {tab === "runs" ? (
          <RunsTab
            key={unit.uid}
            scenario={unit}
            rule={shared}
            {...{ runs, failed, words }}
            whyNoRetry={t("work.run.why.page")}
          />
        ) : (
          <Sections
            page="work.scenario"
            items={[
              {
                id: "main",
                title: t("work.scenario"),
                body: (
                  <div className="g g-form">
                    <MainFields unit={unit} schema={schema} fields={main} />
                  </div>
                ),
              },
              {
                id: "flow",
                title: t("rules.work"),
                sum: t(own ? "work.flowThereShort" : shared ? "work.sharedShort" : "work.noFlowShort"),
                body: shared ? (
                  <p className="sub">
                    {t(own ? "work.flowThere" : "work.shared")}{" "}
                    <button type="button" className="lk" onClick={() => open({ type: "rule", id: shared.id })}>
                      {of(shared.id)?.name ?? shared.name}
                    </button>
                  </p>
                ) : (
                  <p className="sub">{t("work.noFlow")}</p>
                ),
              },
              ...groups,
              ...launch,
            ]}
          />
        )}
      </div>
      <ObjectFoot uid={unit.uid} />
    </>
  );
}
