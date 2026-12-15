import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import type { Rule, RuleFire } from "../../core/api/gen/contract.schemas";
import { useTreeFilter } from "../../tree/filter";
import { useFoundHere } from "../../tree/foundCount";
import { menuItem } from "../../tree/menuItems";
import { Button } from "../../ui/Button";
import { PlaceMenu } from "../../ui/ContextMenu";
import { Icon } from "../../ui/Icon";
import { matches } from "../../ui/pages";
import { pageOption } from "../../core/nav/rulesPage";
import { FILTERS, passes } from "./model";
import { useLists } from "./queries";
import { NewRuleRow, RuleRow } from "./RuleRow";
import { SpecialRows, useSpecial } from "./SpecialRows";
import { useIssues } from "./ruleIssue";
import { useAudit } from "./useAudit";
import { fired, useFires } from "./useFires";
import { useNow } from "../../core/now";
import { clearMarks, openDialog, usePage, useView, view } from "./view";
import { useRuleWords } from "./words";
import { useCreate, usePlaceMenu } from "./work/create";
import { CreateBar } from "./work/CreateBar";
import { Group } from "./work/Group";
import { TaskRows, useFoundTasks } from "./work/TaskRows";

const STARTS = ["event", "schedule", "manual"] as const;
const ICONS = { event: "zap", schedule: "calendar-days", manual: "play" } as const;

/** Меню группы: создать правило с тем же запуском. */
const groupMenu = (start: (typeof STARTS)[number], creates: ReturnType<typeof useCreate>) => {
  const one = creates?.[`rule.${start}`];
  return one?.can ? [menuItem("new", one.action, one.run, { icon: "plus" })] : [];
};

/** Список слева: обзор, режимы, расписания и правила. */
export function RulesAside() {
  const t = useT();
  const lists = useLists();
  const { rules } = lists;
  const filter = useView((s) => s.filter);
  const q = useTreeFilter((s) => s.q);
  const draft = useView((s) => s.draft?.rule);
  const fires = useFires(rules.map((r) => r.id));
  const now = useNow(30_000);
  const kept = useView((s) => s.kept?.content);
  const all = draft ? [...rules, draft] : rules;
  const words = useRuleWords(kept ? [...all, kept] : all);
  const issuesOf = useIssues(words, all);
  const issues = new Map(all.map((r) => [r.id, issuesOf(r)]));
  const bad = (r: Rule) => !!issues.get(r.id)?.length;
  const found = (r: Rule) => !q || matches(q, r.name, words.summary(r, true));
  const fresh = draft && found(draft) ? draft : undefined;
  const { page } = usePage();
  const opened = page.type === "rule" ? page.id : "";
  // Открытое правило не пропадает из списка, даже если правка увела его из отбора
  const shown = rules.filter(
    (r) => (r.id === opened || passes(r, filter, fired(fires, r.id), now, bad(r))) && found(r),
  );
  const special = useSpecial(q);
  const tasks = useFoundTasks(q);
  const places = [...special.places, ...tasks.places, ...shown.map(({ id }) => pageOption({ type: "rule", id }))];
  useFoundHere(places.length + (fresh ? 1 : 0), places);
  const placeMenu = usePlaceMenu();
  const creates = useCreate();
  return (
    <PlaceMenu items={placeMenu}>
      <aside id="aside" data-chrome="">
        <Head rules={all} now={now} fires={fires} issues={issues} />
        <div className="tree" id="tree" role="tree" aria-label={t("rail.automation")}>
          <SpecialRows found={special} q={q} />
          <TaskRows found={tasks} q={q} />
          {STARTS.map((start) => {
            const list = shown.filter((r) => r.start === start);
            const added = fresh?.start === start ? fresh : undefined;
            if (!list.length && !added) return null;
            return (
              <Group
                key={start}
                id={start}
                name={t(`rules.group.${start}`)}
                icon={ICONS[start]}
                count={list.length + (added ? 1 : 0)}
                forced={q !== ""}
                menu={groupMenu(start, creates)}
                inside={page.type === "new" ? added !== undefined : list.some((r) => r.id === opened)}
              >
                {list.map((r) => (
                  <RuleRow
                    key={r.id}
                    rule={r}
                    issues={issues.get(r.id) ?? []}
                    fires={fires.get(r.id)}
                    now={now}
                    title={words.summary(r)}
                    q={q}
                  />
                ))}
                {added && <NewRuleRow rule={added} issues={issues.get(added.id) ?? []} />}
              </Group>
            );
          })}
          {!shown.length && !fresh && !(q && tasks.row) && (
            <div className="sub rl-none">{t(rules.length ? "common.nothing" : "rules.empty")}</div>
          )}
        </div>
      </aside>
    </PlaceMenu>
  );
}

interface HeadProps {
  rules: Rule[];
  now: number;
  fires: ReadonlyMap<string, RuleFire[]>;
  issues: ReadonlyMap<string, readonly string[]>;
}
function Head({ rules, now, fires, issues }: HeadProps) {
  const t = useT();
  const { can } = useSystem();
  const create = useCreate();
  const filter = useView((s) => s.filter);
  const found = useAudit().found.length + (issues.get("")?.length ?? 0);
  return (
    <div className="box">
      {create ? (
        <CreateBar create={create} />
      ) : (
        can("createRule") && (
          <Button small className="w" style={{ marginBlockStart: 6 }} onClick={() => openDialog({ type: "new" })}>
            <Icon name="plus" />
            {t("rules.add")}
          </Button>
        )
      )}
      <Button small className="w" style={{ marginBlockStart: 6 }} onClick={() => openDialog({ type: "check" })}>
        {t("rules.checkAll", { n: found })}
      </Button>
      <div className="rl-chips" role="toolbar" aria-label={t("rules.filter")}>
        {FILTERS.map((f) => {
          const n = rules.filter((r) => passes(r, f, fired(fires, r.id), now, !!issues.get(r.id)?.length)).length;
          return (
            <button
              key={f}
              type="button"
              className={f === filter ? "stchip on" : "stchip"}
              aria-pressed={f === filter}
              onClick={() => view.setState({ filter: f })}
            >
              <span className="stchip-lab">{t(`rules.filter.${f}`)}</span>
              <span className="stchip-cnt">{n}</span>
            </button>
          );
        })}
      </div>
      <MarkBar />
    </div>
  );
}

function MarkBar() {
  const t = useT();
  const { can } = useSystem();
  const marked = useView((s) => s.marked);
  if (!marked.size) return null;
  const ids = [...marked];
  const link = (label: string, run: () => void) => (
    <button type="button" className="lk lk-act" onClick={run}>
      {label}
    </button>
  );
  return (
    <div className="rl-bar" role="toolbar" aria-label={t("rules.marked", { n: ids.length })}>
      <span>
        {t("rules.markedIs")} <b>{ids.length}</b>
      </span>
      {can("updateRules") && (
        <>
          {link(t("rules.turnOn"), () => openDialog({ type: "state", ids, mode: "work" }))}
          {link(t("rules.mode.watch"), () => openDialog({ type: "state", ids, mode: "watch" }))}
          {link(t("rules.turnOff"), () => openDialog({ type: "state", ids, mode: "off" }))}
          {link(t("rules.mute"), () => openDialog({ type: "mute", ids }))}
        </>
      )}
      {can("deleteObjects") && link(t("rules.delete"), () => openDialog({ type: "delete", ids }))}
      {link(t("rules.unmark"), clearMarks)}
    </div>
  );
}
