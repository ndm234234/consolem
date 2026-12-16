import { useState } from "react";
import { keep, useKept } from "../../core/kept";
import { useT } from "../../core/i18n/I18n";
import { Button } from "../../ui/Button";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { TextField } from "./Controls";
import { patchRole } from "./edits";
import { LoginSchedule } from "./LoginSchedule";
import { equal, roleOf, type AccessRole } from "./model";
import { Card } from "./Page";
import type { Props } from "./RoleFunctions";
import { renameProblem } from "./roleName";
import "../../ui/block.css";
import "./role.css";

/** Имя, которое не годится: живёт до исправления или «Отменить», в черновик не идёт. */
const BAD_NAME = "acc:role.name";
// Запись, а не список: equal сравнивает списки без порядка, и обмен имени с комментарием прошёл бы незаметно
const same = ({ name, comment, loginSchedule, scheduleId }: AccessRole) => ({
  name,
  comment,
  loginSchedule,
  scheduleId,
});

/** «Роль»: имя, комментарий и расписание входа. Поля открыты сразу, имя и комментарий уходят в черновик с поля. */
export function RoleCard({ role, locked }: Props) {
  const t = useT();
  const { state, server, change } = useAccess();
  const [name, setName] = useKept<string | null>(BAD_NAME, null, role.id);
  const [comment, setComment] = useState<string | null>(null);
  const was = roleOf(server, role.id);
  const why = name === null ? null : renameProblem(state, role.id, name);
  const put = (patch: Partial<AccessRole>) => change(patchRole(role.id, () => patch));
  const saveName = () => {
    if (name === null || why) return;
    setName(null);
    if (name.trim() !== role.name) put({ name: name.trim() });
  };
  const saveComment = () => {
    setComment(null);
    if (comment !== null && comment.trim() !== role.comment) put({ comment: comment.trim() });
  };
  const changed = !!was && !equal(same(was), same(role));
  const undo = () => {
    keep(BAD_NAME, null, role.id);
    if (!was || !changed) return;
    // Прежнее имя тем временем могли дать другой роли
    const taken = renameProblem(state, role.id, was.name);
    if (taken) toast(t(taken));
    put({
      ...(!taken && { name: was.name }),
      comment: was.comment,
      loginSchedule: was.loginSchedule,
      scheduleId: was.scheduleId ?? null,
    });
  };
  return (
    <Card
      title={t("access.role.card")}
      head={
        <span className="blk-acts">
          {changed && <span className="blk-plan">{t("block.inPlan")}</span>}
          {was && !locked && (changed || !!why) && (
            <Button small title={t("access.role.undoHint")} onClick={undo}>
              {t("common.undo")}
            </Button>
          )}
        </span>
      }
    >
      <div className="role-card">
        <div className="g role-card-f">
          <div onBlur={saveName} onKeyDown={(e) => e.key === "Enter" && saveName()}>
            <TextField
              label={t("access.roleName")}
              value={name ?? role.name}
              error={why && t(why)}
              disabled={locked}
              onChange={setName}
            />
          </div>
          <div onBlur={saveComment} onKeyDown={(e) => e.key === "Enter" && saveComment()}>
            <TextField
              label={t("access.comment")}
              value={comment ?? role.comment}
              disabled={locked}
              onChange={setComment}
            />
          </div>
          <LoginSchedule role={role} disabled={locked} onChange={put} />
        </div>
      </div>
    </Card>
  );
}
