import { useT } from "../../core/i18n/I18n";
import { useAccess } from "./AccessProvider";
import { LevelSelect } from "./Controls";
import { notStopped, stopped } from "./issues";
import { effective, matters, rank, roleLevel, type Effective, type Target } from "./levels";
import type { AccessRole, User } from "./model";
import { useOneClass, useWords } from "./useWords";
import { SourceText } from "./Why";

interface Props {
  role: AccessRole;
  target: Target;
  cls: string;
  locked: boolean;
  onChange: (level: string) => void;
}
/** Уровень класса доступа: без исключения → исключение. */
export function ExceptionCell({ role, target, cls, locked, onChange }: Props) {
  const t = useT();
  const one = useOneClass();
  const words = useWords();
  const { world, state } = useAccess();
  const { rules, folders } = world;
  const own = role.objectAccess[target.id]?.[cls] ?? "";
  const plain = roleLevel(rules, folders, role, target, cls, true);
  const way = own && Math.sign(rank(rules, cls, own) - rank(rules, cls, plain.level));
  const weak = own ? notStopped(world, state, role, target, cls) : [];
  const cut = own ? stopped(world, state, role, target, cls) : [];
  const level = (u: User, plainRole?: string) =>
    words.level(cls, effective(world, state, u, target, cls, plainRole).level);
  const over = (u: User, e: Effective) => {
    const best = e.parts.find((p) => matters(rules, cls, e, p))?.role.name ?? "";
    return t("access.overBy", { login: u.login, level: words.level(cls, e.level), role: best });
  };
  const lines = (list: readonly User[], line: (u: User) => string) => list.slice(0, 8).map(line).join("\n");
  return (
    <>
      <div className="acc-exrow">
        <span className="acc-exf">{target.classes.length > 1 && one(cls)}</span>
        <span
          className="sub acc-exwo"
          title={t("access.withoutHint", {
            place:
              plain.from === "folder"
                ? t("access.folderNamed", { name: words.place(plain.folders[0] ?? "") })
                : t("access.fromDefault"),
          })}
        >
          {words.level(cls, plain.level)}{" "}
          <small>
            · <SourceText role={role} cls={cls} object={target.id} at={plain} short />
          </small>
        </span>
        <span className="acc-exarr">→</span>
        <LevelSelect
          cls={cls}
          value={own}
          label={t("access.exceptionFor", { name: target.name, cls: words.cls(cls) })}
          disabled={locked}
          unset={t("access.obj.inherit")}
          onChange={onChange}
        />
        {!own && <span className="acc-exdir" />}
        {way === 1 && (
          <span className="acc-exdir up" title={t("access.higher")}>
            ↑
          </span>
        )}
        {way === -1 && (
          <span className="acc-exdir dn" title={t("access.lower")}>
            ↓
          </span>
        )}
        {way === 0 && (
          <span className="acc-exdir eq" title={t("access.useless")}>
            =
          </span>
        )}
      </div>
      {weak.length > 0 && (
        <div className="acc-exov" title={lines(weak, (u) => over(u, effective(world, state, u, target, cls)))}>
          {t("access.notStopped", { n: weak.length })}
        </div>
      )}
      {cut.length > 0 && (
        <div className="acc-excut" title={lines(cut, (u) => `${u.login}: ${level(u, role.id)} → ${level(u)}`)}>
          {t("access.stopped", { n: cut.length })}
        </div>
      )}
    </>
  );
}
