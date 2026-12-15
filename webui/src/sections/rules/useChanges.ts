import { useQuery } from "@tanstack/react-query";
import type { RuleContent, RuleTarget } from "../../core/api/gen/contract.schemas";
import { useT } from "../../core/i18n/I18n";
import { useWord } from "../../core/i18n/useWord";
import { changesOf, type Show } from "./changes";
import { branchesOf, isTask, isUnitStep, modeOf, plain } from "./model";
import { ruleServersQuery } from "./PassportTab";
import { same } from "./rebase";
import { useTimeCondition } from "./useTimeCondition";
import type { RuleWords } from "./words";
import { useTaskHint } from "./work/useTaskHint";

/** Разница двух содержимых правила словами. */
export function useChanges(words: RuleWords) {
  const t = useT();
  const word = useWord();
  const time = useTimeCondition(words);
  const taskHint = useTaskHint();
  // Сервер правила — по имени, как в списке «Выполняется на сервере»
  const servers = useQuery(ruleServersQuery).data;
  const server = (uid: string) => servers?.find((s) => s.uid === uid)?.name ?? words.unit(uid);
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
  const show: Show = {
    label: (key, n = 0) => t(key, { n }),
    trigger: (x) => noted(words.trigger(x), x.target, words.eventKinds(x)),
    condition: (x) =>
      x.kind === "time"
        ? `${t("rules.cond.time")}: ${time(x.scheduleId)}`
        : noted(words.condition(x), x.target, words.conditionKinds(x.kind)),
    step: (s, content) => {
      const said = words.step(s, { content });
      // Параметры задания в его имени не видны: план называет их рядом
      const given = isTask(s) && taskHint(s, { control: s.control, kind: s.kind });
      if (given) return `${said} (${given})`;
      const text = isUnitStep(s) ? noted(said, s.target, words.actionKinds(s.action)) : said;
      const n = branchesOf(s).reduce((sum, [, list]) => sum + list.length, 0);
      return n ? t("rules.c.nested", { step: text, n }) : text;
    },
    branch: words.branchName,
    moved: (from, to) => t("rules.c.moved", { from, to }),
    hint: (x, other) => {
      const task = taskHint(x, other);
      if (task !== null) return task;
      const was = new Map(Object.entries(other));
      return Object.entries(x)
        .filter(([k, v]) => !["yes", "no", "on", "steps", "onExhausted"].includes(k) && !same(v, was.get(k)))
        .map(([k, v]: [string, unknown]) => `${word(`rules.hint.${k}`, k)} ${plain(v) || JSON.stringify(v)}`)
        .join(", ");
    },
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
          return c.serverId ? server(c.serverId) : "—";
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
  return (was: RuleContent, now: RuleContent) => changesOf(was, now, show);
}
