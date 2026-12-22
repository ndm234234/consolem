import { useT } from "../../core/i18n/I18n";
import { useProblemText } from "../../core/i18n/useProblemText";
import { useShift } from "../../ui/useShift";
import { useAccess } from "./AccessProvider";
import { ExceptionCell } from "./ExceptionCell";
import { reveal, useFlashKey } from "./flash";
import { TargetIcon } from "./Ici";
import { notStopped } from "./issues";
import type { LevelEdit } from "./edits";
import { equal, roleOf, type AccessRole } from "./model";
import type { TreeRow } from "./objectTree";
import { useObjectKind } from "./useObjectKind";
import { useWords } from "./useWords";

interface Props {
  role: AccessRole;
  row: TreeRow;
  locked: boolean;
  picked: boolean;
  /** Что изменилось вместе с камерой */
  along: readonly (LevelEdit & { name: string })[];
  onPick: (on: boolean, shift: boolean) => void;
  onLevel: (cls: string, level: string) => void;
  onDrop: () => void;
  onLike: () => void;
  onUndo: () => void;
}
/** Объект прав в дереве роли: уровень без исключения и само исключение. */
export function ObjectRow({ role, row, locked, picked, along, onPick, onLevel, onDrop, onLike, onUndo }: Props) {
  const t = useT();
  const words = useWords();
  const why = useProblemText();
  const shift = useShift();
  const { target, depth, context } = row;
  const { name } = useObjectKind()(target);
  const { server, world, state, failed } = useAccess();
  const key = useFlashKey();
  const own = role.objectAccess[target.id];
  const isWeak = () => target.classes.some((c) => own?.[c] && notStopped(world, state, role, target, c).length);
  const flash = key === `obj|${role.id}|${target.id}` || (key === `weak|${role.id}` && isWeak());
  const edited = !equal(roleOf(server, role.id)?.objectAccess[target.id], own);
  const lost = failed.find((x) => x.roleId === role.id && x.objectId === target.id);
  return (
    <tr
      className={[edited && "chg", flash && "acc-flash", context && "obj-context"].filter(Boolean).join(" ")}
      ref={flash ? reveal : undefined}
    >
      {!locked && (
        <td className="acc-ck">
          {/* Строка стоит здесь ради того, что под ней: отбор её не нашёл, и отметить её нельзя */}
          {!context && (
            <input
              type="checkbox"
              className="acc-rowchk"
              aria-label={t("access.obj.pick", { name: target.name })}
              checked={picked}
              onChange={(e) => onPick(e.target.checked, shift.held(e.nativeEvent))}
              onKeyUp={shift.onKeyUp}
            />
          )}
        </td>
      )}
      <td className="acc-cam" style={{ paddingInlineStart: depth * 18 + 26 }}>
        <TargetIcon target={target} />
        {` ${target.short ? `${target.short}. ` : ""}${target.name}`}
        <small className="acc-cmt">{name}</small>
        {!locked && (
          <div className="obj-act">
            <button type="button" className="lk lk-act" data-tip={t("access.obj.likeHint")} onClick={onLike}>
              {t("access.obj.like")}
            </button>
            {own && (
              <button type="button" className="lk lk-act" data-tip={t("access.dropExceptionHint")} onClick={onDrop}>
                {t("access.drop")}
              </button>
            )}
          </div>
        )}
        {!lost && target.server?.offline && <small className="obj-lost">{t("access.obj.offline")}</small>}
        {lost && <small className="obj-lost">{t("access.obj.lost", { why: why(lost) })}</small>}
      </td>
      <td className="acc-ex">
        {target.classes.map((cls) => (
          <ExceptionCell
            key={cls}
            role={role}
            target={target}
            cls={cls}
            locked={locked}
            onChange={(level) => onLevel(cls, level)}
          />
        ))}
        {along.length > 0 && (
          <div className="nt obj-along" role="status">
            {t("access.obj.along", {
              list: along
                .map((e) =>
                  t("access.obj.alongItem", {
                    what: e.object === target.id ? words.cls(e.cls) : `«${e.name}»`,
                    level: e.level ? words.level(e.cls, e.level) : t("access.noException"),
                  }),
                )
                .join("; "),
            })}{" "}
            <button type="button" className="lk lk-act" onClick={onUndo}>
              {t("access.obj.undo")}
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}
