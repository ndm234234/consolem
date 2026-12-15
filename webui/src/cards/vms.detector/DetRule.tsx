import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { putRule } from "../../core/api/gen/contract";
import type { Rule, RuleStep, Unit } from "../../core/api/gen/contract.schemas";
import { makeRule } from "../../core/api/newRule";
import { ifMatch } from "../../core/api/request";
import type { Undo } from "../../core/draft/drafts";
import { setOwnSteps, useOwnSteps } from "../../core/draft/ownStep";
import { useT } from "../../core/i18n/I18n";
import { useText } from "../../core/i18n/useText";
import { useWord } from "../../core/i18n/useWord";
import { meQuery } from "../../core/kinds/queries";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { pagePlace } from "../../core/nav/rulesPage";
import { useBusy } from "../../core/ops/queue";
import { schedulesQuery } from "../../core/schedules";
import { unitsQuery } from "../../core/units/lists";
import {
  changedParts,
  dropGoneRules,
  dropRule,
  isEmptied,
  minutesOf,
  modelKey,
  nextRule,
  partsOf,
  savedModel,
  type DetRuleModel,
} from "../../form/detectors/detRule";
import type { DetectorEvent } from "../../form/detectors/events";
import { writeOf } from "../../form/detectors/wizard/rules";
import { Switch } from "../../form/Field";
import { paramsFit } from "../../form/rules/fit";
import { asFields } from "../../form/schema";
import { takesRecords } from "../../form/storage/archive";
import { Button } from "../../ui/Button";

import { DET_RULE } from "./PlanNote";
const NONE: readonly Unit[] = [];

