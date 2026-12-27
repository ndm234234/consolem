import { useSystem } from "../../../core/kinds/SystemProvider";
import { useId } from "react";
import { useIntl } from "react-intl";
import type { Rule, RuleContent } from "../../../core/api/gen/contract.schemas";
import { useT } from "../../../core/i18n/I18n";
import { todayIso } from "../../../core/zone";
import { allSteps, isScenario, modeOf, modeSet, type RuleMode } from "../model";
import { Card, NumberInput, Segment, SwitchLine } from "../parts";
import { useReference } from "../queries";
import { RowProblems, useRowProblems } from "../rowProblems";
import { RuleLook } from "../scheme/Look";
import { SchemeCard } from "../scheme/SchemeCard";
import { useView } from "../view";
import { isWaiting } from "../waits";
import { FlowCard } from "../work/FlowCard";
import type { RuleWords } from "../words";
import { ConditionsCard } from "./ConditionsCard";
import { MenuRunners } from "./MenuRunners";
import { RunAtCard } from "./RunAtCard";
import { ServerLine } from "./ServerLine";
import { StepList } from "./StepList";
import { TriggersCard } from "./TriggersCard";
import { ParamRefusalContext } from "./unitParamError";
import { useExample } from "./useExample";
import { useWatched } from "./useWatched";
import type { SaveError } from "./useSave";

interface TabProps extends EditProps {
  words: RuleWords;
  /** Править нельзя: нет права или правило удаляется. Схему смотреть можно */
  locked?: boolean;
  /** Есть неприменённая правка */
  dirty?: boolean;
}
export interface EditProps {
  content: RuleContent;
  /** null — правила на сервере ещё нет */
  rule: Rule | null;
  error: SaveError | null;
  onChange: (content: RuleContent) => void;
}
/** Вкладка «Настройка»: правило, если, при условии, то. */
export function ConfigTab({ content, rule, words, error, locked = false, dirty = false, onChange }: TabProps) {
  const t = useT();
  const look = useView((s) => s.look);
  const example = useExample(rule, content, words);
  const at = (place: SaveError["place"]) => (error?.place === place ? error.text : undefined);
  const ctx = { content, words, selfId: rule?.id ?? null, example, checks: NO_CHECKS };
  const problems = useRowProblems(content, ctx.selfId, words);
  return (
    <ParamRefusalContext value={error?.refusal ?? null}>
      <fieldset disabled={locked} style={{ display: "contents" }}>
        <MainCard content={content} rule={rule} words={words} dirty={dirty} onChange={onChange} />
      </fieldset>
      <RuleLook />
      {look === "scheme" ? (
        <SchemeCard
          content={content}
          rule={rule}
          words={words}
          errors={(["triggers", "conditions", "steps"] as const).flatMap((x) => at(x) ?? [])}
          edit={locked ? undefined : { ...ctx, onChange }}
        />
      ) : (
        <RowProblems value={problems}>
          <fieldset disabled={locked} style={{ display: "contents" }}>
            {content.start === "event" ? (
              <TriggersCard content={content} rule={rule} words={words} error={at("triggers")} onChange={onChange} />
            ) : (
              <RunAtCard content={content} error={at("triggers")} onChange={onChange} />
            )}
            <ConditionsCard content={content} rule={rule} words={words} error={at("conditions")} onChange={onChange} />
            {isScenario(content) ? (
              <FlowCard {...ctx} error={at("steps")} onChange={onChange} />
            ) : (
              <Card title={t("rules.then")} error={at("steps")}>
                <StepList {...ctx} steps={content.steps} onChange={(steps) => onChange({ ...content, steps })} />
                <p className="sub">{t("rules.thenHint")}</p>
              </Card>
            )}
          </fieldset>
        </RowProblems>
      )}
    </ParamRefusalContext>
  );
}
const NO_CHECKS: readonly string[] = [];
const MODES = ["off", "watch", "work"] as const;

