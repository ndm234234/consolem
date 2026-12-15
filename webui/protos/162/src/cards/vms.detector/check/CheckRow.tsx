import type { ReactNode } from "react";
import { useT } from "../../../core/i18n/I18n";
import { useTime } from "../../../form/frame/time";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { useSpan } from "./CheckPanel";
import { isRough, outcome, round, type Forecast } from "./forecast";
import { usePairText } from "./ComparePart";
import { CHANGES, type Share } from "./pair";
import { useMarks, type Check } from "./useCheck";
import { usePair } from "./usePair";
import type { Pending } from "./usePending";
import "./check.css";

interface Props {
  check: Check;
  pending: Pending;
  onOpen: (what: "last" | "new") => void;
}
/** Под кадром: вход в проверку на архиве, её ход и итог. Высота блока во всех состояниях одна. */
export function CheckRow({ check, pending, onOpen }: Props) {
  const t = useT();
  const time = useTime();
  const span = useSpan();
  const { pass, refusal, outdated } = check;
  const { pair } = check;
  const compared = usePair(pair);
  // Общей записи нет (остановили сразу): сравнивать нечего, говорим об одной проверке
  const paired = pair !== null && (compared.loading || compared.failed || compared.sec > 0);
  const marks = useMarks(paired ? null : pass);
  const pairText = usePairText();
  if (!check.offered) return null;

  const row = (first: ReactNode, second: ReactNode, act?: ReactNode) => (
    <section className="ck-row" aria-label={t("check.title")}>
      <div className="ck-row-h">
        <b>{t("check.title")}</b>
        {pass && refusal !== "builtin" && <span className="sub">{time.short(Date.parse(pass.createdAt))}</span>}
        <span className="ck-row-act">{act}</span>
      </div>
      <p className="ck-row-1">{first}</p>
      {second !== null && <p className="sub">{second}</p>}
    </section>
  );
  const start = (
    <Button small disabled={check.blocked} onClick={() => onOpen("new")}>
      <Icon name="archive" />
      {t("check.open")}
    </Button>
  );
  const why = refusal && t(`check.no.${refusal}`);
  // Запись включить можно, поэтому кнопка стоит неактивной; встроенному детектору включать нечего — кнопки нет
  if (refusal === "builtin") return row(why, null);
  const broken = check.failed ? check : marks.failed ? marks : compared.failed ? compared : null;
  if (broken)
    return row(
      t("check.err"),
      null,
      <Button small onClick={broken.retry}>
        {t("check.retry")}
      </Button>,
    );
  if (check.loading || marks.loading) return row(t("check.loading"), null);

  // Что войдёт в новую проверку: поддетекторы сервер не принимает
  const draft = [pending.own > 0 && t("check.draft", { n: pending.own }), pending.subs && t("check.row.subs")]
    .filter(Boolean)
    .join(" ");
  if (!pass) return why ? row(why, null, refusal === "noArchive" && start) : row(t("check.row.why"), draft, start);

  const open = (
    <Button small onClick={() => onOpen("last")}>
      {t("check.row.open")}
    </Button>
  );
  const hits = pass.counts.hits ?? 0;
  // Полоса — по той, что отстаёт
  const [slow] = [pass, check.rival]
    .filter((p) => p !== null && p.state === "running")
    .filter((p) => p !== null)
    .toSorted((a, b) => a.coveredSec - b.coveredSec);
  if (slow) {
    const asked = (Date.parse(slow.to) - Date.parse(slow.from)) / 1000;
    return row(
      <progress aria-label={t("check.running")} max={asked} value={slow.coveredSec} />,
      `${t("check.progress", { done: span(slow.coveredSec), all: span(asked) })} · ${t("check.found", { n: slow.counts.hits ?? 0 })}`,
      open,
    );
  }
  if (paired) {
    if (compared.loading) return row(t("check.loading"), null);
    const { tallies, result, need, total } = compared;
    const counts = t("cmp.row.counts", { was: total.before, now: total.after });
    // «Уйдёт лишних ≈ 50, нужных ≈ 22» — и то же о новых сработках
    const about = (s: Share) => (s.low === s.high ? String(s.value) : t("cmp.about", { n: s.value }));
    const parts = CHANGES.flatMap((g) => {
      const own = result[g].split;
      return own ? [t(`cmp.row.${g}`, { no: about(own.no), yes: about(own.yes) })] : [];
    }).join(" ");
    const changed = tallies.gone.found + tallies.added.found > 0;
    if (outdated)
      return row(
        <span className="ck-row-old">
          <button type="button" className="ck-link" onClick={() => onOpen("last")}>
            {t(parts ? "check.row.last" : "check.row.lastNo")}
          </button>
          <span>{parts || counts}</span>
        </span>,
        why ?? (draft || t("check.row.changed")),
        <Button small disabled={check.blocked} onClick={() => onOpen("new")}>
          <Icon name="archive" />
          {t("check.again")}
        </Button>,
      );
    return row(
      <b>{need ? counts : pairText(compared)}</b>,
      [need ? pairText(compared) : changed ? parts : counts, pending.subs && t("check.row.subs")]
        .filter(Boolean)
        .join(" "),
      open,
    );
  }
  const { no } = marks.counts;
  const { forecast: f, need } = outcome(marks.counts, marks.hits.length, { hits, coveredSec: pass.coveredSec });
  const numbers = (x: Forecast) => ({
    no: no
      ? t("check.k.dailyAbout", { n: round(x.perDay) })
      : t("check.k.dailyZero", { high: Math.max(1, Math.ceil(x.high)) }),
    yes: t("check.k.dailyAbout", { n: round(x.rightPerDay) }),
  });
  if (outdated)
    return row(
      // Подпись стоит перед числом: иначе старый итог припишут новым настройкам
      <span className="ck-row-old">
        <button type="button" className="ck-link" onClick={() => onOpen("last")}>
          {t(f ? "check.row.last" : "check.row.lastNo")}
        </button>
        <span>{f ? t("check.row.old", numbers(f)) : t("check.row.oldNo")}</span>
      </span>,
      why ?? (draft || t("check.row.changed")),
      <Button small disabled={check.blocked} onClick={() => onOpen("new")}>
        <Icon name="archive" />
        {t("check.again")}
      </Button>,
    );
  if (pass.state === "failed")
    return row(pass.why ? t("check.failed", { why: pass.why }) : t("check.failedNoWhy"), why ?? draft, open);
  if (!hits) return row(t("check.none"), why ?? draft, open);
  if (!f) return row(t("check.row.found", { n: hits }), t("check.k.wait", { n: need }), open);
  return row(
    <b>{t("check.row.result", numbers(f))}</b>,
    [
      why && `${why}.`,
      isRough(pass)
        ? t("check.row.rough", { done: span(pass.coveredSec) })
        : no > 0 && t("check.row.range", { low: round(f.low), high: round(f.high) }),
      pending.subs ? t("check.row.subs") : t("check.row.missed"),
    ]
      .filter(Boolean)
      .join(" "),
    open,
  );
}
