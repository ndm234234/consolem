import { useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { same } from "../../../core/draft/draft";
import { useT } from "../../../core/i18n/I18n";
import { useText } from "../../../core/i18n/useText";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { WidthGrip } from "../../../ui/WidthGrip";
import { solve, type FieldSchema } from "../../schema";
import { Conditions } from "../Conditions";
import { familyOf, type Settings } from "../family";
import { FineSection } from "../FineSection";
import { ArchiveSection, ClassSection, SizeSection } from "../sections";
import { CameraZones, type Look } from "./CameraZones";
import { useColumns } from "./columns";
import { editWizard, putField, setFieldErrors, type WizardDraft } from "./draft";
import { KindForm, RuleForm } from "./KindForm";
import { changedCount } from "./kindFields";
import { needsLine, type Choice } from "./plan";
import type { WizardPlan } from "./usePlan";
import { useWizard } from "./draft";
import { changesOf, isPipeline, pipelineOf, type PipeErrors } from "../pipeline/pipeline";
import { PipelineForm } from "../pipeline/PipelineForm";
import { zoneOf, zoneText } from "./zone";

// Границы столбцов и меньше чего свойства не станут
const GAPS = 24;
const PROPS_MIN = 280;

interface Props {
  draft: WizardDraft;
  plan: WizardPlan;
  onNext: () => void;
}
/** Шаг «Настройка»: зоны каждой камеры и общие свойства детектора. */
export function SetupStep({ draft, plan: { fit, choice, schema }, onNext }: Props) {
  const t = useT();
  const text = useText();
  const setPicked = (at: string) => editWizard(() => ({ at }));
  const [look, setLook] = useState<Look>({ frozen: false, hidden: false });
  const { columns, put, style } = useColumns();
  const camera = fit.find((c) => c.uid === draft.at) ?? fit[0];
  if (!choice || !camera) return null;
  const values = { ...choice.values, ...draft.values, ...draft.zones[camera.uid]?.values };
  const fields = solve(schema, values).properties ?? {};
  const settings: Settings = {
    family: familyOf(values),
    values: choice.option?.sensitivityMin != null ? { sensitivity: choice.option.sensitivityMin, ...values } : values,
    builtin: values["builtin"] === true,
    option: choice.option,
    domainId: camera.domainId ?? null,
    fresh: true,
    streams: [],
    open: () => true,
    // Калибровку скорости рисуют в окне готового детектора
    has: (name) => name !== "speedCalibArea" && fields[name] !== undefined && !fields[name]["x-hidden"],
    label: (name) => text(fields[name]?.["x-label"]) || name,
    set: (name, value, byDefault) =>
      editWizard((d) =>
        putField(d, camera.uid, name, byDefault !== undefined && same(value, byDefault) ? undefined : value),
      ),
  };
  // Свойства — одни на все камеры плана: линию одной камеры они не видят, направление — «A → B», как в старой
  const common: Settings = { ...settings, values: { ...settings.values, zone: undefined } };
  const servers = [...new Set(fit.map((c) => c.properties["serverId"]))].filter((s) => typeof s === "string");
  const done = (c: Unit) => draft.zones[c.uid] !== undefined && !needsLine(choice, draft.zones[c.uid]);
  return (
    <section className="cp-col">
      <div className="dc-z dc-z3" style={style}>
        <div className="dc-z-list">
          <div className="dc-z-cnt">{t("det.wz.set", { n: fit.filter(done).length, total: fit.length })}</div>
          {fit.map((c) => (
            <CameraRow
              key={c.uid}
              camera={c}
              choice={choice}
              draft={draft}
              on={c === camera}
              done={done(c)}
              onPick={() => setPicked(c.uid)}
            />
          ))}
        </div>
        <WidthGrip
          label={t("det.wz.listWidth")}
          title={t("det.wz.gripHint", { what: t("det.wz.listWidth") })}
          min={160}
          max={(total) => Math.min(420, total - 240 - GAPS - PROPS_MIN)}
          onWidth={(px) => put("l", px)}
        />
        <CameraZones
          key={camera.uid}
          camera={camera}
          choice={choice}
          draft={draft}
          settings={settings}
          all={fit}
          look={look}
          onLook={setLook}
          onPick={setPicked}
          onNext={onNext}
        />
        <WidthGrip
          label={t("det.wz.frameWidth")}
          title={t("det.wz.gripHint", { what: t("det.wz.frameWidth") })}
          min={240}
          max={(total) => total - (columns.l ?? 220) - GAPS - PROPS_MIN}
          onWidth={(px) => put("v", px)}
        />
        <Properties
          choice={choice}
          draft={draft}
          settings={common}
          schema={schema}
          total={fit.length}
          servers={servers}
          zoned={draft.zones[camera.uid]?.values["zone"] !== undefined}
        />
      </div>
    </section>
  );
}

interface RowProps {
  camera: Unit;
  choice: Choice;
  draft: WizardDraft;
  on: boolean;
  done: boolean;
  onPick: () => void;
}
function CameraRow({ camera, choice, draft, on, done, onPick }: RowProps) {
  const t = useT();
  const copied = draft.zones[camera.uid]?.from !== undefined;
  return (
    <button type="button" className={on ? "dc-z-row on" : "dc-z-row"} aria-current={on} onClick={onPick}>
      <span
        className={["dc-z-mark", done && "on", done && copied && "copy"].filter(Boolean).join(" ")}
        {...(done && { title: t(copied ? "det.wz.zoneCopied" : "det.wz.zoneDrawn") })}
      >
        {done && <Icon name="check" size={11} />}
      </span>
      <span className="dc-z-t">
        <b>{camera.name}</b>
        <small>
          {choice.name} · <ZoneText camera={camera.uid} choice={choice} draft={draft} />
        </small>
      </span>
    </button>
  );
}

/** Что нарисовано на кадре камеры. */
export function ZoneText({ camera, choice, draft }: { camera: string; choice: Choice; draft: WizardDraft }) {
  const t = useT();
  const drawn = draft.zones[camera];
  if (needsLine(choice, drawn))
    return (
      <span className="dl-warn">
        <Icon name="triangle-alert" size={11} /> {t("det.wz.noLineYet")}
      </span>
    );
  const what = zoneText(zoneOf(drawn?.values["zone"]), t);
  return [what, drawn?.from !== undefined && t("det.wz.copy")].filter(Boolean).join(" · ");
}

// Остальные виды настраивают в окне готового детектора
const SET_HERE: ReadonlySet<string> = new Set([
  "motion",
  "tracker",
  "neural",
  "linecross",
  "lpr",
  "crowd",
  "abandoned",
]);

interface PropertiesProps {
  choice: Choice;
  draft: WizardDraft;
  settings: Settings;
  schema: FieldSchema;
  total: number;
  servers: readonly string[];
  zoned: boolean;
}
function Properties({ choice, draft, settings, schema, total, servers, zoned }: PropertiesProps) {
  const t = useT();
  const { pipeline, ...rest } = draft.values;
  const changed = changedCount(rest) + changesOf(null, pipelineOf(pipeline), t).length;
  const { family } = settings;
  const option = choice.option;
  const errors: PipeErrors = useWizard((s) => s.errors) ?? {};
  const body =
    option?.profileM && option.ruleSchema ? (
      <RuleForm schema={option.ruleSchema} draft={draft} />
    ) : isPipeline(choice.values) ? (
      <PipelineForm
        // Правка снимает отказ сервера: верны ли условия теперь, скажет следующее «Далее»
        settings={{
          ...settings,
          set: (...change) => {
            setFieldErrors({});
            settings.set(...change);
          },
        }}
        schema={schema}
        saved={undefined}
        errors={errors}
        zoned={zoned}
      />
    ) : SET_HERE.has(family) || settings.builtin ? (
      <>
        <ClassSection settings={settings} />
        <SizeSection settings={settings} />
        <Conditions settings={settings} />
        <ArchiveSection settings={settings} />
        <FineSection settings={settings} frame={null} title={t("det.fine", { type: choice.name })} />
      </>
    ) : (
      // Остальные виды — форма по схеме семейства: что сервер не назвал, того не рисуем
      <KindForm choice={choice} draft={draft} schema={schema} servers={servers} />
    );
  return (
    <div className="dc-set">
      <section className="dw-sec dc-set-hd">
        <h4>{t("det.wz.props", { name: choice.name })}</h4>
        <p className="sub">{t("det.wz.propsAbout", { n: total })}</p>
      </section>
      {body}
      <div className="dc-set-ft">
        <Button small disabled={!changed} onClick={() => editWizard(() => ({ values: {} }))}>
          {t("det.wz.defaults")}
        </Button>
        {changed > 0 && <span className="sub">{t("det.wz.changed", { n: changed })}</span>}
      </div>
    </div>
  );
}
