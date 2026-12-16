import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { MaskWindow } from "../../ui/MaskWindow";
import { useAccess } from "./AccessProvider";
import type { User } from "./model";
import { allRoleIds, isPast } from "./people";
import { PickSearch, UserLine } from "./RoleWizardPick";
import { TermField } from "./Wizard";
import { type Ids } from "./Picks";

const MAX = 300;
type Filter = "all" | "none" | "ldap" | "local";
interface ListProps {
  pool: readonly User[];
  picked: Ids;
  onPick: (ids: Ids) => void;
  empty: string;
  /** Отбирать и по «Локальные» */
  local: boolean;
}
/** Люди с галочками: поиск и отборы. */
function UserPicker({ pool, picked, onPick, empty, local }: ListProps) {
  const t = useT();
  const { state } = useAccess();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const tests: Record<Filter, (u: User) => boolean> = {
    all: () => true,
    none: (u) => !allRoleIds(state, u).length,
    ldap: (u) => !!u.catalogId,
    local: (u) => !u.catalogId,
  };
  const labels: [Filter, string][] = [
    ["all", t("access.all")],
    ["none", t("access.groupFilter.noRoles")],
    ["ldap", "LDAP"],
    ...(local ? [["local", t("access.local")] as [Filter, string]] : []),
  ];
  const word = q.trim().toLowerCase();
  const found = pool.filter(
    (u) => tests[filter](u) && (!word || `${u.login}\n${u.name}\n${u.email}`.toLowerCase().includes(word)),
  );
  const all = found.length > 0 && found.every((u) => picked.has(u.id));
  const turn = (users: readonly User[], on: boolean) => {
    const next = new Set(picked);
    for (const { id } of users)
      if (on) next.add(id);
      else next.delete(id);
    onPick(next);
  };
  return (
    <>
      <PickSearch value={q} placeholder={t("access.user.findPick")} onChange={setQ} />
      <div className="acc-filts" style={{ marginBlockEnd: 8 }}>
        {labels.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={id === filter ? "acc-filt on" : "acc-filt"}
            aria-pressed={id === filter}
            onClick={() => setFilter(id)}
          >
            {label} <b>{pool.filter(tests[id]).length}</b>
          </button>
        ))}
      </div>
      <div className="acc-ad-h">
        <span className="sub">{t("access.found", { n: found.length })}</span>
        {found.length > 0 && (
          <button type="button" className="lk lk-act" onClick={() => turn(found, !all)}>
            {all ? t("access.pickNone") : t("access.pickFound", { n: found.length })}
          </button>
        )}
      </div>
      <div className="acc-ulist tall">
        {found.slice(0, MAX).map((u) => (
          <UserLine
            key={u.id}
            user={u}
            check={<input type="checkbox" checked={picked.has(u.id)} onChange={(e) => turn([u], e.target.checked)} />}
          />
        ))}
        {found.length > MAX && (
          <p className="sub" style={{ padding: "8px 0" }}>
            {t("access.firstShown", { n: MAX })}
          </p>
        )}
        {!found.length && <p className="sub">{pool.length ? t("common.nothing") : empty}</p>}
      </div>
    </>
  );
}

interface Props {
  title: string;
  pool: readonly User[];
  empty: string;
  /** Спросить срок роли */
  term?: boolean;
  note?: ReactNode;
  /** false — правка не прошла, окно остаётся */
  onDone: (ids: string[], until: string | null) => boolean;
  onClose: () => void;
}
/** «Добавить пользователей…» */
export function PickUsersDialog({ title, pool, empty, term = false, note, onDone, onClose }: Props) {
  const t = useT();
  const { feature } = useSystem();
  const { today } = useAccess();
  const [picked, setPicked] = useState<Ids>(new Set());
  const [until, setUntil] = useState("");
  const past = isPast(until, today);
  return (
    <MaskWindow
      title={title}
      size="m"
      esc
      onClose={onClose}
      foot={
        <DraftFoot
          n={picked.size}
          onClose={onClose}
          onDone={() => {
            if (!past && onDone([...picked], until || null)) onClose();
          }}
        />
      }
    >
      <UserPicker pool={pool} picked={picked} onPick={setPicked} empty={empty} local={!term} />
      {term && feature("accessRoleUntil") && (
        <TermField
          label={t("access.roleUntil")}
          value={until}
          error={past && t("access.datePast")}
          onChange={setUntil}
        />
      )}
      {note && (
        <p className="acc-hint" style={{ marginBlockStart: 12 }}>
          {note}
        </p>
      )}
    </MaskWindow>
  );
}

/** Подвал окна над людьми: «В черновик (3)». */
export function DraftFoot({ n, onClose, onDone }: { n: number; onClose: () => void; onDone: () => void }) {
  const t = useT();
  return (
    <>
      <Button onClick={onClose}>{t("common.cancel")}</Button>
      <Button primary disabled={!n} style={{ marginInlineStart: "auto" }} onClick={onDone}>
        {t("access.toDraftN", { n })}
      </Button>
    </>
  );
}
