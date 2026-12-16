import { Fragment } from "react";
import { pageOption } from "../../../core/nav/rulesPage";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { Card } from "../parts";
import { useLists, useScheduleRoles } from "../queries";
import { usePage, useView } from "../view";
import { usesOf } from "./uses";

/** «Где используется»; в окне — без ссылок. */
export function UsesCard({ id, links = false }: { id: string; links?: boolean }) {
  const t = useT();
  const { can } = useSystem();
  const { rules, modes } = useLists();
  const { roles, unread } = useScheduleRoles();
  const { open } = usePage();
  // Правка правила, которую ещё не применили, тоже считается
  const kept = useView((s) => s.kept);
  const now = rules.map((r) =>
    kept?.option === pageOption({ type: "rule", id: r.id }) ? { ...r, ...kept.content } : r,
  );
  const uses = usesOf(id, now, modes, roles);
  return (
    <Card title={t("rules.uses")}>
      {(["mode", "rule", "role"] as const).map((type) => {
        const list = uses.filter((u) => u.type === type);
        if (!list.length) return null;
        return (
          <div className="sch-use" key={type}>
            <b>{t(`rules.uses.${type}`)}</b>:{" "}
            {list.map((u, i) => (
              <Fragment key={u.id}>
                {i > 0 && ", "}
                {links && u.type !== "role" ? (
                  <button
                    type="button"
                    className="lk"
                    onClick={() => open(type === "mode" ? { type: "modes" } : { type: "rule", id: u.id })}
                  >
                    {u.name}
                  </button>
                ) : (
                  `«${u.name}»`
                )}
              </Fragment>
            ))}
          </div>
        );
      })}
      <p className="sub">
        {[
          !uses.length && !unread && t("rules.uses.none"),
          uses.some((u) => u.type !== "role") && t(can("getModes") ? "rules.uses.hint" : "rules.uses.hint.noModes"),
          uses.some((u) => u.type === "role") && t("access.role.sch.usesHint"),
          unread && t("access.role.sch.unread"),
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
    </Card>
  );
}
