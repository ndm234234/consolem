import { useQuery } from "@tanstack/react-query";
import { Fragment, useState, type ReactNode } from "react";
import type { ScheduleWrite } from "../../../core/api/gen/contract.schemas";
import { useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { useNav } from "../../../core/nav/nav";
import { pagePlace } from "../../../core/nav/rulesPage";
import { useScheduleParts } from "../../../core/scheduleParts";
import { blankSchedule } from "../../../core/schedules";
import { childrenQuery } from "../../../core/units/queries";
import { wallNow } from "../../../core/zone";
import { Icon } from "../../../ui/Icon";
import type { CameraLine } from "../archiveCameras";
import { ByRule } from "../ByRule";
import { ruleState } from "../../rules/ruleState";
import { rulePlace } from "../rulePlace";
import { motionDetectors, plannedDetector } from "../motionDetector";
import { canMotionRule } from "../motionRuleBody";
import { UnitLink } from "../UnitLink";
import type { RecordingRule } from "../useRulesOf";
import { useScheduleBase } from "../useScheduleBase";
import { MotionGap } from "./MotionGap";
import type { CameraTable } from "./useCameraTable";

interface Props {
  line: CameraLine;
  table: CameraTable;
  onServer: boolean;
  rules: readonly RecordingRule[];
}
/** Что запускает запись камеры и куда ещё она пишет. */
export function RecordWhy({ line, table, onServer, rules }: Props) {
  const t = useT();
  const { row, archiveId } = line;
  const mode = row?.recordMode;
  const motion = mode === "motion" ? rules.filter((r) => r.motion) : [];
  const also = rules.filter((r) => r.action === "record" && !motion.includes(r));
  const others = line.rows.filter(
    (r) => r.recordMode !== "none" && r.archiveId !== archiveId && table.archive(r.archiveId),
  );
  return (
    <>
      {row && onServer && (
        <Why>
          {t("acam.inStorage")} «{table.archive(archiveId)?.name ?? "—"}»
        </Why>
      )}
      {mode === "always" && <Why>{t("acam.why.always")}</Why>}
      {mode === "motion" && <Motion line={line} table={table} rules={motion} />}
      {mode === "sched" && <Schedule line={line} table={table} />}
      {mode === "replica" && <Why>{t("acam.why.replica")}</Why>}
      {also.length > 0 && (
        <Why>
          {t(row ? "acam.why.alsoRule" : "acam.why.rule", { n: also.length })} <More items={ruleLinks(also)} />
        </Why>
      )}
      {others.length > 0 && (
        <Why>
          {t(row ? "acam.why.alsoIn" : "acam.why.in")}{" "}
          <More
            items={others.map((r) => (
              <>
                <UnitLink className="lk" uid={r.archiveId}>
                  {`«${table.archive(r.archiveId)?.name ?? ""}»`}
                </UnitLink>{" "}
                ({t(`rec.mode.${r.recordMode}`).toLowerCase()})
              </>
            ))}
          />
          {!row && <>. {t("acam.why.adds")}</>}
        </Why>
      )}
    </>
  );
}

export const Why = ({ children }: { children: ReactNode }) => <div className="lan-why">{children}</div>;
const Gap = ({ children }: { children: ReactNode }) => (
  <div className="lan-why lan-why-warn">
    <Icon name="triangle-alert" size={12} /> {children}
  </div>
);

/** Таблица сервера: только то, что ещё нужно сделать, и чего не видно в столбцах. */
export function RecordNote({ line, table, rules }: Omit<Props, "onServer">) {
  const t = useT();
  const mode = line.row?.recordMode;
  const starts = rules.filter((r) => r.action === "record");
  if (mode === "motion") return <Motion line={line} table={table} rules={rules.filter((r) => r.motion)} brief />;
  if (mode === "sched") return <Schedule line={line} table={table} brief />;
  if (mode === "none" && line.row)
    return (
      <Why>
        <ByRule unit={line.unit} row={line.row} rules={starts} gap={(text) => <Gap>{text}</Gap>} />
      </Why>
    );
  // Выключенное правило ничего не запускает
  const on = starts.filter(({ rule }) => ruleState(rule) === "on");
  if (line.row || !on.length) return null;
  return (
    <Why>
      {t("acam.why.rule", { n: on.length })} <More items={ruleLinks(on)} />
    </Why>
  );
}

/** Перечень: больше трёх — первые два и «и ещё N». */
export function More({ items }: { items: readonly ReactNode[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const long = items.length > 3;
  const shown = long && !open ? items.slice(0, 2) : items;
  return (
    <>
      {shown.map((item, i) => (
        <Fragment key={i}>
          {i > 0 && ", "}
          {item}
        </Fragment>
      ))}
      {long && (
        <>
          {" "}
          <button
            type="button"
            className="lk lan-more"
            title={open ? undefined : t("acam.more.all")}
            onClick={() => setOpen(!open)}
          >
            {open ? t("acam.more.less") : t("acam.more", { n: items.length - 2 })}
          </button>
        </>
      )}
    </>
  );
}

const ruleLinks = (rules: readonly RecordingRule[]) => rules.map(({ rule }) => <RuleLink key={rule.id} rule={rule} />);
function RuleLink({ rule }: Pick<RecordingRule, "rule">) {
  const go = useNav((s) => s.go);
  return (
    <button type="button" className="lk" onClick={() => go(rulePlace(rule.id), { link: true })}>
      {`«${rule.name}»`}
    </button>
  );
}

const NEW = "+new";
interface Brief {
  /** Без пояснений, когда всё в порядке */
  brief?: boolean;
}
function Schedule({ line, table, brief }: Pick<Props, "line" | "table"> & Brief) {
  const t = useT();
  const go = useNav((s) => s.go);
  const text = useScheduleBase();
  const { New } = useScheduleParts();
  const [first, setFirst] = useState<ScheduleWrite | null>(null);
  const id = line.props["recordScheduleId"];
  const picked = table.schedules.find((s) => s.id === id);
  const empty = picked && (picked.kind === "never" || (picked.kind === "week" && picked.week.every((d) => !d.length)));
  return (
    <>
      <div className="lan-why lan-sch-line">
        <span>{t("acam.schedule")}</span>
        <select
          className="lan-sch"
          aria-label={t("rec.schedule")}
          title={picked?.name}
          value={picked?.id ?? ""}
          disabled={!table.canEdit(line)}
          onChange={(e) => {
            if (e.target.value === NEW)
              setFirst(blankSchedule(t("rec.schedule.newName", { name: line.unit.name }), wallNow()));
            else table.setSchedule(line, e.target.value);
          }}
        >
          {!picked && (
            <option value="" disabled>
              {t("rec.schedule.pick")}
            </option>
          )}
          {table.schedules.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          {table.canNewSchedule && <option value={NEW}>{t("acam.newSchedule")}</option>}
        </select>
        {picked && (
          <button
            type="button"
            className="lk"
            onClick={() => go(pagePlace({ type: "schedule", id: picked.id }), { link: true })}
          >
            {t("acam.open")} →
          </button>
        )}
      </div>
      {picked && !empty && !brief && <Why>{text(picked)}</Why>}
      {picked && empty && <Gap>{t("acam.scheduleEmpty", { name: picked.name })}</Gap>}
      {!picked && <Gap>{t(id ? "rec.schedule.gone" : "rec.schedule.none")}</Gap>}
      {first && New && (
        <New
          first={first}
          onDone={(made) => {
            setFirst(null);
            if (made !== null) table.setSchedule(line, made);
          }}
        />
      )}
    </>
  );
}

function Motion({ line, table, rules, brief }: Omit<Props, "onServer"> & Brief) {
  const t = useT();
  const children = useQuery(childrenQuery(line.unit.uid)).data;
  const kinds = line.unit.status?.observed?.["detectorKinds"];
  const system = useSystem();
  const draft = useDrafts((s) => s.drafts[line.unit.uid]);
  const used = motionDetectors(line.props, children ?? []);
  if (children && plannedDetector(system, draft, children, "")) {
    // Правило к детектору: с autoRules — сервер, без неё — консоль (motionSteps, С-4)
    const key = rules.length
      ? "acam.motion.detectorSoon"
      : system.feature("autoRules")
        ? "acam.motion.bothSoon"
        : canMotionRule(system)
          ? "acam.motion.bothConsoleSoon"
          : "acam.motion.detectorSoon";
    return <div className="lan-why lan-why-plan">{t(key, { name: line.unit.name })}</div>;
  }
  if (children ? !used.length : Array.isArray(kinds) && !(kinds as unknown[]).includes("motion"))
    return (
      <>
        <Gap>{t("rec.motion.noDetector")}</Gap>
        <Why>
          <UnitLink className="lk" uid={line.unit.uid} tab="det">
            {t("acam.why.detectors")}
          </UnitLink>
        </Why>
      </>
    );
  if (rules.length && brief) return null;
  if (!rules.length) return <MotionGap line={line} page={table.page} gap={(text) => <Gap>{text}</Gap>} />;
  return (
    <Why>
      {t("rec.motion.rule")} <More items={ruleLinks(rules)} /> {t("acam.motion.starts", { n: used.length })}{" "}
      <More
        items={used.map((d) => (
          <UnitLink key={d.uid} className="lk" uid={d.uid}>
            «{d.name}»
          </UnitLink>
        ))}
      />{" "}
      {t("acam.motion.sees", { n: used.length })}
    </Why>
  );
}
