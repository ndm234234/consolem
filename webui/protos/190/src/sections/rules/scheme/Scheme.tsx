import { useT } from "../../../core/i18n/I18n";
import { Icon } from "../../../ui/Icon";
import { WarnText } from "../../../ui/WarnText";
import { goRow, usePage } from "../view";
import { STATE_ICON, type Box, type Exit, type Item, type Node } from "./types";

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

/** Ход правила или запуска: узлы сверху вниз, ветки вбок. Описание готовят fromRule.ts и fromFire.ts. */
export function Scheme({ items }: { items: readonly Item[] }) {
  const t = useT();
  const { open } = usePage();
  return (
    <ol className="rch-sch">
      {items.map((x, i) => {
        if ("jump" in x)
          return (
            <li key={i}>
              <span className="rch-jump">
                <Icon name={x.icon} />{" "}
                <span>
                  <Num n={x.num} />
                  {x.jump}
                  <Tag text={x.tag} />
                </span>
              </span>
            </li>
          );
        const { runs } = x;
        return (
          <li key={i}>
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
          </li>
        );
      })}
    </ol>
  );
}

function NodeView({ node: x }: { node: Node }) {
  const t = useT();
  const { row } = x;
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
  const { row } = x;
  return (
    <div className={classes("rch-box", x.look)}>
      <div className="rch-head">
        <Icon name={x.icon} />
        <span>
          <Num n={x.num} />
          {x.head}
          <Tag text={x.tag} />
        </span>
        {row !== undefined && (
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
  return (
    <li className={e.look}>
      <span className={classes("rch-badge", e.look)}>{e.label}</span>
      <Icon name="chevron-right" />
      {e.list?.length ? <Scheme items={e.list} /> : <span className="rch-go">{e.text}</span>}
    </li>
  );
}
