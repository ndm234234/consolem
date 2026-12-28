import { useEffect, useId, useState } from "react";
import { putSchedule } from "../../core/api/gen/contract";
import type { Rule, RuleContent } from "../../core/api/gen/contract.schemas";
import { ifMatch } from "../../core/api/request";
import { useT } from "../../core/i18n/I18n";
import { nav } from "../../core/nav/nav";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSystem } from "../../core/kinds/SystemProvider";
import { toast } from "../../ui/toasts";
import { TestDialog } from "./dialogs/TestDialog";
import { ConfigTab } from "./editor/ConfigTab";
import { RuleFoot } from "./editor/RuleFoot";
import { useSave } from "./editor/useSave";
import { draftRule, emptyRule } from "./model";
import { PageHead } from "./parts";
import { Problems } from "./Problems";
import { useProblems } from "./ruleIssue";
import { RuleIcon } from "./RuleRow";
import { meQuery } from "../../core/kinds/queries";
import { useAutoName } from "./autoName";
import { FiresTab } from "./FiresTab";
import { HistoryTab } from "./HistoryTab";
import { NewActions } from "./NewActions";
import { ruleDomains } from "./check/domains";
import { fitServer, ruleServersQuery, useHomeServer } from "./homeServer";
import { PassportTab } from "./PassportTab";
import { rulesQuery } from "../../core/rules";
import { createRuleOnce } from "./createRuleOnce";
import { schedulesQuery } from "../../core/schedules";
import { SCHEDULE_KEYS, useAct } from "./queries";
import { writeOf } from "./schedule/math";
import { Summary } from "./RulePage";
import { RunNote } from "./RunNote";
import { COPIES, edgeSeed, forUnit, MONDAY, seedInto, startWith, useTemplates, withSource } from "./templates";
import { pageOption, pagePlace, parseSeed, type NewStart } from "../../core/nav/rulesPage";
import { useRuleActions } from "./useRuleActions";
import { dropDraft, view } from "./view";
import { useRuleWords } from "./words";
import { UndoContext } from "./Undo";
import type { Moment } from "./history";
import { useSteps } from "./useSteps";
import { FAILED } from "./editor/FailRule";
import { unitQuery } from "../../core/units/queries";

/** «Сбой копирования записей из «Хранилище — Офис»»; пока имена не прочитаны — null */
function useFailedName(failed: { to: string; source: string } | null) {
  const t = useT();
  const uid = failed ? failed.source || failed.to : "";
  const name = useQuery({ ...unitQuery(uid), enabled: !!uid }).data?.name;
  if (!failed) return null;
  const nm = name ?? uid;
  return failed.source ? t("rules.hc.failFrom", { src: nm }) : t("rules.hc.failTo", { tgt: nm });
}

