import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { MaskWindow } from "../../ui/MaskWindow";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { assign, patchUsers, setRoleEnd, type Change } from "./edits";
import { roleOf, userOf, type User } from "./model";
import { allRoleIds, isPast } from "./people";
import { DraftFoot } from "./PickUsers";
import { useWords } from "./useWords";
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

/** Назначить роль выбранным. */
export function BulkAssign({ ids, roleId, onClose }: { ids: readonly string[]; roleId: string; onClose: () => void }) {
  const t = useT();
  const words = useWords();
  const { feature } = useSystem();
  const { state } = useAccess();
  const users = useUsers(ids);
  const role = roleOf(state, roleId);
  const have = users.filter((u) => u.roleIds.includes(roleId)).length;
  const viaGroup = users.filter((u) => allRoleIds(state, u).includes(roleId)).length - have;
  if (!role) return null;
  return (
    <TermDialog
      title={t("access.giveRoleTitle")}
      // Система без сроков назначений (с 0.77.0): роль — без срока
      label={feature("accessRoleUntil") ? t("access.roleUntil") : null}
      ids={ids}
      count={ids.length}
      make={(date) => assign(ids, roleId, date)}
      done={t("access.roleGivenTo", { n: ids.length })}
      onClose={onClose}
      above={
        <>
          <div className="wsec">{t("access.roleTitle", { name: role.name })}</div>
          <p className="sub">{words.rights(role)}</p>
        </>
      }
    >
      {have > 0 && <p className="acc-hint">{t("access.haveRole", { n: have })}</p>}
      {viaGroup > 0 && <p className="acc-hint">{t("access.haveViaGroup", { n: viaGroup })}</p>}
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
