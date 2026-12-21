import type { Unit } from "../core/api/gen/contract.schemas";
import { useT } from "../core/i18n/I18n";
import { isOf } from "../core/kinds/abilities";
import { useSystem } from "../core/kinds/SystemProvider";
import { useNav } from "../core/nav/nav";
import { nodePlace } from "../core/nav/usualTab";
import { usePeek } from "../tree/usePeek";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { kindIcon } from "../ui/kindIcon";
import { PathLine } from "../ui/PathLine";
import { useCrumbs, type Crumb } from "./useCrumbs";

/** Короткий номер перед именем: «10. Email-оповещатель». */
function useTitle({ name, kind, properties }: Unit): string {
  const system = useSystem();
  const short = isOf(system, kind, "vms.server/1") ? null : properties["short"];
  const text = typeof short === "string" || typeof short === "number" ? String(short).trim() : "";
  return text ? `${text}. ${name}` : name;
}

/** Путь к объекту; у объекта верхнего уровня вместо пути — имя крупно. */
export function Crumbs({ unit }: { unit: Unit }) {
  const { kinds } = useSystem();
  const steps = useCrumbs(unit);
  const title = useTitle(unit);
  const peek = usePeek();
  if (steps.length) return <CrumbLine steps={steps} name={unit.name} title={title} />;
  const code = kinds.get(unit.kind)?.icon ?? unit.kind;
  const icon = kindIcon(code);
  return (
    <>
      {peek}
      <h1 className="hd-ti">
        <span className="hd-ic">
          <span className={`ici ici-${code}`}>{icon && <Icon name={icon} />}</span>
        </span>
        {title}
      </h1>
    </>
  );
}

export function CrumbLine({ steps, name, title }: { steps: readonly Crumb[]; name: string; title: string }) {
  const t = useT();
  const peek = usePeek();
  const open = useOpenCrumb();
  const labels = { path: t("card.crumbs"), more: t("card.crumbsMore") };
  return <PathLine before={peek} steps={steps} name={name} title={title} labels={labels} onOpen={open} />;
}

function useOpenCrumb() {
  const place = useNav((s) => s.place);
  const go = useNav((s) => s.go);
  return ({ id, tab }: Crumb) => go({ ...nodePlace(place, id), ...(tab && { tab }) }, { link: true });
}

/** «Вверх» у папки: на ту же вкладку папки выше; из верхней папки — к папкам или к детекторам домена. */
export function UpButton({ unit, tab }: { unit: Unit; tab: string }) {
  const system = useSystem();
  const steps = useCrumbs(unit);
  const to = steps.at(-1);
  if (!isOf(system, unit.kind, "core.folder/1") || !to) return null;
  return <UpTo to={{ ...to, tab: steps.length > 1 || tab === "det" ? tab : "flds" }} />;
}

export function UpTo({ to }: { to: Crumb }) {
  const t = useT();
  const open = useOpenCrumb();
  return (
    <Button small className="fl-up" title={t("card.upTo", { name: to.name })} onClick={() => open(to)}>
      <Icon name="arrow-up" />
      {t("contents.up")}
    </Button>
  );
}
