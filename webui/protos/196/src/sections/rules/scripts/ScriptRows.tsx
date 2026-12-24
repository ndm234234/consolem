import { useState } from "react";
import { useDeletions } from "../../../core/deletion/deletion";
import { compareText } from "../../../core/i18n/compare";
import { useT } from "../../../core/i18n/I18n";
import { useSystem } from "../../../core/kinds/SystemProvider";
import { pageOption } from "../../../core/nav/rulesPage";
import { useNames } from "../../../form/RefField";
import { Icon } from "../../../ui/Icon";
import { Marked } from "../../../ui/Marked";
import { matches } from "../../../ui/pages";
import { Row } from "../SpecialRows";
import { usePage } from "../view";
import { hasScripts, isOn, useScripts } from "./scripts";
import { useScriptMenu } from "./scriptMenu";

/** Скрипты, которые остались по запросу поиска. */
export function useFoundScripts(q: string) {
  const t = useT();
  const known = hasScripts(useSystem());
  const { page } = usePage();
  const { units, asked } = useScripts();
  const [shown, setShown] = useState<boolean | null>(null);
  const all = units ?? [];
  const self = matches(q, t("script.title"));
  const list = all
    .filter((u) => self || matches(q, u.name))
    .toSorted((a, b) => compareText(a.name, b.name) || compareText(a.uid, b.uid));
  const open = q !== "" || (shown ?? page.type === "script");
  const row = known && (self || list.length > 0);
  return {
    /** Скрипты ещё читаются: сколько строк раскроется, не известно */
    waits: units === null && !asked,
    row,
    open,
    list: open ? list : [],
    total: all.length,
    places: row ? ["scripts", ...(open ? list.map(({ uid }) => pageOption({ type: "script", id: uid })) : [])] : [],
    onToggle: () => setShown(!open),
  };
}
/** «Скрипты»: строка рядом с «Заданиями», раскрывается. */
export function ScriptRows({ found, q }: { found: ReturnType<typeof useFoundScripts>; q: string }) {
  const t = useT();
  const menuOf = useScriptMenu();
  const deletions = useDeletions();
  const servers = useNames([...new Set(found.list.map((u) => u.parentId ?? "").filter(Boolean))]);
  if (!found.row) return null;
  return (
    <>
      <Row
        page={{ type: "scripts" }}
        icon={<Icon name="file-code" size={18} />}
        label={<Marked text={t("script.title")} q={q} />}
        count={found.total}
        ownPage
        {...(found.total > 0 && { open: found.open, onToggle: found.onToggle })}
      />
      {found.list.map((u) => {
        const pending = deletions.some((d) => d.ids.includes(u.uid));
        const state = t(isOn(u) ? "script.on" : "script.off");
        return (
          <Row
            key={u.uid}
            page={{ type: "script", id: u.uid }}
            level={1}
            name={u.name}
            own={menuOf(u)}
            pending={pending}
            tag={pending ? t("rules.sch.deleting") : isOn(u) ? undefined : state}
            icon={<Icon name="file-code" size={18} />}
            label={<Marked text={u.name} q={q} />}
            title={[u.name, servers.get(u.parentId ?? ""), state].filter(Boolean).join("\n")}
          />
        );
      })}
    </>
  );
}
