import { compareText } from "../../core/i18n/compare";
import { Fragment } from "react";
import type { Rule } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { hasWork } from "../../core/kinds/work";
import { AgtOverview } from "./agt/AgtOverview";
import { useModeOff, useTill, windowOff } from "./idle";
import { modeOf, isMuted, type RuleFilter } from "./model";
import { Card, PageHead } from "./parts";
import { useLists } from "./queries";
import { realFires, useFires } from "./useFires";
import { useNow } from "../../core/now";
import { usePage, view } from "./view";

const TOP = 5;

/** «Обзор»: ход заданий и сценариев, а обзор правил — вкладкой. Система без заданий показывает только обзор правил. */
export function Overview() {
  const t = useT();
  if (hasWork(useSystem())) return <AgtOverview rules={<RulesOverview />} />;
  return (
    <>
      <PageHead title={t("rules.overview")} sub={t("rules.over.sub")} />
      <div className="sc">
        <RulesOverview />
      </div>
    </>
  );
}

/** Частые правила, отказы, что не работает. */
function RulesOverview() {
  const t = useT();
  const { rules } = useLists();
  const now = useNow(30_000);
  const fires = useFires(rules.map((r) => r.id));
  const { open } = usePage();
  const stats = rules.map((rule) => {
    const list = realFires(fires.get(rule.id));
    return {
      rule,
      runs: list.length,
      limited: list.filter((f) => f.checks.some((c) => !c.ok && c.code === "rateHit")).length,
      bad: list.filter((f) => f.steps.some((s) => s.state === "fail")).length,
    };
  });
  const often = stats
    .filter((s) => s.runs > 0)
    .toSorted((a, b) => b.runs - a.runs || compareText(a.rule.name, b.rule.name))
    .slice(0, TOP);
  const failed = stats.filter((s) => s.bad > 0).toSorted((a, b) => b.bad - a.bad);
  const showFailed = (id: string) => {
    view.setState({ trace: "fail" });
    open({ type: "rule", id }, "runs");
  };
  const link = (r: Rule) => (
    <button type="button" className="lk" onClick={() => open({ type: "rule", id: r.id })}>
      {r.name}
    </button>
  );
  return (
    <>
      <Card title={t("rules.over.often")}>
        {often.length ? (
          <>
            <table>
              <tbody>
                <tr>
                  <th>{t("rules.over.rule")}</th>
                  <th>{t("rules.over.runs")}</th>
                  <th>{t("rules.over.limited")}</th>
                  <th>{t("rules.f.limit")}</th>
                </tr>
                {often.map(({ rule, runs, limited }) => (
                  <tr key={rule.id}>
                    <td>{link(rule)}</td>
                    <td className="bk-num">{runs}</td>
                    <td className="bk-num">{limited || "—"}</td>
                    <td className="bk-num">{t("rules.over.perMinute", { n: rule.ratePerMinute })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="sub">{t("rules.over.oftenHint")}</p>
          </>
        ) : (
          <p className="sub">{t("rules.over.noRuns")}</p>
        )}
      </Card>
      <Card title={t("rules.over.failed")}>
        {failed.length ? (
          <ul className="rl-ovl">
            {failed.map(({ rule, bad }) => (
              <li key={rule.id}>
                {link(rule)} <span className="sub">{`· ${t("rules.over.badRuns", { n: bad })}`}</span>{" "}
                <button type="button" className="lk lk-act" onClick={() => showFailed(rule.id)}>
                  {t("rules.over.show")}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sub">{t("rules.over.noFails")}</p>
        )}
      </Card>
      <Idle rules={rules} now={now} link={link} />
    </>
  );
}

interface IdleProps {
  rules: Rule[];
  now: number;
  link: (r: Rule) => React.ReactNode;
}
interface IdleGroup {
  label: string;
  filter?: RuleFilter;
  list: Rule[];
  why: (r: Rule) => string;
}
const SHOWN = 3;
function Idle({ rules, now, link }: IdleProps) {
  const t = useT();
  const { can, ruleField } = useSystem();
  const hasModes = can("getModes");
  const till = useTill();
  const modeOff = useModeOff();
  const { open } = usePage();
  const groups: IdleGroup[] = [
    ...(ruleField("mute")
      ? [
          {
            label: t("rules.filter.muted"),
            filter: "muted" as const,
            list: rules.filter((r) => isMuted(r, now)),
            why: (r: Rule) => t("rules.over.mutedUntil", { at: till(r.mute?.until ?? "") }),
          },
        ]
      : []),
    ...(hasModes
      ? [
          {
            label: t("rules.over.byMode"),
            list: rules.filter((r) => modeOff(r)),
            why: (r: Rule) => t("rules.over.mode", { name: modeOff(r)?.name ?? "" }),
          },
        ]
      : []),
    ...(can("listMaintenanceWindows")
      ? [
          {
            label: t("rules.over.byWindow"),
            list: rules.filter((r) => windowOff(r) !== undefined),
            why: (r: Rule) => windowOff(r) ?? "",
          },
        ]
      : []),
    ...(ruleField("logOnly")
      ? [
          {
            label: t("rules.filter.watch"),
            filter: "watch" as const,
            list: rules.filter((r) => modeOf(r) === "watch"),
            why: () => t("rules.over.watch"),
          },
        ]
      : []),
    {
      label: t("rules.filter.off"),
      filter: "off",
      list: rules.filter((r) => modeOf(r) === "off"),
      why: () => t("rules.over.off"),
    },
  ];
  return (
    <Card title={t("rules.over.idle")}>
      <table>
        <tbody>
          <tr>
            <th>{t("rules.over.reason")}</th>
            <th>{t("rules.over.rules")}</th>
            <th>{t("rules.over.which")}</th>
          </tr>
          {groups.map(({ label, filter, list, why }) => (
            <tr key={label}>
              <td>{label}</td>
              <td className="bk-num">
                {filter && list.length ? (
                  <button
                    type="button"
                    className="lk"
                    aria-label={t("rules.over.inList", { label, n: list.length })}
                    onClick={() => view.setState({ filter })}
                  >
                    {list.length}
                  </button>
                ) : (
                  list.length
                )}
              </td>
              <td>
                {list.slice(0, SHOWN).map((r, i) => (
                  <Fragment key={r.id}>
                    {i > 0 && ", "}
                    {link(r)} <span className="sub">{`(${why(r)})`}</span>
                  </Fragment>
                ))}
                {list.length > SHOWN && ` ${t("rules.over.more", { n: list.length - SHOWN })}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sub">
        {t("rules.over.idleHint")}
        {hasModes && (
          <>
            {" "}
            <button type="button" className="lk" onClick={() => open({ type: "modes" })}>
              {t("rules.modes")}
            </button>
          </>
        )}
      </p>
    </Card>
  );
}
