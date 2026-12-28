import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useLayoutEffect, useState } from "react";
import { putRule } from "../../core/api/gen/contract";
import type { Rule, RuleContent, RuleVersion, RuleWrite } from "../../core/api/gen/contract.schemas";
import { ifMatch } from "../../core/api/request";
import { usePending } from "../../core/deletion/deletion";
import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useNav } from "../../core/nav/nav";
import { pageOption } from "../../core/nav/rulesPage";
import { undoNote } from "../../core/rules";
import { Button } from "../../ui/Button";
import { ButtonChevron } from "../../ui/Chevron";
import { Menu } from "../../ui/Menu";
import { toast } from "../../ui/toasts";
import { RunDialog } from "./dialogs/RunDialog";
import { TestDialog } from "./dialogs/TestDialog";
import { ConfigTab } from "./editor/ConfigTab";
import { RuleFoot } from "./editor/RuleFoot";
import { FiresTab } from "./FiresTab";
import { HistoryTab } from "./HistoryTab";
import { differs } from "./changes";
import { keepServer, ruleServersQuery } from "./homeServer";
import { contentOf, isScenario } from "./model";
import { editUnit } from "../../core/draft/drafts";
import { PageHead, PageTabs } from "./parts";
import { PassportTab } from "./PassportTab";
import { firesQuery, useAct, versionsQuery } from "./queries";
import { Problems } from "./Problems";
import { rebase, same } from "./rebase";
import { useProblems, useServerWord } from "./ruleIssue";
import { asTree, RuleIcon, useRuleMenu } from "./RuleRow";
import { StatusBand } from "./StatusBand";
import { useNow } from "../../core/now";
import { useSave } from "./editor/useSave";
import { askDraft, dropDraft, openDialog, usePage, useView, view } from "./view";
import { useMayRun } from "./runRight";
import { RunNote } from "./RunNote";
import { runWhy } from "./runWhy";
import { useRuleWords } from "./words";
import { UndoContext } from "./Undo";
import type { Moment } from "./history";
import { useSteps } from "./useSteps";
import { useObjectEdits, useScenarios } from "./work/objects";
import { RunsTab } from "./work/RunsTab";
import { ScenarioConfig } from "./work/ScenarioConfig";
import { launchKind, launchWhy, useRuns } from "./work/useRuns";

const TABS = ["cfg", "runs", "pass", "hist"] as const;

