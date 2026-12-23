import { memo, useEffect, useState, type CSSProperties, type MouseEvent } from "react";
import { usePending } from "../core/deletion/deletion";
import { drafts, markOf, useDrafts } from "../core/draft/drafts";
import { useFavorites } from "../core/favorites";
import { useT } from "../core/i18n/I18n";
import { isOf } from "../core/kinds/abilities";
import { archiveIcon } from "../core/kinds/archiveIcon";
import { isPlugin } from "../core/kinds/plugin";
import { useSystem } from "../core/kinds/SystemProvider";
import { busyOf, useQueue } from "../core/ops/queue";
import { Chevron } from "../ui/Chevron";
import { Icon, type IconName } from "../ui/Icon";
import { kindIcon } from "../ui/kindIcon";
import { Marked } from "../ui/Marked";
import { StatusTip } from "../ui/StatusTip";
import { useRowLook } from "./drag/dragStore";
import { useTreeFilter } from "./filter";
import { RenameField } from "./RenameField";
import { useCut } from "./cutPaste";
import { isRuleOff, nodeStatus, nodeTitle, shortOf, type Fault } from "./nodeStatus";
import type { Mark } from "./marks";
import type { MoreRow, NodeRow, Row } from "./rows";
import { useKnown } from "./useKnown";

export type Part = "toggle" | "check" | "row" | "menu" | "star";
interface Props {
  row: Row;
  id: string;
  current: boolean;
  mark: Mark;
  onPart: (row: NodeRow, part: Part, e: MouseEvent) => void;
  onMore: (row: MoreRow) => void;
  /** Ветка выше открытого объекта: читать её дальше — увозить его из окна */
  held: boolean;
  /** Имя — жирным */
  strong: boolean;
  /** Что правят в строке */
  renaming: "name" | "short" | null;
  onRename?: ((name: string | null) => void) | undefined;
}

// Строка — тот же объект, пока её ветка не перечитана: прокрутка не перерисовывает стоящие строки
export const TreeRow = memo(function TreeRow({
  row,
  id,
  current,
  mark,
  onPart,
  onMore,
  held,
  strong,
  renaming,
  onRename,
}: Props) {
  const t = useT();
  if (row.type === "node")
    return (
      <Node
        row={row}
        id={id}
        current={current}
        mark={mark}
        onPart={onPart}
        strong={strong}
        renaming={renaming}
        onRename={onRename}
      />
    );
  if (row.type === "more") return <More row={row} held={held} onMore={onMore} />;
  if (row.type === "caption")
    return (
      <div className="as-cap" style={indent(row.level)}>
        {row.text}
      </div>
    );
  if (row.type === "note")
    return (
      <div className="n n-more" style={indent(row.level)}>
        <span className="tw" />
        <span className="nm sub">{t("tree.domainOffline")}</span>
      </div>
    );
  return (
    <div className="n n-skel" style={indent(row.level)}>
      <span className="tw" />
      <span className="sk sk-ic" />
      <span className="sk" style={{ width: "40%" }} />
    </div>
  );
});

const STRONG = { font: "var(--one-type-label-strong)" };
const indent = (level: number) => ({ "--l": level }) as CSSProperties;

