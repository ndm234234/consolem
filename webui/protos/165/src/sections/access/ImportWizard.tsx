import { useState, type ReactNode } from "react";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { toast } from "../../ui/toasts";
import { useAccess } from "./AccessProvider";
import { Filters } from "./Controls";
import { separatorOf } from "./csv";
import { ImportSource, SEPARATORS } from "./ImportSource";
import { List } from "./List";
import { Card } from "./Page";
import { checkImport, importChange, importSummary, type ImportResult, type ImportRow } from "./userImport";
import { useLoginRules } from "./useLoginRules";
import { useRich } from "./useRich";
import { Wizard } from "./Wizard";
import { dropWizard, useForm, type Forms } from "./wizardStore";

const EMPTY: Forms["import"] = {
  step: 0,
  text: "",
  file: "",
  encoding: "",
  header: true,
  existing: "skip",
  tried: false,
};
const count = (rows: readonly ImportRow[]) => {
  const n = (status: ImportRow["status"]) => rows.filter((r) => r.status === status).length;
  return { made: n("new"), changed: n("upd"), skipped: n("skip"), bad: n("err") };
};

/** «Импорт CSV»: источник → проверка → что будет сделано. До «В черновик» ничего не меняется. */
export function ImportWizard() {
  const t = useT();
  const { can, feature } = useSystem();
  const { state, today, myId, change } = useAccess();
  const { value, put } = useForm("import", EMPTY);
  const loginRules = useLoginRules();
  const { text, header, existing } = value;
  const result = text.trim()
    ? checkImport(state, text, {
        header,
        existing,
        sessions: feature("accessSessions"),
        roleUntil: feature("accessRoleUntil"),
        groups: can("listAccessGroups"),
        login: loginRules,
        today,
        myId,
      })
    : null;
  const fatal = result?.fatal && t(result.fatal.text, result.fatal.values);
  // Пока мастер был свёрнут, файл мог перестать проходить проверку
  const step = result && !fatal ? value.step : 0;
  const rows = result?.rows ?? [];
  const n = count(rows);
  const off = !n.made && !n.changed;
  const done = () => {
    if (!change(importChange(rows))) return;
    dropWizard("import");
    toast(t("access.import.done", n));
  };
  return (
    <Wizard
      id="import"
      title={t("access.import.title")}
      at={step}
      onStep={(to) => put({ step: to })}
      reach={(i) => i <= step}
      sum={step ? t("access.import.sum", n) : result ? "" : t("access.import.needText")}
      onDone={done}
      steps={[
        {
          size: "l",
          off: !result,
          action: t("access.import.check"),
          onNext: () => put(fatal ? { tried: true } : { step: 1, tried: false }),
          body: (
            <ImportSource
              value={value}
              error={(value.tried && fatal) || null}
              onChange={(patch) => put({ tried: false, ...patch })}
            />
          ),
        },
        { size: "xl", off, body: result && <Check result={result} separator={separatorOf(text)} /> },
        { size: "l", off, action: t("access.import.toDraft", n), body: <WillDo rows={rows} /> },
      ]}
    />
  );
}

