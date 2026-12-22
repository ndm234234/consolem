import { useState, type CSSProperties, type ReactNode } from "react";
import type { Schedule, ScheduleWrite } from "../../core/api/gen/contract.schemas";
import { useDeletions, usePending } from "../../core/deletion/deletion";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { hasWork } from "../../core/kinds/work";
import { wallDate } from "../../core/zone";
import { Chevron } from "../../ui/Chevron";
import { ContextMenu } from "../../ui/ContextMenu";
import { Icon } from "../../ui/Icon";
import { Marked } from "../../ui/Marked";
import { Menu, type MenuEntry } from "../../ui/Menu";
import { matches } from "../../ui/pages";
import { onePage } from "./agt/variants";
import { useLists, useScheduleRoles } from "./queries";
import { isActive } from "./schedule/math";
import { usesOf } from "./schedule/uses";
import { useNow } from "../../core/now";
import { pageOption, type Page } from "../../core/nav/rulesPage";
import { useScheduleText } from "./schedule/useScheduleText";
import { usePage, useView } from "./view";
import { useRowMenu } from "./work/create";

interface RowProps {
  page: Page;
  icon: ReactNode;
  label: ReactNode;
  title?: string;
  count?: number | undefined;
  tag?: string | undefined;
  level?: number;
  pending?: boolean;
  open?: boolean;
  /** У раскрытой строки есть своя страница: выбранной бывает и она */
  ownPage?: boolean;
  /** Среди правил: место под их галочку */
  inRules?: boolean;
  onToggle?: () => void;
  /** Имя объекта: для кнопки меню */
  name?: string;
  /** Меню самого объекта */
  own?: readonly MenuEntry[];
}
export function Row({
  page,
  icon,
  label,
  title,
  count,
  tag,
  level = 0,
  pending,
  open,
  ownPage = false,
  inRules = false,
  onToggle,
  name = "",
  own,
}: RowProps) {
  const t = useT();
  const at = usePage();
  const menu = useRowMenu(page, own);
  // Раскрытая строка «Расписания» ведёт на первое расписание: выбрано оно, а не строка
  const current = (ownPage || !open) && pageOption(at.page) === pageOption(page);
  const row = (
    <div
      className={["n", current && "on", pending && "pending"].filter(Boolean).join(" ")}
      style={{ "--l": level } as CSSProperties}
      role="treeitem"
      title={title}
      aria-selected={current}
      {...(onToggle && { "aria-expanded": open })}
      tabIndex={0}
      onClick={() => at.open(page)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter") at.open(page);
        if (onToggle && e.key === (open ? "ArrowLeft" : "ArrowRight")) onToggle();
      }}
    >
      <span
        className="tw"
        onClick={(e) => {
          if (!onToggle) return;
          e.stopPropagation();
          onToggle();
        }}
      >
        {onToggle && <Chevron open={open ?? false} />}
      </span>
      {inRules && <span className="n-chk rl-chk" />}
      <span className="ici">{icon}</span>
      <span className="nm">{label}</span>
      {tag !== undefined && <span className="sch-tn">{tag}</span>}
      <span className="n-meta">
        <span className="n-cnt">{count === 0 ? null : count}</span>
        <span className="n-tail" />
        <span className="n-fav" />
        {own?.length ? (
          <span style={{ display: "contents" }} onClick={(e) => e.stopPropagation()}>
            <Menu
              items={menu}
              button={
                <button type="button" className="n-menu" aria-label={t("rules.actions", { name })}>
                  <Icon name="ellipsis-vertical" size={16} />
                </button>
              }
            />
          </span>
        ) : (
          <span className="n-menu" />
        )}
      </span>
    </div>
  );
  return menu.length ? <ContextMenu items={menu} area={row} /> : row;
}

const settingsKey = () => (onePage() ? "agt.nav.settings" : "agt.connections.title");

/** Какие из строк над правилами остались по запросу. */
export function useSpecial(q: string) {
  const t = useT();
  const system = useSystem();
  const { can, allows } = system;
  // Расписания общие для системы: их ведёт тот, кто настраивает систему
  const sees = can("listSchedules") && allows("SETTINGS_SETUP");
  const { schedules, loading } = useLists();
  const fresh = useView((s) => s.newSchedule);
  const { page } = usePage();
  const inside = page.type === "schedule" || page.type === "days" || page.type === "newSchedule";
  const [shown, setShown] = useState<boolean | null>(null);
  const self = matches(q, t("rules.schedules"));
  const hit = (s: ScheduleWrite) => self || matches(q, s.name);
  const list = schedules.filter(hit);
  const added = fresh && hit(fresh) ? fresh : null;
  const days = can("listDayGroups") && allows("SETTINGS_SETUP") && (self || matches(q, t("rules.days")));
  // По запросу ветка раскрыта
  const open = q !== "" || (shown ?? inside);
  // До чтения списка строка открыла бы «Новое расписание», а не первое
  const branch = sees && !loading && (self || days || list.length > 0 || added !== null);
  const found = {
    overview: matches(q, t("rules.overview")),
    settings: hasWork(system) && matches(q, t(settingsKey())),
    skills: hasWork(system) && !onePage() && matches(q, t("agt.skills.title")),
    modes: can("getModes") && matches(q, t("rules.modes")),
    between: can("getScenarios") && matches(q, t("rules.between")),
    branch,
    open,
    list: sees && open ? list : [],
    added: open ? added : null,
    days: days && open,
  };
  const pages: Page[] = [
    ...(found.overview ? [{ type: "overview" as const }] : []),
    ...(found.settings ? [{ type: "settings" as const }] : []),
    ...(found.skills ? [{ type: "skills" as const }] : []),
    ...(found.modes ? [{ type: "modes" as const }] : []),
    ...found.list.map(({ id }) => ({ type: "schedule" as const, id })),
    ...(found.added ? [{ type: "newSchedule" as const }] : []),
    ...(found.days ? [{ type: "days" as const }] : []),
    ...(found.between ? [{ type: "between" as const }] : []),
  ];
  const places = [...pages.map(pageOption), ...(branch ? ["schedules"] : [])];
  return { ...found, places, onToggle: () => setShown(!open) };
}