function Node({
  row,
  id,
  current,
  mark,
  onPart,
  strong,
  renaming,
  onRename,
}: Omit<Props, "row" | "onMore" | "held"> & { row: NodeRow }) {
  const { node, level, expandable, open, hollow, pale, count, label, path } = row;
  const system = useSystem();
  const isDetector = isOf(system, node.kind, "vms.detector/1");
  const t = useT();
  const q = useTreeFilter((s) => s.q);
  const [under, setUnder] = useState(false);
  const starred = useFavorites().some((f) => f.id === node.id);
  const draftOf = (field: string) => (s: ReturnType<typeof drafts.getState>) => {
    const edit = s.drafts[node.id]?.edits.find((e) => e.path.at(-1) === field && e.path.length < 3);
    return typeof edit?.value === "string" ? edit.value : undefined;
  };
  const draftName = useDrafts(draftOf("name"));
  const draftShort = useDrafts(draftOf("short"));
  // Номер в строке — у прочитанных объектов: у остальных на большой системе его не знает и дерево
  const full = useKnown(node.id);
  const number = draftShort ?? (full ? shortOf(node, full) : "");
  const short = draftShort ?? shortOf(node);
  const ruleOff = isOf(system, node.kind, "vms.camera/1") && isRuleOff(full);
  // Шаги плана карточки (новый том, удаление, команда) — тоже неприменённые правки
  const edited = useDrafts((s) => markOf(s, node.id));
  const pending = usePending(node.id);
  const busy = useQueue((s) => busyOf(s.job).has(node.id));
  const cut = useCut().includes(node.id);
  const look = useRowLook(row.key);
  const status = nodeStatus(node);
  const pluginMark = status.mark !== null && isPlugin(system, node.kind);
  // Выключатель виден сразу, до применения
  const off = useDrafts((s) => {
    const edit = s.drafts[node.id]?.edits.find((e) => e.path.join(".") === "properties.enabled");
    return edit ? edit.value === false : status.off;
  });
  const named = { ...node, ...(draftName !== undefined && { name: draftName }) };
  const place = node.group === true || status.lost !== null || !node.unit?.brief;
  const inPlan = draftName !== undefined || draftShort !== undefined;
  const cls = [
    "n",
    path === undefined ? place && "srv" : "n-2l",
    (node.kind === "folder" || node.kind === "nofolder") && "fld",
    node.kind === "unlinked" && "as-norec-top",
    current && "on",
    mark === "on" && "mark",
    busy && "busy",
    onRename && "renaming",
    (hollow || pale) && "n-slice-empty",
    pending && "pending",
    off && "off",
    look,
  ];
  return (
    <div
      id={id}
      className={cls.filter(Boolean).join(" ")}
      style={indent(level)}
      role="treeitem"
      title={label?.tip}
      data-cut={cut ? "" : undefined}
      aria-level={level + 1}
      aria-selected={current}
      {...(expandable && { "aria-expanded": open })}
      onClick={(e) => {
        onPart(row, "row", e);
      }}
      onMouseEnter={() => setUnder(true)}
      onMouseLeave={() => setUnder(false)}
    >
      <span
        className="tw"
        onClick={(e) => {
          if (!expandable) return;
          e.stopPropagation();
          onPart(row, "toggle", e);
        }}
      >
        {expandable && <Chevron open={open} />}
      </span>
      {node.kind === "svcs" ? null : hollow ? (
        // Как в старой: внутри нечего отмечать — место галочки пустое
        <span className="n-chk n-chk-ph" aria-hidden="true" />
      ) : (
        <Check row={row} mark={mark} onPart={onPart} />
      )}
      {node.kind !== "detkind" && <KindMark row={row} lost={status.lost} ruleOff={ruleOff} />}
      <span
        className="nm"
        style={strong ? STRONG : undefined}
        title={label || onRename ? undefined : rowTip(row, t, pluginMark)}
      >
        {onRename ? (
          <RenameField
            name={renaming === "short" ? short : named.name}
            mayBeEmpty={renaming === "short"}
            onDone={onRename}
          />
        ) : (
          <Name text={label?.name ?? nodeTitle(named, number)} server={inPlan ? nodeTitle(node) : null} q={q} />
        )}
        {label?.also !== undefined && (
          <span className="dl-nm-cam">
            {" · "}
            <Marked text={label.also} q={q} />
          </span>
        )}
        {path !== undefined && <small className="sub n-path">{path}</small>}
      </span>
      {pending ? (
        <span className="pending-chip">
          {t(pending.paused ? "delete.rowPaused" : "delete.row", { n: Math.ceil(pending.leftMs / 1000) })}
        </span>
      ) : (
        <>
          {busy && <span className="busy-chip">{t("tree.busy")}</span>}
          {edited === "accepted" && (
            <span className="busy-chip" title={t("note.accepted")}>
              {t("queue.result.kept")}
            </span>
          )}
          {edited === "draft" && (
            <span className="draft-chip" title={t(current ? "tree.draft.here" : "tree.draft.other")}>
              {t("card.draft")}
            </span>
          )}
        </>
      )}
      {isDetector && count ? (
        <span className="dw-tsub" title={t("tree.subs", { n: count })}>
          <Icon name="list-tree" size={12} />
          {count}
        </span>
      ) : null}
      <span className="n-meta">
        {ruleOff ? (
          <span className="n-tail" />
        ) : pluginMark ? (
          <PluginMark license={status.mark === "license"} />
        ) : status.mark && status.mark !== "license" ? (
          <FaultMark fault={status.mark} />
        ) : (
          <span className="n-tail">{status.mark && <License />}</span>
        )}
        <RowButtons row={row} under={under} starred={starred} onPart={onPart} />
      </span>
    </div>
  );
}

