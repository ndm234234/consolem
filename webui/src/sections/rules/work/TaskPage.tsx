import type { Unit } from "../../../core/api/gen/contract.schemas";
import { shown } from "../../../core/draft/draft";
import { covers, editUnit, useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { ChangedAt } from "../../../form/ChangedMark";
import { useFieldError } from "../../../form/errorText";
import type { FieldSchema } from "../../../form/schema";
import { useUnitSchema } from "../../../form/useUnitSchema";
import { launchFields, launchText } from "../../../form/work/launch";
import { MinutesField } from "../../../form/work/MinutesField";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Icon } from "../../../ui/Icon";
import { Sections } from "../../../ui/Sections";
import { PageHead } from "../parts";
import { usePage } from "../view";
import { MainFields, ObjectFoot, ObjectMore, PendingBand, useObjectLocked, useObjectSections } from "./ObjectFields";
import { InstallButton } from "./InstallButton";
import { useTaskUses } from "./objects";
import { takesPack } from "./packages";
import { taskOf } from "./tasks";
import "./flow.css";

// Исходы и параметры задаёт программа задания: консоль их показывает; срок — в минутах
const OWN = ["outcomes", "paramsSchema", "timeoutSec"];
const TIMEOUT = ["properties", "timeoutSec"];
const NO_FIELDS: FieldSchema = {};

/** Карточка задания: что запускает и какие сценарии его используют. */
export function TaskPage({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const { open } = usePage();
  const schema = useUnitSchema(unit) ?? NO_FIELDS;
  const { main, groups } = useObjectSections(unit, schema, OWN);
  const uses = useTaskUses()(unit.uid);
  const has = (name: string) => schema.properties?.[name] !== undefined;
  const { outcomes } = taskOf(unit);
  const params = launchFields(unit.properties["paramsSchema"]);
  return (
    <>
      <PageHead
        under={t("rules.work.tasks")}
        title={
          <span className="rl-h1" title={unit.name}>
            <span className="rl-ic">
              <Icon name="puzzle" size={14} />
            </span>{" "}
            {unit.name}
          </span>
        }
        actions={<ObjectMore what="task" unit={unit} />}
      />
      <div className="sc">
        <PendingBand uid={unit.uid} />
        <Sections
          page="work.task"
          items={[
            {
              id: "what",
              title: t("work.what"),
              ...(takesPack(system, unit.kind) && { actions: <InstallButton /> }),
              body: (
                <>
                  <div className="g g-form">
                    <MainFields unit={unit} schema={schema} fields={main} />
                    {has("timeoutSec") && <Timeout unit={unit} />}
                  </div>
                  {has("outcomes") && (
                    <div className="wk-in">
                      <span className="sub">{t("work.outcomes")}</span>
                      {outcomes.map((o) => (
                        <span key={o} className={`wk-badge ${o}`}>
                          {t(`rules.outcome.${o}`)}
                        </span>
                      ))}
                    </div>
                  )}
                  {params.length > 0 && (
                    <div className="wk-in">
                      <span className="sub">{t("work.params")}</span>
                      {params.map((f) => (
                        <span key={f.code} className="wk-badge" title={launchText(f, t)}>
                          {f.title || f.code}
                          {f.required && " *"}
                        </span>
                      ))}
                    </div>
                  )}
                </>
              ),
            },
            ...groups,
            {
              id: "uses",
              title: t("work.uses"),
              sum: String(uses.length),
              body: uses.length ? (
                <div className="wk-uses">
                  {uses.map(({ ruleId, name }) => (
                    <button
                      key={ruleId}
                      type="button"
                      className="lk"
                      onClick={() => open({ type: "rule", id: ruleId })}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="sub">{t("work.unused")}</p>
              ),
            },
          ]}
        />
      </div>
      <ObjectFoot uid={unit.uid} />
    </>
  );
}

function Timeout({ unit }: { unit: Unit }) {
  const t = useT();
  const errorText = useFieldError();
  const locked = useObjectLocked(unit, "timeoutSec");
  const value = useDrafts((s) => shown(unit, s.drafts[unit.uid], TIMEOUT));
  const error = useDrafts((s) => s.errors[unit.uid])?.find((e) => covers(e, TIMEOUT));
  return (
    <MinutesField
      label={
        <>
          {t("work.timeout")}
          <ChangedAt unit={unit} path={TIMEOUT} />
        </>
      }
      value={typeof value === "number" ? value : null}
      placeholder={t("work.limitNone")}
      disabled={locked}
      error={error && errorText(error)}
      // Срока не было — стёртое поле возвращает то, что на сервере: без него
      onChange={(sec) =>
        editUnit(unit, TIMEOUT, sec ?? (unit.properties["timeoutSec"] === undefined ? undefined : null))
      }
    />
  );
}
