import type { ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Popover } from "../../ui/Popover";
import { toast } from "../../ui/toasts";
import { conditionCount } from "./conditions";
import { FILTERS, FilterValues, useFilterCount, useFilterLabel, type Filter } from "./fields";
import { Period } from "./Period";
import { usePage } from "./queries";
import { journal, keepSearch, refine, useJournal } from "./state";
import { useCsv } from "./useCsv";
import { useNames } from "./words";

/** «События | Операции». */
export function Views() {
  const t = useT();
  const { can } = useSystem();
  const ops = useJournal((s) => s.view === "ops");
  if (!can("listOperations") || !can("listJournal")) return null;
  return (
    <span className="rl-seg" role="group" aria-label={t("rail.journal")}>
      <button type="button" className={ops ? "" : "on"} aria-pressed={!ops} onClick={() => refine((c) => c)}>
        {t("log.events")}
      </button>
      <button
        type="button"
        className={ops ? "on" : ""}
        aria-pressed={ops}
        onClick={() => journal.setState({ view: "ops" })}
      >
        {t("log.ops")}
      </button>
    </span>
  );
}

/** Одна строка над списком: что показать, период, фильтр, действия со списком. */
export function Toolbar({ children, line = false }: { children?: ReactNode; line?: boolean }) {
  const { feature } = useSystem();
  return (
    <div className={line ? "jr-bar jr-line" : "jr-bar"}>
      <Views />
      <Period />
      {children}
      <span className="jr-end">
        {feature("journalSearch") && <Save />}
        <Export />
      </span>
    </div>
  );
}

function Save() {
  const t = useT();
  const names = useNames();
  const conditions = useJournal((s) => s.conditions);
  if (!conditionCount(conditions)) return null;
  return (
    <Button
      small
      title={t("log.save")}
      aria-label={t("log.save")}
      onClick={() => {
        const name = names.search(conditions) || t("log.category.all");
        const kept = keepSearch("saved", { name, conditions: { ...conditions, span: null } });
        toast(kept ? t("log.savedDone", { x: name }) : t("log.saveFailed"));
      }}
    >
      <Icon name="star" />
    </Button>
  );
}

function Export() {
  const t = useT();
  const page = usePage().data;
  const csv = useCsv();
  return (
    <Button
      small
      title={t("log.csv")}
      busy={csv.isPending}
      onClick={() => {
        if (!page?.items.length) {
          toast(t("log.csvEmpty"));
          return;
        }
        toast(t("log.csvStart"));
        csv.mutate();
      }}
    >
      <Icon name="download" /> <span>{t("log.csv")}</span>
    </Button>
  );
}

/** Вид 1: по кнопке на каждый фильтр. */
export function FilterButtons() {
  return FILTERS.map((f) => <FilterButton key={f} filter={f} />);
}
function FilterButton({ filter }: { filter: Filter }) {
  const { text, on } = useFilterLabel()(filter);
  return (
    <Popover
      className="jr-pop"
      gap={4}
      still
      button={
        <button type="button" className={on ? "jr-f on" : "jr-f"} title={text}>
          <span>{text}</span>
          <Icon name="chevron-down" />
        </button>
      }
    >
      <FilterValues filter={filter} bare />
    </Popover>
  );
}

/** Вид 2: свернуть и показать столбец фильтра. */
export function FilterToggle() {
  const t = useT();
  const open = useJournal((s) => s.filtersOpen);
  const n = useFilterCount();
  return (
    <button
      type="button"
      className={n ? "jr-f on" : "jr-f"}
      aria-expanded={open}
      title={t(open ? "log.f.hide" : "log.f.show")}
      onClick={() => journal.setState({ filtersOpen: !open })}
    >
      <Icon name="funnel" />
      <span>{n ? t("log.f.count", { n }) : t("log.f.title")}</span>
    </button>
  );
}

/** Вид 3: все фильтры — в одной широкой панели у кнопки. */
export function FilterPanel() {
  const t = useT();
  const n = useFilterCount();
  return (
    <Popover
      className="jr-pop jr-wide"
      gap={4}
      still
      button={
        <button type="button" className={n ? "jr-f on" : "jr-f"}>
          <Icon name="funnel" />
          <span>{n ? t("log.f.count", { n }) : t("log.f.title")}</span>
        </button>
      }
    >
      {FILTERS.map((f) => (
        <FilterValues key={f} filter={f} />
      ))}
    </Popover>
  );
}
