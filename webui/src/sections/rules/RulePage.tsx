import { useQuery } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useState } from "react";
import { putRule } from "../../core/api/gen/contract";
import type { Rule, RuleContent, RuleVersion, RuleWrite } from "../../core/api/gen/contract.schemas";
import { ifMatch } from "../../core/api/request";
import { usePending } from "../../core/deletion/deletion";
import { useT } from "../../core/i18n/I18n";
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
import { contentOf, isScenario } from "./model";
import { PageHead } from "./parts";
import { PassportTab } from "./PassportTab";
import { firesQuery, useAct, versionsQuery } from "./queries";
import { Problems } from "./Problems";
import { rebase } from "./rebase";
import { useProblems, useServerWord } from "./ruleIssue";
import { asTree, RuleIcon, useRuleMenu } from "./RuleRow";
import { StatusBand } from "./StatusBand";
import { useNow } from "../../core/now";
import { useSave } from "./editor/useSave";
import { askDraft, dropDraft, usePage, useView, view } from "./view";
import { useMayRun } from "./runRight";
import { useRuleWords } from "./words";

const TABS = ["cfg", "runs", "pass", "hist"] as const;

/** Карточка правила. */
export function RulePage({ rule }: { rule: Rule }) {
  const t = useT();
  const { can } = useSystem();
  const { tab: wanted, openTab } = usePage();
  const tab = TABS.find((x) => x === wanted) ?? "cfg";
  const now = useNow(30_000);
  const option = pageOption({ type: "rule", id: rule.id });
  const draft = useView((s) => (s.kept?.option === option ? s.kept : null));
  const [plan, setPlan] = useState(false);
  const [dialog, setDialog] = useState<"test" | "run" | null>(null);
  const act = useAct();
  const { save, error, clearError } = useSave();
  // Правка ложится на свежее правило: чужие поля не теряются, а версия для сервера верна
  const was = contentOf(rule);
  const content = draft?.base ? rebase(contentOf(draft.base), draft.content, was) : was;
  const dirty = differs(was, content);
  useEffect(() => {
    if (dirty) view.setState({ draft: { id: rule.id, option } });
    else if (view.getState().draft?.option === option) dropDraft();
  }, [dirty, rule.id, option]);
  const words = useRuleWords([content, was]);
  // Прямая ссылка называет вид: #rule=…&view=scheme
  const place = useNav((s) => s.place);
  useLayoutEffect(() => {
    if (place.look) view.setState({ look: place.look, traceLook: place.look });
  }, [place]);
  const pending = usePending(rule.id);
  const fires = useQuery({ ...firesQuery(rule.id), enabled: can("listRuleFires") });
  const versions = useQuery({ ...versionsQuery(rule.id), enabled: can("listRuleVersions") });

  const edit = (next: RuleContent) => {
    clearError();
    view.setState({ kept: { ...draft, option, base: rule, content: next } });
  };
  const reset = () => {
    clearError();
    dropDraft();
  };
  const restore = (v: RuleVersion) => {
    const back = contentOf(v.rule);
    if (JSON.stringify(back) === JSON.stringify(was)) {
      toast(t("rules.history.same"));
      return;
    }
    clearError();
    view.setState({ kept: { option, base: rule, content: back, restored: v.number } });
    openTab({ type: "rule", id: rule.id }, "cfg");
    setPlan(true);
  };
  const undo = async (saved: Rule, to: RuleContent) => {
    const historyNote = await undoNote(rule.id);
    const res = await act(["rules"], () => putRule(rule.id, { ...to, historyNote }, ifMatch(saved.version)));
    if (res) toast(t("rules.undone"));
  };
  const submit = async () => {
    const version = versions.data?.find((v) => v.number === draft?.restored);
    const edited = version && JSON.stringify(contentOf(version.rule)) !== JSON.stringify(content);
    const body: RuleWrite = {
      ...content,
      ...(version && { historyNote: { code: "restore", params: { number: version.number, edited: !!edited } } }),
    };
    const saved = await save(() => putRule(rule.id, body, ifMatch(rule.version)));
    setPlan(false);
    if (!saved) return;
    dropDraft();
    toast(t("rules.applied", { name: saved.name }), { label: t("common.undo"), run: () => void undo(saved, was) });
  };

  const editable = can("putRule") && !pending;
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
  const whyNoRun = pending
    ? t("rules.why.pending")
    : broken
      ? t("rules.why.run")
      : !rule.enabled
        ? t("rules.why.off")
        : dirty
          ? t("rules.why.dirty")
          : null;
  return (
    <>
      <PageHead
        title={
          <span className="rl-h1" title={content.name}>
            <RuleIcon rule={rule} issues={problems} size={14} /> {content.name}
          </span>
        }
        sub={<Summary text={words.summary(content)} full={words.summary(content, true)} />}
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
            {can("runRule") && mayRun && !isScenario(rule) && (
              <Button
                small
                title={whyNoRun ?? t("rules.run.hint")}
                disabled={whyNoRun !== null}
                onClick={() => setDialog("run")}
              >
                {t("rules.run")}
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
        <div
          className="tabs"
          role="tablist"
          onKeyDown={(e) => {
            const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            if (!by || !(e.target instanceof HTMLElement)) return;
            e.preventDefault();
            const tabs = [...e.currentTarget.children];
            const next = tabs.at((tabs.findIndex((x) => x === e.target) + by) % tabs.length);
            if (!(next instanceof HTMLElement)) return;
            next.focus();
            next.click();
          }}
        >
          {TABS.filter((x) => x !== "runs" || can("listRuleFires"))
            .filter((x) => x !== "hist" || can("listRuleVersions"))
            .map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={id === tab}
                className={id === tab ? "tab on" : "tab"}
                onClick={() => openTab({ type: "rule", id: rule.id }, id)}
              >
                {t(`rules.tab.${id}`)}
                {(id === "runs" || id === "hist") && (
                  <>
                    {" "}
                    <span className="acc-tabcnt">{(id === "runs" ? fires : versions).data?.length ?? 0}</span>
                  </>
                )}
              </button>
            ))}
        </div>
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
        {tab === "cfg" && (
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
        {tab === "runs" && (
          <FiresTab
            rule={rule}
            fires={fires.data ?? []}
            words={words}
            whyNot={whyNoRun ?? (rule.logOnly ? t("rules.why.watch") : null)}
          />
        )}
        {tab === "pass" && (
          <fieldset disabled={!editable} style={{ display: "contents" }}>
            <PassportTab content={content} rule={rule} error={error} onChange={edit} />
          </fieldset>
        )}
        {tab === "hist" && (
          <HistoryTab
            name={rule.name}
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
    </>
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
