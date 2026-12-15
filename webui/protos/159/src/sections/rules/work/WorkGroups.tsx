import { useState, type CSSProperties, type ReactNode } from "react";
import { pageOption, type Page } from "../../../core/nav/rulesPage";
import { Chevron } from "../../../ui/Chevron";
import { ContextMenu } from "../../../ui/ContextMenu";
import { Icon } from "../../../ui/Icon";
import { Marked } from "../../../ui/Marked";
import { matches } from "../../../ui/pages";
import { useLists } from "../queries";
import { usePage } from "../view";
import { isFresh, isFreshPart, rulesWith, usedBy, useDraft, useWork } from "./data";
import type { RuleFilter } from "../model";
import { useCreate, useRowMenu } from "./create";
import { useWorkIssues, workPasses } from "./issues";
import { useNouns } from "./names";
import { Group } from "./Group";
import "./work.css";

/** Сценарии и библиотека, которые остались по запросу поиска. */
export function useWorkFound(q: string, filter: RuleFilter) {
  const { scenarios, parts, runs } = useWork();
  const issues = useWorkIssues();
  const { whole, part } = useNouns();
  const { page } = usePage();
  const [shown, setShown] = useState<boolean | null>(null);
  const self = matches(q, part.many);
  const foundParts = parts.filter((p) => self || matches(q, p.name, p.id));
  // Открытый сценарий не пропадает из списка, как и открытое правило
  const passed = scenarios.filter(
    (s) =>
      (page.type === "scenario" && page.id === s.id) ||
      workPasses(
        s,
        filter,
        runs.some((r) => r.scenario === s.id),
        !!issues.get(s.id)?.length,
      ),
  );
  const foundScenarios = passed.filter((s) => matches(q, whole.many) || matches(q, s.name, s.id));
  const open = q !== "" || (shown ?? page.type === "part");
  const library = self || foundParts.length > 0;
  const places = [
    ...foundScenarios.map(({ id }) => pageOption({ type: "scenario", id })),
    ...(open ? foundParts.map(({ id }) => pageOption({ type: "part", id })) : []),
    ...(library ? ["library"] : []),
  ];
  return {
    open,
    library,
    parts: foundParts,
    scenarios: foundScenarios,
    group: foundScenarios.length > 0 || (filter === "all" && matches(q, whole.many)),
    issues,
    all: { scenarios, parts, runs },
    places,
    onToggle: () => setShown(!open),
  };
}
type Found = ReturnType<typeof useWorkFound>;

interface RowProps {
  page: Page;
  icon: ReactNode;
  label: ReactNode;
  title: string;
  count?: number | undefined;
  level?: number;
  mark?: ReactNode;
  open?: boolean;
  onToggle?: () => void;
}
function Row({ page, icon, label, title, count, level = 0, mark, open, onToggle }: RowProps) {
  const at = usePage();
  const current = pageOption(at.page) === pageOption(page);
  const menu = useRowMenu(page, level > 0);
  return (
    <ContextMenu
      items={menu}
      area={
        <div
          className={current ? "n on" : "n"}
          style={{ "--l": level } as CSSProperties}
          role="treeitem"
          title={title}
          aria-selected={current}
          {...(onToggle && { "aria-expanded": open })}
          tabIndex={0}
          onClick={() => at.open(page)}
          onKeyDown={(e) => {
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
          <span className="ici">{icon}</span>
          <span className="nm">{label}</span>
          {mark}
          <span className="n-meta">
            <span className="n-cnt">{count === 0 ? null : count}</span>
            <span className="n-tail" />
            <span className="n-fav" />
            <span className="n-menu" />
          </span>
        </div>
      }
    />
  );
}
function PartRows({ found, q, level = 0 }: { found: Found; q: string; level?: number }) {
  const all = useDraft((d) => d);
  const { rules } = useLists();
  return found.parts.map((p) => {
    const uses = [...usedBy(p.id, found.all.scenarios), ...rulesWith(p.id, rules)];
    return (
      <Row
        key={p.id}
        page={{ type: "part", id: p.id }}
        level={level}
        icon={<Icon name="puzzle" size={18} />}
        label={<Marked text={p.name} q={q} />}
        title={`${p.name}\n${p.id}\n${uses.length ? `Используют: ${uses.map((s) => s.name).join(", ")}` : "Не используется"}`}
        count={uses.length}
        mark={isFreshPart(p.id, all) && <span className="sub wk-new">не создано</span>}
      />
    );
  });
}
/** Библиотека — строкой рядом с «Расписаниями», раскрывается. */
export function LibraryRows({ found, q }: { found: Found; q: string }) {
  const { part } = useNouns();
  if (!found.library) return null;
  return (
    <>
      <Row
        page={{ type: "library" }}
        icon={<Icon name="puzzle" size={18} />}
        label={<Marked text={part.many} q={q} />}
        title={`${part.many}: что запускают сценарии и правила`}
        count={found.all.parts.length}
        {...(found.all.parts.length > 0 && { open: found.open, onToggle: found.onToggle })}
      />
      {found.open && <PartRows found={found} q={q} level={1} />}
    </>
  );
}
/** Группа сценариев над правилами. */
export function WorkGroups({ found, q }: { found: Found; q: string }) {
  const { whole } = useNouns();
  const { page } = usePage();
  const create = useCreate().scenario;
  const all = useDraft((d) => d);
  return (
    <>
      {found.group && (
        <Group
          id="scenario"
          name={whole.many}
          icon="list-tree"
          count={found.scenarios.length}
          forced={q !== ""}
          inside={page.type === "scenario"}
          create={create}
        >
          {found.scenarios.map((s) => {
            const runs = found.all.runs.filter((r) => r.scenario === s.id);
            const now = runs.filter((r) => r.state === "now");
            const bad = found.issues.get(s.id) ?? [];
            return (
              <Row
                key={s.id}
                page={{ type: "scenario", id: s.id }}
                level={1}
                icon={
                  <span className={bad.length ? "rl-err" : undefined}>
                    <Icon name={bad.length ? "triangle-alert" : s.enabled ? "circle-play" : "circle-pause"} size={18} />
                  </span>
                }
                label={<Marked text={s.name} q={q} />}
                title={[bad.length > 0 && `⚠ ${bad.join("; ")}`, s.name, s.id, s.about].filter(Boolean).join("\n")}
                count={runs.length}
                mark={
                  isFresh(s.id, all) ? (
                    <span className="sub wk-new">не создан</span>
                  ) : (
                    now.length > 0 && <span className="wk-live">идут: {now.length}</span>
                  )
                }
              />
            );
          })}
        </Group>
      )}
    </>
  );
}
