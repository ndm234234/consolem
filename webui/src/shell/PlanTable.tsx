import { Fragment, useRef } from "react";
import type { UnitPlan } from "../core/draft/apply";
import type { Path, PlanRow } from "../core/draft/draft";
import { dropPaths, keepMine, useDrafts, type DraftStep } from "../core/draft/drafts";
import type { MessageKey } from "../core/i18n/languages";
import { useT } from "../core/i18n/I18n";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import "../ui/block.css";
import type { PlanLine } from "../core/kinds/card";
import { useSystem } from "../core/kinds/SystemProvider";
import { cardFor } from "./cardFor";
import { CARDS } from "./cards";
import { planOfStep } from "./sectionPlans";
import { useFieldName, usePlanLines, useRowValues } from "./useRowText";

interface Props {
  units: readonly UnitPlan[];
  steps: readonly DraftStep[];
  /** Карточка, чей это план; нет — план всех объектов вкладки */
  uid: string | undefined;
  /** План раздела */
  inSection: boolean;
  /** Есть строки, которые изменили не здесь */
  clash: boolean;
  onOpen: (uid: string) => void;
  /** Строку с расхождением решили */
  onSettle: () => void;
  /** Убрать строку из плана; нет — сейчас нельзя */
  onCut: ((row: Cut) => void) | undefined;
}
/** Строка плана, которую убирают: правка поля или шаг. */
export type Cut = { uid: string; paths: readonly Path[] } | { step: DraftStep };
/** Строки плана: что изменится. */
export function PlanTable({ units, steps, uid, inSection, clash, onOpen, onSettle, onCut }: Props) {
  const t = useT();
  const system = useSystem();
  const linesOf = usePlanLines();
  const lists = units.map((u) => linesOf(u.unit, u.rows, inSection));
  // Шаги без объекта — в конце, под своим заголовком
  const [own, shared] = [steps.filter((s) => !planOfStep(s)), steps.filter(planOfStep)];
  // План карточки нумерует строки подряд, план вкладки — у каждого объекта с единицы
  const before = (i: number) => (uid === undefined ? 0 : lists.slice(0, i).reduce((n, l) => n + l.length, 0));
  const owner = units.find((u) => u.unit.uid === uid)?.unit;
  const ownerCard = owner && cardFor(system, owner, CARDS);
  const decide = clash && (uid !== undefined || inSection);
  // Шаг, который план вывел из правки сам, отдельно не убрать
  const stored = useDrafts((s) => s.steps);
  const table = useRef<HTMLTableElement>(null);
  // Кнопка исчезнет вместе со строкой: фокус остаётся в таблице
  const cut = (row: Cut) => () => {
    table.current?.focus({ preventScroll: true });
    onCut?.(row);
  };
  return (
    <table className="bk-table" ref={table} tabIndex={-1} style={{ outline: "none" }}>
      <thead>
        <tr>
          <th>#</th>
          <th>{t("plan.param")}</th>
          <th>{t(clash ? "plan.wasThen" : "plan.was")}</th>
          {clash && <th>{t("plan.server")}</th>}
          <th>{t("plan.will")}</th>
          <th aria-label={t("plan.cut")} />
        </tr>
      </thead>
      <tbody>
        {units.map((u, i) => {
          const start = before(i);
          return (
            <Fragment key={u.unit.uid}>
              {uid === undefined && (
                <tr className="bk-plan-obj">
                  <td colSpan={clash ? 6 : 5}>
                    <button type="button" className="lk" onClick={() => onOpen(u.unit.uid)}>
                      «{u.unit.name}»
                    </button>{" "}
                    <span className="sub">{t("plan.count", { n: lists[i]?.length ?? 0 })}</span>
                  </td>
                </tr>
              )}
              {lists[i]?.map(({ row, own, theirs }, k, all) => (
                <Change
                  key={`${row.path.join("/")} ${own?.label ?? ""}`}
                  plan={u}
                  row={row}
                  own={own}
                  theirs={theirs}
                  number={start + k + 1}
                  inner={uid !== undefined && u.unit.uid !== uid}
                  note={(u.unit.uid !== uid && ownerCard?.planInner?.(u.unit, row.path)) || null}
                  clash={clash}
                  decide={decide}
                  onSettle={onSettle}
                  disabled={!onCut}
                  onCut={cut({
                    uid: u.unit.uid,
                    paths: coveredBy(row, u.rows, (rows) => linesOf(u.unit, rows, inSection)),
                  })}
                  lines={all[k - 1]?.row === row ? 0 : all.filter((x) => x.row === row).length}
                />
              ))}
            </Fragment>
          );
        })}
        {[...own, ...shared].map((one, k) => {
          const { owner, step, label, result, was } = one;
          const inner = units.find((u) => u.unit.uid === owner)?.unit.name;
          const plan = one === shared[0] && planOfStep(one);
          return (
            <Fragment key={`${owner}${step} ${k}`}>
              {plan && (
                <tr className="bk-plan-obj">
                  <td colSpan={clash ? 6 : 5}>
                    {t(plan.shared)} <span className="sub">{t("plan.count", { n: shared.length })}</span>
                  </td>
                </tr>
              )}
              <tr>
                <td className="bk-num">{before(units.length) + k + 1}</td>
                <td>{inner === undefined || owner === uid ? label : t("plan.inner", { name: inner, field: label })}</td>
                <td className="bk-note">{was ?? "—"}</td>
                {clash && <td className="bk-note">{t("plan.sameThere")}</td>}
                <td>
                  <b>{result}</b>
                </td>
                <td className="blk-cut">
                  {stored[owner]?.includes(one) && (
                    <CutButton name={label} disabled={!onCut} onClick={cut({ step: one })} />
                  )}
                </td>
              </tr>
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

interface ChangeProps extends Pick<Props, "clash" | "onSettle"> {
  plan: UnitPlan;
  row: PlanRow;
  own: PlanLine | undefined;
  /** Чужое значение словами карточки */
  theirs: string | undefined;
  number: number;
  /** Объект внутри того, чей план */
  inner: boolean;
  decide: boolean;
  note: MessageKey | null;
  disabled: boolean;
  onCut: () => void;
  /** Сколько строк у этой правки: крестик на все один, у первой; 0 — строка не первая */
  lines: number;
}
function Change({
  plan: { unit },
  row,
  own,
  theirs: there,
  number,
  inner,
  note,
  clash,
  decide,
  onSettle,
  disabled,
  onCut,
  lines,
}: ChangeProps) {
  const t = useT();
  const fieldName = useFieldName();
  const name = own?.label ?? fieldName(unit, row.path);
  const { show, inside } = useRowValues(unit, row);
  const { theirs } = row;
  const settle = (act: () => void) => () => {
    act();
    onSettle();
  };
  return (
    <tr className={theirs && "bk-conf"}>
      <td className="bk-num">{number}</td>
      <td>
        {!inner || own?.whole
          ? name
          : row.path[0] === "folders"
            ? t("plan.innerFolders", { name: unit.name })
            : t("plan.inner", { name: unit.name, field: name })}
        {note && <div className="sub">{t(note)}</div>}
      </td>
      <td className="bk-note">{own ? own.from : show(row.from)}</td>
      {clash &&
        (theirs ? (
          <td>
            <b className="bk-srv">{there ?? show(theirs.value)}</b>
          </td>
        ) : (
          <td className="bk-note">{t("plan.sameThere")}</td>
        ))}
      <td>
        <b>{own ? own.to : show(row.to)}</b>
        {!own && inside && <span className="sub"> {t("plan.inside")}</span>}
      </td>
      {decide && theirs ? (
        <td className="bk-conf-act">
          <Button small disabled={disabled} onClick={settle(() => keepMine(unit.uid, row.path, theirs.value))}>
            {t("plan.keepMine")}
          </Button>
          <Button small disabled={disabled} onClick={settle(() => dropPaths(unit.uid, [row.path]))}>
            {t("plan.takeTheirs")}
          </Button>
        </td>
      ) : (
        lines > 0 && (
          <td className="blk-cut" rowSpan={lines}>
            <CutButton name={name} disabled={disabled} onClick={onCut} />
          </td>
        )
      )}
    </tr>
  );
}

/** Какие правки стоят за строкой плана: она может говорить о нескольких (к/с и битрейт потока). Без правки строки
 * скрытая за ней правка получает свою строку. */
function coveredBy(row: PlanRow, rows: readonly PlanRow[], linesOf: (rows: readonly PlanRow[]) => { row: PlanRow }[]) {
  const seen = new Set(linesOf(rows).map((l) => l.row));
  const own = [row];
  for (;;) {
    const rest = rows.filter((r) => !own.includes(r));
    const next = linesOf(rest).find((l) => !seen.has(l.row) && !own.includes(l.row));
    if (!next) return own.map((r) => r.path);
    own.push(next.row);
  }
}

/** Крестик в конце строки: «Убрать из плана». */
function CutButton({ name, disabled, onClick }: { name: string; disabled: boolean; onClick: () => void }) {
  const t = useT();
  return (
    <Button
      small
      className="btn-icon"
      title={t("plan.cut")}
      aria-label={t("plan.cutOf", { name })}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon name="x" size={13} />
    </Button>
  );
}
