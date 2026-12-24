import { useState } from "react";
import type { Unit } from "../../../core/api/gen/contract.schemas";
import { useDeletions } from "../../../core/deletion/deletion";
import { useT } from "../../../core/i18n/I18n";
import { pageOption, parsePage } from "../../../core/nav/rulesPage";
import { Icon } from "../../../ui/Icon";
import { Marked } from "../../../ui/Marked";
import { matches } from "../../../ui/pages";
import { Row } from "../SpecialRows";
import { usePage, useView } from "../view";
import { useObjectMenu } from "./create";
import { useTaskUnits, useTaskUses } from "./objects";

const codeOf = ({ properties: { code } }: Unit) => (typeof code === "string" ? code : "");

/** Задания, которые остались по запросу поиска. */
export function useFoundTasks(q: string) {
  const t = useT();
  const { page } = usePage();
  const { units, asked } = useTaskUnits();
  const [shown, setShown] = useState<boolean | null>(null);
  const all = units ?? [];
  const self = matches(q, t("rules.work.tasks"));
  const list = all.filter((u) => self || matches(q, u.name, codeOf(u)));
  const open = q !== "" || (shown ?? (page.type === "task" || (page.type === "newWork" && page.what === "task")));
  // Система без заданий не показывает ничего нового
  const fresh = useView((s) => s.draft?.task);
  const added = fresh !== undefined && (self || matches(q, fresh)) ? fresh : undefined;
  const row = (all.length > 0 && (self || list.length > 0)) || added !== undefined;
  return {
    /** Задания ещё читаются: будет ли строка, не известно */
    waits: units === null && !asked,
    row,
    open,
    list: open ? list : [],
    added: open ? added : undefined,
    total: all.length,
    places: row ? ["tasks", ...(open ? list.map(({ uid }) => pageOption({ type: "task", id: uid })) : [])] : [],
    onToggle: () => setShown(!open),
  };
}
/** «Задания»: строка рядом с «Расписаниями», раскрывается. */
export function TaskRows({ found, q }: { found: ReturnType<typeof useFoundTasks>; q: string }) {
  const t = useT();
  const usesOf = useTaskUses();
  const menuOf = useObjectMenu();
  const deletions = useDeletions();
  const option = useView((s) => s.draft?.option);
  if (!found.row) return null;
  return (
    <>
      <Row
        page={{ type: "tasks" }}
        icon={<Icon name="puzzle" size={18} />}
        label={<Marked text={t("rules.work.tasks")} q={q} />}
        count={found.total}
        open={found.open}
        ownPage
        onToggle={found.onToggle}
      />
      {found.list.map((u) => {
        const uses = usesOf(u.uid);
        const pending = deletions.some((d) => d.ids.includes(u.uid));
        const list = uses.map((x) => x.name).join(", ");
        return (
          <Row
            key={u.uid}
            page={{ type: "task", id: u.uid }}
            level={1}
            name={u.name}
            own={menuOf("task", u)}
            pending={pending}
            tag={pending ? t("rules.sch.deleting") : undefined}
            icon={<Icon name="puzzle" size={18} />}
            label={<Marked text={u.name} q={q} />}
            title={[u.name, codeOf(u), uses.length ? t("work.usedIn", { list }) : t("work.unused")].join("\n")}
            count={uses.length}
          />
        );
      })}
      {found.added !== undefined && (
        <Row
          page={parsePage(option)}
          level={1}
          icon={<Icon name="puzzle" size={18} />}
          label={found.added}
          title={t("rules.chip.tip")}
          tag={t("rules.sch.new")}
        />
      )}
    </>
  );
}
