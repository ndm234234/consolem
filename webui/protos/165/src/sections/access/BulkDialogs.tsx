import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { MaskWindow } from "../../ui/MaskWindow";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { Labeled } from "./Controls";
import { holdersOf, isFixed, moveRole, needsPassword } from "./dropRoles";
import { assign, patchUsers, setRoleEnd, toggle, together, type Change } from "./edits";
import { roleOf, userOf, type User } from "./model";
import { allRoleIds, isPast } from "./people";
import { DraftFoot } from "./PickUsers";
import { RolePicks } from "./RolePicks";
import type { Drop } from "./useDropRoles";
import { TermField } from "./Wizard";

interface TermProps {
  title: string;
  /** Подпись срока; нет — срока не спрашивают */
  label: string | null;
  count: number;
  ids: readonly string[];
  make: (date: string | null) => Change;
  done: string;
  onClose: () => void;
  /** Над сроком */
  above?: ReactNode;
  children?: ReactNode;
}
function TermDialog({ title, label, count, ids, make, done, onClose, above, children }: TermProps) {
  const t = useT();
  const { today, change } = useAccess();
  const [date, setDate] = useState("");
  const past = isPast(date, today);
  return (
    <MaskWindow
      title={title}
      size="m"
      esc
      onClose={onClose}
      foot={
        <DraftFoot
          n={count}
          onClose={onClose}
          onDone={() => {
            if (past || !change(make(date || null))) return;
            onClose();
            toast(done);
          }}
        />
      }
    >
      <p className="acc-hint">{t("access.pickedUsers", { n: ids.length })}</p>
      {above}
      {label !== null && (
        <TermField label={label} value={date} error={past && t("access.datePast")} onChange={setDate} />
      )}
      {children}
    </MaskWindow>
  );
}

const useUsers = (ids: readonly string[]): User[] => {
  const { state } = useAccess();
  return ids.flatMap((id) => userOf(state, id) ?? []);
};

/** Назначить роли выбранным: одну или несколько, с одним сроком. */
export function BulkAssign({ ids, onClose }: { ids: readonly string[]; onClose: () => void }) {
  const t = useT();
  const { feature } = useSystem();
  const { state } = useAccess();
  const users = useUsers(ids);
  const [roleIds, setRoleIds] = useState<readonly string[]>([]);
  const until = feature("accessRoleUntil");
  const have = (id: string) => users.filter((u) => u.roleIds.includes(id)).length;
  return (
    <TermDialog
      title={t("access.give.title")}
      // Система без сроков назначений (с 0.77.0): роль — без срока
      label={until ? t(roleIds.length > 1 ? "access.rolesUntil" : "access.roleUntil") : null}
      ids={ids}
      count={roleIds.length ? ids.length : 0}
      make={(date) => together(...roleIds.map((id) => assign(ids, id, date)))}
      done={
        needsPassword(state, ids, roleIds)
          ? t("access.password.notAdmin")
          : t("access.give.done", { roles: roleIds.length, n: ids.length })
      }
      onClose={onClose}
      above={
        <RolePicks
          value={roleIds}
          onToggle={(id, on) => setRoleIds(toggle(roleIds, id, on))}
          note={(r) => (have(r.id) ? t("access.alreadyIn", { n: have(r.id), total: ids.length }) : undefined)}
        />
      }
    >
      {until && roleIds.some(have) && <p className="acc-hint">{t("access.give.newEnd")}</p>}
    </TermDialog>
  );
}

interface DropProps {
  ids: readonly string[];
  drop: (what: Drop) => void;
  onClose: () => void;
}
/** Снять роли с выбранных. Роль от группы снимают у группы. */
export function BulkDrop({ ids, drop, onClose }: DropProps) {
  const t = useT();
  const { state } = useAccess();
  const users = useUsers(ids);
  const [roleIds, setRoleIds] = useState<readonly string[]>([]);
  const held = (id: string) => holdersOf(state, ids, [id]).length;
  const viaGroup = (id: string) =>
    users.filter((u) => !u.roleIds.includes(id) && allRoleIds(state, u).includes(id)).length;
  const fixed = (id: string) => users.some((u) => u.roleIds.includes(id) && isFixed(state, u, id));
  const roles = state.roles.filter((r) => users.some((u) => allRoleIds(state, u).includes(r.id)));
  const touched = holdersOf(state, ids, roleIds).length;
  return (
    <MaskWindow
      title={t("access.drop.title")}
      size="m"
      esc
      onClose={onClose}
      foot={
        <DraftFoot
          n={touched}
          onClose={onClose}
          onDone={() => {
            onClose();
            drop({
              ids,
              roleIds,
              onDone: () => toast(t("access.drop.done", { roles: roleIds.length, n: touched })),
            });
          }}
        />
      }
    >
      <p className="acc-hint">{t("access.pickedUsers", { n: ids.length })}</p>
      {roles.length ? (
        <RolePicks
          value={roleIds}
          roles={roles}
          onToggle={(id, on) => setRoleIds(toggle(roleIds, id, on))}
          note={(r) =>
            [
              t("access.heldOf", { n: held(r.id), total: ids.length }),
              viaGroup(r.id) && t("access.heldVia", { n: viaGroup(r.id) }),
            ]
              .filter(Boolean)
              .join(" ")
          }
          off={(r) =>
            held(r.id)
              ? undefined
              : fixed(r.id)
                ? t("access.builtin.keepRole")
                : t("access.heldVia", { n: viaGroup(r.id) }).replace(/^· /, "")
          }
        />
      ) : (
        <p className="sub">{t("access.pickedNoRoles")}</p>
      )}
    </MaskWindow>
  );
}