function MainCard({ content: c, rule, words, dirty, onChange }: Omit<TabProps, "error" | "locked">) {
  const t = useT();
  const intl = useIntl();
  // Поля, которые система хранит, но не исполняет (с 0.78.0): у NGP правило исполняет сама VMS
  const reference = useReference();
  const canJournal = reference?.ruleActions.some((a) => a.source === "journal" && a.action === "write") ?? false;
  const storedOnly = reference?.ruleStoredOnly ?? [];
  const { ruleField } = useSystem();
  // Запускать правило другим правилам нечем — разрешать нечего
  const chains = reference?.ruleActions.some((a) => a.source === "rule" && a.action === "runrule") ?? false;
  const idle = (field: "ratePerMinute" | "repeat") =>
    storedOnly.includes(field) && <p className="sub">{t("rules.storedOnly")}</p>;
  const id = useId();
  const mode = modeOf(c);
  const byEvent = c.start === "event";
  const status = rule?.status;
  // «Следит за событиями» — с числом устройств, чьи события правило ждёт: то же число, что в «Составе» (68cef2e5)
  const watched = useWatched(c, words);
  return (
    <Card title={t("rules.rule")}>
      <div className="g">
        <div>
          <label htmlFor={id}>{t("rules.f.name")}</label>
          <input id={id} type="text" value={c.name} onChange={(e) => onChange({ ...c, name: e.target.value })} />
        </div>
        <div>
          <label>{t("rules.f.limit")}</label>
          <div className="rl-rate">
            {t("rules.rate.before")}{" "}
            <NumberInput
              label={t("rules.c.rate")}
              min={1}
              max={600}
              free
              value={c.ratePerMinute}
              onChange={(ratePerMinute) => onChange({ ...c, ratePerMinute })}
            />{" "}
            {t("rules.rate.after")}
          </div>
          {idle("ratePerMinute")}
        </div>
        {byEvent && (
          <div>
            <label htmlFor={`${id}r`}>{t("rules.f.repeat")}</label>
            <select
              id={`${id}r`}
              value={c.repeat}
              onChange={(e) => onChange({ ...c, repeat: e.target.value as RuleContent["repeat"] })}
            >
              {(["skip", "restart", "queue"] as const).map((x) => (
                <option key={x} value={x}>
                  {t(`rules.repeat.${x}`)}
                </option>
              ))}
            </select>
            {idle("repeat")}
          </div>
        )}
        {ruleField("validForSec") && (
          <div>
            <label>{t("rules.f.valid")}</label>
            <div className="rl-rate">
              <NumberInput
                label={t("rules.c.valid")}
                min={10}
                max={600}
                free
                value={c.validForSec ?? 30}
                onChange={(validForSec) => onChange({ ...c, validForSec })}
              />{" "}
              {t(byEvent ? "rules.valid.after" : "rules.valid.afterRun")}
            </div>
            <p className="sub">
              {t("rules.valid.late")} {allSteps(c.steps).some(isWaiting) && t("rules.valid.waits")}
            </p>
          </div>
        )}
      </div>
      {byEvent && <p className="sub">{t("rules.rate.hint")}</p>}
      <div className="rl-st">
        <label>{t("rules.f.state")}</label>
        <Segment<RuleMode>
          label={t("rules.stateOf")}
          value={mode}
          options={MODES.filter((m) => m !== "watch" || mode === "watch" || ruleField("logOnly")).map((m) => ({
            id: m,
            label: t(`rules.mode.${m}`),
          }))}
          onChange={(m) => {
            // Срок «в наблюдении» считают с каждого входа в режим; «Работает» его снимает, «Выключено» не трогает
            const since =
              m === "watch" ? (mode === "watch" ? c.logOnlySince : todayIso()) : m === "work" ? null : c.logOnlySince;
            onChange({ ...c, ...modeSet(m), logOnlySince: since });
          }}
        />
        <p className="sub">
          {t(mode === "watch" && canJournal ? "rules.modeHint.watchJournal" : `rules.modeHint.${mode}`)}
          {mode === "watch" &&
            c.logOnlySince &&
            ` ${t("rules.sinceMode", { date: intl.formatDate(c.logOnlySince, { dateStyle: "short" }) })}`}
        </p>
      </div>
      {status && status.state !== "off" && (
        <ServerLine status={{ ...status, state: status.state }} watched={watched} dirty={dirty} />
      )}
      {/* Сценарий не запускают ни кнопкой, ни другим правилом */}
      {!isScenario(c) && (
        <>
          {ruleField("operatorMenu") && (
            <SwitchLine
              label={t("rules.f.menu")}
              hint={t("rules.menuHint")}
              title={t(c.operatorMenu ? "rules.menu.remove" : "rules.menu.add")}
              on={c.operatorMenu}
              onChange={(operatorMenu) => onChange({ ...c, operatorMenu })}
            />
          )}
          {ruleField("operatorMenu") && c.operatorMenu && <MenuRunners rule={rule} />}
          {chains && (
            <SwitchLine
              label={t("rules.f.chain")}
              hint={t("rules.chainHint")}
              title={t(c.allowChain ? "rules.chain.forbid" : "rules.chain.allow")}
              on={c.allowChain}
              onChange={(allowChain) => onChange({ ...c, allowChain })}
            />
          )}
        </>
      )}
    </Card>
  );
}
