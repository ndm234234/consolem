import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Popover, PopoverClose } from "../../ui/Popover";
import { toast } from "../../ui/toasts";
import { Chips } from "./Chips";
import { conditionCount } from "./conditions";
import { ExportDialog } from "./ExportDialog";
import { FilterValues, useFilterLabel, useFilters, type Filter } from "./fields";
import { Period } from "./Period";
import { usePage } from "./queries";
import { journal, keepSearch, refine, useJournal } from "./state";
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
export function Toolbar() {
  const { feature } = useSystem();
  const filters = useFilters();
  return (
    <div className="jr-bar jr-line">
      <Views />
      <Period />
      {!feature("journalSearch") && <Category />}
      {filters.map((f) => (
        <FilterButton key={f} filter={f} />
      ))}
      <Chips />
      <span className="jr-end">
        {feature("journalSearch") && <Save />}
        <Export />
      </span>
    </div>
  );
}

const CATEGORIES = [null, "audit", "alarm", "info"] as const;
/** Система без поиска по журналу: вместо фильтров — одна категория. */
function Category() {
  const t = useT();
  const { feature } = useSystem();
  const category = useJournal((s) => s.category);
  const now = t(`log.category.${category ?? "all"}`);
  return (
    <Popover
      className="jr-pop jr-period"
      gap={4}
      button={
        <button
          type="button"
          className={category ? "jr-f on" : "jr-f"}
          aria-label={t("log.f.one", { title: t("log.category"), x: now })}
        >
          <span>{now}</span>
          <Icon name="chevron-down" />
        </button>
      }
    >
      {CATEGORIES.filter((id) => id !== "audit" || feature("journalAudit")).map((id) => (
        <PopoverClose
          key={id ?? "all"}
          button={
            <button
              type="button"
              className={id === category ? "jr-it on" : "jr-it"}
              aria-pressed={id === category}
              onClick={() => refine((c) => c, { category: id })}
            >
              {t(`log.category.${id ?? "all"}`)}
            </button>
          }
        />
      ))}
    </Popover>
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
        const kept = keepSearch("saved", { name, conditions });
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
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        small
        title={t("log.x.title")}
        disabled={!page}
        onClick={() => {
          if (page?.items.length) setOpen(true);
          else toast(t("log.csvEmpty"));
        }}
      >
        <Icon name="download" /> <span>{t("log.x.open")}</span>
      </Button>
      {open && <ExportDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/** По кнопке на каждый фильтр. */
function FilterButton({ filter }: { filter: Filter }) {
  const { text, on, short } = useFilterLabel()(filter);
  return (
    <Popover
      className="jr-pop"
      gap={4}
      still
      button={
        <button type="button" className={on ? "jr-f on" : "jr-f"} title={text} aria-label={text}>
          <span>{short ?? text}</span>
          <Icon name="chevron-down" />
        </button>
      }
    >
      <FilterValues filter={filter} />
    </Popover>
  );
}