/** Сменить роль выбранным: прежнюю снять, новую назначить с новым сроком. Прежняя не названа — её выбирают. */
export function BulkMove({ ids, roleId, onClose }: { ids: readonly string[]; roleId?: string; onClose: () => void }) {
  const t = useT();
  const { feature } = useSystem();
  const { state, admin } = useAccess();
  const counted = state.roles
    .map((r) => [r, holdersOf(state, ids, [r.id]).map((u) => u.id)] as const)
    .filter(([, who]) => who.length);
  const [from, setFrom] = useState(roleId ?? counted[0]?.[0].id ?? "");
  const [to, setTo] = useState("");
  const who = counted.find(([r]) => r.id === from)?.[1] ?? [];
  const have = who.filter((id) => userOf(state, id)?.roleIds.includes(to)).length;
  if (!counted.length)
    return (
      <TermDialog
        title={t("access.move.title")}
        label={null}
        ids={ids}
        count={0}
        make={() => together()}
        done=""
        onClose={onClose}
        above={<p className="sub">{t("access.pickedNoRoles")}</p>}
      />
    );
  return (
    <TermDialog
      title={t("access.move.title")}
      label={feature("accessRoleUntil") ? t("access.roleUntil") : null}
      ids={ids}
      count={to ? who.length : 0}
      make={(date) => moveRole(ids, from, to, date)}
      done={needsPassword(state, who, [to]) ? t("access.password.notAdmin") : t("access.move.done", { n: who.length })}
      onClose={onClose}
      above={
        <div className="g acc-move">
          <Labeled label={t("access.move.from")}>
            {(id) => (
              <select
                id={id}
                value={from}
                disabled={roleId !== undefined}
                onChange={(e) => {
                  setFrom(e.target.value);
                  if (e.target.value === to) setTo("");
                }}
              >
                {counted.map(([r, { length: n }]) => (
                  <option key={r.id} value={r.id}>
                    {t("access.roleHeldBy", { name: r.name, n, total: ids.length })}
                  </option>
                ))}
              </select>
            )}
          </Labeled>
          <Labeled label={t("access.move.to")}>
            {(id) => (
              <select id={id} value={to} onChange={(e) => setTo(e.target.value)}>
                <option value="">{t("access.lastRole.pickRole")}</option>
                {state.roles
                  .filter((r) => r.id !== from && (admin || !r.global.unr))
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </select>
            )}
          </Labeled>
        </div>
      }
    >
      <p className="acc-hint">{t("access.move.hint", { n: who.length, total: ids.length })}</p>
      {feature("accessRoleUntil") && have > 0 && <p className="acc-hint">{t("access.give.newEnd")}</p>}
    </TermDialog>
  );
}

/** Срок роли выбранным. Роль не названа — её выбирают. */
export function BulkTerm({ ids, roleId, onClose }: { ids: readonly string[]; roleId?: string; onClose: () => void }) {
  const t = useT();
  const { state } = useAccess();
  const users = useUsers(ids);
  const counted = state.roles
    .map((r) => [r, users.filter((u) => u.roleIds.includes(r.id)).length] as const)
    .filter(([, n]) => n);
  const [picked, setPicked] = useState(roleId ?? counted[0]?.[0].id ?? "");
  const count = counted.find(([r]) => r.id === picked)?.[1] ?? 0;
  const viaGroup = users.filter((u) => !u.roleIds.includes(picked) && allRoleIds(state, u).includes(picked)).length;
  const role = roleId !== undefined && roleOf(state, roleId);
  return (
    <TermDialog
      title={t("access.roleTermTitle")}
      label={counted.length ? t("access.roleUntil") : null}
      ids={ids}
      count={count}
      make={(date) => setRoleEnd(ids, picked, date)}
      done={t("access.roleTermDone", { n: count })}
      onClose={onClose}
      above={
        role ? (
          <div className="wsec">{t("access.roleTitle", { name: role.name })}</div>
        ) : counted.length ? (
          <>
            <div className="wsec">{t("access.role")}</div>
            <select aria-label={t("access.role")} value={picked} onChange={(e) => setPicked(e.target.value)}>
              {counted.map(([r, n]) => (
                <option key={r.id} value={r.id}>
                  {t("access.roleHeldBy", { name: r.name, n, total: ids.length })}
                </option>
              ))}
            </select>
          </>
        ) : (
          <p className="sub">{t("access.pickedNoRoles")}</p>
        )
      }
    >
      {counted.length > 0 && (
        <p className="acc-hint">
          {t("access.roleTermHint", { n: count, total: ids.length }) +
            (viaGroup ? `. ${t("access.roleTermVia", { n: viaGroup })}` : "")}
        </p>
      )}
    </TermDialog>
  );
}

/** Срок учётной записи выбранным. */
export function BulkExpires({ ids, onClose }: { ids: readonly string[]; onClose: () => void }) {
  const t = useT();
  return (
    <TermDialog
      title={t("access.accountTermTitle")}
      label={t("access.accountUntil")}
      ids={ids}
      count={ids.length}
      make={(expiresDate) => patchUsers(ids, () => ({ expiresDate }))}
      done={t("access.accountTermDone", { n: ids.length })}
      onClose={onClose}
    />
  );
}