/** Карточка правила. */
export function RulePage({ rule }: { rule: Rule }) {
  const t = useT();
  const system = useSystem();
  const { can } = system;
  const { tab: wanted, openTab } = usePage();
  const tab = TABS.find((x) => x === wanted) ?? "cfg";
  const now = useNow(30_000);
  const option = pageOption({ type: "rule", id: rule.id });
  const draft = useView((s) => (s.kept?.option === option ? s.kept : null));
  const [plan, setPlan] = useState(false);
  const [dialog, setDialog] = useState<"test" | "run" | null>(null);
  const act = useAct();
  const problemText = useProblemText();
  const { save, error, clearError } = useSave();
  // Правка ложится на свежее правило: чужие поля не теряются, а версия для сервера верна
  const was = contentOf(rule);
  const edited = draft?.base ? rebase(contentOf(draft.base), draft.content, was) : was;
  // Сценарий — ещё и объект: имя у них одно, правят и применяют их вместе
  const scenarios = useScenarios();
  const object = useObjectEdits(scenarios.of(rule.id));
  const { unit } = object;
  // Нет права на правило — имя меняют только у объекта
  const content = object.renamed && can("putRule") ? { ...edited, name: object.name } : edited;
  const name = unit ? object.name : content.name;
  const flowDirty = differs(was, content);
  const dirty = flowDirty || object.rows.length > 0;
  const unitId = unit?.uid;
  // Применять больше нечего, и плана на экране нет: следующая правка его сама не откроет
  if (plan && !dirty) setPlan(false);
  // Объект ещё не прочитан: есть ли у него правки, неизвестно, и бросать их нельзя
  const reading = isScenario(rule) && scenarios.units === null;
  useEffect(() => {
    const { draft: last, kept } = view.getState();
    const mine = last?.option === option;
    const ref = unitId ?? (reading && mine ? last.unit : undefined);
    if (dirty) view.setState({ draft: { id: rule.id, option, ...(ref !== undefined && { unit: ref }) } });
    // Пока эффект ждал, правку могли начать заново: она не этого показа, и бросать её нельзя
    else if (mine && !reading && (kept?.option !== option || kept === draft)) dropDraft(true);
  }, [dirty, reading, rule.id, option, unitId, draft]);
  const words = useRuleWords([content, was]);
  // Прямая ссылка называет вид: #rule=…&view=scheme
  const place = useNav((s) => s.place);
  useLayoutEffect(() => {
    if (place.look) view.setState({ look: place.look, traceLook: place.look });
  }, [place]);
  const pending = usePending(rule.id);
  const servers = useQuery(ruleServersQuery).data;
  const fires = useQuery({ ...firesQuery(rule.id), enabled: can("listRuleFires") });
  const versions = useQuery({ ...versionsQuery(rule.id), enabled: can("listRuleVersions") });
  // Сценарий запускает работа: ждущие работы хода ещё не имеют, поэтому его запуски — не только журнал
  const runs = useRuns(unit, fires);
  const going = runs.runs?.filter((r) => r.state === "now").length ?? 0;
  const count = { runs: (runs.known ? runs.runs : fires.data)?.length ?? 0, hist: versions.data?.length ?? 0 };

  // Каждый шаг назад помнит правило, с которого начали: чужая правка на сервере не теряется и при отмене
  const editable = can("putRule") && !pending;
  const shown: Moment = { ...draft, base: rule, content: edited, ...(unit && { objectName: object.name }) };
  const back = ({ objectName, ...moment }: Moment) => {
    clearError();
    if (unit && objectName !== undefined) editUnit(unit, ["name"], objectName);
    view.setState({ kept: { ...moment, option } });
  };
  const steps = useSteps(option, shown, back, editable && (tab === "cfg" || tab === "pass"));
  const edit = (next: RuleContent) => {
    clearError();
    // Новое имя пишет план, а не правка хода: сбросили имя — прежнее и у правила
    const kept = { ...draft, option, base: rule, content: unit ? { ...next, name: edited.name } : next };
    steps.note(kept);
    view.setState({ kept });
  };
  const reset = () => {
    clearError();
    dropDraft();
  };
  const restore = (v: RuleVersion) => {
    const old = contentOf(v.rule);
    const back = { ...old, serverId: keepServer(old.serverId, was.serverId, servers) ?? null };
    if (same(back, was)) {
      toast(t("rules.history.same"));
      return;
    }
    clearError();
    const renames = unit && object.canRename;
    if (renames) editUnit(unit, ["name"], back.name);
    // Имя сценария — имя объекта: не меняется у него — остаётся и у правила
    const name = unit && !renames ? edited.name : back.name;
    const kept = { option, base: rule, content: { ...back, name }, restored: v.number };
    steps.note({ ...kept, ...(renames && { objectName: back.name }) });
    view.setState({ kept });
    openTab({ type: "rule", id: rule.id }, "cfg");
    setPlan(true);
  };
  const undo = async (saved: Rule | null, to: RuleContent, undoObject: () => Promise<unknown>) => {
    const res = await act(["rules"], async () => {
      if (saved) {
        const historyNote = await undoNote(rule.id);
        await putRule(rule.id, { ...to, historyNote }, ifMatch(saved.version));
      }
      try {
        await undoObject();
        return true;
      } catch (e) {
        if (!saved) throw e;
        toast(t("work.undoneHalf", { name, why: problemText(e) }));
        return false;
      }
    });
    if (res?.value) toast(t("rules.undone"));
  };
  const submit = async () => {
    // Свежее правило приходит раньше, чем кончается запись: план закрыт, и поле могли изменить ещё раз. Такая правка ждёт
    const sent = view.getState().kept;
    const isNewer = () => {
      const { kept } = view.getState();
      return kept !== null && kept !== sent;
    };
    const version = versions.data?.find((v) => v.number === draft?.restored);
    const changed = version && !same(contentOf(version.rule), content);
    const body: RuleWrite = {
      ...content,
      ...(version && { historyNote: { code: "restore", params: { number: version.number, edited: !!changed } } }),
    };
    // Отказ по полю объекта — до записи хода: иначе сохранилась бы половина плана
    const ready = await object.check();
    const saved = ready && flowDirty ? await save(() => putRule(rule.id, body, ifMatch(rule.version))) : null;
    if (!ready || (flowDirty && !saved)) {
      setPlan(false);
      return;
    }
    // Ход записан: если объект не запишется, в черновике останется только он
    if (!isNewer()) view.setState({ kept: null });
    const done = await object.save(ready);
    if (!isNewer()) setPlan(false);
    if ("why" in done) {
      if (!saved) toast(done.why);
      else
        toast(t("work.savedHalf", { name, why: done.why }), {
          label: t("common.undo"),
          run: () => void undo(saved, was, () => Promise.resolve()),
        });
      return;
    }
    if (!isNewer()) dropDraft();
    toast(t(isScenario(rule) ? "work.applied" : "rules.applied", { name }), {
      label: t("common.undo"),
      run: () => void undo(saved, was, done.undo),
    });
  };

  const check = useProblems(words, [content]);
  const serverWord = useServerWord();
  const seen = check.of(content, rule.id);
  // Сервер знает больше: пока правки нет, показываем и его слово
  const problems = !seen.length && !dirty ? serverWord(rule) : seen;
  const broken = problems.length > 0;
  const own = check.own(content, rule.id);
  const menu = useRuleMenu(rule, now, broken);
  // Ручной запуск — только с «Выполнением» на правило (0.79.0): без него кнопки нет
  const mayRun = useMayRun(rule.id);
  const whyNoTest = pending ? t("rules.why.pending") : own ? t("rules.why.test") : null;
  const whyNoRun = runWhy({ saved: rule.enabled, edited: content.enabled, pending: !!pending, broken, dirty });
  const showsRun = can("runRule") && mayRun && !isScenario(rule);
  const noteId = useId();
  const summary = <Summary text={words.summary(content)} full={words.summary(content, true)} />;
  const whyNoLaunch = launchWhy(rule, { pending: !!pending, broken, dirty, now });
  return (
    <UndoContext value={editable ? steps : null}>
      <PageHead
        {...(isScenario(rule) && { under: t("rules.group.work") })}
        title={
          <span className="rl-h1" title={name}>
            <RuleIcon rule={rule} issues={problems} size={14} /> {name}
          </span>
        }
        sub={
          showsRun ? (
            <RunNote id={noteId} text={whyNoRun ? t(whyNoRun) : ""}>
              {summary}
            </RunNote>
          ) : (
            summary
          )
        }
        actions={
          <>
            {can("testRule") && (
              <Button
                small
                title={whyNoTest ?? t("rules.test.hint")}
                disabled={whyNoTest !== null}
                onClick={() => setDialog("test")}
              >
                {t("rules.test")}
              </Button>
            )}
            {showsRun && (
              <Button
                small
                title={whyNoRun ? undefined : t("rules.run.hint")}
                aria-describedby={whyNoRun ? noteId : undefined}
                disabled={whyNoRun !== null}
                onClick={() => setDialog("run")}
              >
                {t("rules.run")}
              </Button>
            )}
            {unit && launchKind(system) && (
              <Button
                small
                title={whyNoLaunch ? t(whyNoLaunch) : t("work.run.hint")}
                disabled={whyNoLaunch !== null}
                onClick={() => openDialog({ type: "launch", id: rule.id })}
              >
                {t("work.run.launch")}
              </Button>
            )}
            {menu.more.length > 0 && (
              <Menu
                align="end"
                items={asTree(menu.more.map((m) => ("gap" in m ? m : { ...m, danger: false })))}
                button={
                  <button type="button" className="btn s" disabled={!!pending}>
                    {t("common.more")}
                    <ButtonChevron />
                  </button>
                }
              />
            )}
          </>
        }
      >
        <PageTabs
          tabs={TABS.filter((x) => x !== "runs" || can("listRuleFires") || runs.known)
            .filter((x) => x !== "hist" || can("listRuleVersions"))
            .map((id) => ({
              id,
              label: (
                <>
                  {t(`rules.tab.${id}`)}
                  {(id === "runs" || id === "hist") && (
                    <>
                      {" "}
                      <span className="acc-tabcnt">{count[id]}</span>
                    </>
                  )}
                  {id === "runs" && going > 0 && (
                    <>
                      {" "}
                      <span className="wk-live">{t("work.run.live", { n: going })}</span>
                    </>
                  )}
                </>
              ),
            }))}
          value={tab}
          onChange={(id) => openTab({ type: "rule", id: rule.id }, id)}
        />
      </PageHead>
      <div className="sc">
        {pending && (
          <div className="nt" role="status">
            {t("rules.pendingBand", { n: Math.ceil(pending.leftMs / 1000) })}
          </div>
        )}
        <StatusBand rule={rule} now={now} />
        <Problems
          list={problems}
          note={pending || !can("testRule") ? undefined : t(own ? "rules.why.fixFirst" : "rules.why.tryOnly")}
        />
        {error?.place === "rule" && (
          <div className="nt err" role="alert">
            {error.text}
          </div>
        )}
        {tab === "cfg" && unit && (
          <ScenarioConfig
            unit={unit}
            content={content}
            rule={rule}
            words={words}
            error={error}
            locked={!editable}
            dirty={dirty}
            live={(fires.data ?? []).filter((f) => f.by === "work" && f.result === "waiting").length}
            onChange={edit}
          />
        )}
        {tab === "cfg" && !unit && (!reading || scenarios.failed) && (
          <ConfigTab
            content={content}
            rule={rule}
            words={words}
            error={error}
            locked={!editable}
            dirty={dirty}
            onChange={edit}
          />
        )}
        {tab === "runs" && unit && runs.known && (
          <RunsTab
            key={unit.uid}
            scenario={unit}
            rule={rule}
            {...runs}
            words={words}
            whyNoRetry={whyNoRun ?? (rule.logOnly ? t("rules.why.watch") : null)}
          />
        )}
        {tab === "runs" && !runs.known && (!reading || scenarios.failed) && (
          <FiresTab
            rule={rule}
            fires={fires.data ?? []}
            words={words}
            whyNot={whyNoRun ?? (rule.logOnly ? t("rules.why.watch") : null)}
          />
        )}
        {tab === "pass" && (
          <fieldset disabled={!editable} style={{ display: "contents" }}>
            <PassportTab content={content} rule={rule} words={words} error={error} onChange={edit} />
          </fieldset>
        )}
        {tab === "hist" && (
          <HistoryTab
            name={name}
            versions={versions.data ?? []}
            whyNot={pending ? t("rules.why.pending") : undefined}
            onRestore={can("putRule") ? (v) => askDraft(() => restore(v)) : null}
          />
        )}
      </div>
      {dirty && (
        <RuleFoot
          was={was}
          content={content}
          words={words}
          problems={problems}
          crosses={check.crosses(content)}
          object={unit && object}
          open={plan}
          onOpen={setPlan}
          onReset={reset}
          onApply={submit}
        />
      )}
      {dialog === "test" && (
        <TestDialog
          ruleId={rule.id}
          content={content}
          drafted={dirty}
          fires={fires.data ?? []}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "run" && <RunDialog rule={rule} words={words} onClose={() => setDialog(null)} />}
    </UndoContext>
  );
}

const LONG = 150;
/** Правило одной фразой: не больше двух строк, остальное — по кнопке. */
export function Summary({ text, full = text }: { text: string; full?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const long = text.length > LONG;
  return (
    <>
      <span className={long && !open ? "rl-clamp c2" : "rl-clamp"} title={full}>
        {text}
      </span>
      {long && (
        <>
          {" "}
          <button type="button" className="lk lk-act" aria-expanded={open} onClick={() => setOpen(!open)}>
            {t(open ? "rules.sum.less" : "rules.sum.more")}
          </button>
        </>
      )}
    </>
  );
}
