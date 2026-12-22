import { useEffect, useRef } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { same, shown, valueAt } from "../../../core/draft/draft";
import { covers, editUnit, useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { ChangedAt } from "../../../form/ChangedMark";
import { useFieldError } from "../../../form/errorText";
import { Field } from "../../../form/Field";
import { isReadOnly, type FieldSchema } from "../../../form/schema";
import { UnitField } from "../../../form/SchemaFields";
import { useUnitSchema } from "../../../form/useUnitSchema";
import { launchFields } from "../../../form/work/launch";
import { MinutesField } from "../../../form/work/MinutesField";
import { Icon } from "../../../ui/Icon";
import { Sections } from "../../../ui/Sections";
import { PageHead } from "../parts";
import { usePage } from "../view";
import { OUTCOMES } from "./flow";
import { InstallButton } from "./InstallButton";
import { LaunchFields } from "./LaunchFields";
import { MainFields, ObjectFoot, ObjectMore, PendingBand, useObjectLocked, useObjectSections } from "./ObjectFields";
import { useTaskUses } from "./objects";
import { takesPack } from "./packages";
import { ensureAIParams } from "./useWorkForm";
import "./flow.css";

// Исходы и параметры правятся через черновик; срок — в минутах
const OWN = ["outcomes", "paramsSchema", "timeoutSec", "packageId", "entry"];
const TIMEOUT = ["properties", "timeoutSec"];
const OUTCOMES_PATH = ["properties", "outcomes"];
const PARAMS_PATH = ["properties", "paramsSchema"];
const AI_MODELS_PATH = ["properties", "aiModels"];
const PACKAGE_PATH = ["properties", "packageId"];
const ENTRY_PATH = ["properties", "entry"];
const NO_FIELDS: FieldSchema = {};

/** Карточка задания: что запускает, какие исходы и параметры принимает, какие сценарии его используют. */
export function TaskPage({ unit }: { unit: Unit }) {
  const t = useT();
  const system = useSystem();
  const { open } = usePage();
  const schema = useUnitSchema(unit) ?? NO_FIELDS;
  const { main, groups } = useObjectSections(unit, schema, OWN);
  const uses = useTaskUses()(unit.uid);
  const has = (name: string) => schema.properties?.[name] !== undefined;
  const outcomesSchema = schema.properties?.["outcomes"];
  const packageSchema = schema.properties?.["packageId"];
  const entrySchema = schema.properties?.["entry"];
  const locked = useObjectLocked(unit);
  const pkgVal = useDrafts((s) => shown(unit, s.drafts[unit.uid], PACKAGE_PATH));
  const hasPackage = typeof pkgVal === "string" && pkgVal.trim() !== "";
  const paramsVal = useDrafts((s) => shown(unit, s.drafts[unit.uid], PARAMS_PATH));
  const aiModelsVal = useDrafts((s) => shown(unit, s.drafts[unit.uid], AI_MODELS_PATH));
  const aiCount = Array.isArray(aiModelsVal)
    ? aiModelsVal.filter((v) => typeof v === "string" && v.trim() !== "").length
    : 0;
  // Требовать модель можно, только если система даёт её выбрать
  const needPackageOrAi = Boolean(packageSchema) && has("aiModels") && !hasPackage && aiCount === 0;
  const hasParamsSchema = has("paramsSchema");
  const prevAIRef = useRef<{ uid: string; count: number }>({ uid: unit.uid, count: aiCount });
  useEffect(() => {
    if (prevAIRef.current.uid !== unit.uid) {
      prevAIRef.current = { uid: unit.uid, count: aiCount };
      return;
    }
    const prev = prevAIRef.current.count;
    prevAIRef.current.count = aiCount;
    if (prev === 0 && aiCount >= 1 && hasParamsSchema) {
      const ensured = ensureAIParams(paramsVal, {
        maxModels: t("agt.work.paramMaxModels"),
        skills: t("agt.work.paramSkills"),
      });
      if (ensured) editUnit(unit, PARAMS_PATH, ensured);
    }
  }, [unit, aiCount, hasParamsSchema, paramsVal, t]);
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
                <div className="g g-form">
                  <MainFields unit={unit} schema={schema} fields={main} />
                  {packageSchema && (
                    <UnitField
                      unit={unit}
                      parent={schema}
                      path={PACKAGE_PATH}
                      schema={packageSchema}
                      locked={locked}
                      hint={
                        needPackageOrAi ? (
                          <div className="fld-err" role="alert">
                            {t("agt.work.needPackageOrAi")}
                          </div>
                        ) : !hasPackage && has("aiModels") ? (
                          <small className="sub">{t("agt.work.noPackageAiHint")}</small>
                        ) : undefined
                      }
                    />
                  )}
                  {hasPackage && entrySchema && (
                    <UnitField unit={unit} parent={schema} path={ENTRY_PATH} schema={entrySchema} locked={locked} />
                  )}
                  {has("timeoutSec") && <Timeout unit={unit} />}
                  {outcomesSchema && <OutcomesField unit={unit} schema={outcomesSchema} />}
                </div>
              ),
            },
            ...groups,
            ...(has("paramsSchema")
              ? [
                  {
                    id: "params",
                    title: t("work.paramsTitle"),
                    sum: t("work.fields", { n: launchFields(paramsVal).length }),
                    mark: <ChangedAt unit={unit} path={PARAMS_PATH} />,
                    body: <LaunchFields unit={unit} />,
                  },
                ]
              : []),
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

function OutcomesField({ unit, schema }: { unit: Unit; schema: FieldSchema }) {
  const t = useT();
  const errorText = useFieldError();
  const locked = useObjectLocked(unit, "outcomes") || isReadOnly(schema);
  const value = useDrafts((s) => shown(unit, s.drafts[unit.uid], OUTCOMES_PATH));
  const error = useDrafts((s) => s.errors[unit.uid])?.find((e) => covers(e, OUTCOMES_PATH));
  const changed = !same(value, valueAt(unit, OUTCOMES_PATH));
  const outcomeNames = Object.fromEntries(OUTCOMES.map((o) => [o, { text: t(`rules.outcome.${o}`) }]));
  const named = schema.items ? { ...schema, items: { ...schema.items, "x-enum-labels": outcomeNames } } : schema;
  return (
    <div className="wk-outcomes-field">
      <Field
        name="outcomes"
        label={t("work.outcomesField")}
        schema={named}
        value={value}
        readOnly={locked}
        changed={changed}
        error={error && errorText(error)}
        hint={<small className="sub">{t("agt.work.outcomesEditHint")}</small>}
        onChange={(v) => {
          const list = Array.isArray(v) ? v : [];
          editUnit(unit, OUTCOMES_PATH, !list.length && unit.properties["outcomes"] === undefined ? undefined : list);
        }}
      />
    </div>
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
