import { Fragment } from "react";
import { useIntl } from "react-intl";
import { useT } from "../../../core/i18n/I18n";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { GROUPS, type Finding } from "../audit";
import { useTill } from "../idle";
import { useAudit } from "../useAudit";
import { usePage } from "../view";
import { useWorkFindings } from "../work/issues";
import { useWork } from "../work/data";

/** «Проверка правил»: замечания по всему разделу. */
export function CheckDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const intl = useIntl();
  const till = useTill();
  const { total, found } = useAudit();
  const { open } = usePage();
  const works = useWorkFindings();
  const { ready } = useWork();
  const what = ({ code, rule, values }: Finding) =>
    t(`rules.find.${code}.what`, {
      since:
        code === "mute" && rule.mute?.since
          ? till(rule.mute.since)
          : intl.formatDate(rule.logOnlySince ?? undefined, { day: "2-digit", month: "2-digit" }),
      till: rule.mute ? till(rule.mute.until) : "",
      by: [rule.mute?.by, rule.mute?.reason].filter(Boolean).join(": "),
      ...values,
    });
  const link = (id: string, label: string, type: "rule" | "scenario" = "rule") => (
    <button
      type="button"
      className="lk"
      onClick={() => {
        onClose();
        open({ type, id });
      }}
    >
      {label}
    </button>
  );
  return (
    <Dialog
      wide
      title={t("rules.check")}
      onClose={onClose}
      foot={<Button onClick={onClose}>{t("common.close")}</Button>}
    >
      <p>
        <b>{t("rules.check.sum", { n: total + ready.scenarios.length, found: found.length + works.length })}</b>
      </p>
      {found.length + works.length > 0 && (
        <table className="bk-table rl-audit">
          <thead>
            <tr>
              <th>Правило или сценарий</th>
              <th>{t("rules.check.what")}</th>
              <th>{t("rules.check.todo")}</th>
            </tr>
          </thead>
          <tbody>
            {GROUPS.map((group) => {
              const list = found.filter((f) => f.group === group);
              const mine = works.filter((f) => f.group === group);
              if (!list.length && !mine.length) return null;
              return (
                <Fragment key={group}>
                  <tr className="rl-ag">
                    <td colSpan={3}>{t(`rules.find.${group}`, { n: list.length + mine.length })}</td>
                  </tr>
                  {list.map((f, i) => (
                    <tr key={i}>
                      <td>{link(f.rule.id, f.rule.name)}</td>
                      <td>{what(f)}</td>
                      <td>
                        {t(`rules.find.${f.code}.todo`, f.values)}
                        {f.others.map((r) => (
                          <Fragment key={r.id}> {link(r.id, t("rules.check.open", { name: r.name }))}</Fragment>
                        ))}
                      </td>
                    </tr>
                  ))}
                  {mine.map((f, i) => (
                    <tr key={`w${i}`}>
                      <td>{link(f.scenario.id, f.scenario.name, "scenario")}</td>
                      <td>{f.what}</td>
                      <td>{f.todo}</td>
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="sub">{t("rules.check.hint")}</p>
    </Dialog>
  );
}
