import { useQuery } from "@tanstack/react-query";
import type { RuleContent, RuleStep, RuleTarget } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useWord } from "../../core/i18n/useWord";
import { changesOf, type Show } from "./changes";
import { branchesOf, hasBranches, isUnitStep, modeOf, plain } from "./model";
import { useDomains } from "../../core/domain/domain";
import { keepServer, ruleServersQuery } from "./homeServer";
import { same } from "./rebase";
import type { Action } from "./stepWords";
import { useTimeCondition } from "./useTimeCondition";
import type { RuleWords } from "./words";
import { isTask } from "./work/flow";
import { useWorkHint } from "./work/useWorkHint";

const isAction = (x: object): x is Action => "action" in x && !("control" in x);
/** Разница двух содержимых правила словами. */
export function useChanges(words: RuleWords) {
  const t = useT();
  const word = useWord();
  const time = useTimeCondition(words);
  const workHint = useWorkHint();
  // Сервер в правиле значит его домен, как в списке «Домен»
  const servers = useQuery(ruleServersQuery).data;
  const domains = useDomains().data;
  const serverOf = (c: RuleContent) => servers?.find((s) => s.uid === c.serverId);
  const domainOf = (c: RuleContent) => domains?.find((d) => d.uid === serverOf(c)?.domainId)?.name;
  // В плане правила — с прописной, как в старой
  const yesNo = (v: boolean) => t(v ? "rules.change.yes" : "rules.change.no");
  // Область живая: сегодняшний её состав — не навсегда
  const noted = (text: string, target: RuleTarget | null | undefined, kinds: readonly string[]) => {
    const notes = (target?.include ?? []).flatMap((i) =>
      i.area === undefined || !words.units.has(i.uid)
        ? []
        : [
            t("rules.target.areaNote", {
              area: words.area(i.area, i.uid),
              what: words.count(words.inside(i.area, i.uid, kinds)?.length ?? 0, kinds),
            }),
          ],
    );
    return notes.length ? `${text} — ${notes.join("; ")}` : text;
  };
  // Обычное правило задание не ждёт: у него срок, а не ожидание
  const hintOf =
    (alone: boolean): Show["hint"] =>
    (x, other) => {
      const work = "control" in x && "control" in other ? workHint(x as RuleStep, other as RuleStep, alone) : null;
      if (work !== null) return work;
      // Параметры команды — каждый сам по себе: секрет среди них не показать
      const flat = (o: object) => (isAction(o) && isUnitStep(o) ? { target: o.target, ...o.params } : o);
      const was = new Map(Object.entries(flat(other)));
      const forked = (o: object) => "control" in o && o.control === "after" && hasBranches(o as RuleStep);
      const fork = forked(x) && !forked(other) ? [t("rules.after.fork")] : [];
      return Object.entries(flat(x))
        .filter(([k, v]) => !["yes", "no", "on", "steps", "onExhausted"].includes(k) && !same(v, was.get(k)))
        .map(([k, v]: [string, unknown]) =>
          isAction(x) && words.hidden(x, k)
            ? t("rules.hint.secret", { label: word(`rules.param.${k}`, k) })
            : `${word(`rules.hint.${k}`, k)} ${plain(v) || JSON.stringify(v)}`,
        )
        .concat(fork)
        .join(", ");
    };
  const show: Omit<Show, "hint"> = {
    label: (key, n = 0) => t(key, { n }),
    trigger: (x) => noted(words.trigger(x), x.target, words.eventKinds(x)),
    condition: (x) =>
      x.kind === "time"
        ? `${t("rules.cond.time")}: ${time(x.scheduleId)}`
        : noted(words.condition(x), x.target, words.conditionKinds(x.kind)),
    step: (s, content) => {
      const said = words.step(s, { content, params: true });
      // Параметры задания в его имени не видны: план обычного правила называет их рядом
      const given = content.start !== "work" && isTask(s) && workHint(s, { control: s.control, kind: s.kind }, true);
      if (given) return `${said} (${given})`;
      const text = isUnitStep(s) ? noted(said, s.target, words.actionKinds(s.action)) : said;
      const n = branchesOf(s).reduce((sum, [, list]) => sum + list.length, 0);
      return n ? t("rules.c.nested", { step: text, n }) : text;
    },
    branch: words.branchName,
    moved: (from, to) => t("rules.c.moved", { from, to }),
    content(field, c) {
      switch (field) {
        case "start":
          return t(`rules.start.${c.start}`);
        case "enabled":
          return t(`rules.mode.${modeOf(c)}`);
        case "repeat":
          return t(`rules.repeat.${c.repeat}`);
        case "runMode":
          return yesNo(c.runMode !== "manual");
        case "runAt":
          return c.runAt ? words.runAt(c) : "—";
        case "runAsRoleId":
          return c.runAsRoleId ? words.role(c.runAsRoleId) : t("rules.roleSystem");
        case "serverId":
          return c.serverId ? (domainOf(c) ?? "—") : t("rules.pass.byTargets");
        case "labels":
          return c.labels?.join(", ") || "—";
        case "validForSec":
          return String(c.validForSec ?? 30);
        case "windowSec":
          return c.windowSec ? String(c.windowSec) : "—";
        case "whenLogic":
        case "condLogic":
          return word(`rules.logic.${c[field] ?? "all"}`, "");
        default: {
          const v = c[field];
          return typeof v === "boolean" ? yesNo(v) : plain(v) || "—";
        }
      }
    },
  };
  return (was: RuleContent, now: RuleContent) =>
    changesOf(
      was,
      { ...now, serverId: keepServer(now.serverId, was.serverId, servers) ?? null },
      { ...show, hint: hintOf(now.start !== "work") },
    );
}