/** Имя; непримененное — курсивом. */
function Name({ text, server, q }: { text: string; server: string | null; q: string }) {
  const t = useT();
  if (server === null) return <Marked text={text} q={q} />;
  return (
    <i className="nm-draft" title={t("tree.nameInPlan", { name: server })}>
      <Marked text={text} q={q} />
    </i>
  );
}

/** Звезда и «⋮» — у строки под мышью; звезда избранного видна всегда. */
function RowButtons({
  row,
  under,
  starred,
  onPart,
}: Pick<Props, "onPart"> & { row: NodeRow; under: boolean; starred: boolean }) {
  const t = useT();
  const own = row.node.group !== true;
  return (
    <>
      {own && (under || starred) ? (
        <button
          type="button"
          className={starred ? "n-fav on" : "n-fav"}
          tabIndex={-1}
          aria-pressed={starred}
          aria-label={t(starred ? "tree.menu.unstar" : "tree.menu.star")}
          title={t(starred ? "tree.menu.unstar" : "tree.menu.star")}
          onClick={(e) => {
            e.stopPropagation();
            onPart(row, "star", e);
          }}
        >
          <Icon name="star" filled={starred} />
        </button>
      ) : (
        <span className="n-fav" aria-hidden="true" />
      )}
      {own && under ? (
        <button
          type="button"
          className="n-menu ta-in"
          tabIndex={-1}
          aria-haspopup="menu"
          aria-label={t("tree.actions")}
          title={t("tree.actions")}
          onClick={(e) => {
            e.stopPropagation();
            onPart(row, "menu", e);
          }}
        >
          <Icon name="ellipsis-vertical" size={16} />
        </button>
      ) : (
        <span className="n-menu" aria-hidden="true" />
      )}
    </>
  );
}