const STATUSES = ["err", "new", "upd", "skip"] as const;
function Check({ result, separator }: { result: ImportResult; separator: keyof typeof SEPARATORS }) {
  const t = useT();
  const rich = useRich();
  const [filter, setFilter] = useState<"all" | ImportRow["status"]>("all");
  const { rows, columns, unknown } = result;
  const used = columns.filter((c) => c !== "source" && c !== "last_login");
  const about = [
    t("access.import.columns", { list: used.join(", ") }),
    unknown.length > 0 && t("access.import.unknown", { list: unknown.join(", ") }),
    t("access.import.separatorIs", { name: t(`access.import.${SEPARATORS[separator]}`) }),
  ];
  return (
    <>
      <p className="acc-impact-sum">{rich("access.import.rows", { total: rows.length, ...count(rows) })}</p>
      <p className="sub">{about.filter(Boolean).join(" ")}</p>
      <label className="acc-chk" style={{ marginBlockEnd: 8 }}>
        <input type="checkbox" checked disabled readOnly /> {t("access.import.onlyGood")}
      </label>
      <Filters
        value={filter}
        onChange={setFilter}
        items={[
          ["all", t("access.all"), rows.length] as const,
          ...STATUSES.map(
            (s) => [s, t(`access.import.filter.${s}`), rows.filter((r) => r.status === s).length] as const,
          ),
        ]}
      />
      <Card title={t("access.import.table")}>
        <List
          name="acc:import"
          items={filter === "all" ? rows : rows.filter((r) => r.status === filter)}
          text={(r) => [r.login, r.name, ...r.notes.map((x) => t(x.text, x.values))]}
          placeholder={t("access.import.find")}
          empty={t("access.import.noLines")}
          unit="access.unit.lines"
          head={() => (
            <tr>
              <th>{t("access.import.line")}</th>
              <th>{t("access.login")}</th>
              <th>{t("access.status")}</th>
            </tr>
          )}
          row={(r) => (
            <tr key={r.line} className={r.status === "err" ? "chg" : ""}>
              <td className="sub">{r.line}</td>
              <td>
                {r.login || "—"} {r.name && <span className="sub">{r.name}</span>}
                {r.notes.map((x, i) => (
                  <div key={i} className={r.status === "err" ? "acc-bad" : "sub"}>
                    {t(x.text, x.values)}
                  </div>
                ))}
              </td>
              <td>
                <span className={`acc-chip sm imp-${r.status}`}>{t(`access.import.status.${r.status}`)}</span>
              </td>
            </tr>
          )}
        />
      </Card>
    </>
  );
}

const GROUPS_SHOWN = 4;
function WillDo({ rows }: { rows: readonly ImportRow[] }) {
  const t = useT();
  const rich = useRich();
  const { state } = useAccess();
  const { added, groups, lostRoles, lostGroups, accountTerms, roleTerms } = importSummary(
    state,
    importChange(rows)(state),
  );
  const { changed, skipped, bad } = count(rows);
  const noRoles = added.filter((u) => !u.roleIds.length).length;
  const shown = groups.slice(0, GROUPS_SHOWN).map((g) => `${g.name} — ${g.n}`);
  const joined =
    groups.length > GROUPS_SHOWN
      ? t("access.andMore", { list: shown.join(", "), n: groups.length - GROUPS_SHOWN })
      : shown.join(", ");
  const list: ReactNode[] = [
    added.length > 0 && (
      <>
        {rich("access.import.made", { n: added.length })}
        {noRoles > 0 &&
          rich("access.import.madeNoRoles", {
            n: noRoles,
            have: added.length - noRoles,
            bad: (x) => <span className="acc-bad">{x}</span>,
          })}
      </>
    ),
    changed > 0 && (
      <>
        {rich("access.import.changed", { n: changed })}
        {lostRoles > 0 && t("access.import.lostRoles", { n: lostRoles })}
        {lostGroups > 0 && t("access.import.lostGroups", { n: lostGroups })}
      </>
    ),
    groups.length > 0 && rich("access.import.joined", { n: groups.reduce((sum, g) => sum + g.n, 0), list: joined }),
    added.length > 0 && t("access.import.noPassword"),
    accountTerms > 0 && rich("access.import.accountTerms", { n: accountTerms }),
    roleTerms > 0 && rich("access.import.roleTerms", { n: roleTerms }),
  ];
  return (
    <>
      <ul className="acc-impact">
        {list.filter(Boolean).map((text, i) => (
          <li key={i} className="good">
            {text}
          </li>
        ))}
      </ul>
      {skipped + bad > 0 && <p className="sub">{t("access.import.left", { skipped, bad })}</p>}
      <p className="acc-hint">{t("access.import.later")}</p>
    </>
  );
}