interface Props {
  start: NewStart;
  template: string;
  /** Правило, которое дублируют */
  copy: RuleContent | undefined;
  /** Объект, из карточки которого завели правило */
  unit: string | undefined;
  /** Его событие или действие, когда выбран шаблон */
  seed?: string | undefined;
}
/** Новое правило: черновик, на сервере появится по «Применить». */
export function NewRulePage({ start, template, copy, unit, seed }: Props) {
  const t = useT();
  const client = useQueryClient();
  const { kinds, can } = useSystem();
  const templates = useTemplates();
  const me = useQuery(meQuery).data?.login ?? "";
  const home = useHomeServer(unit);
  const servers = useQuery(ruleServersQuery).data;
  const [blank] = useState(() => ({ ...emptyRule(start, t("rules.newName")), enabled: true }));
  // «шаблон+источник»: шаблон выбран другой, чем тот, с которым пришли из хранилища
  const [own = "", pull = ""] = template.split("+");
  const option = pageOption({
    type: "new",
    start,
    from: template,
    ...(unit !== undefined && { unit, ...(seed && { seed }) }),
  });
  // Черновик ждал, пока смотрели другие страницы
  const [kept] = useState(() => {
    const was = view.getState().kept;
    return was?.option === option ? was : null;
  });
  const [edited, setEdited] = useState<RuleContent>(() => {
    const from = seed ? parseSeed(seed) : null;
    const seeded = unit && from && startWith(from.from, kinds, unit, start, from.match);
    if (kept) return kept.content;
    if (copy) return { ...copy, name: t("rules.copyName", { name: copy.name }), owner: "", ...OFF };
    const tpl = templates.find((x) => x.id === own);
    const first = blank.runAt ? { ...blank, runAt: MONDAY } : blank;
    // Хранилище-источник из его карточки, а выбран другой шаблон или «С нуля»: шаг источника встаёт в правило
    if (pull && unit) {
      const source = templates.find((x) => x.id === pull)?.content;
      const made = tpl ? { ...first, name: tpl.name, ...tpl.content } : first;
      // С шаблоном репликации со встроенного хранилища: его пункт с камерами — в свой пункт или последним, как в старой
      return COPIES.includes(pull)
        ? withSource(made, source, unit)
        : seedInto(made, edgeSeed(source, unit), kinds).content;
    }
    if (tpl) {
      const made = { ...first, name: tpl.name, ...tpl.content };
      // Событие или действие объекта встаёт в шаблон, как обещало окно «Новое правило»
      return seeded ? seedInto(made, seeded, kinds).content : forUnit(made, unit);
    }
    return seeded ? seedInto(first, seeded, kinds).content : first;
  });
  // Правило о сбое копирования из шага «Забрать записи»: имя называет источник или приёмник, как в старой
  const [failed] = useState(() => {
    const from = seed ? parseSeed(seed) : null;
    return unit && !template && from?.from === FAILED ? { to: unit, source: from.match["sourceId"] ?? "" } : null;
  });
  const failedName = useFailedName(failed);
  // Имя правила с нуля складывается само, пока его не набрали
  const [auto, setAuto] = useState(kept?.auto ?? (!copy && !failed && !templates.some((x) => x.id === own)));
  const words = useRuleWords([edited]);
  // Домен не выбрали — он идёт за объектами правила; у копии он свой
  const autoServer = copy ? copy.serverId : fitServer(home, ruleDomains(edited, words.units), servers);
  const autoName = useAutoName(words);
  const content: RuleContent = {
    ...edited,
    name: auto ? autoName(edited) : failedName && edited.name === blank.name ? failedName : edited.name,
    owner: edited.owner || me,
    serverId: edited.serverId ?? autoServer ?? null,
  };
  const noteId = useId();
  const [tab, setTab] = useState<(typeof TABS)[number]>("cfg");
  const [plan, setPlan] = useState(false);
  const [testing, setTesting] = useState(false);
  const { save, error, clearError } = useSave();
  const act = useAct();
  const { undoCreate } = useRuleActions();
  const back = (moment: Moment) => {
    clearError();
    setAuto(moment.auto ?? auto);
    setEdited(moment.content);
  };
  const steps = useSteps(option, { content: edited, auto }, back, tab === "cfg" || tab === "pass");
  const edit = (next: RuleContent) => {
    clearError();
    const named = next.name !== content.name;
    const made = next.serverId === content.serverId ? { ...next, serverId: edited.serverId } : next;
    steps.note({ content: made, auto: auto && !named });
    if (named) setAuto(false);
    setEdited(made);
  };
  // Расписания «только здесь» завели раньше правила: теперь у них есть владелец
  const ownSchedules = async ({ id, conditions }: Rule) => {
    const mine = view.getState().ownSchedules.filter((s) => conditions.some((c) => c.scheduleId === s));
    for (const s of client.getQueryData(schedulesQuery.queryKey) ?? [])
      if (mine.includes(s.id))
        await act(SCHEDULE_KEYS, () =>
          putSchedule(s.id, { ...writeOf(s), owner: { kind: "rule", id } }, ifMatch(s.version)),
        );
  };
  const submit = async () => {
    const saved = await save(() => createRuleOnce(content, client.getQueryData(rulesQuery.queryKey)));
    setPlan(false);
    if (!saved) return;
    client.setQueryData(rulesQuery.queryKey, (list) => list && [...list.filter((r) => r.id !== saved.id), saved]);
    await ownSchedules(saved);
    dropDraft();
    nav.getState().go(pagePlace({ type: "rule", id: saved.id }));
    toast(t("rules.created", { name: saved.name }), {
      label: t("common.undo"),
      run: () => void undoCreate(saved.id),
    });
  };
  const check = useProblems(words, [content]);
  const problems = check.of(content, null);
  const ownProblem = check.own(content, null);
  const [at] = useState(() => new Date().toISOString());
  const rule = draftRule(content, me, at);
  const draft = JSON.stringify(rule);
  useEffect(() => {
    view.setState({ draft: { id: null, option, rule: JSON.parse(draft) as Rule } });
  }, [draft, option]);
  useEffect(() => view.setState({ kept: { option, content: edited, auto } }), [option, edited, auto]);
  const drop = () => {
    const last = client.getQueryData(rulesQuery.queryKey)?.at(-1);
    dropDraft();
    nav.getState().go(pagePlace(last ? { type: "rule", id: last.id } : { type: "overview" }));
  };
  // Отсчёт кончился: правило могли уже применить или уйти со страницы
  const dropLater = () => {
    if (view.getState().kept?.option !== option) return;
    if (nav.getState().place.option === option) drop();
    else dropDraft();
  };
  const summary = <Summary text={words.summary(content)} full={words.summary(content, true)} />;
  return (
    <UndoContext value={steps}>
      <PageHead
        title={
          <span className="rl-h1" title={content.name}>
            <RuleIcon rule={rule} issues={problems} size={14} /> {content.name}
          </span>
        }
        sub={
          can("runRule") ? (
            <RunNote id={noteId} text={t(problems.length ? "rules.runWhy.broken" : "rules.runWhy.dirty")}>
              {summary}
            </RunNote>
          ) : (
            summary
          )
        }
        actions={
          <NewActions
            name={content.name}
            operatorMenu={content.operatorMenu}
            noteId={noteId}
            untestable={ownProblem !== ""}
            onTest={() => setTesting(true)}
            onDelete={dropLater}
          />
        }
      >
        <div className="tabs" role="tablist">
          {TABS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={id === tab}
              className={id === tab ? "tab on" : "tab"}
              onClick={() => setTab(id)}
            >
              {t(`rules.tab.${id}`)}
              {(id === "runs" || id === "hist") && (
                <>
                  {" "}
                  <span className="acc-tabcnt">0</span>
                </>
              )}
            </button>
          ))}
        </div>
      </PageHead>
      <div className="sc">
        <Problems
          list={problems}
          note={can("testRule") ? t(ownProblem ? "rules.why.fixFirst" : "rules.why.tryOnly") : undefined}
        />
        {error?.place === "rule" && (
          <div className="nt err" role="alert">
            {error.text}
          </div>
        )}
        {tab === "cfg" && <ConfigTab content={content} rule={null} words={words} error={error} onChange={edit} />}
        {tab === "runs" && <FiresTab rule={rule} fires={[]} words={words} whyNot={null} />}
        {tab === "pass" && <PassportTab content={content} rule={rule} words={words} error={error} onChange={edit} />}
        {tab === "hist" && <HistoryTab name={content.name} versions={[]} whyNot={undefined} onRestore={null} />}
      </div>
      <RuleFoot
        was={{ ...blank, enabled: false, runAt: null, owner: content.owner, serverId: autoServer ?? null }}
        content={content}
        words={words}
        problems={problems}
        crosses={check.crosses(content)}
        open={plan}
        onOpen={setPlan}
        onReset={drop}
        onApply={submit}
        creating
      />
      {testing && <TestDialog ruleId={null} content={content} drafted fires={[]} onClose={() => setTesting(false)} />}
    </UndoContext>
  );
}

const TABS = ["cfg", "runs", "pass", "hist"] as const;
// Копия правила сама не запускается, пока его не включат
const OFF = { enabled: false, logOnly: false, logOnlySince: null };