/** Подсказка имени: чего в строке не видно. */
function rowTip({ node, count }: NodeRow, t: ReturnType<typeof useT>, plugin: boolean): string {
  const ip = node.unit?.brief?.["ip"];
  const { mark } = nodeStatus(node);
  return [
    nodeTitle(node),
    typeof ip === "string" && ip ? `IP ${ip}` : "",
    mark
      ? plugin
        ? t(mark === "license" ? "tree.plugin.license" : "tree.plugin.failed")
        : t(mark === "license" ? "tree.license" : `tree.tip.${mark}`)
      : "",
    count ? t("tree.tip.inside", { n: count }) : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function Check({ row, mark, onPart }: Pick<Props, "mark" | "onPart"> & { row: NodeRow }) {
  const t = useT();
  return (
    <span
      className={mark === "off" ? "n-chk" : `n-chk ${mark}`}
      role="checkbox"
      aria-checked={mark === "part" ? "mixed" : mark === "on"}
      aria-label={t("tree.check", { name: row.node.name })}
      onClick={(e) => {
        e.stopPropagation();
        onPart(row, "check", e);
      }}
    />
  );
}

interface KindMarkProps {
  row: NodeRow;
  lost: "domain" | "server" | null;
  ruleOff: boolean;
}
function KindMark({ row: { node, open, label }, lost, ruleOff }: KindMarkProps) {
  const t = useT();
  const system = useSystem();
  const { kinds } = system;
  const code =
    label?.icon ??
    archiveIcon(system, node.kind) ??
    GROUP_ICON[node.kind] ??
    node.icon ??
    kinds.get(node.kind)?.icon ??
    node.kind;
  const icon = kindIcon(code);
  const name = icon === "folder" && open ? "folder-open" : icon;
  const image = name ? <Icon name={name} /> : "•";
  if (!lost && !ruleOff) return <span className={`ici ici-${cssName(code)}`}>{image}</span>;
  const title = t(lost === "domain" ? "tree.lost.domain" : lost ? "tree.lost.server" : "tree.ruleOff");
  const mark = (
    <span
      className={`ici ici-${cssName(code)} ici-stmark ${lost ? "ici-nosig" : "ici-ruletmp"}`}
      role="img"
      aria-label={title}
    >
      {image}
      <span className="ici-overlay" aria-hidden="true">
        <svg className="ici-overlay-svg" viewBox="0 0 10 10">
          <circle cx="5" cy="5" r="4.65" fill={lost ? "var(--one-danger)" : "var(--one-fg-subtle)"} />
          <path
            d={lost ? "M3.4 3.4 6.6 6.6M6.6 3.4 3.4 6.6" : "M5 5V2.25"}
            stroke="var(--one-accent-on)"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          {!lost && <path d="M5 5h2.55" stroke="var(--one-accent-on)" strokeWidth="1.15" strokeLinecap="round" />}
        </svg>
      </span>
    </span>
  );
  if (lost) return <StatusTip mark={mark} title={title} what={t(`tree.why.${lost}`)} />;
  return <StatusTip mark={mark} title={title} what={t("tree.why.rule")} fix={t("tree.fix.rule")} />;
}
// Класс значка группы — как у её содержимого
const GROUP_ICON: Readonly<Record<string, string>> = { asbare: "unalloc", unlinked: "camera", detall: "det" };
const cssName = (code: string) => code.replace(/[^\w-]/g, "_");

const FAULT_ICON: Record<Fault, IconName> = { auth: "lock", conn: "unplug", drv: "cpu" };
function FaultMark({ fault }: { fault: Fault }) {
  const t = useT();
  return (
    <StatusTip
      mark={
        <span className={`n-tail n-err e-${fault}`} role="img" aria-label={t(`tree.fault.${fault}`)}>
          <Icon name={FAULT_ICON[fault]} size={12} />
        </span>
      }
      icon={
        <span className={`n-err e-${fault}`}>
          <Icon name={FAULT_ICON[fault]} size={12} />
        </span>
      }
      title={t(`tree.fault.${fault}`)}
      what={t(`tree.why.${fault}`)}
      fix={t(`note.fix.${fault}`)}
    />
  );
}
/** Плагин включён и не работает: у него нет ни сигнала, ни драйвера. */
function PluginMark({ license }: { license: boolean }) {
  const t = useT();
  const key = license ? "tree.plugin.license" : "tree.plugin.failed";
  const icon = (
    <span className="n-err e-drv">
      <Icon name="cpu" size={12} />
    </span>
  );
  const mark = license ? (
    <span className="n-tail">
      <i className="d warn" role="img" aria-label={t(key)} />
    </span>
  ) : (
    <span className="n-tail n-err e-drv" role="img" aria-label={t(key)}>
      <Icon name="cpu" size={12} />
    </span>
  );
  return (
    <StatusTip
      mark={mark}
      icon={license ? undefined : icon}
      title={t(key)}
      what={t(`${key}.why`)}
      fix={t(`${key}.fix`)}
    />
  );
}
function License() {
  const t = useT();
  return (
    <StatusTip
      mark={<i className="d warn" role="img" aria-label={t("tree.license")} />}
      title={t("tree.license")}
      what={t("tree.why.license")}
      fix={t("tree.fix.license")}
    />
  );
}

function More({ row, held, onMore }: Pick<Props, "held" | "onMore"> & { row: MoreRow }) {
  const t = useT();
  const { state } = row;
  // Строка показалась на экране — читаем дальше сами
  useEffect(() => {
    if (state === "ready" && !held) onMore(row);
  }, [state, held, row, onMore]);
  if (state === "ready" || state === "busy")
    return (
      <div className="n n-skel" style={indent(row.level)}>
        <span className="tw" />
        <span className="sk sk-ic" />
        <span className="sk" style={{ width: "40%" }} />
      </div>
    );
  return (
    <div
      className="n n-more n-more-go"
      style={indent(row.level)}
      role="button"
      tabIndex={0}
      onClick={() => onMore(row)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onMore(row);
      }}
    >
      <span className="tw" />
      <span className="nm sub">{t(state === "asks" ? "contents.readMore" : "tree.unread")}</span>
    </div>
  );
}
