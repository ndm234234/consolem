import { Chevron } from "../../../ui/Chevron";
import { Icon } from "../../../ui/Icon";
import { treeKeys } from "../../../ui/treeKeys";

/** Строка дерева окна выбора. */
export interface PickRowData {
  key: string;
  level: number;
  label: string;
  /** Что отмечается; нет — строка только раскрывается */
  tok?: string | undefined;
  count?: string;
  /** Подходящих устройств нет */
  zero?: boolean;
  /** Часть устройств области выбрана отдельно или подобластями */
  part?: { k: number; m: number } | null;
  /** Уже входит в выбранную область */
  inside?: boolean;
  /** Почему выбрать нельзя; нет или пусто — можно */
  why?: string;
  note?: string;
  /** Раскрыта ли; нет — раскрывать нечего */
  open?: boolean | undefined;
  /** Устройство-предок, которое само не подходит */
  plain?: boolean;
  title?: string;
}
/** Причина под строкой, которую нельзя выбрать. */
export const PickWhy = ({ text }: { text: string }) => (
  <span className="rl-why">
    <Icon name="triangle-alert" size={14} />
    <span>{text}</span>
  </span>
);

interface Props {
  row: PickRowData;
  on: boolean;
  insideText: string;
  /** «Выбрано k из m» */
  partText?: (part: { k: number; m: number }) => string;
  tabbable: boolean;
  onToggle: () => void;
  onFold: () => void;
}
export function PickRow({ row, on, insideText, partText, tabbable, onToggle, onFold }: Props) {
  const { tok, inside = false } = row;
  const zero = tok !== undefined && row.zero === true && !on;
  const off = tok !== undefined && !on && (inside || zero || !!row.why);
  const shown = on || inside;
  const part = !shown && tok !== undefined ? (row.part ?? null) : null;
  const run = () => {
    if (tok === undefined) onFold();
    else if (!off) onToggle();
  };
  const look = tok === undefined ? (row.plain ? "dv" : "hd") : "";
  return (
    <div
      className={["rl-ti", on && "on", off && "dis", !!row.why && !on && !inside && "rl-closed", zero && "zero", look]
        .filter(Boolean)
        .join(" ")}
      role="treeitem"
      aria-level={row.level}
      aria-checked={tok === undefined ? undefined : shown ? true : part ? "mixed" : false}
      aria-expanded={row.open}
      aria-disabled={off || undefined}
      aria-selected={on}
      tabIndex={tabbable ? 0 : -1}
      title={[row.title, part && partText?.(part)].filter(Boolean).join("\n") || undefined}
      style={{ paddingInlineStart: 8 + (row.level - 1) * 18 }}
      onClick={run}
      onKeyDown={(e) => treeKeys(e, { open: row.open, run, fold: onFold })}
    >
      {row.open === undefined ? (
        <span className="rl-tw" />
      ) : (
        <button
          type="button"
          className="rl-tw"
          tabIndex={-1}
          aria-hidden="true"
          onClick={(e) => {
            e.stopPropagation();
            onFold();
          }}
        >
          <Chevron open={row.open} />
        </button>
      )}
      {tok !== undefined && (
        <span className={shown ? "rl-cb on" : part ? "rl-cb part" : "rl-cb"} aria-hidden="true">
          {shown ? <Icon name="check" /> : part && <Icon name="minus" />}
        </span>
      )}
      <span className="rl-tn">{row.label}</span>
      <small>{[row.count, inside && insideText, row.note].filter(Boolean).join(" · ")}</small>
      {row.why && <PickWhy text={row.why} />}
    </div>
  );
}
