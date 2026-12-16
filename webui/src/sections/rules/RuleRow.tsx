import type { ReactNode } from "react";
import { useIntl } from "react-intl";
import type { Rule, RuleFire } from "../../core/api/gen/contract.schemas";
import { usePending } from "../../core/deletion/deletion";
import { useT } from "../../core/i18n/I18n";
import { pageOption, parsePage } from "../../core/nav/rulesPage";
import { useSystem } from "../../core/kinds/SystemProvider";
import { ContextMenu } from "../../ui/ContextMenu";
import { Icon, type IconName } from "../../ui/Icon";
import { Menu, type MenuEntry } from "../../ui/Menu";
import { Marked } from "../../ui/Marked";
import { toast } from "../../ui/toasts";
import { isDetRule } from "../../form/detectors/detRule";
import { DetTag } from "./DetTag";
import { isMuted, modeOf, type RuleMode } from "./model";
import { useManyMenu } from "./useManyMenu";
import { useIdleNote, useTill } from "./idle";
import { useRuleActions } from "./useRuleActions";
import { creatable } from "./work/create";
import { useDeletable } from "./work/objects";
import { launchKind, launchWhy } from "./work/useRuns";
import { openDialog, toggleMark, usePage, useView } from "./view";

const MODE_ICON: Record<RuleMode, IconName> = { off: "circle-pause", watch: "eye", work: "circle-play" };

interface IconProps {
  rule: Rule;
  /** Что не так с правилом */
  issues: readonly string[];
  size?: number;
}
/** Состояние правила значком. */
export function RuleIcon({ rule, issues, size }: IconProps) {
  const t = useT();
  const bad = issues.length > 0;
  const label = bad ? t("rules.errorIs", { reason: issues.join("; ") }) : t(`rules.mode.${modeOf(rule)}`);
  return (
    <span className="rl-ic" role="img" aria-label={label} title={label}>
      <Icon name={bad ? "triangle-alert" : MODE_ICON[modeOf(rule)]} size={size ?? 18} />
    </span>
  );
}

/** Пункты меню правила: у строки списка и у кнопки «Ещё» карточки. */
export function useRuleMenu(
  rule: Rule,
  now: number,
  broken: boolean,
): { launch: MenuEntry[]; state: MenuEntry[]; more: MenuEntry[] } {
  const t = useT();
  const system = useSystem();
  const { can } = system;
  const { setMode, unmute } = useRuleActions();
  const { open } = usePage();
  const drafted = useView((s) => s.draft?.id === rule.id);
  const deletable = useDeletable(rule.start === "work");
  const mode = modeOf(rule);
  const { start } = rule;
  const to = (m: RuleMode, label: string): MenuEntry => ({
    id: m,
    label,
    onPick: () => {
      if (drafted) toast(t("rules.draftFirst"));
      else if (m !== "off" && broken) toast(t("rules.brokenOn"));
      else if (m === "work") openDialog({ type: "turnOn", id: rule.id });
      else void setMode([rule.id], m);
    },
  });
  const state: MenuEntry[] = can("updateRules")
    ? [
        ...(mode === "off" ? [to("work", t("rules.turnOn"))] : []),
        ...(mode === "watch" ? [to("work", t("rules.toWork"))] : []),
        ...(mode !== "off" ? [to("off", t("rules.turnOff"))] : []),
        // «Только журнал» сценарию не помогает: его запуски просто ждут
        ...(mode !== "watch" && start !== "work" && system.ruleField("logOnly")
          ? [to("watch", t("rules.toWatch"))]
          : []),
      ]
    : [];
  const more: MenuEntry[] = [
    // Приглушают уведомления; работу сценария приглушение не останавливает
    ...(can("updateRules") && (isMuted(rule, now) || (start !== "work" && system.ruleField("mute")))
      ? [
          isMuted(rule, now)
            ? { id: "unmute", label: t("rules.unmute"), onPick: () => void unmute([rule.id]) }
            : { id: "mute", label: t("rules.mute"), onPick: () => openDialog({ type: "mute", ids: [rule.id] }) },
        ]
      : []),
    ...((start === "work" ? creatable(system, "scenario").length > 0 : can("createRule"))
      ? [
          {
            id: "copy",
            label: t("rules.duplicate"),
            onPick: () =>
              open(
                start === "work"
                  ? { type: "newWork", what: "scenario", from: rule.id }
                  : { type: "new", start, from: rule.id },
              ),
          },
        ]
      : []),
    ...(can("deleteObjects") && deletable(rule)
      ? [
          { id: "gap", gap: true as const },
          {
            id: "delete",
            label: t("rules.delete"),
            danger: true,
            onPick: () => openDialog({ type: "delete", ids: [rule.id] }),
          },
        ]
      : []),
  ];
  const pending = usePending(rule.id) !== undefined;
  const whyNot = launchWhy(rule, { pending, broken, dirty: drafted, now });
  const launch: MenuEntry[] =
    start === "work" && launchKind(system)
      ? [
          {
            id: "launch",
            label: t("work.run.launch"),
            disabled: whyNot !== null,
            ...(whyNot && { hint: t(whyNot) }),
            onPick: () => openDialog({ type: "launch", id: rule.id }),
          },
        ]
      : [];
  return { launch, state, more };
}

/** Подпись пункта с местом под значок, как в меню дерева. */
export function MenuLabel({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <>
      <span className="tctx-ic">{icon}</span>
      <span className="tctx-lbl">{children}</span>
    </>
  );
}

