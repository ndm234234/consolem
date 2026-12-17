import { useState } from "react";
import type { Rule, RuleFire, Unit } from "../../../core/api/gen/contract.schemas";
import { useKeptQuery } from "../../../core/kept";
import { useT } from "../../../core/i18n/I18n";
import { useProblemText } from "../../../core/i18n/useProblemText";
import { matches } from "../../../ui/pages";
import { Icon } from "../../../ui/Icon";
import { Pager } from "../../../ui/Pager";
import { SearchBox } from "../../../ui/SearchBox";
import { usePages } from "../../../ui/usePages";
import { useResultText } from "../FireTrace";
import { Card, FilterChips } from "../parts";
import { useStamps } from "../stamps";
import type { RuleWords } from "../words";
import { RunCard } from "./RunCard";
import { RUN_ICON } from "./runLook";
import { waitingOf, type Run } from "./runs";
import { runList, usePickedRun, useRunFilter } from "./shownRun";
import type { Runs } from "./useRuns";
import "./runs.css";

const NO_RUNS: readonly Run[] = [];
interface Props {
  scenario: Unit;
  /** Правило с ходом; нет — у сценария нет хода */
  rule: Rule | undefined;
  runs: Runs["runs"];
  failed: Runs["failed"];
  words: RuleWords;
  /** Почему повторить отказавшие действия нельзя */
  whyNoRetry: string | null;
}
/** Вкладка «Запуски» сценария: слева перечень, справа ход выбранного. */
export function RunsTab({ scenario, rule, runs: read, failed, words, whyNoRetry }: Props) {
  const t = useT();
  const { stamp } = useStamps();
  const resultText = useResultText();
  const problemText = useProblemText();
  const runs = read ?? NO_RUNS;
  const list = runList(scenario.uid);
  const [only, setOnly] = useRunFilter(scenario.uid);
  const [q, setQ] = useKeptQuery(list);
  const [picked, setPicked] = usePickedRun(scenario.uid);
  // Появился новый запуск — открытый остаётся на месте
  const [first, setFirst] = useState<string | null>(null);
  const waiting = runs.filter((r) => r.state === "wait").length;
  const going = runs.filter((r) => r.state === "now").length;
  // Чип пропал вместе с последним таким запуском
  const shown = (only === "wait" && !waiting) || (only === "now" && !going) ? "all" : only;
  const nameOf = (r: Run) => r.unit?.name ?? (r.fire ? t(`rules.by.${r.fire.by}`) : "");
  const stateOf = (r: Run) => (r.unit || !r.fire ? t(`work.run.st.${r.state}`) : resultText(r.fire));
  const whereOf = ({ fire, ...r }: Run): string => {
    const at = waitingOf(fire);
    const name = at?.label?.params["name"];
    if (typeof name !== "string") return stateOf({ fire, ...r });
    const { round, maxRounds } = fire ?? {};
    return [round && maxRounds && t("work.run.round", { n: round, max: maxRounds }), name].filter(Boolean).join(" · ");
  };
  const timeOf = (f: RuleFire | null) => (f ? stamp(f.at) : "");
  const found = runs.filter(
    (r) => (shown === "all" || r.state === shown) && matches(q, nameOf(r), stateOf(r), whereOf(r), timeOf(r.fire)),
  );
  const pages = usePages(found, list);
  const run = found.find((r) => r.id === (picked ?? first)) ?? pages.rows[0];
  if (picked === null && first === null && run) setFirst(run.id);
  if (!read) return null;
  const notRead = failed ? (
    <div className="nt err" role="alert">
      {t("work.run.notListed", { reason: problemText(failed) })}
    </div>
  ) : null;
  if (!runs.length)
    return (
      notRead ?? (
        <Card title={t("rules.fires")}>
          <p className="sub">{t("work.run.none")}</p>
        </Card>
      )
    );
  return (
    <>
      {notRead}
      <div className="wk-two">
        <Card title={t("rules.fires")}>
          <SearchBox
            value={q}
            placeholder={t("work.run.find")}
            onChange={(v) => {
              setQ(v);
              pages.setPage(1);
            }}
          />
          <FilterChips
            label={t("rules.fires.filter")}
            value={shown}
            options={[
              { id: "all" as const, label: t("rules.fires.all"), n: runs.length },
              ...(going ? [{ id: "now" as const, label: t("work.run.going"), n: going }] : []),
              ...(waiting ? [{ id: "wait" as const, label: t("work.run.waiting"), n: waiting }] : []),
            ]}
            onChange={(x) => {
              setOnly(x);
              pages.setPage(1);
            }}
          />
          {pages.rows.map((r) => (
            <button
              key={r.id}
              type="button"
              className={r.id === run?.id ? "it on wk-run" : "it wk-run"}
              aria-pressed={r.id === run?.id}
              onClick={() => setPicked(r.id)}
            >
              <span className={`rl-sym wk-st ${r.state}`} role="img" aria-label={stateOf(r)} title={stateOf(r)}>
                <Icon name={RUN_ICON[r.state]} />
              </span>
              <span className="wk-run-t">
                <b title={nameOf(r)}>{nameOf(r)}</b>
                <span className="sub">{whereOf(r)}</span>
                <span className="sub">{timeOf(r.fire)}</span>
              </span>
            </button>
          ))}
          {!found.length && <p className="sub">{t("common.nothing")}</p>}
          <Pager {...pages} shown={(values) => t("rules.fires.shown", values)} />
        </Card>
        {run && (
          <RunCard
            key={run.id}
            run={run}
            name={nameOf(run)}
            state={stateOf(run)}
            {...{ scenario, rule, words, whyNoRetry }}
          />
        )}
      </div>
    </>
  );
}
