import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { FieldSchema } from "../../../form/schema";
import { useUnitSchema } from "../../../form/useUnitSchema";
import { Icon } from "../../../ui/Icon";
import { Sections } from "../../../ui/Sections";
import { PageHead } from "../parts";
import { usePage } from "../view";
import { MainFields, ObjectFoot, ObjectMore, PendingBand, useObjectSections } from "./ObjectFields";
import { useScenarios } from "./objects";
import { SCENARIO_OWN, useLaunchSection } from "./useLaunchSection";

const NO_FIELDS: FieldSchema = {};
/** Карточка сценария, у которого нет своего хода: поля объекта. С ходом он — карточка правила (RulePage). */
export function ScenarioPage({ unit }: { unit: Unit }) {
  const t = useT();
  const { open } = usePage();
  const { of, flow } = useScenarios();
  const schema = useUnitSchema(unit) ?? NO_FIELDS;
  const { main, groups } = useObjectSections(unit, schema, SCENARIO_OWN);
  const launch = useLaunchSection(unit, schema);
  const shared = flow(unit);
  const own = shared !== undefined && of(shared.id)?.uid === unit.uid;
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
      />
      <div className="sc">
        <PendingBand uid={unit.uid} />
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
      </div>
      <ObjectFoot uid={unit.uid} />
    </>
  );
}
