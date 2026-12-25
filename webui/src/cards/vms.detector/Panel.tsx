import { FormattedMessage } from "react-intl";
import { useTypeText } from "../../form/detectors/useTypeText";
import type { Unit } from "../../core/api/gen/contract.schemas";
import { draftRows, isRecord, pointerPath, shown, type Path } from "../../core/draft/draft";
import { dropPaths, editUnit, openDrafts, useDrafts } from "../../core/draft/drafts";
import { useT } from "../../core/i18n/I18n";
import { canRename } from "../../core/kinds/abilities";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Conditions, IndoorCount } from "../../form/detectors/Conditions";
import type { Settings } from "../../form/detectors/family";
import { FineSection } from "../../form/detectors/FineSection";
import { Section } from "../../form/detectors/rows";
import { ArchiveSection, ClassSection, SizeSection } from "../../form/detectors/sections";
import { MetaSections } from "../../form/detectors/MetaSections";
import { ListSection } from "../../form/detectors/ListSection";
import type { Sub } from "../../form/detectors/shapes";
import { HumanSection, PeopleSection, WaterSection } from "../../form/detectors/MarkSections";
import { RodSection } from "../../form/detectors/RodSection";
import { RuleFields } from "../../form/detectors/RuleFields";
import type { Marks } from "../../form/detectors/useMarks";
import type { Frame, Shape } from "../../form/detectors/useFrame";
import { useFieldError as useErrorText } from "../../form/errorText";
import {
  draftedOf,
  fieldOf,
  firstOf,
  isPipeEdit,
  isPipeline,
  missingOf,
  pipelineOf,
  refusalOf,
  type PipeErrors,
} from "../../form/detectors/pipeline/pipeline";
import { PipelineForm } from "../../form/detectors/pipeline/PipelineForm";
import { zoneModeOf } from "../../form/detectors/zoneMode";
import { ZoneSection } from "../../form/detectors/ZoneSection";
import { Switch } from "../../form/Field";
import type { FieldSchema } from "../../form/schema";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { useFocusable } from "../../ui/fieldFocus";
import { toast } from "../../ui/toasts";
import { ClashNote, useClash } from "./Clash";
import { LicenseNote, useDetectorLicense } from "./License";
import { MainFields } from "./MainFields";
import { NeuralSection } from "./NeuralSection";
import { FaceFields } from "./kinds/FaceFields";
import { KindBody } from "./kinds/KindBody";
import { ModeSection } from "./kinds/Processor";
import { ScanWindow } from "./kinds/ScanWindow";
import { useFieldError, useKind } from "./kinds/useKind";
import { planLines } from "./planLines";
import { Recognition } from "./Recognition";
import { RulesTab, useDetectorRules } from "./RulesTab";
import { SubTab } from "./SubTab";
import type { Subs } from "./useDetector";

