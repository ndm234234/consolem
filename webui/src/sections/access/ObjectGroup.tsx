import type { ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { Icon, type IconName } from "../../ui/Icon";
import { useAccess } from "./AccessProvider";
import { Ici } from "./Ici";
import { levelsOf, type Target } from "./levels";
import type { TreeGroup } from "./objectTree";
import { useWords } from "./useWords";

const ICONS: Partial<Record<TreeGroup["kind"], IconName>> = { server: "server", plug: "puzzle", macro: "zap" };
const PORTION = 50;

export interface GroupProps {
  locked: boolean;
  picked: ReadonlySet<string>;
  isOpen: (group: TreeGroup) => boolean;
  /** Сколько строк группы показать */
  limit: (group: TreeGroup) => number;
  onToggle: (group: TreeGroup) => void;
  onMore: (group: TreeGroup, limit: number) => void;
  onPick: (ids: readonly string[], on: boolean) => void;
  row: (row: TreeGroup["rows"][number]) => ReactNode;
}
/** Ветка дерева прав: сервер, объекты без сервера, плагины или правила. Строки — порциями. */
export function ObjectGroup({ group, depth = 0, ...rest }: GroupProps & { group: TreeGroup; depth?: number }) {
  const t = useT();
  const words = useWords();
  const { world } = useAccess();
  const { locked, picked, isOpen, limit, onToggle, onMore, onPick, row } = rest;
  const { kind, server, start, found, rows, kids } = group;
  const name =
    kind === "server"
      ? (server?.name ?? "")
      : kind === "start"
        ? start
          ? t(`rules.start.${start}`)
          : t("access.obj.otherStart")
        : t(`access.obj.group.${kind}`);
  const open = isOpen(group);
  const span = locked ? 2 : 3;
  const icon = ICONS[kind];
  const max = limit(group);
  return (
    <>
      <tr className="eff-node click" onClick={() => onToggle(group)}>
        {!locked && <GroupCheck name={name} found={found} picked={picked} onPick={onPick} />}
        <td colSpan={2} style={{ paddingInlineStart: depth * 18 + 8 }}>
          <button
            type="button"
            className={open ? "eff-chev open" : "eff-chev"}
            aria-expanded={open}
            aria-label={name}
            onClick={(e) => {
              e.stopPropagation();
              onToggle(group);
            }}
          >
            <Icon name="chevron-right" />
          </button>
          {icon && <Ici name={icon} />} <span className="eff-node-n">{name}</span>{" "}
          <span className="acc-tabcnt">{found.length}</span>
          {server?.offline && (
            <span className="obj-off" tabIndex={0} data-tip={t("access.obj.offlineHint")}>
              {t("access.obj.offline")}
            </span>
          )}
        </td>
      </tr>
      {open && kind === "macro" && (
        <tr>
          <td colSpan={span} className="sub obj-note">
            {t("access.obj.macroNote", {
              level: words.level("macro", levelsOf(world.rules, "macro").at(-1) ?? null),
              feature: words.label("feature", "PROGRAMMING_SETUP"),
            })}
          </td>
        </tr>
      )}
      {open && kids.map((g) => <ObjectGroup key={g.id} group={g} depth={depth + 1} {...rest} />)}
      {open && rows.slice(0, max).map(row)}
      {open && rows.length > max && (
        <tr>
          <td colSpan={span} className="obj-note">
            <Button small onClick={() => onMore(group, max + PORTION)}>
              {t("access.obj.more", { n: Math.min(PORTION, rows.length - max) })}
            </Button>{" "}
            <span className="sub">{t("access.nOf", { n: max, total: rows.length })}</span>
          </td>
        </tr>
      )}
    </>
  );
}
export { PORTION };

interface CheckProps {
  name: string;
  found: readonly Target[];
  picked: ReadonlySet<string>;
  onPick: (ids: readonly string[], on: boolean) => void;
}
function GroupCheck({ name, found, picked, onPick }: CheckProps) {
  const t = useT();
  const n = found.filter((x) => picked.has(x.id)).length;
  return (
    <td className="acc-ck" onClick={(e) => e.stopPropagation()}>
      <input
        type="checkbox"
        aria-label={t("access.obj.pickAll", { name })}
        title={t("access.obj.pickAll", { name })}
        checked={n > 0 && n === found.length}
        ref={(el) => {
          if (el) el.indeterminate = n > 0 && n < found.length;
        }}
        onChange={(e) =>
          onPick(
            found.map((x) => x.id),
            e.target.checked,
          )
        }
      />
    </td>
  );
}
