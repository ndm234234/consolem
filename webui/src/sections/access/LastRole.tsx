import "./role.css";
import "./user.css";
import { useId, useState } from "react";
import { scheduleDelete } from "../../core/deletion/deletion";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Confirm } from "../../ui/Confirm";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { bareAfter, holdersOf, needsPassword, takeAndDelete, takeRoles } from "./dropRoles";
import { assign, together } from "./edits";
import { userOf } from "./model";
import { isPast } from "./people";
import type { Drop } from "./useDropRoles";
import { useWords } from "./useWords";
import { someOf } from "./words";

const NAMED = 5;
type Way = "leave" | "give" | "delete";
/** Снимают последнюю роль: что сделать с теми, кто останется без ролей. По умолчанию — оставить без ролей. */
export function LastRole({ what, onClose }: { what: Drop; onClose: () => void }) {
  const t = useT();
  const words = useWords();
  const group = useId();
  const { feature } = useSystem();
  const { state, today, admin, change } = useAccess();
  const [way, setWay] = useState<Way>("leave");
  const [to, setTo] = useState("");
  const [until, setUntil] = useState("");
  const [typed, setTyped] = useState("");
  const { ids, roleIds } = what;
  const bare = bareAfter(state, ids, roleIds);
  const bareIds = bare.map((u) => u.id);
  const others = holdersOf(state, ids, roleIds).length - bare.length;
  const synced = bare.filter((u) => u.catalogId).length;
  const n = bare.length;
  const one = n === 1 ? bare[0] : undefined;
  const past = isPast(until, today);
  const counted = typed.trim() === String(n);
  const off = !n
    ? undefined
    : way === "give"
      ? !to
        ? t("access.lastRole.pickRole")
        : past
          ? t("access.datePast")
          : undefined
      : way === "delete" && !counted
        ? t("access.lastRole.count")
        : undefined;
  const remove = () => {
    let after = state;
    const done = change((s) => {
      after = takeAndDelete(ids, roleIds, bareIds)(s);
      return after;
    });
    const kept = bareIds.filter((id) => userOf(after, id)).length;
    if (done && kept) toast(t("access.lastRole.kept", { n: kept }));
  };
  const run = () => {
    if (n && way === "delete") scheduleDelete(bareIds, one ? one.login : t("access.nUsers", { n }), remove);
    else if (!n || way === "leave") {
      if (change(takeRoles(ids, roleIds))) what.onDone?.();
    } else if (change(together(takeRoles(ids, roleIds), assign(bareIds, to, until || null)))) {
      toast(t(needsPassword(state, bareIds, [to]) ? "access.password.notAdmin" : "access.move.done", { n }));
    }
  };
  const choice = (id: Way, text: string) => (
    <label className="acc-chk">
      <input type="radio" name={group} checked={way === id} onChange={() => setWay(id)} /> {text}
    </label>
  );
  return (
    <Confirm
      title={
        !n
          ? t("access.drop.title")
          : one
            ? t("access.lastRole.titleOne", { login: one.login })
            : t("access.lastRole.titleMany", { n })
      }
      action={t(
        n && way === "give"
          ? "access.move.title"
          : n && way === "delete"
            ? "delete.action"
            : roleIds.length > 1
              ? "access.drop.title"
              : "access.dropRole",
      )}
      danger={n > 0 && way === "delete"}
      off={off}
      onClose={onClose}
      onConfirm={run}
    >
      {n ? (
        <div className="role-del">
          <p>{t("access.lastRole.note")}</p>
          {!one && (
            <p>
              {t("access.lastRole.who", {
                list: someOf(
                  bare.map((u) => u.login),
                  words,
                  NAMED,
                ),
              })}
            </p>
          )}
          {others > 0 && <p className="sub">{t("access.lastRole.others", { n: others })}</p>}
          <div className="role-del-what" role="radiogroup" aria-label={t("access.lastRole.what")}>
            {choice("leave", t("access.lastRole.leave"))}
            {choice("give", t("access.lastRole.give"))}
            <div className="acc-last-f">
              <select
                aria-label={t("access.lastRole.newRole")}
                value={to}
                disabled={way !== "give"}
                onChange={(e) => setTo(e.target.value)}
              >
                <option value="">{t("access.lastRole.pickRole")}</option>
                {state.roles
                  .filter((r) => !roleIds.includes(r.id) && (admin || !r.global.unr))
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </select>
              {feature("accessRoleUntil") && (
                <label>
                  {t("access.roleUntil")}
                  <input
                    type="date"
                    value={until}
                    disabled={way !== "give"}
                    title={t("access.emptyForever")}
                    onChange={(e) => setUntil(e.target.value)}
                  />
                </label>
              )}
            </div>
            {choice("delete", t("access.lastRole.delete", { n }))}
            <div className="acc-last-f">
              <label>
                <span>
                  {t("access.lastRole.count")}: <b>{n}</b>
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={typed}
                  disabled={way !== "delete"}
                  onChange={(e) => setTyped(e.target.value)}
                />
              </label>
            </div>
          </div>
          {synced > 0 && (
            <p className="sub">{one ? t("access.lastRole.ldapOne") : t("access.lastRole.ldap", { n: synced })}</p>
          )}
          <p className="sub">{t("access.role.delete.draft")}</p>
        </div>
      ) : (
        <p>{t("access.lastRole.none")}</p>
      )}
    </Confirm>
  );
}
