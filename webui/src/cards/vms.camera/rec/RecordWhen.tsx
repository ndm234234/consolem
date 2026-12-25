import { workedIn, working } from "../../../core/draft/working";
import { useQueryClient } from "@tanstack/react-query";
import { Fragment, useId, useState, type ReactNode } from "react";
import { createUnits } from "../../../core/api/gen/contract";
import { wallNow } from "../../../core/zone";
import { pagePlace } from "../../../core/nav/rulesPage";
import { rulesQuery } from "../../../core/rules";
import { useScheduleParts } from "../../../core/scheduleParts";
import { blankSchedule } from "../../../core/schedules";
import { flatSteps } from "../../../form/storage/rules";
import type { ScheduleWrite, Unit } from "../../../core/api/gen/contract.schemas";
import { useDrafts } from "../../../core/draft/drafts";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import type { System } from "../../../core/kinds/system";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { unitKey } from "../../../core/units/queries";
import { useNav } from "../../../core/nav/nav";
import { motionDetectors, newMotionDetector, plannedDetector } from "../../../form/storage/motionDetector";
import { ByRule } from "../../../form/storage/ByRule";
import { canMotionRule, MOTION_RULE, motionRuleStep, ownerLogin } from "../../../form/storage/motionRule";
import { setOwnSteps, useOwnSteps } from "../../../core/draft/ownStep";
import { rulePlace } from "../../../form/storage/rulePlace";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { rowsOf, type Row } from "./recording";
import type { Recording } from "./useRecording";
import type { RecordingRule } from "./useRecordingRules";
import { uuid } from "../../../core/uuid";

interface Props {
  recording: Recording;
  rules: RecordingRule[];
  row: Row;
  editing: boolean;
}
/** Что запускает запись «По движению» и «По расписанию» — и чего ей не хватает. */
export function RecordWhen({ recording, rules, row, editing }: Props) {
  const mode = row.recordMode;
  if (mode !== "motion" && mode !== "sched" && mode !== "none") return null;
  return (
    <tr className="ca-when">
      <td colSpan={4}>
        {mode === "none" ? (
          <ByRule unit={recording.unit} row={row} rules={rules} gap={(text) => <Gap>{text}</Gap>} />
        ) : mode === "motion" ? (
          <Motion recording={recording} rules={rules} editing={editing} />
        ) : (
          <Schedule recording={recording} editing={editing} />
        )}
      </td>
    </tr>
  );
}

function Gap({ children }: { children: ReactNode }) {
  return (
    <div className="bk-hint rec-gap">
      <Icon name="triangle-alert" /> {children}
    </div>
  );
}

