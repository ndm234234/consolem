import type { ReactNode } from "react";
import { useDomainChoice } from "../../core/domain/domain";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { useAccess } from "./AccessProvider";
import { depthText } from "./depth";
import { byDefault } from "./levels";
import { equal, groupOf, roleOf, userOf, type AccessRole } from "./model";
import { letsIn } from "./people";
import { cardText } from "./plan";
import { CAMERAS, wizardFolders } from "./roleBase";
import { receivers, type Who } from "./roleWho";
import { useBaseRights, useHidden } from "./useBaseRights";
import { useRich } from "./useRich";
import { useLabel, useWords } from "./useWords";

/** Откуда права новой роли: «Заполнено по роли «Оператор», изменено вручную». */
export function useBaseText(role: AccessRole, base: string): string {
  const t = useT();
  const label = useLabel();
  const { state } = useAccess();
  const start = useBaseRights()(base);
  const rights = (r: AccessRole) => [r.global, r.kindAccess, r.folderAccess, r.objectAccess];
  const edited = !equal(rights(start), rights(role));
  const [, what, id = ""] = /^(role|tpl):(.*)$/.exec(base) ?? [];
  if (!what) return t(edited ? "access.base.byHand" : "access.base.blank");
  const text =
    what === "role"
      ? t("access.base.role", { name: roleOf(state, id)?.name ?? id })
      : t("access.base.template", { name: label("template", id) });
  return edited ? `${text}, ${t("access.base.edited")}` : text;
}

/** «Ещё 4 папки и 4 исключения из роли «Оператор»»: что копия несёт сверх шага «Права». null — нечего назвать. */
export function useMoreText(role: AccessRole, base: string): string | null {
  const t = useT();
  const { state } = useAccess();
  const { folders, objects } = useHidden(role);
  if (!folders && !objects) return null;
  const from = base.startsWith("role:") ? roleOf(state, base.slice(5)) : undefined;
  return from
    ? t("access.role.copy.more", { folders, objects, name: from.name })
    : t("access.role.copy.moreOwn", { folders, objects });
}
/** Глубина архива и запреты, которые взяла копия: на шаге «Права» их нет. */
function useLimits({ global: { depth, restr } }: AccessRole): string {
  const t = useT();
  const label = useLabel();
  const { feature } = useSystem();
  const bans = Object.entries(restr).flatMap(([code, on]) => (on ? [label("restriction", code)] : []));
  return [
    ...(feature("accessDepth") && depth ? [t("access.role.copy.depth", { depth: depthText(depth, t) })] : []),
    ...(feature("accessRestrictions") ? bans : []),
  ].join(", ");
}

const SHOWN = 15;
/** Кому назначить: строками плана. */
function useWho(who: Who, name: string): ReactNode[] {
  const t = useT();
  const rich = useRich();
  const words = useWords();
  const { state } = useAccess();
  const until = who.until ? ` ${t("access.until", { date: words.date(who.until) })}` : "";
  const list = (items: ReactNode[]) => items.flatMap((x, i) => (i ? [", ", x] : [x]));
  if (who.mode === "none") return [t("access.review.nobody")];
  if (who.mode === "new") {
    const { login, email, enabled, expires } = who.user;
    const userName = who.user.name.trim();
    const about = [
      (userName && ` (${userName})`) + (email.trim() && `, ${email.trim()}`),
      t(enabled ? "access.review.on" : "access.review.off"),
      expires && t("access.review.until", { date: words.date(expires) }),
      t("access.review.password"),
    ];
    const [first, ...rest] = about;
    return [
      rich("access.review.user", { login, about: [first, ...rest.filter(Boolean)].join(", ") }),
      rich("access.review.give", { name, login, until }),
    ];
  }
  const groups = who.groupIds.flatMap((id) => groupOf(state, id) ?? []);
  const users = who.userIds.flatMap((id) => userOf(state, id) ?? []);
  const groupText = groups.map((g) =>
    rich("access.review.group", {
      name: g.name,
      n: g.memberIds.length,
      until: g.rolesUntil ? `, ${t("access.review.groupUntil", { date: words.date(g.rolesUntil) })}` : "",
    }),
  );
  const userText = list(users.slice(0, SHOWN).map((u) => <b key={u.id}>{u.login}</b>));
  return [
    ...(groups.length ? [rich("access.review.groups", { list: list(groupText) })] : []),
    ...(users.length
      ? [
          <>
            {rich("access.review.users", { until, list: userText })}
            {users.length > SHOWN && ` ${t("access.more", { n: users.length - SHOWN })}`}
          </>,
        ]
      : []),
    t("access.who.total", { n: receivers(state, who) }),
  ];
}

export function RoleWizardReview({ role, base, who }: { role: AccessRole; base: string; who: Who }) {
  const t = useT();
  const words = useWords();
  const domain = useDomainChoice();
  const { state, world } = useAccess();
  const name = role.name.trim();
  const from = useBaseText(role, base);
  const people = useWho(who, name);
  const more = useMoreText(role, base);
  const limits = useLimits(role);
  const level = (code: string | null) => words.level(CAMERAS, code).toLowerCase();
  // Те же папки, что на шаге «Права»; остальные считает строка «Ещё…»
  const shown = new Set(wizardFolders(world.folders, domain).map((f) => f.id));
  const folders = Object.entries(role.folderAccess).flatMap(([id, levels]) =>
    shown.has(id) && levels[CAMERAS] ? [`«${words.placeOf(id)}» — ${level(levels[CAMERAS])}`] : [],
  );
  const steps: ReactNode[] = [
    t("access.review.role", { card: cardText({ ...role, name, comment: role.comment.trim() }, state, words) }),
    ...people,
    t("access.review.base", { text: from.charAt(0).toLowerCase() + from.slice(1) }),
    t("access.review.rights", { list: words.rights(role), level: level(byDefault(world.rules, role, CAMERAS)) }),
    ...(folders.length || !more
      ? [t("access.review.folders", { list: folders.join(", ") || t("access.review.noFolders") })]
      : []),
    ...(more ? [more] : []),
    ...(limits ? [t("access.role.copy.limits", { list: limits })] : []),
  ];
  return (
    <>
      {!letsIn(role) && (
        <div className="nt err">{t(who.mode === "new" ? "access.review.noLogin" : "access.noLoginRight")}</div>
      )}
      {who.mode === "new" && !who.user.enabled && <div className="nt">{t("access.warn.madeOff")}</div>}
      <p className="acc-hint">{t("access.toDraftHint")}</p>
      <ol className="acc-plan">
        {steps.map((text, i) => (
          <li key={i}>{text}</li>
        ))}
      </ol>
    </>
  );
}
