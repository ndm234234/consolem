import { use, useState, type ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import { WarnText } from "../../../ui/WarnText";
import { Menu } from "../../../ui/Menu";
import { slotOf } from "../stepTree";
import { goRow, usePage } from "../view";
import { isStepPath, SchemeEditContext } from "./edit";
import { SlotView } from "./Slot";
import { STATE_ICON, type Box, type Exit, type Item, type Jump, type Line, type Node } from "./types";

const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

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
const Lines = ({ lines }: { lines: readonly Line[] | undefined }) =>
  lines?.map((l, i) => (
    <small key={i} className={l.bad ? "rl-bad" : undefined}>
      {l.text}
    </small>
  ));

const pathOfItem = (x: Item | undefined) => (x && "path" in x ? x.path : undefined);
const intoOf = (x: Item | undefined) => (x && "text" in x ? x.into : undefined);
/** Место после узла: перед следующим шагом или в конце списка. Между условием и событием места нет, после перехода тоже: туда ход не дойдёт. */
function slotAfter(x: Item, next: Item | undefined) {
  if ("jump" in x && !next) return null;
  if (intoOf(next) !== undefined) return null;
  const into = intoOf(x);
  if (into !== undefined) return { list: into, index: 0 };
  const path = pathOfItem(next ?? x);
  if (path === undefined) return null;
  const at = slotOf(path);
  return next ? at : { ...at, index: at.index + 1 };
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
        if ("plus" in x)
          return (
            <li key={i} className={className}>
              {edit?.adders[x.plus]}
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
    <EditNode at={x.path} className="rch-jump">
      {body}
    </EditNode>
  ) : (
    <span className="rch-jump">{body}</span>
  );
}

/** Узел, который правят на схеме: щелчок открывает его окно, остальное — в меню «⋮». Шаг ещё и переносят мышью. */
function EditNode({ at, className, children }: { at: string; className: string; children: ReactNode }) {
  const t = useT();
  const edit = use(SchemeEditContext);
  const [menu, setMenu] = useState(false);
  if (!edit) return null;
  const { moving, fresh } = edit;
  const { edit: title, more } = edit.words(at);
  const isFresh = fresh?.at === at;
  return (
    <span
      className={classes("rch-cell", moving?.path === at && "carried", more === undefined && "plain")}
      {...(more !== undefined && {
        onContextMenu: (e) => {
          e.preventDefault();
          setMenu(true);
        },
      })}
    >
      <button
        type="button"
        className={classes(className, isFresh && "acc-flash")}
        title={title}
        ref={isFresh ? fresh.take : undefined}
        {...(isStepPath(at) && { onPointerDown: (e) => edit.grab(at, e) })}
        onKeyDown={(e) => {
          if (e.key === "Delete" && more !== undefined) edit.remove(at);
        }}
        onClick={() => edit.open(at)}
      >
        {children}
      </button>
      {more !== undefined && (
        <Menu
          open={menu}
          onOpenChange={setMenu}
          align="end"
          items={() => edit.menu(at)}
          button={
            <button type="button" className="rch-more" aria-label={more} title={t("common.more")}>
              <Icon name="ellipsis-vertical" />
            </button>
          }
        />
      )}
    </span>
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
        <Lines lines={x.lines} />
      </span>
    </>
  );
  const className = classes("rch-node", x.look);
  const at = path ?? row;
  if (edit && x.fill)
    return (
      <span className={classes(className, "st-over")}>
        {body}
        {edit.fill[x.fill](x.text)}
      </span>
    );
  if (at === undefined) return <span className={className}>{body}</span>;
  if (edit)
    return (
      <EditNode at={at} className={className}>
        {body}
      </EditNode>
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
  const { row } = x;
  const isFresh = edit?.fresh?.at === row;
  const head = (
    <>
      <Icon name={x.icon} />
      <span className="rch-t">
        <Num n={x.num} />
        {x.head}
        <Tag text={x.tag} />
        {edit && <Lines lines={x.lines} />}
      </span>
    </>
  );
  return (
    <div className={classes("rch-box", x.part && `p-${x.part}`, x.look)}>
      <div className="rch-head">
        {edit && x.path !== undefined ? (
          <EditNode at={x.path} className="rch-headb">
            {head}
          </EditNode>
        ) : (
          head
        )}
        {row !== undefined && !(edit && x.path !== undefined) && (
          <button
            type="button"
            className={classes("lk lk-act", isFresh && "acc-flash")}
            ref={isFresh ? edit?.fresh?.take : undefined}
            onClick={() => (edit ? edit.open(row) : goRow(row))}
          >
            {edit ? edit.words(row).edit : t("rules.flow.open")}
          </button>
        )}
      </div>
      {x.note !== undefined && (
        <p className="rch-warn" role="note">
          <Icon name="triangle-alert" /> {x.note}
        </p>
      )}
      {!!x.set?.length && (
        <div className="rch-set">
          {x.set.map((n, i) => (
            <NodeView key={i} node={n} />
          ))}
        </div>
      )}
      {x.add && edit?.adders[x.add]}
      {edit && x.into !== undefined && <SlotView slot={{ list: x.into, index: 0 }} look="first" />}
      {x.list && <Scheme items={x.list} />}
      {x.foot?.map((f, i) => (
        <div className="rch-foot" key={i}>
          {f.list?.length || (edit && f.row !== undefined) ? (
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
  const { row, into } = e;
  const badge = classes("rch-badge", e.look);
  return (
    <li className={e.look}>
      {edit && row !== undefined ? (
        <button type="button" className={badge} title={edit.words(row).edit} onClick={() => edit.open(row)}>
          {e.label}
        </button>
      ) : (
        <span className={badge}>{e.label}</span>
      )}
      {edit && into !== undefined ? (
        <SlotView slot={{ list: into, index: 0 }} look="branch" />
      ) : (
        <Icon name="chevron-right" />
      )}
      {e.list?.length ? (
        <Scheme items={e.list} />
      ) : (
        <span className={classes("rch-go", e.bad && "rl-bad")}>{e.text}</span>
      )}
    </li>
  );
}