/** Пункты, выровненные как в меню дерева. */
export const asTree = (items: readonly MenuEntry[]): MenuEntry[] =>
  items.map((item) => ("gap" in item ? item : { ...item, label: <MenuLabel>{item.label}</MenuLabel> }));

function DraftChip({ label }: { label: string }) {
  const t = useT();
  return (
    <span className="draft-chip rl-chip" title={t("rules.chip.tip")}>
      {label}
    </span>
  );
}
/** Новое правило: на сервере его ещё нет. */
export function NewRuleRow({ rule, issues }: Pick<IconProps, "rule" | "issues">) {
  const t = useT();
  const { page, open } = usePage();
  const option = useView((s) => s.draft?.option);
  const current = pageOption(page) === option;
  const openRule = () => open(parsePage(option));
  return (
    <div
      className={current ? "n on" : "n"}
      role="treeitem"
      aria-selected={current}
      tabIndex={0}
      onClick={openRule}
      onKeyDown={(e) => {
        if (e.key === "Enter") openRule();
      }}
    >
      <span className="tw" />
      <span className="n-chk rl-chk" />
      <span className={issues.length ? "ici rl-err" : "ici"}>
        <RuleIcon rule={rule} issues={issues} />
      </span>
      <span className="nm">{rule.name}</span>
      <DraftChip label={t("rules.chip.new")} />
      <span className="n-meta">
        <span className="n-cnt" />
        <span className="n-tail" />
        <span className="n-fav" />
        <span className="n-menu" />
      </span>
    </div>
  );
}

interface Props {
  rule: Rule;
  issues: readonly string[];
  fires: RuleFire[] | undefined;
  now: number;
  title: string;
  /** Слова поиска в шапке */
  q: string;
}
/** Правило в списке слева. */
export function RuleRow({ rule, issues, fires, now, title, q }: Props) {
  const t = useT();
  const intl = useIntl();
  const { page, open } = usePage();
  const marked = useView((s) => s.marked.has(rule.id));
  const pending = usePending(rule.id);
  const drafted = useView((s) => s.draft?.id === rule.id);
  const menu = useRuleMenu(rule, now, issues.length > 0);
  const muted = isMuted(rule, now);
  const till = useTill();
  const idle = useIdleNote(now)(rule);
  const current = page.type === "rule" && page.id === rule.id;
  const last = fires?.find((f) => f.by !== "test");
  const mode = modeOf(rule);
  const tip = [
    issues.length > 0 && `⚠ ${issues.join("; ")}`,
    pending && t("rules.deleting"),
    mode === "watch" && t("rules.watchTip"),
    idle,
    title,
  ];
  const openRule = () => open({ type: "rule", id: rule.id });
  const many = useManyMenu(rule.id);
  const items: MenuEntry[] = many ?? [
    ...(current
      ? []
      : [
          { id: "open", label: t("rules.open"), main: true, onPick: openRule },
          { id: "gap0", gap: true as const },
        ]),
    ...menu.launch,
    ...menu.state,
    ...menu.more,
  ];
  const rows = asTree(items);
  const cls = ["n", current && "on", idle && "rl-idle", pending && "pending", marked && "mark"];
  return (
    <ContextMenu
      items={rows}
      area={
        <div
          className={cls.filter(Boolean).join(" ")}
          role="treeitem"
          aria-selected={current}
          title={tip.filter(Boolean).join("\n")}
          tabIndex={0}
          onClick={openRule}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target === e.currentTarget) openRule();
          }}
        >
          <span className="tw" />
          <span
            className={marked ? "n-chk rl-chk on" : "n-chk rl-chk"}
            role="checkbox"
            aria-checked={marked}
            aria-label={t("rules.mark", { name: rule.name })}
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              toggleMark(rule.id);
            }}
            onKeyDown={(e) => {
              if (e.key !== " " && e.key !== "Enter") return;
              e.preventDefault();
              e.stopPropagation();
              toggleMark(rule.id);
            }}
          />
          <span className={issues.length ? "ici rl-err" : "ici"}>
            <RuleIcon rule={rule} issues={issues} />
          </span>
          <span className="nm">
            <Marked text={rule.name} q={q} />
          </span>
          {isDetRule(rule) && <DetTag rule={rule} />}
          {muted && (
            <span
              className="rl-mute"
              role="img"
              aria-label={t("rules.mutedNow")}
              title={t("rules.mutedTill", { till: till(rule.mute?.until ?? "") })}
            >
              <Icon name="bell-off" />
            </span>
          )}
          {pending && <span className="pending-chip">{t("delete.row", { n: Math.ceil(pending.leftMs / 1000) })}</span>}
          {drafted && <DraftChip label={t("rules.chip.draft")} />}
          <span className="n-meta">
            {last && (
              <span className="rl-last" title={t("rules.lastFire")}>
                {intl.formatTime(last.at)}
              </span>
            )}
            <span className="n-cnt">{fires?.length}</span>
            <span className="n-tail" />
            <span className="n-fav" aria-hidden="true" />
            <span
              style={{ display: "contents" }}
              onClick={(e) => {
                e.stopPropagation();
              }}
            >
              <Menu
                items={rows}
                button={
                  <button type="button" className="n-menu" aria-label={t("rules.actions", { name: rule.name })}>
                    <Icon name="ellipsis-vertical" size={16} />
                  </button>
                }
              />
            </span>
          </span>
        </div>
      }
    />
  );
}