export type PanelTab = "det" | "sub" | "rules";
interface Props {
  unit: Unit;
  schema: FieldSchema;
  camera: Unit | null;
  settings: Settings;
  frame: Frame;
  marks: Marks;
  /** Фигуры самого детектора */
  shapes: readonly Shape[];
  list: Subs;
  tab: PanelTab;
  sub: Sub | null;
  sizes: boolean;
  onSizes: (shown: boolean) => void;
  onTab: (tab: PanelTab, sub?: string | null) => void;
  onAll: () => void;
}
/** Столбец настроек. */
export function Panel(props: Props) {
  const { unit, schema, camera, settings, list, tab, onTab } = props;
  const t = useT();
  const { apps } = useSystem();
  const rules = useDetectorRules(unit, camera);
  // Неполные условия держат «Применить» на любой вкладке окна
  const conditions = usePipeline(props);
  useFieldError(
    unit.uid,
    "pipeline",
    conditions &&
      firstOf(missingOf(pipelineOf(conditions.values["pipeline"]), pipelineOf(unit.properties["pipeline"]), t)),
  );
  const clash = useClash(unit, schema, camera);
  const tabs: { id: PanelTab; label: string; n?: number }[] = [{ id: "det", label: t("det.tab.det") }];
  if (list.kinds.length || list.subs.length) tabs.push({ id: "sub", label: t("det.tab.sub"), n: list.subs.length });
  // Детектор без своих событий: вкладки нет, пока его не называет ни одно правило (действие с камерой — не в счёт)
  const named = rules.det.some(({ rule }) => JSON.stringify(rule).includes(`"${unit.uid}"`));
  if (apps.some((a) => a.id === "rules") && (!rules.silent || rules.own !== null || named))
    tabs.push({ id: "rules", label: t("rail.automation"), n: (rules.own ? 1 : 0) + rules.det.length });
  return (
    <>
      <Head unit={unit} camera={camera} settings={settings} list={list} blocked={clash.blocked} />
      <ClashNote unit={unit} clash={clash} />
      {tabs.length > 1 && (
        <div className="tabs dw-ptabs" role="tablist">
          {tabs.map(({ id, label, n }) => (
            <button
              key={id}
              type="button"
              role="tab"
              className={id === tab ? "tab on" : "tab"}
              aria-selected={id === tab}
              onClick={() => onTab(id)}
            >
              {label}
              {n !== undefined && <span className="dw-sec-n">{n}</span>}
            </button>
          ))}
        </div>
      )}
      {tab === "det" && <DetectorTab {...props} />}
      {tab === "sub" && <SubTab {...props} onOpen={(id) => onTab("sub", id)} />}
      {tab === "rules" && <RulesTab unit={unit} camera={camera} lists={rules} />}
    </>
  );
}

const CARD_FIELDS = new Set(["enabled", "detectorKind", "analyticsKind", "stream", "params", "labels", "alarmKinds"]);
const isCardField = (path: Path) => path[0] === "name" || (path[0] === "properties" && CARD_FIELDS.has(path[1] ?? ""));

