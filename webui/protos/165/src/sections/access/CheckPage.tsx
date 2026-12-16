import { useState } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Button } from "../../ui/Button";
import { useAccess } from "./AccessProvider";
import { DeleteGroup, DeleteRole } from "./Delete";
import { patchUsers } from "./edits";
import { useDropRoles } from "./useDropRoles";
import { flashAt } from "./flash";
import type { Issue } from "./issues";
import { groupOf, roleOf } from "./model";
import { Card, ListPage } from "./Page";
import { useGo } from "./useGo";
import { useIssues } from "./useIssues";
import { useAgo, useDate } from "./useWords";

type Row = Issue & { done: boolean; fresh: boolean };
const PARTS = ["user", "group", "role"] as const;

/** «Проверка»: что стоит прибрать. Решённое в черновике зачёркнуто, пока его не применили. */
export function CheckPage() {
  const t = useT();
  const { server } = useAccess();
  const now = useIssues();
  const before = useIssues(server);
  const has = (list: readonly Issue[], key: string) => list.some((x) => x.key === key);
  const rows: Row[] = [
    ...before.map((x) => ({ ...x, done: !has(now, x.key), fresh: false })),
    ...now.filter((x) => !has(before, x.key)).map((x) => ({ ...x, done: false, fresh: true })),
  ].sort((a, b) => b.severity - a.severity || Number(a.done) - Number(b.done));
  return (
    <ListPage at="check">
      {rows.length ? (
        <p className="acc-hint">{t("access.checkHint")}</p>
      ) : (
        <div className="nt ok">{t("access.checkOk")}</div>
      )}
      {PARTS.map((part) => {
        const list = rows.filter((x) => x.about === part);
        if (!list.length) return null;
        return (
          <Card key={part} title={t(`access.checkPart.${part}`, { n: list.filter((x) => !x.done).length })}>
            <div className="acc-issues">
              {list.map((x) => (
                <IssueRow key={x.key} row={x} />
              ))}
            </div>
          </Card>
        );
      })}
    </ListPage>
  );
}

function IssueRow({ row }: { row: Row }) {
  const t = useT();
  const go = useGo();
  const date = useDate();
  const ago = useAgo();
  const { can } = useSystem();
  const { state, change } = useAccess();
  const { drop, window: lastRole } = useDropRoles();
  const [deleting, setDeleting] = useState(false);
  const { fix, values } = row;
  const said = {
    ...values,
    ...(typeof values["date"] === "string" && { date: date(values["date"]) }),
    ...(typeof values["since"] === "string" && { when: ago(values["since"] || null) }),
  };
  const run = () => {
    if (fix?.do === "disable") change(patchUsers(fix.id, () => ({ enabled: false })));
    else if (fix?.do === "unassign") drop({ ids: [fix.id], roleIds: [fix.roleId ?? ""] });
    else setDeleting(true);
  };
  const role = deleting && fix?.do === "deleteRole" && roleOf(state, fix.id);
  const group = deleting && fix?.do === "deleteGroup" && groupOf(state, fix.id);
  const close = () => setDeleting(false);
  return (
    <div className={`acc-issue sev${row.severity}${row.done ? " done" : ""}`}>
      <span className="acc-issue-dot" />
      <button
        type="button"
        className="lk"
        onClick={() => {
          go(row.node, row.tab);
          if (row.flash) flashAt(row.flash);
        }}
      >
        {t(row.text, said)}
      </button>
      {row.done && <span className="acc-chip sm">{t("access.solved")}</span>}
      {row.fresh && <span className="acc-chip warn sm">{t("access.willAppear")}</span>}
      {fix && !row.done && can("applyAccess") && (
        <Button small onClick={run}>
          {t(`access.fix.${fix.do}`)}
        </Button>
      )}
      {lastRole}
      {role && <DeleteRole role={role} onClose={close} />}
      {group && <DeleteGroup group={group} onClose={close} />}
    </div>
  );
}
