import { useIntl } from "react-intl";
import { useT } from "../../core/i18n/I18n";
import type { MessageKey } from "../../core/i18n/languages";
import { useSystem } from "../../core/kinds/SystemProvider";
import { Icon, type IconName } from "../../ui/Icon";
import { Facet, type FacetValue } from "./Facet";
import {
  LEVELS,
  levelShown,
  withLevel,
  withOnly,
  withoutField,
  withoutValue,
  withValue,
  type Field,
} from "./conditions";
import { useFacets, useKinds } from "./queries";
import { journal, refine, useJournal, useSearches } from "./state";
import { useNames } from "./words";

const CATEGORIES = [null, "audit", "alarm", "info"] as const;

/** Панель слева: условия со счётчиками, сохранённые поиски, «Операции». */
export function Filters() {
  const t = useT();
  const { can, feature } = useSystem();
  const { view, category } = useJournal((s) => s);
  const events = can("listJournal");
  const search = feature("journalSearch");
  const ops = view === "ops" || !events;
  return (
    <aside id="aside">
      <div className="tree" id="tree">
        {events && search && <Facets />}
        {events && search && <Saved />}
        {events &&
          !search &&
          CATEGORIES.filter((id) => id !== "audit" || feature("journalAudit")).map((id) => (
            <Row
              key={id ?? "all"}
              icon="scroll-text"
              label={t(`log.category.${id ?? "all"}`)}
              on={!ops && id === category}
              onPick={() => refine((c) => c, { category: id })}
            />
          ))}
        {can("listOperations") && (
          <>
            <div className="pj-tree-h">{t("log.more")}</div>
            {events && search && ops && (
              <Row icon="scroll-text" label={t("log.category.all")} on={false} onPick={() => refine((c) => c)} />
            )}
            <Row icon="refresh-cw" label={t("log.ops")} on={ops} onPick={() => journal.setState({ view: "ops" })} />
          </>
        )}
      </div>
    </aside>
  );
}

interface RowProps {
  icon: IconName;
  label: string;
  on: boolean;
  onPick: () => void;
}
function Row({ icon, label, on, onPick }: RowProps) {
  return (
    <div
      className={on ? "n on" : "n"}
      role="button"
      tabIndex={0}
      aria-pressed={on}
      onClick={onPick}
      onKeyDown={(e) => {
        if (e.key === "Enter") onPick();
      }}
    >
      <span className="tw" />
      <span className="ici">
        <Icon name={icon} />
      </span>
      <span className="nm" title={label}>
        {label}
      </span>
    </div>
  );
}

function Saved() {
  const t = useT();
  const { saved } = useSearches();
  return (
    <div>
      <div className="pj-tree-h">{t("log.saved")}</div>
      {saved.map((s) => (
        <Row
          key={s.name}
          icon="star"
          label={s.name}
          on={false}
          onPick={() => refine(() => s.conditions, { typed: "", text: "", event: null })}
        />
      ))}
      {!saved.length && <p className="pj-tree-p">{t("log.savedEmpty")}</p>}
    </div>
  );
}

const TITLES: Record<Field, MessageKey> = { kind: "log.event", deviceId: "log.object", actor: "log.user" };

function Facets() {
  const t = useT();
  const { locale } = useIntl();
  const names = useNames();
  const facets = useFacets();
  const kinds = useKinds();
  const conditions = useJournal((s) => s.conditions);
  if (!facets) return null;
  const { counts } = facets;
  const values: Record<Field, FacetValue[]> = {
    kind: ids(kinds?.keys(), "kind").map((id) => ({
      id,
      label: names.kind(id),
      count: counts.kind.get(id) ?? 0,
      level: names.kindLevel(id),
    })),
    deviceId: ids([], "deviceId").map((id) => ({
      id,
      label: names.object(id),
      sub: names.type(id).toLocaleLowerCase(locale),
      count: counts.deviceId.get(id) ?? 0,
    })),
    actor: ids([], "actor").map((id) => ({ id, label: names.actor(id), count: counts.actor.get(id) ?? 0 })),
  };
  function ids(known: Iterable<string> | undefined, field: Field): string[] {
    const { only, not } = conditions;
    return [...new Set([...(known ?? []), ...counts[field].keys(), ...only[field], ...not[field]])];
  }
  const field = (f: Field) => (
    <Facet
      title={t(TITLES[f])}
      values={values[f]}
      picked={conditions.only[f]}
      hidden={conditions.not[f]}
      onToggle={(v) =>
        refine((c) => ([...c.only[f], ...c.not[f]].includes(v) ? withoutValue(c, f, v) : withValue(c, f, v, "only")))
      }
      onOnly={(v) => refine((c) => withOnly(c, f, v))}
      onHide={(v) => refine((c) => withValue(c, f, v, "not"))}
      onReset={() => refine((c) => withoutField(c, f))}
    />
  );
  return (
    <>
      <Facet
        title={t("log.level")}
        values={LEVELS.map((id) => ({ id, label: names.level(id), count: counts.level.get(id) ?? 0, level: id }))}
        picked={LEVELS.filter((l) => levelShown(conditions, l))}
        active={conditions.levels.length > 0}
        fixed
        onToggle={(v) => refine((c) => withLevel(c, v))}
        onOnly={(v) => refine((c) => ({ ...c, levels: [v] }))}
        onReset={() => refine((c) => ({ ...c, levels: [] }))}
      />
      {field("kind")}
      {field("deviceId")}
      {field("actor")}
    </>
  );
}