type HeadProps = Pick<Props, "unit" | "camera" | "settings" | "list"> & { blocked: boolean };
function Head({ unit, camera, settings, list, blocked }: HeadProps) {
  const t = useT();
  const system = useSystem();
  // Имя детектора правят здесь же: щелчок по имени — ввод, как в поле «Имя» других карточек
  const name = useDrafts((s) => shown(unit, s.drafts[unit.uid], ["name"]));
  const focusable = useFocusable(unit.uid, ["name"]);
  const type = useTypeText()(unit);
  const ids = [unit.uid, ...list.subs.map((s) => s.id)];
  const edits = useDrafts((s) => {
    const open = openDrafts(s);
    const own = open[unit.uid];
    // Как в старой: правки полей карточки (имя, «Включён», вид, поток, «Дополнительно») счёт окна не меняют
    const rows = own ? draftRows(own, s.accepted[unit.uid]).filter(({ path }) => !isCardField(path)) : [];
    const lines = own ? planLines(own.base, rows, t, camera ?? undefined) : null;
    // Одно свойство бывает в плане несколькими строками
    const extra = lines
      ? [...lines].reduce((n, [name, list]) => n + (CARD_FIELDS.has(name) ? 0 : list.length - 1), 0)
      : 0;
    const others = ids.slice(1).reduce((n, id) => n + (open[id]?.edits.length ?? 0) + (s.steps[id]?.length ?? 0), 0);
    return rows.length + (s.steps[unit.uid]?.length ?? 0) + others + extra;
  });
  const on = settings.values["enabled"] !== false;
  const license = useDetectorLicense(unit, on);
  // Причину пишет полоса над окном (StatusNotes): здесь — только что детектор не работает
  const fault = on && Boolean(unit.status?.observed?.["faultText"]);
  return (
    <section className="dw-sec dw-head">
      <div className="dw-name">
        <input
          {...focusable}
          type="text"
          value={typeof name === "string" ? name : unit.name}
          aria-label={t("card.name")}
          maxLength={system.kinds.get(unit.kind)?.nameSchema?.maxLength}
          readOnly={!canRename(system, unit)}
          onChange={(e) => editUnit(unit, ["name"], e.target.value)}
        />
        <span id="detOn" hidden>
          {t("det.enabled")}
        </span>
        <div data-field="enabled">
          <Switch
            on={on}
            labelId="detOn"
            disabled={!settings.open("enabled")}
            onChange={() => {
              if (!on && blocked) toast(t("det.clash.refuse"));
              else editUnit(unit, ["properties", "enabled"], !on);
            }}
          />
        </div>
      </div>
      <p className="sub">
        {[
          (settings.family === "other" && settings.option?.name) || type,
          t(settings.builtin ? "det.onCamera" : "det.onServer"),
          camera?.name,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="dw-state">
        {license && <LicenseNote license={license} />}
        {edits ? (
          <span className="dw-dirty">
            <FormattedMessage id="card.unapplied" values={{ n: edits, b: (x) => x }} />
          </span>
        ) : (
          !license?.lacks &&
          (fault ? (
            <span className="pipe-fault">{t("pipe.fault")}</span>
          ) : (
            <span className="sub">{t("det.works")}</span>
          ))
        )}
      </div>
    </section>
  );
}

/** Встроенный детектор по правилу ONVIF Profile M: настройки правила — формой по схеме устройства, на сервер — ruleParams целиком. */
function ProfileM({ settings: { builtin, option, values, set, open } }: { settings: Settings }) {
  if (!builtin || !option?.profileM || !option.ruleSchema) return null;
  const schema = option.ruleSchema;
  const raw = values["ruleParams"];
  const own = isRecord(raw) ? raw : {};
  // Значения с сервера поверх умолчаний схемы
  const full = Object.fromEntries(
    Object.entries(schema.properties ?? {}).flatMap(([name, p]) => {
      const v = own[name] ?? p.default;
      return v === undefined ? [] : [[name, v]];
    }),
  );
  return (
    <RuleFields
      schema={schema}
      values={full}
      about
      locked={!open("ruleParams")}
      onSet={(name, value) => set("ruleParams", { ...own, ...full, [name]: value })}
    />
  );
}

function DetectorTab(props: Props) {
  const conditions = usePipeline(props);
  const { unit, schema, camera, settings, frame, marks, shapes, sizes, onSizes, onAll } = props;
  const t = useT();
  const type = useTypeText()(unit);
  const { family, builtin } = settings;
  const fields = { unit, schema, camera, settings };
  const kind = useKind(unit, schema, settings);
  const body = <KindBody kind={kind} {...fields} />;
  // Нейросеть и нейрофильтр, сканирующее окно, поля лиц и номеров — у видов вне таблицы видов аналитики
  const nets = (
    <>
      {kind.prop("neuralNet") && <NeuralSection {...fields} name="neuralNet" />}
      {kind.prop("neuralFilter") && <NeuralSection {...fields} name="neuralFilter" />}
    </>
  );
  const scan = <ScanWindow kind={kind} unit={unit} camera={camera} />;
  const faces = <FaceFields kind={kind} />;
  // Схема прячет чужие поля — значит, у этого вида она своя
  const own = Object.values(schema.properties ?? {}).some((p) => p["x-hidden"]);
  const all = (
    <section className="dw-sec dw-all">
      <div className="dw-all-t">
        <b>{t("det.all")}</b>
        <p className="sub">
          {t("det.all.form", { what: t(builtin ? "det.all.camera" : "det.all.server"), rest: own ? "own" : "all" })}
        </p>
      </div>
      <Button small onClick={onAll}>
        <Icon name="list" />
        {t("det.all.open")}
      </Button>
    </section>
  );
  if (conditions)
    return (
      <>
        <PipelinePart {...props} settings={conditions} />
        <Section title={t("det.params")}>
          <MainFields {...fields} full />
        </Section>
        {all}
      </>
    );
  if (family === "other")
    return (
      <>
        {zoneModeOf(settings) && <ZoneSection settings={settings} frame={frame} shapes={shapes} />}
        {kind.key ? (
          body
        ) : (
          <>
            <Conditions settings={settings} />
            {nets}
            {scan}
            {faces}
          </>
        )}
        <Section title={t("det.params")}>
          <MainFields {...fields} full noStream={kind.key !== ""} />
        </Section>
        <ProfileM settings={settings} />
        {all}
      </>
    );
  if (family === "people" || family === "water") {
    const Mark = family === "people" ? PeopleSection : WaterSection;
    // Уровень воды из таблицы видов: свои разделы после шкалы, как в старой
    return (
      <>
        <Mark settings={settings} marks={marks} />
        {kind.key ? (
          <>
            {body}
            <Section title={t("det.params")}>
              <MainFields {...fields} full noStream />
            </Section>
          </>
        ) : (
          <Section title={t("det.main")}>
            <MainFields {...fields} noSensitivity />
          </Section>
        )}
        {all}
      </>
    );
  }
  const more = (
    <details className="dw-adv">
      <summary>{t("det.advanced")}</summary>
      <div className="dw-adv-b">
        <MainFields {...fields} full server noSensitivity />
        {all}
      </div>
    </details>
  );
  if (family === "meta")
    return (
      <>
        <MetaSections settings={settings} mode={<ModeSection kind={kind} unit={unit} camera={camera} />} />
        {more}
      </>
    );
  const zones = <ZoneSection settings={settings} frame={frame} shapes={shapes} />;
  if (family === "face")
    return (
      <>
        {zones}
        <ListSection settings={settings} />
        <Recognition unit={unit} camera={camera} settings={settings} />
        {faces}
        {more}
      </>
    );
  return (
    <>
      {nets}
      <ClassSection settings={settings} />
      {zones}
      {family === "visitors" && <IndoorCount settings={settings} />}
      <SizeSection settings={settings} shown={sizes} onShow={onSizes} />
      <RodSection settings={settings} marks={marks} />
      <HumanSection settings={settings} marks={marks} />
      <Conditions settings={settings} />
      {scan}
      {faces}
      <ListSection settings={settings} />
      <ArchiveSection settings={settings} />
      <Section title={t("det.main")}>
        <MainFields {...fields} />
      </Section>
      <ProfileM settings={settings} />
      <FineSection settings={settings} frame={frame} title={t("det.fine", { type })} />
      {all}
    </>
  );
}

/** Условия составного детектора со всеми правками черновика; у другого вида — null. */
function usePipeline({ unit, settings }: Pick<Props, "unit" | "settings">): Settings | null {
  const edits = useDrafts((s) => s.drafts[unit.uid])?.edits ?? [];
  if (!isPipeline(settings.values) || !settings.has("pipeline")) return null;
  return {
    ...settings,
    values: { ...settings.values, pipeline: draftedOf(unit.properties, edits) },
    set: (name, value, byDefault) => {
      // Форма пишет условия целиком: правки по ключам из «Все параметры» уже в них
      const inner = name === "pipeline" ? edits.filter((e) => isPipeEdit(e) && e.path.length > 2) : [];
      settings.set(name, value, byDefault);
      if (inner.length)
        dropPaths(
          unit.uid,
          inner.map((e) => e.path),
        );
    },
  };
}

/** Составной детектор: форма условий. Отказ сервера — у поля, которое он назвал. */
function PipelinePart({ unit, schema, settings, frame, shapes }: Props) {
  const t = useT();
  const errorText = useErrorText();
  const refused = useDrafts((s) => s.errors[unit.uid]);
  const errors: PipeErrors = Object.fromEntries(
    (refused ?? [])
      .map((e) => [pointerPath(e.field ?? ""), e] as const)
      .filter(([at]) => at[1] === "pipeline")
      .map(([at, e]) => [fieldOf(at), refusalOf(e, t) ?? errorText(e)]),
  );
  return (
    <PipelineForm
      settings={settings}
      schema={schema}
      saved={unit.properties["pipeline"]}
      errors={errors}
      zones={<ZoneSection settings={settings} frame={frame} shapes={shapes} />}
    />
  );
}