const NEW = "+new";
function Schedule({ recording, editing }: { recording: Recording; editing: boolean }) {
  const { unit, props, schedules, setProp } = recording;
  const t = useT();
  const field = useId();
  const { can } = useSystem();
  const { Text, Never, New } = useScheduleParts();
  const go = useNav((s) => s.go);
  const [first, setFirst] = useState<ScheduleWrite | null>(null);
  const id = props["recordScheduleId"];
  const picked = schedules.find((s) => s.id === id);
  return (
    <>
      <div className="ca-sch">
        <label htmlFor={field}>{t("rec.schedule")}</label>
        <select
          id={field}
          title={picked?.name}
          disabled={!editing || !recording.open("recordScheduleId")}
          value={picked?.id ?? ""}
          onChange={(e) => {
            if (e.target.value !== NEW) setProp("recordScheduleId", e.target.value);
            else setFirst(blankSchedule(t("rec.schedule.newName", { name: unit.name }), wallNow()));
          }}
        >
          {!picked && (
            <option value="" disabled>
              {t("rec.schedule.pick")}
            </option>
          )}
          {schedules.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          {can("createSchedule") && <option value={NEW}>{t("acam.newSchedule")}</option>}
        </select>
        {picked && (
          <>
            <span className="sub">{Text && <Text schedule={picked} />}</span>
            <button
              type="button"
              className="lk"
              onClick={() => go(pagePlace({ type: "schedule", id: picked.id }), { link: true })}
            >
              {t("rec.schedule.open")}
            </button>
          </>
        )}
      </div>
      {!picked && <Gap>{t(id ? "rec.schedule.gone" : "rec.schedule.none")}</Gap>}
      {picked && Never && (
        <Never schedule={picked}>
          <Gap>{t("rec.schedule.never", { name: picked.name })}</Gap>
        </Never>
      )}
      {first && New && (
        <New
          first={first}
          onDone={(made) => {
            setFirst(null);
            if (made !== null) setProp("recordScheduleId", made);
          }}
        />
      )}
    </>
  );
}

const NAMED = 2;
/** Сколько секунд правило пишет после конца события. */
function afterOf(rule: RecordingRule["rule"]): number {
  const step = flatSteps(rule.steps).find((s) => "action" in s && s.action === "record");
  return step && "params" in step ? Number((step.params as Record<string, unknown>)["afterSec"]) || 0 : 0;
}
function Motion({ recording: { unit, props, detectors }, rules, editing }: Omit<Props, "row">) {
  const t = useT();
  const system = useSystem();
  const go = useNav((s) => s.go);
  const client = useQueryClient();
  const problemText = useProblemText();
  const [busy, setBusy] = useState(false);
  const draft = useDrafts((s) => s.drafts[unit.uid]);
  const used = motionDetectors(props, detectors);
  const planned = plannedDetector(system, draft, detectors, t("rec.motion.detector"));
  const rule = rules.find((r) => r.motion)?.rule;
  const automatic = system.feature("autoRules");
  // Правило сервер заводит, когда применяют режим; режим уже применён, а правила нет — просят отдельно
  const applied = rowsOf(unit.properties, unit).some((r) => r.recordMode === "motion");
  // Без autoRules правило заводит консоль (С-4, js/storage.js): строкой черновика — по кнопке или вместе с режимом
  const makes = automatic || canMotionRule(system);
  const drafted = useOwnSteps(unit.uid, MOTION_RULE).length > 0;
  const will = !rule && (drafted || (!applied && makes));
  const willText = t(automatic ? "rec.motion.willCreate" : "rec.motion.consoleWillCreate", { name: unit.name });
  const offer =
    canMotionRule(system) && (system.can("createOperation") || (!automatic && !system.feature("ruleSteps")));
  const draftRule = async () => {
    const { at } = working.getState();
    const login = await ownerLogin(client);
    workedIn(at, () => setOwnSteps(unit.uid, MOTION_RULE, [motionRuleStep(system, client, t, unit, login)]));
  };
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      void client.invalidateQueries({ queryKey: unitKey(unit.uid) });
      void client.invalidateQueries({ queryKey: rulesQuery.queryKey });
    } catch (e) {
      toast(problemText(e));
    } finally {
      setBusy(false);
    }
  };
  const addDetector = async () => {
    // Отказ строки — не исключение запроса
    const failed = await createDetector(system, unit, t("rec.motion.detector"));
    if (failed) toast(problemText(failed));
  };
  if (planned)
    return (
      <div className="ca-when-ok">
        {t("rec.motion.detectors", { n: 1 })} «{planned.name}» (
        {t("builtin" in planned.properties ? "rec.motion.builtin" : "rec.motion.server")}). {!rule && makes && willText}
      </div>
    );
  if (!used.length)
    return (
      <>
        <Gap>{t("rec.motion.noDetector")}</Gap>
        {system.can("createUnits") && newMotionDetector(system, unit, "") && (
          <div className="ca-when-add">
            <Button
              small
              primary
              busy={busy}
              className={editing ? "" : "cs-hide"}
              onClick={() => void run(addDetector)}
            >
              <Icon name="plus" size={13} />{" "}
              {t(automatic && !rule ? "rec.motion.createBoth" : "rec.motion.createDetector")}
            </Button>
          </div>
        )}
      </>
    );
  const after = rule ? afterOf(rule) : 0;
  return (
    <>
      <div className="ca-when-ok">
        {t("rec.motion.detectors", { n: used.length })}{" "}
        {used.slice(0, NAMED).map((d, i) => (
          <Fragment key={d.uid}>
            {i > 0 && ", "}
            <button
              type="button"
              className="lk"
              onClick={() => go({ app: "hw", node: d.uid, tab: "gen" }, { link: true })}
            >
              «{d.name}»
            </button>
            {` (${t(d.properties["builtin"] === true ? "rec.motion.builtin" : "rec.motion.server")})`}
          </Fragment>
        ))}
        {used.length > NAMED && ` ${t("rec.motion.more", { n: used.length - NAMED })}`}
        {". "}
        {rule && (
          <>
            {t("rec.motion.rule")}{" "}
            <button type="button" className="lk" onClick={() => go(rulePlace(rule.id), { link: true })}>
              «{rule.name}»
            </button>{" "}
            {t("rec.motion.starts")} {after > 0 ? t("rec.motion.after", { n: after }) : t("rec.motion.noAfter")}{" "}
            <button type="button" className="lk" onClick={() => go(rulePlace(rule.id), { link: true })}>
              {t("rec.motion.editRule")}
            </button>
          </>
        )}
        {will && willText}
        {!rule && !system.can("listRules") && t("rec.motion.noRead")}
      </div>
      {!rule && system.can("listRules") && !will && (
        <>
          <Gap>{t("rec.motion.noRule")}</Gap>
          {applied && offer && (
            <Button small primary busy={busy} className={editing ? "" : "cs-hide"} onClick={() => void run(draftRule)}>
              <Icon name="plus" /> {t("rec.motion.createRule")}
            </Button>
          )}
        </>
      )}
    </>
  );
}

/** Детектор движения сразу, без плана. */
async function createDetector(system: System, unit: Unit, name: string) {
  const made = newMotionDetector(system, unit, name);
  if (!made) return undefined;
  const { failed } = await createUnits({
    idempotencyKey: uuid(),
    items: [{ ...made, ...(unit.domainId && { domainId: unit.domainId }) }],
  });
  return failed[0];
}
