import { useState } from "react";
import { Button } from "../../../ui/Button";
import { Confirm } from "../../../ui/Confirm";
import { Icon, type IconName } from "../../../ui/Icon";
import { toast } from "../../../ui/toasts";
import { matches } from "../../../ui/pages";
import { SearchBox } from "../../../ui/SearchBox";
import { Card, FilterChips } from "../parts";
import { usePage } from "../view";
import { cancelRun, nowOf, OUTCOME_TEXT, useWork, type LineState, type Trace, type WorkRun } from "./data";

const RUN_TEXT: Record<WorkRun["state"], string> = {
  wait: "Ждёт",
  now: "Идёт",
  ok: "Выполнен",
  failed: "Сбой",
  cancelled: "Отменён",
};
const ICON: Record<LineState | "wait", IconName> = {
  wait: "circle-pause",
  now: "clock",
  ok: "check",
  rejected: "rotate-ccw",
  stagnation: "minus",
  failed: "x",
  cancelled: "x",
};
const stateText = (s: LineState) => (s === "now" ? "идёт" : s === "cancelled" ? "отменено" : OUTCOME_TEXT[s]);

/** Запуски: слева перечень, справа ход выбранного. */
export function RunsTab({ runs }: { runs: readonly WorkRun[] }) {
  const { partName } = useWork();
  const [only, setOnly] = useState<"all" | "wait" | "now">("all");
  const [q, setQ] = useState("");
  const [ending, setEnding] = useState<"run" | "task" | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  if (!runs.length)
    return (
      <Card title="Запуски">
        <p className="sub">Сценарий ещё не запускался</p>
      </Card>
    );
  const waiting = runs.filter((r) => r.state === "wait").length;
  // Чип «Ждут» пропал вместе с последним таким запуском
  const shown = only === "wait" && !waiting ? "all" : only;
  const found = runs.filter((r) => (shown === "all" || r.state === shown) && matches(q, r.subject, r.id));
  const run = found.find((r) => r.id === picked) ?? found[0];
  const where = (r: WorkRun) => {
    const at = nowOf(r.trace);
    if (!at) return [RUN_TEXT[r.state], r.time].filter(Boolean).join(" · ");
    return `${at.round ? `Раунд ${at.round} из ${at.max} · ` : ""}${partName(at.part)}`;
  };
  const at = run && nowOf(run.trace);
  return (
    <div className="wk-two">
      <Card title="Запуски">
        <FilterChips
          label="Какие запуски показать"
          value={shown}
          options={[
            { id: "all", label: "Все", n: runs.length },
            { id: "now", label: "Идут", n: runs.filter((r) => r.state === "now").length },
            ...(waiting ? [{ id: "wait" as const, label: "Ждут", n: waiting }] : []),
          ]}
          onChange={setOnly}
        />
        <SearchBox value={q} placeholder="Найти запуск" onChange={setQ} />
        {found.map((r) => (
          <button
            key={r.id}
            type="button"
            className={r === run ? "it on wk-run" : "it wk-run"}
            aria-pressed={r === run}
            onClick={() => setPicked(r.id)}
          >
            <span className={`rl-sym wk-st ${r.state}`} role="img" aria-label={RUN_TEXT[r.state]}>
              <Icon name={ICON[r.state]} />
            </span>
            <span className="wk-run-t">
              <b>{r.subject}</b>
              <span className="sub">{where(r)}</span>
              <span className="sub">{r.at}</span>
            </span>
          </button>
        ))}
        {!found.length && <p className="sub">Ничего не найдено</p>}
      </Card>
      {run && (
        <Card title={run.subject}>
          <p className={`wk-sum ${run.state}`}>
            <Icon name={ICON[run.state]} /> <b>{RUN_TEXT[run.state]}</b> · {run.at}
            {run.time && ` · ${run.time}`}
          </p>
          {run.state === "wait" && <p className="sub">Сценарий выключен, поэтому запуск не начался</p>}
          <TraceList key={run.id} trace={run.trace} />
          {(run.state === "now" || run.state === "wait") && (
            <div className="rl-foot wk-end">
              {at && (
                <Button small onClick={() => setEnding("task")}>
                  Отменить задание…
                </Button>
              )}
              <Button small onClick={() => setEnding("run")}>
                Отменить запуск…
              </Button>
            </div>
          )}
        </Card>
      )}
      {run && ending && (
        <Confirm
          title={ending === "run" ? "Отменить запуск?" : "Отменить задание?"}
          action={ending === "run" ? "Отменить запуск" : "Отменить задание"}
          onConfirm={() => {
            cancelRun(run.id, ending);
            toast(ending === "run" ? "Запуск отменён" : "Задание отменено");
          }}
          onClose={() => setEnding(null)}
        >
          <p>
            {ending === "run"
              ? `«${run.subject}»: система остановит текущее задание и закончит запуск.`
              : `«${at ? partName(at.part) : ""}»: исход станет «сбой». Если у сбоя нет своей ветки, сценарий закончится со сбоем.`}
          </p>
        </Confirm>
      )}
    </div>
  );
}

function TraceList({ trace }: { trace: readonly Trace[] }) {
  const { partName } = useWork();
  const { open } = usePage();
  return (
    <ul className="rl-tl">
      {trace.map((x, i) =>
        "rounds" in x ? (
          <li key={i} className="wk-rounds">
            {x.rounds.map((round, n) => (
              <Round key={n} n={n + 1} max={x.max} round={round} last={n === x.rounds.length - 1} />
            ))}
          </li>
        ) : (
          <li key={i} className={x.state === "now" ? "wk-line now" : "wk-line"}>
            <span className={`rl-sym wk-st ${x.state}`}>
              <Icon name={ICON[x.state]} />
            </span>
            <span className="wk-line-t">
              <button type="button" className="lk" onClick={() => open({ type: "part", id: x.part })}>
                {partName(x.part)}
              </button>{" "}
              <span className={`wk-badge ${x.state}`}>{stateText(x.state)}</span> <span className="sub">{x.time}</span>
              {x.note && <span className="wk-note">{x.note}</span>}
              {x.sub && <TraceList trace={x.sub} />}
            </span>
          </li>
        ),
      )}
    </ul>
  );
}
/** Прошлый раунд — одной строкой с причиной, последний раскрыт. */
function Round({ n, max, round, last }: { n: number; max: number; round: Trace[]; last: boolean }) {
  const { partName } = useWork();
  const [open, setOpen] = useState(last);
  const end = round.at(-1);
  const why = end && "part" in end ? `${partName(end.part)}: ${stateText(end.state)}` : "";
  return (
    <div className="wk-round">
      <button type="button" className="wk-round-h" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? "chevron-down" : "chevron-right"} />
        <b>
          Раунд {n} из {max}
        </b>
        {!open && <span className="sub">{why}</span>}
      </button>
      {open && <TraceList trace={round} />}
    </div>
  );
}
