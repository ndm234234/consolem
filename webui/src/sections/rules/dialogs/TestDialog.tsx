import { useState } from "react";
import { testRule } from "../../../core/api/gen/contract";
import type { RuleContent, RuleFire, RuleTestRequest } from "../../../core/api/gen/contract.schemas";
import { wallMs, wallNow } from "../../../core/zone";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { Icon } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { useFill } from "../editor/useExample";
import { triggerSample } from "../editor/unitSample";
import { useTemplates } from "../editor/useTemplates";
import { useWatchedUnits } from "../editor/useWatched";
import { FireTrace } from "../FireTrace";
import { useAct } from "../queries";
import { useProblems } from "../ruleIssue";
import { dateOf, iso } from "../schedule/math";
import { useStamps } from "../stamps";
import { traceUnits, useTraceText } from "../useTraceText";
import { showFire, usePage } from "../view";
import { useRuleWords, useUnits } from "../words";
import { Branches } from "./Branches";
import { HandRows, type HandEvent } from "./HandRows";
import { Option } from "./Options";

const CANDIDATES = 6;
interface Props {
  /** null — правила на сервере ещё нет */
  ruleId: string | null;
  content: RuleContent;
  /** Есть неприменённая правка */
  drafted: boolean;
  fires: RuleFire[];
  onClose: () => void;
}
const minute = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** «Пробный запуск»: считает сервер, ничего не выполняет. */
export function TestDialog({ ruleId, content, drafted, fires, onClose }: Props) {
  const t = useT();
  const { can } = useSystem();
  const act = useAct();
  const { clock } = useStamps();
  const { openTab } = usePage();
  const past = fires.filter((f) => f.events.length).slice(0, CANDIDATES);
  const [byHand, setByHand] = useState(!past.length);
  const [picked, setPicked] = useState(0);
  const [now] = useState(() => minute(wallNow()));
  const [time, setTime] = useState(now);
  const [branches, setBranches] = useState<Record<string, string>>({});
  const [result, setResult] = useState<RuleFire | null>(null);
  const words = useRuleWords([content]);
  const check = useProblems(words, [content]);
  const templates = useTemplates();
  const [rows, setRows] = useState<HandEvent[]>(() =>
    content.triggers.map((x) => ({ ...x, match: triggerSample(words, x, templates), device: undefined })),
  );
  const units = useUnits(traceUnits(result ? [...past, result] : past));
  const text = useTraceText(words, units, content);
  const fill = useFill(
    fires.find((f) => f.by !== "test"),
    content.name,
    words,
  );
  const isEvent = content.start === "event";
  // Цель — система, шаблон выбран: первая единица системы с этим шаблоном, а не сама система (прототип 177)
  const watched = useWatchedUnits({ triggers: rows }, words);
  const deviceOf = (row: HandEvent) => {
    const own = row.event === "unit" && row.match["model"] ? watched.byTrigger[rows.indexOf(row)]?.[0] : undefined;
    return (
      row.device ?? own ?? (row.target ? words.devices(row.target, words.eventKinds(row))[0]?.uid : undefined) ?? ""
    );
  };
  // Устройства события ещё читаются: без них запуск ушёл бы без камеры, и верное правило не подошло бы
  const wait =
    isEvent &&
    byHand &&
    (!words.ready || watched.reading) &&
    rows.some((row) => row.device === undefined && row.target !== null);

  const events = (): RuleTestRequest["events"] => {
    if (!isEvent) return [];
    if (byHand)
      return rows.map((row) => ({
        source: row.source,
        event: row.event,
        match: row.match,
        deviceId: deviceOf(row) || null,
      }));
    return (past[picked]?.events ?? []).map(({ source, event, match, deviceId }) => ({
      source,
      event,
      match,
      deviceId,
    }));
  };
  const send = (log: boolean) => {
    const at = dateOf(iso(wallNow()));
    const [h = 0, m = 0] = time.split(":").map(Number);
    at.setHours(h, m);
    const when = !time || time === now ? null : new Date(wallMs(at)).toISOString();
    return act(log ? ["ruleFires"] : [], () =>
      testRule({ ruleId, rule: content, events: events(), at: when, branches, log }),
    );
  };
  const run = async () => {
    const res = await send(false);
    if (res) setResult(res.value);
  };
  const record = async () => {
    const res = ruleId ? await send(true) : undefined;
    if (!ruleId || !res) return;
    onClose();
    showFire(res.value);
    openTab({ type: "rule", id: ruleId }, "runs");
    toast(t("rules.testLogged"));
  };
  return (
    <Dialog
      wide
      title={t("rules.testTitle", { name: content.name })}
      onClose={onClose}
      foot={
        <>
          <Button onClick={onClose}>{t("common.close")}</Button>
          {result ? (
            <>
              <Button onClick={() => setResult(null)}>{t("rules.testEdit")}</Button>
              {ruleId && (
                <Button primary onClick={() => void record()}>
                  {t("rules.testLog")}
                </Button>
              )}
            </>
          ) : (
            <Button primary busy={wait} title={wait ? t("rules.testWaits") : undefined} onClick={() => void run()}>
              {t("rules.testDo")}
            </Button>
          )}
        </>
      }
    >
      {drafted && <div className="nt">{t("rules.testDraft")}</div>}
      {check.isGone(content) && (
        <div className="nt bk-warn">
          <Icon name="triangle-alert" /> {t("rules.testGone")}
        </div>
      )}
      {result ? (
        <>
          <p className="sub">{t("rules.testWhen", { time })}</p>
          <FireTrace
            fire={result}
            text={text}
            words={words}
            ruleName={content.name}
            steps={content.steps}
            onLeave={onClose}
          />
          <div className="nt">
            <b>{t("rules.testOnly")}</b>
          </div>
        </>
      ) : (
        <>
          {isEvent && (
            <>
              <div className="rl-h">{t("rules.testSource")}</div>
              <div className="rl-opts" role="radiogroup" aria-label={t("rules.testSource")}>
                <Option
                  name="source"
                  on={!byHand}
                  disabled={!past.length}
                  title={t("rules.testPast")}
                  sub={t(past.length ? "rules.testPastSub" : "rules.testNoPast")}
                  onPick={() => setByHand(false)}
                >
                  <div className="rl-cands">
                    {past.map((f, i) => (
                      <label key={f.id} className="rl-pk rl-cand">
                        <input type="radio" name="past" checked={i === picked} onChange={() => setPicked(i)} />
                        <span>{`${clock(f.at)} · ${text.eventsOf(f)}`}</span>
                        <small>{t("rules.testFrom")}</small>
                      </label>
                    ))}
                  </div>
                </Option>
                <Option
                  name="source"
                  on={byHand}
                  title={t("rules.testHand")}
                  sub={t("rules.testHandSub")}
                  onPick={() => setByHand(true)}
                >
                  <HandRows
                    rows={rows}
                    triggers={content.triggers}
                    any={content.whenLogic === "any"}
                    words={words}
                    deviceOf={deviceOf}
                    waits={wait}
                    onChange={setRows}
                  />
                </Option>
              </div>
            </>
          )}
          <Branches steps={content.steps} words={words} fill={fill} value={branches} onChange={setBranches} />
          <div className="g">
            <div>
              <label htmlFor="rules-test-time">{t(isEvent ? "rules.testTime" : "rules.testTimeRun")}</label>
              <input
                id="rules-test-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                onBlur={() => setTime(time || now)}
              />
            </div>
          </div>
          <p className="sub">{t(can("getModes") ? "rules.testHint" : "rules.testHint.noModes")}</p>
        </>
      )}
    </Dialog>
  );
}
