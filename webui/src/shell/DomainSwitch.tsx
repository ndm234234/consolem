import { useQueryClient } from "@tanstack/react-query";
import {
  askDomain,
  chooseDomain,
  useDomainAsked,
  useDomainChoice,
  useDomainGone,
  useDomains,
} from "../core/domain/domain";
import { byName } from "../core/domain/places";
import { useT } from "../core/i18n/I18n";
import { useSystem } from "../core/kinds/SystemProvider";
import { ChoiceCount } from "../tree/ChoiceCount";
import { readNodes } from "../tree/readNodes";
import { useTreeView } from "../tree/useTree";
import { clearSelection } from "../tree/selection";
import { ButtonChevron } from "../ui/Chevron";
import { Menu } from "../ui/Menu";

/** Домен сужает все разделы. Один домен — выбирать нечего. */
export function DomainSwitch() {
  const t = useT();
  const client = useQueryClient();
  const system = useSystem();
  const { slice } = useTreeView();
  const id = useDomainChoice();
  const open = useDomainAsked();
  const domains = useDomains().data ?? [];
  useDomainGone();
  if (domains.length < 2) return null;
  const label = domains.find((d) => d.uid === id)?.name ?? t("rail.allDomains");
  const pick = (to: string | null) => () => {
    clearSelection();
    chooseDomain(to);
  };
  return (
    <Menu
      side="inline-end"
      choice="domainPop"
      open={open}
      onOpenChange={askDomain}
      button={
        <button
          type="button"
          id="domainBtn"
          className={id ? "ph-choice domain-switch on" : "ph-choice domain-switch"}
          title={label}
        >
          <span className="asw-lb domain-switch-label">{label}</span>
          <span className="ph-chevron" aria-hidden="true">
            <ButtonChevron />
          </span>
        </button>
      }
      items={() => {
        const read = readNodes(client, system, slice);
        return [{ uid: null, name: t("rail.allDomains") }, ...domains.toSorted(byName)].map(({ uid, name }) => ({
          id: uid ?? "all",
          checked: uid === id,
          className: "mi",
          label: (
            <>
              <span className="domain-menu-label" title={name}>
                {name}
              </span>
              <ChoiceCount
                n={String(read.filter((n) => uid === null || n.unit?.domainId === uid).length)}
                on={uid === id}
              />
            </>
          ),
          onPick: pick(uid),
        }));
      }}
    />
  );
}
