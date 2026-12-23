import { use, useState, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import { WarnText } from "../../../ui/WarnText";
import { Menu } from "../../../ui/Menu";
import { goRow, usePage } from "../view";
import { SchemeEditContext } from "./edit";
import { SlotView } from "./Slot";
import { STATE_ICON, type Box, type Exit, type Item, type Jump, type Node } from "./types";

const classes = (...names: (string | undefined)[]) => names.filter(Boolean).join(" ");

const Num = ({ n }: { n: string | undefined }) =>
  n ? (
    <>
      <span className="rch-n">{n}</span>{" "}
    </>
  ) : null;
const Tag = ({ text }: { text: string | undefined }) =>
  text ? (
    <>
      {" "}
      <span className="draft-chip rch-tag">{text}</span>
    </>
  ) : null;

const parent = (path: string) => path.slice(0, path.lastIndexOf(".") + 1);
/** Место после узла: перед следующим шагом или в конце списка. Между условием и событием места нет. */
function slotAfter(x: Item, next: Item | undefined) {
  if (next && "empty" in next && next.empty) return null;
  const path = next?.path ?? (next ? undefined : x.path);
  if (path === undefined) return "empty" in x && x.empty ? { list: "", index: 0 } : null;
  const list = parent(path);
  const index = Number(path.slice(list.length));
  return { list, index: next ? index : index + 1 };
}

/** Ход правила или запуска: узлы сверху вниз, ветки вбок. Описание готовят fromRule.ts и fromFire.ts. */
export function Scheme({ items }: { items: readonly Item[] }) {
  const t = useT();
  const { open } = usePage();
  const edit = use(SchemeEditContext);
  return (
    <ol className="rch-sch">
      {items.map((x, i) => {
        const slot = edit && slotAfter(x, items[i + 1]);
        const place = slot && <SlotView slot={slot} look={!items[i + 1] && !slot.list ? "end" : "line"} />;
        const className = slot ? "ed" : undefined;
        if ("jump" in x)
          return (
            <li key={i} className={className}>
              <JumpView jump={x} />
              {place}
            </li>
          );
        const { runs } = x;
        return (
          <li key={i} className={className}>
            <div className="rch-row">
              {"head" in x ? <BoxView box={x} /> : <NodeView node={x} />}
              {runs !== undefined && (
                <button type="button" className="lk rch-link" onClick={() => open({ type: "rule", id: runs })}>
                  {t("rules.flow.openRule")}
                </button>
              )}
              {!!x.exits?.length && (
                <ul className="rch-exits">
                  {x.exits.map((e, k) => (
                    <ExitView key={k} exit={e} />
                  ))}
                </ul>
              )}
            </div>
            {place}
          </li>
        );
      })}
    </ol>
  );
}

function JumpView({ jump: x }: { jump: Jump }) {
  const edit = use(SchemeEditContext);
  const body = (
    <>
      <Icon name={x.icon} />{" "}
      <span>
        <Num n={x.num} />
        {x.jump}
        <Tag text={x.tag} />
      </span>
    </>
  );
  return edit && x.path !== undefined ? (
    <StepNode path={x.path} className="rch-jump">
      {body}
    </StepNode>
  ) : (
    <span className="rch-jump">{body}</span>
  );
}

/** Шаг, который правят на схеме: щелчок открывает его окно, мышью его переносят, остальное — в меню «⋮». */
function StepNode({ path, className, children }: { path: string; className: string; children: ReactNode }) {
  const t = useT();
  const edit = use(SchemeEditContext);
  const [menu, setMenu] = useState(false);
  if (!edit) return null;
  const { moving, fresh } = edit;
  const isFresh = fresh?.path === path;
  return (
    <span
      className={classes("rch-cell", moving?.path === path ? "carried" : undefined)}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu(true);
      }}
    >
      <button
        type="button"
        className={classes(className, isFresh ? "acc-flash" : undefined)}
        title={t("rules.flow.edit")}
        ref={isFresh ? fresh.take : undefined}
        onPointerDown={(e) => edit.grab(path, e)}
        onKeyDown={(e) => {
          if (e.key === "Delete") edit.remove(path);
        }}
        onClick={() => edit.open(path)}
      >
        {children}
      </button>
      <StepMenu path={path} open={menu} onOpenChange={setMenu} />
    </span>
  );
}
function StepMenu({ path, ...opened }: { path: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT();
  const edit = use(SchemeEditContext);
  if (!edit) return null;
  const at = parent(path);
  const n = edit.numberAt({ list: at, index: Number(path.slice(at.length)) });
  return (
    <Menu
      {...opened}
      align="end"
      items={[
        { id: "open", label: t("rules.flow.edit"), main: true, onPick: () => edit.open(path) },
        { id: "move", label: t("rules.move"), onPick: () => edit.carry(path) },
        { id: "gap", gap: true },
        { id: "remove", label: t("rules.stepDlg.remove"), onPick: () => edit.remove(path) },
      ]}
      button={
        <button type="button" className="rch-more" aria-label={t("rules.flow.more", { n })} title={t("common.more")}>
          <Icon name="ellipsis-vertical" />
        </button>
      }
    />
  );
}

function NodeView({ node: x }: { node: Node }) {
  const t = useT();
  const edit = use(SchemeEditContext);
  const { row, path } = x;
  const body = (
    <>
      {x.state ? (
        <span className={`rl-sym ${x.state.look}`} role="img" aria-label={x.state.label}>
          <Icon name={STATE_ICON[x.state.look]} />
        </span>
      ) : (
        <Icon name={x.icon} />
      )}
      <span className="rch-t">
        <Num n={x.num} />
        <WarnText text={x.text} />
        <Tag text={x.tag} />
        {x.lines?.map((l, i) => (
          <small key={i} className={l.bad ? "rl-bad" : undefined}>
            {l.text}
          </small>
        ))}
      </span>
    </>
  );
  const className = classes("rch-node", x.look);
  if (edit && path !== undefined)
    return (
      <StepNode path={path} className={className}>
        {body}
      </StepNode>
    );
  return row === undefined ? (
    <span className={className}>{body}</span>
  ) : (
    <button type="button" className={className} title={t("rules.flow.open")} onClick={() => goRow(row)}>
      {body}
    </button>
  );
}

function BoxView({ box: x }: { box: Box }) {
  const t = useT();
  const edit = use(SchemeEditContext);
  const { row, path } = x;
  const isStep = edit !== null && path !== undefined;
  const head = (
    <>
      <Icon name={x.icon} />
      <span>
        <Num n={x.num} />
        {x.head}
        <Tag text={x.tag} />
      </span>
    </>
  );
  return (
    <div className={classes("rch-box", x.look)}>
      <div className="rch-head">
        {isStep ? (
          <StepNode path={path} className="rch-headb">
            {head}
          </StepNode>
        ) : (
          head
        )}
        {!isStep && row !== undefined && (
          <button type="button" className="lk lk-act" onClick={() => goRow(row)}>
            {t("rules.flow.open")}
          </button>
        )}
      </div>
      {x.set && (
        <div className="rch-set">
          {x.set.map((n, i) => (
            <NodeView key={i} node={n} />
          ))}
        </div>
      )}
      {x.list && <Scheme items={x.list} />}
      {x.foot?.map((f, i) => (
        <div className="rch-foot" key={i}>
          {f.list?.length ? (
            <ul className="rch-exits">
              <ExitView exit={f} />
            </ul>
          ) : (
            <>
              <span className="rch-badge">{f.label}</span>
              <Icon name="chevron-right" />
              <span className="rch-go">{f.text}</span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

function ExitView({ exit: e }: { exit: Exit }) {
  const edit = use(SchemeEditContext);
  return (
    <li className={e.look}>
      <span className={classes("rch-badge", e.look)}>{e.label}</span>
      {edit && e.into !== undefined ? (
        <SlotView slot={{ list: e.into, index: 0 }} look="branch" />
      ) : (
        <Icon name="chevron-right" />
      )}
      {e.list?.length ? <Scheme items={e.list} /> : <span className="rch-go">{e.text}</span>}
    </li>
  );
}