/** Обзор, подключения, навыки, режимы, расписания, «Между камерами». */
export function SpecialRows({ found, q }: { found: ReturnType<typeof useSpecial>; q: string }) {
  const t = useT();
  const { schedules, groups, modes } = useLists();
  const deletions = useDeletions();
  const last = useView((s) => s.schedule);
  const first = schedules.find((s) => s.id === last) ?? schedules[0];
  const label = (text: string) => <Marked text={text} q={q} />;
  const saved = (list: readonly Schedule[]) => list.map((s) => <SavedRow key={s.id} schedule={s} q={q} />);
  return (
    <>
      {found.overview && (
        <Row
          page={{ type: "overview" }}
          icon={<Icon name="layout-dashboard" size={18} />}
          label={label(t("rules.overview"))}
        />
      )}
      {found.settings && (
        <Row
          page={{ type: "settings" }}
          icon={<Icon name={onePage() ? "settings" : "key-round"} size={18} />}
          label={label(t(settingsKey()))}
        />
      )}
      {found.skills && (
        <Row
          page={{ type: "skills" }}
          icon={<Icon name="book-open" size={18} />}
          label={label(t("agt.skills.title"))}
        />
      )}
      {found.modes && (
        <Row
          page={{ type: "modes" }}
          icon={<Icon name="clock" size={18} />}
          label={label(t("rules.modes"))}
          count={modes.filter((m) => !deletions.some((d) => d.ids.includes(m.id))).length}
        />
      )}
      {found.branch && (
        <Row
          page={first ? { type: "schedule", id: first.id } : { type: "newSchedule" }}
          icon={<Icon name="calendar-days" size={18} />}
          label={label(t("rules.schedules"))}
          count={schedules.length}
          open={found.open}
          onToggle={found.onToggle}
        />
      )}
      {saved(found.list.filter((s) => !s.owner && !s.builtin))}
      {found.added && <ScheduleRow page={{ type: "newSchedule" }} plan={found.added} tag={t("rules.sch.new")} q={q} />}
      {saved(found.list.filter((s) => s.owner))}
      {saved(found.list.filter((s) => s.builtin))}
      {found.days && (
        <Row
          page={{ type: "days" }}
          icon={<Icon name="wrench" size={18} />}
          label={label(t("rules.days"))}
          count={groups.length}
          level={1}
        />
      )}
      {found.between && (
        <Row page={{ type: "between" }} icon={<Icon name="wrench" size={18} />} label={label(t("rules.between"))} />
      )}
    </>
  );
}

interface PlanProps {
  page: Page;
  plan: ScheduleWrite;
  q: string;
  tag?: string | undefined;
  count?: number;
  pending?: boolean;
}
function ScheduleRow({ plan: s, q, ...row }: PlanProps) {
  const t = useT();
  const { groups } = useLists();
  const { full } = useScheduleText();
  const active = isActive(s, groups, wallDate(useNow(30_000)));
  const label = t(active ? "rules.sch.active" : "rules.sch.inactive");
  return (
    <Row
      {...row}
      level={1}
      icon={<span className={active ? "sch-dot" : "sch-dot off"} role="img" aria-label={label} />}
      label={<Marked text={s.name} q={q} />}
      title={[s.name, full(s), label].join("\n")}
    />
  );
}
function SavedRow({ schedule: s, q }: { schedule: Schedule; q: string }) {
  const t = useT();
  const { rules, modes } = useLists();
  const { roles } = useScheduleRoles();
  const pending = usePending(s.id) !== undefined;
  const tag = pending ? "deleting" : s.owner ? "local" : s.builtin ? "builtin" : null;
  return (
    <ScheduleRow
      page={{ type: "schedule", id: s.id }}
      plan={s}
      q={q}
      pending={pending}
      tag={tag ? t(`rules.sch.${tag}`) : undefined}
      count={usesOf(s.id, rules, modes, roles).length}
    />
  );
}