interface Props {
  unit: Unit;
  camera: Unit;
  own: Rule | null;
  event: DetectorEvent | undefined;
  /** Другие правила списка ловят события детектора */
  handled: boolean;
}
/** Блок «Правило детектора»: запись, тревога, когда работает, «только на охране», «Работает». Правка — черновиком карточки. */
export function DetRuleBlock({ unit, camera, own, event, handled }: Props) {
  const t = useT();
  const text = useText();
  const word = useWord();
  const client = useQueryClient();
  const system = useSystem();
  const { can, kinds } = system;
  const go = useNav((s) => s.go);
  const busy = useBusy().has(unit.uid);
  const [open, setOpen] = useState(false);
  // Черновик без строки плана: правила нет, а записи и тревоги ещё не выбрали
  const [loose, setLoose] = useState<DetRuleModel | null>(null);
  const [step] = useOwnSteps(unit.uid, DET_RULE);
  const login = useQuery(meQuery).data?.login ?? "";
  const camKind = kinds.get(camera.kind);
  const record = camKind?.actions?.find((a) => a.id === "record");
  const about = camKind?.events?.find((e) => e.id === event?.event);
  const evOk = about?.ends === true && paramsFit(kinds, "record", { duration: "event" });
  const toArchive = asFields(record?.params).properties?.["archive"] !== undefined;
  const archives = useQuery({ ...unitsQuery({ implements: "vms.archive/1" }), enabled: toArchive }).data ?? NONE;
  const schedules = useQuery({ ...schedulesQuery, enabled: can("listSchedules") }).data ?? [];

  const saved = savedModel(own, camera.uid, evOk);
  const model = (step?.item.params as DetRuleModel | undefined) ?? loose ?? saved;
  const forced = !!step || !!loose;
  const shown = forced || open;
  const has = !!own || model.rec || model.alarm;
  const off = !event || busy || !can(own ? "putRule" : "createRule");
  const lenText = (len: string) => (len === "event" ? t("det.wz.whileEvent") : t("det.wz.minutes", { n: Number(len) }));
  const archiveName = (uid: string) => archives.find((a) => a.uid === uid)?.name ?? uid;
  const scheduleName = (id: string) => schedules.find((s) => s.id === id)?.name ?? t("det.drl.scheduleGone");
  const textOf = (m: DetRuleModel) =>
    [
      m.rec &&
        (m.archive
          ? t("det.drl.text.recArchive", { len: lenText(m.len), name: archiveName(m.archive) })
          : t("det.drl.text.rec", { len: lenText(m.len) })),
      m.alarm && t("det.drl.part.alarm"),
      m.schedule && t("det.drl.text.schedule", { name: scheduleName(m.schedule) }),
      m.armed && t("det.drl.text.armed"),
      !m.on && t("det.drl.text.off"),
    ]
      .filter(Boolean)
      .join("; ") || t("det.drl.text.none");
  const nameOf = (m: DetRuleModel) =>
    t("det.drl.name", {
      detector: unit.name,
      camera: camera.name,
      what: m.rec && m.alarm ? "both" : m.rec ? "record" : "alarm",
    });

  /** Строка плана и её запрос; null — менять на сервере нечего. */
  const rowOf = (x: DetRuleModel) => {
    if (!own) return x.rec || x.alarm ? { label: t("det.drl.plan.create", { name: nameOf(x) }), was: "—" } : null;
    if (modelKey(x) === modelKey(saved)) return null;
    if (isEmptied(own, camera.uid, x))
      return { label: t("det.drl.plan.drop", { name: own.name }), was: textOf(saved), drop: true };
    const parts = changedParts(saved, x);
    const what = (Object.keys(parts) as (keyof typeof parts)[])
      .filter((k) => parts[k])
      .map((k) => t(`det.drl.part.${k}`))
      .join(", ");
    return { label: t("det.drl.plan.put", { name: own.name, what }), was: textOf(saved) };
  };
  const set = <K extends keyof DetRuleModel>(key: K, value: DetRuleModel[K]) => {
    if (off) return;
    const x = { ...model, [key]: value };
    const row = modelKey(x) === modelKey(saved) ? null : rowOf(x);
    setLoose(row || modelKey(x) === modelKey(saved) ? null : x);
    if (!row) {
      setOwnSteps(unit.uid, DET_RULE, []);
      return;
    }
    const body = nextRule(own, x, {
      name: nameOf(x),
      owner: login,
      detector: unit.uid,
      camera: camera.uid,
      cameraKind: camera.kind,
      event,
      withDuration: asFields(record?.params).properties?.["duration"] !== undefined,
    });
    const fresh = () => client.invalidateQueries({ queryKey: ["rules"] });
    // Ответ — обратный запрос: «Отменить» операции детектора убирает и правку правила (старая drlOps)
    const send = async (): Promise<Undo> => {
      let undo: Undo;
      if (own && "drop" in row) {
        await dropRule(own.id, own.version);
        undo = async () => {
          await makeRule(system, writeOf(own));
        };
      } else if (own) {
        const y = await putRule(own.id, body, ifMatch(own.version));
        undo = async () => {
          await putRule(own.id, writeOf(own), ifMatch(y.version));
        };
      } else {
        const y = await makeRule(system, body);
        undo = async () => {
          await dropGoneRules([y.id]);
        };
      }
      await fresh();
      return async () => {
        await undo();
        await fresh();
      };
    };
    setOwnSteps(unit.uid, DET_RULE, [
      {
        item: { uid: unit.uid, params: { ...x } },
        alone: true,
        late: true,
        noUndo: true,
        label: row.label,
        was: row.was,
        result: "drop" in row ? "—" : textOf(x),
        send,
      },
    ]);
  };

  const title = (
    <h4>
      {t("det.drl.title")}
      {own && (
        <span className="dw-sec-b drl-on">
          <span id="drlOn">{t("det.drl.works")}</span>
          <Switch
            on={model.on && has}
            labelId="drlOn"
            disabled={off || !has}
            {...(busy && { title: t("det.drl.busy") })}
            onChange={() => set("on", !model.on)}
          />
        </span>
      )}
    </h4>
  );
  if (!event)
    return (
      <div className="drl">
        {title}
        <p className="sub dc-noev">{t("det.drl.noEvents")}</p>
        <div className="drl-acts">
          <Button small disabled>
            {t("det.drl.start")}
          </Button>
        </div>
      </div>
    );

  const p = partsOf(own, camera.uid);
  const stepLabel = (s: RuleStep) =>
    "control" in s
      ? word(`rules.do.ctl.${String(s.control)}`, String(s.control))
      : "type" in s
        ? text(camKind?.actions?.find((a) => a.id === s.action)?.label) || s.action
        : word(`rules.do.${s.source}.${s.action}`, s.action);
  const moreActs = own ? own.steps.filter((_, i) => i !== p.rec && i !== p.alarm).map((s) => `«${stepLabel(s)}»`) : [];
  const moreConds = own
    ? own.conditions
        .filter((_, i) => i !== p.time && i !== p.armed)
        .map((c) => `«${word(`rules.cond.${c.kind}`, c.kind)}»`)
    : [];
  const sentences = () => {
    if (own && !model.rec && !model.alarm)
      return moreActs.length ? t("det.drl.sum.does", { list: moreActs.join(", ") }) : t("det.drl.sum.drop");
    if (!model.rec && !model.alarm) return t(handled ? "det.drl.sum.others" : "det.drl.sum.log");
    const what = { camera: camera.name };
    return [
      model.rec &&
        (model.len === "event"
          ? t("det.drl.sum.recWhile", { ...what, event: (text(about?.label) || event.event).toLowerCase() })
          : t("det.drl.sum.recMin", { ...what, n: Number(model.len) })),
      model.alarm && t("det.drl.sum.alarm", what),
      model.schedule && t("det.drl.sum.schedule", { name: scheduleName(model.schedule) }),
      model.armed && t("det.drl.sum.armed"),
    ]
      .filter(Boolean)
      .join(" ");
  };
  const check = (key: "rec" | "alarm" | "armed", label: string) => (
    <label className={off ? "drl-chk dis" : "drl-chk"} {...(busy && { title: t("det.drl.busy") })}>
      <input type="checkbox" checked={model[key]} disabled={off} onChange={() => set(key, !model[key])} />
      <span>{label}</span>
    </label>
  );
  const pickable = schedules.filter((s) => s.id === model.schedule || (!s.builtin && !s.owner));
  const cls = ["drl", shown && "drl-open", own && "drl-has", forced && "drl-forced"].filter(Boolean).join(" ");
  return (
    <div className={cls}>
      {title}
      {has && !model.on && <p className="sub drl-off">{t("det.drl.off")}</p>}
      <div className="drl-sumrow">
        <p className="sub drl-sum">{sentences()}</p>
        <Button small className="drl-edit" aria-expanded={shown} onClick={() => setOpen(!open)}>
          {t(shown ? "det.drl.fold" : "det.drl.edit")}
        </Button>
      </div>
      <div className="drl-acts">
        <Button
          small
          disabled={off}
          {...(busy && { title: t("det.drl.busy") })}
          onClick={() => {
            setOpen(true);
            set("rec", true);
          }}
        >
          {t("det.drl.start")}
        </Button>
        <button type="button" className="lk" onClick={() => setOpen(true)}>
          {t("det.drl.other")}
        </button>
      </div>
      <div className="drl-fold">
        <div className="drl-fold-in">
          <p className="drl-lab">{t("det.drl.when")}</p>
          {check("rec", t("det.drl.rec"))}
          <div
            className={model.rec ? "dc-rec drl-rec" : "dc-rec drl-rec drl-hide"}
            aria-hidden={!model.rec || undefined}
          >
            <select
              aria-label={t("det.drl.length")}
              value={model.len}
              disabled={off || !model.rec}
              onChange={(e) => set("len", e.target.value)}
            >
              {minutesOf(model.len).map((n) => (
                <option key={n} value={String(n)}>
                  {t("det.wz.minutes", { n })}
                </option>
              ))}
              {(evOk || model.len === "event") && <option value="event">{t("det.wz.whileEvent")}</option>}
            </select>
            {toArchive && (
              <select
                aria-label={t("det.drl.archive")}
                value={model.archive}
                disabled={off || !model.rec}
                onChange={(e) => set("archive", e.target.value)}
              >
                <option value="">{t("det.wz.archiveOwn")}</option>
                {archives
                  .filter((a) => takesRecords(system, a) || a.uid === model.archive)
                  .map(({ uid, name }) => (
                    <option key={uid} value={uid}>
                      {name}
                    </option>
                  ))}
              </select>
            )}
          </div>
          {check("alarm", t("det.drl.alarm"))}
          {own && (
            <p className="sub drl-more">
              {moreActs.length > 0 && `${t("det.drl.moreActs", { list: moreActs.join(", ") })} `}
              {moreConds.length > 0 && `${t("det.drl.moreConds", { list: moreConds.join(", ") })} `}
              <button
                type="button"
                className="lk lk-act"
                onClick={() => go(pagePlace({ type: "rule", id: own.id }), { link: true })}
              >
                {t("det.drl.goRules")}
              </button>
            </p>
          )}
          <div className="drl-when">
            <span className="drl-lab">{t("det.drl.schedule")}</span>
            <select
              aria-label={t("det.drl.scheduleLabel")}
              value={model.schedule}
              disabled={off}
              onChange={(e) => set("schedule", e.target.value)}
            >
              <option value="">{t("det.drl.always")}</option>
              {model.schedule && !schedules.some((s) => s.id === model.schedule) && (
                <option value={model.schedule}>{t("det.drl.scheduleGone")}</option>
              )}
              {pickable.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          {check("armed", t("det.drl.armed", { name: camera.name }))}
        </div>
      </div>
    </div>
  );
}
