import { useSystem } from "../../core/kinds/SystemProvider";
import { useKeptQuery } from "../../core/kept";
import { Fragment, useEffect } from "react";
import type { Rule, RuleFire } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useNav } from "../../core/nav/nav";
import { matches } from "../../ui/pages";
import { Pager } from "../../ui/Pager";
import { SearchBox } from "../../ui/SearchBox";
import { usePages } from "../../ui/usePages";
import { FireResult, FireTrace, useResultText } from "./FireTrace";
import { Card, FilterChips } from "./parts";
import { Retry, retryable } from "./Retry";
import { useStamps } from "./stamps";
import { traceUnits, useTraceText } from "./useTraceText";
import { fireKey, toggleFire, useView, view, type TraceFilter } from "./view";
import { isTaskStep } from "./work/runs";
import { useUnits, type RuleWords } from "./words";

const TESTS: Record<TraceFilter, (f: RuleFire) => boolean> = {
  all: () => true,
  fail: (f) => f.steps.some((s) => s.state === "fail"),
  skip: (f) => f.result === "skip",
  watch: (f) => f.logOnly && f.by !== "test",
};
interface Props {
  rule: Rule;
  fires: RuleFire[];
  words: RuleWords;
  /** Почему повторить нельзя */
  whyNot: string | null;
}
/** Вкладка «Запуски». */
const TRACES = ["all", "fail", "skip", "watch"] as const;
export function FiresTab({ rule, fires, words, whyNot }: Props) {
  const { ruleField } = useSystem();
  const t = useT();
  const { clock, stamp } = useStamps();
  const resultText = useResultText();
  const units = useUnits(traceUnits(fires));
  const nameOf = (uid: string) => units.get(uid)?.name ?? words.unit(uid);
  const text = useTraceText(words, units, rule);
  const open = useView((s) => s.openFires);
  const filter = useView((s) => s.trace);
  useEffect(() => () => view.setState({ trace: "all" }), []);
  const name = `fires:${rule.id}`;
  const [q, setQ] = useKeptQuery(name);
  const picked = fires.filter(TESTS[filter]);
  const found = picked.filter((f) =>
    matches(
      q,
      clock(f.at),
      text.started(f),
      resultText(f),
      ...f.checks.map(text.check),
      ...f.steps.flatMap((s) => [text.step(s), s.deviceId && nameOf(s.deviceId), text.message(s.reason)]),
    ),
  );
  const pages = usePages(found, name);
  const failed = found.filter((f) => open.has(fireKey(f)) && !f.logOnly && f.steps.some(retryable));
  return (
    <Card title={t("rules.fires")}>
      <p className="sub">{t("rules.fires.kept")}</p>
      {fires.length > 0 && (
        <FilterChips
          label={t("rules.fires.filter")}
          value={filter}
          options={TRACES.filter((id) => id !== "watch" || ruleField("logOnly") || fires.some(TESTS.watch)).map(
            (id) => ({
              id,
              label: t(`rules.fires.${id}`),
              n: fires.filter(TESTS[id]).length,
            }),
          )}
          onChange={(trace) => {
            view.setState({ trace });
            pages.setPage(1);
          }}
        />
      )}
      {picked.length > 0 && (
        <SearchBox
          value={q}
          placeholder={t("rules.fires.find")}
          onChange={(v) => {
            setQ(v);
            pages.setPage(1);
          }}
        />
      )}
      {found.length > 0 && (
        <div className="pg-rows">
          <table className="rl-ft">
            <tbody>
              <tr>
                <th>{t("rules.fires.time")}</th>
                <th>{t("rules.fires.by")}</th>
                <th>{t("rules.fires.result")}</th>
              </tr>
              {pages.rows.map((f) => {
                const on = open.has(fireKey(f));
                return (
                  <Fragment key={f.id}>
                    <tr className={on ? "rl-fr on" : "rl-fr"} onClick={() => toggleFire(fireKey(f))}>
                      <td>
                        <button type="button" className="rl-fb" aria-expanded={on} title={stamp(f.at)}>
                          {clock(f.at)}
                        </button>
                      </td>
                      <td>
                        {text.started(f)}
                        <Works fire={f} nameOf={nameOf} />
                      </td>
                      <td>
                        <FireResult fire={f} />
                      </td>
                    </tr>
                    {on && (
                      <tr className="rl-trace">
                        <td colSpan={3}>
                          <FireTrace fire={f} text={text} words={words} ruleName={rule.name} steps={rule.steps} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!found.length && (
        <p className="sub">
          {t(picked.length ? "common.nothing" : fires.length ? "rules.fires.noMatch" : "rules.fires.none")}
        </p>
      )}
      <Pager {...pages} shown={(values) => t("rules.fires.shown", values)} />
      {failed.map((f) => (
        <Retry
          key={f.id}
          rule={rule}
          fire={f}
          text={text}
          whyNot={whyNot}
          {...(failed.length > 1 && { at: clock(f.at) })}
        />
      ))}
    </Card>
  );
}

/** Работы, которые создало правило: ссылка — в самой строке, раскрывать запуск ради неё не нужно. */
function Works({ fire, nameOf }: { fire: RuleFire; nameOf: (uid: string) => string }) {
  const t = useT();
  const go = useNav((s) => s.go);
  const works = fire.by === "work" ? [] : fire.steps.filter(isTaskStep).flatMap((s) => s.deviceId ?? []);
  return works.map((uid) => (
    <div key={uid}>
      <button
        type="button"
        className="lk"
        onClick={(e) => {
          e.stopPropagation();
          go({ app: "hw", node: uid }, { link: true });
        }}
      >
        {t("rules.fires.work", { name: nameOf(uid) })}
      </button>
    </div>
  ));
}
