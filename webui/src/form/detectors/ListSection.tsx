import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useIntl } from "react-intl";
import { listUnits } from "../../core/api/gen/contract";
import { useT } from "../../core/i18n/I18n";
import { useSystem } from "../../core/kinds/SystemProvider";
import { allPages } from "../../core/units/queries";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { isShut } from "./family";
import { Help, Section, SwitchRow } from "./rows";
import { type Props } from "./sections";

/** Проверка по спискам лиц или номеров. */
export function ListSection({ settings }: Props) {
  const { family, values, has, set, label, domainId } = settings;
  // Переключатель снимает и выбранные списки
  const locked = isShut(settings, "checkLists", "lists");
  const t = useT();
  const intl = useIntl();
  const { kinds } = useSystem();
  const [query, setQuery] = useState("");
  const kind = family === "lpr" ? "platelist" : "facelist";
  const suits = (family === "lpr" || family === "face") && has("checkLists") && kinds.has(kind);
  const on = values["checkLists"] === true;
  const read = useQuery({
    queryKey: ["lists", kind, domainId],
    enabled: suits && on,
    queryFn: () => allPages((page) => listUnits({ kind, limit: 1000, ...(domainId && { domainId }), ...page })),
  });
  if (!suits) return null;
  const lists = read.data ?? [];
  const chosen = Array.isArray(values["lists"]) ? values["lists"].map(String) : [];
  const some = chosen.length > 0;
  const put = (next: string[]) => set("lists", next.length ? next : undefined);
  const entries = (count: unknown) => {
    const n = Number(count ?? 0);
    return t(kind === "platelist" ? "det.lists.plates" : "det.lists.faces", { n, shown: intl.formatNumber(n) });
  };
  const found = lists.filter((l) => l.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return (
    <Section title={t("det.lists")}>
      <SwitchRow
        list
        label={label("checkLists")}
        help={t(`det.lists.help.${kind}`)}
        on={on}
        disabled={locked}
        onChange={(v) => {
          set("checkLists", v, false);
          if (!v) put([]);
        }}
      />
      {on && read.data && !lists.length && <p className="sub">{t("det.lists.none")}</p>}
      {on && lists.length > 0 && (
        <div className="dw-f" role="group" aria-label={t("det.lists.which")}>
          <label>{t("det.lists.which")}</label>
          <div className="dw-lst-mode">
            <label>
              <input type="radio" checked={!some} disabled={locked} onChange={() => put([])} />
              {t(`det.lists.all.${kind}`, { n: lists.length })}
            </label>
            <label>
              <input
                type="radio"
                checked={some}
                disabled={locked}
                onChange={() => put(lists.slice(0, 1).map((l) => l.uid))}
              />
              {t("det.lists.some")}
            </label>
          </div>
          {some && (
            <div className="dw-lst-box">
              {lists.length > 7 && (
                <div className="dw-lst-bar">
                  <div className="sq lst-sq">
                    <span className="sq-lead">
                      <Icon name="search" />
                    </span>
                    <input
                      type="text"
                      value={query}
                      placeholder={t("det.lists.search")}
                      aria-label={t("det.lists.find")}
                      autoComplete="off"
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                  <Button
                    small
                    disabled={locked}
                    onClick={() => put([...new Set([...chosen, ...found.map((l) => l.uid)])])}
                  >
                    {t("det.lists.mark")}
                  </Button>
                  <Button
                    small
                    disabled={locked}
                    onClick={() => put(chosen.filter((id) => !found.some((l) => l.uid === id)))}
                  >
                    {t("det.lists.unmark")}
                  </Button>
                </div>
              )}
              <div className="dw-lst-pick">
                {found.map(({ uid, name, properties }) => (
                  <label key={uid}>
                    <input
                      type="checkbox"
                      checked={chosen.includes(uid)}
                      disabled={locked}
                      onChange={(e) => put(e.target.checked ? [...chosen, uid] : chosen.filter((x) => x !== uid))}
                    />
                    <span>
                      {name}
                      <small>{entries(properties["entryCount"])}</small>
                    </span>
                  </label>
                ))}
              </div>
              <p className="sub dw-lst-cnt">
                {t("det.lists.chosen", { n: chosen.length, total: lists.length })}
                {query.trim() && t("det.lists.found", { n: found.length })}
              </p>
            </div>
          )}
          <Help>{t(some ? "det.lists.someHelp" : "det.lists.allHelp")}</Help>
        </div>
      )}
    </Section>
  );
}
