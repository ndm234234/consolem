import type { Rule, RuleContent, Unit } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import type { FieldSchema } from "../../../form/schema";
import { useUnitSchema } from "../../../form/useUnitSchema";
import { Sections } from "../../../ui/Sections";
import { ConditionRows } from "../editor/ConditionsCard";
import { ServerLine } from "../editor/ServerLine";
import { useExample } from "../editor/useExample";
import type { SaveError } from "../editor/useSave";
import { modeOf, modeSet } from "../model";
import { SwitchLine } from "../parts";
import { FlowLook } from "../scheme/Look";
import { SchemeBody } from "../scheme/SchemeCard";
import { useView } from "../view";
import type { RuleWords } from "../words";
import { worksIn } from "./flow";
import { FlowBody } from "./FlowCard";
import { MainFields, useObjectSections } from "./ObjectFields";
import { SCENARIO_OWN, useLaunchSection } from "./useLaunchSection";

interface Props {
  unit: Unit;
  content: RuleContent;
  rule: Rule;
  words: RuleWords;
  error: SaveError | null;
  /** Править ход нельзя: нет права или правило удаляется */
  locked: boolean;
  dirty: boolean;
  /** Сколько запусков идёт сейчас */
  live: number;
  onChange: (content: RuleContent) => void;
}
const NO_CHECKS: readonly string[] = [];
const NO_FIELDS: FieldSchema = {};

/** Вкладка «Настройка» сценария: поля его объекта по схеме вида и ход из правила. */
export function ScenarioConfig(props: Props) {
  const { unit, content: c, rule, words, error, locked, dirty, live, onChange } = props;
  const t = useT();
  const look = useView((s) => s.look);
  const schema = useUnitSchema(unit) ?? NO_FIELDS;
  const { main, groups } = useObjectSections(unit, schema, SCENARIO_OWN);
  const launch = useLaunchSection(unit, schema);
  const example = useExample(rule, c, words);
  const mode = modeOf(c);
  const { status } = rule;
  const at = (place: SaveError["place"]) => error?.place === place && error.text;
  // У сценария нет ни событий, ни времени запуска: их отказ показать больше негде
  const stray = at("triggers") || (!c.conditions.length && at("conditions"));
  const ctx = { content: c, words, selfId: rule.id, example, checks: NO_CHECKS };
  return (
    <>
      {stray && (
        <div className="nt err" role="alert">
          {stray}
        </div>
      )}
      <Sections
        page="work.scenario"
        items={[
          {
            id: "main",
            title: t("work.scenario"),
            sum: t(c.enabled ? "common.on" : "common.off"),
            body: (
              <>
                <fieldset disabled={locked} style={{ display: "contents" }}>
                  <SwitchLine
                    label={t("work.enabled")}
                    hint={t(c.enabled ? "work.enabledHint" : "work.offHint")}
                    on={c.enabled}
                    onChange={(on) => onChange({ ...c, enabled: on })}
                  />
                  {mode === "watch" && (
                    <p className="sub">
                      {t("work.watch")}{" "}
                      <button
                        type="button"
                        className="lk lk-act"
                        onClick={() => onChange({ ...c, ...modeSet("work"), logOnlySince: null })}
                      >
                        {t("work.watchOff")}
                      </button>
                    </p>
                  )}
                </fieldset>
                {live > 0 && <p className="sub">{t("work.live", { n: live })}</p>}
                <div className="g g-form">
                  <MainFields unit={unit} schema={schema} fields={main} />
                </div>
                {/* «Следит за событиями» — не про сценарий: его запускает задача. Отказ и «не проверено» — про него */}
                {status && status.state !== "off" && status.state !== "watching" && (
                  <ServerLine status={{ ...status, state: status.state }} dirty={dirty} />
                )}
              </>
            ),
          },
          ...(c.conditions.length
            ? [
                {
                  id: "cond",
                  title: t("rules.cond"),
                  body: (
                    <fieldset disabled={locked} style={{ display: "contents" }}>
                      {at("conditions") && (
                        <div className="nt err" role="alert">
                          {at("conditions")}
                        </div>
                      )}
                      <ConditionRows content={c} rule={rule} words={words} onChange={onChange} />
                    </fieldset>
                  ),
                },
              ]
            : []),
          {
            id: "flow",
            title: t("rules.work"),
            sum: t("work.points", { n: worksIn(c.steps) }),
            actions: <FlowLook />,
            body:
              look === "scheme" ? (
                <SchemeBody content={c} rule={rule} words={words} errors={at("steps") ? [error?.text ?? ""] : []} />
              ) : (
                <fieldset disabled={locked} style={{ display: "contents" }}>
                  {at("steps") && (
                    <div className="nt err" role="alert">
                      {at("steps")}
                    </div>
                  )}
                  <FlowBody {...ctx} onChange={onChange} />
                </fieldset>
              ),
          },
          ...groups,
          ...launch,
        ]}
      />
    </>
  );
}
