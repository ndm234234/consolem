import { useEffect, useId, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { useT } from "../../core/i18n/I18n";
import { nav, useNav } from "../../core/nav/nav";
import { Switch } from "../../form/Field";
import { Button } from "../../ui/Button";
import { Confirm } from "../../ui/Confirm";
import { Icon, type IconName } from "../../ui/Icon";
import { pageOption } from "../../core/nav/rulesPage";
import { usePage } from "./view";
import "./runWhy.css";

interface HeadProps {
  title: ReactNode;
  /** Раздел между «Автоматизацией» и страницей */
  under?: string;
  actions?: ReactNode;
  sub?: ReactNode;
  /** Текст под кнопками: место под него есть и тогда, когда он пуст */
  note?: { id: string; text: string } | undefined;
  children?: ReactNode;
}
export function PageHead({ title, under, actions, sub, note, children }: HeadProps) {
  const t = useT();
  return (
    <div className="hd">
      <div className="cr">
        {t("rules.title")}
        {under !== undefined && (
          <>
            <span className="cr-sep">/</span>
            {under}
          </>
        )}
      </div>
      <div className="hd-act">
        <h1 className="hd-ti">{title}</h1>
        {actions}
      </div>
      {note ? (
        <div className="hd-sub">
          <p className="sub">{sub}</p>
          <p className="sub hd-note" id={note.id}>
            {note.text}
          </p>
        </div>
      ) : (
        sub !== undefined && <p className="sub">{sub}</p>
      )}
      {children}
    </div>
  );
}

interface TabsProps<T extends string> {
  tabs: readonly { id: T; label: ReactNode }[];
  value: T;
  onChange: (tab: T) => void;
}
/** Вкладки карточки; стрелки переходят на соседнюю. */
export function PageTabs<T extends string>({ tabs, value, onChange }: TabsProps<T>) {
  return (
    <div
      className="tabs"
      role="tablist"
      onKeyDown={(e) => {
        const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!by || !(e.target instanceof HTMLElement)) return;
        e.preventDefault();
        const all = [...e.currentTarget.children];
        const next = all.at((all.findIndex((x) => x === e.target) + by) % all.length);
        if (!(next instanceof HTMLElement)) return;
        next.focus();
        next.click();
      }}
    >
      {tabs.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={id === value}
          className={id === value ? "tab on" : "tab"}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

interface CardProps {
  title: string;
  /** Ошибка сервера об этой части */
  error?: string | undefined;
  actions?: ReactNode;
  children: ReactNode;
}
export function Card({ title, error, actions, children }: CardProps) {
  return (
    <section className="card" aria-label={title}>
      <div className="ch">
        {title}
        {actions}
      </div>
      <div className="cb">
        {error !== undefined && (
          <div className="nt err" role="alert">
            {error}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

interface SegmentProps<T extends string> {
  label: string;
  className?: string;
  options: readonly { id: T; label: ReactNode; title?: string }[];
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
}
const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
/** Переключатель: одно из нескольких; стрелки меняют выбор. */
export function Segment<T extends string>(props: SegmentProps<T>) {
  const { label, className, options, value, disabled = false, onChange } = props;
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = STEPS[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const at = options.findIndex((o) => o.id === value);
    const next = (at + step + options.length) % options.length;
    const button = e.currentTarget.children[next];
    if (options[next]) onChange(options[next].id);
    if (button instanceof HTMLElement) button.focus();
  };
  return (
    <div
      className={["rl-seg", className].filter(Boolean).join(" ")}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKey}
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          tabIndex={o.id === value ? 0 : -1}
          className={o.id === value ? "on" : undefined}
          title={o.title}
          disabled={disabled}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

type Logic = "any" | "all";
/** Связка «любое» или «все» — одна на весь блок. */
export function LogicChips(props: {
  label: string;
  value: Logic;
  names: Record<Logic, string>;
  onChange: (value: Logic) => void;
}) {
  return (
    <span className="rl-chips rl-logic" role="group" aria-label={props.label}>
      {(["any", "all"] as const).map((x) => (
        <button
          key={x}
          type="button"
          aria-pressed={x === props.value}
          className={x === props.value ? "stchip on" : "stchip"}
          onClick={() => x !== props.value && props.onChange(x)}
        >
          <span className="stchip-lab">{props.names[x]}</span>
        </button>
      ))}
    </span>
  );
}

/** Чипы-фильтр со счётчиком. */
export function FilterChips<T extends string>(props: {
  label: string;
  options: readonly { id: T; label: string; n: number }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="rl-chips" role="toolbar" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          key={o.id}
          type="button"
          className={o.id === props.value ? "stchip on" : "stchip"}
          aria-pressed={o.id === props.value}
          onClick={() => props.onChange(o.id)}
        >
          <span className="stchip-lab">{o.label}</span>
          <span className="stchip-cnt">{o.n}</span>
        </button>
      ))}
    </div>
  );
}

interface SwitchLineProps {
  label: string;
  hint: string;
  title?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}
export function SwitchLine({ label, hint, title, on, onChange }: SwitchLineProps) {
  const id = useId();
  return (
    <div className="ln ln-sw">
      <div>
        <span id={id}>{label}</span>
        <br />
        <span className="sub">{hint}</span>
      </div>
      <Switch on={on} labelId={id} {...(title !== undefined && { title })} onChange={() => onChange(!on)} />
    </div>
  );
}

interface IconButtonProps {
  icon: IconName;
  label: string;
  /** Подсказка, если она короче подписи */
  tip?: string;
  disabled?: boolean;
  ref?: Ref<HTMLButtonElement> | undefined;
  onClick: () => void;
}
export function IconButton({ icon, label, tip = label, disabled, ref, onClick }: IconButtonProps) {
  return (
    <Button
      small
      className="btn-icon"
      aria-label={label}
      title={tip}
      disabled={disabled}
      ref={ref ?? null}
      onClick={onClick}
    >
      <Icon name={icon} />
    </Button>
  );
}

interface NumberProps {
  label: string;
  value: number;
  min: number;
  max: number;
  /** Принять и вне предела: об ошибке скажет правило */
  free?: boolean;
  /** Вне предела — ближайшее допустимое */
  clamp?: boolean;
  onChange: (value: number) => void;
}
/** Число. Пока в поле не число или вне предела, значение прежнее: поле красное. */
export function NumberInput({ label, value, min, max, free = false, clamp = false, onChange }: NumberProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const leave = () => {
    if (typed === null) return;
    setTyped(null);
    const n = parseInt(typed, 10) || 0;
    if (clamp) onChange(Math.min(max, Math.max(min, n)));
    else if (free) onChange(n);
  };
  return (
    <input
      type="number"
      aria-label={label}
      aria-invalid={typed !== null || undefined}
      className={typed !== null ? "bad" : undefined}
      min={min}
      max={max}
      value={typed ?? value}
      onBlur={leave}
      onChange={(e) => {
        const n = Number(e.target.value);
        const fine = e.target.value !== "" && Number.isInteger(n) && (free || (n >= min && n <= max));
        setTyped(fine ? null : e.target.value);
        if (fine) onChange(n);
      }}
    />
  );
}

interface LeaveProps {
  dirty: boolean;
  title?: string;
  /** Что пропадёт */
  children?: ReactNode;
}
/** Правка не сохранена: уход со страницы — с вопросом. */
export function LeaveGuard({ dirty, title, children }: LeaveProps) {
  const t = useT();
  const { page } = usePage();
  const option = pageOption(page);
  const held = useNav((s) => s.held);
  useEffect(() => {
    if (!dirty) return;
    nav.setState({ guard: (to) => to.app !== "rules" || to.option !== option });
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    return () => {
      nav.setState({ guard: null, held: null });
      window.removeEventListener("beforeunload", ask);
    };
  }, [dirty, option]);
  if (!held) return null;
  const stay = () => nav.setState({ held: null });
  return (
    <Confirm
      title={title ?? t("rules.leave.title")}
      action={t("rules.leave.go")}
      cancel={t("rules.leave.stay")}
      onConfirm={held}
      onClose={stay}
    >
      {children ?? <p>{t("rules.leave.text")}</p>}
    </Confirm>
  );
}
